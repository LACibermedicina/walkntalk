/* ==========================================================================
   Walk n' Talk · Telas e interações
   ========================================================================== */
const App = (() => {
  let view = 'hoje', booted = false, gPending = 0, labSel = {}, perc = null, lastEval = null, labEval = null, recSess = null, recCtx = null, recT0 = 0, recTimer = 0;
  const texCache = {};
  let aiBusy = false, room = null, roomLang = null, roomPeers = [], roomMsgs = [], myName = '';
  let call = null, callMuted = false, callTick = 0, callLog = [], live = null, chat = null, chatOnline = 0, myIds = new Set(), pendingAI = null, planText = '';
  let reviewing = false, tasks = [], chatDenied = '', termsCache = null, termsResolve = null;

  // ---------------------------------------------------------------- utilidades de UI
  function toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    $('#toasts').appendChild(el); setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); }, 3200);
  }
  function burst(x, y) {
    if (S.a11y.rm || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cols = [getComputedStyle(document.documentElement).getPropertyValue('--ac').trim() || '#6b4cf5', '#f2c35b', '#ffffff', '#ff8a6a'];
    for (let i = 0; i < 18; i++) {
      const b = document.createElement('i'); b.className = 'burst';
      const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 110;
      b.style.cssText = `left:${x}px;top:${y}px;background:${cols[i % 4]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 30}px`;
      document.body.appendChild(b); setTimeout(() => b.remove(), 950);
    }
  }
  function addXP(n, el) {
    S.xp += n; dayRec().xp += n;
    $('#xp').textContent = S.xp; const p = $('#pill-xp'); p.classList.remove('pop'); void p.offsetWidth; p.classList.add('pop');
    if (el) { const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2); }
  }
  function ring(v, max, size = 84) {
    const r = size / 2 - 7, c = 2 * Math.PI * r, f = Math.min(1, max ? v / max : 0);
    return `<svg class="ring" viewBox="0 0 ${size} ${size}" style="width:${size}px;height:${size}px" role="img" aria-label="${v} de ${max} minutos hoje"><circle class="bg" cx="${size / 2}" cy="${size / 2}" r="${r}"/><circle class="fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - f)}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" font-size="${size > 60 ? 18 : 13}">${v}/${max}</text></svg>`;
  }
  const faceStyle = lang => `background-image:url(${ASSETS.thumbs[lang]})`;
  const T = () => TEACHERS[S.lang], LG = () => LANGS[S.lang];
  const simple = () => S.ui !== 'advanced';
  const qh = k => `<button class="qhelp" data-act="help" data-k="${k}" aria-label="O que é isto?" aria-expanded="false">?</button>`;
  const REAL = () => ['zh', 'gn', 'it'].includes(S.lang) ? '#1f6fe0' : '#f0603a';

  // ---------------------------------------------------------------- avatar
  function teacherCanvas(lang) {
    if (texCache[lang]) return Promise.resolve(texCache[lang]);
    if (lang === 'en') return new Promise(res => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); texCache.en = c; res(c); }; img.src = ASSETS.fabio; });
    return new Promise(res => setTimeout(() => { texCache[lang] = Portraits.paint(TEACHERS[lang]); res(texCache[lang]); }, 20));
  }
  let avatarLang = null;
  async function ensureAvatar() {
    const lang = S.lang;
    if (avatarLang !== lang) {
      const c = await teacherCanvas(lang); if (lang !== S.lang) return;
      if (!Avatar.setTeacher(TEACHERS[lang], c)) { avatarLang = null; fallbackStage(c); return; }
      avatarLang = lang;
    }
    mountAvatar();
  }
  function fallbackStage(c) {
    const el = $('.view:not([hidden]) [data-avatar]'); if (!el) return;
    el.classList.add('av-fallback'); el.style.backgroundImage = `url(${c.toDataURL('image/jpeg', .82)})`; el.querySelector('.loading')?.remove();
  }
  function mountAvatar() {
    const el = $('.view:not([hidden]) [data-avatar]'); if (!el || avatarLang !== S.lang) return;
    if (Avatar.mount(el)) el.querySelector('.loading')?.remove();
    else if (texCache[S.lang]) fallbackStage(texCache[S.lang]);
  }
  const voicePitch = (lang = S.lang) => S.pitch?.[lang] ?? LANGS[lang].vp ?? 1;
  function setTalking(on) { $$('.stage .badge').forEach(b => b.classList.toggle('talk', on)); }
  async function say(text, opts = {}) {
    const lang = opts.lang || S.lang;
    setTalking(true);
    const r = S.profile === 'dyslexia' && !opts.rate ? Math.min(S.rate, .85) : (opts.rate || S.rate);
    await Engine.speak(text, { lang, rate: r, py: opts.py, engine: S.engine === 'claude' ? 'claude' : 'auto', voice: S.voices[lang], pitch: S.pitch?.[lang] });
    setTalking(false);
  }

  // ---------------------------------------------------------------- aplicação geral
  function applyAll() {
    const lg = LANGS[S.lang];
    document.documentElement.style.setProperty('--ac', lg.accent);
    document.documentElement.style.setProperty('--ac-ink', lg.accentInk);
    document.documentElement.style.setProperty('--fs', S.a11y.fs);
    document.body.classList.toggle('dys', S.profile === 'dyslexia' || S.a11y.dys);
    document.body.classList.toggle('hc', !!S.a11y.hc);
    document.body.classList.toggle('rm', !!S.a11y.rm);
    document.body.classList.toggle('adhd', S.profile === 'adhd');
    document.body.classList.toggle('simple', simple());
    $$('[data-s]').forEach(e => { e.textContent = simple() ? e.dataset.s : e.dataset.a; });
    $('#mode-sw').setAttribute('aria-pressed', !simple()); $('#mode-tg').setAttribute('aria-checked', !simple());
    renderAccBtn();
    { const d = $('#v-' + view)?.dataset; if (d) $('#view-title').textContent = simple() && d.stitle ? d.stitle : d.title; }
    $('#rail-face').setAttribute('style', faceStyle(S.lang)); $('#top-face').setAttribute('style', faceStyle(S.lang) + ';width:36px;height:36px');
    $('#rail-lang').textContent = lg.name; $('#rail-teacher').textContent = TEACHERS[S.lang].name;
    $('#xp').textContent = S.xp; $('#streak').textContent = streak();
    $('#pill-streak').title = `${streak()} dia(s) seguidos de prática`;
    renderRailGoal();
    if (booted) { render(view); ensureAvatar(); }
  }
  function renderRailGoal() {
    const m = Math.round(dayRec().sec / 60);
    $('#rail-goal').innerHTML = `${ring(Math.min(m, S.daily), S.daily, 56)}<div class="gt"><b>Meta diária</b><span>${m} de ${S.daily} min hoje</span></div>`;
  }
  function setLang(k) {
    if (!LANGS[k] || k === S.lang) { closeDialogs(); return; }
    Engine.stopSpeaking(); if (recSess) recSess.stop(true);
    S.lang = k; reviewing = false; L(); save(); closeDialogs(); applyAll();
    toast(`${LANGS[k].name} com ${TEACHERS[k].name}`);
    if (room || chat) leaveRoom();
    if (call && call.state !== 'idle') call.stop(true);
    if (live && live.state !== 'idle') live.leave();
  }

  // ---------------------------------------------------------------- roteamento
  function route() {
    const v = location.hash.slice(1);
    if (v === 'revisar') { history.replaceState(null, '', '#hoje'); show('hoje'); setTimeout(() => ACTS.review(), 0); return; }
    show(VIEWS.includes(v) ? v : 'hoje');
  }
  function go(v) { if (location.hash !== '#' + v) location.hash = v; else show(v); }
  function show(v) {
    const prev = view; view = v;
    VIEWS.forEach(x => { $('#v-' + x).hidden = x !== v; });
    $$('[data-view]').forEach(a => { if (a.dataset.view === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    { const d = $('#v-' + v).dataset; $('#view-title').textContent = simple() && d.stitle ? d.stitle : d.title; }
    document.title = `${$('#v-' + v).dataset.title} · Walk n' Talk`;
    if (prev !== v) { Engine.stopSpeaking(); if (recSess) recSess.stop(true); if (prev === 'estudio' && call && call.state !== 'idle') call.stop(); }
    render(v);
    ensureAvatar();
    if (booted && prev !== v) { window.scrollTo(0, 0); $('#view-title').focus({ preventScroll: true }); }
    if (v === 'estudio' && S.studioTab === 'live') joinRoom();
    if (booted && S.onboarded && prev !== v) setTimeout(() => { if (view === v) startTour(v, true); }, 1100);
  }
  function render(v = view) {
    const sub = { hoje: '', rota: '', laboratorio: 'Comparação acústica e treino perceptivo', estudio: '', progresso: '', ajustes: 'Preferências, acessibilidade e dados' };
    const fn = { hoje: renderHoje, rota: renderRota, laboratorio: renderLab, estudio: renderEstudio, progresso: renderProgresso, ajustes: renderAjustes }[v];
    fn();
    const s = sub[v] || `${LG().name} com ${T().name} · ${GOALS[L().goal].label}`;
    $('#view-sub').textContent = v === 'hoje' && S.name ? `${greeting()}, ${S.name}. ${LG().name} com ${T().name}.` : s;
  }
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };

  // ---------------------------------------------------------------- HOJE
  function renderHoje() {
    const lg = LG(), t = T(), l = L(), nx = nextStage(), weak = weakList(), td = todayFlags(), due = dueReviews();
    const mins = Math.round(dayRec().sec / 60), avg = avgRecent(), lp = langProgress(S.lang);
    const w0 = weak[0] && weak[0].s < 85 ? weak[0] : null, P = PHONEMES[S.lang];
    const modeTxt = S.mode === 'teacher' ? `Aula ao vivo com ${liveName()}` : S.mode === 'avatar' ? `Diálogo com ${t.name}` : `Diálogo com ${t.name} e sala ao vivo`;
    const pi = (act, n, done, title, sub) => `<li><button class="pi ${done ? 'done' : ''}" data-act="${act}"><span class="n">${done ? icon('check') : n}</span><span><b>${title}</b><span>${sub}</span></span>${icon('next')}</button></li>`;
    const ann = Engine.env.backend?.announcement ? `<div class="banner" role="note">${icon('info')}<span>${esc(Engine.env.backend.announcement)}</span></div>` : '';
    const ck = d => d ? `<span class="ck" aria-label="feito hoje">${icon('check')}</span>` : '';
    const planCard = simple() ? `<div class="card plan stack">
        <div class="row between" style="align-items:flex-start"><div><h2>Seu treino de hoje ${qh('plan')}</h2><p class="muted small" style="margin-top:4px">${S.daily} min · ${streak()} dia(s) seguidos · ${S.xp} XP</p></div>${ring(Math.min(mins, S.daily), S.daily)}</div>
        <div class="acts" style="grid-template-columns:minmax(0,1fr)">
          <button class="b3d act3d" data-act="plan-oral"><span class="bubble">${icon('mic')}</span><span class="tx">Praticar uma frase<small>${esc(nx.stage.t)} · ${GOALS[nx.g].short}</small></span>${ck(td.oral)}</button>
          <button class="b3d act3d sky" data-act="plan-studio"><span class="bubble">${icon('chat')}</span><span class="tx">Conversar com ${esc(t.name)}<small>${esc(modeTxt)}</small></span>${ck(td.studio)}</button>
          <button class="b3d act3d warm" data-act="plan-lab"><span class="bubble">${icon('ear')}</span><span class="tx">Treinar um som<small>${w0 ? `/${esc(P[w0.k].ipa)}/ ${esc(P[w0.k].name)} · ${w0.s}%` : 'Ouvido e pronúncia'}</small></span>${ck(td.lab)}</button>
        </div>
        ${due.length ? `<button class="b3d sm ghost3d" data-act="review">${icon('refresh')}${due.length} revisão(ões) para hoje</button>` : ''}
      </div>` : null;
    $('#v-hoje').innerHTML = `${ann}
    <div class="hero">
      <div class="stage" data-avatar data-framing="bust" role="img" aria-label="${esc(t.name)}, professor 3D de ${esc(lg.name)}, em mosaico de ${esc(t.mat.toLowerCase())}">
        <div class="loading">Preparando ${esc(t.name)}…</div>
        <div class="badge"><i></i>${esc(t.name)} · ${esc(t.mat)}</div>
        <div class="cap">
          <div class="t" lang="${lg.bcp}">${esc(lg.greet)}</div>
          ${lg.greetPy ? `<div class="py">${esc(lg.greetPy)}</div>` : ''}
          <div class="p">${esc(lg.greetPt)}</div>
          <div class="row" style="margin-top:12px">${simple() ? `<button class="b3d sm sky" data-act="say-greet">${icon('play')}Ouvir</button>` : `<button class="btn sm" data-act="say-greet">${icon('play')}Ouvir</button><button class="btn sm pri" data-act="plan-oral">Começar sessão${icon('next')}</button>`}</div>
        </div>
      </div>
      ${planCard || `<div class="card plan">
        <div class="row between" style="align-items:flex-start"><div><h2>Plano de hoje ${qh('plan')}</h2><p class="muted small" style="margin-top:4px">As três fases do PNHAL em ${S.daily} minutos${S.profile === 'adhd' ? ', em micro-sprints' : ''}.</p></div>${ring(Math.min(mins, S.daily), S.daily)}</div>
        <ol>
          ${pi('plan-oral', 1, td.oral, 'Rota e voz', `${esc(nx.stage.t)} · ${GOALS[nx.g].short}`)}
          ${pi('plan-lab', 2, td.lab, 'Onda e reforço', w0 ? `/${esc(P[w0.k].ipa)}/ ${esc(P[w0.k].name)} · ${w0.s}%` : 'Treino perceptivo de pares mínimos')}
          ${pi('plan-studio', 3, td.studio, 'Estúdio', esc(modeTxt))}
        </ol>
        ${tipHTML()}
        ${due.length ? `<div class="note" style="margin-top:14px">${icon('refresh')}<span><b style="color:var(--ink)">${due.length} revisão(ões) espaçada(s)</b> pronta(s) hoje. <button class="btn sm ghost" data-act="review">Revisar agora</button></span></div>` : ''}
      </div>`}
    </div>
    ${tasksHTML()}
    <div class="tiles adv">
      <div class="tile"><b class="num">${streak()}</b><span>dias seguidos</span></div>
      <div class="tile"><b class="num">${S.xp}</b><span>XP total</span></div>
      <div class="tile"><b class="num">${avg != null ? avg + '%' : '—'}</b><span>pronúncia recente</span></div>
      <div class="tile"><b class="num">${lp.ok}/${lp.n}</b><span>etapas validadas</span></div>
    </div>
    <div class="grid2 secondary adv">
      <div class="card"><div class="sec-h"><div><h2>Fragilidades detectadas</h2><p>Abaixo de 78% viram reforço automático. Meta: 85%.</p></div><a class="btn sm" href="#laboratorio">${icon('wave')}Laboratório</a></div>
        ${weak.length ? `<div class="bars">${weak.slice(0, 5).map(w => barRow(`<b class="ipa">/${esc(P[w.k].ipa)}/</b><span class="muted">${esc(P[w.k].name)}</span>`, w.s, `data-act="open-ph" data-k="${w.k}"`)).join('')}</div>` : `<div class="empty">Grave sua primeira frase na rota. O sistema mede cada palavra e mapeia os fonemas que precisam de reforço.</div>`}
      </div>
      <div class="card"><div class="sec-h"><div><h2>Rotas por objetivo</h2><p>Etapas validadas em cada trilha de ${esc(lg.name)}.</p></div></div>
        <div class="bars">${GKEYS.map(g => { const p = goalProgress(g); return barRow(`<b>${GOALS[g].short}</b>${g === l.goal ? '<span class="chip ac">atual</span>' : ''}`, Math.round(p.ok / p.n * 100), `data-act="set-goal" data-g="${g}"`, `${p.ok}/${p.n}`); }).join('')}</div>
      </div>
    </div>`;
  }
  // ---------------------------------------------------------------- tarefas da turma
  const taskProg = t => { const st = S.langs[t.lang]?.st || {}; const items = t.items.map(k => ({ k, ok: (st[k]?.b || 0) >= 85 || !!t.progress?.items?.find(x => x.k === k && x.ok) })); return { items, done: items.filter(x => x.ok).length }; };
  const fmtDue = d => { if (!d) return ''; const days = Math.round((new Date(d + 'T23:59:59') - Date.now()) / 864e5); const dt = new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); return days < 0 ? `prazo ${dt} (vencido)` : days === 0 ? 'prazo hoje' : days === 1 ? 'prazo amanhã' : `prazo ${dt}`; };
  function tasksHTML() {
    if (!tasks.length) return '';
    const rows = tasks.map(t => {
      const p = taskProg(t), all = p.done === t.items.length, late = t.due && new Date(t.due + 'T23:59:59') < Date.now() && !all;
      return `<div class="task ${all ? 'done' : ''}"><div class="task-h"><span><b>${esc(t.title)}</b><span class="muted small"> · ${esc(LANGS[t.lang]?.name || t.lang)} · ${esc(t.turmaName || t.turma)}</span></span>
        <span class="row" style="gap:6px">${t.due ? `<span class="chip ${late ? 'bad' : all ? 'ok' : 'warn'}">${esc(fmtDue(t.due))}</span>` : ''}<span class="chip ${all ? 'ok' : 'ac'}">${p.done}/${t.items.length}</span></span></div>
        ${t.note ? `<p class="small muted">${esc(t.note)}</p>` : ''}
        <div class="task-items">${p.items.map(it => { const [g, i] = it.k.split('.'); const st = ROUTES[t.lang]?.[g]?.[+i]; return `<button class="chip ${it.ok ? 'ok' : ''}" data-act="task-item" data-l="${esc(t.lang)}" data-k="${esc(it.k)}" ${st ? '' : 'disabled'} title="${esc(st ? st.s : 'Etapa indisponível neste aparelho')}">${it.ok ? icon('check') : icon('mic')}${esc(st ? st.t : it.k)}</button>`; }).join('')}</div></div>`;
    }).join('');
    const open = tasks.filter(t => taskProg(t).done < t.items.length).length;
    return `<section class="card" aria-labelledby="tasks-h"><div class="sec-h"><div><h2 id="tasks-h" class="row" style="gap:8px">${icon('task')}Tarefas da turma</h2><p>${open ? `${open} tarefa(s) em aberto. Cada etapa conta quando passa de 85%.` : 'Tudo entregue. Bom trabalho!'}</p></div></div><div class="tasks">${rows}</div></section>`;
  }
  async function loadTasks() {
    if (!Store.user) { if (tasks.length) { tasks = []; if (view === 'hoje') { render('hoje'); mountAvatar(); } } return; }
    try { const r = await AgoraLink.call('GET', '/api/me/tasks'); tasks = r.tasks || []; if (view === 'hoje') { render('hoje'); mountAvatar(); } } catch (e) { }
  }
  function tipHTML() {
    const P = PHONEMES[S.lang], keys = Object.keys(P), w = weakList()[0];
    const d = new Date(), k = w && w.s < 85 ? w.k : keys[(d.getDate() + d.getMonth()) % keys.length], ph = P[k];
    return `<div class="tip"><div class="h">${icon('bulb')}Dica de ${esc(T().name)}: <span class="ipa">/${esc(ph.ipa)}/</span> ${esc(ph.name)}</div><p>${esc(ph.tip)}</p><div class="row" lang="${LG().bcp}">${ph.words.slice(0, 3).map(x => `<button class="btn sm" data-act="say-word" data-w="${esc(x)}">${icon('play')}${esc(x)}</button>`).join('')}<button class="btn sm ghost" data-act="open-ph" data-k="${k}">Treinar${icon('next')}</button></div></div>`;
  }
  function barRow(label, v, attrs = '', txt) {
    return `<button class="bar-row" ${attrs}><span class="lbl">${label}</span><span class="meter ${scoreClass(v)}" style="--v:${v}"><i></i></span><span class="v num">${txt || v + '%'}</span></button>`;
  }

  // ---------------------------------------------------------------- ROTA
  function renderRota() {
    const l = L(), lang = S.lang, cur = currentStage(), P = PHONEMES[lang];
    const g = cur.g || l.goal, weakAd = weakList().filter(w => w.s < 78);
    const stages = ROUTES[lang][g];
    $('#v-rota').innerHTML = `
    <div class="goals" role="group" aria-label="Objetivos">${GKEYS.map(k => { const p = goalProgress(k); return `<button aria-pressed="${k === g && !cur.ph}" data-act="set-goal" data-g="${k}"><b class="row" style="gap:6px">${icon(GOAL_ICON[k])}${GOALS[k].short}</b><span>${p.ok}/${p.n} validadas</span></button>`; }).join('')}</div>
    <div class="route">
      <nav class="card path adv" aria-label="Etapas da rota">
        <ol>${stages.map((st, i) => { const r = stRec(stageKey(g, i)); const cls = r?.b >= 85 ? 'done' : r?.n && r.b < 78 ? 'weak' : ''; return `<li class="${cls}"><button data-act="pick-stage" data-g="${g}" data-i="${i}" ${!cur.ph && cur.i === i && cur.g === g ? 'aria-current="step"' : ''}><span class="dot">${r?.b >= 85 ? icon('check') : i + 1}</span><span><b>${esc(st.t)}</b><small>${esc(st.c)}</small></span>${r?.n ? `<span class="chip ${scoreClass(r.b)}">${r.b}%</span>` : ''}</button></li>`; }).join('')}</ol>
        <h3>Reforço adaptativo</h3>
        ${weakAd.length ? `<ol>${weakAd.map(w => `<li class="weak"><button data-act="pick-ph" data-k="${w.k}" ${cur.ph === w.k ? 'aria-current="step"' : ''}><span class="dot">${esc(P[w.k].ipa.length > 3 ? '!' : P[w.k].ipa)}</span><span><b>${esc(P[w.k].name)}</b><small>Gerado pela análise · ${w.n} medição(ões)</small></span><span class="chip bad">${w.s}%</span></button></li>`).join('')}</ol>` : `<p class="muted small" style="padding:0 10px 6px">Fonemas abaixo de 78% aparecem aqui automaticamente.</p>`}
        <h3>Missões da IA</h3>
        ${l.ai.length ? `<ol>${l.ai.slice().reverse().map(st => { const r = stRec('ai.' + st.id); return `<li class="${r?.b >= 85 ? 'done' : ''}"><button data-act="pick-ai" data-id="${esc(st.id)}" ${cur.ai === st.id ? 'aria-current="step"' : ''}><span class="dot">${r?.b >= 85 ? icon('check') : icon('spark')}</span><span><b>${esc(st.t)}</b><small>${esc(st.c)}</small></span>${r?.n ? `<span class="chip ${scoreClass(r.b)}">${r.b}%</span>` : ''}</button></li>`; }).join('')}</ol>` : ''}
        ${Engine.aiOK() ? `<div style="padding:6px 10px 4px"><button class="btn sm" data-act="ai-missions">${icon('spark')}Gerar 3 missões com IA</button></div>` : `<p class="muted small" style="padding:0 10px 6px">Com IA disponível, o professor cria missões novas focadas nas suas fragilidades.</p>`}
      </nav>
      ${practiceHTML(cur)}
    </div>`;
    if (lastEval && lastEval.key === (cur.key || 'ph:' + cur.ph)) showResult(lastEval.ev, false);
  }
  function tokHTML(stage, lang, hl = []) {
    const toks = Engine.tokens(stage, lang);
    if (lang === 'zh') return toks.map(t => t.han ? `<button class="tok ${hl.includes(t.w) ? 'hl' : ''}" data-act="say-tok" data-w="${esc(t.w)}" data-py="${esc(t.py)}"><ruby class="t${Engine.toneOf(t.py)}">${esc(t.w)}<rt>${esc(t.py)}</rt></ruby></button>` : `<span>${esc(t.w)}</span>`).join('');
    return toks.map(t => t.punct ? `<span>${esc(t.w)}</span>` : `<button class="tok ${hl.includes(t.w.toLowerCase()) ? 'hl' : ''}" data-act="say-tok" data-w="${esc(t.w)}">${esc(t.w)}</button>`).join('');
  }
  function phTargets(stage, lang) {
    const P = PHONEMES[lang];
    return stage.ph.split('|').map(p => { const [k] = p.split(':'); const v = L().ph[k]; return P[k] ? `<button class="chip ${v ? scoreClass(v.s) : 'ac'}" data-act="open-ph" data-k="${k}" title="${esc(P[k].name)}"><span class="ipa">/${esc(P[k].ipa)}/</span>${v ? ` ${v.s}%` : ''}</button>` : ''; }).join('');
  }
  function practiceHTML(cur) {
    const lang = S.lang, st = cur.stage, n = cur.g ? ROUTES[lang][cur.g].length : null;
    const hl = st.ph.split('|').flatMap(p => (p.split(':')[1] || '').split(',')).map(w => lang === 'zh' ? w : w.toLowerCase());
    const sttOK = Engine.env.artifact ? !!Engine.env.dictation : (Engine.env.webSTT && !Engine.env.sttBlocked) || Engine.env.mic;
    return `<section class="card practice" aria-labelledby="p-title">
      <div class="p-head">
        <div class="stage" data-avatar data-framing="face" role="img" aria-label="${esc(T().name)}"><div class="loading"></div><div class="badge" style="padding:4px;top:6px;left:6px"><i></i></div></div>
        <div>
          <div class="kicker">${reviewing ? `Revisão espaçada · ${dueReviews().length} pendente(s) hoje` : cur.ph ? 'Reforço adaptativo' : cur.ai ? 'Missão criada pela IA' : `Etapa ${cur.i + 1} de ${n} · ${GOALS[cur.g].label}`} · produção oral</div>
          <h2 id="p-title">${esc(st.t)}</h2>
          <p class="muted small">${esc(st.c)}</p>
          <div class="targets" style="margin-top:8px">${phTargets(st, lang)}${qh('targets')}</div>
          ${cur.g ? `<div class="stage-dots smp" style="margin-top:10px" aria-label="Etapa ${cur.i + 1} de ${n}">${ROUTES[lang][cur.g].map((x, k) => `<i class="${k === cur.i ? 'on' : (stRec(stageKey(cur.g, k))?.b || 0) >= 85 ? 'ok' : ''}"></i>`).join('')}</div>` : ''}
        </div>
      </div>
      <div class="sentence">
        <div class="toks ${lang === 'zh' ? 'zh' : ''}" lang="${LG().bcp}">${tokHTML(st, lang, hl)}</div>
        <div class="tr ${S.hideTr ? 'hid' : ''}"><span class="txt">${esc(st.tr)}</span><button class="btn ghost sm" data-act="toggle-tr" aria-pressed="${S.hideTr}">${S.hideTr ? 'Mostrar tradução' : 'Ocultar tradução'}</button></div>
        ${LG().approx ? `<div class="note" style="margin-top:12px">${icon('info')}<span>Não há voz nem reconhecimento de guarani nos navegadores: o modelo sonoro usa voz em espanhol e a pontuação é aproximada. Use as dicas do laboratório e valide com o professor ao vivo.</span></div>` : ''}
      </div>
      ${simple() ? `<div class="ctrl"><button class="b3d sky" data-act="play-model">${icon('play')}Ouvir</button><button class="b3d ghost3d" data-act="play-slow">${icon('slow')}Devagar</button></div>` : `<div class="ctrl">
        <button class="btn" data-act="play-model">${icon('play')}Ouvir modelo <span class="kbd">Espaço</span></button>
        <button class="btn" data-act="play-slow">${icon('slow')}Devagar 0,75×</button>
        <button class="btn" data-act="shadow" title="Ouça e grave logo em seguida">${icon('shadow')}Shadowing</button>
        ${st.a ? `<button class="btn ghost" data-act="play-prompt" title="${esc(st.a)}">${icon('chat')}Pergunta do professor</button>` : ''}
      </div>`}
      <div class="rec" id="rec">
        <button class="${simple() ? 'b3d round' : 'mic'}" id="mic" data-act="rec" aria-pressed="false" aria-label="Gravar minha pronúncia">${icon('mic')}</button>
        <div>
          <div class="row between"><b id="rec-status">${sttOK ? 'Toque e fale a frase em voz alta' : 'Fale a frase e avalie sua tentativa'}</b>${qh('mic')}<span class="num muted small" id="rec-time">0:00</span></div>
          <div class="vu" id="vu" aria-hidden="true">${'<i></i>'.repeat(32)}</div>
          <div class="live" id="live"></div>
        </div>
      </div>
      <div class="result" id="result" hidden aria-live="polite"></div>
      ${cur.ph || cur.ai ? '' : `<div class="row between"><button class="btn ghost" data-act="prev-stage" ${cur.i === 0 ? 'disabled' : ''}>${icon('back')}Anterior</button><button class="btn" data-act="next-stage">Próxima etapa <span class="kbd">N</span>${icon('next')}</button></div>`}
    </section>`;
  }
  function feedbackText(ev, stage) {
    const lang = S.lang, P = PHONEMES[lang];
    if (!ev.heard) return 'Não captei sua voz. Verifique o microfone e fale um pouco mais perto.';
    const worst = ev.per.slice().sort((a, b) => a.s - b.s)[0];
    const phk = stage.ph.split('|').map(p => p.split(':')).find(([k, ws]) => ws.split(',').map(w => w.toLowerCase()).includes((worst?.w || '').toLowerCase()));
    if (ev.overall >= 85) return `Ótimo! ${ev.overall}% de correspondência. Etapa validada e agendada para revisão espaçada.`;
    let t = `Correspondência de ${ev.overall}%. Menor precisão em “${worst.w}” (${worst.s}%).`;
    if (phk && P[phk[0]]) t += ` Foco em /${P[phk[0]].ipa}/: ${P[phk[0]].tip}`;
    else t += ' Ouça o modelo devagar e repita palavra por palavra.';
    return t;
  }
  function showResult(ev, fresh = true) {
    const box = $('#result'); if (!box) return;
    const cur = currentStage(), cls = scoreClass(ev.overall);
    box.hidden = false;
    const tonesTxt = ev.toneAvg != null ? `<span class="chip">Tons ${ev.toneAvg}%</span>` : '';
    box.innerHTML = `
      <div class="score"><div class="big ${cls} num">${ev.overall}%</div><div><b>${scoreLabel(ev.overall)}</b> ${qh('score')}<p class="muted small">${ev.self ? 'Autoavaliação' : ev.audio ? 'Inteligibilidade + prosódia medidas no microfone' : 'Inteligibilidade estimada pelo reconhecimento de fala'}</p></div></div>
      ${ev.per && ev.heard ? `<div class="wchips" lang="${LG().bcp}">${ev.per.map(p => `<span class="wchip ${scoreClass(p.s)}">${esc(p.w)}${p.py ? `<small class="muted" style="font-weight:500">${esc(p.py)}</small>` : ''}<small>${p.s}%</small></span>`).join('')}</div>` : ''}
      ${ev.heard ? `<p class="small"><span class="muted">Ouvi:</span> “${esc(ev.heard)}”</p>` : ''}
      <p>${esc(ev.self ? 'Registro de autoavaliação salvo. Para medir cada palavra, use um navegador com reconhecimento de fala.' : feedbackText(ev, cur.stage))}</p>
      ${Engine.aiOK() && !ev.self && ev.heard ? `<div id="ai-box"><button class="btn sm" data-act="ai-explain">${icon('spark')}Explicar meus erros com IA</button></div>` : ''}
      ${ev.prosody != null || tonesTxt ? `<div class="metrics">${ev.rhythm != null ? `<span class="chip">Ritmo ${ev.rhythm}%</span>` : ''}${ev.fluency != null ? `<span class="chip">Fluência ${ev.fluency}%</span>` : ''}${ev.audio ? `<span class="chip">${ev.audio.pauses} pausa(s) · ${ev.audio.dur.toFixed(1)} s</span>` : ''}${tonesTxt}</div>` : ''}
      <div class="row">
        ${ev.audio?.blobUrl ? `<button class="btn sm" data-act="play-mine">${icon('play')}Ouvir minha gravação</button>` : ''}
        <button class="${simple() ? 'b3d sm ghost3d' : 'btn sm'}" data-act="rec-again">${icon('refresh')}Tentar de novo</button>
        ${Object.entries(ev.ph).filter(([k, v]) => v < 85).slice(0, 1).map(([k]) => `<button class="btn sm" data-act="open-ph" data-k="${k}">${icon('wave')}Treinar /${esc(PHONEMES[S.lang][k].ipa)}/ no laboratório</button>`).join('')}
        ${reviewing && dueReviews().length && ev.overall >= 78 ? `<button class="${simple() ? 'b3d sm ok' : 'btn sm pri'}" data-act="review">Próxima revisão (${dueReviews().length})${icon('next')}</button>` : !reviewing && !cur.ph && !cur.ai && ev.overall >= 78 ? `<button class="${simple() ? 'b3d sm ok' : 'btn sm pri'}" data-act="next-stage">Próxima etapa${icon('next')}</button>` : ''}
      </div>`;
    if (fresh) box.scrollIntoView({ behavior: S.a11y.rm ? 'auto' : 'smooth', block: 'nearest' });
  }

  // ---------------------------------------------------------------- gravação
  function setRecUI(on) {
    const mic = $('#mic'), rec = $('#rec');
    if (mic) { mic.setAttribute('aria-pressed', on); mic.innerHTML = icon(on ? 'stop' : 'mic'); mic.setAttribute('aria-label', on ? 'Parar e analisar' : 'Gravar minha pronúncia'); }
    $$('[data-act=rec-studio]').forEach(b => { b.setAttribute('aria-pressed', on); b.innerHTML = icon(on ? 'stop' : 'mic'); });
    rec?.classList.toggle('on', on);
    const s = $('#rec-status'); if (s) s.textContent = on ? 'Ouvindo… toque de novo para analisar' : 'Toque e fale a frase em voz alta';
    clearInterval(recTimer);
    if (on) { recT0 = Date.now(); recTimer = setInterval(() => { const t = Math.floor((Date.now() - recT0) / 1000); const el = $('#rec-time'); if (el) el.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; if (recSess?.kind === 'dictation') setVu(.3 + .3 * Math.random()); }, 200); }
    else setVu(0);
  }
  function setVu(v) { const bars = $$('#vu i'); bars.forEach((b, i) => { const k = Math.max(.12, Math.min(1, v * (0.6 + 0.8 * Math.abs(Math.sin(i * 1.7 + Date.now() / 140))))); b.style.height = (k * 100) + '%'; }); }
  function setLive(t) { const el = $('#live'); if (el) el.textContent = t; const st = $('#studio-live'); if (st) st.textContent = t; }

  function startRec(ctx) {
    if (recSess) { recSess.stop(); return; }
    Engine.stopSpeaking(); setTalking(false);
    const sess = Engine.listen({ lang: S.lang, onPartial: setLive, onLevel: setVu, onError: e => { if (e === 'no-speech') toast('Não ouvi nada. Tente falar mais perto do microfone.'); else if (e === 'not_granted' || e === 'not-allowed' || e === 'mic') toast('Sem acesso ao microfone. Libere a permissão ou use a autoavaliação.'); } });
    if (!sess) { selfAssess(ctx); return; }
    recSess = sess; recCtx = ctx; setRecUI(true); setLive('');
    sess.result.then(res => {
      recSess = null; setRecUI(false);
      if (res.aborted && !res.text) return;
      onResult(ctx, res);
    });
  }
  function selfAssess(ctx) {
    const box = ctx === 'practice' ? $('#result') : ctx === 'lab' ? $('#lab-result') : null;
    const msg = Engine.env.artifact ? 'O ditado por voz não está disponível nesta visualização (ele funciona no Chrome e no app desktop do Claude).' : 'Este navegador não oferece reconhecimento de fala. No Chrome ou Edge a pontuação é automática.';
    if (!box) { toast(msg); return; }
    box.hidden = false;
    box.innerHTML = `<p><b>Autoavaliação guiada.</b> ${esc(msg)}</p><p class="muted small">Ouça o modelo, repita em voz alta duas vezes e marque como saiu:</p>
      <div class="row"><button class="btn" data-act="self" data-v="92" data-ctx="${ctx}">Saiu igual ao modelo</button><button class="btn" data-act="self" data-v="80" data-ctx="${ctx}">Quase igual</button><button class="btn" data-act="self" data-v="62" data-ctx="${ctx}">Ainda difícil</button></div>`;
  }
  function onResult(ctx, res) {
    if (ctx === 'studio') return studioHeard(res);
    const cur = ctx === 'lab' ? { stage: adaptiveStage(labSel[S.lang]), key: null, ph: labSel[S.lang] } : currentStage();
    const ev = Engine.evaluate(cur.stage, S.lang, res);
    commit(cur, ev, ctx);
  }
  function commit(cur, ev, ctx) {
    const l = L(), now = Date.now(), prevB = cur.key ? (l.st[cur.key]?.b || 0) : 0;
    if (cur.key) {
      const r = l.st[cur.key] ||= { b: 0, l: 0, n: 0, iv: 0, due: 0 };
      r.n++; r.l = ev.overall; r.b = Math.max(r.b, ev.overall); r.t = now;
      r.iv = ev.overall >= 85 ? (r.iv ? Math.min(60, r.iv * 2.3) : 1) : ev.overall >= 78 ? Math.max(1, (r.iv || 1) * 1.3) : 0;
      r.due = now + r.iv * 864e5;
    }
    for (const [k, v] of Object.entries(ev.ph)) { const p = l.ph[k] ||= { s: v, n: 0 }; p.s = p.n ? Math.round(p.s * .6 + v * .4) : v; p.n++; p.t = now; }
    l.hist.push({ t: now, s: ev.overall, k: cur.key || 'ph:' + cur.ph }); if (l.hist.length > 80) l.hist.splice(0, l.hist.length - 80);
    dayRec().att++; const td = todayFlags(); if (ctx === 'lab') td.lab = 1; else if (ctx === 'practice') td.oral = 1;
    const mic = $(ctx === 'lab' ? '#lab-mic' : '#mic');
    const gain = ev.overall >= 85 ? 45 : ev.overall >= 78 ? 25 : 12;
    addXP(gain, (ev.overall >= 85 || (S.profile === 'adhd' && ev.overall >= 78)) ? mic : null);
    save();
    $('#streak').textContent = streak(); renderRailGoal();
    if (ctx === 'lab') { labEval = { k: cur.ph, ev }; renderLab(); return; }
    if (ctx.startsWith('studio')) { todayFlags().studio = 1; return; }
    lastEval = { key: cur.key || 'ph:' + cur.ph, ev, stage: cur.stage };
    const reviewsDone = reviewing && ev.overall >= 78 && !dueReviews().length;
    renderRota(); mountAvatar();
    showResult(ev);
    toast(reviewsDone ? `${ev.overall}% · +${gain} XP · revisões de hoje concluídas!` : `${ev.overall}% · +${gain} XP${ev.overall < 78 ? ' · reforço adicionado' : ''}`);
    if (reviewsDone) reviewing = false;
    if (tasks.length) tasks.forEach(t => { if (t.lang === S.lang && t.items.includes(cur.key) && ev.overall >= 85 && prevB < 85 && taskProg(t).done === t.items.length) toast(`Tarefa “${t.title}” concluída!`); });
  }

  // ---------------------------------------------------------------- LABORATÓRIO
  function renderLab() {
    const lang = S.lang, P = PHONEMES[lang], keys = Object.keys(P), l = L();
    let k = labSel[lang]; if (!P[k]) k = labSel[lang] = (weakList()[0]?.k) || keys[0];
    const ph = P[k], v = l.ph[k], pr = l.perc?.[k];
    const st = adaptiveStage(k), ev = labEval && labEval.k === k ? labEval.ev : null;
    $('#v-laboratorio').innerHTML = `
    <div class="ph-strip" role="group" aria-label="Fonemas de ${esc(LG().name)}">${keys.map(x => { const s = l.ph[x]; return `<button aria-pressed="${x === k}" data-act="lab-ph" data-k="${x}" class="${s && s.s < 78 ? 'w' : ''}"><span class="s ipa">/${esc(P[x].ipa)}/</span><small>${esc(P[x].name)}</small><small>${s ? s.s + '%' + (s.s >= 85 ? ' · calibrado' : s.s < 78 ? ' · reforço' : '') : 'não medido'}</small></button>`; }).join('')}</div>
    <div class="lab">
      <section class="card">
        <div class="ph-big"><div class="sym ipa" aria-hidden="true">${esc(ph.ipa)}</div><div><h2>${esc(ph.name)}</h2><p class="muted small">${v ? `Correspondência atual ${v.s}% em ${v.n} medição(ões) · meta 85%` : 'Ainda não medido nas suas gravações'}</p>${v ? `<div class="meter ${scoreClass(v.s)}" style="--v:${v.s};margin-top:8px;max-width:240px"><i></i></div>` : ''}</div></div>
        <dl class="howto"><div><dt>Como articular</dt><dd>${esc(ph.tip)}</dd></div><div><dt>Erro típico de quem fala português</dt><dd>${esc(ph.err)}</dd></div></dl>
        <div style="margin-top:16px"><div class="lbl" style="font-weight:650;font-size:14px;margin-bottom:8px">Palavras de exemplo</div><div class="row" lang="${LG().bcp}">${ph.words.map(w => `<button class="btn sm" data-act="say-word" data-w="${esc(w)}">${icon('play')}${esc(w)}</button>`).join('')}</div></div>
      </section>
      <section class="card" aria-labelledby="perc-h">
        ${ph.pairs.length ? percHTML(k, ph, pr) : `<h2 id="perc-h">Treino articulatório</h2><p class="muted small" style="margin-top:4px">Este som não tem pares mínimos úteis para treino de escuta. Faça a sequência abaixo em voz alta, três vezes, exagerando o movimento.</p>
          <ol class="stack" style="margin:14px 0 0;padding-left:20px"><li>Ouça cada palavra de exemplo e observe a posição da língua descrita ao lado.</li><li>Repita só o som isolado, devagar, por 5 segundos.</li><li>Grave a frase de reforço abaixo e compare a sua onda com a esperada.</li></ol>`}
      </section>
      <section class="card wave-card" aria-labelledby="wave-h">
        <div class="sec-h"><div><h2 id="wave-h"><span class="adv">Onda esperada e onda realizada</span><span class="smp">Grave e compare</span> ${qh('wave')}</h2><p>${st.custom ? 'Frase criada pela IA' : 'Frase de reforço'} para /${esc(ph.ipa)}/${st.custom && st.tr ? ` · ${esc(st.tr)}` : ''}. Meta para superar a fragilidade: 85%.</p></div>
          <div class="row">${Engine.aiOK() ? `<button class="btn sm adv" data-act="ai-drill">${icon('spark')}Nova frase com IA</button>` : ''}${st.custom ? `<button class="btn sm ghost" data-act="drill-reset">Frase padrão</button>` : ''}<button class="btn sm" data-act="lab-play">${icon('play')}Ouvir</button><button class="btn sm" data-act="lab-slow">${icon('slow')}0,75×</button>
          <label class="btn sm adv" style="cursor:pointer">${icon('upload')}Enviar áudio<input type="file" accept="audio/*" id="lab-file" class="sr"></label></div></div>
        <div class="sentence" style="margin-bottom:14px"><div class="toks ${lang === 'zh' ? 'zh' : ''}" lang="${LG().bcp}">${tokHTML(st, lang, [])}</div></div>
        <div class="rec" id="rec" style="margin-bottom:14px"><button class="${simple() ? 'b3d round' : 'mic'}" id="lab-mic" data-act="lab-rec" aria-pressed="false" aria-label="Gravar e calibrar a onda">${icon('mic')}</button>
          <div><div class="row between"><b id="rec-status">Grave a frase para comparar</b><span class="num muted small" id="rec-time">0:00</span></div><div class="vu" id="vu" aria-hidden="true">${'<i></i>'.repeat(32)}</div><div class="live" id="live"></div></div></div>
        <div class="result" id="lab-result" ${ev ? '' : 'hidden'}>${ev ? labResultHTML(ev) : ''}</div>
        <div class="fig adv" style="margin-top:14px"><canvas id="wave" role="img" aria-label="Gráfico de energia e entonação esperadas e realizadas"></canvas></div>
        <div class="legend adv" style="margin-top:10px"><span><i style="background:var(--ac)"></i>Esperada (modelo de sílabas tônicas)</span><span><i style="background:${REAL()}"></i>Realizada (sua voz)</span><span>Faixa de cima: energia · faixa de baixo: entonação</span></div>
        ${lang === 'zh' ? `<div class="adv" style="margin-top:16px"><h3>Contorno de tons por sílaba</h3><p class="muted small" style="margin:4px 0 10px">Linha tracejada: tom esperado · linha cheia: seu pitch.${ev?.tones ? '' : ' Grave no navegador com microfone ou envie um áudio para ver seus contornos.'}</p><div class="tones" id="tones"></div></div>` : ''}
        <details class="adv" style="margin-top:14px"><summary class="small" style="cursor:pointer;font-weight:650">Como ler o gráfico</summary><ul class="small muted" style="margin:8px 0 0;padding-left:18px;display:grid;gap:4px"><li>Os picos da faixa de energia são as sílabas tônicas. Picos alinhados indicam ritmo nativo.</li><li>Quanto mais as curvas se sobrepõem, maior a inteligibilidade.</li><li>A entonação compara a melodia da frase; no chinês, ela define o significado de cada sílaba.</li><li>Na página do Claude o microfone bruto é bloqueado: grave no celular e use “Enviar áudio”, ou abra a versão hospedada.</li></ul></details>
      </section>
    </div>`;
    drawWave(Engine.expected(st, lang), ev?.audio || null);
    if (lang === 'zh') drawTones(Engine.expected(st, lang), ev?.tones || null);
  }
  function percHTML(k, ph, pr) {
    if (!perc || perc.k !== k || perc.lang !== S.lang) perc = { k, lang: S.lang, n: 0, ok: 0, pair: null, ans: null, picked: null };
    const p = perc; const done = p.n >= 10;
    return `<div class="row between"><h2 id="perc-h">Treino perceptivo ${qh('perc')}</h2><span class="chip num">${p.n}/10 · ${p.ok} acerto(s)</span></div>
      <p class="muted small" style="margin-top:4px">Treine o ouvido antes da boca: ouça uma das palavras e toque na que você escutou.${pr ? ` Melhor sessão: ${pr.best}%.` : ''}</p>
      ${done ? `<div class="empty" style="margin-top:14px"><b style="color:var(--ink);font-size:18px">${Math.round(p.ok * 10)}% de acerto</b><br>${p.ok >= 8 ? 'Seu ouvido já distingue bem este contraste.' : 'Repita mais uma sessão: a percepção precede a produção.'}</div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="perc-reset">${icon('refresh')}Nova sessão</button></div>`
      : `<div class="pairs" lang="${LG().bcp}">${p.pair ? p.pair.map((w, i) => `<button data-act="perc-pick" data-i="${i}" class="${p.picked != null ? (i === p.ans ? 'right' : i === p.picked ? 'wrong' : '') : ''}" ${p.picked != null ? 'disabled' : ''}>${esc(w)}</button>`).join('') : `<button disabled>?</button><button disabled>?</button>`}</div>
        <div class="row"><button class="btn pri" data-act="perc-play">${icon('ear')}${p.pair && p.picked == null ? 'Ouvir de novo' : 'Ouvir palavra'}</button>${p.picked != null ? `<span class="small"><b>${p.picked === p.ans ? 'Certo!' : 'Era “' + esc(p.pair[p.ans]) + '”.'}</b></span>` : ''}</div>`}
      <div style="margin-top:16px"><div class="lbl" style="font-weight:650;font-size:14px;margin-bottom:8px">Pares deste treino</div><div class="row" lang="${LG().bcp}">${ph.pairs.map(([a, b]) => `<span class="chip">${esc(a)} × ${esc(b)}</span>`).join('')}</div></div>`;
  }
  function labResultHTML(ev) {
    return `<div class="score"><div class="big ${scoreClass(ev.overall)} num">${ev.overall}%</div><div><b>${ev.overall >= 85 ? 'Fonema calibrado nesta tentativa' : 'Continue calibrando'}</b><p class="muted small">${ev.audio ? 'Comparação com a sua onda real' : ev.self ? 'Autoavaliação' : 'Sem áudio bruto: só inteligibilidade'}</p></div></div>
      ${ev.per && ev.heard ? `<div class="wchips" lang="${LG().bcp}">${ev.per.map(p => `<span class="wchip ${scoreClass(p.s)}">${esc(p.w)}<small>${p.s}%</small></span>`).join('')}</div>` : ''}
      ${ev.prosody != null ? `<div class="metrics"><span class="chip">Ritmo ${ev.rhythm}%</span><span class="chip">Fluência ${ev.fluency}%</span><span class="chip">${ev.audio.pauses} pausa(s) · ${ev.audio.dur.toFixed(1)} s</span>${ev.toneAvg != null ? `<span class="chip">Tons ${ev.toneAvg}%</span>` : ''}</div>` : ''}`;
  }
  function drawWave(exp, audio) {
    const c = $('#wave'); if (!c) return;
    const draw = () => {
      const W = c.clientWidth, H = c.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!W) return;
      c.width = W * dpr; c.height = H * dpr; const g = c.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
      const cs = getComputedStyle(document.documentElement), ac = cs.getPropertyValue('--ac').trim(), mute = getComputedStyle(c.parentElement).color;
      const padL = 14, padR = 14, top = 26, mid = H * .6, bot = H - 24;
      g.font = '12px Inter, system-ui, sans-serif'; g.fillStyle = mute; g.globalAlpha = .7;
      g.fillText('Energia', padL, 16); g.fillText('Entonação', padL, mid + 16); g.globalAlpha = 1;
      g.strokeStyle = mute; g.globalAlpha = .15; g.beginPath(); g.moveTo(padL, mid); g.lineTo(W - padR, mid); g.stroke(); g.globalAlpha = 1;
      const X = i => padL + i / 119 * (W - padL - padR);
      const yE = v => mid - 8 - v * (mid - top - 8), yP = v => bot - v * (bot - mid - 24);
      // esperado
      g.beginPath(); g.moveTo(X(0), yE(0)); for (let i = 0; i < 120; i++) g.lineTo(X(i), yE(exp.env[i])); g.lineTo(X(119), yE(0)); g.closePath();
      g.fillStyle = ac; g.globalAlpha = .14; g.fill(); g.globalAlpha = 1;
      g.strokeStyle = ac; g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i < 120; i++) g[i ? 'lineTo' : 'moveTo'](X(i), yE(exp.env[i])); g.stroke();
      g.setLineDash([6, 5]); g.beginPath(); let on = false; for (let i = 0; i < 120; i++) { const v = exp.pitch[i]; if (Number.isFinite(v)) { g[on ? 'lineTo' : 'moveTo'](X(i), yP(v)); on = true; } else on = false; } g.stroke(); g.setLineDash([]);
      // rótulos das sílabas tônicas
      if (W > 520) { g.fillStyle = mute; g.textAlign = 'center'; exp.syl.forEach(s => { if (s.stress || (S.lang === 'zh')) { const x = X((s.t0 + s.t1) / 2 * 119); g.fillText(S.lang === 'zh' ? s.label : s.label.split('·')[0], x, top - 6 + 2); } }); g.textAlign = 'left'; }
      if (audio) {
        g.strokeStyle = REAL(); g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i < 120; i++) g[i ? 'lineTo' : 'moveTo'](X(i), yE(audio.env[i])); g.stroke();
        const sv = audio.st.filter(Number.isFinite); if (sv.length) {
          const lo = Math.min(...sv), hi = Math.max(...sv), rng = Math.max(4, hi - lo);
          g.beginPath(); let o = false; for (let i = 0; i < 120; i++) { const v = audio.st[i]; if (Number.isFinite(v)) { g[o ? 'lineTo' : 'moveTo'](X(i), yP(.1 + .8 * (v - lo) / rng)); o = true; } else o = false; } g.stroke();
        }
      } else {
        g.fillStyle = mute; g.globalAlpha = .8; g.textAlign = 'right'; g.fillText('Grave ou envie um áudio para ver a sua onda', W - padR, H - 8); g.textAlign = 'left'; g.globalAlpha = 1;
      }
    };
    draw();
    if (!c._ro) { c._ro = new ResizeObserver(draw); c._ro.observe(c); }
  }
  function drawTones(exp, tones) {
    const box = $('#tones'); if (!box) return;
    const syl = tones || exp.syl;
    box.innerHTML = syl.map((s, i) => `<div class="tone"><div class="h"><span>${esc(s.label)}</span><small class="num">${s.score != null ? s.score + '%' : ''}</small></div><small>${esc(s.py || '')} · ${s.tone ? s.tone + 'º tom' : 'neutro'}${s.sandhi ? ' (sândi)' : ''}${s.heard && s.heard !== s.tone ? ` · ouvi ${s.heard}º` : ''}</small><canvas data-i="${i}"></canvas></div>`).join('');
    const ac = getComputedStyle(document.documentElement).getPropertyValue('--ac').trim();
    $$('canvas', box).forEach(cv => {
      const s = syl[+cv.dataset.i], W = cv.clientWidth || 100, H = 64, dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
      const tpl = s.final3 ? [.3, .12, .55] : s.tone === 3 ? [.3, .12, .2] : ({ 1: [.85, .85, .85], 2: [.4, .6, .9], 4: [.95, .6, .15], 0: [.45, .42, .4] })[s.tone] || [.5, .5, .5];
      g.strokeStyle = ac; g.lineWidth = 2.5; g.setLineDash([5, 4]); g.beginPath();
      for (let k = 0; k <= 20; k++) { const f = k / 20, v = f < .5 ? tpl[0] + (tpl[1] - tpl[0]) * f * 2 : tpl[1] + (tpl[2] - tpl[1]) * (f - .5) * 2; g[k ? 'lineTo' : 'moveTo'](6 + f * (W - 12), H - 6 - v * (H - 12)); }
      g.stroke(); g.setLineDash([]);
      if (s.curve && s.curve.length > 2) {
        const lo = -6, hi = 6; g.strokeStyle = REAL(); g.beginPath();
        s.curve.forEach((v, k) => { const f = k / (s.curve.length - 1), y = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); g[k ? 'lineTo' : 'moveTo'](6 + f * (W - 12), H - 6 - y * (H - 12)); }); g.stroke();
      }
    });
  }
  function percPlay() {
    const ph = PHONEMES[S.lang][perc.k];
    if (!perc.pair || perc.picked != null) {
      const pr = ph.pairs[Math.floor(Math.random() * ph.pairs.length)];
      perc.pair = Math.random() < .5 ? [pr[0], pr[1]] : [pr[1], pr[0]]; perc.ans = Math.random() < .5 ? 0 : 1; perc.picked = null;
      renderLab();
    }
    say(perc.pair[perc.ans]);
  }
  function percPick(i, el) {
    if (!perc.pair || perc.picked != null) return;
    perc.picked = i; perc.n++; if (i === perc.ans) { perc.ok++; addXP(2, S.profile === 'adhd' ? el : null); }
    if (perc.n >= 10) { const l = L(); l.perc ||= {}; const p = l.perc[perc.k] ||= { best: 0, n: 0 }; p.best = Math.max(p.best, perc.ok * 10); p.n++; todayFlags().lab = 1; save(); }
    renderLab();
  }

  // ---------------------------------------------------------------- ESTÚDIO
  function renderEstudio() {
    const t = T(), lg = LG(), l = L(), tab = S.studioTab;
    const segs = `<div class="row between"><div class="seg" role="group" aria-label="Modo do estúdio"><button aria-pressed="${tab === 'avatar'}" data-act="studio-tab" data-t="avatar">${icon('cube')}Avatar 3D com IA</button><button aria-pressed="${tab === 'live'}" data-act="studio-tab" data-t="live">${icon('video')}Professor ao vivo</button></div>
      <span class="muted small">${tab === 'avatar' ? 'Sem filtro afetivo: erre à vontade.' : 'Consolide com mentoria humana.'}</span></div>`;
    if (tab === 'live') { $('#v-estudio').innerHTML = segs + liveHTML(); renderRoomLog(); renderTiles(); return; }
    const lastT = [...l.conv].reverse().find(m => m.w === 't');
    const aiOK = Engine.aiOK(), voiceOK = !!Engine.env.backend?.voiceAgent;
    if (S.studioMode === 'ai' && !aiOK) S.studioMode = 'script';
    if (S.studioMode === 'voice' && !voiceOK) S.studioMode = 'script';
    const m = S.studioMode;
    const desc = m === 'voice' ? `Chamada em tempo real pela Agora: ${esc(t.name)} ouve, responde com voz natural e reformula seus erros. Você pode interromper a qualquer momento.`
      : m === 'ai' ? `${esc(t.name)} conversa sobre ${esc(GOALS[l.goal].label.toLowerCase())}, corrige em português e adapta o vocabulário às suas fragilidades.`
      : `${esc(t.name)} faz a pergunta de cada etapa de ${esc(GOALS[l.goal].label.toLowerCase())}; responda falando a frase-alvo.`;
    $('#v-estudio').innerHTML = segs + `
    <div class="studio">
      <div class="stage" data-avatar data-framing="bust" role="img" aria-label="${esc(t.name)} conversando">
        <div class="loading">Preparando ${esc(t.name)}…</div>
        <div class="badge"><i></i>${esc(t.name)}</div>
        <div class="st-ctrl"><button class="btn sm" data-act="st-repeat" title="Repetir a última fala">${icon('refresh')}<span class="sr">Repetir</span></button><button class="btn sm" data-act="st-slow" title="Repetir devagar">${icon('slow')}<span class="sr">Devagar</span></button></div>
        <div class="cap" id="st-cap">${lastT ? capHTML(lastT) : `<div class="t" lang="${lg.bcp}">${esc(lg.greet)}</div>${lg.greetPy ? `<div class="py">${esc(lg.greetPy)}</div>` : ''}<div class="p">${esc(lg.greetPt)}</div>`}</div>
      </div>
      <section class="card chat" aria-label="Conversa">
        <div class="chat-h">
          <div class="seg" role="group" aria-label="Tipo de conversa"><button aria-pressed="${m === 'script'}" data-act="studio-mode" data-m="script">Diálogo da rota</button><button class="adv" aria-pressed="${m === 'ai'}" data-act="studio-mode" data-m="ai" ${aiOK ? '' : 'disabled title="Disponível no Claude ou na versão hospedada com IA"'}>Texto com IA</button><button aria-pressed="${m === 'voice'}" data-act="studio-mode" data-m="voice" ${voiceOK ? '' : 'disabled title="Disponível na versão hospedada com a Agora"'}>${icon('phone')}Voz ao vivo</button></div>
          <p class="muted small">${desc} ${qh('modes')}</p>
          ${m === 'voice' ? `<div class="call" id="call-ctrl">${callCtrlHTML()}</div>` : ''}
        </div>
        <div class="log" id="log" aria-live="polite">${convHTML()}</div>
        <div class="live small muted" id="studio-live" style="padding:0 18px"></div>
        ${m === 'voice' ? '' : `<form class="compose" data-form="studio">
          <button type="button" class="mic" data-act="rec-studio" aria-pressed="false" aria-label="Falar">${icon('mic')}</button>
          <input type="text" id="st-in" placeholder="Fale ou digite em ${esc(lg.name.toLowerCase())}…" lang="${lg.bcp}" autocomplete="off" aria-label="Sua resposta">
          <button class="btn pri" type="submit" aria-label="Enviar">${icon('send')}</button>
        </form>`}
      </section>
    </div>`;
    const log = $('#log'); if (log) log.scrollTop = log.scrollHeight;
  }
  function capHTML(m) { return `<div class="t" lang="${LG().bcp}">${esc(m.x)}</div>${m.py ? `<div class="py">${esc(m.py)}</div>` : ''}${m.p ? `<div class="p">${esc(m.p)}</div>` : ''}`; }
  function convHTML() {
    const l = L();
    if (!l.conv.length && S.studioMode === 'voice') return `<div class="empty">Toque em <b>Iniciar chamada</b> e converse por voz com ${esc(T().name)}. As legendas aparecem aqui e, ao encerrar, a IA monta o relatório da conversa.</div>`;
    if (!l.conv.length) return `<div class="empty">${S.studioMode === 'ai' ? 'Toque em começar e converse livremente. Você pode falar ou digitar.' : 'O professor faz a pergunta da etapa e você responde em voz alta. Cada resposta é pontuada.'}<div class="row" style="justify-content:center;margin-top:12px"><button class="b3d sky" data-act="studio-start">${icon('chat')}Começar conversa</button></div></div>`;
    const lst = (h, a) => Array.isArray(a) && a.length ? `<h4>${h}</h4><ul>${a.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    return l.conv.map(m => m.w === 'rep' ? `<div class="msg rep"><span class="who">${icon('spark')} Relatório da conversa · IA</span><p>${esc(m.r?.resumo)}</p>${lst('O que foi bem', m.r?.acertos)}${lst('Ajustes', m.r?.ajustes)}${lst('Vocabulário', m.r?.vocabulario)}</div>` : m.w === 'sys' ? `<div class="msg sys">${esc(m.x)}</div>` : m.w === 's'
      ? `<div class="msg me"><span class="who">Você${m.sc != null ? ` · <span class="${scoreClass(m.sc)}" style="color:var(--${scoreClass(m.sc)})">${m.sc}%</span>` : ''}</span><span lang="${LG().bcp}">${esc(m.x)}</span></div>`
      : `<div class="msg"><span class="who">${esc(T().name)}</span><span lang="${LG().bcp}">${esc(m.x)}</span>${m.py ? `<span class="pt">${esc(m.py)}</span>` : ''}${m.p ? `<span class="pt">${esc(m.p)}</span>` : ''}${m.hint ? `<span class="fix">${icon('bulb')} Responda com: <b lang="${LG().bcp}">${esc(m.hint)}</b><span class="pt">${esc(m.hintTr || '')}</span></span>` : ''}${m.fix || m.better ? `<span class="fix">${m.fix ? esc(m.fix) : ''}${m.better ? `<br><b lang="${LG().bcp}">${esc(m.better)}</b> <button class="btn ghost sm" data-act="say-text" data-x="${esc(m.better)}">${icon('play')}<span class="sr">Ouvir</span></button>` : ''}</span>` : ''}</div>`).join('');
  }
  function pushConv(m) { const l = L(); l.conv.push(m); if (l.conv.length > 40) l.conv.splice(0, l.conv.length - 40); save(); const log = $('#log'); if (log) { log.innerHTML = convHTML(); log.scrollTop = log.scrollHeight; } if (m.w === 't') { const cap = $('#st-cap'); if (cap) cap.innerHTML = capHTML(m); } }
  async function teacherSays(m, slow) { pushConv(m); await say(m.x, { py: m.py, rate: slow ? .75 : undefined }); }
  async function studioStart() {
    const l = L(); l.conv = []; l.convIdx = 0; save();
    if (S.studioMode === 'ai') return aiTurn(null);
    scriptPrompt();
  }
  async function scriptPrompt() {
    const l = L(), stages = ROUTES[S.lang][l.goal];
    if (l.convIdx >= stages.length) { pushConv({ w: 'sys', x: `Diálogo de ${GOALS[l.goal].label.toLowerCase()} concluído. Troque o objetivo na Rota ou tente a conversa livre.` }); return; }
    const st = stages[l.convIdx];
    await teacherSays({ w: 't', x: st.a, hint: st.s, hintTr: st.tr });
  }
  async function studioHeard(res) {
    const text = (res.text || '').trim(); setLive('');
    if (!text) { toast('Não captei sua voz. Tente de novo.'); return; }
    todayFlags().studio = 1; dayRec().att++;
    if (S.studioMode === 'ai') return aiTurn(text);
    const l = L(), stages = ROUTES[S.lang][l.goal], st = stages[Math.min(l.convIdx, stages.length - 1)];
    const ev = Engine.evaluate(st, S.lang, res);
    commit({ stage: st, key: stageKey(l.goal, Math.min(l.convIdx, stages.length - 1)) }, ev, 'studio-silent');
    pushConv({ w: 's', x: text, sc: ev.overall });
    const pr = LG().praise;
    if (ev.overall >= 78) { await teacherSays({ w: 't', x: pr[ev.overall >= 85 ? 0 : 1] }); l.convIdx++; save(); scriptPrompt(); }
    else { await teacherSays({ w: 't', x: pr[2], p: 'Ouça devagar e repita.' }); await say(st.s, { py: st.py, rate: .75 }); }
  }
  async function studioText(text) {
    if (!text) return;
    todayFlags().studio = 1;
    if (S.studioMode === 'ai') return aiTurn(text);
    pushConv({ w: 's', x: text });
    const l = L(); l.convIdx++; save(); scriptPrompt();
  }
  function aiMessages(userText) {
    const lang = S.lang, lg = LG(), t = TEACHERS[lang], l = L(), P = PHONEMES[lang];
    const weak = weakList().slice(0, 3).map(w => `/${P[w.k].ipa}/ ${P[w.k].name} (${w.s}%)`).join(', ') || 'nenhuma medida ainda';
    const sys = `Você é ${t.full}, professor(a) de ${lg.name} (${lg.native}) do curso Walk n' Talk, que segue o método PNHAL (Protocolo Neuro-Híbrido de Aquisição Linguística). O aluno é brasileiro${S.name ? ' e se chama ' + S.name : ''}. Objetivo: ${GOALS[l.goal].label}. Perfil de aprendizagem: ${PROFILES[S.profile].label}. Fragilidades fonéticas medidas: ${weak}.
Fale SOMENTE em ${lg.native} no campo reply, com no máximo 2 frases curtas (até 22 palavras), naturais e no nível intermediário. Termine com uma pergunta simples para o aluno continuar. Quando der, use palavras que treinem as fragilidades. Seja acolhedor(a), sem ironia.${lang === 'gn' ? ' Use guarani paraguaio na ortografia oficial (puso e til nasal), com construções simples e frequentes.' : ''}${lang === 'zh' ? ' Use caracteres simplificados e preencha o pinyin com marcas de tom.' : ''}
Responda APENAS com um objeto JSON válido, sem texto fora dele:
{"reply":"…","reply_pt":"tradução em português","pinyin":"${lang === 'zh' ? 'pinyin da fala' : ''}","correction":"se a última fala do aluno tiver erro de gramática, vocabulário ou naturalidade, explique em português em uma frase; senão, vazio","better":"versão corrigida e natural da última fala do aluno em ${lg.native}, ou vazio"}`;
    const msgs = [{ role: 'user', content: sys + `\n\nComece a conversa com uma saudação e uma pergunta sobre ${GOALS[l.goal].label.toLowerCase()}.` }];
    l.conv.filter(m => m.w === 's' || m.w === 't').slice(-14).forEach(m => {
      if (m.w === 't') msgs.push({ role: 'assistant', content: JSON.stringify({ reply: m.x, reply_pt: m.p || '' }) });
      else msgs.push({ role: 'user', content: `Aluno: ${m.x}` });
    });
    if (msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: `Aluno: ${userText || '(continue)'}` });
    // garante alternância
    const out = []; msgs.forEach(m => { if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += '\n' + m.content; else out.push({ ...m }); });
    return out;
  }
  async function aiTurn(userText) {
    if (aiBusy) return; aiBusy = true;
    if (userText) pushConv({ w: 's', x: userText });
    const log = $('#log'); const typing = document.createElement('div'); typing.className = 'msg sys'; typing.textContent = `${T().name} está pensando…`; log?.appendChild(typing); if (log) log.scrollTop = log.scrollHeight;
    try {
      const txt = await Engine.ask(aiMessages(userText));
      const j = Engine.parseJSON(txt) || { reply: txt.slice(0, 300) };
      const m = { w: 't', x: String(j.reply || '').slice(0, 400), p: String(j.reply_pt || '').slice(0, 400), py: String(j.pinyin || '').slice(0, 400), fix: String(j.correction || '').slice(0, 400), better: String(j.better || '').slice(0, 300) };
      typing.remove();
      if (m.x) await teacherSays(m);
    } catch (e) {
      typing.remove();
      if (e && e.code === 'not_granted') { S.studioMode = 'script'; renderEstudio(); mountAvatar(); toast('A conversa com IA não foi autorizada. Voltei ao diálogo da rota.'); }
      else toast(e && e.code === 'rate_limited' ? 'Muitas mensagens seguidas. Aguarde alguns segundos.' : 'Não consegui falar com a IA agora.');
    }
    aiBusy = false;
  }

  // ---------------------------------------------------------------- chamada de voz (Agora)
  function callCtrlHTML() {
    const st = call?.state || 'idle';
    if (st === 'connecting') return `<button class="btn pri" disabled>${icon('phone')}Conectando ${esc(T().name)}…</button>`;
    if (st === 'live' || st === 'stopping') { const s = Math.floor((Date.now() - call.t0) / 1000); return `<span class="live-dot"><i></i>Ao vivo <span class="num" id="call-time">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span></span><button class="btn sm ${callMuted ? 'on' : ''}" data-act="call-mute" aria-pressed="${callMuted}">${icon('mic')}${callMuted ? 'Microfone mudo' : 'Microfone ligado'}</button><button class="btn sm" data-act="call-stop" style="color:var(--bad)">${icon('x')}Encerrar</button>`; }
    return `<button class="b3d ok" data-act="call-start">${icon('phone')}Iniciar chamada com ${esc(T().name)}</button><span class="muted small">Até ${Engine.env.backend?.maxSessionMin || 15} min por chamada</span>`;
  }
  function renderCallCtrl() { const el = $('#call-ctrl'); if (el) el.innerHTML = callCtrlHTML(); }
  function ensureCall() {
    if (call) return call;
    call = new AgoraLink.VoiceCall({
      onState: st => {
        renderCallCtrl(); setTalking(false);
        clearInterval(callTick);
        if (st === 'live') { callLog = []; callMuted = false; pushConv({ w: 'sys', x: `Chamada iniciada com ${T().name}. Fale normalmente; você pode interromper.` }); callTick = setInterval(() => { const el = $('#call-time'); if (el && call?.t0) { const s = Math.floor((Date.now() - call.t0) / 1000); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } }, 1000); }
      },
      onAgentAudio: fn => { Avatar.setVoiceLevel(fn); setTalking(!!fn); },
      onUser: (text, final) => { setLive(final ? '' : text); if (final && text.trim()) { pushConv({ w: 's', x: text.trim() }); callLog.push('Aluno: ' + text.trim()); todayFlags().studio = 1; } },
      onAgent: (text, status) => {
        if (status === 2 || !text) return;
        const cap = $('#st-cap'); if (cap) cap.innerHTML = capHTML({ x: text });
        if (status === 1) { pushConv({ w: 't', x: text.trim() }); callLog.push('Professor: ' + text.trim()); }
      },
      onError: e => { if (e.detail === 'terms') { openTerms('accept'); return; } toast(e.status === 429 || e.status === 403 ? e.message : e.status === 503 ? 'A Agora não está configurada no servidor.' : `Não foi possível iniciar a chamada: ${e.message || 'erro'}`); },
      onInfo: m => toast(m),
      onEnd: ms => {
        const sec = Math.round(ms / 1000); dayRec().sec += sec; dayRec().att++;
        addXP(Math.min(80, 10 + Math.floor(sec / 30) * 5)); save(); renderRailGoal();
        pushConv({ w: 'sys', x: `Chamada encerrada (${Math.floor(sec / 60)} min ${sec % 60} s).` });
        if (callLog.length >= 2 && Engine.aiOK()) aiConvReport(callLog.slice());
      }
    });
    return call;
  }
  async function startCall() {
    if (!await avConsent()) return;
    const P = PHONEMES[S.lang];
    const weak = weakList().slice(0, 3).map(w => `/${P[w.k].ipa}/ ${P[w.k].name} ${w.s}%`).join(', ');
    ensureCall().start({ lang: S.lang, goal: L().goal, profile: S.profile, weak, name: S.name || myName || '' });
  }

  // ---------------------------------------------------------------- IA: utilidades
  async function aiJSON(prompt, opts = {}) {
    const txt = await Engine.ask([{ role: 'user', content: prompt }], opts);
    const j = Engine.parseJSON(txt); if (!j) throw { code: 'parse' };
    return j;
  }
  function aiErr(e) { toast(e?.code === 'rate_limited' ? 'Muitas solicitações à IA. Aguarde um pouco.' : e?.code === 'not_granted' ? 'A IA não foi autorizada nesta página.' : e?.code === 'parse' ? 'A IA respondeu num formato inesperado. Tente de novo.' : 'A IA não respondeu agora. Tente de novo.'); }
  const phCatalog = lang => Object.entries(PHONEMES[lang]).map(([k, p]) => `${k} = /${p.ipa}/ ${p.name}`).join('; ');
  const wordsOf = (s, lang) => lang === 'zh' ? [...new Set([...s].filter(c => /\p{Script=Han}/u.test(c)))] : [...new Set(s.match(/[\p{L}\p{M}'’]+/gu) || [])];
  function validAIStage(x, lang) {
    if (!x || typeof x.s !== 'string') return null;
    const s = x.s.trim().replace(/\s+/g, ' ').slice(0, 180); if (s.length < 3) return null;
    const low = s.toLowerCase();
    const parts = String(x.ph || '').split('|').map(p => {
      const [k0, ws] = p.split(':'); const k = (k0 || '').trim(); if (!k || !ws || !PHONEMES[lang][k]) return null;
      const w = ws.split(',').map(z => z.trim()).filter(z => z && low.includes(z.toLowerCase()));
      return w.length ? `${k}:${w.join(',')}` : null;
    }).filter(Boolean);
    if (!parts.length) return null;
    let py = '';
    if (lang === 'zh') { const han = [...s].filter(c => /\p{Script=Han}/u.test(c)).length; py = String(x.py || '').trim().replace(/\s+/g, ' '); if (!han || py.split(' ').length !== han) return null; }
    return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: String(x.t || 'Missão da IA').slice(0, 60), c: String(x.c || 'Criada pela IA').slice(0, 80), s, tr: String(x.tr || '').slice(0, 220), ph: parts.join('|'), a: String(x.a || '').slice(0, 180), py, ai: true };
  }
  const zhRule = lang => lang === 'zh' ? ' Use caracteres simplificados.' : lang === 'gn' ? ' Use guarani paraguaio na ortografia oficial (puso e til nasal), só com construções simples e frequentes de que você tenha certeza.' : '';

  async function aiMissions(btn) {
    const lang = S.lang, lg = LG(), l = L(), g = l.goal, P = PHONEMES[lang];
    const weak = weakList().slice(0, 3).map(w => `${w.k} (/${P[w.k].ipa}/ ${w.s}%)`).join(', ') || 'ainda não medidas: escolha sons difíceis para brasileiros';
    const used = [...ROUTES[lang][g], ...l.ai].map(x => x.s).slice(-12).join(' | ');
    btn.disabled = true; btn.innerHTML = `${icon('spark')}Criando missões…`;
    try {
      const j = await aiJSON(`Você cria conteúdo para o curso Walk n' Talk (método PNHAL) de ${lg.name} (${lg.native}) para alunos brasileiros. Objetivo do aluno: ${GOALS[g].label}. Perfil: ${PROFILES[S.profile].label}.
Gere 3 novas etapas de produção oral, nível intermediário, em situações realistas desse objetivo e diferentes destas frases já usadas: ${used}.
Cada frase-alvo deve ter de 6 a 14 palavras${lang === 'zh' ? ' (até 14 caracteres)' : ''}, soar natural e trazer vários sons destes fonemas fracos do aluno: ${weak}.${zhRule(lang)}
Fonemas que você pode marcar (chave = símbolo nome): ${phCatalog(lang)}.
Responda APENAS com JSON: {"stages":[{"t":"título curto em português","c":"contexto curto em português","s":"frase-alvo em ${lg.native}","tr":"tradução em português","ph":"chave:palavra1,palavra2|chave2:palavra","a":"fala curta do professor em ${lg.native} que leva o aluno a dizer a frase"${lang === 'zh' ? ',"py":"pinyin com marcas de tom, uma sílaba por caractere chinês, separadas por espaço"' : ''}}]}
As palavras listadas em ph devem aparecer exatamente como na frase.`, { tier: 'default', max_tokens: 1100 });
      const ok = (j.stages || []).map(x => validAIStage(x, lang)).filter(Boolean);
      if (!ok.length) throw { code: 'parse' };
      l.ai.push(...ok); if (l.ai.length > 15) l.ai.splice(0, l.ai.length - 15);
      l.cur = { ai: ok[0].id }; lastEval = null; save(); renderRota(); mountAvatar();
      toast(`${ok.length} missão(ões) criada(s) pela IA`);
    } catch (e) { aiErr(e); btn.disabled = false; btn.innerHTML = `${icon('spark')}Gerar 3 missões com IA`; }
  }
  async function aiExplain() {
    const le = lastEval; if (!le?.ev) return;
    const ev = le.ev, stg = le.stage || currentStage().stage, lang = S.lang, lg = LG(), P = PHONEMES[lang];
    const box = $('#ai-box'); if (!box) return;
    box.innerHTML = `<p class="muted small">${icon('spark')} ${esc(T().name)} está analisando sua tentativa…</p>`;
    const phs = Object.entries(ev.ph).map(([k, v]) => `/${P[k].ipa}/ ${P[k].name}: ${v}%`).join('; ');
    try {
      const j = await aiJSON(`Você é ${T().full}, professor(a) de ${lg.name} no curso Walk n' Talk (método PNHAL), falando com um aluno brasileiro (perfil: ${PROFILES[S.profile].label}).
Frase-alvo: "${stg.s}"${stg.py ? ` (pinyin: ${stg.py})` : ''}.
O reconhecimento de fala entendeu: "${ev.heard}".
Nota por palavra: ${(ev.per || []).map(p => `${p.w} ${p.s}%`).join(', ')}.
Fonemas medidos: ${phs || 'nenhum'}.${ev.rhythm != null ? ` Ritmo ${ev.rhythm}%, fluência ${ev.fluency}%, ${ev.audio.pauses} pausa(s).` : ''}${ev.toneAvg != null ? ` Tons ${ev.toneAvg}%.` : ''}
Lembre que o reconhecimento troca palavras quando a pronúncia se aproxima de outra palavra. Diagnostique a provável causa articulatória e oriente em português simples e encorajador.${zhRule(lang)}
Responda APENAS com JSON: {"diagnostico":"1 a 2 frases em português","dicas":["3 dicas práticas e curtas"],"frase":"uma frase curta nova em ${lg.native} para treinar o ponto fraco","traducao":"tradução da frase"${lang === 'zh' ? ',"py":"pinyin com tons, uma sílaba por caractere separada por espaço"' : ''}}`);
      const weakK = Object.entries(ev.ph).sort((a, b) => a[1] - b[1])[0]?.[0] || Object.keys(P)[0];
      const fr = String(j.frase || '');
      pendingAI = fr ? validAIStage({ t: 'Treino sugerido pela IA', c: 'A partir da sua última tentativa', s: fr, tr: j.traducao, py: j.py, ph: `${weakK}:${wordsOf(fr, lang).join(',')}`, a: '' }, lang) : null;
      box.innerHTML = `<div class="tip"><div class="h">${icon('spark')}Diagnóstico de ${esc(T().name)}</div><p>${esc(j.diagnostico || '')}</p>${Array.isArray(j.dicas) ? `<ul class="small" style="margin:0;padding-left:18px">${j.dicas.slice(0, 4).map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
        ${pendingAI ? `<div style="margin-top:6px"><b lang="${lg.bcp}">${esc(pendingAI.s)}</b>${pendingAI.py ? `<div class="small muted">${esc(pendingAI.py)}</div>` : ''}<div class="small muted">${esc(pendingAI.tr)}</div></div><div class="row"><button class="btn sm" data-act="say-text" data-x="${esc(pendingAI.s)}">${icon('play')}Ouvir</button><button class="btn sm pri" data-act="ai-practice">${icon('mic')}Praticar esta frase</button></div>` : ''}</div>`;
    } catch (e) { box.innerHTML = `<button class="btn sm" data-act="ai-explain">${icon('spark')}Explicar meus erros com IA</button>`; aiErr(e); }
  }
  async function aiDrill(btn) {
    const lang = S.lang, lg = LG(), k = labSel[lang], ph = PHONEMES[lang][k];
    btn.disabled = true; btn.innerHTML = `${icon('spark')}Criando…`;
    try {
      const j = await aiJSON(`Crie UMA frase curta (6 a 12 palavras${lang === 'zh' ? ', até 12 caracteres' : ''}) em ${lg.native} para um aluno brasileiro treinar o som /${ph.ipa}/ (${ph.name}), com pelo menos 3 ocorrências desse som, no contexto de ${GOALS[L().goal].label}. Referência articulatória: ${ph.tip}${zhRule(lang)}
Responda APENAS com JSON: {"s":"frase","tr":"tradução em português"${lang === 'zh' ? ',"py":"pinyin com tons, uma sílaba por caractere separada por espaço"' : ''}}`);
      const ok = validAIStage({ s: j.s, tr: j.tr, py: j.py, ph: `${k}:${wordsOf(String(j.s || ''), lang).join(',')}` }, lang);
      if (!ok) throw { code: 'parse' };
      L().drills[k] = { s: ok.s, tr: ok.tr, py: ok.py }; labEval = null; save(); renderLab();
      toast('Nova frase de reforço criada pela IA');
    } catch (e) { aiErr(e); btn.disabled = false; btn.innerHTML = `${icon('spark')}Nova frase com IA`; }
  }
  async function aiConvReport(lines) {
    const lg = LG();
    pushConv({ w: 'sys', x: 'Gerando o relatório da conversa…' });
    try {
      const j = await aiJSON(`Você é ${T().full}, professor(a) de ${lg.name}. Analise a transcrição automática desta conversa por voz em ${lg.native} com um aluno brasileiro. Erros do reconhecimento na fala do aluno costumam indicar problemas de pronúncia.
${lines.slice(-40).join('\n')}
Responda APENAS com JSON: {"resumo":"1 frase em português","acertos":["até 3, em português"],"ajustes":["até 4, cada um citando o que o aluno disse e a forma correta em ${lg.native}"],"vocabulario":["até 5 itens no formato palavra: tradução"]}`, { max_tokens: 900 });
      const l = L(); const i = l.conv.map(m => m.x).lastIndexOf('Gerando o relatório da conversa…'); if (i >= 0) l.conv.splice(i, 1);
      pushConv({ w: 'rep', r: { resumo: String(j.resumo || ''), acertos: (j.acertos || []).map(String), ajustes: (j.ajustes || []).map(String), vocabulario: (j.vocabulario || []).map(String) } });
    } catch (e) { aiErr(e); }
  }
  async function aiLessonPlan(btn) {
    btn.disabled = true; btn.innerHTML = `${icon('spark')}Preparando plano…`;
    try {
      planText = (await Engine.ask([{ role: 'user', content: `Você é coordenador(a) pedagógico(a) do curso Walk n' Talk (método PNHAL). Com base no relatório fonético abaixo, escreva em português um plano de aula ao vivo de 40 minutos para o professor humano: aquecimento, 2 blocos de correção fonética com atividades concretas (pares mínimos, shadowing, role-play do objetivo do aluno), uma situação de conversa e o dever de casa no app. Use frases-exemplo no idioma estudado. Seja objetivo, sem markdown pesado.\n\n${report()}` }], { tier: 'default', max_tokens: 1100 })).trim();
      const box = $('#plan-box'); if (box) box.innerHTML = planHTML();
    } catch (e) { aiErr(e); }
    btn.disabled = false; btn.innerHTML = `${icon('spark')}Plano de aula com IA`;
  }
  const planHTML = () => planText ? `<div class="stack"><div class="row between"><h3>Plano de aula sugerido</h3><button class="btn sm" data-act="copy-plan">${icon('copy')}Copiar</button></div><pre class="plan">${esc(planText)}</pre></div>` : '';

  // ---------------------------------------------------------------- professor ao vivo
  function liveHTML() {
    const lang = S.lang, link = liveLink(), agora = !!Engine.env.backend?.agora, chatOK = !!Engine.env.room || !!Engine.env.backend;
    const teacherCard = `<div class="row"><span class="face lg" style="${faceStyle(lang)}"></span><div><h2>${esc(liveName())}</h2><p class="muted small">${lang === 'en' ? 'O professor real por trás do avatar 3D' : 'Professor(a) humano(a) de ' + esc(LG().name.toLowerCase())} · turma ${esc(classCode())} · você entra como ${S.role === 'professor' ? 'professor(a)' : 'aluno'}</p></div></div>`;
    const tools = `<div class="row"><button class="btn" data-act="copy-report">${icon('copy')}Copiar relatório fonético</button>${S.role === 'professor' && Engine.aiOK() ? `<button class="btn" data-act="ai-plan">${icon('spark')}Plano de aula com IA</button>` : ''}</div>`;
    const left = agora ? `<section class="card stack">
        <div class="row between">${teacherCard}<div class="row" id="room-ctrl">${roomCtrlHTML()}</div></div>
        <div class="vgrid" id="vgrid">${tilesHTML()}</div>
        ${tools}
        <p class="tiny muted">Sala de vídeo Agora no canal da turma ${esc(classCode())}. Quem usar o mesmo código de turma entra na mesma sala. Alternativa externa: <a href="${esc(link)}" target="_blank" rel="noopener noreferrer">sala Jitsi</a>.</p>
        <div id="plan-box">${planHTML()}</div>
      </section>`
      : `<section class="card stack">
        ${teacherCard}
        <ol class="stack small" style="margin:0;padding-left:20px">
          <li>Copie o relatório fonético e cole no chat da aula: o professor vê suas fragilidades medidas.</li>
          <li>Entre na sala de vídeo. Lá há câmera, tela compartilhada e chat.</li>
          <li>Pratique as frases com nota abaixo de 78% e regrave na rota depois da aula.</li>
        </ol>
        <div class="row"><a class="btn pri" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon('video')}Entrar na sala de vídeo</a></div>
        ${tools}
        <p class="tiny muted">Sala: <span style="overflow-wrap:anywhere">${esc(link)}</span> · abre em nova aba. Na versão hospedada com a Agora, a sala de vídeo abre aqui mesmo.</p>
        <div id="plan-box">${planHTML()}</div>
        <details><summary class="small" style="cursor:pointer;font-weight:650">Prévia do relatório</summary><pre class="small" style="white-space:pre-wrap;background:var(--surf);padding:12px;border-radius:12px;margin-top:8px">${esc(report())}</pre></details>
      </section>`;
    return `<div class="grid2">${left}
      <section class="card chat" aria-label="Chat da turma">
        <div class="chat-h"><div class="row between"><h2>Chat da turma</h2><div class="peers" id="peers"></div></div><p class="muted small">${chatOK ? `Mensagens para quem está na turma ${esc(classCode())} agora. Mensagens de professores chegam com o botão “Praticar esta frase”.` : 'O chat da turma funciona no Claude (curso compartilhado) ou na versão hospedada. Fora deles, use o chat da sala de vídeo.'}</p></div>
        <div class="log" id="room-log" aria-live="polite"></div>
        <form class="compose" data-form="room"><input type="text" id="room-in" placeholder="${chatOK ? 'Mensagem para a turma…' : 'Indisponível nesta visualização'}" ${chatOK ? '' : 'disabled'} aria-label="Mensagem"><button class="btn pri" type="submit" ${chatOK ? '' : 'disabled'} aria-label="Enviar">${icon('send')}</button></form>
      </section>
    </div>`;
  }
  function roomCtrlHTML() {
    const st = live?.state || 'idle';
    if (st === 'connecting') return `<button class="btn pri" disabled>${icon('video')}Entrando…</button>`;
    if (st === 'live') return `<button class="btn sm ${live.mic?.enabled === false ? 'on' : ''}" data-act="room-mic">${icon('mic')}${live.mic?.enabled === false ? 'Mudo' : 'Mic'}</button><button class="btn sm ${live.cam?.enabled === false ? 'on' : ''}" data-act="room-cam">${icon('video')}${live.cam?.enabled === false ? 'Câmera off' : 'Câmera'}</button><button class="btn sm ${live.screen ? 'on' : ''}" data-act="room-screen">${icon('screen')}${live.screen ? 'Parar tela' : 'Tela'}</button><button class="btn sm" data-act="room-leave" style="color:var(--bad)">${icon('x')}Sair</button>`;
    return `<button class="b3d sky sm" data-act="room-join">${icon('video')}Entrar na sala ao vivo</button>`;
  }
  function tilesHTML() {
    if (!live || live.state !== 'live') return `<div class="vtile"><span>${live?.state === 'connecting' ? 'Conectando à sala…' : 'Entre na sala para ver e ouvir a turma'}</span></div>`;
    const rem = [...live.users.values()].filter(u => u.videoTrack || u.audioTrack);
    return `<div class="vtile" id="vt-local"><span class="nm">Você${live.screen ? ' · tela' : ''}</span></div>` + (rem.length ? rem.map(u => `<div class="vtile" id="vt-${esc(u.uid)}"><span class="nm">Participante ${esc(String(u.uid).slice(-4))}</span>${u.videoTrack ? '' : '<span>Só áudio</span>'}</div>`).join('') : `<div class="vtile"><span>Aguardando o professor e a turma…</span></div>`);
  }
  function renderTiles() {
    const g = $('#vgrid'); if (!g) return;
    g.innerHTML = tilesHTML();
    if (live?.state === 'live') {
      const lt = live.screen || live.cam; const le = $('#vt-local'); if (lt && le) lt.play(le, { fit: live.screen ? 'contain' : 'cover' });
      for (const u of live.users.values()) { const el = $('#vt-' + CSS.escape(String(u.uid))); if (el && u.videoTrack) u.videoTrack.play(el); }
    }
    const rc = $('#room-ctrl'); if (rc) rc.innerHTML = roomCtrlHTML();
  }
  function ensureLive() {
    if (live) return live;
    live = new AgoraLink.LiveRoom({
      onState: () => renderTiles(), onLocal: () => renderTiles(), onUsers: () => renderTiles(),
      onError: e => { if (e.detail === 'terms') { openTerms('accept'); return; } toast(`Não foi possível entrar na sala: ${e.message || 'erro'}`); }, onInfo: m => toast(m)
    });
    return live;
  }
  async function joinRoom() {
    if (Engine.env.room) {
      const r = Engine.env.room; if (room && roomLang === S.lang) return;
      try {
        if (room) leaveRoom();
        roomLang = S.lang; roomMsgs = [];
        room = await r.join('wnt-' + S.lang + '-' + classCode());
        if (!myName && Engine.env.user) { try { const me = await Engine.env.user.me(); myName = me?.name || ''; } catch (e) { } }
        room.presence({ role: S.role, name: S.name || myName || '' });
        room.onPeers(p => { roomPeers = Array.isArray(p) ? p : Object.values(p || {}); renderPeers(); });
        room.on('chat', d => { if (!d || typeof d.text !== 'string') return; roomMsgs.push({ text: d.text.slice(0, 500), name: String(d.name || '').slice(0, 40), role: d.role === 'professor' ? 'professor' : 'aluno', phrase: !!d.phrase }); renderRoomLog(); });
      } catch (e) { room = null; }
      return;
    }
    if (Engine.env.backend && !(chat && chat.channel === liveChannel())) {
      if (chat) chat.close();
      chat = null; roomMsgs = []; chatOnline = 0; chatDenied = '';
      const ch = liveChannel();
      try { await AgoraLink.call('GET', '/api/chat/' + encodeURIComponent(ch)); }
      catch (e) { chatDenied = e.status === 503 ? 'O chat da turma está desativado.' : e.message || 'Chat indisponível'; renderRoomLog(); return; }
      if (ch !== liveChannel() || (chat && chat.channel === ch)) return;
      chat = new AgoraLink.ClassChat(ch, {
        onMsg: m => { if (roomMsgs.some(x => x.id === m.id)) return; roomMsgs.push({ id: m.id, text: String(m.text || '').slice(0, 500), name: String(m.name || '').slice(0, 40), role: m.role === 'professor' ? 'professor' : 'aluno', phrase: m.role === 'professor', mine: myIds.has(m.id) }); if (roomMsgs.length > 60) roomMsgs.shift(); renderRoomLog(); },
        onPresence: n => { chatOnline = n; renderPeers(); }
      });
    }
  }
  function leaveRoom() { try { room?.leave?.(); } catch (e) { } room = null; roomPeers = []; chatDenied = ''; if (chat) { chat.close(); chat = null; } }
  function renderPeers() {
    const el = $('#peers'); if (!el) return;
    if (chat) { el.innerHTML = `<span class="chip ${chatOnline ? 'ok' : ''}">${chatOnline} online</span>`; return; }
    const n = roomPeers.length; const prof = roomPeers.filter(p => (p.presence || p.state || p)?.role === 'professor').length;
    el.innerHTML = `<span class="chip ${n ? 'ok' : ''}">${n} online${prof ? ` · ${prof} professor(a)` : ''}</span>`;
  }
  function renderRoomLog() {
    const el = $('#room-log'); if (!el) return;
    if (chatDenied && !chat && !room) { el.innerHTML = `<div class="empty">${esc(chatDenied)}${Engine.env.backend ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn sm" data-act="account">${icon('user')}${Store.user ? 'Minha conta' : 'Entrar'}</button></div>` : ''}</div>`; renderPeers(); return; }
    el.innerHTML = roomMsgs.length ? roomMsgs.map(m => `<div class="msg ${m.mine ? 'me' : ''}"><span class="who">${esc(m.mine ? 'Você' : (m.name || (m.role === 'professor' ? 'Professor(a)' : 'Colega')))}${m.role === 'professor' ? ' · professor(a)' : ''}</span><span lang="${LG().bcp}">${esc(m.text)}</span>${m.phrase && !m.mine ? `<span class="fix"><button class="btn sm" data-act="practice-text" data-x="${esc(m.text)}">${icon('mic')}Praticar esta frase</button></span>` : ''}</div>`).join('') : `<div class="empty">Nenhuma mensagem ainda.</div>`;
    el.scrollTop = el.scrollHeight; renderPeers();
  }
  async function roomSend(text) {
    if (!text) return;
    const d = { text: text.slice(0, 500), name: S.name || myName || '', role: S.role, phrase: S.role === 'professor' };
    if (room) { try { room.emit('chat', d); roomMsgs.push({ ...d, mine: true }); renderRoomLog(); } catch (e) { toast('Não foi possível enviar. Verifique sua permissão na página.'); } return; }
    if (!room && !chat) { toast(chatDenied || 'Chat indisponível nesta visualização.'); return; }
    if (chat) { try { const r = await chat.send(d); if (r?.id) { myIds.add(r.id); const m = roomMsgs.find(x => x.id === r.id); if (m) { m.mine = true; renderRoomLog(); } } } catch (e) { toast(e.message || 'Não foi possível enviar.'); } }
  }

  // ---------------------------------------------------------------- conta (servidor Walk n' Talk)
  let accTab = 'login';
  function renderAccBtn() {
    const b = $('#tb-acc'); if (!b) return;
    const u = Store.user;
    b.innerHTML = u ? `<span class="avatar-i" style="width:34px;height:34px;font-size:15px">${esc((u.name || u.email || '?').trim()[0].toUpperCase())}</span>` : icon('user');
    b.setAttribute('aria-label', u ? `Conta de ${u.name}` : 'Conta e ajustes');
  }
  function openAccount(err = '') { renderAccount(err); const d = $('#dlg-acc'); if (!d.open) d.showModal(); $('#acc-title').focus(); }
  function renderAccount(err = '') {
    const be = Engine.env.backend, u = Store.user, body = $('#acc-body'); if (!body) return;
    const goSet = `<button class="btn" data-act="go-ajustes">${icon('gear')}Ajustes do app</button>`;
    if (!be) { body.innerHTML = `<p class="muted">${Engine.env.artifact ? 'Nesta página do Claude o progresso já fica salvo na sua conta do Claude.' : 'Contas ficam disponíveis quando o app roda no servidor Walk n\' Talk (walkntalk.m3d.pro).'}</p><div class="row" style="margin-top:14px">${goSet}</div>`; return; }
    if (u) {
      const pushOK = pushSupported() && !!be.pushKey, r = u.reminder || {}, iosHint = /iPhone|iPad/.test(navigator.userAgent) && !PWA.standalone();
      body.innerHTML = `<div class="stack">
        <div class="acc-head"><span class="avatar-i">${esc((u.name || '?')[0].toUpperCase())}</span><div><b>${esc(u.name)}</b><div class="muted small">${esc(u.email)} · ${u.role === 'admin' ? 'administrador(a)' : u.role === 'professor' ? 'professor(a)' : 'aluno(a)'}</div></div></div>
        ${u.termsOk ? '' : `<div class="banner warn" role="note">${icon('shield')}<span>O termo de uso ${u.terms ? 'mudou' : 'ainda não foi aceito'}. Ele é necessário para a voz ao vivo e a sala de vídeo. <button class="linkish" data-act="terms-open" data-m="accept">Ler e aceitar</button></span></div>`}
        <p class="small muted">Seu progresso é sincronizado com a conta e aparece em qualquer aparelho.${u.turmas?.length ? ` Turma: <b>${u.turmas.map(esc).join(', ')}</b>.` : ''}</p>
        <form class="row" data-form="acc-turma"><input type="text" id="acc-code" placeholder="Código da turma" autocomplete="off" style="flex:1;min-width:0" aria-label="Código da turma"><button class="btn" type="submit">Entrar na turma</button></form>
        ${u.providers?.length ? `<p class="small muted">Você entra com ${u.providers.map(x => x === 'google' ? 'Google' : 'Apple').join(' e ')}.${u.hasPassword ? ' Também pode usar e-mail e senha.' : ''}</p>` : ''}
        <details class="acc-pw" ${u.mustChange ? 'open' : ''}><summary>${u.hasPassword === false ? 'Criar senha (para entrar também com e-mail)' : 'Trocar senha'}${u.mustChange ? ' (sua senha é temporária)' : ''}</summary>
          <form class="form" data-form="acc-pass" style="margin-top:10px">
            ${u.hasPassword === false ? '' : `<div class="field"><label for="acc-cur">Senha atual</label><input type="password" id="acc-cur" autocomplete="current-password" required></div>`}
            <div class="field"><label for="acc-new">Nova senha</label><input type="password" id="acc-new" autocomplete="new-password" required minlength="8"><span class="hint">Pelo menos 8 caracteres.</span></div>
            <button class="b3d sm" type="submit">Salvar nova senha</button>
          </form></details>
        <div class="acc-sec"><h3>${icon('bell')}Lembrete diário</h3>
          ${pushOK ? `<div class="switch"><span><b>Avisar quando houver revisões ou tarefas</b><span>${r.on ? `Ativo às ${r.hour}h${u.devices ? ` · ${u.devices} aparelho(s)` : ''}` : 'Uma notificação por dia, no horário escolhido.'}</span></span><button class="tg" role="switch" aria-checked="${!!r.on}" data-act="rem-toggle" aria-label="Lembrete diário"></button></div>
            <div class="row"><label class="small" for="rem-hour" style="font-weight:650">Horário</label><select id="rem-hour" style="min-height:40px;border-radius:10px;border:1px solid var(--line);background:var(--bg);padding:6px 10px">${Array.from({ length: 17 }, (_, k) => k + 6).map(h => `<option value="${h}" ${(r.hour ?? 19) === h ? 'selected' : ''}>${h}h</option>`).join('')}</select>${r.on ? `<button class="btn sm" data-act="rem-test">Enviar teste</button>` : ''}</div>`
          : `<p class="small muted">${iosHint ? 'No iPhone, instale o app (Compartilhar › Adicionar à Tela de Início) e abra por ele para receber lembretes.' : 'Este navegador não recebe notificações do app.'}</p>`}
        </div>
        <div class="acc-sec"><h3>${icon('shield')}Meus dados</h3>
          <p class="small muted">Baixe uma cópia de tudo o que o Walk n' Talk guarda sobre você, ou exclua a conta. <button class="linkish" data-act="terms-open" data-m="read">Termo de uso e privacidade</button></p>
          <div class="row"><a class="btn sm" href="${AgoraLink.base()}/api/me/export" download>${icon('upload')}Baixar meus dados</a></div>
          <details><summary class="small" style="cursor:pointer;font-weight:650;color:var(--bad)">Excluir minha conta</summary>
            <form class="form" data-form="acc-del" style="margin-top:10px"><p class="small muted">Apaga conta, progresso, mensagens no chat e registros de uso. Não dá para desfazer. O progresso continua neste aparelho até você zerar em Ajustes.</p>
              ${u.hasPassword === false ? `<div class="field"><label for="acc-delpw">Digite EXCLUIR para confirmar</label><input type="text" id="acc-delpw" autocomplete="off" required></div>` : `<div class="field"><label for="acc-delpw">Confirme com sua senha</label><input type="password" id="acc-delpw" autocomplete="current-password" required></div>`}
              <button class="btn" type="submit" style="color:var(--bad)">Excluir definitivamente</button></form></details>
        </div>
        <div class="form-err" id="acc-err" role="alert">${esc(err)}</div>
        <div class="row">${u.role !== 'aluno' ? `<a class="b3d sm plum" href="${AgoraLink.base()}/admin">${icon('chart')}${u.role === 'admin' ? 'Painel de administração' : 'Painel do professor'}</a>` : ''}${goSet}<button class="btn" data-act="acc-logout" style="color:var(--bad)">Sair</button></div>
      </div>`;
      return;
    }
    const reg = be.registration;
    body.innerHTML = `<div class="stack">
      <div class="seg" role="tablist" aria-label="Entrar ou criar conta"><button role="tab" aria-pressed="${accTab === 'login'}" aria-selected="${accTab === 'login'}" data-act="acc-tab" data-t="login">Entrar</button>${reg !== 'closed' ? `<button role="tab" aria-pressed="${accTab === 'reg'}" aria-selected="${accTab === 'reg'}" data-act="acc-tab" data-t="reg">Criar conta</button>` : ''}</div>
      <p class="small muted">${accTab === 'login' ? 'Com a conta, seu progresso fica salvo no servidor e o professor acompanha sua turma.' : reg === 'code' ? 'Peça o código da turma ao seu professor.' : 'O código da turma é opcional.'}${be.guestAccess ? ' Você também pode continuar sem conta.' : ''}</p>
      ${be.oauth?.google || be.oauth?.apple ? `<div class="oauth">${be.oauth.google ? `<button class="btn oauth-g" data-act="oauth-go" data-p="google">${icon('google')}${accTab === 'reg' ? 'Criar conta com Google' : 'Entrar com Google'}</button>` : ''}${be.oauth.apple ? `<button class="btn oauth-a" data-act="oauth-go" data-p="apple">${icon('apple')}${accTab === 'reg' ? 'Criar conta com Apple' : 'Entrar com Apple'}</button>` : ''}${accTab === 'reg' ? '<span class="hint">Para criar a conta com Google ou Apple, preencha o código da turma (se tiver) e marque o aceite do termo abaixo.</span>' : ''}</div><div class="or"><span>ou com e-mail e senha</span></div>` : ''}
      <form class="form" data-form="${accTab === 'login' ? 'acc-login' : 'acc-reg'}">
        ${accTab === 'reg' ? `<div class="field"><label for="acc-name">Nome</label><input type="text" id="acc-name" autocomplete="name" required maxlength="60"></div>` : ''}
        <div class="field"><label for="acc-email">E-mail</label><input type="text" inputmode="email" id="acc-email" autocomplete="email" required></div>
        <div class="field"><label for="acc-pass">Senha</label><input type="password" id="acc-pass" autocomplete="${accTab === 'login' ? 'current-password' : 'new-password'}" required minlength="8" style="min-height:44px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);font-size:16px"><span class="hint">${accTab === 'reg' ? 'Pelo menos 8 caracteres.' : ''}</span></div>
        ${accTab === 'reg' ? `<div class="field"><label for="acc-turma">Código da turma${reg === 'code' ? '' : ' (opcional)'}</label><input type="text" id="acc-turma" autocomplete="off" ${reg === 'code' ? 'required' : ''}></div>
        <label class="consent"><input type="checkbox" id="acc-terms" required><span>Li e aceito o <button type="button" class="linkish" data-act="terms-open" data-m="read">termo de uso e a política de privacidade</button>. Menores de 18 anos precisam de autorização do responsável.</span></label>` : ''}
        <div class="form-err" id="acc-err" role="alert">${esc(err)}</div>
        <button class="b3d" type="submit">${accTab === 'login' ? 'Entrar' : 'Criar conta'}</button>
      </form>
      <div class="row">${goSet}</div>
    </div>`;
    setTimeout(() => $('#acc-name, #acc-email')?.focus(), 30);
  }
  async function accSubmit(kind) {
    const btn = $('#acc-body button[type=submit]'); if (btn) btn.disabled = true;
    try {
      let r;
      if (kind === 'acc-login') r = await AgoraLink.call('POST', '/api/auth/login', { email: $('#acc-email').value, password: $('#acc-pass').value });
      else if (kind === 'acc-reg') r = await AgoraLink.call('POST', '/api/auth/register', { name: $('#acc-name').value, email: $('#acc-email').value, password: $('#acc-pass').value, turma: $('#acc-turma').value, acceptTerms: !!$('#acc-terms')?.checked });
      else if (kind === 'acc-del') { await AgoraLink.call('DELETE', '/api/me', Store.user?.hasPassword === false ? { confirm: $('#acc-delpw').value } : { password: $('#acc-delpw').value }); Store.user = null; Engine.env.backend.user = null; tasks = []; renderAccBtn(); renderAccount(); refreshEnv(); toast('Conta excluída. Seus dados foram apagados do servidor.'); if (view === 'hoje') { render('hoje'); mountAvatar(); } return; }
      else if (kind === 'acc-pass') { r = await AgoraLink.call('PATCH', '/api/me', { currentPassword: $('#acc-cur')?.value || '', password: $('#acc-new').value }); toast('Senha alterada'); }
      else if (kind === 'acc-turma') { r = await AgoraLink.call('POST', '/api/me/turma', { code: $('#acc-code').value }); toast(`Você entrou na turma ${r.turma.name}`); }
      Store.user = r.user; Engine.env.backend.user = r.user;
      if (Store.user.turmas?.length && !S.turma) S.turma = Store.user.turmas[0];
      if (kind === 'acc-login' || kind === 'acc-reg') { await Store.pull(); toast(`Olá, ${Store.user.name}!`); if (!S.name) S.name = Store.user.name; }
      save(); renderAccBtn(); renderAccount(); refreshEnv(); refreshBackend(); loadTasks();
      if (view === 'estudio' && S.studioTab === 'live' && (kind !== 'acc-pass')) { leaveRoom(); joinRoom(); renderRoomLog(); }
    } catch (e) { renderAccount(e.message || 'Não foi possível concluir'); }
  }

  // ---------------------------------------------------------------- termo de uso e consentimento (LGPD)
  async function getTerms() {
    if (termsCache && termsCache.version === Engine.env.backend?.termsVersion) return termsCache;
    try { termsCache = await AgoraLink.call('GET', '/api/terms'); } catch (e) { termsCache = null; }
    return termsCache;
  }
  /** mode: read (só leitura) · accept (conta aceita a versão atual) · guest (visitante consente com voz e vídeo) */
  async function openTerms(mode = 'read') {
    const d = $('#dlg-terms'); if (!d) return false;
    if (termsResolve) { termsResolve(false); termsResolve = null; }
    $('#terms-txt').textContent = 'Carregando…';
    $('#terms-sub').textContent = mode === 'guest' ? 'Antes da voz ao vivo e da sala de vídeo: o áudio passa por serviços externos.' : mode === 'accept' ? 'Leia e aceite para usar a voz ao vivo e a sala de vídeo.' : '';
    $('#terms-foot').innerHTML = mode === 'read' ? `<span></span><button class="btn" data-act="terms-close">Fechar</button>` : `<button class="btn ghost" data-act="terms-close">Agora não</button><button class="btn pri" data-act="terms-accept" data-m="${mode}">${icon('check')}${mode === 'guest' ? 'Entendi e concordo' : 'Aceito o termo'}</button>`;
    if (!d.open) d.showModal(); $('#terms-title').focus();
    const t = await getTerms();
    const guestNote = 'Na voz ao vivo, o áudio passa pela Agora, por serviços de reconhecimento e síntese de voz e pela IA Claude (Anthropic). Na sala de vídeo, imagem, voz e tela passam pela Agora e chegam a quem está na sala. Nada disso é gravado pelo Walk n\' Talk.';
    $('#terms-txt').textContent = t ? (mode === 'guest' ? guestNote + '\n\n' + t.text : t.text) : (mode === 'guest' ? guestNote : 'Não foi possível carregar o termo agora.');
    return new Promise(ok => { termsResolve = ok; d.addEventListener('close', () => { if (termsResolve === ok) { termsResolve = null; ok(false); } }, { once: true }); });
  }
  async function acceptTerms(mode) {
    if (mode === 'guest') { S.avOk = 1; save(); }
    else {
      const t = await getTerms(); if (!t) { toast('Não foi possível registrar o aceite. Tente de novo.'); return; }
      try { const r = await AgoraLink.call('POST', '/api/me/terms', { version: t.version }); Store.user = r.user; Engine.env.backend.user = r.user; }
      catch (e) { if (e.status === 409) { termsCache = null; await refreshBackend(); openTerms(mode); return; } toast(e.message); return; }
    }
    const ok = termsResolve; termsResolve = null; $('#dlg-terms').close(); ok?.(true);
    toast('Aceite registrado'); if ($('#dlg-acc').open) renderAccount();
  }
  /** pede o consentimento antes da voz ao vivo e da sala de vídeo */
  async function avConsent() {
    const be = Engine.env.backend; if (!be) return true;
    if (Store.user) return Store.user.termsOk !== false || openTerms('accept');
    return S.avOk ? true : openTerms('guest');
  }

  // ---------------------------------------------------------------- lembretes (Web Push)
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && /^https?:$/.test(location.protocol) && !Engine.env.artifact;
  async function pushSub(create) {
    const reg = await navigator.serviceWorker.getRegistration((WNT_BASE || '') + '/'); if (!reg) throw new Error('Instale ou recarregue o app para ativar os lembretes.');
    let sub = await reg.pushManager.getSubscription();
    if (!sub && create) {
      const key = Uint8Array.from(atob(Engine.env.backend.pushKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    return sub;
  }
  async function setReminder(on) {
    const hour = +($('#rem-hour')?.value || Store.user?.reminder?.hour || 19), tz = new Date().getTimezoneOffset();
    try {
      let r;
      if (on) {
        if (await Notification.requestPermission() !== 'granted') { toast('Permita as notificações do Walk n\' Talk no navegador.'); renderAccount(); return; }
        const sub = await pushSub(true);
        r = await AgoraLink.call('PUT', '/api/me/reminder', { on: true, hour, tz, subscription: sub.toJSON() });
        toast(`Lembrete diário às ${hour}h`);
      } else {
        const sub = await pushSub(false).catch(() => null);
        r = await AgoraLink.call('DELETE', '/api/me/reminder', { endpoint: sub?.endpoint || '' });
        try { await sub?.unsubscribe(); } catch (e) { }
        if (r.user.devices) r = await AgoraLink.call('PUT', '/api/me/reminder', { on: false });
        toast('Lembrete desligado');
      }
      Store.user = r.user; Engine.env.backend.user = r.user; renderAccount();
    } catch (e) { toast(e.message || 'Não foi possível ativar os lembretes'); renderAccount(); }
  }
  async function refreshBackend() { const c = await AgoraLink.config(); if (c) { Engine.env.backend = c; Store.user = c.user; renderAccBtn(); refreshEnv(); } }

  // ---------------------------------------------------------------- conteúdo da escola
  async function loadSchoolContent() {
    try {
      const { content } = await AgoraLink.call('GET', '/api/content');
      let n = 0;
      for (const [lang, goals] of Object.entries(content || {})) for (const [g, list] of Object.entries(goals || {})) {
        if (!ROUTES[lang]?.[g] || !Array.isArray(list)) continue;
        const base = ROUTES[lang][g].filter(x => !x.school);
        list.forEach(x => { if (x && typeof x.s === 'string' && typeof x.ph === 'string') { base.push({ t: String(x.t || 'Etapa da escola'), c: String(x.c || 'Conteúdo da escola'), s: x.s, tr: String(x.tr || ''), ph: x.ph, a: String(x.a || ''), py: x.py || undefined, school: true }); n++; } });
        ROUTES[lang][g] = base;
      }
      if (n && ['rota', 'hoje'].includes(view)) { render(view); mountAvatar(); }
    } catch (e) { }
  }

  // ---------------------------------------------------------------- guias passo a passo e ajuda contextual
  const HELP = {
    plan: ['Treino de hoje', 'O método PNHAL tem três fases: <b>praticar</b> uma frase em voz alta, <b>treinar o som</b> que ficou fraco e <b>conversar</b> sem medo de errar. O anel mostra os minutos do dia.'],
    targets: ['Sons-alvo', 'Cada chip é um som da frase. <b>Verde</b>: 85% ou mais. <b>Amarelo</b>: perto da meta. <b>Vermelho</b>: abaixo de 78%, vira treino automático.'],
    mic: ['Como gravar', 'Toque no microfone, fale a frase inteira e toque de novo. No Chrome ou no app instalado, a análise mede cada palavra, o ritmo e, no chinês, os tons.'],
    score: ['Como a nota é calculada', 'Comparamos o que o reconhecimento de fala entendeu com a frase-alvo, palavra por palavra. Com o microfone liberado, entram também ritmo e fluência. É um guia de treino, não uma prova.'],
    wave: ['Grave e compare', 'Repita a frase de treino. A barra de cada palavra mostra a precisão. No modo avançado aparece o gráfico da onda esperada e da sua.'],
    perc: ['Treino de ouvido', 'Primeiro o ouvido, depois a boca: ouça uma palavra e toque na que você escutou. Dez rodadas por sessão.'],
    modes: ['Tipos de conversa', '<b>Diálogo</b>: o professor pergunta e você responde com a frase da etapa. <b>Voz ao vivo</b>: conversa livre por voz com IA, em tempo real.'],
    daily: ['Meta diária', 'Minutos de prática ativa contados hoje. Ajuste a meta em Ajustes.']
  };
  const TOURS = {
    hoje: () => [
      { sel: '#v-hoje .stage', title: `Este é ${T().name}`, text: 'Seu professor 3D. Ele fala com você, mexe a boca e pisca. Toque em Ouvir para escutar a saudação.' },
      { sel: '[data-act=plan-oral]', title: 'Comece praticando', text: 'Uma frase por vez: ouça o modelo, repita em voz alta e veja a nota de cada palavra.' },
      { sel: '[data-act=plan-studio]', title: 'Converse sem medo', text: 'Diálogo guiado ou voz ao vivo com IA. Aqui errar faz parte do treino.' },
      { sel: '[data-act=plan-lab]', title: 'Treine o som difícil', text: 'Sons abaixo de 78% viram um treino específico de ouvido e pronúncia.' },
      { sel: () => innerWidth > 600 ? $('#rail-face')?.closest('button') : $('#top-face')?.closest('button'), title: 'Seis idiomas', text: 'Toque aqui para trocar de idioma e de professor. O progresso fica separado por idioma.' },
      { sel: '#tb-help', title: 'Guia sempre à mão', text: 'Toque em ? para rever o guia de cada tela. Os botões ? menores explicam cada parte.' },
      { sel: '#mode-sw', title: 'Simples ou avançado', text: 'O modo simples mostra o essencial. Ligue o avançado para gráficos, laboratório completo e missões da IA.' }
    ],
    rota: () => [
      { sel: '.goals', title: 'Seu objetivo', text: 'Escolha a trilha: carreira, viagem, cotidiano, entrevistas ou saúde.' },
      { sel: '.sentence', title: 'A frase da etapa', text: 'Toque em qualquer palavra para ouvi-la sozinha. As sublinhadas têm o som que você vai treinar.' },
      { sel: '[data-act=play-model]', title: 'Ouça primeiro', text: 'Este é o modelo nativo. Use Devagar para perceber cada sílaba.' },
      { sel: '#mic', title: 'Agora é sua vez', text: 'Toque, fale a frase e toque de novo para ver a análise.' },
      { sel: '.targets', title: 'Sons-alvo', text: 'A cor de cada chip mostra como está aquele som nas suas gravações.' }
    ],
    laboratorio: () => [
      { sel: '.ph-strip', title: 'Escolha o som', text: 'Os sons em vermelho são os que mais precisam de treino.' },
      { sel: '.ph-big', title: 'Como articular', text: 'A posição da língua e dos lábios e o erro típico de quem fala português.' },
      { sel: '.pairs', title: 'Treine o ouvido', text: 'Ouça e toque na palavra certa. A percepção vem antes da produção.' },
      { sel: '#lab-mic', title: 'Grave e calibre', text: 'Grave a frase de reforço até passar de 85%.' }
    ],
    estudio: () => [
      { sel: '[data-act=studio-tab][data-t=avatar]', title: 'Avatar ou professor real', text: 'Treine com o professor 3D ou entre na aula ao vivo com o professor humano.' },
      { sel: '.chat-h .seg', title: 'Tipo de conversa', text: 'Diálogo da rota ou voz ao vivo em tempo real, quando disponível.' },
      { sel: '[data-act=studio-start], [data-act=call-start]', title: 'Comece por aqui', text: 'O professor puxa a conversa. As legendas aparecem ao lado.' },
      { sel: '[data-act=rec-studio]', title: 'Responda falando', text: 'Toque no microfone para responder. Você também pode digitar.' }
    ],
    progresso: () => [
      { sel: '#v-progresso .tiles', title: 'Sua constância', text: 'Dias seguidos, minutos e gravações da semana.' },
      { sel: '.langs6', title: 'Seus idiomas', text: 'Progresso de cada idioma. Toque para trocar de professor.' },
      { sel: '#v-progresso .bars', title: 'Mapa de sons', text: 'Do som mais frágil ao mais calibrado. Toque para treinar.' }
    ],
    ajustes: () => [
      { sel: '#v-ajustes .card', title: 'Ajustes', text: 'Perfil de aprendizagem, voz, acessibilidade e conta.' }
    ]
  };
  function startTour(v = view, auto = false) {
    const f = TOURS[v]; if (!f) return;
    if (auto && (S.tours[v] || Tour.active() || $$('dialog[open]').length)) return;
    Tour.start(f(), () => { S.tours[v] = 1; save(); });
  }

  // ---------------------------------------------------------------- PROGRESSO
  function renderProgresso() {
    const lang = S.lang, l = L(), P = PHONEMES[lang];
    const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return dayRec(todayKey(d)); });
    const wmin = Math.round(week.reduce((s, d) => s + d.sec, 0) / 60), watt = week.reduce((s, d) => s + d.att, 0);
    const keys = Object.keys(P).sort((a, b) => (l.ph[a]?.s ?? 101) - (l.ph[b]?.s ?? 101));
    $('#v-progresso').innerHTML = `
    <div class="tiles"><div class="tile"><b class="num">${streak()}</b><span>dias seguidos</span></div><div class="tile"><b class="num">${wmin} min</b><span>nos últimos 7 dias</span></div><div class="tile"><b class="num">${watt}</b><span>gravações na semana</span></div><div class="tile"><b class="num">${S.xp}</b><span>XP total</span></div></div>
    ${srsHTML()}
    <div class="card"><div class="sec-h"><div><h2>Seus idiomas</h2><p>Toque para trocar de professor.</p></div></div>
      <div class="langs6">${LKEYS.map(k => { const p = langProgress(k), a = S.langs[k] ? avgRecent(k) : null; return `<button class="lcard" data-act="set-lang" data-l="${k}" ${k === lang ? 'aria-current="true" style="border-color:var(--ac)"' : ''}><span class="face" style="${faceStyle(k)};box-shadow:0 0 0 2px var(--bg),0 0 0 3.5px ${LANGS[k].accent}"></span><span><b>${LANGS[k].name} <span class="muted small" style="font-weight:500">${esc(LANGS[k].native)}</span></b><span class="muted small">${esc(TEACHERS[k].name)} · ${p.ok}/${p.n} etapas${a != null ? ` · ${a}%` : ''}</span><span class="meter" style="--v:${Math.round(p.ok / p.n * 100)}"><i style="background:${LANGS[k].accent}"></i></span></span></button>`; }).join('')}</div></div>
    <div class="grid2">
      <div class="card"><div class="sec-h"><div><h2>Evolução da pronúncia</h2><p>Últimas ${l.hist.length} tentativas em ${esc(LG().name.toLowerCase())}. Linha de meta em 85%.</p></div></div>
        ${l.hist.length > 1 ? `<div class="chart" id="hist-chart"><svg role="img" aria-label="Gráfico das notas de pronúncia"></svg></div>` : `<div class="empty">O gráfico aparece a partir da segunda gravação.</div>`}</div>
      <div class="card"><div class="sec-h"><div><h2>Mapa de fonemas</h2><p>Do mais frágil para o mais calibrado.</p></div></div>
        <div class="bars">${keys.map(k => l.ph[k] ? barRow(`<b class="ipa">/${esc(P[k].ipa)}/</b><span class="muted">${esc(P[k].name)}</span>`, l.ph[k].s, `data-act="open-ph" data-k="${k}"`) : `<div class="bar-row"><span class="lbl"><b class="ipa">/${esc(P[k].ipa)}/</b><span class="muted">${esc(P[k].name)}</span></span><span class="meter"><i></i></span><span class="v muted">—</span></div>`).join('')}</div></div>
    </div>
    <div class="card adv"><div class="sec-h"><div><h2>Constância</h2><p>Últimas 16 semanas, todos os idiomas.</p></div><span class="muted small">Menos <span class="heat" style="display:inline-grid;grid-template-rows:12px;grid-auto-columns:12px;vertical-align:middle"><i></i><i data-l="1"></i><i data-l="2"></i><i data-l="3"></i></span> mais</span></div>
      <div class="heat" role="img" aria-label="Mapa de calor de dias praticados">${heatCells()}</div></div>`;
    drawHist();
  }
  function srsHTML() {
    const f = reviewForecast();
    const nextTxt = f.next ? new Date(f.next).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) : '';
    return `<div class="card"><div class="sec-h"><div><h2 class="row" style="gap:8px">${icon('refresh')}Revisões espaçadas</h2><p>Cada etapa validada volta em intervalos crescentes (1, 2, 5, 12… dias) para fixar na memória de longo prazo.</p></div>${f.today ? `<button class="${simple() ? 'b3d sm ok' : 'btn sm pri'}" data-act="review">Revisar agora</button>` : ''}</div>
      ${f.total ? `<div class="srs"><div class="tile"><b class="num">${f.today}</b><span>para hoje</span></div><div class="tile"><b class="num">${f.tomorrow}</b><span>amanhã</span></div><div class="tile"><b class="num">${f.week}</b><span>nos próximos 7 dias</span></div></div>
      <p class="small muted" style="margin-top:10px">${f.total} etapa(s) de ${esc(LG().name.toLowerCase())} no ciclo de revisão.${!f.today && nextTxt ? ` Próxima: ${esc(nextTxt)}.` : ''}${Store.user ? ` <button class="linkish" data-act="account">Lembrete diário</button>` : ''}</p>`
      : `<div class="empty">Valide uma etapa da rota (85% ou mais) para ela entrar no ciclo de revisão.</div>`}</div>`;
  }
  function heatCells() {
    const days = 16 * 7, start = new Date(); start.setDate(start.getDate() - days + 1 - start.getDay() + 0);
    let out = '';
    for (let i = 0; i < days + start.getDay(); i++) { const d = new Date(start); d.setDate(start.getDate() + i); if (d > new Date()) break; const r = S.days[todayKey(d)]; const v = r ? r.sec / 60 + r.att * 2 : 0; const lv = v <= 0 ? 0 : v < 6 ? 1 : v < 15 ? 2 : 3; out += `<i data-l="${lv}" title="${d.toLocaleDateString('pt-BR')}: ${r ? Math.round(r.sec / 60) + ' min, ' + r.att + ' gravações' : 'sem prática'}"></i>`; }
    return out;
  }
  function drawHist() {
    const box = $('#hist-chart'); if (!box) return; const s = $('svg', box);
    const draw = () => {
      const W = s.clientWidth, H = s.clientHeight, h = L().hist; if (!W) return;
      const pl = 34, pr = 12, pt = 12, pb = 24, X = i => pl + (h.length < 2 ? 0 : i / (h.length - 1)) * (W - pl - pr), Y = v => pt + (1 - v / 100) * (H - pt - pb);
      const pts = h.map((x, i) => `${X(i).toFixed(1)},${Y(x.s).toFixed(1)}`).join(' ');
      const ac = getComputedStyle(document.documentElement).getPropertyValue('--ac').trim();
      s.innerHTML = [0, 50, 85, 100].map(v => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" stroke-opacity="${v === 85 ? .5 : .12}" ${v === 85 ? 'stroke-dasharray="5 4"' : ''}/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')
        + `<polygon points="${X(0)},${Y(0)} ${pts} ${X(h.length - 1)},${Y(0)}" fill="${ac}" fill-opacity=".12"/><polyline points="${pts}" fill="none" stroke="${ac}" stroke-width="2.5" stroke-linejoin="round"/>`
        + h.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x.s)}" r="3.5" fill="${x.s >= 85 ? 'var(--ok)' : x.s >= 78 ? 'var(--warn)' : 'var(--bad)'}"><title>${new Date(x.t).toLocaleString('pt-BR')}: ${x.s}%</title></circle>`).join('')
        + `<text x="${W - pr}" y="${Y(85) - 6}" text-anchor="end">meta 85%</text>`;
      s.style.color = 'var(--mute)';
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(s);
  }

  // ---------------------------------------------------------------- AJUSTES
  function renderAjustes() {
    const lang = S.lang, voices = Engine.voicesFor(lang), cur = Engine.pickVoice(lang, S.voices[lang]), env = Engine.env;
    const opt = (act, key, val, o) => `<button class="opt" role="radio" aria-checked="${key === val}" data-act="${act}" data-v="${val}"><span class="ic">${icon(o.icon)}</span><span><b>${esc(o.label)}</b><span>${esc(o.desc)}</span></span></button>`;
    const sw = (k, label, hint) => `<div class="switch"><span><b>${label}</b><span>${hint}</span></span><button class="tg" role="switch" aria-checked="${!!S.a11y[k]}" data-act="a11y" data-k="${k}" aria-label="${label}"></button></div>`;
    const u = Store.user, be = Engine.env.backend;
    $('#v-ajustes').innerHTML = `
    <div class="grid2">
      <section class="card form"><div><h2>Conta</h2><p class="muted small" style="margin-top:4px">${u ? `${esc(u.name)} · ${esc(u.email)}` : be ? 'Entre para salvar o progresso no servidor e participar de uma turma.' : Engine.env.artifact ? 'Progresso salvo na sua conta do Claude.' : 'Progresso salvo neste aparelho.'}</p></div>
        <div class="row">${be ? `<button class="b3d sm" data-act="account">${icon('user')}${u ? 'Minha conta' : 'Entrar ou criar conta'}</button>` : ''}${u && u.role !== 'aluno' ? `<a class="b3d sm plum" href="${AgoraLink.base()}/admin">${icon('chart')}Painel</a>` : ''}</div></section>
      <section class="card form"><div><h2>Interface</h2><p class="muted small" style="margin-top:4px">O modo simples mostra só o essencial, com botões grandes. O avançado libera gráficos, laboratório completo, missões da IA, dados e integrações.</p></div>
        <div class="seg" role="group" aria-label="Interface"><button aria-pressed="${simple()}" data-act="set-ui" data-v="simple">Simples</button><button aria-pressed="${!simple()}" data-act="set-ui" data-v="advanced">Avançada</button></div>
        <div class="row"><button class="btn" data-act="tour-reset">${icon('refresh')}Rever todos os guias</button>${PWA.canInstall() ? `<button class="b3d sm ok" data-act="install">${icon('upload')}Instalar o app</button>` : ''}</div>
        <p class="tiny muted">Versão ${APP_VERSION}${PWA.standalone() ? ' · app instalado' : ''}</p></section>
      <section class="card form"><div><h2>Perfil neurocognitivo</h2><p class="muted small" style="margin-top:4px">Ajusta duração dos blocos, recompensas, tipografia e velocidade da voz.</p></div>
        <div class="opts" role="radiogroup" aria-label="Perfil">${Object.entries(PROFILES).map(([k, o]) => opt('set-profile', S.profile, k, o)).join('')}</div></section>
      <section class="card form"><div><h2>Método de interação</h2><p class="muted small" style="margin-top:4px">Define o que o plano de hoje sugere no estúdio.</p></div>
        <div class="opts" role="radiogroup" aria-label="Método">${Object.entries(MODES).map(([k, o]) => opt('set-mode', S.mode, k, o)).join('')}</div>
        <div class="field"><span class="lbl">Meta diária</span><div class="seg" role="group" aria-label="Meta diária">${[5, 10, 15, 20].map(m => `<button aria-pressed="${S.daily === m}" data-act="set-daily" data-v="${m}">${m} min</button>`).join('')}</div></div></section>
      <section class="card form"><div><h2>Voz e áudio</h2><p class="muted small" style="margin-top:4px">Voz do modelo nativo em ${esc(LG().name.toLowerCase())}.</p></div>
        <div class="field"><label for="pitch">Tom da voz: <span class="num" id="pitch-v">${voicePitch() < .9 ? 'grave' : voicePitch() > 1.1 ? 'agudo' : 'natural'} (${voicePitch().toFixed(2).replace('.', ',')})</span></label><input type="range" id="pitch" min="0.5" max="1.3" step="0.05" value="${voicePitch()}"><span class="hint">Menor = mais grave.${LG().vp ? ` Padrão de ${esc(T().name)}: ${String(LG().vp).replace('.', ',')}.` : ''}</span></div>
        <div class="field"><label for="rate">Velocidade da voz: <span class="num" id="rate-v">${S.rate.toFixed(2).replace('.', ',')}×</span></label><input type="range" id="rate" min="0.6" max="1.2" step="0.05" value="${S.rate}"></div>
        <div class="field"><span class="lbl">Motor de voz</span><div class="seg" role="group"><button aria-pressed="${S.engine !== 'claude'}" data-act="set-engine" data-v="auto">Vozes do navegador</button><button aria-pressed="${S.engine === 'claude'}" data-act="set-engine" data-v="claude" ${env.ctts ? '' : 'disabled title="Disponível no Claude"'}>Voz do Claude</button></div></div>
        <div class="field"><label for="voice">Voz do navegador</label><select id="voice" ${voices.length ? '' : 'disabled'}>${voices.length ? voices.map(v => { const g = Engine.voiceGender(v); return `<option value="${esc(v.voiceURI)}" ${cur && cur.voiceURI === v.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)}${g ? g === 'm' ? ' · masculina' : ' · feminina' : ''})</option>`; }).join('') : '<option>Nenhuma voz instalada para este idioma</option>'}</select>${LG().approx ? '<span class="hint">Guarani usa uma voz em espanhol como aproximação.</span>' : ''}${voices.length && LG().vg && !voices.some(v => Engine.voiceGender(v) === LG().vg) ? `<span class="hint">Este aparelho não tem voz ${LG().vg === 'm' ? 'masculina' : 'feminina'} para ${esc(LG().name.toLowerCase())}; a voz foi ajustada no tom. No Windows, instale vozes em Configurações › Hora e idioma › Fala; no celular, nas configurações de texto para fala.</span>` : ''}${S.voices[S.lang] ? `<button class="linkish small" data-act="voice-auto" style="margin-top:4px">Voltar à voz padrão do professor</button>` : ''}</div>
        <div class="row"><button class="btn" data-act="say-greet">${icon('play')}Testar voz</button></div></section>
      <section class="card form"><div><h2>Acessibilidade</h2><p class="muted small" style="margin-top:4px">Complementa o perfil escolhido.</p></div>
        <div>${sw('dys', 'Fonte para dislexia', 'Lexend, espaçamento ampliado e fundo creme')}${sw('hc', 'Alto contraste', 'Bordas e textos secundários mais fortes')}${sw('rm', 'Reduzir movimento', 'Desliga animações e confete')}</div>
        <div class="field"><span class="lbl">Tamanho do texto</span><div class="seg" role="group">${[[1, '100%'], [1.12, '112%'], [1.25, '125%']].map(([v, t]) => `<button aria-pressed="${S.a11y.fs === v}" data-act="set-fs" data-v="${v}">${t}</button>`).join('')}</div></div>
        <div class="field"><label for="uname">Como devo te chamar?</label><input type="text" id="uname" value="${esc(S.name)}" placeholder="Seu nome (opcional)" autocomplete="given-name"></div></section>
      <section class="card form adv"><div><h2>Professor ao vivo de ${esc(LG().name.toLowerCase())}</h2><p class="muted small" style="margin-top:4px">Usado no estúdio, modo professor real.</p></div>
        <div class="field"><label for="lv-name">Nome do professor</label><input type="text" id="lv-name" value="${esc(S.live[lang]?.name || '')}" placeholder="${esc(liveName())}"></div>
        <div class="field"><label for="lv-link">Link da sala de vídeo</label><input type="url" id="lv-link" value="${esc(S.live[lang]?.link || '')}" placeholder="${esc(liveLink())}"><span class="hint">Aceita qualquer link https (Meet, Zoom, Teams, Jitsi). Vazio usa uma sala Jitsi do curso.</span></div>
        <div class="field"><label for="turma">Código da turma</label><input type="text" id="turma" value="${esc(S.turma)}" placeholder="${esc(classCode())}" autocomplete="off" maxlength="24"><span class="hint">Professor e alunos usam o mesmo código para entrar na mesma sala de vídeo e no mesmo chat.</span></div>
        <div class="field"><span class="lbl">Neste aparelho eu sou</span><div class="seg" role="group"><button aria-pressed="${S.role === 'aluno'}" data-act="set-role" data-v="aluno">Aluno</button><button aria-pressed="${S.role === 'professor'}" data-act="set-role" data-v="professor">Professor(a)</button></div><span class="hint">Mensagens de professores chegam aos alunos com o botão “Praticar esta frase”.</span></div></section>
      <section class="card form adv"><div><h2>Ambiente detectado</h2><p class="muted small" style="margin-top:4px">O que este navegador oferece ao curso agora.</p></div>
        <div class="envlist" id="envlist">${envHTML()}</div></section>
      <section class="card form adv"><div><h2>Dados</h2><p class="muted small" style="margin-top:4px">Progresso guardado ${Store.mode === 'conta Claude' ? 'na sua conta do Claude (privado) e neste navegador' : Store.mode === 'navegador' ? 'neste navegador' : 'só nesta sessão'}.</p></div>
        <div class="row"><button class="btn" data-act="export">${icon('copy')}Copiar progresso (JSON)</button><button class="btn" data-act="onb-open">${icon('refresh')}Refazer configuração inicial</button></div>
        <div class="field"><label for="imp">Importar progresso</label><textarea id="imp" placeholder='Cole aqui o JSON copiado em outro aparelho'></textarea><div class="row"><button class="btn" data-act="import">${icon('upload')}Importar</button></div></div>
        <div class="row"><button class="btn" data-act="reset-lang" style="color:var(--bad)">Zerar ${esc(LG().name.toLowerCase())}</button><button class="btn" data-act="reset-all" style="color:var(--bad)">Zerar tudo</button></div></section>
      <section class="card form"><div><h2>Sobre o método PNHAL</h2><p class="muted small" style="margin-top:4px">Walk n' Talk aplica o Protocolo Neuro-Híbrido de Aquisição Linguística.</p></div>
        <ol class="small stack" style="margin:0;padding-left:20px"><li><b>Rota e voz IA:</b> missões orais por objetivo; cada palavra é medida e o que fica abaixo de 78% vira rota de reforço.</li><li><b>Onda e reforço:</b> laboratório que compara a onda esperada com a realizada, com treino perceptivo de pares mínimos e dicas articulatórias para quem fala português. Meta: 85%.</li><li><b>Estúdio híbrido:</b> conversa sem filtro afetivo com o professor 3D e consolidação ao vivo com o professor humano, que recebe a telemetria fonética.</li></ol>
        <p class="tiny muted">As notas medem inteligibilidade pelo reconhecimento de fala do navegador e, quando há microfone bruto, ritmo, fluência e tons. São um guia de treino, não uma certificação.</p></section>
    </div>`;
  }
  function envHTML() {
    const e = Engine.env, yes = t => `<span style="color:var(--ok);font-weight:650">${t}</span>`, no = t => `<span class="muted">${t}</span>`;
    const stt = e.artifact ? (e.dictation ? yes('ditado do Claude') : no('indisponível nesta visualização')) : (e.webSTT && !e.sttBlocked ? yes('Web Speech do navegador') : no('indisponível (use Chrome ou Edge)'));
    return [['Reconhecimento de fala', stt], ['Microfone bruto (onda e tons)', e.artifact ? no('bloqueado na página do Claude; use “Enviar áudio”') : e.mic && !e.micBlocked ? yes('disponível') : no('sem permissão')],
      ['Vozes nativas', Engine.voicesFor(S.lang).length ? yes(`${Engine.voicesFor(S.lang).length} para ${LG().name.toLowerCase()}`) : (e.ctts ? yes('voz do Claude') : no('nenhuma instalada'))],
      ['Servidor Walk n\' Talk', e.backend ? yes('conectado') : no(e.artifact ? 'não se aplica no Claude' : 'não encontrado')],
      ['Recursos de IA', e.sample ? yes('Claude nesta página') : e.backend?.ai ? yes('Claude via servidor') : no('indisponível')],
      ['Voz ao vivo com IA (Agora)', e.backend?.voiceAgent ? yes(e.backend.azure ? 'vozes neurais nativas' : 'ativa') : no('só na versão hospedada')],
      ['Sala de vídeo (Agora)', e.backend?.agora ? yes('ativa') : no('só na versão hospedada')],
      ['Chat da turma', e.room ? yes('Claude') : e.backend ? yes('servidor') : no('indisponível')],
      ['Professor 3D (WebGL)', Avatar.available() ? yes('ativo') : no('imagem estática')], ['Onde o progresso fica', yes(Store.mode)]]
      .map(([a, b]) => `<div><span>${a}</span>${b}</div>`).join('');
  }
  function refreshEnv() { const el = $('#envlist'); if (el) el.innerHTML = envHTML(); }

  // ---------------------------------------------------------------- onboarding
  let onbStep = 0;
  function openOnb() { onbStep = 0; renderOnb(); const d = $('#dlg-onb'); if (!d.open) d.showModal(); $('#onb-title').focus(); }
  function renderOnb() {
    const titles = ['Qual idioma vamos dominar?', 'Qual é o seu objetivo principal?', 'Como o seu cérebro aprende melhor?', 'Como prefere praticar?'];
    const subs = ['Cada idioma tem um professor 3D em mosaico. Você pode trocar quando quiser.', 'A rota de missões orais e o vocabulário seguem este objetivo.', 'Adaptação neuropsicopedagógica. Dá para mudar em Ajustes.', 'Escolha o modo das sessões e quanto tempo por dia.'];
    $('#onb-title').textContent = titles[onbStep]; $('#onb-sub').textContent = subs[onbStep];
    $$('#onb-steps i').forEach((i, k) => i.classList.toggle('on', k <= onbStep));
    $('#onb-back').style.visibility = onbStep ? 'visible' : 'hidden';
    $('#onb-next').innerHTML = onbStep === 3 ? `Começar${icon('check')}` : `Continuar${icon('next')}`;
    const b = $('#onb-body');
    if (onbStep === 0) b.innerHTML = `<div class="tgrid" role="radiogroup" aria-label="Idioma">${teacherCards('onb-lang')}</div>`;
    if (onbStep === 1) b.innerHTML = `<div class="opts" role="radiogroup" aria-label="Objetivo">${GKEYS.map(g => `<button class="opt" role="radio" aria-checked="${L().goal === g}" data-act="onb-goal" data-v="${g}"><span class="ic">${icon(GOAL_ICON[g])}</span><span><b>${GOALS[g].label}</b><span>${GOALS[g].desc}</span></span></button>`).join('')}</div>`;
    if (onbStep === 2) b.innerHTML = `<div class="opts" role="radiogroup" aria-label="Perfil">${Object.entries(PROFILES).map(([k, o]) => `<button class="opt" role="radio" aria-checked="${S.profile === k}" data-act="onb-profile" data-v="${k}"><span class="ic">${icon(o.icon)}</span><span><b>${o.label}</b><span>${o.desc}</span></span></button>`).join('')}</div>`;
    if (onbStep === 3) b.innerHTML = `<div class="opts" role="radiogroup" aria-label="Método">${Object.entries(MODES).map(([k, o]) => `<button class="opt" role="radio" aria-checked="${S.mode === k}" data-act="onb-mode" data-v="${k}"><span class="ic">${icon(o.icon)}</span><span><b>${o.label}</b><span>${o.desc}</span></span></button>`).join('')}</div>
      <div class="field" style="margin-top:16px"><span class="lbl">Meta diária</span><div class="seg" role="group" aria-label="Meta diária">${[5, 10, 15, 20].map(m => `<button aria-pressed="${S.daily === m}" data-act="onb-daily" data-v="${m}">${m} min</button>`).join('')}</div></div>
      <div class="field" style="margin-top:16px"><span class="lbl">Interface</span><div class="seg" role="group" aria-label="Interface"><button aria-pressed="${simple()}" data-act="onb-ui" data-v="simple">Simples (recomendada)</button><button aria-pressed="${!simple()}" data-act="onb-ui" data-v="advanced">Completa</button></div><span class="hint">Dá para trocar a qualquer momento no botão Avançado.</span></div>`;
  }
  function teacherCards(act = 'set-lang') {
    return LKEYS.map(k => `<button class="tcard" role="radio" aria-checked="${S.lang === k}" data-act="${act}" data-l="${k}" style="--tc:${LANGS[k].accent}"><span class="face" style="${faceStyle(k)}"></span><b>${LANGS[k].name}</b><span lang="${LANGS[k].bcp}">${esc(LANGS[k].native)}</span><span>${esc(TEACHERS[k].name)} · ${esc(TEACHERS[k].mat.toLowerCase())}</span></button>`).join('');
  }
  function finishOnb() {
    S.onboarded = true;
    if (S.profile === 'dyslexia') S.rate = Math.min(S.rate, .85);
    if (S.profile === 'adhd' && S.daily > 10) S.daily = 5;
    L().cur = { g: L().goal, i: 0 };
    save(); $('#dlg-onb').close(); applyAll(); go('hoje');
    toast(`Rota de ${GOALS[L().goal].label.toLowerCase()} pronta com ${T().name}`);
    setTimeout(() => startTour('hoje', true), 900);
  }

  // ---------------------------------------------------------------- paleta de comandos
  let palItems = [], palSel = 0;
  function commands() {
    const c = [], lang = S.lang;
    VIEWS.forEach(v => c.push({ l: `Ir para ${$('#v-' + v).dataset.title}`, h: 'Tela', run: () => go(v) }));
    LKEYS.forEach(k => c.push({ l: `${LANGS[k].name} com ${TEACHERS[k].name}`, h: 'Idioma', run: () => setLang(k) }));
    GKEYS.forEach(g => ROUTES[lang][g].forEach((st, i) => c.push({ l: `${st.t}: ${st.s}`, h: GOALS[g].short, run: () => { L().goal = g; L().cur = { g, i }; lastEval = null; save(); go('rota'); render('rota'); mountAvatar(); } })));
    Object.entries(PHONEMES[lang]).forEach(([k, p]) => c.push({ l: `/${p.ipa}/ ${p.name}`, h: 'Laboratório', run: () => openPh(k) }));
    c.push({ l: 'Ouvir a saudação do professor', h: 'Ação', run: () => say(LG().greet, { py: LG().greetPy }) });
    c.push({ l: 'Copiar relatório fonético', h: 'Ação', run: copyReport });
    c.push({ l: 'Refazer configuração inicial', h: 'Ação', run: openOnb });
    c.push({ l: 'Atalhos de teclado', h: 'Ajuda', run: () => $('#dlg-keys').showModal() });
    return c;
  }
  const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function openPal() { const d = $('#dlg-pal'); $('#pal-in').value = ''; filterPal(); d.showModal(); $('#pal-in').focus(); }
  function filterPal() {
    const q = fold($('#pal-in').value.trim()).split(/\s+/).filter(Boolean);
    palItems = commands().filter(c => q.every(w => fold(c.l + ' ' + c.h).includes(w))).slice(0, 40); palSel = 0; drawPal();
  }
  function drawPal() {
    $('#pal-list').innerHTML = palItems.length ? palItems.map((c, i) => `<li role="option" id="pal-${i}" aria-selected="${i === palSel}" data-i="${i}">${esc(c.l)}<small>${esc(c.h)}</small></li>`).join('') : '<li aria-disabled="true" class="muted">Nada encontrado</li>';
    $('#pal-in').setAttribute('aria-activedescendant', palItems.length ? 'pal-' + palSel : '');
    $('#pal-' + palSel)?.scrollIntoView({ block: 'nearest' });
  }
  function runPal(i) { const c = palItems[i]; if (!c) return; $('#dlg-pal').close(); c.run(); }

  // ---------------------------------------------------------------- ações
  function openPh(k) { labSel[S.lang] = k; labEval = null; go('laboratorio'); if (view === 'laboratorio') { renderLab(); } }
  async function copyReport() { try { await navigator.clipboard.writeText(report()); toast('Relatório copiado. Cole no chat da aula.'); } catch (e) { toast('Não consegui copiar. Abra a prévia e copie manualmente.'); } }
  function closeDialogs() { $$('dialog[open]').forEach(d => d.close()); }
  function selectStage(g, i) { reviewing = false; const l = L(); l.goal = g; l.cur = { g, i }; lastEval = null; save(); renderRota(); mountAvatar(); }
  function step(d) { const c = currentStage(); if (c.ph) return; const n = ROUTES[S.lang][c.g].length; const i = c.i + d; if (i < 0) return; if (i >= n) { const gi = GKEYS.indexOf(c.g); const ng = GKEYS[(gi + 1) % GKEYS.length]; toast(`Próximo objetivo: ${GOALS[ng].label}`); return selectStage(ng, 0); } selectStage(c.g, i); }
  const ACTS = {
    'lang-picker': () => { $('#lang-grid').innerHTML = teacherCards(); $('#dlg-lang').showModal(); $('#lang-title').focus(); },
    'set-lang': el => setLang(el.dataset.l),
    'close': () => closeDialogs(),
    'palette': () => openPal(),
    'say-greet': () => say(LG().greet, { py: LG().greetPy }),
    'plan-oral': () => { reviewing = false; const n = nextStage(); L().goal = n.g; L().cur = { g: n.g, i: n.i }; lastEval = null; save(); go('rota'); },
    'plan-lab': () => { const w = weakList()[0]; if (w) labSel[S.lang] = w.k; go('laboratorio'); },
    'plan-studio': () => { S.studioTab = S.mode === 'teacher' ? 'live' : 'avatar'; save(); go('estudio'); },
    'review': () => {
      const d = dueReviews()[0];
      if (!d) { reviewing = false; toast('Nenhuma revisão pendente agora'); if (view !== 'hoje') go('hoje'); return; }
      reviewing = true; if (d.ai) L().cur = { ai: d.ai }; else { L().goal = d.g; L().cur = { g: d.g, i: d.i }; }
      lastEval = null; save(); if (view === 'rota') { renderRota(); mountAvatar(); window.scrollTo(0, 0); } else go('rota');
    },
    'task-item': el => { const lang = el.dataset.l, [g, i] = el.dataset.k.split('.'); if (!ROUTES[lang]?.[g]?.[+i]) return; reviewing = false; if (lang !== S.lang) setLang(lang); const l = L(); l.goal = g; l.cur = { g, i: +i }; lastEval = null; save(); go('rota'); if (view === 'rota') { renderRota(); mountAvatar(); } },
    'set-goal': el => { reviewing = false; const g = el.dataset.g; L().goal = g; L().cur = { g, i: 0 }; lastEval = null; save(); if (view !== 'rota') go('rota'); else { renderRota(); mountAvatar(); } },
    'pick-stage': el => selectStage(el.dataset.g, +el.dataset.i),
    'pick-ai': el => { reviewing = false; L().cur = { ai: el.dataset.id }; lastEval = null; save(); renderRota(); mountAvatar(); },
    'ai-missions': el => aiMissions(el),
    'ai-explain': () => aiExplain(),
    'ai-practice': () => { if (!pendingAI) return; const l = L(); const st = pendingAI; pendingAI = null; l.ai.push(st); if (l.ai.length > 15) l.ai.shift(); l.cur = { ai: st.id }; lastEval = null; save(); renderRota(); mountAvatar(); toast('Frase da IA adicionada às suas missões'); },
    'ai-drill': el => aiDrill(el),
    'drill-reset': () => { delete L().drills[labSel[S.lang]]; labEval = null; save(); renderLab(); },
    'ai-plan': el => aiLessonPlan(el),
    'copy-plan': async () => { try { await navigator.clipboard.writeText(planText); toast('Plano copiado'); } catch (e) { toast('Não consegui copiar.'); } },
    'call-start': () => startCall(),
    'call-stop': () => call?.stop(),
    'call-mute': () => { callMuted = !callMuted; call?.setMuted(callMuted); renderCallCtrl(); },
    'room-join': async () => { if (await avConsent()) ensureLive().join(liveChannel()); },
    'room-leave': () => live?.leave(),
    'room-mic': () => { live?.toggleMic(); renderTiles(); },
    'room-cam': () => { live?.toggleCam(); renderTiles(); },
    'room-screen': async () => { try { await live?.toggleScreen(); } catch (e) { toast('Compartilhamento de tela cancelado ou bloqueado pelo navegador.'); } renderTiles(); },
    'pick-ph': el => { reviewing = false; L().cur = { ph: el.dataset.k }; lastEval = null; save(); renderRota(); mountAvatar(); },
    'prev-stage': () => step(-1), 'next-stage': () => step(1),
    'toggle-tr': () => { S.hideTr = !S.hideTr; save(); const tr = $('.tr'); tr?.classList.toggle('hid', S.hideTr); const b = $('[data-act=toggle-tr]'); if (b) { b.textContent = S.hideTr ? 'Mostrar tradução' : 'Ocultar tradução'; b.setAttribute('aria-pressed', S.hideTr); } },
    'play-model': () => { const s = currentStage().stage; say(s.s, { py: s.py }); },
    'play-slow': () => { const s = currentStage().stage; say(s.s, { py: s.py, rate: .75 }); },
    'play-prompt': () => { const s = currentStage().stage; if (s.a) say(s.a); },
    'shadow': async () => { const s = currentStage().stage; await say(s.s, { py: s.py }); if (view !== 'rota' || recSess) return; if (!Engine.env.artifact && (Engine.env.webSTT || Engine.env.mic)) startRec('practice'); else { toast('Sua vez: toque no microfone e repita'); $('#mic')?.focus(); } },
    'say-tok': el => say(el.dataset.w, { py: el.dataset.py }),
    'say-word': el => say(el.dataset.w),
    'say-text': el => say(el.dataset.x),
    'rec': () => startRec('practice'),
    'rec-again': () => startRec('practice'),
    'play-mine': () => { const u = lastEval?.ev?.audio?.blobUrl; if (u) new Audio(u).play().catch(() => { }); },
    'self': el => { const v = +el.dataset.v, ctx = el.dataset.ctx; const cur = ctx === 'lab' ? { stage: adaptiveStage(labSel[S.lang]), ph: labSel[S.lang] } : currentStage(); const ph = {}; cur.stage.ph.split('|').forEach(p => ph[p.split(':')[0]] = v); commit(cur, { overall: v, per: [], heard: '', ph, self: true }, ctx); },
    'open-ph': el => openPh(el.dataset.k),
    'lab-ph': el => { labSel[S.lang] = el.dataset.k; labEval = null; renderLab(); },
    'lab-play': () => { const s = adaptiveStage(labSel[S.lang]); say(s.s, { py: s.py }); },
    'lab-slow': () => { const s = adaptiveStage(labSel[S.lang]); say(s.s, { py: s.py, rate: .7 }); },
    'lab-rec': () => { if (recSess) return recSess.stop(); const btn = $('#lab-mic'); startRec('lab'); if (recSess && btn) { btn.setAttribute('aria-pressed', 'true'); btn.innerHTML = icon('stop'); recSess.result.then(() => { const b = $('#lab-mic'); if (b) { b.setAttribute('aria-pressed', 'false'); b.innerHTML = icon('mic'); } }); } },
    'perc-play': () => percPlay(), 'perc-pick': el => percPick(+el.dataset.i, el), 'perc-reset': () => { perc = null; renderLab(); },
    'studio-tab': el => { if (call && call.state !== 'idle') call.stop(); S.studioTab = el.dataset.t; save(); renderEstudio(); mountAvatar(); if (S.studioTab === 'live') joinRoom(); },
    'studio-mode': el => { if (el.dataset.m === S.studioMode) return; if (call && call.state !== 'idle') call.stop(); S.studioMode = el.dataset.m; L().conv = []; save(); renderEstudio(); mountAvatar(); },
    'studio-start': () => studioStart(),
    'rec-studio': () => startRec('studio'),
    'st-repeat': () => { const m = [...L().conv].reverse().find(x => x.w === 't'); if (m) say(m.x, { py: m.py }); else say(LG().greet, { py: LG().greetPy }); },
    'st-slow': () => { const m = [...L().conv].reverse().find(x => x.w === 't'); if (m) say(m.x, { py: m.py, rate: .7 }); },
    'copy-report': () => copyReport(),
    'practice-text': el => { const x = el.dataset.x; S.studioTab = 'avatar'; toast('Frase do professor carregada no estúdio'); pushConv({ w: 't', x, hint: x, p: 'Frase enviada pelo professor' }); renderEstudio(); mountAvatar(); say(x); },
    'set-profile': el => { S.profile = el.dataset.v; if (S.profile === 'dyslexia') S.rate = Math.min(S.rate, .85); save(); applyAll(); },
    'set-mode': el => { S.mode = el.dataset.v; save(); renderAjustes(); },
    'set-daily': el => { S.daily = +el.dataset.v; save(); renderAjustes(); renderRailGoal(); },
    'set-engine': el => { S.engine = el.dataset.v; save(); renderAjustes(); },
    'set-fs': el => { S.a11y.fs = +el.dataset.v; save(); applyAll(); },
    'set-role': el => { S.role = el.dataset.v; save(); renderAjustes(); if (room) room.presence({ role: S.role, name: S.name || myName }); },
    'a11y': el => { const k = el.dataset.k; S.a11y[k] = !S.a11y[k]; save(); applyAll(); },
    'export': async () => { try { await navigator.clipboard.writeText(JSON.stringify(S)); toast('Progresso copiado. Cole em Importar no outro aparelho.'); } catch (e) { toast('Não consegui copiar.'); } },
    'import': () => { try { const j = JSON.parse($('#imp').value); if (!j || typeof j !== 'object' || !j.langs) throw 0; S = merge(DEF(), j); save(); applyAll(); toast('Progresso importado'); } catch (e) { toast('JSON inválido'); } },
    'reset-lang': el => { if (el.dataset.c !== '1') { el.dataset.c = '1'; el.textContent = 'Confirmar: zerar ' + LG().name.toLowerCase(); return; } delete S.langs[S.lang]; L(); lastEval = null; save(); applyAll(); toast('Progresso do idioma zerado'); },
    'reset-all': el => { if (el.dataset.c !== '1') { el.dataset.c = '1'; el.textContent = 'Confirmar: zerar tudo'; return; } const keep = { room: S.room }; S = merge(DEF(), keep); save(); applyAll(); openOnb(); },
    'onb-open': () => openOnb(),
    'onb-lang': el => { S.lang = el.dataset.l; L(); applyAll(); renderOnb(); },
    'onb-goal': el => { L().goal = el.dataset.v; renderOnb(); },
    'onb-profile': el => { S.profile = el.dataset.v; applyAll(); renderOnb(); },
    'onb-mode': el => { S.mode = el.dataset.v; renderOnb(); },
    'onb-daily': el => { S.daily = +el.dataset.v; renderOnb(); },
    'onb-ui': el => { S.ui = el.dataset.v; applyAll(); renderOnb(); },
    'toggle-ui': () => { S.ui = simple() ? 'advanced' : 'simple'; save(); applyAll(); toast(simple() ? 'Modo simples: só o essencial' : 'Modo avançado: todas as funções'); },
    'set-ui': el => { S.ui = el.dataset.v; save(); applyAll(); },
    'tour': () => { Help.close(); startTour(view); },
    'tour-reset': () => { S.tours = {}; save(); startTour(view); },
    'help': el => { const h = HELP[el.dataset.k]; if (h) Help.open(el, h[0], h[1]); },
    'account': () => { closeDialogs(); openAccount(); },
    'acc-tab': el => { accTab = el.dataset.t; renderAccount(); },
    'oauth-go': el => {
      const reg = accTab === 'reg';
      if (reg && !$('#acc-terms')?.checked) { renderAccount('Marque o aceite do termo de uso para criar a conta.'); $('#acc-terms')?.focus(); return; }
      const q = new URLSearchParams({ terms: reg ? '1' : '0', turma: ($('#acc-turma')?.value || S.turma || '').trim() });
      save(); location.href = `${AgoraLink.base()}/api/auth/oauth/${el.dataset.p}/start?${q}`;
    },
    'acc-logout': async () => { try { await AgoraLink.call('POST', '/api/auth/logout'); } catch (e) { } Store.user = null; if (Engine.env.backend) Engine.env.backend.user = null; tasks = []; renderAccBtn(); renderAccount(); refreshEnv(); if (view === 'hoje') { render('hoje'); mountAvatar(); } if (view === 'estudio' && S.studioTab === 'live') { leaveRoom(); joinRoom(); } toast('Você saiu da conta. O progresso continua neste aparelho.'); },
    'go-ajustes': () => { closeDialogs(); go('ajustes'); },
    'voice-auto': () => { delete S.voices[S.lang]; if (S.pitch) delete S.pitch[S.lang]; save(); render('ajustes'); say(LG().greet, { py: LG().greetPy }); },
    'terms-open': el => openTerms(el.dataset.m || 'read'),
    'terms-close': () => $('#dlg-terms').close(),
    'terms-accept': el => acceptTerms(el.dataset.m),
    'rem-toggle': el => setReminder(el.getAttribute('aria-checked') !== 'true'),
    'rem-test': async () => { try { const r = await AgoraLink.call('POST', '/api/me/reminder/test'); toast(r.sent ? 'Notificação de teste enviada' : 'Não consegui entregar. Desative e ative de novo.'); } catch (e) { toast(e.message); } },
    'install': async () => { if (await PWA.install()) toast('App instalado'); renderAjustes(); },
    'update-app': () => PWA.update(),
    'onb-back': () => { if (onbStep) { onbStep--; renderOnb(); } },
    'onb-next': () => { if (onbStep < 3) { onbStep++; renderOnb(); $('#onb-body').scrollTop = 0; $('#onb-title').focus(); } else finishOnb(); },
    'onb-skip': () => finishOnb()
  };

  // ---------------------------------------------------------------- eventos globais
  function bind() {
    document.addEventListener('pointerdown', e => { const b = e.target.closest('.b3d'); if (b && !S.a11y.rm) { b.classList.remove('squash'); void b.offsetWidth; b.classList.add('squash'); setTimeout(() => b.classList.remove('squash'), 160); } }, { passive: true });
    document.addEventListener('click', e => {
      const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
      const f = ACTS[el.dataset.act]; if (f) { e.preventDefault(); f(el, e); }
    });
    $('#pal-list').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) runPal(+li.dataset.i); });
    $('#pal-in').addEventListener('input', filterPal);
    $('#pal-in').addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { palSel = Math.min(palItems.length - 1, palSel + 1); drawPal(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { palSel = Math.max(0, palSel - 1); drawPal(); e.preventDefault(); }
      else if (e.key === 'Enter') { runPal(palSel); e.preventDefault(); }
    });
    $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d && d.id !== 'dlg-onb') d.close(); }));
    $('#dlg-onb').addEventListener('cancel', e => { if (!S.onboarded) e.preventDefault(); });
    document.addEventListener('submit', e => {
      const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
      if (f.dataset.form === 'studio') { const i = $('#st-in'); const t = i.value.trim(); i.value = ''; studioText(t); }
      if (f.dataset.form === 'room') { const i = $('#room-in'); const t = i.value.trim(); i.value = ''; roomSend(t); }
      if (/^acc-/.test(f.dataset.form)) accSubmit(f.dataset.form);
    });
    document.addEventListener('input', e => {
      if (e.target.id === 'pitch') { (S.pitch ||= {})[S.lang] = +e.target.value; const p = +e.target.value; $('#pitch-v').textContent = `${p < .9 ? 'grave' : p > 1.1 ? 'agudo' : 'natural'} (${p.toFixed(2).replace('.', ',')})`; save(); }
      if (e.target.id === 'rate') { S.rate = +e.target.value; $('#rate-v').textContent = S.rate.toFixed(2).replace('.', ',') + '×'; save(); }
      if (e.target.id === 'uname') { S.name = e.target.value.slice(0, 40); save(); }
      if (e.target.id === 'turma') { S.turma = e.target.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24); save(); if (room || chat) leaveRoom(); }
      if (e.target.id === 'lv-name' || e.target.id === 'lv-link') { const lv = S.live[S.lang] ||= {}; lv.name = $('#lv-name').value.slice(0, 60); lv.link = $('#lv-link').value.trim().slice(0, 300); save(); }
    });
    document.addEventListener('change', async e => {
      if (e.target.id === 'pitch') say(LG().greet, { py: LG().greetPy });
      if (e.target.id === 'voice') { S.voices[S.lang] = e.target.value; save(); say(LG().greet, { py: LG().greetPy }); }
      if (e.target.id === 'rem-hour' && Store.user?.reminder?.on) { try { const r = await AgoraLink.call('PUT', '/api/me/reminder', { hour: +e.target.value, tz: new Date().getTimezoneOffset() }); Store.user = r.user; toast(`Lembrete às ${e.target.value}h`); renderAccount(); } catch (err) { toast(err.message); } }
      if (e.target.id === 'lab-file' && e.target.files[0]) {
        toast('Analisando o áudio…');
        try {
          const audio = await Engine.analyzeFile(e.target.files[0]);
          if (!audio || audio.silent) { toast('Não encontrei voz nesse arquivo.'); return; }
          const st = adaptiveStage(labSel[S.lang]); const ev = Engine.evaluate(st, S.lang, { text: st.s, alts: [{ text: st.s, conf: 0 }], audio });
          ev.overall = ev.prosody != null ? Math.round(ev.toneAvg != null ? (ev.toneAvg + ev.prosody) / 2 : ev.prosody) : ev.overall; ev.per = null; ev.heard = '';
          labEval = { k: labSel[S.lang], ev }; renderLab(); toast(`Onda analisada: ritmo ${ev.rhythm}% · fluência ${ev.fluency}%`);
        } catch (err) { toast('Formato de áudio não suportado.'); }
      }
    });
    document.addEventListener('keydown', e => {
      const typing = e.target.closest('input,textarea,select,[contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPal(); return; }
      if (typing || $$('dialog[open]').length || e.altKey || e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (gPending && Date.now() - gPending < 1200) { gPending = 0; const m = { h: 'hoje', r: 'rota', l: 'laboratorio', e: 'estudio', p: 'progresso', a: 'ajustes' }[k]; if (m) { go(m); e.preventDefault(); } return; }
      if (k === 'g') { gPending = Date.now(); return; }
      if (k === '/') { e.preventDefault(); openPal(); return; }
      if (e.key === '?') { $('#dlg-keys').showModal(); return; }
      if (view === 'rota') {
        if (k === ' ' && !e.target.closest('button,a')) { e.preventDefault(); ACTS['play-model'](); }
        else if (k === 'r') { e.preventDefault(); startRec('practice'); }
        else if (k === 's') ACTS['play-slow']();
        else if (k === 'n') step(1);
      } else if (view === 'laboratorio' && k === 'r') { e.preventDefault(); ACTS['lab-rec'](); }
      else if (view === 'estudio' && k === 'r' && S.studioTab === 'avatar') { e.preventDefault(); startRec('studio'); }
    });
    window.addEventListener('hashchange', route);
    // tempo ativo de prática
    let lastAct = Date.now();
    ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { lastAct = Date.now(); }, { passive: true }));
    setInterval(() => { if (!document.hidden && (Date.now() - lastAct < 45000 || Engine.listening())) { dayRec().sec += 15; renderRailGoal(); if (dayRec().sec % 60 === 0) save(); } }, 15000);
    Engine.onChange(() => { refreshEnv(); const v = $('#voice'); if (view === 'ajustes' && v && v.disabled && Engine.voicesFor(S.lang).length) renderAjustes(); });
  }

  // ---------------------------------------------------------------- boot
  function boot() {
    const saved = Store.load(); if (saved) S = merge(DEF(), saved);
    L(); todayFlags();
    $('#kbd-k').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
    const oh = /(^|&)(login|erro)=/.test(location.hash.slice(1)) ? new URLSearchParams(location.hash.slice(1)) : null;
    if (oh) history.replaceState(null, '', location.pathname + location.search);
    bind(); applyAll(); route(); booted = true;
    if (!S.onboarded) openOnb();
    requestAnimationFrame(() => ensureAvatar());
    if (!Engine.env.artifact) AgoraLink.config().then(async c => {
      if (!c) return; Engine.env.backend = c; Store.user = c.user || null;
      if (oh?.get('login')) { try { const r = await AgoraLink.call('POST', '/api/auth/oauth/claim', { code: oh.get('login') }); Store.user = r.user; c.user = r.user; toast(`Olá, ${(r.user.name || '').split(' ')[0]}! Você entrou na sua conta.`); } catch (e) { toast(e.message); } }
      else if (oh?.get('erro')) { const msg = oh.get('erro'); if (/termo|turma/i.test(msg)) accTab = 'reg'; openAccount(msg); }
      renderAccBtn(); refreshEnv();
      if (Store.user) { if (Store.user.turmas?.length && !S.turma) S.turma = Store.user.turmas[0]; Store.pull(); }
      loadSchoolContent().then(loadTasks);
      if (['hoje', 'rota', 'laboratorio', 'estudio'].includes(view)) { render(view); mountAvatar(); }
    });
    PWA.init({ onUpdate: () => { if ($('.update-bar')) return; const b = document.createElement('div'); b.className = 'update-bar'; b.setAttribute('role', 'status'); b.innerHTML = `<span>Nova versão do Walk n' Talk disponível</span><button class="btn sm pri" data-act="update-app">Atualizar</button>`; document.body.appendChild(b); }, onInstallable: () => { if (view === 'ajustes') renderAjustes(); } });
    if (S.onboarded) setTimeout(() => startTour(view, true), 1500);
    // ao voltar para o app (PWA em segundo plano), busca avisos, cotas e conteúdo novos
    let lastCfg = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Engine.env.artifact || Date.now() - lastCfg < 60e3) return;
      lastCfg = Date.now();
      refreshBackend().then(() => { loadSchoolContent().then(loadTasks); if (view === 'hoje') { render('hoje'); mountAvatar(); } if (Store.user) Store.pull(); }).catch(() => { });
    });
    setTimeout(() => Engine.initCaps().then(() => { Store.attach(); refreshEnv(); if (view === 'estudio' || view === 'rota') render(view), mountAvatar(); }), 0);
  }
  return { boot, toast, applyAll, refreshEnv };
})();
App.boot();
window.__pnhal = { Engine, Avatar, App, get S() { return S; } };
