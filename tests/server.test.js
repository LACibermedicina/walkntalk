/* Testes do servidor: node --test tests/  (usa serviços simulados de IA e Agora) */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const calls = [];
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    let parsed = null; try { parsed = b ? JSON.parse(b) : null; } catch (e) { parsed = Object.fromEntries(new URLSearchParams(b)); }
    calls.push({ url: req.url, body: parsed });
    if (req.url === '/google/token' || req.url === '/apple/token') {
      // o "código" de teste já traz as declarações do id_token; o Apple confere o client_secret assinado
      if (req.url === '/apple/token') {
        const [h, pl, sig] = String(parsed.client_secret).split('.');
        const ok = require('crypto').verify('sha256', Buffer.from(`${h}.${pl}`), { key: appleKey.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
        const claims = JSON.parse(Buffer.from(pl, 'base64url'));
        if (!ok || claims.iss !== 'TEAM123' || claims.sub !== 'pro.m3d.walkntalk.web') { res.statusCode = 400; return res.end('{"error":"invalid_client"}'); }
      }
      if (parsed.code === 'recusar') { res.statusCode = 400; return res.end('{"error":"invalid_grant"}'); }
      return res.end(JSON.stringify({ id_token: `eyJhbGciOiJSUzI1NiJ9.${parsed.code}.assinatura` }));
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.url.includes('/join')) return res.end(JSON.stringify({ agent_id: 'AG1', status: 'RUNNING' }));
    if (req.url.includes('/leave')) return res.end('{}');
    if (req.url.includes('/v1/messages')) return res.end(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }));
    if (req.url.startsWith('/push/')) { Object.assign(calls.at(-1), { auth: req.headers.authorization, ttl: req.headers.ttl }); res.statusCode = req.url.includes('gone') ? 410 : 201; return res.end(); }
    res.end('{}');
  });
});
let base, srv, cookieA = '', cookieB = '';
const appleKey = require('crypto').generateKeyPairSync('ec', { namedCurve: 'P-256' });
const app = () => require('../server.js');
const req = (method, p, data, cookie = '') => new Promise((ok, bad) => {
  const payload = data ? JSON.stringify(data) : '';
  const r = http.request(base + p, { method, headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), Cookie: cookie } }, res => {
    let b = ''; res.on('data', c => b += c); res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { } ok({ status: res.statusCode, body: j, raw: b, location: res.headers.location || '', cookie: (res.headers['set-cookie'] || [''])[0].split(';')[0] }); });
  });
  r.on('error', bad); if (payload) r.write(payload); r.end();
});

