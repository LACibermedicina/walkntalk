/* Walk n' Talk · entrar com Google ou Apple (OpenID Connect, fluxo "authorization code", sem dependências)
   - Google: PKCE (S256) + nonce; o id_token vem direto do endpoint de token por HTTPS (OIDC Core 3.1.3.7),
     então basta conferir iss, aud, exp e nonce.
   - Apple: response_mode=form_post (exigido quando se pede nome e e-mail); o client_secret é um JWT ES256
     assinado com a chave .p8 da conta de desenvolvedor.
   O estado de cada tentativa fica em memória por 10 minutos (o servidor é um processo só). */
'use strict';
const crypto = require('crypto');

const b64u = b => Buffer.from(b).toString('base64url');
const TTL = 10 * 60e3;

function decodeJwt(t) {
  const p = String(t || '').split('.');
  if (p.length < 2) throw new Error('id_token inválido');
  return JSON.parse(Buffer.from(p[1], 'base64url').toString('utf8'));
}
const truthy = v => v === true || v === 'true';

class OAuth {
  constructor(E = process.env) {
    this.google = { id: E.GOOGLE_CLIENT_ID || '', secret: E.GOOGLE_CLIENT_SECRET || '',
      authUrl: E.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: E.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token' };
    let key = (E.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
    if (!key && E.APPLE_PRIVATE_KEY_FILE) { try { key = require('fs').readFileSync(E.APPLE_PRIVATE_KEY_FILE, 'utf8'); } catch (e) { console.error('[oauth] APPLE_PRIVATE_KEY_FILE ilegível:', e.message); } }
    this.apple = { id: E.APPLE_CLIENT_ID || '', team: E.APPLE_TEAM_ID || '', kid: E.APPLE_KEY_ID || '', key,
      authUrl: E.APPLE_AUTH_URL || 'https://appleid.apple.com/auth/authorize', tokenUrl: E.APPLE_TOKEN_URL || 'https://appleid.apple.com/auth/token' };
    this.pending = new Map();
    setInterval(() => { const now = Date.now(); for (const [k, v] of this.pending) if (v.exp < now) this.pending.delete(k); }, 60e3).unref();
  }
  enabled() {
    return { google: !!(this.google.id && this.google.secret), apple: !!(this.apple.id && this.apple.team && this.apple.kid && this.apple.key) };
  }
  /** monta o endereço de autorização; extra volta intacto no fim (termo aceito, turma, destino) */
  start(provider, redirectUri, extra = {}) {
    if (!this.enabled()[provider]) throw Object.assign(new Error(`Entrar com ${provider === 'google' ? 'Google' : 'Apple'} não está configurado`), { code: 503 });
    if (this.pending.size > 5000) this.pending.clear();
    const state = b64u(crypto.randomBytes(24)), nonce = b64u(crypto.randomBytes(16)), verifier = b64u(crypto.randomBytes(32));
    this.pending.set(state, { provider, nonce, verifier, redirectUri, extra, exp: Date.now() + TTL });
    if (provider === 'google') {
      const q = new URLSearchParams({ client_id: this.google.id, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state, nonce,
        code_challenge: b64u(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', prompt: 'select_account' });
      return `${this.google.authUrl}?${q}`;
    }
    const q = new URLSearchParams({ client_id: this.apple.id, redirect_uri: redirectUri, response_type: 'code', response_mode: 'form_post', scope: 'name email', state, nonce });
    return `${this.apple.authUrl}?${q}`;
  }
  appleSecret() {
    const now = Math.floor(Date.now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'ES256', kid: this.apple.kid }));
    const body = b64u(JSON.stringify({ iss: this.apple.team, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: this.apple.id }));
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: crypto.createPrivateKey(this.apple.key), dsaEncoding: 'ieee-p1363' });
    return `${head}.${body}.${b64u(sig)}`;
  }
  /** troca o código pelo id_token e devolve { provider, sub, email, emailVerified, name, extra } */
  async finish(provider, { code, state, user }) {
    const p = this.pending.get(state || '');
    if (!p || p.provider !== provider || p.exp < Date.now()) throw Object.assign(new Error('A tentativa de login expirou. Tente de novo.'), { code: 400 });
    this.pending.delete(state);
    if (!code) throw Object.assign(new Error('Login cancelado'), { code: 400 });
    const c = provider === 'google' ? this.google : this.apple;
    const form = { code, client_id: c.id, redirect_uri: p.redirectUri, grant_type: 'authorization_code',
      ...(provider === 'google' ? { client_secret: c.secret, code_verifier: p.verifier } : { client_secret: this.appleSecret() }) };
    const r = await fetch(c.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.id_token) { console.error(`[oauth] ${provider}: token`, r.status, j.error || ''); throw Object.assign(new Error('O provedor recusou o login. Tente de novo.'), { code: 502 }); }
    const t = decodeJwt(j.id_token), now = Date.now() / 1000;
    const iss = provider === 'google' ? ['https://accounts.google.com', 'accounts.google.com'] : ['https://appleid.apple.com'];
    const aud = Array.isArray(t.aud) ? t.aud : [t.aud];
    if (!iss.includes(t.iss) || !aud.includes(c.id) || !(t.exp > now - 60) || t.nonce !== p.nonce || !t.sub) throw Object.assign(new Error('Resposta de login inválida'), { code: 400 });
    let name = t.name || [t.given_name, t.family_name].filter(Boolean).join(' ');
    if (provider === 'apple' && user) { try { const u = typeof user === 'string' ? JSON.parse(user) : user; name = [u?.name?.firstName, u?.name?.lastName].filter(Boolean).join(' ') || name; } catch (e) { } }
    return { provider, sub: String(t.sub), email: String(t.email || '').toLowerCase(), emailVerified: truthy(t.email_verified), name: String(name || '').slice(0, 60), extra: p.extra };
  }
}
module.exports = { OAuth, decodeJwt };
