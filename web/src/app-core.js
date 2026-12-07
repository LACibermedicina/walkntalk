/* ==========================================================================
   PNHAL · Núcleo da aplicação: estado, persistência, rotas, utilidades
   ========================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = id => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const LKEYS = Object.keys(LANGS), GKEYS = Object.keys(GOALS);
const VIEWS = ['hoje', 'rota', 'laboratorio', 'estudio', 'progresso', 'ajustes'];
const GOAL_ICON = { career: 'brief', travel: 'plane', daily: 'coffee', interviews: 'handshake', health: 'steth' };
const PROFILES = {
  standard: { label: 'Padrão equilibrado', icon: 'brain', desc: 'Blocos de 10 a 15 minutos, voz nativa a 1,0× e feedback contínuo.' },
  adhd: { label: 'Foco dinâmico (TDAH)', icon: 'bolt', desc: 'Micro-sprints de 5 minutos, recompensa imediata a cada acerto e telas com menos distrações.' },
  dyslexia: { label: 'Processamento auditivo / dislexia', icon: 'eye', desc: 'Fonte Lexend com espaçamento ampliado, fundo creme e voz a 0,85×.' }
};
const MODES = {
  hybrid: { label: 'Híbrido: avatar 3D + professor real', icon: 'hybrid', desc: 'Treine sem ansiedade com o avatar e consolide ao vivo com um professor humano.' },
  avatar: { label: 'Avatar 3D interativo', icon: 'cube', desc: 'Prática guiada pelo professor 3D, com sincronia labial e conversa por voz.' },
  teacher: { label: 'Professor real por vídeo', icon: 'video', desc: 'Aulas ao vivo com vídeo, tela compartilhada e chat da turma.' }
};
const rid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

const DEF = () => ({
  v: 1, onboarded: false, name: '', turma: '', ui: 'simple', tours: {}, lang: 'en', profile: 'standard', mode: 'hybrid', daily: 10, rate: 1, engine: 'auto', voices: {},
  a11y: { rm: false, hc: false, fs: 1, dys: false }, hideTr: false, role: 'aluno', live: {}, room: rid(), studioTab: 'avatar', studioMode: 'script',
  xp: 0, days: {}, today: { d: '', oral: 0, lab: 0, studio: 0 }, langs: {}, avOk: 0, pitch: {}, upd: 0
});
function merge(base, src) { for (const k in src) { if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], src[k]); else base[k] = src[k]; } return base; }

let S = DEF();
function L(lang = S.lang) {
  if (!S.langs[lang]) S.langs[lang] = { goal: 'career', cur: { g: 'career', i: 0 }, st: {}, ph: {}, hist: [], conv: [], convIdx: 0, perc: {} };
  const l = S.langs[lang]; l.ai ||= []; l.drills ||= {};
  return l;
}
function dayRec(d = todayKey()) { return (S.days[d] ||= { sec: 0, att: 0, xp: 0 }); }
function todayFlags() { if (S.today.d !== todayKey()) S.today = { d: todayKey(), oral: 0, lab: 0, studio: 0 }; return S.today; }

// ------------------------------------------------------------------ persistência
const Store = {
  key: 'pnhal.idiomas.v1', mode: 'memória', ref: null, busy: false, again: false, t: 0,
  load() {
    try { const t = localStorage.getItem(this.key); this.mode = 'navegador'; if (t) return JSON.parse(t); } catch (e) { this.mode = 'memória'; }
    return null;
  },
  user: null, syncT: 0,
  save() {
    S.upd = Date.now();
    try { localStorage.setItem(this.key, JSON.stringify(S)); } catch (e) { }
    if (this.ref) { clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 1600); }
    if (this.user) { clearTimeout(this.syncT); this.syncT = setTimeout(() => this.push(), 2500); }
  },
  /** sincroniza com a conta do servidor Walk n' Talk */
  async push(force) {
    if (!this.user) return;
    try { await AgoraLink.call('PUT', '/api/me/state', { state: S, force: !!force }); this.mode = 'conta Walk n\' Talk'; }
    catch (e) {
      if (e.status === 409 && e.body?.state) { S = merge(DEF(), e.body.state); try { localStorage.setItem(this.key, JSON.stringify(S)); } catch (x) { } App.applyAll(); App.toast('Progresso atualizado a partir de outro aparelho'); }
      else if (e.status === 401) { this.user = null; }
    }
  },
  async pull() {
    if (!this.user) return;
    try {
      const r = await AgoraLink.call('GET', '/api/me/state');
      if (r.state && (r.state.upd || 0) > (S.upd || 0)) { S = merge(DEF(), r.state); try { localStorage.setItem(this.key, JSON.stringify(S)); } catch (x) { } App.applyAll(); App.toast('Progresso da sua conta carregado'); }
      else this.push(true);
      this.mode = 'conta Walk n\' Talk';
    } catch (e) { }
  },
  async attach() {
    const { db, user } = Engine.env; if (!db || !user) return;
    try {
      const uid = await user.id(); if (!uid) return;
      const ref = db.collection('data/users/' + uid).doc('pnhal');
      const snap = await Promise.race([ref.get(), new Promise((_, r) => setTimeout(() => r({ code: 'timeout' }), 10000))]);
      this.ref = ref; this.mode = 'conta Claude';
      if (snap.exists) {
        const remote = snap.data();
        if (remote && (remote.upd || 0) > (S.upd || 0)) { S = merge(DEF(), JSON.parse(JSON.stringify(remote))); App.applyAll(); App.toast('Progresso sincronizado com sua conta'); }
        else if ((S.upd || 0) > (remote?.upd || 0)) this.flush();
      } else if (S.onboarded) this.flush();
      App.refreshEnv();
    } catch (e) { this.ref = null; }
  },
  async flush() {
    if (!this.ref) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try { await this.ref.set(JSON.parse(JSON.stringify(S))); }
    catch (e) { if (e && (e.code === 'invalid_argument' || e.code === 'revoked')) { this.ref = null; this.mode = 'navegador'; } }
    this.busy = false;
    if (this.again) { this.again = false; this.flush(); }
  }
};
const save = () => Store.save();

