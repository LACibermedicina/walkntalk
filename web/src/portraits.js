/* ==========================================================================
   PNHAL · Retratos procedurais em mosaico (texturas dos professores 3D)
   Pintados no mesmo layout facial da foto do Prof. Fábio, para que a malha,
   a mandíbula e o piscar do motor 3D funcionem para todos os professores.
   ========================================================================== */
const Portraits = (() => {
  const RW = 1526, RH = 1698, CX = 760, CY = 850, U = 460, OUT_W = 1024, OUT_H = 1139;
  const L = { eyeL: [560, 738], eyeR: [950, 738], eyeHW: 94, eyeHH: 34, mouth: [762, 1212], mouthHW: 192 };
  const HW = [[-1.86, 0], [-1.8, .3], [-1.72, .58], [-1.6, .8], [-1.4, .93], [-1.0, 1.03], [-.3, 1.03], [.1, 1.0], [.54, .93], [.98, .74], [1.3, .52], [1.39, .3], [1.43, 0]];
  const lt = (t, x) => { if (x <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, b] = t[i - 1], [c, d] = t[i]; return b + (d - b) * (x - a) / (c - a); } return t[t.length - 1][1]; };
  const hw = Y => lt(HW, Y);
  const P = (X, Y) => [CX + X * U, CY + Y * U];
  let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const shade = (c, f) => f >= 0 ? mixc(c, [255, 255, 255], f) : mixc(c, [0, 0, 0], -f);

  function headPath(ctx, grow = 0) {
    ctx.beginPath();
    for (let Y = -1.86; Y <= 1.43; Y += .02) { const [x, y] = P(hw(Y) + grow, Y); Y === -1.86 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    for (let Y = 1.43; Y >= -1.86; Y -= .02) { const [x, y] = P(-(hw(Y) + grow), Y); ctx.lineTo(x, y); }
    ctx.closePath();
  }
  function neckPath(ctx, nw) {
    ctx.beginPath();
    ctx.moveTo(CX - nw * U, CY + .8 * U); ctx.lineTo(CX - nw * U, CY + 1.5 * U);
    ctx.bezierCurveTo(CX - nw * U, CY + 1.62 * U, CX - (nw + .5) * U, CY + 1.62 * U, CX - 1.95 * U, CY + 1.86 * U);
    ctx.lineTo(CX + 1.95 * U, CY + 1.86 * U);
    ctx.bezierCurveTo(CX + (nw + .5) * U, CY + 1.62 * U, CX + nw * U, CY + 1.62 * U, CX + nw * U, CY + 1.5 * U);
    ctx.lineTo(CX + nw * U, CY + .8 * U); ctx.closePath();
  }
  function radial(ctx, x, y, r, c, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgb(c, a)); g.addColorStop(1, rgb(c, 0));
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function eyeAlmond(ctx, E, grow = 0) {
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const ex = -1 + i / 20, k = Math.sqrt(Math.max(0, 1 - ex * ex)); ctx[i ? 'lineTo' : 'moveTo'](E[0] + ex * (L.eyeHW + grow), E[1] - (L.eyeHH + grow) * k); }
    for (let i = 40; i >= 0; i--) { const ex = -1 + i / 20, k = Math.sqrt(Math.max(0, 1 - ex * ex)); ctx.lineTo(E[0] + ex * (L.eyeHW + grow), E[1] + (L.eyeHH * .85 + grow) * k); }
    ctx.closePath();
  }
  const lipLine = x => { const m = (x - L.mouth[0]) / L.mouthHW; return L.mouth[1] - 7 * m * m; };
  function lipsPath(ctx, part) {
    const [mx, my] = L.mouth, W = L.mouthHW;
    ctx.beginPath();
    if (part !== 'lower') {
      ctx.moveTo(mx - W, lipLine(mx - W));
      ctx.bezierCurveTo(mx - W * .7, my - 30, mx - W * .35, my - 44, mx - W * .1, my - 36);
      ctx.quadraticCurveTo(mx, my - 28, mx + W * .1, my - 36);
      ctx.bezierCurveTo(mx + W * .35, my - 44, mx + W * .7, my - 30, mx + W, lipLine(mx + W));
      for (let x = mx + W; x >= mx - W; x -= 8) ctx.lineTo(x, lipLine(x));
    }
    if (part !== 'upper') {
      if (part === 'lower') ctx.moveTo(mx - W, lipLine(mx - W));
      for (let x = mx - W; x <= mx + W; x += 8) ctx.lineTo(x, lipLine(x));
      ctx.bezierCurveTo(mx + W * .75, my + 34, mx + W * .35, my + 56, mx, my + 56);
      ctx.bezierCurveTo(mx - W * .35, my + 56, mx - W * .75, my + 34, mx - W, lipLine(mx - W));
    }
    ctx.closePath();
  }

  // ---------------------------------------------------------- cabelo
  function hairShapes(cfg) {
    const s = cfg.style, F = []; // F: [{path(ctx), layer:'back'|'front'}]
    const cap = (hairY, temple, sideTo, grow = .05, wav = 0) => ctx => {
      ctx.beginPath();
      const pts = [];
      for (let Y = -1.86; Y <= sideTo; Y += .02) pts.push(P(hw(Y) + grow + (wav ? Math.sin(Y * 22) * wav : 0), Y));
      ctx.moveTo(...P(0, -1.9));
      pts.forEach(p => ctx.lineTo(...p));
      ctx.lineTo(...P(temple + .02, sideTo));
      ctx.bezierCurveTo(...P(temple, temple > .8 ? -.2 : -.4), ...P(.75, hairY + .25), ...P(.5, hairY + .1));
      ctx.quadraticCurveTo(...P(.12, hairY - .02), ...P(0, hairY + .03));
      ctx.quadraticCurveTo(...P(-.12, hairY - .02), ...P(-.5, hairY + .1));
      ctx.bezierCurveTo(...P(-.75, hairY + .25), ...P(-temple, temple > .8 ? -.2 : -.4), ...P(-(temple + .02), sideTo));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(2 * CX - pts[i][0], pts[i][1]);
      ctx.closePath();
    };
    if (s === 'long-wavy') {
      F.push({ layer: 'back', path: ctx => { ctx.beginPath(); ctx.moveTo(...P(-1.1, -1.5)); for (let Y = -1.4; Y <= 2.0; Y += .05) ctx.lineTo(...P(-1.3 - .1 * Math.sin(Y * 7) - (Y > .8 ? (Y - .8) * .25 : 0), Y)); ctx.lineTo(...P(1.6, 2.0)); for (let Y = 2.0; Y >= -1.4; Y -= .05) ctx.lineTo(...P(1.3 + .1 * Math.sin(Y * 7 + 1) + (Y > .8 ? (Y - .8) * .25 : 0), Y)); ctx.closePath(); } });
      F.push({ layer: 'front', path: cap(-1.0, .96, .2, .1, .02) });
      F.push({ layer: 'front', path: ctx => { for (const sd of [-1, 1]) { ctx.moveTo(...P(sd * .93, -.5)); ctx.bezierCurveTo(...P(sd * 1.0, .2), ...P(sd * .96, .7), ...P(sd * 1.12, 1.25)); ctx.lineTo(...P(sd * 1.42, 1.3)); ctx.bezierCurveTo(...P(sd * 1.3, .6), ...P(sd * 1.25, -.2), ...P(sd * 1.1, -.6)); ctx.closePath(); } } });
    } else if (s === 'bob') {
      F.push({ layer: 'back', path: ctx => { ctx.beginPath(); ctx.moveTo(...P(-1.18, -1.0)); ctx.lineTo(...P(-1.2, 1.1)); ctx.quadraticCurveTo(...P(0, 1.3), ...P(1.2, 1.1)); ctx.lineTo(...P(1.18, -1.0)); ctx.closePath(); } });
      F.push({ layer: 'front', path: ctx => {
        ctx.beginPath(); ctx.moveTo(...P(0, -1.92));
        for (let Y = -1.86; Y <= 1.05; Y += .02) ctx.lineTo(...P((Y < -1.0 ? hw(Y) : Math.max(hw(Y), .99)) + .14, Y));
        ctx.quadraticCurveTo(...P(1.12, 1.16), ...P(.9, 1.08));
        ctx.bezierCurveTo(...P(.96, .5), ...P(.98, -.2), ...P(.9, -.55));
        ctx.bezierCurveTo(...P(.7, -.6), ...P(.3, -.72), ...P(-.1, -.95));
        ctx.bezierCurveTo(...P(-.45, -1.1), ...P(-.72, -.78), ...P(-.92, -.5));
        ctx.bezierCurveTo(...P(-.98, -.1), ...P(-.96, .5), ...P(-.9, 1.08));
        ctx.quadraticCurveTo(...P(-1.12, 1.16), ...P(-1.13, 1.05));
        for (let Y = 1.05; Y >= -1.86; Y -= .02) ctx.lineTo(...P(-((Y < -1.0 ? hw(Y) : Math.max(hw(Y), .99)) + .14), Y));
        ctx.closePath();
      } });
    } else if (s === 'bangs-long') {
      F.push({ layer: 'back', path: ctx => { ctx.beginPath(); ctx.moveTo(...P(-1.12, -1.0)); ctx.lineTo(...P(-1.22, 1.9)); ctx.lineTo(...P(1.22, 1.9)); ctx.lineTo(...P(1.12, -1.0)); ctx.closePath(); } });
      F.push({ layer: 'front', path: ctx => {
        ctx.beginPath(); ctx.moveTo(...P(0, -1.92));
        for (let Y = -1.86; Y <= 1.55; Y += .02) ctx.lineTo(...P((Y < -1.0 ? hw(Y) : Math.max(hw(Y), .98)) + .12, Y));
        ctx.lineTo(...P(.9, 1.55));
        ctx.bezierCurveTo(...P(.95, .8), ...P(.97, 0), ...P(.88, -.5));
        for (let X = .88; X >= -.88; X -= .04) ctx.lineTo(...P(X, -.53 + .025 * Math.sin(X * 40) + (Math.abs(X) > .7 ? (Math.abs(X) - .7) * .25 : 0)));
        ctx.bezierCurveTo(...P(-.97, 0), ...P(-.95, .8), ...P(-.9, 1.55));
        ctx.lineTo(...P(-1.1, 1.55));
        for (let Y = 1.55; Y >= -1.86; Y -= .02) ctx.lineTo(...P(-((Y < -1.0 ? hw(Y) : Math.max(hw(Y), .98)) + .12), Y));
        ctx.closePath();
      } });
    } else if (s === 'braids') {
      F.push({ layer: 'front', path: cap(-1.0, .92, -.05, .06) });
      F.push({ layer: 'front', braid: true, path: ctx => { ctx.beginPath(); for (const sd of [-1, 1]) { ctx.moveTo(...P(sd * .86, .1)); ctx.bezierCurveTo(...P(sd * .9, .7), ...P(sd * .82, 1.3), ...P(sd * .78, 1.95)); ctx.lineTo(...P(sd * 1.08, 1.95)); ctx.bezierCurveTo(...P(sd * 1.12, 1.3), ...P(sd * 1.15, .6), ...P(sd * 1.08, .05)); ctx.closePath(); } } });
    } else if (s === 'curly-short') {
      F.push({ layer: 'front', path: ctx => {
        ctx.beginPath(); ctx.moveTo(...P(0, -1.95));
        for (let Y = -1.86; Y <= -.25; Y += .02) ctx.lineTo(...P(hw(Y) + .07 + .035 * Math.sin(Y * 38), Y));
        ctx.lineTo(...P(.95, -.25));
        ctx.bezierCurveTo(...P(.93, -.6), ...P(.8, -.95), ...P(.55, -1.02));
        for (let X = .55; X >= -.55; X -= .05) ctx.lineTo(...P(X, -1.04 - .03 * Math.abs(Math.sin(X * 18)) + X * X * .08));
        ctx.bezierCurveTo(...P(-.8, -.95), ...P(-.93, -.6), ...P(-.95, -.25));
        for (let Y = -.25; Y >= -1.86; Y -= .02) ctx.lineTo(...P(-(hw(Y) + .07 + .035 * Math.sin(Y * 38)), Y));
        ctx.closePath();
      } });
    }
    return F;
  }

  // ---------------------------------------------------------- mosaico
  function tileFace(ctx, base, cfg, region) {
    const m = cfg.material, T = m.tilePx || 26, data = base.data, W = base.width;
    const sample = (x, y) => { const ix = Math.max(0, Math.min(W - 1, x | 0)), iy = Math.max(0, Math.min(base.height - 1, y | 0)), k = (iy * W + ix) * 4; return [data[k], data[k + 1], data[k + 2], data[k + 3]]; };
    const grout = hex(m.grout || '#2b2018');
    const rows = [];
    for (let y = -10; y < RH; y += T) rows.push(y);
    for (const y0 of rows) {
      const Y = (y0 + T / 2 - CY) / U;
      let half = Y < 1.0 ? Math.max(hw(Y), .9) * 1.25 : Y < 1.5 ? .95 : 2.3;
      const da = T / (half * U);
      const off = (Math.round(y0 / T) % 2) * da * .5;
      for (let a = -Math.PI / 2 - off; a < Math.PI / 2; a += da) {
        const x0 = CX + half * U * Math.sin(Math.max(-Math.PI / 2, a)), x1 = CX + half * U * Math.sin(Math.min(Math.PI / 2, a + da));
        if (x1 - x0 < 3) continue;
        const cx = (x0 + x1) / 2, cy = y0 + T / 2;
        if (region && !region(cx, cy)) continue;
        const c = sample(cx, cy); if (c[3] < 40) continue;
        let col = [c[0], c[1], c[2]];
        const j = (rnd() - .5) * (m.jitter ?? .14);
        col = shade(col, j);
        let special = null;
        if (m.goldRate && (c[0] + c[1] + c[2]) < 330 && rnd() < m.goldRate * 2.2) special = 'gold';
        const g = (m.groutPx ?? 2.2), rot = (m.irregular ? (rnd() - .5) * m.irregular : 0);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
        const w = (x1 - x0) - g, h = T - g;
        ctx.fillStyle = rgb(grout, .9); ctx.fillRect(-w / 2 - g / 2, -h / 2 - g / 2, w + g, h + g);
        if (special === 'gold') {
          const gg = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gg.addColorStop(0, '#fbe7a1'); gg.addColorStop(.5, '#d4a84a'); gg.addColorStop(1, '#8c6420');
          ctx.fillStyle = gg;
        } else if (m.kind === 'glass') {
          const gg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); gg.addColorStop(0, rgb(shade(col, .22))); gg.addColorStop(1, rgb(shade(col, -.08)));
          ctx.fillStyle = gg;
        } else ctx.fillStyle = rgb(col);
        ctx.fillRect(-w / 2, -h / 2, w, h);
        // bisel e esmalte
        ctx.fillStyle = rgb([255, 255, 255], m.bevel ?? .16); ctx.fillRect(-w / 2, -h / 2, w, Math.max(1.5, h * .12));
        ctx.fillStyle = rgb([0, 0, 0], (m.bevel ?? .16) * .9); ctx.fillRect(-w / 2, h / 2 - Math.max(1.5, h * .1), w, Math.max(1.5, h * .1));
        if (m.glaze) { const gl = ctx.createRadialGradient(-w * .22, -h * .25, 0, -w * .22, -h * .25, w * .55); gl.addColorStop(0, `rgba(255,255,255,${m.glaze})`); gl.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gl; ctx.fillRect(-w / 2, -h / 2, w, h); }
        if (m.crackle && rnd() < m.crackle) { ctx.strokeStyle = 'rgba(60,50,40,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-w / 2 + rnd() * w, -h / 2); ctx.lineTo(-w / 2 + rnd() * w, h / 2); ctx.stroke(); }
        ctx.restore();
      }
    }
  }
  function flakeFill(ctx, cfg, clipPath, color, hi, sizeK = .8, clipBox) {
    ctx.save(); clipPath(ctx); ctx.clip();
    ctx.fillStyle = rgb(shade(color, -.35)); ctx.fillRect(0, 0, RW, RH);
    const T = (cfg.material.tilePx || 26) * sizeK;
    const bb = clipBox || [0, 0, RW, RH];
    for (let y = bb[1] - 20; y < bb[3]; y += T * .62) for (let x = bb[0] - 20; x < bb[2]; x += T * .7) {
      const px = x + (rnd() - .5) * T * .5, py = y + (rnd() - .5) * T * .4;
      const flowA = Math.atan2(py - (CY - 1.9 * U), px - CX) + (rnd() - .5) * .9;
      const c = shade(rnd() < .12 ? hi : color, (rnd() - .5) * .3);
      ctx.save(); ctx.translate(px, py); ctx.rotate(flowA);
      ctx.fillStyle = rgb(c);
      ctx.beginPath(); ctx.moveTo(-T * .55, 0); ctx.lineTo(0, -T * .2); ctx.lineTo(T * .55, 0); ctx.lineTo(0, T * .2); ctx.closePath(); ctx.fill();
      if (rnd() < .18) { ctx.fillStyle = rgb(shade(hi, .35), .7); ctx.fillRect(-T * .2, -T * .06, T * .4, T * .08); }
      ctx.restore();
    }
    ctx.restore();
  }
  function braidPattern(ctx, cfg, clipPath, color) {
    ctx.save(); clipPath(ctx); ctx.clip();
    for (const sd of [-1, 1]) {
      for (let Y = .15; Y < 2.0; Y += .085) {
        const [x, y] = P(sd * (.95 + .02 * Math.sin(Y * 3)), Y);
        for (const k of [-1, 1]) {
          const g = ctx.createLinearGradient(x, y - 20, x, y + 25); g.addColorStop(0, rgb(shade(color, .25))); g.addColorStop(1, rgb(shade(color, -.45)));
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x + k * 28, y, 46, 22, k * .55, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------- olhos, sobrancelhas, lábios
  function paintEye(ctx, E, cfg) {
    const iris = hex(cfg.eye);
    ctx.save(); eyeAlmond(ctx, E); ctx.clip();
    const sg = ctx.createRadialGradient(E[0], E[1] + 6, 10, E[0], E[1], L.eyeHW);
    sg.addColorStop(0, '#f4efea'); sg.addColorStop(.7, '#ddd2ca'); sg.addColorStop(1, '#a8897c');
    ctx.fillStyle = sg; ctx.fillRect(E[0] - 100, E[1] - 50, 200, 100);
    const ix = E[0] + 3, iy = E[1] + 3, ir = 31;
    const ig = ctx.createRadialGradient(ix, iy, 4, ix, iy, ir);
    ig.addColorStop(0, rgb(shade(iris, .45))); ig.addColorStop(.55, rgb(iris)); ig.addColorStop(.92, rgb(shade(iris, -.5))); ig.addColorStop(1, rgb(shade(iris, -.75)));
    ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(ix, iy, ir, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgb(shade(iris, -.4), .5); ctx.lineWidth = 1.2;
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(ix + Math.cos(a) * 13, iy + Math.sin(a) * 13); ctx.lineTo(ix + Math.cos(a) * 28, iy + Math.sin(a) * 28); ctx.stroke(); }
    ctx.fillStyle = '#0b0807'; ctx.beginPath(); ctx.arc(ix, iy, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.beginPath(); ctx.arc(ix - 10, iy - 10, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(ix + 9, iy + 8, 2.5, 0, Math.PI * 2); ctx.fill();
    const lg = ctx.createLinearGradient(0, E[1] - L.eyeHH, 0, E[1] - 5); lg.addColorStop(0, 'rgba(40,20,15,.55)'); lg.addColorStop(1, 'rgba(40,20,15,0)');
    ctx.fillStyle = lg; ctx.fillRect(E[0] - 100, E[1] - 50, 200, 50);
    ctx.restore();
    // linha dos cílios, cílios e prega
    const dir = E[0] < CX ? -1 : 1;
    ctx.strokeStyle = 'rgba(20,12,10,.95)'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    ctx.beginPath(); for (let i = 0; i <= 40; i++) { const ex = -1 + i / 20, k = Math.sqrt(Math.max(0, 1 - ex * ex)); ctx[i ? 'lineTo' : 'moveTo'](E[0] + ex * L.eyeHW, E[1] - L.eyeHH * k); } ctx.stroke();
    ctx.lineWidth = 2.2;
    for (let i = 2; i <= 38; i += 2) {
      const ex = -1 + i / 20, k = Math.sqrt(Math.max(0, 1 - ex * ex)), x = E[0] + ex * L.eyeHW, y = E[1] - L.eyeHH * k;
      const len = (cfg.lashes || 12) * (.5 + .5 * (ex * dir + 1) / 2);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ex * 6, y - len * .7, x + ex * 10 + dir * 3, y - len); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(60,30,25,.35)'; ctx.lineWidth = 3;
    ctx.beginPath(); for (let i = 3; i <= 37; i++) { const ex = -1 + i / 20, k = Math.sqrt(Math.max(0, 1 - ex * ex)); ctx[i > 3 ? 'lineTo' : 'moveTo'](E[0] + ex * L.eyeHW * .92, E[1] - L.eyeHH * k - 20); } ctx.stroke();
    ctx.strokeStyle = 'rgba(70,40,35,.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); for (let i = 2; i <= 38; i++) { const ex = -1 + i / 20, k = Math.sqrt(Math.max(0, 1 - ex * ex)); ctx[i > 2 ? 'lineTo' : 'moveTo'](E[0] + ex * L.eyeHW, E[1] + L.eyeHH * .85 * k + 2); } ctx.stroke();
  }
  function paintBrow(ctx, side, cfg) {
    const c = hex(cfg.brow), thick = cfg.browThick || 1;
    for (let i = 0; i < 70; i++) {
      const t = i / 69, X = side * (.12 + .52 * t), Y = -.44 - .07 * Math.sin(Math.min(1, t * 1.35) * Math.PI * .9) + (t > .8 ? (t - .8) * .12 : 0);
      const [x, y] = P(X, Y), wdt = (1 - t * .55) * 16 * thick;
      for (let k = 0; k < 2; k++) {
        ctx.save(); ctx.translate(x + (rnd() - .5) * 6, y + (rnd() - .5) * wdt); ctx.rotate(side * (-.25 + t * .5) + (rnd() - .5) * .4);
        ctx.fillStyle = rgb(shade(c, (rnd() - .5) * .4), .9); ctx.fillRect(-9, -2, 18, 4); ctx.restore();
      }
    }
  }
  function paintLips(ctx, cfg) {
    const lc = hex(cfg.lip);
    for (const part of ['upper', 'lower']) {
      ctx.save(); lipsPath(ctx, part); ctx.clip();
      const g = ctx.createLinearGradient(0, L.mouth[1] - 44, 0, L.mouth[1] + 56);
      if (part === 'upper') { g.addColorStop(0, rgb(shade(lc, -.05))); g.addColorStop(1, rgb(shade(lc, -.35))); }
      else { g.addColorStop(0, rgb(shade(lc, -.25))); g.addColorStop(.45, rgb(shade(lc, .1))); g.addColorStop(1, rgb(shade(lc, -.15))); }
      ctx.fillStyle = g; ctx.fillRect(L.mouth[0] - 210, L.mouth[1] - 60, 420, 130);
      for (let x = L.mouth[0] - 200; x < L.mouth[0] + 200; x += 13) for (let y = L.mouth[1] - 50; y < L.mouth[1] + 60; y += 13) {
        ctx.fillStyle = rgb(shade(lc, (rnd() - .5) * .2), .3); ctx.fillRect(x + 1, y + 1, 11, 11);
      }
      if (part === 'lower') radial(ctx, L.mouth[0] - 20, L.mouth[1] + 26, 70, [255, 240, 235], .28);
      ctx.restore();
    }
    ctx.strokeStyle = rgb(shade(lc, -.7), .9); ctx.lineWidth = 3.5;
    ctx.beginPath(); for (let x = L.mouth[0] - L.mouthHW; x <= L.mouth[0] + L.mouthHW; x += 6) ctx[x === L.mouth[0] - L.mouthHW ? 'moveTo' : 'lineTo'](x, lipLine(x)); ctx.stroke();
  }

  // ---------------------------------------------------------- roupa e padrões
  function garment(ctx, cfg) {
    const g1 = hex(cfg.garment), g2 = hex(cfg.garment2 || '#ffffff');
    ctx.save();
    ctx.beginPath(); ctx.moveTo(...P(-2.1, 1.62));
    ctx.bezierCurveTo(...P(-1.3, 1.56), ...P(-.75, 1.52), ...P(-.62, 1.5));
    if (cfg.neckline === 'v') { ctx.lineTo(...P(0, 1.86)); } else { ctx.quadraticCurveTo(...P(0, 1.78), ...P(.62, 1.5)); }
    ctx.lineTo(...P(.62, 1.5)); ctx.bezierCurveTo(...P(.75, 1.52), ...P(1.3, 1.56), ...P(2.1, 1.62));
    ctx.lineTo(...P(2.1, 2.0)); ctx.lineTo(...P(-2.1, 2.0)); ctx.closePath(); ctx.clip();
    const gg = ctx.createLinearGradient(0, CY + 1.5 * U, 0, RH); gg.addColorStop(0, rgb(shade(g1, .12))); gg.addColorStop(1, rgb(shade(g1, -.3)));
    ctx.fillStyle = gg; ctx.fillRect(0, CY + 1.4 * U, RW, RH);
    if (cfg.pattern === 'azulejo') {
      for (let x = 0; x < RW; x += 64) for (let y = CY + 1.45 * U; y < RH; y += 64) {
        ctx.strokeStyle = rgb(g2, .75); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x + 32, y + 32, 18, 0, Math.PI * 2); ctx.stroke();
        for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; ctx.beginPath(); ctx.ellipse(x + 32 + Math.cos(a) * 26, y + 32 + Math.sin(a) * 26, 9, 4, a, 0, Math.PI * 2); ctx.fillStyle = rgb(g2, .7); ctx.fill(); }
      }
    } else if (cfg.pattern === 'qinghua') {
      ctx.strokeStyle = rgb(g2, .85); ctx.lineWidth = 4;
      for (let y = CY + 1.5 * U; y < RH; y += 46) { ctx.beginPath(); for (let x = 0; x <= RW; x += 12) ctx.lineTo(x, y + Math.sin(x / 40) * 10); ctx.stroke(); }
      for (let i = 0; i < 14; i++) { const x = 120 + i * 100, y = CY + 1.62 * U + (i % 2) * 40; ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 1.6); ctx.stroke(); }
    } else if (cfg.pattern === 'nanduti') {
      const cols = ['#d6402b', '#f2b632', '#2f8f5b', '#d6402b'];
      let i = 0;
      for (let x = 60; x < RW; x += 150) {
        const y = CY + 1.7 * U + ((i % 2) ? 60 : 0), c = cols[i++ % 4];
        ctx.strokeStyle = c; ctx.lineWidth = 2;
        for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 62, y + Math.sin(a) * 62); ctx.stroke(); }
        for (const r of [18, 36, 54]) { ctx.beginPath(); for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2, rr = r + (k % 2 ? 5 : -2); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.stroke(); }
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      }
    } else if (cfg.pattern === 'bauhaus') {
      ctx.fillStyle = rgb(g2, .9); ctx.beginPath(); ctx.arc(...P(-.9, 1.85), 80, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(20,20,24,.5)'; ctx.fillRect(...P(.5, 1.7), 220, 26);
    } else if (cfg.pattern === 'gold-border') {
      ctx.strokeStyle = '#e2b858'; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(...P(-.62, 1.5)); ctx.quadraticCurveTo(...P(0, 1.78), ...P(.62, 1.5)); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 2.5;
    for (let x = 0; x < RW; x += 30) { ctx.beginPath(); ctx.moveTo(x, CY + 1.4 * U); ctx.lineTo(x + 20, RH); ctx.stroke(); }
    for (let y = CY + 1.45 * U; y < RH; y += 28) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(RW, y + 8); ctx.stroke(); }
    ctx.restore();
  }

  // ---------------------------------------------------------- composição
  function paint(cfg) {
    seed = cfg.seed || 11;
    const c = document.createElement('canvas'); c.width = RW; c.height = RH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const skin = hex(cfg.skin), skinD = hex(cfg.skinDark), hair = hex(cfg.hair), hairHi = hex(cfg.hairHi);
    const shapes = hairShapes(cfg);
    // 1. cabelo de trás (lascas mais escuras)
    shapes.filter(s => s.layer === 'back').forEach(s => flakeFill(ctx, cfg, s.path, shade(hair, -.2), hairHi, .9));
    // 2. pescoço, orelhas, cabeça (base pintada)
    const base = document.createElement('canvas'); base.width = RW; base.height = RH;
    const b = base.getContext('2d', { willReadFrequently: true });
    b.fillStyle = rgb(shade(skin, -.12)); neckPath(b, cfg.neck || .55); b.fill();
    const ng = b.createLinearGradient(0, CY + 1.0 * U, 0, CY + 1.55 * U); ng.addColorStop(0, rgb(skinD, .75)); ng.addColorStop(1, rgb(skinD, 0));
    b.fillStyle = ng; neckPath(b, cfg.neck || .55); b.fill();
    for (const sd of [-1, 1]) { b.fillStyle = rgb(shade(skin, -.08)); b.beginPath(); b.ellipse(...P(sd * 1.065, .15), .1 * U, .38 * U, 0, 0, Math.PI * 2); b.fill(); radial(b, ...P(sd * 1.07, .15), 40, skinD, .5); }
    b.fillStyle = rgb(skin); headPath(b); b.fill();
    b.save(); headPath(b); b.clip();
    radial(b, ...P(-.2, -.35), 1.15 * U, shade(skin, .22), .6);
    for (const sd of [-1, 1]) { const cg = b.createLinearGradient(CX + sd * .55 * U, 0, CX + sd * 1.0 * U, 0); cg.addColorStop(0, rgb(skinD, 0)); cg.addColorStop(1, rgb(skinD, .55)); b.fillStyle = cg; b.fillRect(sd > 0 ? CX + .55 * U : CX - 1.0 * U, CY - .2 * U, .45 * U, 1.3 * U); }
    const eg = b.createRadialGradient(CX, CY - .1 * U, .7 * U, CX, CY - .1 * U, 1.25 * U); eg.addColorStop(0, rgb(skinD, 0)); eg.addColorStop(1, rgb(skinD, .75));
    b.fillStyle = eg; b.fillRect(0, 0, RW, RH);
    for (const E of [L.eyeL, L.eyeR]) radial(b, E[0], E[1] - 10, 130, skinD, .38);
    // nariz
    const nsg = (x) => { const g = b.createLinearGradient(x - 40, 0, x + 40, 0); g.addColorStop(0, rgb(skinD, 0)); g.addColorStop(.5, rgb(skinD, .32)); g.addColorStop(1, rgb(skinD, 0)); return g; };
    for (const sd of [-1, 1]) { b.fillStyle = nsg(CX + sd * 70); b.fillRect(CX + sd * 70 - 40, CY - .15 * U, 80, .48 * U); }
    radial(b, CX, CY + .26 * U, 60, shade(skin, .25), .5);
    b.fillStyle = rgb(shade(skin, .2), .35); b.fillRect(CX - 14, CY - .2 * U, 28, .42 * U);
    radial(b, CX, CY + .4 * U, 90, skinD, .45);
    for (const sd of [-1, 1]) radial(b, ...P(sd * .55, .25), 150, hex(cfg.blush), .2);
    radial(b, CX, CY + .97 * U, 120, skinD, .4);
    radial(b, CX, CY + 1.18 * U, 110, shade(skin, .2), .35);
    if (cfg.beard) { b.save(); b.beginPath(); b.moveTo(...P(-.96, .05)); b.bezierCurveTo(...P(-.92, .9), ...P(-.5, 1.42), ...P(0, 1.46)); b.bezierCurveTo(...P(.5, 1.42), ...P(.92, .9), ...P(.96, .05)); b.lineTo(...P(.7, .45)); b.bezierCurveTo(...P(.5, .62), ...P(.3, .58), ...P(.1, .6)); b.lineTo(...P(-.1, .6)); b.bezierCurveTo(...P(-.3, .58), ...P(-.5, .62), ...P(-.7, .45)); b.closePath(); b.fillStyle = rgb(hex(cfg.beard), .72); b.fill(); b.restore(); }
    b.restore();
    // 3. mosaico da pele
    const bd = b.getImageData(0, 0, RW, RH);
    const tl = document.createElement('canvas'); tl.width = RW; tl.height = RH;
    const tctx = tl.getContext('2d');
    tileFace(tctx, bd, cfg, null);
    tctx.globalCompositeOperation = 'destination-in'; tctx.drawImage(base, 0, 0);
    ctx.drawImage(tl, 0, 0);
    // narinas e sombra nasal por cima do mosaico
    ctx.save(); headPath(ctx); ctx.clip();
    for (const sd of [-1, 1]) { ctx.fillStyle = 'rgba(35,15,12,.8)'; ctx.beginPath(); ctx.ellipse(CX + sd * 50, CY + .37 * U, 20, 10, sd * .35, 0, Math.PI * 2); ctx.fill(); radial(ctx, CX + sd * 95, CY + .2 * U, 70, skinD, .22); }
    radial(ctx, CX, CY + .42 * U, 70, skinD, .25);
    ctx.restore();
    // 4. olhos, sobrancelhas e lábios
    paintEye(ctx, L.eyeL, cfg); paintEye(ctx, L.eyeR, cfg);
    paintBrow(ctx, -1, cfg); paintBrow(ctx, 1, cfg);
    paintLips(ctx, cfg);
    // 5. roupa
    garment(ctx, cfg);
    // 6. cabelo da frente em lascas
    shapes.filter(s => s.layer === 'front').forEach(s => {
      if (s.braid) braidPattern(ctx, cfg, s.path, hair);
      else flakeFill(ctx, cfg, s.path, hair, hairHi, cfg.style === 'curly-short' ? .6 : .85);
    });
    if (cfg.headband) {
      ctx.save(); ctx.beginPath(); ctx.moveTo(...P(-1.0, -.92)); ctx.quadraticCurveTo(...P(0, -1.18), ...P(1.0, -.92)); ctx.lineTo(...P(1.0, -.8)); ctx.quadraticCurveTo(...P(0, -1.06), ...P(-1.0, -.8)); ctx.closePath();
      ctx.fillStyle = cfg.headband; ctx.fill(); ctx.clip();
      for (let x = CX - 1.0 * U; x < CX + 1.0 * U; x += 34) { ctx.fillStyle = (Math.round(x / 34) % 2) ? '#f2b632' : '#ffffff'; ctx.beginPath(); ctx.arc(x, CY - 1.0 * U + Math.pow((x - CX) / U, 2) * .12 * U, 7, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    if (cfg.earring) for (const sd of [-1, 1]) {
      const [x, y] = P(sd * 1.07, .58);
      if (cfg.earring === 'hoop') { ctx.strokeStyle = '#e2b858'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y + 34, 32, 0, Math.PI * 2); ctx.stroke(); ctx.strokeStyle = 'rgba(255,245,200,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x - 3, y + 31, 31, -2.4, -1.2); ctx.stroke(); }
      else { const cs = ['#d6402b', '#f2b632', '#2f8f5b']; for (let k = 0; k < 5; k++) { ctx.fillStyle = cs[k % 3]; ctx.beginPath(); ctx.arc(x, y + 10 + k * 16, 8, 0, Math.PI * 2); ctx.fill(); } }
    }
    // saída
    const out = document.createElement('canvas'); out.width = OUT_W; out.height = OUT_H;
    out.getContext('2d').drawImage(c, 0, 0, OUT_W, OUT_H);
    return out;
  }
  return { paint };
})();
