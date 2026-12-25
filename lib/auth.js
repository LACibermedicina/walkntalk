/* Walk n' Talk · contas e sessões
   Senhas com scrypt + sal; sessões por cookie HttpOnly (guarda-se só o hash do token). */
'use strict';
const crypto = require('crypto');

const ROLES = ['aluno', 'professor', 'admin'];
const COOKIE = (process.env.COOKIE_NAME || 'wnt_sid').replace(/[^A-Za-z0-9_]/g, '');
const COOKIE_PATH = process.env.PUBLIC_BASE || '/';
const SESSION_DAYS = 30;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${h}`;
}
function checkPassword(pw, stored) {
  const [alg, salt, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !h) return false;
  const a = Buffer.from(h, 'hex'), b = crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 });
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const newId = () => crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x');
const tempPassword = () => crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'k');
const validEmail = e => typeof e === 'string' && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const validPassword = p => typeof p === 'string' && p.length >= 8 && p.length <= 200;

function parseCookies(req) {
  const out = {}; for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}
function isHttps(req) { return req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted; }
function sessionCookie(req, token, maxAgeSec) {
  return `${COOKIE}=${token}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps(req) ? '; Secure' : ''}`;
}

class Auth {
  constructor(store) { this.s = store; }
  get db() { return this.s.db; }
  /** oauth: { google|apple: sub } cria a conta sem senha (entrar com Google ou Apple) */
  createUser({ email, password, name, role = 'aluno', turmas = [], oauth = null }) {
    email = String(email).trim().toLowerCase();
    if (!validEmail(email)) throw Object.assign(new Error('E-mail inválido'), { code: 400 });
    if (!(oauth && password == null) && !validPassword(password)) throw Object.assign(new Error('A senha precisa ter pelo menos 8 caracteres'), { code: 400 });
    if (Object.values(this.db.users).some(u => u.email === email)) throw Object.assign(new Error('Já existe uma conta com este e-mail'), { code: 409 });
    const u = { id: newId(), email, name: String(name || email.split('@')[0]).slice(0, 60), role: ROLES.includes(role) ? role : 'aluno', ...(password != null ? { pass: hashPassword(password) } : {}), ...(oauth ? { oauth } : {}), active: true, turmas: [...new Set(turmas)].slice(0, 10), createdAt: Date.now(), lastSeen: 0 };
    this.db.users[u.id] = u; this.s.save();
    return u;
  }
  findByEmail(email) { email = String(email || '').trim().toLowerCase(); return Object.values(this.db.users).find(u => u.email === email); }
  login(email, password) {
    const u = this.findByEmail(email);
    if (!u || !u.active || !checkPassword(password, u.pass)) return null;
    return u;
  }
  startSession(uid) {
    const token = crypto.randomBytes(32).toString('base64url');
    this.db.sessions[sha(token)] = { uid, exp: Date.now() + SESSION_DAYS * 864e5 };
    this.gc(); this.s.save();
    return token;
  }
  endSession(req) { const t = parseCookies(req)[COOKIE]; if (t) { delete this.db.sessions[sha(t)]; this.s.save(); } }
  endUserSessions(uid) { for (const [k, v] of Object.entries(this.db.sessions)) if (v.uid === uid) delete this.db.sessions[k]; this.s.save(); }
  user(req) {
    const t = parseCookies(req)[COOKIE]; if (!t) return null;
    const s = this.db.sessions[sha(t)]; if (!s || s.exp < Date.now()) return null;
    const u = this.db.users[s.uid]; if (!u || !u.active) return null;
    if (Date.now() - (u.lastSeen || 0) > 300e3) { u.lastSeen = Date.now(); this.s.save(); }
    return u;
  }
  gc() { const now = Date.now(); for (const [k, v] of Object.entries(this.db.sessions)) if (v.exp < now) delete this.db.sessions[k]; }
  ensureAdmin(email, password, temp = true) {
    if (!email || !password) return null;
    const ex = this.findByEmail(email);
    if (ex) { if (ex.role !== 'admin') { ex.role = 'admin'; this.s.save(); } return ex; }
    const u = this.createUser({ email, password, name: 'Administrador', role: 'admin' }); if (temp) { u.mustChange = true; this.s.save(); } return u;
  }
}
const publicUser = u => u && ({ id: u.id, email: u.email, name: u.name, role: u.role, turmas: u.turmas || [], active: u.active, createdAt: u.createdAt, lastSeen: u.lastSeen, mustChange: !!u.mustChange, hasPassword: !!u.pass, providers: Object.keys(u.oauth || {}) });
module.exports = { Auth, ROLES, COOKIE, SESSION_DAYS, sessionCookie, publicUser, tempPassword, validEmail, validPassword, hashPassword };
