/* ==========================================================================
   Walk n' Talk · guia passo a passo, ajuda contextual e PWA
   - Tour: destaca um elemento por vez (spotlight), com cartão e seta apontando.
     Fecha ao tocar fora do destaque e do cartão, com Esc ou no X.
   - Help: balões de esclarecimento ancorados no botão "?", com seta; fecham ao
     tocar fora, com Esc ou ao rolar a página.
   - PWA: registra o service worker, avisa quando há versão nova e oferece instalar.
   ========================================================================== */
const Tour = (() => {
  let steps = [], i = 0, done = null, root = null, lastFocus = null, raf = 0, cur = null;
  const PAD = 8;
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function build() {
    root = el('div', 'tour'); root.setAttribute('aria-live', 'polite');
    const frames = ['t', 'r', 'b', 'l'].map(k => { const f = el('div', 'tour-frame'); f.dataset.k = k; f.addEventListener('pointerdown', e => { e.preventDefault(); end('fora'); }); return f; });
    const spot = el('div', 'tour-spot');
    const card = el('div', 'tour-card'); card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'false'); card.tabIndex = -1;
    card.addEventListener('click', e => { const b = e.target.closest('[data-tour]'); if (!b) return; const a = b.dataset.tour; if (a === 'next') next(); else if (a === 'prev') prev(); else end('fechar'); });
    root.append(...frames, spot, card); document.body.appendChild(root);
    root._f = frames; root._s = spot; root._c = card;
  }
  function target(st) { const t = typeof st.sel === 'function' ? st.sel() : document.querySelector(st.sel); return t && t.getClientRects().length ? t : null; }
  function render() {
    const st = steps[i]; const t = target(st);
    if (!t) { if (i < steps.length - 1) { i++; return render(); } return end('fim'); }
    cur = t;
    t.scrollIntoView({ block: 'center', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const c = root._c;
    c.innerHTML = `<div class="tour-arrow"></div><button class="tour-x" data-tour="end" aria-label="Fechar guia">×</button>
      <div class="tour-n">Passo ${i + 1} de ${steps.length}</div><h3 id="tour-h">${st.title}</h3><p>${st.text}</p>
      <div class="tour-dots" aria-hidden="true">${steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="tour-btns">${i ? '<button class="btn sm ghost" data-tour="prev">Voltar</button>' : '<button class="btn sm ghost" data-tour="end">Pular guia</button>'}<button class="btn sm pri" data-tour="next">${i === steps.length - 1 ? 'Concluir' : 'Próximo'}</button></div>`;
    c.setAttribute('aria-labelledby', 'tour-h');
    setTimeout(place, 60); setTimeout(place, 420);
    c.focus({ preventScroll: true });
  }
  function place() {
    if (!root || !cur) return;
    const r = cur.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const x = Math.max(4, r.left - PAD), y = Math.max(4, r.top - PAD), w = Math.min(W - 8, r.width + PAD * 2), h = Math.min(H - 8, r.height + PAD * 2);
    Object.assign(root._s.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    const [t, rt, b, l] = root._f;
    Object.assign(t.style, { left: 0, top: 0, width: W + 'px', height: y + 'px' });
    Object.assign(b.style, { left: 0, top: (y + h) + 'px', width: W + 'px', height: Math.max(0, H - y - h) + 'px' });
    Object.assign(l.style, { left: 0, top: y + 'px', width: x + 'px', height: h + 'px' });
    Object.assign(rt.style, { left: (x + w) + 'px', top: y + 'px', width: Math.max(0, W - x - w) + 'px', height: h + 'px' });
    const c = root._c, cw = Math.min(340, W - 24); c.style.width = cw + 'px';
    const ch = c.offsetHeight, gap = 16;
    let side = steps[i].place || 'auto';
    if (side === 'auto') side = H - (y + h) > ch + gap + 8 ? 'bottom' : y > ch + gap + 8 ? 'top' : W - (x + w) > cw + gap ? 'right' : x > cw + gap ? 'left' : 'bottom';
    let cx, cy;
    if (side === 'bottom' || side === 'top') { cx = Math.min(W - cw - 12, Math.max(12, x + w / 2 - cw / 2)); cy = side === 'bottom' ? y + h + gap : y - ch - gap; }
    else { cy = Math.min(H - ch - 12, Math.max(12, y + h / 2 - ch / 2)); cx = side === 'right' ? x + w + gap : x - cw - gap; }
    cy = Math.min(H - ch - 8, Math.max(8, cy));
    c.style.left = cx + 'px'; c.style.top = cy + 'px'; c.dataset.side = side;
    const a = c.querySelector('.tour-arrow');
    if (a) {
      if (side === 'bottom' || side === 'top') { a.style.left = Math.min(cw - 22, Math.max(12, x + w / 2 - cx - 8)) + 'px'; a.style.top = ''; }
      else { a.style.top = Math.min(ch - 22, Math.max(12, y + h / 2 - cy - 8)) + 'px'; a.style.left = ''; }
    }
  }
  const onMove = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
  function onKey(e) { if (!root) return; if (e.key === 'Escape') { e.preventDefault(); end('esc'); } else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); }
  function start(list, cb) {
    if (root) end('troca');
    steps = list.filter(Boolean); i = 0; done = cb || null; if (!steps.length) return;
    lastFocus = document.activeElement; build(); render();
    addEventListener('resize', onMove); addEventListener('scroll', onMove, true); document.addEventListener('keydown', onKey, true);
  }
  function next() { if (i < steps.length - 1) { i++; render(); } else end('fim'); }
  function prev() { if (i > 0) { i--; render(); } }
  function end(reason) {
    if (!root) return;
    removeEventListener('resize', onMove); removeEventListener('scroll', onMove, true); document.removeEventListener('keydown', onKey, true);
    root.remove(); root = null; cur = null;
    try { lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true }); } catch (e) { }
    const cb = done; done = null; cb && cb(reason);
  }
  return { start, end, active: () => !!root };
})();

