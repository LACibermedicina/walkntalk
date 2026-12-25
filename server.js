/* ==========================================================================
   Walk n' Talk · servidor (Node 18+, sem framework e sem dependências nativas)
   App:       /            app do aluno (PWA)          /admin   painel de administração
   Público:   GET  /api/config · GET /api/content
   Público:   GET  /api/terms
   Contas:    POST /api/auth/register|login|logout · GET /api/auth/me
   Aluno:     GET|PUT /api/me/state · POST /api/me/turma · PATCH|DELETE /api/me · POST /api/me/terms
              GET /api/me/export · GET /api/me/tasks · GET|PUT|DELETE /api/me/reminder · POST /api/me/reminder/test
   Professor: GET  /api/teacher/overview · GET|POST /api/teacher/tasks · DELETE /api/teacher/tasks/:id
   Admin:     /api/admin/* (stats, users, turmas, settings, content, usage, test, export.csv, backups)
   IA/Agora:  POST /api/ai · /api/agora/token · /api/agora/agent/start|stop
   Turma:     GET|POST /api/chat/:canal · GET /api/chat/:canal/stream (SSE) · só membros quando o canal é de uma turma
   CLI:       node server.js create-admin email senha · node server.js restore arquivo.json.gz
   ========================================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { RtcTokenBuilder, RtcRole, ConvoAITokenBuilder } = require('./lib/vendor/agora-token');
const { LANGS, voicePrompt, clean } = require('./personas');
const { Store } = require('./lib/store');
const { Auth, ROLES, sessionCookie, publicUser, tempPassword, validEmail, validPassword, hashPassword } = require('./lib/auth');
const { LANG_KEYS, GOAL_KEYS, validStage } = require('./lib/catalog');
const { Backups } = require('./lib/backup');
const { Push } = require('./lib/push');
const { OAuth } = require('./lib/oauth');
const { DEFAULT_TERMS } = require('./lib/terms');
const study = require('./lib/study');

// ------------------------------------------------------------------ configuração
(function loadEnv() {
  const f = path.join(__dirname, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
})();
const E = process.env;
const VERSION = require('./package.json').version;
const CFG = {
  port: +E.PORT || 3601, host: E.HOST || '127.0.0.1', dataDir: path.resolve(__dirname, E.DATA_DIR || 'data'),
  appId: E.AGORA_APP_ID || '', appCert: E.AGORA_APP_CERTIFICATE || '',
  customerId: E.AGORA_CUSTOMER_ID || '', customerSecret: E.AGORA_CUSTOMER_SECRET || '',
  agoraApi: (E.AGORA_API_BASE || 'https://api.agora.io/api/conversational-ai-agent').replace(/\/$/, ''),
  anthropicKey: E.ANTHROPIC_API_KEY || '', anthropicBase: (E.ANTHROPIC_BASE || 'https://api.anthropic.com').replace(/\/$/, ''),
  aiModel: E.AI_MODEL || 'claude-sonnet-4-5', voiceModel: E.VOICE_MODEL || 'claude-haiku-4-5',
  azureKey: E.AZURE_SPEECH_KEY || '', azureRegion: E.AZURE_SPEECH_REGION || 'brazilsouth',
  maxSessionMin: +E.MAX_SESSION_MIN || 15, origins: (E.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
  backupKeep: +E.BACKUP_KEEP || 14, pushSubject: E.PUSH_SUBJECT || 'mailto:contato@walkntalk.local', pushHosts: E.PUSH_HOSTS || ''
};
const agoraOn = !!(CFG.appId && CFG.appCert);
const aiOn = !!CFG.anthropicKey;
const PUB = path.join(__dirname, 'public');
const store = new Store(CFG.dataDir);
const auth = new Auth(store);
const backups = new Backups(store, { keep: CFG.backupKeep, version: VERSION });
const oauth = new OAuth(E);
const push = new Push(store, { subject: CFG.pushSubject, hosts: CFG.pushHosts, allowHttp: E.PUSH_ALLOW_HTTP === '1' });
const S = () => store.db.settings;
/** usuário público + estado do termo de uso e dos lembretes */
const termsOk = u => !!u && u.terms?.v === S().terms.version;
const pub = u => u && { ...publicUser(u), termsOk: termsOk(u), reminder: u.reminder ? { on: !!u.reminder.on, hour: u.reminder.hour } : null, devices: (u.push || []).length };

// ------------------------------------------------------------------ utilidades
const json = (res, code, obj, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };
const fail = (code, msg) => Object.assign(new Error(msg), { code });
// IP do cliente: só confia no cabeçalho do nginx quando a conexão vem da própria máquina/rede do Docker
const PRIVATE = /^(::ffff:)?(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)|^::1$/;
const ipOf = req => {
  const peer = req.socket.remoteAddress || '';
  if (PRIVATE.test(peer)) { const r = req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',').pop().trim(); if (r) return r; }
  return peer || '?';
};
/** formulário x-www-form-urlencoded (retorno do Apple em form_post) */
function formBody(req, max = 16 * 1024) {
  return new Promise((ok, bad) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { bad(fail(413, 'Conteúdo grande demais')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => ok(Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')))));
    req.on('error', bad);
  });
}
function body(req, max = 64 * 1024) {
  return new Promise((ok, bad) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > max) { bad(fail(413, 'Conteúdo grande demais')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { bad(fail(400, 'JSON inválido')); } });
    req.on('error', bad);
  });
}
const buckets = new Map();
function limited(key, n, win) {
  const now = Date.now(); const arr = (buckets.get(key) || []).filter(t => now - t < win);
  if (arr.length >= n) { buckets.set(key, arr); return true; }
  arr.push(now); buckets.set(key, arr); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of buckets) if (!a.some(t => now - t < 3600e3)) buckets.delete(k); }, 600e3).unref();
function originOk(req) {
  if (req.method === 'GET' || !CFG.origins.length) return true;
  const o = req.headers.origin; return !o || CFG.origins.includes(o) || o === `https://${req.headers.host}` || o === `http://${req.headers.host}`;
}
const validChannel = c => typeof c === 'string' && /^[A-Za-z0-9_\-]{3,60}$/.test(c);
function need(u, ...roles) { if (!u) throw fail(401, 'Entre na sua conta'); if (roles.length && !roles.includes(u.role)) throw fail(403, 'Sem permissão'); return u; }
function actor(req, u) { return u ? 'u:' + u.id : 'ip:' + ipOf(req); }
function quota(u, kind) {
  const q = S().quotas; const mult = !u ? 0 : u.role === 'admin' ? Infinity : u.role === 'professor' ? 3 : 1;
  if (kind === 'ai') return u ? q.aiPerDay * mult : q.guestAiPerDay;
  return (u ? q.voiceMinPerDay * mult : q.guestVoiceMinPerDay) * 60;
}
function guestGate(u) { if (!u && !S().guestAccess) throw fail(401, 'Entre na sua conta para usar este recurso'); }
/** voz ao vivo e sala de vídeo enviam áudio a terceiros: contas precisam do termo aceito */
function termsGate(u) { if (u && !termsOk(u)) throw Object.assign(fail(403, 'Aceite o termo de uso em Minha conta para usar a voz ao vivo e a sala de vídeo.'), { detail: 'terms' }); }
/** canais "wnt-<idioma>-<CÓDIGO>": se o código for de uma turma cadastrada, só membros, o professor dela e administradores entram.
    Códigos que não são turmas (salas avulsas de visitantes) continuam abertos, como antes. */
