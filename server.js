/* ==========================================================================
   Walk n' Talk · servidor (Node 18+, sem framework e sem dependências nativas)
   App:       /            app do aluno (PWA)          /admin   painel de administração
   Público:   GET  /api/config · GET /api/content
   Contas:    POST /api/auth/register|login|logout · GET /api/auth/me
   Aluno:     GET|PUT /api/me/state · POST /api/me/turma · PATCH /api/me
   Professor: GET  /api/teacher/overview
   Admin:     /api/admin/* (stats, users, turmas, settings, content, usage, test, export.csv)
   IA/Agora:  POST /api/ai · /api/agora/token · /api/agora/agent/start|stop
   Turma:     POST /api/chat/:canal · GET /api/chat/:canal/stream (SSE)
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
  maxSessionMin: +E.MAX_SESSION_MIN || 15, origins: (E.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
};
const agoraOn = !!(CFG.appId && CFG.appCert);
const aiOn = !!CFG.anthropicKey;
const PUB = path.join(__dirname, 'public');
const store = new Store(CFG.dataDir);
const auth = new Auth(store);
const S = () => store.db.settings;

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
  if (CFG.azureKey) props.tts = { vendor: 'microsoft', params: { key: CFG.azureKey, region: CFG.azureRegion, voice_name: L.azureVoice, speed: ctx.profile === 'dyslexia' ? 0.85 : 1 } };
  else { presets.push('openai_tts_1'); props.tts = { params: { voice: L.openaiVoice } }; }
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

// ------------------------------------------------------------------ chat da turma (SSE, em memória)
const rooms = new Map();
function room(ch) { if (!rooms.has(ch)) rooms.set(ch, { msgs: [], clients: new Set() }); return rooms.get(ch); }
function broadcast(rm, ev, data) { const s = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of rm.clients) c.write(s); }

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
    user: publicUser(u), remaining: { ai: Math.max(0, quota(u, 'ai') - store.usedToday(who, 'ai')), voiceMin: Math.max(0, Math.floor((quota(u, 'voice') - store.usedToday(who, 'voiceSec')) / 60)) }
  };
}

// ------------------------------------------------------------------ rotas da API
async function api(req, res, p, u) {
  const ip = ipOf(req), M = req.method;
  // ---- público
  if (p === '/api/config' && M === 'GET') return json(res, 200, publicConfig(req, u));
  if (p === '/api/content' && M === 'GET') return json(res, 200, { content: store.db.content });

  // ---- contas
  if (p === '/api/auth/register' && M === 'POST') {
    if (limited('reg:' + ip, 8, 3600e3)) throw fail(429, 'Muitos cadastros deste endereço. Tente mais tarde.');
    const b = await body(req); const reg = S().registration;
    if (reg === 'closed') throw fail(403, 'Cadastros fechados. Peça uma conta à escola.');
    const code = String(b.turma || '').trim().toUpperCase();
    if (code && !store.db.turmas[code]?.active) throw fail(400, 'Código de turma não encontrado');
    if (reg === 'code' && !code) throw fail(400, 'Informe o código da sua turma');
    const nu = auth.createUser({ email: b.email, password: b.password, name: clean(b.name, 60), turmas: code ? [code] : [] });
    const token = auth.startSession(nu.id); store.usage(null, 'logins');
    return json(res, 200, { user: publicUser(nu) }, { 'Set-Cookie': sessionCookie(req, token, 30 * 86400) });
  }
  if (p === '/api/auth/login' && M === 'POST') {
    if (limited('login:' + ip, 12, 600e3)) throw fail(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const b = await body(req); const lu = auth.login(b.email, b.password);
    if (!lu) throw fail(401, 'E-mail ou senha incorretos');
    const token = auth.startSession(lu.id); store.usage(null, 'logins');
    return json(res, 200, { user: publicUser(lu) }, { 'Set-Cookie': sessionCookie(req, token, 30 * 86400) });
  }
  if (p === '/api/auth/logout' && M === 'POST') { auth.endSession(req); return json(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) }); }
  if (p === '/api/auth/me' && M === 'GET') return json(res, 200, { user: publicUser(u) });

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
    return json(res, 200, { user: publicUser(u), turma: { code: t.code, name: t.name, lang: t.lang } });
  }
  if (p === '/api/me' && M === 'PATCH') {
    need(u); const b = await body(req);
    if (b.name) u.name = clean(b.name, 60);
    if (b.password) {
      if (!auth.login(u.email, b.currentPassword || '')) throw fail(403, 'Senha atual incorreta');
      if (!validPassword(b.password)) throw fail(400, 'A nova senha precisa ter pelo menos 8 caracteres');
      u.pass = hashPassword(b.password); delete u.mustChange;
    }
    store.save(); return json(res, 200, { user: publicUser(u) });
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
    guestGate(u); if (limited('tok:' + ip, 60, 600e3)) throw fail(429, 'Muitas requisições');
    const b = await body(req); if (!validChannel(b.channel)) throw fail(400, 'Canal inválido');
    const uid = 100000 + crypto.randomInt(800000);
    const token = RtcTokenBuilder.buildTokenWithUid(CFG.appId, CFG.appCert, b.channel, uid, RtcRole.PUBLISHER, 7200, 7200);
    return json(res, 200, { appId: CFG.appId, channel: b.channel, uid, token });
  }
  if (p === '/api/agora/agent/start' && M === 'POST') {
    if (!features().voiceAgent) throw fail(503, 'Voz ao vivo desativada');
    guestGate(u); const who = actor(req, u);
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
    const rm = room(cm[1]);
    if (cm[2] && M === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`event: hello\ndata: ${JSON.stringify({ history: rm.msgs, online: rm.clients.size + 1 })}\n\n`);
      rm.clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { clearInterval(ping); rm.clients.delete(res); broadcast(rm, 'presence', { online: rm.clients.size }); });
      broadcast(rm, 'presence', { online: rm.clients.size }); return;
    }
    if (!cm[2] && M === 'POST') {
      guestGate(u); if (limited('chat:' + ip, 30, 60e3)) throw fail(429, 'Devagar');
      const b = await body(req, 4096);
      const role = u ? (u.role === 'aluno' ? 'aluno' : 'professor') : 'aluno';
      const msg = { text: clean(b.text, 500), name: clean(u?.name || b.name, 40), role, ts: Date.now(), id: crypto.randomBytes(4).toString('hex') };
      if (!msg.text) throw fail(400, 'Texto vazio');
      rm.msgs.push(msg); if (rm.msgs.length > 50) rm.msgs.shift();
      broadcast(rm, 'chat', msg); return json(res, 200, { ok: true, id: msg.id });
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
      liveCalls: sessions.size, days,
      integrations: { ai: aiOn, agora: agoraOn, azure: !!CFG.azureKey, aiModel: CFG.aiModel, voiceModel: CFG.voiceModel, customerAuth: !!CFG.customerId }
    });
  }
  // usuários
  if (p === 'users' && M === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams.get('q')?.toLowerCase() || '';
    const list = Object.values(db.users).filter(u => !q || u.email.includes(q) || u.name.toLowerCase().includes(q)).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)).slice(0, 500)
      .map(u => ({ ...publicUser(u), summary: summarize(store.getState(u.id)) }));
    return json(res, 200, { users: list });
  }
  if (p === 'users' && M === 'POST') {
    const b = await body(req); const pw = b.password || tempPassword();
    const nu = auth.createUser({ email: b.email, password: pw, name: b.name, role: b.role, turmas: (b.turmas || []).map(x => String(x).toUpperCase()).filter(c => db.turmas[c]) });
    if (!b.password) { nu.mustChange = true; store.save(); }
    return json(res, 200, { user: publicUser(nu), tempPassword: b.password ? undefined : pw });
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
      store.save(); return json(res, 200, { user: publicUser(tu) });
    }
    if (M === 'DELETE') {
      if (tu.id === me.id) throw fail(400, 'Você não pode excluir a própria conta');
      auth.endUserSessions(tu.id); delete db.users[tu.id]; store.delState(tu.id);
      for (const t of Object.values(db.turmas)) if (t.teacherId === tu.id) t.teacherId = '';
      store.save(); return json(res, 200, { ok: true });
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
    if (M === 'DELETE') { delete db.turmas[t.code]; for (const u of Object.values(db.users)) u.turmas = (u.turmas || []).filter(c => c !== t.code); store.save(); return json(res, 200, { ok: true }); }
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
      if (!originOk(req)) throw fail(403, 'Origem não permitida');
      return await api(req, res, p, auth.user(req));
    }
    if (p === '/healthz') return json(res, 200, { ok: true, version: VERSION, commit: E.WNT_COMMIT || '' });
    let rel = p === '/' ? 'index.html' : p === '/admin' || p === '/admin/' ? 'admin.html' : decodeURIComponent(p.slice(1));
    let f = path.normalize(path.join(PUB, rel));
    if (!f.startsWith(PUB + path.sep)) throw fail(403, 'Proibido');
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    const ext = path.extname(f), base = path.basename(f);
    const cache = ext === '.html' || base === 'sw.js' || base === 'manifest.webmanifest' ? 'no-cache' : 'public, max-age=604800';
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, ...SEC, ...(base === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) });
    fs.createReadStream(f).pipe(res);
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
  if (E.ADMIN_EMAIL && E.ADMIN_PASSWORD && !Object.values(store.db.users).some(u => u.role === 'admin')) { auth.ensureAdmin(E.ADMIN_EMAIL, E.ADMIN_PASSWORD); console.log('Administrador inicial criado:', E.ADMIN_EMAIL); }
  const server = http.createServer(handle);
  server.listen(CFG.port, CFG.host, () => console.log(`Walk n' Talk ${VERSION} em http://${CFG.host}:${CFG.port} · IA: ${aiOn ? 'sim' : 'não'} · Agora: ${agoraOn ? 'sim' : 'não'} · Azure: ${CFG.azureKey ? 'sim' : 'não'} · dados: ${CFG.dataDir}`));
  const bye = async () => { for (const id of [...sessions.keys()]) await stopAgent(id); store.flush(); process.exit(0); };
  process.on('SIGTERM', bye); process.on('SIGINT', bye);
}
module.exports = { handle, store, auth, agentBody, summarize, CFG };
