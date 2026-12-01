/* ==========================================================================
   PNHAL · Motor de Avatar 3D (relevo + mosaico + lip-sync)
   Malha em relevo gerada por função de profundidade facial, textura projetada
   (foto do Prof. Fábio ou retrato procedural), deformações em shader para
   mandíbula, piscar e olhar; brilhos 3D sincronizados com a rotação da cabeça.
   ========================================================================== */
const Avatar = (() => {
  const REF_W = 1526, REF_H = 1698, CX = 760, CY = 850, U = 460;
  const PLANE_H = 2, PLANE_W = PLANE_H * REF_W / REF_H, S = U / REF_W * PLANE_W;
  const LAYOUT = {
    eyeL: [560, 738], eyeR: [950, 738], eyeHW: 94, eyeHH: 34,
    mouth: [762, 1212], mouthHW: 192, chin: 1490
  };
  const lerpTable = (t, x) => {
    if (x <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) if (x <= t[i][0]) {
      const [x0, y0] = t[i - 1], [x1, y1] = t[i];
      const k = (x - x0) / (x1 - x0); return y0 + (y1 - y0) * k;
    }
    return t[t.length - 1][1];
  };
  // meia-largura da cabeça em função de Y (unidades de face)
  const HW = [[-1.86, 0], [-1.8, .3], [-1.72, .58], [-1.6, .8], [-1.4, .93], [-1.0, 1.03], [-.3, 1.03], [.1, 1.0], [.54, .93], [.98, .74], [1.3, .52], [1.39, .3], [1.43, 0]];
  const DEP = [[-1.82, .15], [-1.5, .58], [-1.0, .82], [-.4, .92], [.3, .95], [.8, .86], [1.2, .72], [1.43, .5]];
  const g2 = (x, y, sx, sy) => Math.exp(-((x / sx) ** 2) - ((y / sy) ** 2));
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function bodyDepth(X, Y, widen = 1) {
    let z = -9;
    const hw = lerpTable(HW, Y) * widen;
    if (hw > 0 && Math.abs(X) < hw) z = Math.max(z, lerpTable(DEP, Y) * Math.sqrt(1 - (X / hw) ** 2));
    // pescoço
    if (Y > .9) { const nw = .74 * widen; if (Math.abs(X) < nw) z = Math.max(z, .5 * Math.sqrt(1 - (X / nw) ** 2) - .08); }
    // ombros
    if (Y > 1.48) {
      const bw = (.74 + (Y - 1.48) * 3.2) * widen;
      if (Math.abs(X) < bw) z = Math.max(z, .42 * Math.sqrt(1 - (X / bw) ** 2) - .14);
    }
    // orelhas
    for (const s of [-1, 1]) {
      const ex = (X - s * 1.065) / (.105 * widen), ey = (Y - .15) / (.4 * widen);
      const r = ex * ex + ey * ey; if (r < 1) z = Math.max(z, .16 * Math.sqrt(1 - r));
    }
    return z;
  }
  function featureDepth(X, Y) {
    let d = 0; const ax = Math.abs(X);
    d -= .1 * g2(ax - .425, Y + .243, .21, .13);       // órbitas
    d += .05 * g2(ax - .425, Y + .243, .1, .05);       // globo ocular
    d += .06 * Math.exp(-(((Y + .43) / .09) ** 2)) * (1 - smooth(.55, .72, ax)); // arco superciliar
    if (Y > -.3 && Y < .42) {                           // nariz
      const t = Math.min(1, Math.max(0, (Y + .25) / .55));
      const h = .07 + .31 * Math.pow(t, 1.5), w = .065 + .085 * t;
      const tail = Y > .3 ? Math.exp(-(((Y - .3) / .055) ** 2)) : 1;
      d += h * Math.exp(-((X / w) ** 2)) * tail;
    }
    d += .11 * g2(ax - .15, Y - .345, .075, .06);     // asas do nariz
    d += .07 * g2(X, Y - .72, .32, .06);               // lábio superior
    d += .075 * g2(X, Y - .855, .29, .05);             // lábio inferior
    d -= .035 * g2(X, Y - .787, .36, .016);            // comissura
    d += .05 * g2(ax - .6, Y - .05, .18, .18);         // malares
    d += .08 * g2(X, Y - 1.22, .26, .12);              // queixo
    d += .03 * g2(X, Y + 1.0, .7, .3);                 // testa
    return d;
  }

  function buildGeometry() {
    const geo = new THREE.PlaneGeometry(PLANE_W, PLANE_H, 200, 224);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    const n = pos.count, head = new Float32Array(n), body = new Float32Array(n), wide = new Float32Array(n), ear = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const px = uv.getX(i) * REF_W, py = (1 - uv.getY(i)) * REF_H;
      const X = (px - CX) / U, Y = (py - CY) / U;
      const zb = bodyDepth(X, Y), zw = bodyDepth(X, Y, 1.14);
      const inside = smooth(-.02, .07, zb);
      let z = Math.max(zb, -.38);
      if (zb > -.02) z = Math.max(z, zb + featureDepth(X, Y) * smooth(.0, .25, zb));
      pos.setZ(i, z * S);
      head[i] = 1 - smooth(1.25, 1.85, Y);
      body[i] = inside;
      wide[i] = smooth(-.02, .05, zw);
      const hw = lerpTable(HW, Y), rx = (Math.abs(X) - 1.065) / .105, ry = (Y - .15) / .4;
      ear[i] = (1 - smooth(.9, 1.6, Math.sqrt(rx * rx + ry * ry))) * smooth(.9, 1.0, Math.abs(X) / Math.max(hw, .01));
    }
    geo.setAttribute('aEar', new THREE.BufferAttribute(ear, 1));
    geo.setAttribute('aHead', new THREE.BufferAttribute(head, 1));
    geo.setAttribute('aBody', new THREE.BufferAttribute(body, 1));
    geo.setAttribute('aWide', new THREE.BufferAttribute(wide, 1));
    geo.computeVertexNormals();
    return geo;
  }
  const toWorld = (px, py) => {
    const X = (px - CX) / U, Y = (py - CY) / U;
    const zb = bodyDepth(X, Y);
    const z = (zb + featureDepth(X, Y) * smooth(0, .25, zb)) * S;
    return new THREE.Vector3((px / REF_W - .5) * PLANE_W, (.5 - py / REF_H) * PLANE_H, z);
  };

  const ROT_GLSL = `
    uniform float uYaw, uPitch, uRoll; uniform vec3 uPivot;
    mat3 rotY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s, 0.,1.,0., s,0.,c);}
    mat3 rotX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0., 0.,c,s, 0.,-s,c);}
    mat3 rotZ(float a){float c=cos(a),s=sin(a);return mat3(c,s,0., -s,c,0., 0.,0.,1.);}
    mat3 headRot(float w){return rotY(uYaw*w)*rotX(uPitch*w)*rotZ(uRoll*w);}`;

  const VERT = `${ROT_GLSL}
    uniform float uBreath;
    attribute float aHead; attribute float aBody; attribute float aWide; attribute float aEar;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vBody; varying float vWide; varying float vEar;
    void main(){
      vUv = uv; vBody = aBody; vWide = aWide; vEar = aEar;
      mat3 R = headRot(aHead);
      vec3 p = R*(position-uPivot)+uPivot;
      p.y += uBreath*(1.-aHead)*.006;
      vec3 n = R*normal;
      vec4 mv = modelViewMatrix*vec4(p,1.);
      vV = normalize(-mv.xyz); vN = normalize(normalMatrix*n);
      gl_Position = projectionMatrix*mv;
    }`;

  const FRAG = `
    precision highp float;
    uniform sampler2D uMap; uniform float uAlphaTex; uniform float uTime, uJaw, uWide, uBlink, uSmile, uGlint, uIrid, uTile, uSweep, uRim;
    uniform vec2 uGaze; uniform vec3 uGlintTint, uRimColor;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vBody; varying float vWide; varying float vEar;
    const vec2 REF = vec2(${REF_W}.,${REF_H}.);
    const vec2 MC = vec2(${LAYOUT.mouth[0]}.,${LAYOUT.mouth[1]}.);
    const float MHW = ${LAYOUT.mouthHW}.;
    const float CHIN = ${LAYOUT.chin}.;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    vec3 hue(float h){return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);}
    float lipLine(float x){float m=(x-MC.x)/MHW;return MC.y-7.*m*m;}
    float lens(float x){float m=(x-MC.x)/MHW;return sqrt(clamp(1.-m*m,0.,1.));}
    float jawW(float x){return 1.-smoothstep(300.,470.,abs(x-${CX}.));}
    float shiftAt(vec2 s, float J){
      float b = s.y-lipLine(s.x); if(b<=0.) return 0.;
      float t = smoothstep(0.,110.,b);
      return J*mix(lens(s.x),jawW(s.x),t)*(1.-smoothstep(CHIN,CHIN+150.,s.y));
    }
    vec2 eyeWarp(vec2 P, vec2 E, out float lidEdge){
      lidEdge = 0.;
      float ex=(P.x-E.x)/${LAYOUT.eyeHW}.;
      if(abs(ex)>1.2) return P;
      float k = sqrt(clamp(1.-ex*ex,0.,1.));
      float top = E.y-${LAYOUT.eyeHH}.*k, bot = E.y+${LAYOUT.eyeHH}.*.85*k;
      // olhar: desloca o conteúdo do olho aberto
      float inside = smoothstep(1.,.55,abs(ex))*smoothstep(bot,bot-10.,P.y)*smoothstep(top,top+10.,P.y);
      P -= vec2(uGaze.x*13.,uGaze.y*6.)*inside;
      float lid = mix(top,bot,uBlink);
      if(uBlink>.02 && P.y>top-2. && P.y<lid && abs(ex)<1.08){
        float h=max(lid-top,1.);
        float f=(P.y-top)/h;
        lidEdge = smoothstep(.8,1.,f)*uBlink;
        return vec2(P.x, top-34.+f*37.);
      }
      return P;
    }
    void main(){
      vec2 P = vec2(vUv.x,1.-vUv.y)*REF;
      // ---- boca: largura (vogais arredondadas/estendidas) e sorriso
      float my=abs(P.y-MC.y), mx=abs(P.x-MC.x)/MHW;
      float mw=(1.-smoothstep(.9,1.7,mx))*(1.-smoothstep(45.,110.,my));
      vec2 S = P; S.x = MC.x+(P.x-MC.x)/(1.+.11*uWide*mw);
      float corner = smoothstep(.45,1.,mx)*(1.-smoothstep(1.,1.5,mx))*(1.-smoothstep(10.,60.,my));
      S.y += uSmile*10.*corner;
      // ---- mandíbula
      float J = uJaw*78.;
      float below = S.y-lipLine(S.x);
      float gapH = J*lens(S.x);
      bool mouthIn = below>0. && below<gapH && J>.5;
      vec2 src = S;
      if(!mouthIn){
        vec2 s = S - vec2(0., gapH);
        for(int i=0;i<3;i++){ s = vec2(S.x, S.y - shiftAt(s,J)); }
        src = below>0. ? s : S;
      }
      // ---- piscar e olhar
      float le, re;
      src = eyeWarp(src, vec2(${LAYOUT.eyeL[0]}.,${LAYOUT.eyeL[1]}.), le);
      src = eyeWarp(src, vec2(${LAYOUT.eyeR[0]}.,${LAYOUT.eyeR[1]}.), re);
      vec4 tex = texture2D(uMap, vec2(src.x/REF.x, 1.-src.y/REF.y));
      vec3 col = tex.rgb;
      col *= 1. - .45*max(le,re);
      if(mouthIn){
        float d = below/max(gapH,1.);
        float side = smoothstep(.55,1.,mx);
        vec3 teeth = vec3(.86,.82,.76)*(1.-.45*side)*(.78+.22*d/.33);
        teeth *= .9+.1*smoothstep(.0,.25,abs(fract((P.x-MC.x)/38.+.5)-.5));
        vec3 inner = mix(vec3(.16,.03,.04), vec3(.42,.12,.13), smoothstep(.55,1.,d)*smoothstep(.4,1.,uJaw));
        col = d < .3*smoothstep(.15,.5,uJaw) ? teeth : inner;
        col *= 1.-.55*smoothstep(.75,1.,abs((P.x-MC.x)/MHW));
        col *= .75+.25*smoothstep(0.,.15,d);
      }
      // ---- luz, brilhos de mosaico e reflexo
      vec3 N = normalize(vN), V = normalize(vV);
      float t = uTime;
      vec3 Lk = normalize(vec3(-.35,.5,.8));
      float lam = clamp(dot(N,Lk),0.,1.);
      col *= mix(1., .72+.42*lam, .55*vBody);
      float lum = dot(tex.rgb, vec3(.299,.587,.114));
      vec2 cell = floor(src/uTile);
      float h1=hash(cell), h2=hash(cell+17.3), h3=hash(cell+41.7);
      vec3 nT = normalize(N + vec3(h1-.5,h2-.5,0.)*.7);
      vec3 Ld = normalize(vec3(sin(t*.53+h3*.6)*.9, cos(t*.41)*.6+.25, .75));
      float spec = pow(max(dot(reflect(-Ld,nT),V),0.),70.);
      vec2 cf = fract(src/uTile)-.5; spec *= 1.-smoothstep(.28,.5,max(abs(cf.x),abs(cf.y)));
      float tw = .55+.45*sin(t*(1.5+h2*3.)+h1*40.);
      vec3 gc = mix(uGlintTint, uGlintTint*hue(h3+t*.05)*1.6, uIrid*step(.8,h3));
      col += gc*spec*uGlint*(.35+lum)*tw*vBody;
      float sw = (P.x*.55+P.y*.45)/REF.x - (fract(t*.07)*3.2-1.1);
      col += uGlintTint*exp(-sw*sw*90.)*lum*lum*uSweep*vBody;
      float fr = pow(1.-clamp(dot(N,V),0.,1.),2.5);
      col += uRimColor*fr*uRim*vBody;
      float alpha = max(vBody, smoothstep(.07,.3,lum)*vWide);
      alpha *= mix(1., smoothstep(.035,.13,lum), clamp(vEar,0.,1.));
      alpha = mix(alpha, tex.a, uAlphaTex);
      alpha *= smoothstep(.0,.04,vUv.x)*smoothstep(1.,.96,vUv.x)*smoothstep(1.,.97,vUv.y);
      gl_FragColor = vec4(col, alpha);
    }`;

  const SPARK_VERT = `${ROT_GLSL}
    uniform float uTime, uPx; attribute float aPhase; attribute float aSize; attribute float aHead;
    varying float vTw;
    void main(){
      vec3 p = headRot(aHead)*(position-uPivot)+uPivot;
      vec4 mv = modelViewMatrix*vec4(p,1.);
      float s = sin(uTime*(.6+fract(aPhase*7.)*1.1)+aPhase*6.283);
      vTw = pow(max(s,0.),10.);
      gl_PointSize = aSize*uPx*(.55+.45*vTw);
      gl_Position = projectionMatrix*mv;
    }`;
  const SPARK_FRAG = `
    precision mediump float; uniform vec3 uTint; varying float vTw;
    void main(){
      vec2 c = gl_PointCoord-.5; float r = length(c);
      float core = exp(-r*r*140.);
      float sp = exp(-abs(c.x)*55.)*exp(-abs(c.y)*5.5)+exp(-abs(c.y)*55.)*exp(-abs(c.x)*5.5);
      float dg = exp(-abs(c.x+c.y)*80.)*exp(-abs(c.x-c.y)*12.)+exp(-abs(c.x-c.y)*80.)*exp(-abs(c.x+c.y)*12.);
      float a = (core*1.2+sp*.9+dg*.25)*vTw;
      gl_FragColor = vec4(uTint*a, a);
    }`;

  // ---------------------------------------------------------------- estado
  let renderer = null, scene, camera, mesh, sparks, mat, sparkMat, ok = false;
  let host = null, ro = null, io = null, visible = true, raf = 0, last = 0;
  const textures = {};
  const st = {
    t: 0, jaw: 0, jawT: 0, wide: 0, wideT: 0, smile: .15, smileT: .15,
    blink: 0, nextBlink: 2, blinkT: -1, gx: 0, gy: 0, gxT: 0, gyT: 0,
    lookX: 0, lookY: 0, nod: 0, nodT: 0, reduced: false, speaking: false,
    lip: null
  };

  function init() {
    if (renderer || ok === null) return ok;
    try {
      if (typeof THREE === 'undefined') throw new Error('three ausente');
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = 'av-canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(24, 1, .1, 50);
      const pivot = toWorld(CX, CY + 1.45 * U); pivot.z = 0;
      mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true,
        uniforms: {
          uMap: { value: null }, uAlphaTex: { value: 0 }, uTime: { value: 0 }, uJaw: { value: 0 }, uWide: { value: 0 }, uBlink: { value: 0 }, uSmile: { value: .15 },
          uGaze: { value: new THREE.Vector2() }, uYaw: { value: 0 }, uPitch: { value: 0 }, uRoll: { value: 0 }, uBreath: { value: 0 },
          uPivot: { value: pivot }, uGlint: { value: 1.2 }, uIrid: { value: .8 }, uTile: { value: 28 }, uSweep: { value: .35 },
          uGlintTint: { value: new THREE.Color(1, .97, .92) }, uRimColor: { value: new THREE.Color(.6, .5, 1) }, uRim: { value: .35 }
        }
      });
      mesh = new THREE.Mesh(buildGeometry(), mat);
      scene.add(mesh);
      sparkMat = new THREE.ShaderMaterial({
        vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uTint: { value: new THREE.Color(1, .98, .95) },
          uYaw: mat.uniforms.uYaw, uPitch: mat.uniforms.uPitch, uRoll: mat.uniforms.uRoll, uPivot: mat.uniforms.uPivot }
      });
      sparks = new THREE.Points(new THREE.BufferGeometry(), sparkMat);
      sparks.frustumCulled = false;
      scene.add(sparks);
      ok = true;
      st.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
      window.addEventListener('pointermove', e => {
        if (!host) return; const r = host.getBoundingClientRect();
        st.lookX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - .5) * 1.6));
        st.lookY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - .45) * 1.6));
      }, { passive: true });
    } catch (e) { console.warn('[avatar] WebGL indisponível', e); ok = null; renderer = null; }
    return ok;
  }

  function sparkPointsFrom(canvas, cfg) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const w = canvas.width, h = canvas.height, d = ctx.getImageData(0, 0, w, h).data;
    let seed = cfg.seed || 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const pts = [], phase = [], size = [], head = [];
    let tries = 0;
    while (pts.length < (cfg.sparkCount || 26) * 3 && tries < 6000) {
      tries++;
      const px = 260 + rnd() * 1010, py = 60 + rnd() * 1560;
      const X = (px - CX) / U, Y = (py - CY) / U;
      if (bodyDepth(X, Y) < .05) continue;
      const ix = Math.floor(px / REF_W * w), iy = Math.floor(py / REF_H * h), k = (iy * w + ix) * 4;
      const lum = (d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11) / 255;
      if (lum < (cfg.sparkLum || .72)) continue;
      const v = toWorld(px, py); v.z += .02;
      pts.push(v.x, v.y, v.z); phase.push(rnd()); size.push(30 + rnd() * 70); head.push(1 - smooth(1.25, 1.85, Y));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
    g.setAttribute('aHead', new THREE.Float32BufferAttribute(head, 1));
    return g;
  }

  let current = null;
  function setTeacher(cfg, canvas) {
    if (!init()) return false;
    let entry = textures[cfg.id];
    if (!entry) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      entry = textures[cfg.id] = { tex, spark: sparkPointsFrom(canvas, cfg) };
    }
    current = cfg;
    const u = mat.uniforms, m = cfg.material || {};
    u.uMap.value = entry.tex; u.uAlphaTex.value = cfg.photo ? 0 : 1;
    u.uGlint.value = m.glint ?? 1; u.uIrid.value = m.irid ?? 0; u.uTile.value = m.tile ?? 28; u.uSweep.value = m.sweep ?? .3;
    u.uGlintTint.value.set(m.glintColor || '#fff8ee'); u.uRimColor.value.set(m.rim || '#8a7bff'); u.uRim.value = m.rimAmt ?? .3;
    sparkMat.uniforms.uTint.value.set(m.spark || '#fffaf2');
    sparks.geometry = entry.spark;
    kick();
    return true;
  }

  function frameCamera() {
    if (!host) return;
    const r = host.getBoundingClientRect(); const w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const framing = host.dataset.framing || 'bust';
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let targetY = .2, visH = 1.55;
    if (framing !== 'face') {
      // reserva o espaço da legenda: rosto centralizado na área livre acima dela
      const cap = host.querySelector('.cap'), capH = cap ? cap.offsetHeight + 14 : 0;
      const f = Math.max(.45, 1 - capH / h);
      visH = Math.max(2.3, 2.0 / f);
      const hh = visH / 2;
      targetY = .22 - hh + .95 * f * hh;
    }
    const dist = (visH / 2) / tan;
    const fitW = (PLANE_W * (framing === 'face' ? .78 : 1)) / 2 / tan / camera.aspect;
    camera.position.set(0, targetY, Math.max(dist, fitW) + .2);
    camera.lookAt(0, targetY, 0);
    camera.updateProjectionMatrix();
  }

  function mount(el) {
    if (!init()) { el.classList.add('av-fallback'); return false; }
    if (host === el && el.contains(renderer.domElement)) { frameCamera(); return true; }
    host = el; el.classList.remove('av-fallback');
    el.prepend(renderer.domElement);
    if (ro) ro.disconnect();
    ro = new ResizeObserver(() => frameCamera()); ro.observe(el); const capEl = el.querySelector('.cap'); if (capEl) ro.observe(capEl);
    if (io) io.disconnect();
    io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }); io.observe(el);
    frameCamera(); kick();
    return true;
  }

  function kick() { if (!raf && ok) { last = performance.now(); raf = requestAnimationFrame(loop); } }

  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  function loop(now) {
    raf = 0;
    if (!host || !visible || document.hidden || !host.isConnected) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now; st.t += dt;
    const t = st.t, u = mat.uniforms, calm = st.reduced ? .25 : 1;
    // piscar
    if (st.blinkT < 0 && t > st.nextBlink) { st.blinkT = 0; }
    if (st.blinkT >= 0) {
      st.blinkT += dt; const b = st.blinkT;
      st.blink = b < .07 ? b / .07 : b < .16 ? 1 - (b - .07) / .09 : 0;
      if (b >= .16) { st.blinkT = -1; st.blink = 0; st.nextBlink = t + (Math.random() < .18 ? .25 : 2.2 + Math.random() * 3.6); }
    }
    // lip-sync
    if (st.ext) { const v = Math.max(0, Math.min(1, +st.ext() || 0)); const j = v < .025 ? 0 : Math.min(1, .18 + v * 2.4); st.jawT = j; st.wideT = j ? .35 * Math.sin(t * 6.7) + .15 * Math.sin(t * 11.3) : 0; if (j > .7 && Math.random() < .02) st.nodT = .03; }
    else if (st.lip) { const v = st.lip.sample(now); st.jawT = v.jaw; st.wideT = v.wide; }
    else if (!st.speaking) { st.jawT = 0; st.wideT = 0; }
    st.jaw = damp(st.jaw, st.jawT, 22, dt); st.wide = damp(st.wide, st.wideT, 16, dt);
    st.smile = damp(st.smile, st.smileT, 4, dt);
    st.nod = damp(st.nod, st.nodT, 6, dt); st.nodT = damp(st.nodT, 0, 3, dt);
    st.gxT = st.lookX * .8; st.gyT = st.lookY * .6;
    st.gx = damp(st.gx, st.gxT, 6, dt); st.gy = damp(st.gy, st.gyT, 6, dt);
    u.uTime.value = t; sparkMat.uniforms.uTime.value = t * (st.reduced ? .4 : 1);
    u.uJaw.value = st.jaw; u.uWide.value = st.wide; u.uBlink.value = st.blink; u.uSmile.value = st.smile;
    if (st.force) { const f = st.force; if (f.jaw != null) st.jaw = f.jaw; if (f.blink != null) st.blink = f.blink; if (f.wide != null) st.wide = f.wide; if (f.yaw != null) { st.lookX = f.yaw; } u.uJaw.value = st.jaw; u.uBlink.value = st.blink; u.uWide.value = st.wide; }
    u.uGaze.value.set(st.gx, st.gy);
    u.uYaw.value = (.06 * Math.sin(t * .37) + .025 * Math.sin(t * .91)) * calm + st.lookX * .16;
    u.uPitch.value = (.025 * Math.sin(t * .29)) * calm + st.lookY * .07 + st.nod + st.jaw * .03;
    u.uRoll.value = .018 * Math.sin(t * .23) * calm;
    u.uBreath.value = Math.sin(t * 1.35) * calm;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------- lip-sync
  const VIS = {
    a: [.85, .1], 'á': [.85, .1], 'à': [.85, .1], 'â': [.7, .1], 'ã': [.7, .05], 'ä': [.7, .35],
    e: [.5, .5], 'é': [.55, .45], 'ê': [.45, .5], 'ẽ': [.45, .5], 'è': [.55, .45],
    i: [.25, .85], 'í': [.25, .85], 'ĩ': [.25, .8], 'ì': [.25, .85], 'ï': [.25, .85],
    o: [.6, -.6], 'ó': [.62, -.55], 'ô': [.5, -.65], 'õ': [.5, -.6], 'ò': [.62, -.55], 'ö': [.45, -.55],
    u: [.3, -.9], 'ú': [.3, -.9], 'ũ': [.3, -.85], 'ù': [.3, -.9], 'ü': [.28, -.8], 'ǚ': [.28, -.8], 'ǜ': [.28, -.8], 'ǘ': [.28, -.8], 'ǖ': [.28, -.8],
    'ā': [.85, .1], 'ǎ': [.85, .1], 'ē': [.5, .5], 'ě': [.5, .5], 'ī': [.25, .85], 'ǐ': [.25, .85], 'ō': [.6, -.6], 'ǒ': [.6, -.6], 'ū': [.3, -.9], 'ǔ': [.3, -.9],
    y: [.28, .6], 'ỹ': [.28, .55], w: [.25, -.9],
    m: [0, 0], b: [0, 0], p: [0, 0], f: [.1, .25], v: [.1, .25],
    "'": [.05, 0], ' ': [.06, 0], ',': [.02, 0], '.': [0, 0], '?': [0, 0], '!': [0, 0]
  };
  function visemeOf(ch) { return VIS[ch] || [.2, .15]; }
  function makeLip(text, rate) {
    const chars = [...(text || '').toLowerCase()];
    const base = 72 / (rate || 1);
    const dur = chars.map(c => c === ',' ? base * 3.2 : /[.?!;:]/.test(c) ? base * 4 : c === ' ' ? base * .9 : /[aeiouáéíóúâêôãõàäöüy]/.test(c) ? base * 1.15 : base * .8);
    const total = dur.reduce((a, b) => a + b, 0);
    let t0 = performance.now(), offset = 0, scale = 1;
    const starts = []; let acc = 0; for (const d of dur) { starts.push(acc); acc += d; }
    return {
      total,
      syncChar(ci) { if (ci >= 0 && ci < chars.length) { offset = starts[ci]; t0 = performance.now(); } },
      setProgress(f) { offset = f * total; t0 = performance.now(); },
      setScale(s) { scale = s; },
      sample(now) {
        const el = offset + (now - t0) / scale;
        if (el >= total) return { jaw: 0, wide: 0 };
        let i = 0; while (i < starts.length - 1 && starts[i + 1] <= el) i++;
        const [j, w] = visemeOf(chars[i]);
        const ph = (el - starts[i]) / dur[i];
        const env = Math.sin(Math.min(1, ph) * Math.PI) * .35 + .65;
        return { jaw: j * env * (1 + .12 * Math.sin(now * .03)), wide: w };
      }
    };
  }
  function speakStart(text, rate) { st.speaking = true; st.lip = makeLip(text, rate); st.smileT = .05; st.nodT = .035; kick(); return st.lip; }
  function speakEnd() { st.speaking = false; st.lip = null; st.smileT = .18; }
  function emphasize() { st.nodT = .05; }
  function setVoiceLevel(fn) { st.ext = fn || null; st.speaking = !!fn; st.smileT = fn ? .08 : .18; kick(); }
  function setSmile(v) { st.smileT = v; }
  function snapshotFace(canvas, size = 160) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const k = canvas.width / REF_W, sx = 280 * k, sy = 330 * k, sw = 970 * k;
    c.getContext('2d').drawImage(canvas, sx, sy, sw, sw, 0, 0, size, size);
    return c.toDataURL('image/jpeg', .86);
  }
  return { mount, setTeacher, speakStart, speakEnd, emphasize, setVoiceLevel, setSmile, snapshotFace, available: () => init() === true, _st: st, LAYOUT, REF_W, REF_H, CX, CY, U, bodyDepth, featureDepth, HW_TABLE: HW, lerpTable };
})();