const Help = (() => {
  let pop = null, anchor = null;
  function close() { if (!pop) return; pop.remove(); pop = null; anchor?.setAttribute('aria-expanded', 'false'); anchor = null; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key, true); removeEventListener('scroll', close, true); removeEventListener('resize', close); }
  function outside(e) { if (pop && !pop.contains(e.target) && e.target !== anchor && !anchor?.contains(e.target)) close(); }
  function key(e) { if (e.key === 'Escape') { e.preventDefault(); const a = anchor; close(); a?.focus(); } }
  function open(btn, title, html) {
    if (anchor === btn) return close();
    close(); anchor = btn; btn.setAttribute('aria-expanded', 'true');
    pop = document.createElement('div'); pop.className = 'help-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', title); pop.tabIndex = -1;
    pop.innerHTML = `<div class="help-arrow"></div><div class="row between" style="gap:8px"><b>${title}</b><button class="tour-x" aria-label="Fechar">×</button></div><div class="help-body">${html}</div>`;
    pop.querySelector('.tour-x').addEventListener('click', () => { const a = anchor; close(); a?.focus(); });
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(), W = innerWidth, H = innerHeight, pw = Math.min(300, W - 24); pop.style.width = pw + 'px';
    const ph = pop.offsetHeight, below = H - r.bottom > ph + 18 || r.top < ph + 18;
    const x = Math.min(W - pw - 12, Math.max(12, r.left + r.width / 2 - pw / 2));
    pop.style.left = x + 'px'; pop.style.top = (below ? r.bottom + 12 : r.top - ph - 12) + 'px'; pop.dataset.side = below ? 'bottom' : 'top';
    pop.querySelector('.help-arrow').style.left = Math.min(pw - 22, Math.max(10, r.left + r.width / 2 - x - 8)) + 'px';
    setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', key, true); addEventListener('scroll', close, true); addEventListener('resize', close); }, 0);
    pop.focus({ preventScroll: true });
  }
  return { open, close };
})();

const PWA = (() => {
  let deferred = null, waiting = null;
  function init(h) {
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; h.onInstallable?.(true); });
    addEventListener('appinstalled', () => { deferred = null; h.onInstallable?.(false); });
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || (window.claude && window.claude.use)) return;
    const base = (WNT_BASE || '') + '/';
    navigator.serviceWorker.register(base + 'sw.js', { scope: base }).then(reg => {
      const watch = w => { if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { waiting = w; h.onUpdate?.(); } }); };
      if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; h.onUpdate?.(); }
      reg.addEventListener('updatefound', () => watch(reg.installing));
      setInterval(() => reg.update().catch(() => { }), 30 * 60e3);
    }).catch(() => { });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  }
  function update() { waiting?.postMessage('skip'); }
  async function install() { if (!deferred) return false; deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; return r?.outcome === 'accepted'; }
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  return { init, update, install, standalone, canInstall: () => !!deferred };
})();
