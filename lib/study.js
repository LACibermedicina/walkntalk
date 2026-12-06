/* Walk n' Talk · leitura do progresso salvo no servidor
   - revisões espaçadas vencidas (etapas já validadas cuja data de revisão chegou)
   - prática do dia no fuso do aluno
   - tarefas da turma: validação e conclusão
   - texto do lembrete diário */
'use strict';
const { GOAL_KEYS } = require('./catalog');

const VALID = 85;
const ITEM = new RegExp(`^(${GOAL_KEYS.join('|')})\\.(\\d{1,2})$`);
const s = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

/** etapas validadas com revisão vencida, por idioma */
function dueReviews(state, now = Date.now()) {
  const out = {};
  for (const [lang, l] of Object.entries(state?.langs || {})) {
    const n = Object.values(l.st || {}).filter(r => r && r.b >= VALID && r.due && r.due <= now).length;
    if (n) out[lang] = n;
  }
  return out;
}
/** chave do dia local (AAAA-MM-DD) para um deslocamento de fuso em minutos (Date.getTimezoneOffset) */
function localDay(now, tz = 180) { return new Date(now - tz * 60e3).toISOString().slice(0, 10); }
function localHour(now, tz = 180) { return new Date(now - tz * 60e3).getUTCHours(); }
function practicedToday(state, tz, now = Date.now()) { const r = state?.days?.[localDay(now, tz)]; return !!(r && (r.att > 0 || r.sec >= 60)); }

/** valida uma tarefa criada pelo professor */
function validTask(b) {
  const title = s(b.title, 80); if (!title) throw new Error('Dê um título à tarefa');
  const items = [...new Set((Array.isArray(b.items) ? b.items : []).map(x => String(x)))];
  if (!items.length) throw new Error('Escolha ao menos uma etapa');
  if (items.length > 20) throw new Error('Use no máximo 20 etapas por tarefa');
  for (const k of items) { const m = k.match(ITEM); if (!m || +m[2] > 42) throw new Error(`Etapa inválida: ${k}`); }
  let due = '';
  if (b.due) { due = String(b.due).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || isNaN(Date.parse(due))) throw new Error('Prazo inválido (use AAAA-MM-DD)'); }
  return { title, note: s(b.note, 300), items, due };
}
/** quais etapas da tarefa o aluno já validou (≥ 85%) */
function taskProgress(task, state) {
  const st = state?.langs?.[task.lang]?.st || {};
  const items = task.items.map(k => ({ k, b: st[k]?.b || 0, ok: (st[k]?.b || 0) >= VALID }));
  return { done: items.filter(i => i.ok).length, total: items.length, items };
}
/** tarefas abertas de um aluno: das turmas dele, com prazo não vencido há mais de 14 dias */
function openTasks(db, u, now = Date.now()) {
  const mine = new Set(u.turmas || []);
  return Object.values(db.tasks).filter(t => mine.has(t.turma) && db.turmas[t.turma]?.active !== false && (!t.due || Date.parse(t.due) + 15 * 864e5 > now))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || b.createdAt - a.createdAt);
}

/** texto do lembrete: revisões vencidas, tarefas pendentes ou a meta do dia */
function reminderText(db, u, state, now = Date.now()) {
  const tz = u.reminder?.tz ?? 180;
  const due = Object.values(dueReviews(state, now)).reduce((a, b) => a + b, 0);
  const pend = openTasks(db, u, now).filter(t => taskProgress(t, state).done < t.items.length);
  const name = (u.name || '').split(' ')[0];
  const done = practicedToday(state, tz, now);
  if (!due && !pend.length && done) return null;
  const parts = [];
  if (due) parts.push(`${due} revisão${due > 1 ? 'ões' : ''} espaçada${due > 1 ? 's' : ''} pronta${due > 1 ? 's' : ''}`);
  if (pend.length) parts.push(`${pend.length} tarefa${pend.length > 1 ? 's' : ''} da turma`);
  const body = parts.length ? `Você tem ${parts.join(' e ')}. Dez minutos já fazem diferença.` : 'Sua meta de hoje ainda está aberta. Que tal uma frase em voz alta agora?';
  return { title: name ? `${name}, hora de praticar` : 'Hora de praticar', body, view: due ? 'review' : pend.length ? 'hoje' : 'rota', due, tasks: pend.length };
}
module.exports = { VALID, dueReviews, localDay, localHour, practicedToday, validTask, taskProgress, openTasks, reminderText };