function channelAccess(u, ch) {
  const m = /^wnt-([a-z]{2})-([A-Za-z0-9_-]+)$/.exec(ch); if (!m) return null;
  const code = m[2].toUpperCase(), t = store.db.turmas[code]; if (!t) return null;
  if (!u) throw fail(401, `A turma ${code} é só para quem está nela. Entre na sua conta.`);
  if (u.role === 'admin' || t.teacherId === u.id) return t;
  if (!(u.turmas || []).includes(code)) throw fail(403, `Você não está na turma ${code}. Informe o código em Minha conta.`);
  if (!t.active) throw fail(403, 'Esta turma está desativada.');
  return t;
}

/** resumo do progresso salvo (sem expor o estado completo) */
function summarize(state) {
  const out = {}; if (!state || !state.langs) return out;
  for (const [lang, l] of Object.entries(state.langs)) {
    const st = Object.values(l.st || {}); const hist = (l.hist || []).slice(-10);
    const weak = Object.entries(l.ph || {}).map(([k, v]) => ({ k, s: v.s, n: v.n })).sort((a, b) => a.s - b.s).slice(0, 3);
    out[lang] = { validated: st.filter(r => r.b >= 85).length, attempts: st.reduce((a, r) => a + (r.n || 0), 0), avg: hist.length ? Math.round(hist.reduce((a, h) => a + h.s, 0) / hist.length) : null, weak, goal: l.goal, last: hist.length ? hist[hist.length - 1].t : null };
  }
  return out;
}
function lastActive(state) { let t = 0; for (const l of Object.values(state?.langs || {})) for (const h of l.hist || []) t = Math.max(t, h.t || 0); return t; }

// ------------------------------------------------------------------ IA (Claude)
async function claude(messages, opts = {}) {
  const sys = []; const msgs = [];
  for (const m of messages) {
    if (!m || typeof m.content !== 'string') continue;
    if (m.role === 'system') { sys.push(m.content); continue; }
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + m.content;
    else msgs.push({ role, content: m.content.slice(0, 12000) });
  }
  if (!msgs.length || msgs[0].role !== 'user') msgs.unshift({ role: 'user', content: '(início)' });
  if (msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: '(continue)' });
  const r = await fetch(CFG.anthropicBase + '/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': CFG.anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: opts.model || CFG.aiModel, max_tokens: Math.min(1200, opts.max_tokens || 700), system: sys.join('\n\n') || undefined, messages: msgs.slice(-24) })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(r.status === 429 ? 429 : 502, j?.error?.message || 'falha na IA');
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}

