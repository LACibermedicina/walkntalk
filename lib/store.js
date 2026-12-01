/* Walk n' Talk · armazenamento em arquivos JSON (sem dependências nativas)
   data/db.json ........ usuários, sessões, turmas, configurações, conteúdo, uso diário
   data/state/<id>.json  progresso de cada usuário (até 256 KB)
   Escritas atômicas (arquivo temporário + rename) e gravação agrupada. */
'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = () => ({
  registration: 'open',            // open | code (exige código de turma) | closed
  guestAccess: true,               // usar o app sem conta
  features: { ai: true, voice: true, video: true, chat: true },
  quotas: { aiPerDay: 80, voiceMinPerDay: 30, guestAiPerDay: 10, guestVoiceMinPerDay: 5 },
  live: {},                        // { en: { name, link } }
  announcement: ''
});

class Store {
  constructor(dir) {
    this.dir = dir; this.file = path.join(dir, 'db.json'); this.stateDir = path.join(dir, 'state');
    fs.mkdirSync(this.stateDir, { recursive: true });
    this.db = this.read();
    this.t = null;
  }
  read() {
    let db = {};
    try { db = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { fs.copyFileSync(this.file, this.file + '.corrompido-' + Date.now()); } }
    db.version ||= 1; db.users ||= {}; db.sessions ||= {}; db.turmas ||= {}; db.content ||= {}; db.usage ||= {};
    db.settings = { ...DEFAULT_SETTINGS(), ...(db.settings || {}) };
    db.settings.features = { ...DEFAULT_SETTINGS().features, ...(db.settings.features || {}) };
    db.settings.quotas = { ...DEFAULT_SETTINGS().quotas, ...(db.settings.quotas || {}) };
    return db;
  }
  atomic(file, data) { const tmp = file + '.tmp-' + process.pid; fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); }
  save(now = false) {
    if (now) { clearTimeout(this.t); this.t = null; this.atomic(this.file, JSON.stringify(this.db)); return; }
    if (!this.t) this.t = setTimeout(() => { this.t = null; this.atomic(this.file, JSON.stringify(this.db)); }, 400);
  }
  flush() { if (this.t) this.save(true); }
  // progresso por usuário
  stateFile(uid) { return path.join(this.stateDir, uid.replace(/[^a-z0-9]/gi, '') + '.json'); }
  getState(uid) { try { return JSON.parse(fs.readFileSync(this.stateFile(uid), 'utf8')); } catch (e) { return null; } }
  putState(uid, obj) { this.atomic(this.stateFile(uid), JSON.stringify(obj)); }
  delState(uid) { try { fs.unlinkSync(this.stateFile(uid)); } catch (e) { } }
  // uso diário (mantém 120 dias)
  day(d = new Date()) { return d.toISOString().slice(0, 10); }
  usage(uidOrIp, kind, amount = 1) {
    const d = this.day(); const u = this.db.usage[d] ||= { ai: 0, voiceSec: 0, logins: 0, attempts: 0, who: {} };
    u[kind] = (u[kind] || 0) + amount;
    if (uidOrIp) { const w = u.who[uidOrIp] ||= {}; w[kind] = (w[kind] || 0) + amount; }
    const days = Object.keys(this.db.usage).sort(); while (days.length > 120) delete this.db.usage[days.shift()];
    this.save();
  }
  usedToday(uidOrIp, kind) { return this.db.usage[this.day()]?.who?.[uidOrIp]?.[kind] || 0; }
}
module.exports = { Store, DEFAULT_SETTINGS };
