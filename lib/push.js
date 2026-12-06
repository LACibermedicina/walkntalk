/* Walk n' Talk · Web Push sem dependências (RFC 8030 + VAPID, RFC 8292)
   As notificações vão SEM conteúdo cifrado: o service worker, ao receber o aviso,
   busca o texto em /api/me/reminder com o cookie da sessão. Assim não é preciso
   cifrar mensagens (RFC 8291), só assinar o JWT do VAPID com ES256.
   As chaves VAPID são geradas na primeira execução e guardadas em db.json. */
'use strict';
const crypto = require('crypto');

const b64u = b => Buffer.from(b).toString('base64url');
// serviços de push conhecidos (evita que o servidor faça requisições para endereços arbitrários)
const DEFAULT_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', '.push.services.mozilla.com', '.notify.windows.com', 'web.push.apple.com', '.push.apple.com'];

class Push {
  constructor(store, { subject = 'mailto:contato@walkntalk.local', hosts = '', allowHttp = false } = {}) {
    this.store = store; this.subject = subject; this.allowHttp = allowHttp;
    this.hosts = hosts ? hosts.split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_HOSTS;
    const db = store.db;
    if (!db.vapid?.jwk?.d) {
      const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
      db.vapid = { jwk: privateKey.export({ format: 'jwk' }), created: Date.now() }; store.save();
    }
    this.key = crypto.createPrivateKey({ key: db.vapid.jwk, format: 'jwk' });
    const { x, y } = db.vapid.jwk;
    this.publicKey = b64u(Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]));
  }
  allowed(endpoint) {
    let u; try { u = new URL(endpoint); } catch (e) { return false; }
    if (u.protocol !== 'https:' && !(this.allowHttp && u.protocol === 'http:')) return false;
    return this.hosts.some(h => h.startsWith('.') ? u.hostname.endsWith(h) : u.hostname === h || u.host === h);
  }
  /** valida e limpa uma assinatura vinda do navegador */
  clean(sub) {
    if (!sub || typeof sub.endpoint !== 'string' || sub.endpoint.length > 800 || !this.allowed(sub.endpoint)) return null;
    return { endpoint: sub.endpoint, added: Date.now() };
  }
  jwt(aud) {
    const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: this.subject }));
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: this.key, dsaEncoding: 'ieee-p1363' });
    return `${head}.${body}.${b64u(sig)}`;
  }
  /** envia um aviso sem conteúdo; devolve 'ok', 'gone' (assinatura expirada) ou 'erro' */
  async send(sub, { ttl = 6 * 3600, urgency = 'normal' } = {}) {
    if (!this.allowed(sub.endpoint)) return 'gone';
    const aud = new URL(sub.endpoint).origin;
    try {
      const r = await fetch(sub.endpoint, { method: 'POST', headers: { TTL: String(ttl), Urgency: urgency, 'Content-Length': '0', Authorization: `vapid t=${this.jwt(aud)}, k=${this.publicKey}` } });
      if (r.status === 404 || r.status === 410) return 'gone';
      return r.ok ? 'ok' : 'erro';
    } catch (e) { return 'erro'; }
  }
  /** envia a todos os aparelhos de um usuário e remove as assinaturas expiradas */
  async notify(u) {
    const subs = u.push || []; if (!subs.length) return 0;
    let ok = 0; const keep = [];
    for (const s of subs) { const r = await this.send(s); if (r !== 'gone') keep.push(s); if (r === 'ok') ok++; }
    if (keep.length !== subs.length) { u.push = keep; this.store.save(); }
    return ok;
  }
}
module.exports = { Push };