test.before(async () => {
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const mb = `http://127.0.0.1:${mock.address().port}`;
  Object.assign(process.env, { DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'wnt-')), AGORA_APP_ID: '0123456789abcdef0123456789abcdef', AGORA_APP_CERTIFICATE: 'fedcba9876543210fedcba9876543210', ANTHROPIC_API_KEY: 'sk-test', AGORA_API_BASE: mb, ANTHROPIC_BASE: mb, PUSH_HOSTS: `127.0.0.1:${mock.address().port}`, PUSH_ALLOW_HTTP: '1',
    GOOGLE_CLIENT_ID: 'g-id.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'g-secret', GOOGLE_TOKEN_URL: mb + '/google/token',
    APPLE_CLIENT_ID: 'pro.m3d.walkntalk.web', APPLE_TEAM_ID: 'TEAM123', APPLE_KEY_ID: 'KEY123', APPLE_PRIVATE_KEY: appleKey.privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n'), APPLE_TOKEN_URL: mb + '/apple/token' });
  const app = require('../server.js');
  app.auth.ensureAdmin('admin@escola.com', 'senha-admin-1');
  srv = http.createServer(app.handle); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
test.after(() => { srv.close(); mock.close(); });

test('config pública', async () => {
  const r = await req('GET', '/api/config');
  assert.equal(r.status, 200); assert.equal(r.body.app, "Walk n' Talk"); assert.equal(r.body.ai, true); assert.equal(r.body.user, null);
});
test('login do admin e rotas protegidas', async () => {
  assert.equal((await req('GET', '/api/admin/stats')).status, 401);
  assert.equal((await req('POST', '/api/auth/login', { email: 'admin@escola.com', password: 'errada-123' })).status, 401);
  const r = await req('POST', '/api/auth/login', { email: 'admin@escola.com', password: 'senha-admin-1' });
  assert.equal(r.status, 200); cookieA = r.cookie; assert.match(cookieA, /^wnt_sid=/);
  const s = await req('GET', '/api/admin/stats', null, cookieA); assert.equal(s.status, 200); assert.equal(s.body.byRole.admin, 1);
});
test('turma, cadastro de aluno e progresso', async () => {
  const t = await req('POST', '/api/admin/turmas', { code: 'ING-A1', name: 'Inglês A1', lang: 'en' }, cookieA); assert.equal(t.status, 200);
  const bad = await req('POST', '/api/auth/register', { email: 'x@y.com', password: '123', name: 'X', acceptTerms: true }); assert.equal(bad.status, 400);
  const noTerms = await req('POST', '/api/auth/register', { email: 'x@y.com', password: 'senha-boa-12', name: 'X' }); assert.equal(noTerms.status, 400); assert.match(noTerms.body.error, /termo/);
  const r = await req('POST', '/api/auth/register', { email: 'aluno@escola.com', password: 'senha-aluno-1', name: 'Ana', turma: 'ing-a1', acceptTerms: true });
  assert.equal(r.body.user.termsOk, true);
  assert.equal(r.status, 200); cookieB = r.cookie; assert.deepEqual(r.body.user.turmas, ['ING-A1']);
  assert.equal((await req('GET', '/api/admin/stats', null, cookieB)).status, 403);
  const st = { upd: 10, langs: { en: { goal: 'career', st: { 'career.0': { b: 90, n: 2 } }, ph: { th: { s: 60, n: 3 } }, hist: [{ t: 1, s: 80 }, { t: 2, s: 90 }] } } };
  assert.equal((await req('PUT', '/api/me/state', { state: st }, cookieB)).status, 200);
  const old = await req('PUT', '/api/me/state', { state: { ...st, upd: 5 } }, cookieB); assert.equal(old.status, 409);
  const g = await req('GET', '/api/me/state', null, cookieB); assert.equal(g.body.state.upd, 10);
  const ov = await req('GET', '/api/teacher/overview', null, cookieA);
  assert.equal(ov.body.turmas[0].students[0].progress.validated, 1); assert.equal(ov.body.turmas[0].students[0].progress.avg, 85);
});
test('conteúdo da escola é validado', async () => {
  const bad = await req('PUT', '/api/admin/content/en/career', { stages: [{ s: 'Hello world', ph: 'th:think' }] }, cookieA);
  assert.equal(bad.status, 400); assert.match(bad.body.error, /fora da frase/);
  const ok = await req('PUT', '/api/admin/content/en/career', { stages: [{ t: 'Teste', s: 'I think we are ready.', tr: 'Acho que estamos prontos.', ph: 'th:think' }] }, cookieA);
  assert.equal(ok.status, 200);
  const zh = await req('PUT', '/api/admin/content/zh/daily', { stages: [{ s: '你好', py: 'nǐ', ph: 't3:你' }] }, cookieA); assert.equal(zh.status, 400);
  const c = await req('GET', '/api/content'); assert.equal(c.body.content.en.career[0].t, 'Teste');
});
test('cotas de IA e configurações', async () => {
  const s = await req('PUT', '/api/admin/settings', { quotas: { aiPerDay: 1, guestAiPerDay: 0 }, features: { ai: true } }, cookieA); assert.equal(s.status, 200);
  assert.equal((await req('POST', '/api/ai', { messages: [{ role: 'user', content: 'oi' }] }, cookieB)).status, 200);
  assert.equal((await req('POST', '/api/ai', { messages: [{ role: 'user', content: 'oi' }] }, cookieB)).status, 429);
  assert.equal((await req('POST', '/api/ai', { messages: [{ role: 'user', content: 'oi' }] })).status, 429);
  await req('PUT', '/api/admin/settings', { guestAccess: false }, cookieA);
  assert.equal((await req('POST', '/api/ai', { messages: [{ role: 'user', content: 'oi' }] })).status, 401);
});
test('agente de voz: início, prompt montado no servidor e parada', async () => {
  const r = await req('POST', '/api/agora/agent/start', { lang: 'es', goal: 'health', profile: 'standard', weak: '/r/ 50%' }, cookieB);
  assert.equal(r.status, 200); assert.equal(r.body.agentId, 'AG1');
  const join = calls.find(c => c.url.includes('/join'));
  assert.match(join.body.properties.llm.system_messages[0].content, /Lucía/);
  assert.match(join.body.properties.llm.system_messages[0].content, /Ana/);
  assert.equal((await req('POST', '/api/agora/agent/start', { lang: 'es' }, cookieB)).status, 429);
  assert.equal((await req('POST', '/api/agora/agent/stop', { agentId: 'AG1' }, cookieB)).body.stopped, true);
});
test('admin: senha temporária, papel, exportação', async () => {
  const u = await req('POST', '/api/admin/users', { email: 'prof@escola.com', name: 'Prof Teste', role: 'professor' }, cookieA);
  assert.equal(u.status, 200); assert.ok(u.body.tempPassword);
  const l = await req('POST', '/api/auth/login', { email: 'prof@escola.com', password: u.body.tempPassword }); assert.equal(l.status, 200);
  assert.equal(l.body.user.mustChange, true);
  assert.equal((await req('PATCH', '/api/me', { currentPassword: 'errada-000', password: 'nova-senha-1' }, l.cookie)).status, 403);
  const ch = await req('PATCH', '/api/me', { currentPassword: u.body.tempPassword, password: 'nova-senha-1' }, l.cookie);
  assert.equal(ch.status, 200); assert.equal(ch.body.user.mustChange, false);
  assert.equal((await req('POST', '/api/auth/login', { email: 'prof@escola.com', password: 'nova-senha-1' })).status, 200);
  const p = await req('PATCH', '/api/admin/users/' + u.body.user.id, { role: 'aluno' }, cookieA); assert.equal(p.body.user.role, 'aluno');
  const me = (await req('GET', '/api/auth/me', null, cookieA)).body.user;
  assert.equal((await req('PATCH', '/api/admin/users/' + me.id, { role: 'aluno' }, cookieA)).status, 400);
  const csv = await req('GET', '/api/admin/export.csv', null, cookieA); assert.match(csv.raw, /aluno@escola.com/);
});
test('estáticos e travessia de diretório', async () => {
  assert.equal((await req('GET', '/healthz')).status, 200);
  const t = await req('GET', '/%2e%2e/server.js'); assert.doesNotMatch(t.raw, /require\(/);
  const enc = await req('GET', '/..%2fserver.js'); assert.doesNotMatch(enc.raw, /require\(/);
});

// ---------------------------------------------------------------- 0.4.0
const crypto = require('crypto');
const zlib = require('zlib');
let cookieC = '', taskId = '';
test('chat da turma: só membros; salas avulsas continuam abertas; histórico persiste', async () => {
  await req('PUT', '/api/admin/settings', { guestAccess: true }, cookieA);
  assert.equal((await req('GET', '/api/chat/wnt-en-ING-A1')).status, 401);
  assert.equal((await req('GET', '/api/chat/wnt-en-ing-a1/stream')).status, 401);
  const c = await req('POST', '/api/auth/register', { email: 'carlos@escola.com', password: 'senha-carlos-1', name: 'Carlos', acceptTerms: true }); cookieC = c.cookie;
  const deny = await req('GET', '/api/chat/wnt-en-ING-A1', null, cookieC); assert.equal(deny.status, 403); assert.match(deny.body.error, /ING-A1/);
  assert.equal((await req('POST', '/api/chat/wnt-en-ING-A1', { text: 'oi' }, cookieC)).status, 403);
  assert.equal((await req('POST', '/api/agora/token', { channel: 'wnt-en-ING-A1' }, cookieC)).status, 403);
  assert.equal((await req('POST', '/api/agora/token', { channel: 'wnt-ai-en-abc' }, cookieB)).status, 400);
  const ok = await req('POST', '/api/chat/wnt-en-ING-A1', { text: 'Hello class' }, cookieB); assert.equal(ok.status, 200);
  const h = await req('GET', '/api/chat/wnt-en-ING-A1', null, cookieB); assert.equal(h.status, 200); assert.equal(h.body.history[0].text, 'Hello class'); assert.equal(h.body.history[0].uid, undefined);
  assert.equal((await req('GET', '/api/chat/wnt-en-ING-A1', null, cookieA)).status, 200);
  assert.equal((await req('POST', '/api/chat/wnt-en-SALA77', { text: 'livre', name: 'Visitante' })).status, 200);
  assert.equal((await req('POST', '/api/agora/token', { channel: 'wnt-en-ING-A1' }, cookieB)).status, 200);
  app().store.flush(); const disk = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'chat.json'), 'utf8'));
  assert.equal(disk['wnt-en-ING-A1'][0].text, 'Hello class');
});
test('termo de uso: nova versão pede novo aceite antes da voz ao vivo', async () => {
  const t = await req('GET', '/api/terms'); assert.equal(t.status, 200); assert.match(t.body.text, /LGPD/);
  await req('PUT', '/api/admin/settings', { termsText: 'Termo novo da escola.' }, cookieA);
  const t2 = await req('GET', '/api/terms'); assert.equal(t2.body.version, t.body.version + 1);
  assert.equal((await req('GET', '/api/auth/me', null, cookieB)).body.user.termsOk, false);
  const r = await req('POST', '/api/agora/agent/start', { lang: 'en' }, cookieB); assert.equal(r.status, 403); assert.equal(r.body.detail, 'terms');
  assert.equal((await req('POST', '/api/me/terms', { version: t.body.version }, cookieB)).status, 409);
  const a = await req('POST', '/api/me/terms', { version: t2.body.version }, cookieB); assert.equal(a.body.user.termsOk, true);
});
test('tarefas: professor passa etapas, aluno vê o progresso', async () => {
  const bad = await req('POST', '/api/teacher/tasks', { turma: 'ING-A1', title: 'X', items: ['career.99'] }, cookieA); assert.equal(bad.status, 400);
  const empty = await req('POST', '/api/teacher/tasks', { turma: 'ING-A1', title: 'X', items: [] }, cookieA); assert.equal(empty.status, 400);
  assert.equal((await req('POST', '/api/teacher/tasks', { turma: 'ING-A1', title: 'X', items: ['career.0'] }, cookieB)).status, 403);
  const r = await req('POST', '/api/teacher/tasks', { turma: 'ing-a1', title: 'Reunião', note: 'Até sexta', due: '2099-01-10', items: ['career.0', 'career.1'] }, cookieA);
  assert.equal(r.status, 200); taskId = r.body.task.id; assert.equal(r.body.task.lang, 'en');
  const mine = await req('GET', '/api/me/tasks', null, cookieB); assert.equal(mine.body.tasks.length, 1);
  assert.equal(mine.body.tasks[0].progress.done, 1); assert.equal(mine.body.tasks[0].progress.total, 2);
  assert.equal((await req('GET', '/api/me/tasks', null, cookieC)).body.tasks.length, 0);
  const tv = await req('GET', '/api/teacher/tasks', null, cookieA); assert.equal(tv.body.tasks[0].students[0].done, 1); assert.equal(tv.body.tasks[0].complete, 0);
});
test('lembretes: assinatura validada, aviso VAPID assinado e texto do lembrete', async () => {
  const mp = mock.address().port;
  assert.equal((await req('PUT', '/api/me/reminder', { on: true, hour: 19, tz: 180, subscription: { endpoint: 'https://evil.example/x' } }, cookieB)).status, 400);
  const r = await req('PUT', '/api/me/reminder', { on: true, hour: 19, tz: 180, subscription: { endpoint: `http://127.0.0.1:${mp}/push/abc` } }, cookieB);
  assert.equal(r.status, 200); assert.equal(r.body.user.reminder.on, true); assert.equal(r.body.user.devices, 1);
  const text = await req('GET', '/api/me/reminder', null, cookieB); assert.match(text.body.title, /Ana/); assert.match(text.body.body, /tarefa/);
  const at = Date.UTC(2030, 0, 15, 22, 10); // 19h10 em Brasília (UTC-3)
  const n0 = calls.filter(c => c.url === '/push/abc').length;
  assert.equal(await app().remindersTick(at), 1);
  assert.equal(await app().remindersTick(at + 60e3), 0); // uma vez por dia
  assert.equal(await app().remindersTick(Date.UTC(2030, 0, 16, 12)), 0); // fora do horário
  const sent = calls.filter(c => c.url === '/push/abc'); assert.equal(sent.length, n0 + 1);
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(sent.at(-1).auth); assert.ok(m);
  const [h, b, sig] = m[1].split('.'); const pk = Buffer.from(m[2], 'base64url');
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pk.subarray(1, 33).toString('base64url'), y: pk.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${b}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, `http://127.0.0.1:${mp}`);
  assert.equal((await req('GET', '/api/config')).body.pushKey, m[2]);
  // assinatura expirada é removida
  await req('PUT', '/api/me/reminder', { subscription: { endpoint: `http://127.0.0.1:${mp}/push/gone` } }, cookieB);
  await req('POST', '/api/me/reminder/test', null, cookieB);
  assert.equal((await req('GET', '/api/auth/me', null, cookieB)).body.user.devices, 1);
});
test('backups: cópia, download e restauração', async () => {
  const r = await req('POST', '/api/admin/backups', null, cookieA); assert.equal(r.status, 200); assert.ok(r.body.backup.name);
  assert.equal((await req('GET', '/api/admin/backups', null, cookieB)).status, 403);
  assert.equal((await req('GET', '/api/admin/backups/..%2fdb.json', null, cookieA)).status, 404);
  const file = path.join(process.env.DATA_DIR, 'backups', r.body.backup.name);
  const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(file))); assert.ok(snap.db.users); assert.ok(Object.keys(snap.states).length >= 1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wnt-rest-'));
  const { Backups } = require('../lib/backup'); const out = Backups.restore(file, dir);
  assert.ok(out.users >= 3); assert.ok(fs.existsSync(path.join(dir, 'db.json'))); assert.ok(fs.existsSync(path.join(dir, 'chat.json')));
});
test('LGPD: baixar e excluir os próprios dados', async () => {
  const ex = await req('GET', '/api/me/export', null, cookieB); assert.equal(ex.status, 200);
  assert.equal(ex.body.conta.email, 'aluno@escola.com'); assert.equal(ex.body.conta.pass, undefined); assert.ok(ex.body.progresso.langs.en); assert.equal(ex.body.chat[0].text, 'Hello class');
  const wrong = await req('DELETE', '/api/me', { password: 'errada-999' }, cookieB); assert.equal(wrong.status, 403, 'resp: ' + wrong.raw);
  const me = (await req('GET', '/api/auth/me', null, cookieA)).body.user;
  assert.equal((await req('DELETE', '/api/me', { password: 'senha-admin-1' }, cookieA)).status, 400); // único admin
  const d = await req('DELETE', '/api/me', { password: 'senha-aluno-1' }, cookieB); assert.equal(d.status, 200);
  assert.equal((await req('POST', '/api/auth/login', { email: 'aluno@escola.com', password: 'senha-aluno-1' })).status, 401);
  assert.equal((await req('GET', '/api/chat/wnt-en-ING-A1', null, cookieA)).body.history.length, 0);
  assert.ok(me.id);
});
test('exclusão da turma apaga as tarefas dela', async () => {
  assert.equal((await req('DELETE', '/api/admin/turmas/ING-A1', null, cookieA)).status, 200);
  assert.equal((await req('GET', '/api/teacher/tasks', null, cookieA)).body.tasks.length, 0);
});

