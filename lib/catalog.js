/* Walk n' Talk · catálogo mínimo para validar conteúdo no servidor
   (as definições completas de fonemas e frases ficam em web/src/data.js) */
'use strict';
const LANG_KEYS = ['en', 'es', 'it', 'de', 'zh', 'gn'];
const GOAL_KEYS = ['career', 'travel', 'daily', 'interviews', 'health'];
const PH_KEYS = {
  en: ['th', 'dh', 'ae', 'ih', 'r', 'h', 'uh', 'fin', 'dl', 'schwa'],
  es: ['rr', 'x', 'vow', 'ti', 'll', 'lfin', 'bv'],
  it: ['gem', 'gli', 'gn', 'z', 'vfin', 'r'],
  de: ['ich', 'ach', 'ue', 'oe', 'r', 'long', 'fin', 'z'],
  zh: ['t1', 't2', 't3', 't4', 'retro', 'asp', 'alv', 'ue', 'nasal'],
  gn: ['puso', 'y', 'nasal', 'stress', 'mb', 'ch']
};
const s = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const isHan = c => /\p{Script=Han}/u.test(c);

/** valida uma etapa de conteúdo; devolve a etapa limpa ou lança erro com a explicação */
function validStage(x, lang) {
  if (!LANG_KEYS.includes(lang)) throw new Error('idioma inválido');
  const st = { t: s(x.t, 60), c: s(x.c, 80), s: s(x.s, 180), tr: s(x.tr, 220), a: s(x.a, 180), ph: '', py: '' };
  if (st.s.length < 3) throw new Error('frase-alvo vazia');
  if (!st.t) st.t = 'Etapa da escola';
  const low = st.s.toLowerCase();
  const parts = s(x.ph, 400).split('|').map(p => {
    const [k0, ws] = p.split(':'); const k = (k0 || '').trim();
    if (!k || !ws) return null;
    if (!PH_KEYS[lang].includes(k)) throw new Error(`fonema desconhecido: ${k}`);
    const w = ws.split(',').map(z => z.trim()).filter(Boolean);
    const miss = w.filter(z => !low.includes(z.toLowerCase()));
    if (miss.length) throw new Error(`palavra(s) fora da frase: ${miss.join(', ')}`);
    return w.length ? `${k}:${w.join(',')}` : null;
  }).filter(Boolean);
  if (!parts.length) throw new Error('marque ao menos um fonema no formato chave:palavra');
  st.ph = parts.join('|');
  if (lang === 'zh') {
    const n = [...st.s].filter(isHan).length; st.py = s(x.py, 400).replace(/\s+/g, ' ');
    if (st.py.split(' ').length !== n) throw new Error(`o pinyin precisa ter ${n} sílabas (uma por caractere)`);
  }
  if (x.id) st.id = s(x.id, 24).replace(/[^A-Za-z0-9_-]/g, '');
  return st;
}
module.exports = { LANG_KEYS, GOAL_KEYS, PH_KEYS, validStage };