// ------------------------------------------------------------------ Agora Conversational AI
const sessions = new Map(); // agentId → { channel, agentUid, who, ip, timer, t0 }
function agoraAuth(channel, agentUid) {
  if (CFG.customerId && CFG.customerSecret) return 'Basic ' + Buffer.from(`${CFG.customerId}:${CFG.customerSecret}`).toString('base64');
  return `agora token=${ConvoAITokenBuilder.buildToken(CFG.appId, CFG.appCert, channel, String(agentUid), 3600, 3600)}`;
}
function agentBody(ctx, channel, agentUid, userUid) {
  const L = LANGS[ctx.lang] || LANGS.en; const presets = [];
  const props = {
    channel, token: ConvoAITokenBuilder.buildToken(CFG.appId, CFG.appCert, channel, String(agentUid), 3600, 3600),
    agent_rtc_uid: String(agentUid), remote_rtc_uids: [String(userUid)], enable_string_uid: false, idle_timeout: 60,
    interruption: { enable: true }, parameters: { data_channel: 'datastream' }
  };
  if (CFG.azureKey) props.asr = { vendor: 'microsoft', language: L.azureAsr, params: { key: CFG.azureKey, region: CFG.azureRegion, language: L.azureAsr } };
  else { presets.push(L.dgPreset); props.asr = { language: L.azureAsr, params: { language: L.dgLang } }; }
  const llmCommon = { system_messages: [{ role: 'system', content: voicePrompt(ctx) }], greeting_message: L.greeting, failure_message: '…', max_history: 24 };
  if (CFG.anthropicKey) props.llm = { url: CFG.anthropicBase + '/v1/messages', api_key: CFG.anthropicKey, headers: '{"anthropic-version":"2023-06-01"}', style: 'anthropic', params: { model: CFG.voiceModel, max_tokens: 220 }, ...llmCommon };
  else { presets.push('openai_gpt_4_1_mini'); props.llm = llmCommon; }
  if (CFG.azureKey) props.tts = { vendor: 'microsoft', params: { key: CFG.azureKey, region: CFG.azureRegion, voice_name: E['AZURE_VOICE_' + (ctx.lang || 'en').toUpperCase()] || L.azureVoice, speed: ctx.profile === 'dyslexia' ? 0.85 : 1 } };
  else { presets.push('openai_tts_1'); props.tts = { params: { voice: E['OPENAI_VOICE_' + (ctx.lang || 'en').toUpperCase()] || L.openaiVoice } }; }
  const b = { name: `wnt-${ctx.lang}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, properties: props };
  if (presets.length) b.preset = presets.join(',');
  return b;
}
async function stopAgent(agentId) {
  const s = sessions.get(agentId); if (!s) return false;
  clearTimeout(s.timer); sessions.delete(agentId);
  store.usage(s.who, 'voiceSec', Math.round((Date.now() - s.t0) / 1000));
  try { await fetch(`${CFG.agoraApi}/v2/projects/${CFG.appId}/agents/${encodeURIComponent(agentId)}/leave`, { method: 'POST', headers: { Authorization: agoraAuth(s.channel, s.agentUid), 'Content-Type': 'application/json' } }); } catch (e) { }
  return true;
}

// ------------------------------------------------------------------ chat da turma (SSE; histórico em data/chat.json)
const rooms = new Map();
function room(ch) { if (!rooms.has(ch)) rooms.set(ch, { clients: new Set() }); return rooms.get(ch); }
function broadcast(rm, ev, data) { const s = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of rm.clients) c.write(s); }
const pubMsg = ({ uid, ...m }) => m;
const history = ch => store.chatHistory(ch).map(pubMsg);

// ------------------------------------------------------------------ lembretes diários (Web Push)
async function remindersTick(now = Date.now()) {
  let sent = 0;
  for (const u of Object.values(store.db.users)) {
    const r = u.reminder; if (!u.active || !r?.on || !u.push?.length) continue;
    const day = study.localDay(now, r.tz); if (r.last === day || study.localHour(now, r.tz) !== r.hour) continue;
    r.last = day; store.save();
    if (study.reminderText(store.db, u, store.getState(u.id), now) && await push.notify(u)) sent++;
  }
  return sent;
}

// ------------------------------------------------------------------ configuração pública
function features() {
  const f = S().features;
  return { ai: aiOn && f.ai, agora: agoraOn && f.video, voiceAgent: agoraOn && f.voice, chat: f.chat };
}
function publicConfig(req, u) {
  const f = features(), who = actor(req, u);
  return {
    app: "Walk n' Talk", version: VERSION, ai: f.ai, agora: f.agora, voiceAgent: f.voiceAgent, chat: f.chat, azure: !!CFG.azureKey,
    maxSessionMin: CFG.maxSessionMin, registration: S().registration, guestAccess: S().guestAccess, announcement: S().announcement || '', live: S().live || {},
    termsVersion: S().terms.version, pushKey: push.publicKey, oauth: oauth.enabled(),
    user: pub(u), remaining: { ai: Math.max(0, quota(u, 'ai') - store.usedToday(who, 'ai')), voiceMin: Math.max(0, Math.floor((quota(u, 'voice') - store.usedToday(who, 'voiceSec')) / 60)) }
  };
}

// ------------------------------------------------------------------ login social (Google / Apple)
const loginCodes = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of loginCodes) if (v.exp < now) loginCodes.delete(k); }, 60e3).unref();
/** endereço público do app (com /teste quando for o caso): PUBLIC_URL, ou o Host repassado pelo nginx */
function publicUrl(req) {
  if (E.PUBLIC_URL) return E.PUBLIC_URL.replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim().replace(/[^A-Za-z0-9.:[\]-]/g, '');
  return `${proto}://${host}${(E.PUBLIC_BASE || '').replace(/\/$/, '')}`;
}
function redirectBack(res, base, next, params) {
  const h = new URLSearchParams(params).toString();
  res.writeHead(303, { Location: `${base}${next === 'admin' ? '/admin' : '/'}#${h}`, 'Cache-Control': 'no-store' }); res.end();
}
/** acha a conta pelo vínculo (sub) ou pelo e-mail verificado; senão cria, seguindo as regras de cadastro e o termo */
function oauthUser(info) {
  const users = Object.values(store.db.users);
  let u = users.find(x => x.oauth?.[info.provider] === info.sub);
  if (!u && info.email && info.emailVerified) { u = auth.findByEmail(info.email); if (u) { u.oauth = { ...(u.oauth || {}), [info.provider]: info.sub }; store.save(); } }
  if (u) { if (!u.active) throw fail(403, 'Esta conta está desativada. Fale com a escola.'); return u; }
  const reg = S().registration, x = info.extra;
  if (reg === 'closed') throw fail(403, 'O cadastro está fechado. Peça uma conta à escola.');
  if (!info.email || !info.emailVerified) throw fail(400, 'O provedor não confirmou seu e-mail. Use o cadastro com senha.');
  if (!x.terms) throw fail(400, 'Para criar a conta, marque o aceite do termo de uso em Criar conta e tente de novo.');
  let code = x.turma;
  if (code) { const t = store.db.turmas[code]; if (!t || !t.active) { if (reg === 'code') throw fail(400, 'Código de turma inválido'); code = ''; } }
  if (reg === 'code' && !code) throw fail(400, 'Informe o código da sua turma em Criar conta e tente de novo.');
  const nu = auth.createUser({ email: info.email, password: null, name: clean(info.name, 60) || info.email.split('@')[0], turmas: code ? [code] : [], oauth: { [info.provider]: info.sub } });
  nu.terms = { v: S().terms.version, at: Date.now() }; store.save();
  return nu;
}

/** apaga uma conta e tudo o que é dela: sessões, progresso, mensagens e registros de uso */
function removeUser(x) {
  auth.endUserSessions(x.id); delete store.db.users[x.id]; store.delState(x.id);
  store.chatForget(x.id); store.forgetUsage('u:' + x.id);
  for (const t of Object.values(store.db.turmas)) if (t.teacherId === x.id) t.teacherId = '';
  for (const [id, s] of sessions) if (s.who === 'u:' + x.id) stopAgent(id);
  store.save();
}

// ------------------------------------------------------------------ rotas da API
async function api(req, res, p, u) {
  const ip = ipOf(req), M = req.method, url = new URL(req.url, "http://x");
  // ---- público
  if (p === '/api/config' && M === 'GET') return json(res, 200, publicConfig(req, u));
  if (p === '/api/content' && M === 'GET') return json(res, 200, { content: store.db.content });
  if (p === '/api/terms' && M === 'GET') return json(res, 200, { version: S().terms.version, text: S().terms.text, updated: S().terms.updated });

  // ---- contas
  if (p === '/api/auth/register' && M === 'POST') {
    if (limited('reg:' + ip, 8, 3600e3)) throw fail(429, 'Muitos cadastros deste endereço. Tente mais tarde.');
    const b = await body(req); const reg = S().registration;
    if (reg === 'closed') throw fail(403, 'Cadastros fechados. Peça uma conta à escola.');
    const code = String(b.turma || '').trim().toUpperCase();
    if (code && !store.db.turmas[code]?.active) throw fail(400, 'Código de turma não encontrado');
    if (reg === 'code' && !code) throw fail(400, 'Informe o código da sua turma');
    if (b.acceptTerms !== true) throw fail(400, 'Para criar a conta, aceite o termo de uso e a política de privacidade.');
    const nu = auth.createUser({ email: b.email, password: b.password, name: clean(b.name, 60), turmas: code ? [code] : [] });
    nu.terms = { v: S().terms.version, at: Date.now() }; store.save();
    const token = auth.startSession(nu.id); store.usage(null, 'logins');
    return json(res, 200, { user: pub(nu) }, { 'Set-Cookie': sessionCookie(req, token, 30 * 86400) });
  }
  if (p === '/api/auth/login' && M === 'POST') {
    if (limited('login:' + ip, 12, 600e3)) throw fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const b = await body(req); const lu = auth.login(b.email, b.password);
    if (!lu) throw fail(401, 'E-mail ou senha incorretos');
    const token = auth.startSession(lu.id); store.usage(null, 'logins');
    return json(res, 200, { user: pub(lu) }, { 'Set-Cookie': sessionCookie(req, token, 30 * 86400) });
  }
  // entrar com Google ou Apple: start → provedor → callback → /#login=<código de uso único> → claim (cookie no contexto do app)
  let om = p.match(/^\/api\/auth\/oauth\/(google|apple)\/(start|callback)$/);
  if (om) {
    const [, prov, step] = om, base = publicUrl(req), redirectUri = `${base}/api/auth/oauth/${prov}/callback`;
    if (step === 'start' && M === 'GET') {
      if (limited('oauth:' + ip, 30, 600e3)) throw fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
      const q = url.searchParams, extra = { terms: q.get('terms') === '1', turma: String(q.get('turma') || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24), next: q.get('next') === 'admin' ? 'admin' : 'app' };
      let to; try { to = oauth.start(prov, redirectUri, extra); } catch (e) { return redirectBack(res, base, 'app', { erro: e.message }); }
      res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); return res.end();
    }
    if (step === 'callback' && (M === 'GET' || M === 'POST')) {
      const q = M === 'POST' ? await formBody(req) : Object.fromEntries(url.searchParams);
      const next = oauth.pending.get(q.state || '')?.extra?.next || 'app';
      if (q.error) { oauth.pending.delete(q.state || ''); return redirectBack(res, base, next, { erro: q.error === 'access_denied' || q.error === 'user_cancelled_authorize' ? 'Login cancelado.' : 'O provedor recusou o login.' }); }
      try {
        const info = await oauth.finish(prov, q);
        const lu = oauthUser(info);
        const code = crypto.randomBytes(24).toString('base64url');
        loginCodes.set(code, { uid: lu.id, exp: Date.now() + 120e3 });
        store.usage(null, 'logins');
        return redirectBack(res, base, info.extra.next, { login: code });
      } catch (e) { return redirectBack(res, base, next, { erro: e.message }); }
    }
  }
  if (p === '/api/auth/oauth/claim' && M === 'POST') {
    if (limited('claim:' + ip, 20, 600e3)) throw fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const b = await body(req); const c = loginCodes.get(String(b.code || ''));
    loginCodes.delete(String(b.code || ''));
    if (!c || c.exp < Date.now()) throw fail(400, 'O login expirou. Tente de novo.');
    const lu = store.db.users[c.uid]; if (!lu || !lu.active) throw fail(403, 'Conta desativada');
    const token = auth.startSession(lu.id);
    return json(res, 200, { user: pub(lu) }, { 'Set-Cookie': sessionCookie(req, token, 30 * 86400) });
  }
  if (p === '/api/auth/logout' && M === 'POST') { auth.endSession(req); return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) }); }
  if (p === '/api/auth/me' && M === 'GET') return json(res, 200, { user: pub(u) });

  // ---- aluno
  if (p === '/api/me/state') {
    need(u);
    if (M === 'GET') return json(res, 200, { state: store.getState(u.id) });
    if (M === 'PUT') {
      const b = await body(req, 300 * 1024);
      if (!b.state || typeof b.state !== 'object' || !b.state.langs) throw fail(400, 'Progresso inválido');
      const cur = store.getState(u.id);
      if (cur && (cur.upd || 0) > (b.state.upd || 0) && !b.force) return json(res, 409, { error: 'Há um progresso mais novo no servidor', state: cur });
      store.putState(u.id, b.state); return json(res, 200, { ok: true, upd: b.state.upd });
    }
  }
  if (p === '/api/me/turma' && M === 'POST') {
    need(u); const b = await body(req); const code = String(b.code || '').trim().toUpperCase();
    const t = store.db.turmas[code]; if (!t || !t.active) throw fail(404, 'Código de turma não encontrado');
    u.turmas = [...new Set([...(u.turmas || []), code])].slice(-10); store.save();
    return json(res, 200, { user: pub(u), turma: { code: t.code, name: t.name, lang: t.lang } });
  }
  if (p === '/api/me' && M === 'PATCH') {
    need(u); const b = await body(req);
    if (b.name) u.name = clean(b.name, 60);
    if (b.password) {
      if (u.pass && !auth.login(u.email, b.currentPassword || '')) throw fail(403, 'Senha atual incorreta');
      if (!validPassword(b.password)) throw fail(400, 'A nova senha precisa ter pelo menos 8 caracteres');
      u.pass = hashPassword(b.password); delete u.mustChange;
    }
    store.save(); return json(res, 200, { user: pub(u) });
  }
  // LGPD: excluir a própria conta (pede a senha) e baixar os próprios dados
  if (p === '/api/me' && M === 'DELETE') {
    need(u); const b = await body(req);
    if (limited('del:' + u.id, 5, 600e3)) throw fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
    if (u.pass ? !auth.login(u.email, b.password || '') : String(b.confirm || '').trim().toUpperCase() !== 'EXCLUIR') throw fail(403, u.pass ? 'Senha incorreta' : 'Digite EXCLUIR para confirmar');
    if (u.role === 'admin' && !Object.values(store.db.users).some(x => x.role === 'admin' && x.active && x.id !== u.id)) throw fail(400, 'Você é o único administrador. Promova outra pessoa antes de excluir sua conta.');
    removeUser(u);
    return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }
  if (p === '/api/me/export' && M === 'GET') {
    need(u); const who = 'u:' + u.id;
    const usage = Object.entries(store.db.usage).filter(([, d]) => d.who?.[who]).map(([day, d]) => ({ day, ...d.who[who] }));
    const chat = Object.entries(store.chat).flatMap(([ch, list]) => list.filter(m => m.uid === u.id).map(m => ({ canal: ch, ...pubMsg(m) })));
    const { pass, push: devices, ...acc } = u;
    const out = { app: "Walk n' Talk", exportedAt: new Date().toISOString(), conta: { ...acc, aparelhosComLembrete: (devices || []).length }, progresso: store.getState(u.id), uso: usage, chat };
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="walkntalk-meus-dados.json"', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(out, null, 2));
  }
  if (p === '/api/me/terms' && M === 'POST') {
    need(u); const b = await body(req);
    if (b.version !== S().terms.version) throw fail(409, 'O termo mudou. Leia a versão atual.');
    u.terms = { v: S().terms.version, at: Date.now() }; store.save();
    return json(res, 200, { user: pub(u) });
  }
  // tarefas da turma para o aluno
  if (p === '/api/me/tasks' && M === 'GET') {
    need(u); const st = store.getState(u.id);
    const tasks = study.openTasks(store.db, u).map(t => ({ ...t, turmaName: store.db.turmas[t.turma]?.name || t.turma, progress: study.taskProgress(t, st) }));
    return json(res, 200, { tasks });
  }
  // lembretes diários
  if (p === '/api/me/reminder') {
    need(u);
    if (M === 'GET') {
      const t = study.reminderText(store.db, u, store.getState(u.id));
      return json(res, 200, t || { title: "Walk n' Talk", body: 'Tudo em dia por hoje. Até amanhã!', view: 'hoje' });
    }
    if (M === 'PUT') {
      const b = await body(req, 8192);
      const r = u.reminder ||= { on: false, hour: 19, tz: 180 };
      if (typeof b.on === 'boolean') r.on = b.on;
      if (Number.isInteger(b.hour) && b.hour >= 0 && b.hour <= 23) r.hour = b.hour;
      if (Number.isFinite(b.tz) && Math.abs(b.tz) <= 840) r.tz = Math.round(b.tz);
      if (b.subscription) {
        const sub = push.clean(b.subscription); if (!sub) throw fail(400, 'Serviço de notificação não reconhecido');
        u.push = [...(u.push || []).filter(x => x.endpoint !== sub.endpoint), sub].slice(-5);
      }
      delete r.last; store.save(); return json(res, 200, { user: pub(u) });
    }
    if (M === 'DELETE') {
      const b = await body(req, 8192);
      u.push = b.endpoint ? (u.push || []).filter(x => x.endpoint !== b.endpoint) : [];
      if (!u.push.length && u.reminder) u.reminder.on = false;
      store.save(); return json(res, 200, { user: pub(u) });
    }
  }
  if (p === '/api/me/reminder/test' && M === 'POST') {
    need(u); if (limited('push:' + u.id, 5, 600e3)) throw fail(429, 'Aguarde alguns minutos para testar de novo.');
    if (!u.push?.length) throw fail(400, 'Ative os lembretes neste aparelho primeiro');
    return json(res, 200, { sent: await push.notify(u) });
  }

  // ---- professor
  if (p === '/api/teacher/overview' && M === 'GET') {
    need(u, 'professor', 'admin');
    const turmas = Object.values(store.db.turmas).filter(t => u.role === 'admin' || t.teacherId === u.id);
    const out = turmas.map(t => ({
      ...t, students: Object.values(store.db.users).filter(x => x.role === 'aluno' && (x.turmas || []).includes(t.code)).map(x => {
        const st = store.getState(x.id); return { id: x.id, name: x.name, email: x.email, lastSeen: x.lastSeen, lastPractice: lastActive(st), progress: summarize(st)[t.lang] || null };
      })
    }));
    return json(res, 200, { turmas: out });
  }
  // tarefas: o professor passa etapas da rota como dever de casa para a turma
  if (p === '/api/teacher/tasks' && M === 'GET') {
    need(u, 'professor', 'admin');
    const mine = Object.values(store.db.turmas).filter(t => u.role === 'admin' || t.teacherId === u.id);
    const states = new Map();
    const stOf = id => { if (!states.has(id)) states.set(id, store.getState(id)); return states.get(id); };
    const tasks = Object.values(store.db.tasks).filter(t => mine.some(x => x.code === t.turma)).sort((a, b) => b.createdAt - a.createdAt).map(t => {
      const students = Object.values(store.db.users).filter(x => x.role === 'aluno' && (x.turmas || []).includes(t.turma))
        .map(x => { const pr = study.taskProgress(t, stOf(x.id)); return { id: x.id, name: x.name, done: pr.done, total: pr.total }; });
      return { ...t, turmaName: store.db.turmas[t.turma]?.name || t.turma, students, complete: students.filter(s => s.done === s.total).length };
    });
    return json(res, 200, { tasks, turmas: mine.map(t => ({ code: t.code, name: t.name, lang: t.lang })) });
  }
  if (p === '/api/teacher/tasks' && M === 'POST') {
    need(u, 'professor', 'admin'); const b = await body(req, 16384);
    const t = store.db.turmas[String(b.turma || '').toUpperCase()];
    if (!t) throw fail(404, 'Turma não encontrada');
    if (u.role !== 'admin' && t.teacherId !== u.id) throw fail(403, 'Esta turma não é sua');
    let v; try { v = study.validTask(b); } catch (e) { throw fail(400, e.message); }
    if (Object.values(store.db.tasks).filter(x => x.turma === t.code).length >= 100) throw fail(400, 'Limite de 100 tarefas por turma. Exclua as antigas.');
    const task = { id: crypto.randomBytes(6).toString('hex'), turma: t.code, lang: t.lang, ...v, createdBy: u.id, createdAt: Date.now() };
    store.db.tasks[task.id] = task; store.save();
    return json(res, 200, { task });
  }
  let tm = p.match(/^\/api\/teacher\/tasks\/([a-f0-9]{12})$/);
  if (tm && M === 'DELETE') {
    need(u, 'professor', 'admin'); const t = store.db.tasks[tm[1]]; if (!t) throw fail(404, 'Tarefa não encontrada');
    if (u.role !== 'admin' && store.db.turmas[t.turma]?.teacherId !== u.id) throw fail(403, 'Esta tarefa não é de uma turma sua');
    delete store.db.tasks[t.id]; store.save(); return json(res, 200, { ok: true });
  }

  // ---- administração
  if (p.startsWith('/api/admin/')) return admin(req, res, p.slice(11), need(u, 'admin'));

  // ---- IA
  if (p === '/api/ai' && M === 'POST') {
    if (!features().ai) throw fail(503, 'IA desativada');
    guestGate(u); const who = actor(req, u);
    if (limited('ai:' + who, 40, 600e3)) throw fail(429, 'Muitas solicitações seguidas. Aguarde um pouco.');
    if (store.usedToday(who, 'ai') >= quota(u, 'ai')) throw fail(429, 'Você atingiu o limite diário de IA. Volte amanhã.');
    const b = await body(req);
    if (!Array.isArray(b.messages) || !b.messages.length) throw fail(400, 'messages obrigatório');
    const text = await claude(b.messages.slice(-30), { max_tokens: b.max_tokens });
    store.usage(who, 'ai'); return json(res, 200, { text });
  }

  // ---- Agora
  if (p === '/api/agora/token' && M === 'POST') {
    if (!features().agora) throw fail(503, 'Sala de vídeo desativada');
    guestGate(u); termsGate(u); if (limited('tok:' + ip, 60, 600e3)) throw fail(429, 'Muitas requisições');
    const b = await body(req); if (!validChannel(b.channel) || b.channel.startsWith('wnt-ai-')) throw fail(400, 'Canal inválido');
    channelAccess(u, b.channel);
    const uid = 100000 + crypto.randomInt(800000);
    const token = RtcTokenBuilder.buildTokenWithUid(CFG.appId, CFG.appCert, b.channel, uid, RtcRole.PUBLISHER, 7200, 7200);
    return json(res, 200, { appId: CFG.appId, channel: b.channel, uid, token });
  }
  if (p === '/api/agora/agent/start' && M === 'POST') {
    if (!features().voiceAgent) throw fail(503, 'Voz ao vivo desativada');
    guestGate(u); termsGate(u); const who = actor(req, u);
    if (limited('agent:' + who, 8, 600e3)) throw fail(429, 'Muitas chamadas seguidas. Aguarde alguns minutos.');
    if ([...sessions.values()].filter(s => s.who === who).length >= 1) throw fail(429, 'Você já tem uma chamada ativa');
    const leftSec = quota(u, 'voice') - store.usedToday(who, 'voiceSec');
    if (leftSec < 30) throw fail(429, 'Seu tempo diário de voz ao vivo acabou. Volte amanhã.');
    const b = await body(req);
    const ctx = { lang: LANGS[b.lang] ? b.lang : 'en', goal: clean(b.goal, 20), profile: clean(b.profile, 20), weak: clean(b.weak, 200), name: clean(u?.name || b.name, 40) };
    const channel = `wnt-ai-${ctx.lang}-${crypto.randomBytes(5).toString('hex')}`;
    const userUid = 10000 + crypto.randomInt(80000), agentUid = 900000 + crypto.randomInt(90000);
    const userToken = RtcTokenBuilder.buildTokenWithUid(CFG.appId, CFG.appCert, channel, userUid, RtcRole.PUBLISHER, 3600, 3600);
    const reqBody = agentBody(ctx, channel, agentUid, userUid);
    const join = rb => fetch(`${CFG.agoraApi}/v2/projects/${CFG.appId}/join`, { method: 'POST', headers: { Authorization: agoraAuth(channel, agentUid), 'Content-Type': 'application/json' }, body: JSON.stringify(rb) });
    let r = await join(reqBody); let j = await r.json().catch(() => ({}));
    if (!r.ok && /headers/i.test(JSON.stringify(j)) && typeof reqBody.properties.llm.headers === 'string') { reqBody.properties.llm.headers = JSON.parse(reqBody.properties.llm.headers); r = await join(reqBody); j = await r.json().catch(() => ({})); }
    if (!r.ok || !j.agent_id) { console.error('[agora] join falhou', r.status, j); throw Object.assign(fail(502, 'A Agora recusou o agente'), { detail: j.detail || j.reason || r.status }); }
    const minutes = Math.max(1, Math.min(CFG.maxSessionMin, Math.floor(leftSec / 60)));
    const timer = setTimeout(() => stopAgent(j.agent_id), minutes * 60e3); timer.unref();
    sessions.set(j.agent_id, { channel, agentUid, who, ip, timer, t0: Date.now() });
    return json(res, 200, { appId: CFG.appId, channel, uid: userUid, token: userToken, agentUid, agentId: j.agent_id, maxSessionMin: minutes });
  }
  if (p === '/api/agora/agent/stop' && M === 'POST') {
    const b = await body(req); const s = typeof b.agentId === 'string' && sessions.get(b.agentId);
    const ok = s && (s.who === actor(req, u) || s.ip === ip) ? await stopAgent(b.agentId) : false;
    return json(res, 200, { stopped: ok });
  }

  // ---- chat da turma
  const cm = p.match(/^\/api\/chat\/([A-Za-z0-9_\-]{3,60})(\/stream)?$/);
  if (cm) {
    if (!S().features.chat) throw fail(503, 'Chat desativado');
    const ch = cm[1], t = channelAccess(u, ch), rm = room(ch);
    if (!cm[2] && M === 'GET') return json(res, 200, { ok: true, turma: t ? { code: t.code, name: t.name } : null, history: history(ch), online: rm.clients.size });
    if (cm[2] && M === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`event: hello\ndata: ${JSON.stringify({ history: history(ch), online: rm.clients.size + 1 })}\n\n`);
      rm.clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { clearInterval(ping); rm.clients.delete(res); if (!rm.clients.size) rooms.delete(ch); else broadcast(rm, 'presence', { online: rm.clients.size }); });
      broadcast(rm, 'presence', { online: rm.clients.size }); return;
    }
    if (!cm[2] && M === 'POST') {
      guestGate(u); if (limited('chat:' + ip, 30, 60e3)) throw fail(429, 'Devagar');
      const b = await body(req, 4096);
      const role = u ? (u.role === 'aluno' ? 'aluno' : 'professor') : 'aluno';
      const msg = { text: clean(b.text, 500), name: clean(u?.name || b.name, 40), role, ts: Date.now(), id: crypto.randomBytes(4).toString('hex'), uid: u?.id };
      if (!msg.text) throw fail(400, 'Texto vazio');
      store.chatPush(ch, msg);
      broadcast(rm, 'chat', pubMsg(msg)); return json(res, 200, { ok: true, id: msg.id });
    }
  }
  throw fail(404, 'Rota não encontrada');
}

