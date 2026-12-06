/* Walk n' Talk · armazenamento em arquivos JSON (sem dependências nativas)
   data/db.json ........ usuários, sessões, turmas, tarefas, configurações, conteúdo, uso diário
   data/chat.json ...... histórico do chat das turmas (últimas 50 mensagens por canal, 30 dias)
   data/state/<id>.json  progresso de cada usuário (até 300 KB)
   data/backups/ ....... cópias diárias compactadas (lib/backup.js)
   Escritas atômicas (arquivo temporário + rename) e gravação agrupada. */
'use strict';
const fs = require('fs');
const path = require('path');
const { DEFAULT_TERMS } = require('./terms');

const DEFAULT_SETTINGS = () => ({
  registration: 'open',            // open | code (exige código de turma) | closed
  guestAccess: true,               // usar o app sem conta
  features: { ai: true, voice: true, video: true, chat: true },
  quotas: { aiPerDay: 80, voiceMinPerDay: 30, guestAiPerDay: 10, guestVoiceMinPerDay: 5 },
  live: {},                        // { en: { name, link } }
  announcement: '',
  terms: { version: 1, text: DEFAULT_TERMS, updated: 0 }
});
const CHAT_KEEP = 50, CHAT_DAYS = 30, CHAT_ROOMS = 1000;

class Store {
  constructor(dir) {
    this.dir = dir; this.file = path.join(dir, 'db.json'); this.stateDir = path.join(dir, 'state');
    this.chatFile = path.join(dir, 'chat.json');
    fs.mkdirSync(this.stateDir, { recursive: true });
    this.db = this.read();
    this.chat = this.readChat();
    this.t = null; this.tc = null;
  }
  read() {
    let db = {};
    try { db = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { fs.copyFileSync(this.file, this.file + '.corrompido-' + Date.now()); } }
    return Store.normalize(db);
  }
  static normalize(db) {
    db.version ||= 1; db.users ||= {}; db.sessions ||= {}; db.turmas ||= {}; db.content ||= {}; db.usage ||= {}; db.tasks ||= {};
    const def = DEFAULT_SETTINGS();
    db.settings = { ...def, ...(db.settings || {}) };
    db.settings.features = { ...def.features, ...(db.settings.features || {}) };
    db.settings.quotas = { ...def.quotas, ...(db.settings.quotas || {}) };
    db.settings.terms = { ...def.terms, ...(db.settings.terms || {}) };
    return db;
  }
  readChat() {
    try { const c = JSON.parse(fs.readFileSync(this.chatFile, 'utf8')); return c && typeof c === 'object' ? c : {}; } catch (e) { return {}; }
  }
  atomic(file, data) { const tmp = file + '.tmp-' + process.pid; fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); }
  save(now = false) {
    if (now) { clearTimeout(this.t); this.t = null; this.atomic(this.file, JSON.stringify(this.db)); return; }
    if (!this.t) { this.t = setTimeout(() => { this.t = null; this.atomic(this.file, JSON.stringify(this.db)); }, 400); this.t.unref?.(); }
  }
  saveChat(now = false) {
    const write = () => { this.tc = null; this.atomic(this.chatFile, JSON.stringify(this.chat)); };
    if (now) { clearTimeout(this.tc); write(); return; }
    if (!this.tc) { this.tc = setTimeout(write, 1500); this.tc.unref?.(); }
  }
  flush() { if (this.t) this.save(true); if (this.tc) this.saveChat(true); }
  // chat das turmas
  chatHistory(ch) {
    const min = Date.now() - CHAT_DAYS * 864e5;
    return (this.chat[ch] || []).filter(m => m.ts >= min);
  }
  chatPush(ch, msg) {
    const list = this.chatHistory(ch); list.push(msg); if (list.length > CHAT_KEEP) list.splice(0, list.length - CHAT_KEEP);
    this.chat[ch] = list;
    const keys = Object.keys(this.chat);
    if (keys.length > CHAT_ROOMS) keys.map(k => [k, this.chat[k].at(-1)?.ts || 0]).sort((a, b) => a[1] - b[1]).slice(0, keys.length - CHAT_ROOMS).forEach(([k]) => delete this.chat[k]);
    this.saveChat();
  }
  /** apaga as mensagens de uma pessoa (exclusão de conta) */
  chatForget(uid) {
    let n = 0;
    for (const [k, list] of Object.entries(this.chat)) { const keep = list.filter(m => m.uid !== uid); n += list.length - keep.length; if (keep.length) this.chat[k] = keep; else delete this.chat[k]; }
    if (n) this.saveChat(); return n;
  }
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
  /** remove os registros de uso de uma pessoa (exclusão de conta) */
  forgetUsage(who) { for (const d of Object.values(this.db.usage)) if (d.who) delete d.who[who]; this.save(); }
}
module.exports = { Store, DEFAULT_SETTINGS };
