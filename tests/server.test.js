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
    calls.push({ url: req.url, body: b ? JSON.parse(b) : null });
    res.setHeader('Content-Type', 'application/json');
    if (req.url.includes('/join')) return res.end(JSON.stringify({ agent_id: 'AG1', status: 'RUNNING' }));
    if (req.url.includes('/leave')) return res.end('{}');
    if (req.url.includes('/v1/messages')) return res.end(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }));
    res.end('{}');
  });
});
let base, srv, cookieA = '', cookieB = '';
const req = (method, p, data, cookie = '') => new Promise((ok, bad) => {
  const r = http.request(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie } }, res => {
    let b = ''; res.on('data', c => b += c); res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { } ok({ status: res.statusCode, body: j, raw: b, cookie: (res.headers['set-cookie'] || [''])[0].split(';')[0] }); });
  });
  r.on('error', bad); if (data) r.write(JSON.stringify(data)); r.end();
});

test.before(async () => {
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const mb = `http://127.0.0.1:${mock.address().port}`;
  Object.assign(process.env, { DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'wnt-')), AGORA_APP_ID: '0123456789abcdef0123456789abcdef', AGORA_APP_CERTIFICATE: 'fedcba9876543210fedcba9876543210', ANTHROPIC_API_KEY: 'sk-test', AGORA_API_BASE: mb, ANTHROPIC_BASE: mb });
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
  const bad = await req('POST', '/api/auth/register', { email: 'x@y.com', password: '123', name: 'X' }); assert.equal(bad.status, 400);
  const r = await req('POST', '/api/auth/register', { email: 'aluno@escola.com', password: 'senha-aluno-1', name: 'Ana', turma: 'ing-a1' });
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
  const t = await req('GET', '/%2e%2e/server.js'); assert.notEqual(t.status, 200 + 0 === t.status && /require\(/.test(t.raw) ? 200 : -1);
});