// ------------------------------------------------------------------ administração
async function admin(req, res, p, me) {
  const M = req.method, db = store.db;
  if (p === 'stats' && M === 'GET') {
    const users = Object.values(db.users), now = Date.now();
    const days = Object.keys(db.usage).sort().slice(-30).map(d => ({ day: d, ai: db.usage[d].ai || 0, voiceMin: Math.round((db.usage[d].voiceSec || 0) / 60), logins: db.usage[d].logins || 0, active: Object.keys(db.usage[d].who || {}).length }));
    return json(res, 200, {
      version: VERSION, users: users.length, byRole: Object.fromEntries(ROLES.map(r => [r, users.filter(u => u.role === r).length])),
      active7d: users.filter(u => now - (u.lastSeen || 0) < 7 * 864e5).length, turmas: Object.keys(db.turmas).length,
      customStages: Object.values(db.content).reduce((a, g) => a + Object.values(g).reduce((b, x) => b + x.length, 0), 0),
      liveCalls: sessions.size, days, tasks: Object.keys(db.tasks).length, lastBackup: backups.list()[0] || null,
      integrations: { ai: aiOn, agora: agoraOn, azure: !!CFG.azureKey, aiModel: CFG.aiModel, voiceModel: CFG.voiceModel, customerAuth: !!CFG.customerId, google: oauth.enabled().google, apple: oauth.enabled().apple }
    });
  }
  // usuários
  if (p === 'users' && M === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams.get('q')?.toLowerCase() || '';
    const list = Object.values(db.users).filter(u => !q || u.email.includes(q) || u.name.toLowerCase().includes(q)).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)).slice(0, 500)
      .map(u => ({ ...pub(u), summary: summarize(store.getState(u.id)) }));
    return json(res, 200, { users: list });
  }
  if (p === 'users' && M === 'POST') {
    const b = await body(req); const pw = b.password || tempPassword();
    const nu = auth.createUser({ email: b.email, password: pw, name: b.name, role: b.role, turmas: (b.turmas || []).map(x => String(x).toUpperCase()).filter(c => db.turmas[c]) });
    if (!b.password) { nu.mustChange = true; store.save(); }
    return json(res, 200, { user: pub(nu), tempPassword: b.password ? undefined : pw });
  }
  let m = p.match(/^users\/([A-Za-z0-9]+)(\/reset)?$/);
  if (m) {
    const tu = db.users[m[1]]; if (!tu) throw fail(404, 'Usuário não encontrado');
    if (m[2] && M === 'POST') { const pw = tempPassword(); tu.pass = hashPassword(pw); tu.mustChange = true; auth.endUserSessions(tu.id); store.save(); return json(res, 200, { tempPassword: pw }); }
    if (M === 'PATCH') {
      const b = await body(req);
      if (tu.id === me.id && (b.role && b.role !== 'admin' || b.active === false)) throw fail(400, 'Você não pode remover o próprio acesso de administrador');
      if (b.name) tu.name = clean(b.name, 60);
      if (b.role && ROLES.includes(b.role)) tu.role = b.role;
      if (typeof b.active === 'boolean') { tu.active = b.active; if (!b.active) auth.endUserSessions(tu.id); }
      if (Array.isArray(b.turmas)) tu.turmas = b.turmas.map(x => String(x).toUpperCase()).filter(c => db.turmas[c]).slice(0, 10);
      if (b.email && validEmail(b.email)) { const e = b.email.trim().toLowerCase(); if (Object.values(db.users).some(x => x.email === e && x.id !== tu.id)) throw fail(409, 'E-mail já usado'); tu.email = e; }
      store.save(); return json(res, 200, { user: pub(tu) });
    }
    if (M === 'DELETE') {
      if (tu.id === me.id) throw fail(400, 'Você não pode excluir a própria conta por aqui. Use Minha conta.');
      removeUser(tu); return json(res, 200, { ok: true });
    }
  }
  // turmas
  if (p === 'turmas' && M === 'GET') {
    const list = Object.values(db.turmas).map(t => ({ ...t, teacher: publicUser(db.users[t.teacherId]) || null, students: Object.values(db.users).filter(u => (u.turmas || []).includes(t.code) && u.role === 'aluno').length }));
    return json(res, 200, { turmas: list });
  }
  if (p === 'turmas' && M === 'POST') {
    const b = await body(req);
    let code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    if (!code) code = crypto.randomBytes(4).toString('hex').toUpperCase();
    if (code.length < 3) throw fail(400, 'Código curto demais'); if (db.turmas[code]) throw fail(409, 'Código já existe');
    if (!LANG_KEYS.includes(b.lang)) throw fail(400, 'Idioma inválido');
    db.turmas[code] = { code, name: clean(b.name, 80) || code, lang: b.lang, teacherId: db.users[b.teacherId] ? b.teacherId : '', active: true, createdAt: Date.now() };
    store.save(); return json(res, 200, { turma: db.turmas[code] });
  }
  m = p.match(/^turmas\/([A-Z0-9_-]+)$/);
  if (m) {
    const t = db.turmas[m[1]]; if (!t) throw fail(404, 'Turma não encontrada');
    if (M === 'PATCH') { const b = await body(req); if (b.name) t.name = clean(b.name, 80); if (LANG_KEYS.includes(b.lang)) t.lang = b.lang; if (b.teacherId !== undefined) t.teacherId = db.users[b.teacherId] ? b.teacherId : ''; if (typeof b.active === 'boolean') t.active = b.active; store.save(); return json(res, 200, { turma: t }); }
    if (M === 'DELETE') { delete db.turmas[t.code]; for (const u of Object.values(db.users)) u.turmas = (u.turmas || []).filter(c => c !== t.code); for (const k of Object.keys(db.tasks)) if (db.tasks[k].turma === t.code) delete db.tasks[k]; store.save(); return json(res, 200, { ok: true }); }
  }
  // configurações
  if (p === 'settings' && M === 'GET') return json(res, 200, { settings: db.settings });
  if (p === 'settings' && M === 'PUT') {
    const b = await body(req); const s = db.settings;
    if (['open', 'code', 'closed'].includes(b.registration)) s.registration = b.registration;
    if (typeof b.guestAccess === 'boolean') s.guestAccess = b.guestAccess;
    if (b.features) for (const k of ['ai', 'voice', 'video', 'chat']) if (typeof b.features[k] === 'boolean') s.features[k] = b.features[k];
    if (b.quotas) for (const k of ['aiPerDay', 'voiceMinPerDay', 'guestAiPerDay', 'guestVoiceMinPerDay']) { const v = +b.quotas[k]; if (Number.isFinite(v) && v >= 0 && v <= 10000) s.quotas[k] = Math.round(v); }
    if (b.live && typeof b.live === 'object') for (const k of LANG_KEYS) if (b.live[k]) { const link = String(b.live[k].link || '').trim(); s.live[k] = { name: clean(b.live[k].name, 60), link: /^https:\/\//.test(link) ? link.slice(0, 300) : '' }; }
    if (typeof b.announcement === 'string') s.announcement = clean(b.announcement, 280);
    if (typeof b.termsText === 'string') {
      const txt = b.termsText.replace(/\r/g, '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 20000) || DEFAULT_TERMS;
      if (txt !== s.terms.text) s.terms = { version: (s.terms.version || 1) + 1, text: txt, updated: Date.now() };
    }
    store.save(); return json(res, 200, { settings: s });
  }
  // conteúdo da escola
  if (p === 'content' && M === 'GET') return json(res, 200, { content: db.content });
  m = p.match(/^content\/([a-z]{2})\/([a-z]+)$/);
  if (m && M === 'PUT') {
    const [, lang, goal] = m; if (!LANG_KEYS.includes(lang) || !GOAL_KEYS.includes(goal)) throw fail(400, 'Idioma ou objetivo inválido');
    const b = await body(req, 200 * 1024); if (!Array.isArray(b.stages) || b.stages.length > 40) throw fail(400, 'Envie até 40 etapas');
    const out = b.stages.map((x, i) => { try { const st = validStage(x, lang); st.id ||= crypto.randomBytes(4).toString('hex'); return st; } catch (e) { throw fail(400, `Etapa ${i + 1}: ${e.message}`); } });
    db.content[lang] ||= {}; db.content[lang][goal] = out; store.save();
    return json(res, 200, { stages: out });
  }
  // uso
  if (p === 'usage' && M === 'GET') {
    const days = Object.keys(db.usage).sort().slice(-60);
    const top = {}; for (const d of days.slice(-30)) for (const [w, v] of Object.entries(db.usage[d].who || {})) { const t = top[w] ||= { ai: 0, voiceSec: 0 }; t.ai += v.ai || 0; t.voiceSec += v.voiceSec || 0; }
    const rows = Object.entries(top).map(([w, v]) => { const u = w.startsWith('u:') ? db.users[w.slice(2)] : null; return { who: u ? `${u.name} <${u.email}>` : w.startsWith('ip:') ? 'Visitante ' + w.slice(3).replace(/\.\d+$/, '.*') : w, ai: v.ai, voiceMin: Math.round(v.voiceSec / 60) }; }).sort((a, b) => (b.ai + b.voiceMin * 3) - (a.ai + a.voiceMin * 3)).slice(0, 50);
    return json(res, 200, { days: days.map(d => ({ day: d, ai: db.usage[d].ai || 0, voiceMin: Math.round((db.usage[d].voiceSec || 0) / 60), logins: db.usage[d].logins || 0 })), top: rows });
  }
  // testes de integração
  m = p.match(/^test\/(ai|agora)$/);
  if (m && M === 'POST') {
    if (m[1] === 'ai') { if (!aiOn) throw fail(503, 'ANTHROPIC_API_KEY não configurada'); const t = Date.now(); const txt = await claude([{ role: 'user', content: 'Responda apenas: ok' }], { max_tokens: 10 }); return json(res, 200, { ok: true, ms: Date.now() - t, reply: txt.slice(0, 40) }); }
    if (!agoraOn) throw fail(503, 'AGORA_APP_ID e AGORA_APP_CERTIFICATE não configurados');
    const tok = RtcTokenBuilder.buildTokenWithUid(CFG.appId, CFG.appCert, 'wnt-teste', 1, RtcRole.PUBLISHER, 60, 60);
    return json(res, 200, { ok: true, token: tok.slice(0, 12) + '…', note: 'Tokens gerados. A chamada de voz só confirma o Conversational AI Engine ao iniciar uma sessão real.' });
  }
  // cópias de segurança
  if (p === 'backups' && M === 'GET') return json(res, 200, { backups: backups.list(), keep: backups.keep });
  if (p === 'backups' && M === 'POST') { const r = backups.create(true); return json(res, 200, { backup: r, backups: backups.list() }); }
  m = p.match(/^backups\/([A-Za-z0-9_.-]+)$/);
  if (m && M === 'GET') {
    const f = backups.file(m[1]); if (!f || !fs.existsSync(f)) throw fail(404, 'Cópia não encontrada');
    res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${m[1]}"`, 'Cache-Control': 'no-store' });
    return fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
  }
  if (p === 'export.csv' && M === 'GET') {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['nome', 'email', 'papel', 'ativo', 'turmas', 'idioma', 'etapas_validadas', 'tentativas', 'media_recente', 'fragilidades', 'ultimo_acesso'].join(',')];
    for (const u of Object.values(db.users)) {
      const sm = summarize(store.getState(u.id)); const langs = Object.keys(sm); if (!langs.length) langs.push('');
      for (const l of langs) { const x = sm[l] || {}; rows.push([u.name, u.email, u.role, u.active, (u.turmas || []).join(' '), l, x.validated ?? '', x.attempts ?? '', x.avg ?? '', (x.weak || []).map(w => `${w.k} ${w.s}%`).join(' '), u.lastSeen ? new Date(u.lastSeen).toISOString() : ''].map(esc).join(',')); }
    }
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="walkntalk-alunos.csv"', 'Cache-Control': 'no-store' });
    return res.end('﻿' + rows.join('\n'));
  }
  throw fail(404, 'Rota de administração não encontrada');
}

// ------------------------------------------------------------------ HTTP
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN', 'Permissions-Policy': 'microphone=(self), camera=(self), display-capture=(self)' };
async function handle(req, res) {
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  try {
    if (p.startsWith('/api/')) {
      if (p !== '/api/auth/oauth/apple/callback' && !originOk(req)) throw fail(403, 'Origem não permitida');
      return await api(req, res, p, auth.user(req));
    }
    if (p === '/healthz') return json(res, 200, { ok: true, version: VERSION, commit: E.WNT_COMMIT || '' });
    let rel = p === '/' ? 'index.html' : p === '/admin' || p === '/admin/' ? 'admin.html' : decodeURIComponent(p.slice(1));
    let f = path.normalize(path.join(PUB, rel));
    if (!f.startsWith(PUB + path.sep)) throw fail(403, 'Proibido');
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    if (!fs.existsSync(f)) throw fail(503, 'App ainda não foi gerado. Rode npm run build.');
    const ext = path.extname(f), base = path.basename(f);
    const cache = ext === '.html' || base === 'sw.js' || base === 'manifest.webmanifest' || base === 'catalog.json' ? 'no-cache' : 'public, max-age=604800';
    const stream = fs.createReadStream(f);
    stream.on('error', e => { console.error('[estático]', f, e.message); if (!res.headersSent) json(res, 500, { error: 'Erro ao ler arquivo' }); else res.destroy(); });
    stream.on('open', () => { res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ...SEC, ...(base === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) }); stream.pipe(res); });
  } catch (e) {
    const code = e.code >= 400 && e.code < 600 ? e.code : 500;
    if (code === 500) console.error('[erro]', p, e);
    if (!res.headersSent) json(res, code, { error: code === 500 ? 'Erro interno' : e.message, detail: e.detail });
  }
}

