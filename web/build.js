/* Walk n' Talk · build do front-end (Node, sem dependências extras)
   Gera public/index.html (arquivo único com three.js e imagens embutidas),
   public/sw.js e public/manifest.webmanifest, e copia o painel /admin.
   Uso: npm install && npm run build */
'use strict';
const fs = require('fs');
const path = require('path');
const R = path.resolve(__dirname, '..');
const rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const version = require(path.join(R, 'package.json')).version;
const src = 'web/src/';
const files = ['teachers.js', 'data.js', 'avatar.js', 'portraits.js', 'engine.js', 'agora.js', 'ux.js', 'app-core.js', 'app-views.js'];
const fabio = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(R, 'web/assets/fabio.jpg')).toString('base64');
const thumbs = JSON.parse(rd('web/assets/thumbs.json'));
const parts = {
  CSS: rd(src + 'styles.css'),
  THREE: rd('node_modules/three/build/three.min.js'),
  ASSETS: 'const ASSETS=' + JSON.stringify({ fabio, thumbs }) + ';',
  APP: `'use strict';{\nconst APP_VERSION=${JSON.stringify(version)};\n` + files.map(f => rd(src + f)).join('\n') + '\n}'
};
let html = rd(src + 'index.src.html');
for (const [k, v] of Object.entries(parts)) html = html.replace(`/*@@${k}@@*/`, () => k === 'CSS' ? v : v.replace(/<\/script/gi, '<\\/script'));
const out = path.join(R, 'public'); fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'sw.js'), rd('web/pwa/sw.template.js').replace(/__VERSION__/g, version));
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), rd('web/pwa/manifest.webmanifest'));
fs.writeFileSync(path.join(out, 'admin.html'), rd('web/admin/admin.html').replace(/__VERSION__/g, version));
// catálogo das etapas base (títulos por idioma e objetivo) para o painel montar as tarefas
const { ROUTES, GOALS } = require('vm').runInNewContext(rd(src + 'data.js') + '\n;({ ROUTES, GOALS })');
const catalog = { version, goals: Object.fromEntries(Object.entries(GOALS).map(([k, g]) => [k, g.short])), routes: {} };
for (const [lang, goals] of Object.entries(ROUTES)) catalog.routes[lang] = Object.fromEntries(Object.entries(goals).map(([g, list]) => [g, list.map(x => ({ t: x.t, c: x.c, s: x.s }))]));
fs.writeFileSync(path.join(out, 'catalog.json'), JSON.stringify(catalog));
console.log(`Walk n' Talk ${version}: public/index.html ${Math.round(html.length / 1024)} KB, sw.js, manifest, admin.html, catalog.json`);
