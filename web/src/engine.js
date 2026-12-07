/* ==========================================================================
   PNHAL · Motor de fala: voz (TTS), escuta (STT), análise acústica e pontuação
   Funciona em dois ambientes:
   - Navegador comum (site hospedado): Web Speech API + microfone bruto
     (envelope de energia e contorno de pitch reais).
   - Página no Claude: capacidades dictation / tts / sample.
   ========================================================================== */
const WNT_BASE = (window.WNT_CONFIG && window.WNT_CONFIG.api) || (/^https?:$/.test(location.protocol) ? location.pathname.replace(/[^/]*$/, '').replace(/\/$/, '') : '');
const Engine = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const env = {
    artifact: !!(window.claude && typeof window.claude.use === 'function'),
    webSTT: !!SR, synth: 'speechSynthesis' in window,
    mic: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    micBlocked: false, sttBlocked: false,
    dictation: null, ctts: null, sample: null, room: null, db: null, user: null, backend: null
  };
  const listeners = new Set();
  const notify = () => listeners.forEach(f => { try { f(env); } catch (e) { } });

  async function initCaps() {
    if (!env.artifact) return;
    const names = ['dictation', 'tts', 'sample', 'room', 'db', 'user'];
    const got = await Promise.all(names.map(n => window.claude.use(n).then(v => v, () => null)));
    [env.dictation, env.ctts, env.sample, env.room, env.db, env.user] = got;
    if (env.artifact) { env.mic = false; env.webSTT = false; }
    notify();
  }

  // ------------------------------------------------------------------ vozes
  let voiceCache = [];
  const loadVoices = () => { if (env.synth) { voiceCache = speechSynthesis.getVoices(); notify(); } };
  if (env.synth) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
  function voicesFor(lang) {
    const prefs = LANGS[lang].voices, out = [];
    for (const p of prefs) for (const v of voiceCache) {
      const vl = v.lang.replace('_', '-').toLowerCase();
      if ((vl === p.toLowerCase() || vl.startsWith(p.toLowerCase() + '-') || (p.length === 2 && vl.startsWith(p))) && !out.includes(v)) out.push(v);
    }
    return out;
  }
  // gênero da voz pelo nome (a Web Speech API não informa): Windows/Edge, Apple, Google e Android
  const MALE = /\b(male|man|guy|andrew|brian|christopher|eric|roger|steffan|davis|tony|jason|ryan|thomas|george|mark|david|james|william|liam|alex|daniel|fred|aaron|arthur|evan|nathan|tom|rishi|oliver|gordon|lee|reed|rocko|grandpa|ralph|albert|bruce|junior|luca|cosimo|diego|giuseppe|benigno|alessio|matteo|jorge|juan|pablo|alvaro|álvaro|raul|raúl|enrique|carlos|gonzalo|tomas|tomás|stefan|conrad|killian|markus|hans|yannick|yunxi|yunyang|yunjian|kangkang|liang|benjamin)\b/i;
  const FEMALE = /\b(female|woman|samantha|victoria|karen|moira|tessa|fiona|veena|allison|ava|susan|zira|hazel|aria|jenny|michelle|emma|sonia|libby|natasha|serena|kathy|princess|nicky|catherine|joanna|salli|kimberly|kendra|ivy|amy|alice|elsa|isabella|federica|paola|alba|paulina|monica|mónica|sabina|helena|laura|dalia|elvira|marisol|esperanza|lucia|lucía|anna|hedda|katja|petra|amala|marlene|vicki|tingting|ting-ting|huihui|xiaoxiao|yaoyao|meijia|sinji|lili|xiaoyi|tania|elena)\b/i;
  /** 'm', 'f' ou '' (desconhecido) */
  function voiceGender(v) {
    const n = v?.name || '';
    if (MALE.test(n) || /-x-(iom|iol|tpd|gbd|rjs)-/i.test(n)) return 'm';
    if (/-x-(sfg|tpc|tpf|iob|iog|gba|gbb|gbc|gbg)-/i.test(n)) return 'f';
    if (FEMALE.test(n) || /^Google (US English|español|Deutsch|italiano|普通话|國語|粤語)/i.test(n)) return 'f';
    return '';
  }
  /** voz escolhida pelo aluno; senão, a melhor do gênero do professor (Fábio e Marco: masculina) */
  function pickVoice(lang, wanted) {
    const list = voicesFor(lang), g = LANGS[lang].vg;
    const exact = list.find(v => v.voiceURI === wanted); if (exact) return exact;
    const DEEP = /\b(christopher|davis|guy|brian|daniel|arthur|roger|eric|david|fred|google uk english male|cosimo|diego)\b/i;
    const pref = LANGS[lang].vpref || [];
    const score = v => { const vg = voiceGender(v), pi = pref.findIndex(n => new RegExp(`\\b${n}\\b`, 'i').test(v.name)); return (pi >= 0 ? 40 - pi : 0) + (g && vg === g ? 20 : g && vg && vg !== g ? -20 : 0) + (g === 'm' && DEEP.test(v.name) ? 3 : 0) + (/natural|neural|premium|enhanced/i.test(v.name) ? 4 : 0) + (/google|online/i.test(v.name) ? 1 : 0) - list.indexOf(v) * .01; };
    return list.slice().sort((a, b) => score(b) - score(a))[0] || null;
  }

  // mapeia índice de caractere do texto para o texto de visemas (pinyin)
  function visemeSource(text, lang, py) {
    if (lang !== 'zh' || !py) return { vis: text, map: null };
    const syl = py.split(' '); const map = []; let si = 0, pos = 0; const starts = [];
    syl.forEach(s => { starts.push(pos); pos += s.length + 1; });
    [...text].forEach((ch, i) => { map[i] = /\p{Script=Han}/u.test(ch) ? (starts[si++] ?? pos) : (starts[si] ?? pos); });
    return { vis: py, map };
  }

  let speaking = null;
  function stopSpeaking() {
    try { if (env.synth) speechSynthesis.cancel(); } catch (e) { }
    try { env.ctts && env.ctts.stop(); } catch (e) { }
    if (speaking) { speaking.done(); speaking = null; }
    Avatar.speakEnd();
  }
  /** fala um texto no idioma; resolve ao terminar. opts: {lang, rate, py, engine, voice} */
  function speak(text, opts = {}) {
    const lang = opts.lang, rate = opts.rate || 1;
    stopSpeaking();
    const { vis, map } = visemeSource(text, lang, opts.py);
    const useClaude = (opts.engine === 'claude' || !voicesFor(lang).length) && env.ctts;
    return new Promise(resolve => {
      let ended = false;
      const done = () => { if (ended) return; ended = true; Avatar.speakEnd(); speaking = null; resolve(true); };
      speaking = { done };
      if (useClaude) {
        let lip = null;
        const off = env.ctts.onState?.(({ state }) => { if (state === 'speaking' && !lip) lip = Avatar.speakStart(vis, rate); if (state === 'idle') { off && off(); done(); } });
        env.ctts.speak(text, { language: LANGS[lang].ttsLang, rate: Math.max(.7, Math.min(1.5, rate)) })
          .then(done, () => done());
        lip = Avatar.speakStart(vis, rate);
        return;
      }
      if (!env.synth) { done(); return; }
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice(lang, opts.voice);
      if (v) u.voice = v;
      u.lang = v ? v.lang : LANGS[lang].bcp;
      // tom: o do aluno em Ajustes, senão o do professor (Fábio: mais grave); sem voz do gênero do professor
      // no aparelho, a voz disponível fica ainda mais grave (ou aguda)
      const want = LANGS[lang].vg, has = want && voicesFor(lang).some(x => voiceGender(x) === want);
      let pitch = opts.pitch ?? LANGS[lang].vp ?? 1;
      if (opts.pitch == null && v && !opts.voice && want && !has && voiceGender(v) && voiceGender(v) !== want) pitch = want === 'm' ? Math.min(pitch, .7) : Math.max(pitch, 1.15);
      u.rate = rate; u.pitch = Math.max(.5, Math.min(1.5, pitch));
      let lip = null;
      u.onstart = () => { lip = Avatar.speakStart(vis, rate); };
      u.onboundary = e => { if (lip && e.name !== 'sentence') { lip.syncChar(map ? map[e.charIndex] ?? 0 : e.charIndex); if (Math.random() < .3) Avatar.emphasize(); } };
      u.onend = done; u.onerror = done;
      window.__pnhalUtter = u;
      speechSynthesis.speak(u);
      setTimeout(() => { if (!lip && !ended && !speechSynthesis.speaking) done(); }, 2500);
      setTimeout(done, 25000);
    });
  }

  // ------------------------------------------------------------------ análise acústica
  function rmsOf(buf) { let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / buf.length); }
  function f0Of(buf, sr) {
    const n = buf.length, minL = Math.floor(sr / 420), maxL = Math.min(n - 64, Math.floor(sr / 70));
    let best = 0, bestV = 0;
    for (let lag = minL; lag <= maxL; lag++) {
      let s = 0, e1 = 0, e2 = 0;
      for (let i = 0; i < n - lag; i += 2) { const a = buf[i], b = buf[i + lag]; s += a * b; e1 += a * a; e2 += b * b; }
      const v = s / Math.sqrt(e1 * e2 + 1e-12);
      if (v > bestV) { bestV = v; best = lag; }
    }
    return bestV > .72 && best ? sr / best : 0;
  }
  /** resume uma gravação: trims, envelope normalizado (N pts), pitch em semitons, pausas */
  function summarize(envArr, pitchArr, frameMs) {
    const n = envArr.length; if (n < 5) return null;
    const sorted = [...envArr].sort((a, b) => a - b), p95 = sorted[Math.floor(n * .95)] || 0;
    const thr = Math.max(.008, p95 * .14);
    let a = envArr.findIndex(v => v > thr), b = n - 1 - [...envArr].reverse().findIndex(v => v > thr);
    if (a < 0 || b <= a) return { silent: true };
    a = Math.max(0, a - 3); b = Math.min(n - 1, b + 3);
    const e = envArr.slice(a, b + 1), p = pitchArr.slice(a, b + 1);
    let pauses = 0, run = 0;
    for (const v of e) { if (v < thr) run++; else { if (run * frameMs > 330) pauses++; run = 0; } }
    const sm = e.map((v, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) if (e[i + k] != null) { s += e[i + k]; c++; } return s / c; });
    const mx = Math.max(...sm) || 1;
    const voiced = p.filter(v => v > 0).sort((x, y) => x - y), med = voiced[Math.floor(voiced.length / 2)] || 0;
    const st = p.map(v => v > 0 && med ? 12 * Math.log2(v / med) : NaN);
    return { dur: e.length * frameMs / 1000, pauses, env: resample(sm.map(v => v / mx), 120), st: resampleNaN(st, 120), rawSt: st, rawEnv: sm.map(v => v / mx), median: med };
  }
  function resample(arr, N) { const out = new Float32Array(N); for (let i = 0; i < N; i++) { const x = i / (N - 1) * (arr.length - 1), i0 = Math.floor(x), f = x - i0; out[i] = arr[i0] * (1 - f) + (arr[Math.min(arr.length - 1, i0 + 1)] ?? arr[i0]) * f; } return out; }
  function resampleNaN(arr, N) { const out = new Array(N); for (let i = 0; i < N; i++) { const x = Math.round(i / (N - 1) * (arr.length - 1)); out[i] = arr[x]; } return out; }

  async function analyzeFile(file) {
    const ab = await file.arrayBuffer();
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ac.decodeAudioData(ab); ac.close?.();
    const data = buf.getChannelData(0), sr = buf.sampleRate, hop = Math.floor(sr * .01), win = 2048;
    const envA = [], pA = [];
    for (let i = 0; i + win < data.length; i += hop) {
      const fr = data.subarray(i, i + win); const r = rmsOf(fr); envA.push(r); pA.push(r > .01 && (envA.length % 2 === 0) ? f0Of(fr, sr) : (pA[pA.length - 1] || 0));
    }
    return summarize(envA, pA, 10);
  }

  // ------------------------------------------------------------------ escuta
  let session = null;
  /** inicia escuta. Deve ser chamada direto do clique. Retorna sessão ou null. */
  function listen(opts) {
    const lang = opts.lang;
    if (session) return session;
    // Caminho 1: ditado do Claude (sem áudio bruto)
    if (env.artifact) {
      if (!env.dictation) return null;
      let text = '', partial = '';
      const d = env.dictation;
      const p = d.start();
      const offs = [];
      const sess = { kind: 'dictation', started: Date.now(), result: null };
      offs.push(d.onPartial?.(({ text: t }) => { partial = t; opts.onPartial?.((text + ' ' + t).trim()); }));
      offs.push(d.onFinal?.(({ text: t }) => { text = (text + ' ' + t).trim(); partial = ''; opts.onPartial?.(text); }));
      offs.push(d.onState?.(({ state }) => { if (state === 'idle' && session === sess) sess.stop(); }));
      let resolveR; sess.result = new Promise(r => resolveR = r);
      p.catch(err => { opts.onError?.(err?.code || 'dictation'); sess.stop(true); });
      let stopped = false;
      sess.stop = async (aborted) => {
        if (stopped) return sess.result; stopped = true;
        try { await d.stop(); } catch (e) { }
        offs.forEach(o => typeof o === 'function' && o());
        session = null;
        const t = (text + ' ' + partial).trim();
        resolveR({ text: t, alts: t ? [{ text: t, conf: 0 }] : [], audio: null, aborted, ms: Date.now() - sess.started });
        return sess.result;
      };
      session = sess; return sess;
    }
    // Caminho 2: Web Speech + microfone bruto
    if (!env.webSTT && !env.mic) return null;
    const sess = { kind: env.webSTT ? 'webspeech' : 'audio', started: Date.now() };
    let resolveR; sess.result = new Promise(r => resolveR = r);
    const finals = []; let interim = '';
    let rec = null, stream = null, ac = null, raf = 0, mr = null, chunks = [];
    const envA = [], pA = []; let frame = 0, lastVoice = Date.now(), heard = false;
    if (env.webSTT && !env.sttBlocked) {
      try {
        rec = new SR(); rec.lang = LANGS[lang].recog; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 5;
        rec.onresult = e => {
          interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finals.push([...r].map(a => ({ text: a.transcript, conf: a.confidence || 0 })));
            else interim += r[0].transcript;
          }
          opts.onPartial?.((finals.map(f => f[0].text).join(' ') + ' ' + interim).trim());
        };
        rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { env.sttBlocked = true; notify(); } opts.onError?.(e.error); };
        rec.onend = () => { if (session === sess && !sess._stopping) sess.stop(); };
        rec.start();
      } catch (e) { rec = null; }
    }
    (async () => {
      if (!env.mic || env.micBlocked) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (sess._stopping) { stream.getTracks().forEach(t => t.stop()); return; }
        ac = new (window.AudioContext || window.webkitAudioContext)();
        const src = ac.createMediaStreamSource(stream), an = ac.createAnalyser(); an.fftSize = 2048; src.connect(an);
        const buf = new Float32Array(an.fftSize);
        try { mr = new MediaRecorder(stream); mr.ondataavailable = e => e.data.size && chunks.push(e.data); mr.start(); } catch (e) { mr = null; }
        let t0 = performance.now();
        const tick = () => {
          an.getFloatTimeDomainData(buf);
          const r = rmsOf(buf); envA.push(r);
          pA.push(r > .012 && (frame++ % 2 === 0) ? f0Of(buf, ac.sampleRate) : (r > .012 ? (pA[pA.length - 1] || 0) : 0));
          opts.onLevel?.(Math.min(1, r * 9));
          if (r > .03) { lastVoice = Date.now(); heard = true; }
          if (heard && Date.now() - lastVoice > (opts.silenceMs || 1600) && finals.length) { sess.stop(); return; }
          if (Date.now() - sess.started > (opts.maxMs || 15000)) { sess.stop(); return; }
          raf = requestAnimationFrame(tick);
        };
        sess._frameMs = 16.7; tick();
        sess._t0 = t0;
      } catch (e) {
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { env.micBlocked = true; notify(); }
        if (!rec) { opts.onError?.('mic'); sess.stop(true); }
      }
    })();
    sess.stop = async (aborted) => {
      if (sess._stopping) return sess.result; sess._stopping = true;
      cancelAnimationFrame(raf);
      if (rec) { try { rec.stop(); } catch (e) { } await new Promise(r => setTimeout(r, 450)); }
      let blobUrl = null;
      if (mr && mr.state !== 'inactive') { await new Promise(r => { mr.onstop = r; try { mr.stop(); } catch (e) { r(); } }); blobUrl = chunks.length ? URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/webm' })) : null; }
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (ac) { const elapsed = (Date.now() - sess.started); sess._frameMs = envA.length ? elapsed / envA.length : 16.7; ac.close?.(); }
      session = null;
      // combina alternativas por resultado final
      const alts = [];
      if (finals.length) {
        for (let k = 0; k < 3; k++) {
          const parts = finals.map(f => f[Math.min(k, f.length - 1)]);
          const t = parts.map(p => p.text).join(' ').trim();
          if (t && !alts.some(a => a.text === t)) alts.push({ text: t, conf: parts.reduce((s, p) => s + p.conf, 0) / parts.length });
        }
      } else if (interim) alts.push({ text: interim, conf: 0 });
      const audio = envA.length > 5 ? summarize(envA, pA, sess._frameMs || 16.7) : null;
      if (audio) audio.blobUrl = blobUrl;
      resolveR({ text: alts[0]?.text || '', alts, audio, aborted, ms: Date.now() - sess.started, sttUsed: !!rec });
      return sess.result;
    };
    session = sess;
    return sess;
  }
  const listening = () => !!session;

  // ------------------------------------------------------------------ texto e pontuação
  const isHan = c => /\p{Script=Han}/u.test(c);
  function numFix(s, lang) { return s.replace(/\d+/g, d => (NUMWORDS[lang] || {})[+d] || d); }
  function base(s, lang) {
    let b = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ß/g, 'ss');
    if (lang === 'gn') b = b.replace(/y/g, 'i').replace(/k/g, 'c').replace(/j/g, 'y');
    return b.replace(/[^\p{L}]/gu, '');
  }
  /** tokens da frase-alvo: palavras (ou caracteres no chinês) com pinyin */
  function tokens(stage, lang) {
    if (lang === 'zh') {
      const py = (stage.py || '').split(' '); let k = 0;
      return [...stage.s].map(ch => isHan(ch) ? { w: ch, py: py[k++] || '', han: true } : { w: ch, punct: true });
    }
    const out = []; const re = /([\p{L}\p{M}'’ʼ\-]+)|([^\p{L}\p{M}'’ʼ\-]+)/gu; let m;
    while ((m = re.exec(stage.s))) { if (m[1]) out.push({ w: m[1].replace(/[’ʼ]/g, "'") }); else out.push({ w: m[2], punct: true }); }
    return out;
  }
  /** alinhamento global de caracteres (Needleman-Wunsch) → acerto por caractere do alvo */
  function alignChars(T, H) {
    const n = T.length, m = H.length;
    if (!n) return [];
    if (!m) return new Array(n).fill(0);
    const D = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
    for (let i = 0; i <= n; i++) D[i][0] = i; for (let j = 0; j <= m; j++) D[0][j] = j * .7;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const sub = D[i - 1][j - 1] + (T[i - 1] === H[j - 1] ? 0 : 1);
      D[i][j] = Math.min(sub, D[i - 1][j] + 1, D[i][j - 1] + .7);
    }
    const hit = new Array(n).fill(0); let i = n, j = m;
    while (i > 0 && j > 0) {
      const eq = T[i - 1] === H[j - 1];
      if (D[i][j] === D[i - 1][j - 1] + (eq ? 0 : 1)) { hit[i - 1] = eq ? 1 : 0; i--; j--; }
      else if (D[i][j] === D[i - 1][j] + 1) { i--; }
      else j--;
    }
    return hit;
  }
  function lexicalScore(stage, lang, hypText) {
    const toks = tokens(stage, lang).filter(t => !t.punct);
    const H = lang === 'zh' ? [...numFix(hypText, lang)].filter(isHan).join('') : base(numFix(hypText, lang), lang);
    const T = []; const span = [];
    toks.forEach(t => { const b = lang === 'zh' ? t.w : base(t.w, lang); span.push([T.length, T.length + b.length]); T.push(...b); });
    const hit = alignChars(T.join(''), H);
    const per = toks.map((t, i) => { const [a, b] = span[i]; const len = b - a; const s = len ? hit.slice(a, b).reduce((x, y) => x + y, 0) / len : 0; return { ...t, s: Math.round(100 * s) }; });
    const tot = span.reduce((s, [a, b]) => s + (b - a), 0) || 1;
    let lex = per.reduce((s, t, i) => s + t.s * (span[i][1] - span[i][0]), 0) / tot;
    const extra = Math.max(0, (H.length - T.length) / Math.max(1, T.length));
    lex *= 1 - Math.min(.3, extra * .6);
    return { lex, per };
  }

  // ------------------------------------------------------------------ prosódia esperada
  const FUNC_EN = new Set('a an the to of and in on at for my we i is it you your our are was be by with as or but this that these those they them their there do does did can could will would should have has had me us he she his her its'.split(' '));
  function sylls(word, lang) {
    const w = word.toLowerCase();
    const V = lang === 'de' ? /[aeiouyäöü]+/g : lang === 'gn' ? /[aeiouyáéíóúýãẽĩõũỹ]+/g : lang === 'en' ? /[aeiouy]+/g : /[aeiouáéíóúàèìòùü]+/g;
    let n = (w.match(V) || []).length;
    if (lang === 'en' && /[^aeiou]e$/.test(w) && n > 1) n--;
    return Math.max(1, n);
  }
  function stressIdx(word, n, lang) {
    if (n === 1) return 0;
    const w = word.toLowerCase();
    if (lang === 'es' || lang === 'it' || lang === 'gn') {
      const acc = w.match(/[áéíóúàèìòùý]/); if (acc) { const pre = w.slice(0, acc.index + 1); return Math.min(n - 1, sylls(pre, lang) - 1); }
      if (lang === 'gn') return n - 1;
      if (lang === 'es' && /[^nsaeiou]$/.test(w)) return n - 1;
      return n - 2;
    }
    if (lang === 'de') return /^(be|ge|ver|er|zer|ent|emp)/.test(w) ? 1 : 0;
    return 0;
  }
  const TONE_T = { 1: [.85, .85, .85], 2: [.45, .62, .9], 3: [.38, .12, .5], 4: [.95, .6, .18], 0: [.45, .42, .4] };
  function toneOf(py) {
    const m = py.normalize('NFD').match(/[̄́̌̀]/);
    return m ? { '̄': 1, '́': 2, '̌': 3, '̀': 4 }[m[0]] : 0;
  }
  /** envelope e pitch esperados (0..1), com janelas de sílaba */
  function expected(stage, lang) {
    const syl = [];
    if (lang === 'zh') {
      const toks = tokens(stage, lang); const pys = toks.filter(t => t.han).map(t => toneOf(t.py));
      // sândi do 3º tom
      for (let i = 0; i < pys.length - 1; i++) if (pys[i] === 3 && pys[i + 1] === 3) pys[i] = 2.5;
      let k = 0;
      toks.forEach(t => { if (t.han) { const tn = pys[k++]; syl.push({ amp: tn === 0 ? .5 : .95, dur: tn === 0 ? .14 : .24, tone: tn === 2.5 ? 2 : tn, sandhi: tn === 2.5, label: t.w, py: t.py }); } else if (/[，。？！,.?!]/.test(t.w)) syl.push({ pause: .22 }); });
      const last = syl.filter(s => !s.pause).pop(); if (last && last.tone === 3) last.final3 = true;
    } else {
      tokens(stage, lang).forEach(t => {
        if (t.punct) { if (/[,.;:?!·]/.test(t.w)) syl.push({ pause: /[,;·]/.test(t.w) ? .2 : .1 }); return; }
        const n = sylls(t.w, lang), si = stressIdx(t.w, n, lang), fn = lang === 'en' && FUNC_EN.has(t.w.toLowerCase());
        for (let i = 0; i < n; i++) syl.push({ amp: fn ? .45 : i === si ? 1 : .55, dur: fn ? .14 : i === si ? .26 : .17, stress: !fn && i === si, label: n > 1 ? `${t.w}·${i + 1}` : t.w });
      });
    }
    const total = syl.reduce((s, x) => s + (x.pause || x.dur), 0) || 1;
    const N = 120, envE = new Float32Array(N), pE = new Array(N).fill(NaN);
    let t = 0; const q = /\?/.test(stage.s);
    const spoken = syl.filter(s => !s.pause).length; let si = 0;
    syl.forEach(s => {
      if (s.pause) { t += s.pause; return; }
      const c = (t + s.dur / 2) / total, w = s.dur / total;
      s.t0 = t / total; s.t1 = (t + s.dur) / total;
      for (let i = 0; i < N; i++) { const x = i / (N - 1); const g = Math.exp(-(((x - c) / (w * .45)) ** 2)); envE[i] = Math.max(envE[i], s.amp * g); }
      for (let i = Math.floor(s.t0 * (N - 1)); i <= Math.ceil(s.t1 * (N - 1)); i++) {
        const f = Math.min(1, Math.max(0, (i / (N - 1) - s.t0) / (s.t1 - s.t0)));
        let v;
        if (lang === 'zh') { const tt = s.final3 ? [.3, .12, .55] : (s.tone === 3 ? [.3, .12, .2] : TONE_T[s.tone]); v = f < .5 ? tt[0] + (tt[1] - tt[0]) * f * 2 : tt[1] + (tt[2] - tt[1]) * (f - .5) * 2; }
        else { const decl = .62 - .22 * (si / Math.max(1, spoken - 1)); v = decl + (s.stress ? .25 * Math.sin(f * Math.PI) : 0); if (q && si === spoken - 1) v += .3 * f; }
        if (i >= 0 && i < N) pE[i] = v;
      }
      si++; t += s.dur;
    });
    return { env: envE, pitch: pE, syl: syl.filter(s => !s.pause), seconds: total };
  }
  /** DTW entre envelopes (faixa de Sakoe-Chiba); devolve distância e caminho */
  function dtw(a, b, band = 24) {
    const n = a.length, m = b.length, INF = 1e9;
    const D = Array.from({ length: n + 1 }, () => new Float32Array(m + 1).fill(INF)); D[0][0] = 0;
    for (let i = 1; i <= n; i++) {
      const c = Math.round(i * m / n);
      for (let j = Math.max(1, c - band); j <= Math.min(m, c + band); j++) {
        const d = Math.abs(a[i - 1] - b[j - 1]);
        D[i][j] = d + Math.min(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1]);
      }
    }
    const path = []; let i = n, j = m;
    while (i > 0 && j > 0) { path.push([i - 1, j - 1]); const x = D[i - 1][j - 1], y = D[i - 1][j], z = D[i][j - 1]; if (x <= y && x <= z) { i--; j--; } else if (y < z) i--; else j--; }
    path.reverse();
    return { dist: D[n][m] / (n + m), path };
  }
  function toneScores(exp, audio) {
    if (!audio || !audio.st) return null;
    const { path } = dtw(exp.env, audio.env);
    const map = new Array(120).fill(null).map(() => []);
    path.forEach(([i, j]) => map[i].push(j));
    const stArr = audio.st;
    return exp.syl.map(s => {
      const i0 = Math.floor(s.t0 * 119), i1 = Math.ceil(s.t1 * 119);
      const js = []; for (let i = i0; i <= i1; i++) js.push(...(map[i] || []));
      const vals = [...new Set(js)].sort((x, y) => x - y).map(j => stArr[j]).filter(v => Number.isFinite(v));
      if (vals.length < 3) return { ...s, score: null, heard: null, curve: [] };
      const q = Math.max(1, Math.floor(vals.length / 4));
      const st = vals.slice(0, q).reduce((x, y) => x + y, 0) / q, en = vals.slice(-q).reduce((x, y) => x + y, 0) / q;
      const mn = Math.min(...vals), mean = vals.reduce((x, y) => x + y, 0) / vals.length;
      const f = { slope: en - st, dip: mn - (st + en) / 2, level: mean };
      const T = { 1: { slope: 0, dip: 0, level: 2.5 }, 2: { slope: 4.5, dip: -.5, level: 0 }, 3: { slope: s.final3 ? 1.5 : -1, dip: -2, level: -3.5 }, 4: { slope: -6, dip: 0, level: 1 }, 0: { slope: -1, dip: 0, level: -1 } };
      const dist = k => Math.abs(f.slope - T[k].slope) / 4 + Math.abs(f.level - T[k].level) / 4 + Math.abs(f.dip - T[k].dip) / 3;
      const heard = [1, 2, 3, 4].sort((x, y) => dist(x) - dist(y))[0];
      const score = Math.round(100 * Math.exp(-dist(s.tone) * .55));
      return { ...s, score, heard, curve: vals };
    });
  }
  /** pontuação completa de uma tentativa */
  function evaluate(stage, lang, res) {
    const alts = res.alts && res.alts.length ? res.alts : [{ text: res.text || '', conf: 0 }];
    let best = null;
    for (const a of alts) { const r = lexicalScore(stage, lang, a.text); if (!best || r.lex > best.lex) best = { ...r, text: a.text, conf: a.conf }; }
    const exp = expected(stage, lang);
    let prosody = null, tones = null, rhythm = null, fluency = null;
    const audio = res.audio && !res.audio.silent ? res.audio : null;
    if (audio) {
      rhythm = Math.round(100 * Math.exp(-dtw(exp.env, audio.env).dist * 5.5));
      const ratio = audio.dur / Math.max(.6, exp.seconds * 1.15);
      fluency = Math.round(Math.max(0, 100 - Math.min(60, Math.abs(Math.log(ratio)) * 70) - Math.min(30, audio.pauses * 9)));
      prosody = Math.round(.5 * rhythm + .5 * fluency);
      if (lang === 'zh') tones = toneScores(exp, audio);
    }
    let lex = best.lex;
    if (best.conf > 0) lex *= (.8 + .2 * best.conf);
    let overall = lex, toneAvg = null;
    if (tones) { const v = tones.filter(t => t.score != null).map(t => t.score); if (v.length) { toneAvg = v.reduce((a, b) => a + b, 0) / v.length; overall = .62 * lex + .23 * toneAvg + .15 * (prosody ?? toneAvg); } }
    else if (prosody != null) overall = .8 * lex + .2 * prosody;
    if (!best.text) overall = audio ? Math.min(overall, 15) : 0;
    // atribuição por fonema
    const ph = {};
    (stage.ph || '').split('|').forEach(part => {
      const [k, ws] = part.split(':'); if (!k || !ws) return; const list = ws.split(',').map(w => w.toLowerCase());
      let vals = best.per.filter(t => list.includes(t.w.toLowerCase())).map(t => t.s);
      if (tones && /^t\d$/.test(k)) { const tv = tones.filter(t => list.includes(t.label) && t.score != null).map(t => t.score); if (tv.length) vals = vals.map((v, i) => (v + (tv[i] ?? v)) / 2); }
      if (vals.length) ph[k] = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    });
    return { overall: Math.round(Math.max(0, Math.min(100, overall))), lex: Math.round(lex), per: best.per, heard: best.text, conf: best.conf, prosody, rhythm, fluency, tones, toneAvg: toneAvg != null ? Math.round(toneAvg) : null, ph, exp, audio };
  }

  // ------------------------------------------------------------------ IA (Claude)
  const aiOK = () => !!(env.sample || env.backend?.ai);
  async function ask(messages, opts = {}) {
    if (env.sample) { const r = await env.sample(messages, { modelTier: opts.tier || 'quick', cache: false }); return r.text || ''; }
    if (env.backend?.ai) {
      const r = await fetch(WNT_BASE + '/api/ai', { credentials: 'same-origin', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, max_tokens: opts.max_tokens || 700 }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw { code: r.status === 429 ? 'rate_limited' : 'unavailable', message: j.error };
      return j.text || '';
    }
    throw { code: 'unavailable' };
  }
  function parseJSON(text) {
    const m = text.match(/\{[\s\S]*\}/); if (!m) return null;
    try { return JSON.parse(m[0]); } catch (e) { return null; }
  }

  return { env, aiOK, initCaps, onChange: f => (listeners.add(f), () => listeners.delete(f)), voicesFor, pickVoice, voiceGender, speak, stopSpeaking, listen, listening, evaluate, expected, tokens, toneOf, analyzeFile, ask, parseJSON, lexicalScore, sylls };
})();