// ------------------------------------------------------------------ início
if (require.main === module) {
  const [cmd, a1, a2] = process.argv.slice(2);
  if (cmd === 'create-admin') {
    if (!a1 || !a2) { console.log('uso: node server.js create-admin email senha'); process.exit(1); }
    auth.ensureAdmin(a1, a2, false); store.flush(); console.log('Administrador pronto:', a1); process.exit(0);
  }
  if (cmd === 'restore') {
    if (!a1) { console.log('uso: node server.js restore <arquivo.json.gz>   (pare o servidor antes)'); process.exit(1); }
    const r = Backups.restore(path.resolve(a1), CFG.dataDir);
    console.log(`Restaurado: ${r.users} conta(s), ${r.states} progresso(s), cópia de ${new Date(r.at).toLocaleString('pt-BR')}. Reinicie o servidor.`); process.exit(0);
  }
  if (E.ADMIN_EMAIL && E.ADMIN_PASSWORD && !Object.values(store.db.users).some(u => u.role === 'admin')) { auth.ensureAdmin(E.ADMIN_EMAIL, E.ADMIN_PASSWORD); console.log('Administrador inicial criado:', E.ADMIN_EMAIL); }
  backups.schedule();
  setInterval(() => remindersTick().catch(e => console.error('[lembretes]', e.message)), 5 * 60e3).unref();
  const server = http.createServer(handle);
  server.listen(CFG.port, CFG.host, () => console.log(`Walk n' Talk ${VERSION} em http://${CFG.host}:${CFG.port} · IA: ${aiOn ? 'sim' : 'não'} · Agora: ${agoraOn ? 'sim' : 'não'} · Azure: ${CFG.azureKey ? 'sim' : 'não'} · dados: ${CFG.dataDir}`));
  const bye = async () => { for (const id of [...sessions.keys()]) await stopAgent(id); store.flush(); process.exit(0); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
module.exports = { handle, store, auth, agentBody, summarize, CFG, backups, push, remindersTick };
