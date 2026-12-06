/* Walk n' Talk · cópias de segurança diárias (sem dependências)
   Cada cópia é um JSON compactado com gzip: { app, version, at, db, chat, states }.
   Ficam em <DATA_DIR>/backups/wnt-AAAA-MM-DD.json.gz; mantém as últimas BACKUP_KEEP (14).
   Restaurar: node server.js restore <arquivo>  (com o servidor parado). */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const NAME = /^wnt-\d{4}-\d{2}-\d{2}(-\d+)?\.json\.gz$/;

class Backups {
  constructor(store, { keep = 14, version = '' } = {}) {
    this.store = store; this.keep = Math.max(1, keep); this.version = version;
    this.dir = path.join(store.dir, 'backups');
  }
  snapshot() {
    const s = this.store; const states = {};
    for (const f of fs.readdirSync(s.stateDir)) if (f.endsWith('.json')) { try { states[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(s.stateDir, f), 'utf8')); } catch (e) { } }
    return { app: 'walkntalk', version: this.version, at: Date.now(), db: s.db, chat: s.chat, states };
  }
  list() {
    try {
      return fs.readdirSync(this.dir).filter(f => NAME.test(f))
        .map(f => { const st = fs.statSync(path.join(this.dir, f)); return { name: f, size: st.size, at: st.mtimeMs }; })
        .sort((a, b) => b.at - a.at || b.name.localeCompare(a.name));
    } catch (e) { return []; }
  }
  file(name) { return NAME.test(name || '') ? path.join(this.dir, name) : null; }
  /** cria a cópia do dia (ou uma extra, com sufixo, quando force) e apaga as antigas */
  create(force = false) {
    fs.mkdirSync(this.dir, { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    let name = `wnt-${day}.json.gz`;
    if (fs.existsSync(path.join(this.dir, name))) { if (!force) return null; name = `wnt-${day}-${Date.now() % 1e6}.json.gz`; }
    this.store.flush();
    const gz = zlib.gzipSync(JSON.stringify(this.snapshot()), { level: 9 });
    this.store.atomic(path.join(this.dir, name), gz);
    for (const old of this.list().slice(this.keep)) { try { fs.unlinkSync(path.join(this.dir, old.name)); } catch (e) { } }
    return { name, size: gz.length };
  }
  /** cópia diária automática: na partida e a cada hora confere se a do dia existe */
  schedule() {
    const tick = () => { try { const r = this.create(); if (r) console.log('[backup]', r.name, Math.round(r.size / 1024) + ' KB'); } catch (e) { console.error('[backup] falhou', e.message); } };
    setTimeout(tick, 5000).unref(); setInterval(tick, 3600e3).unref();
  }
  /** lê uma cópia e grava db.json, chat.json e state/ (o arquivo atual vira .antes-da-restauracao) */
  static restore(file, dataDir) {
    const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
    if (snap.app !== 'walkntalk' || !snap.db) throw new Error('arquivo não é uma cópia do Walk n\' Talk');
    const stateDir = path.join(dataDir, 'state'); fs.mkdirSync(stateDir, { recursive: true });
    const db = path.join(dataDir, 'db.json');
    if (fs.existsSync(db)) fs.copyFileSync(db, db + '.antes-da-restauracao-' + Date.now());
    fs.writeFileSync(db, JSON.stringify(snap.db));
    fs.writeFileSync(path.join(dataDir, 'chat.json'), JSON.stringify(snap.chat || {}));
    let n = 0;
    for (const [id, st] of Object.entries(snap.states || {})) { fs.writeFileSync(path.join(stateDir, id.replace(/[^a-z0-9]/gi, '') + '.json'), JSON.stringify(st)); n++; }
    return { users: Object.keys(snap.db.users || {}).length, states: n, at: snap.at };
  }
}
module.exports = { Backups };