// ---------------------------------------------------------------- 0.5.0 · Google e Apple
const b64j = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const form = (p, data) => new Promise((ok, bad) => {
  const payload = new URLSearchParams(data).toString();
  const r = http.request(base + p, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(payload), Origin: 'https://appleid.apple.com' } }, res => { res.resume(); res.on('end', () => ok({ status: res.statusCode, location: res.headers.location || '' })); });
  r.on('error', bad); r.write(payload); r.end();
});
async function startFlow(prov, q = '') {
  const r = await req('GET', `/api/auth/oauth/${prov}/start${q}`); assert.equal(r.status, 302);
  return new URL(r.location);
}
const hashOf = loc => new URLSearchParams(new URL(loc, base).hash.slice(1));
let cookieG = '';
test('Google: configuração, PKCE e redirecionamento', async () => {
  await req('PUT', '/api/admin/settings', { registration: 'open' }, cookieA);
  assert.deepEqual((await req('GET', '/api/config')).body.oauth, { google: true, apple: true });
  const u = await startFlow('google', '?terms=1');
  assert.equal(u.hostname, 'accounts.google.com');
  assert.equal(u.searchParams.get('client_id'), 'g-id.apps.googleusercontent.com');
  assert.equal(u.searchParams.get('redirect_uri'), `${base}/api/auth/oauth/google/callback`);
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); assert.ok(u.searchParams.get('nonce'));
});
test('Google: conta nova exige o termo; com termo, cria sem senha e entra pelo código de uso único', async () => {
  const claims = n => ({ iss: 'https://accounts.google.com', aud: 'g-id.apps.googleusercontent.com', exp: Math.floor(Date.now() / 1000) + 600, nonce: n, sub: 'g-111', email: 'Nova@Gmail.com', email_verified: true, name: 'Nova Pessoa' });
  let u = await startFlow('google', '?terms=0');
  let cb = await req('GET', `/api/auth/oauth/google/callback?state=${u.searchParams.get('state')}&code=${b64j(claims(u.searchParams.get('nonce')))}`);
  assert.equal(cb.status, 303); assert.match(hashOf(cb.location).get('erro'), /termo/);
  // nonce errado
  u = await startFlow('google', '?terms=1');
  cb = await req('GET', `/api/auth/oauth/google/callback?state=${u.searchParams.get('state')}&code=${b64j(claims('outro'))}`);
  assert.match(hashOf(cb.location).get('erro'), /inválida/);
  // estado desconhecido e cancelamento
  assert.match(hashOf((await req('GET', '/api/auth/oauth/google/callback?state=xyz&code=a')).location).get('erro'), /expirou/);
  assert.match(hashOf((await req('GET', '/api/auth/oauth/google/callback?state=xyz&error=access_denied')).location).get('erro'), /cancelado/);
  // certo
  u = await startFlow('google', '?terms=1');
  cb = await req('GET', `/api/auth/oauth/google/callback?state=${u.searchParams.get('state')}&code=${b64j(claims(u.searchParams.get('nonce')))}`);
  const code = hashOf(cb.location).get('login'); assert.ok(code); assert.equal(new URL(cb.location).pathname, '/');
  const cl = await req('POST', '/api/auth/oauth/claim', { code }); assert.equal(cl.status, 200); cookieG = cl.cookie;
  assert.equal(cl.body.user.email, 'nova@gmail.com'); assert.equal(cl.body.user.hasPassword, false); assert.deepEqual(cl.body.user.providers, ['google']); assert.equal(cl.body.user.termsOk, true);
  assert.equal((await req('POST', '/api/auth/oauth/claim', { code })).status, 400); // uso único
  // a mesma conta volta pelo vínculo, mesmo sem marcar o termo
  u = await startFlow('google', '?terms=0');
  cb = await req('GET', `/api/auth/oauth/google/callback?state=${u.searchParams.get('state')}&code=${b64j(claims(u.searchParams.get('nonce')))}`);
  assert.ok(hashOf(cb.location).get('login'));
  // sem senha: cria uma sem a senha atual; senha não serve para entrar antes disso
  assert.equal((await req('POST', '/api/auth/login', { email: 'nova@gmail.com', password: 'qualquer-1' })).status, 401);
  assert.equal((await req('PATCH', '/api/me', { password: 'senha-nova-123' }, cookieG)).body.user.hasPassword, true);
  assert.equal((await req('POST', '/api/auth/login', { email: 'nova@gmail.com', password: 'senha-nova-123' })).status, 200);
});
test('Apple: form_post, client_secret assinado, nome no primeiro login e vínculo por e-mail', async () => {
  const u = await startFlow('apple', '?terms=0&next=admin');
  assert.equal(u.hostname, 'appleid.apple.com'); assert.equal(u.searchParams.get('response_mode'), 'form_post');
  const claims = { iss: 'https://appleid.apple.com', aud: 'pro.m3d.walkntalk.web', exp: Math.floor(Date.now() / 1000) + 600, nonce: u.searchParams.get('nonce'), sub: 'apple-999', email: 'carlos@escola.com', email_verified: 'true' };
  const cb = await form('/api/auth/oauth/apple/callback', { state: u.searchParams.get('state'), code: b64j(claims), user: JSON.stringify({ name: { firstName: 'Carlos', lastName: 'Souza' } }) });
  assert.equal(cb.status, 303); assert.equal(new URL(cb.location).pathname, '/admin');
  const cl = await req('POST', '/api/auth/oauth/claim', { code: hashOf(cb.location).get('login') });
  assert.equal(cl.body.user.email, 'carlos@escola.com'); assert.deepEqual(cl.body.user.providers, ['apple']); assert.equal(cl.body.user.hasPassword, true);
  assert.equal((await req('POST', '/api/auth/login', { email: 'carlos@escola.com', password: 'senha-carlos-1' })).status, 200);
  // código recusado pelo provedor
  const u2 = await startFlow('apple');
  const bad = await form('/api/auth/oauth/apple/callback', { state: u2.searchParams.get('state'), code: 'recusar' });
  assert.match(hashOf(bad.location).get('erro'), /recusou/);
});
test('cadastro fechado e exclusão de conta sem senha', async () => {
  await req('PUT', '/api/admin/settings', { registration: 'closed' }, cookieA);
  const u = await startFlow('google', '?terms=1');
  const claims = { iss: 'accounts.google.com', aud: 'g-id.apps.googleusercontent.com', exp: Math.floor(Date.now() / 1000) + 600, nonce: u.searchParams.get('nonce'), sub: 'g-222', email: 'outra@gmail.com', email_verified: true };
  const cb = await req('GET', `/api/auth/oauth/google/callback?state=${u.searchParams.get('state')}&code=${b64j(claims)}`);
  assert.match(hashOf(cb.location).get('erro'), /fechado/);
  await req('PUT', '/api/admin/settings', { registration: 'open' }, cookieA);
  // conta só com Google
  const u2 = await startFlow('google', '?terms=1');
  const cb2 = await req('GET', `/api/auth/oauth/google/callback?state=${u2.searchParams.get('state')}&code=${b64j({ ...claims, nonce: u2.searchParams.get('nonce') })}`);
  const ck = (await req('POST', '/api/auth/oauth/claim', { code: hashOf(cb2.location).get('login') })).cookie;
  assert.equal((await req('DELETE', '/api/me', { confirm: 'nao' }, ck)).status, 403);
  assert.equal((await req('DELETE', '/api/me', { confirm: 'excluir' }, ck)).status, 200);
});