// ------------------------------------------------------------------ consultas de progresso
function stageKey(g, i) { return `${g}.${i}`; }
function stageOf(g, i, lang = S.lang) { return ROUTES[lang][g][i]; }
function adaptiveStage(k, lang = S.lang) {
  const P0 = PHONEMES[lang][k], cd = L(lang).drills?.[k];
  const P = cd && cd.s ? { ...P0, drill: cd.s, drillPy: cd.py } : P0;
  const words = lang === 'zh' ? [...P.drill].filter(c => /\p{Script=Han}/u.test(c)) : (P.drill.match(/[\p{L}\p{M}'’]+/gu) || []);
  return { t: `Reforço: ${P.name}`, c: cd ? 'Frase de reforço criada pela IA' : 'Rota gerada a partir das suas fragilidades', s: P.drill, py: P.drillPy, tr: cd?.tr || `Frase de treino concentrada em /${P.ipa}/.`, ph: `${k}:${[...new Set(words)].join(',') || P.drill}`, a: '', adaptive: true, k, custom: !!cd };
}
function currentStage() {
  const l = L(), c = l.cur || { g: l.goal, i: 0 };
  if (c.ph && PHONEMES[S.lang][c.ph]) return { stage: adaptiveStage(c.ph), key: null, ph: c.ph };
  if (c.ai) { const st = L().ai.find(x => x.id === c.ai); if (st) return { stage: st, key: 'ai.' + st.id, ai: st.id }; }
  const g = ROUTES[S.lang][c.g] ? c.g : l.goal, i = Math.min(c.i || 0, ROUTES[S.lang][g].length - 1);
  return { stage: stageOf(g, i), key: stageKey(g, i), g, i };
}
function stRec(k, lang = S.lang) { return L(lang).st[k]; }
function goalProgress(g, lang = S.lang) { const n = ROUTES[lang][g].length; let ok = 0; for (let i = 0; i < n; i++) if ((stRec(stageKey(g, i), lang)?.b || 0) >= 85) ok++; return { ok, n }; }
function langProgress(lang) { let ok = 0, n = 0; GKEYS.forEach(g => { const p = goalProgress(g, lang); ok += p.ok; n += p.n; }); return { ok, n }; }
function nextStage(lang = S.lang) {
  const l = L(lang), order = [l.goal, ...GKEYS.filter(g => g !== l.goal)];
  for (const g of order) for (let i = 0; i < ROUTES[lang][g].length; i++) if ((stRec(stageKey(g, i), lang)?.b || 0) < 85) return { g, i, stage: stageOf(g, i, lang) };
  return { g: l.goal, i: 0, stage: stageOf(l.goal, 0, lang) };
}
function weakList(lang = S.lang) {
  const ph = L(lang).ph;
  return Object.entries(ph).filter(([k]) => PHONEMES[lang][k]).map(([k, v]) => ({ k, s: v.s, n: v.n })).sort((a, b) => a.s - b.s);
}
/** revisões espaçadas: só etapas já validadas (≥ 85%) cuja data de revisão chegou, das mais atrasadas para as mais recentes */
function srsItems(lang = S.lang) {
  const out = [], l = L(lang);
  for (const [k, r] of Object.entries(l.st)) {
    if (!r || !r.n || (r.b || 0) < 85 || !r.due) continue;
    const [g, i] = k.split('.');
    if (g === 'ai') { if (l.ai.some(x => x.id === i)) out.push({ ai: i, k, r }); }
    else if (ROUTES[lang][g]?.[+i]) out.push({ g, i: +i, k, r });
  }
  return out.sort((a, b) => a.r.due - b.r.due);
}
function dueReviews(lang = S.lang, now = Date.now()) { return srsItems(lang).filter(x => x.r.due <= now); }
function reviewForecast(lang = S.lang) {
  const now = Date.now(), end = new Date(); end.setHours(23, 59, 59, 999);
  const all = srsItems(lang), t = end.getTime();
  return { today: all.filter(x => x.r.due <= t).length, tomorrow: all.filter(x => x.r.due > t && x.r.due <= t + 864e5).length, week: all.filter(x => x.r.due > t && x.r.due <= t + 7 * 864e5).length, total: all.length, next: all.find(x => x.r.due > now)?.r.due || null };
}
function avgRecent(lang = S.lang, n = 10) { const h = L(lang).hist.slice(-n); return h.length ? Math.round(h.reduce((s, x) => s + x.s, 0) / h.length) : null; }
function streak() {
  let d = new Date(), n = 0;
  const active = k => { const r = S.days[k]; return r && (r.att > 0 || r.sec >= 60); };
  if (!active(todayKey(d))) d.setDate(d.getDate() - 1);
  while (active(todayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function scoreClass(s) { return s >= 85 ? 'ok' : s >= 78 ? 'warn' : 'bad'; }
function scoreLabel(s) { return s >= 90 ? 'Excelente' : s >= 85 ? 'Validado' : s >= 78 ? 'Perto da meta' : 'Gera reforço'; }
function liveName(lang = S.lang) { return S.live[lang]?.name || Engine.env.backend?.live?.[lang]?.name || (lang === 'en' ? 'Prof. Fábio' : `Professor(a) de ${LANGS[lang].name}`); }
function classCode() { return (S.turma || S.room || 'GERAL').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24).toUpperCase() || 'GERAL'; }
function liveChannel(lang = S.lang) { return `wnt-${lang}-${classCode()}`; }
function liveLink(lang = S.lang) { const l = S.live[lang]?.link || Engine.env.backend?.live?.[lang]?.link; return l && /^https:\/\//.test(l) ? l : `https://meet.jit.si/WalkNTalk-${lang.toUpperCase()}-${classCode()}`; }

function report(lang = S.lang) {
  const LG = LANGS[lang], l = L(lang), p = langProgress(lang), avg = avgRecent(lang);
  const weak = weakList(lang).map(w => `/${PHONEMES[lang][w.k].ipa}/ ${PHONEMES[lang][w.k].name}: ${w.s}% (${w.n} tentativa${w.n > 1 ? 's' : ''})`);
  const last = l.hist.slice(-6).reverse().map(h => { const [g, i] = (h.k || '').split('.'); const st = g === 'ai' ? l.ai.find(x => x.id === i) : ROUTES[lang][g]?.[+i]; return `• ${st ? `"${st.s}"` : h.k}: ${h.s}%`; });
  return [`Relatório fonético Walk n' Talk (método PNHAL) · ${LG.name} (${TEACHERS[lang].name})`, `Data: ${new Date().toLocaleDateString('pt-BR')} · Objetivo: ${GOALS[l.goal].label} · Perfil: ${PROFILES[S.profile].label}`,
    `Etapas validadas (≥ 85%): ${p.ok} de ${p.n}`, `Pronúncia média recente: ${avg != null ? avg + '%' : 'sem tentativas'}`,
    `Fragilidades:`, ...(weak.length ? weak.map(w => '• ' + w) : ['• nenhuma detectada ainda']), `Últimas tentativas:`, ...(last.length ? last : ['• nenhuma'])].join('\n');
}
