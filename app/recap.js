import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { $, esc, icon, toast, uid } from './util.js';
// «Собрать итоги сессии»: черновик из ленты чата и журнала боев с отметки начала сессии. Ничего не сохраняется само:
// ведущий правит текст и сам нажимает «Сохранить в итоги сессии» (хроника кампании) или копирует его.
// Отметка начала — время «Начать сессию» у идущей сессии хроники (sess.t0); нет такой — начало сегодняшнего дня,
// время можно поправить в окне. Источники: чат (kv «chat-log»), журнал боев (turn.js, kv «combat-log»).
// Критические броски берутся по итогу броска, который записала сама система («Критический успех», «Критический провал»).
// VTT Workshop © Sardor Isakhodjaev
reg({ Recap: () => Recap });
const z = n => String(n).padStart(2, '0');
const local = t => {
  const d = new Date(t);
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};
const hm = t => {
  const d = new Date(t);
  return z(d.getHours()) + ':' + z(d.getMinutes());
};
const SERVICE = /^(Ход: |Таблица: |Команды$|Бросок$)/;
async function build(since) {
  const msgs = (G$.Chat ? await G$.Chat.load() : []).filter(m => m.t >= since && m.vis !== 'self'),
    fights = (G$.Turn ? await G$.Turn.log() : []).filter(f => (f.t1 || f.t0) >= since);
  const who = new Set();
  msgs.forEach(m => m.who && !SERVICE.test(m.who) && m.who !== 'Ведущий' && who.add(m.who));
  const out = [`Итоги сессии (черновик), с ${G$.Qol.dt(since)}`, ''];
  out.push('Участники: ' + (who.size ? [...who].join(', ') : 'по ленте чата не определить — впиши сам'));
  out.push('');
  out.push('Бои:');
  if (fights.length)
    fights.forEach(f =>
      out.push(
        `— ${f.scene || 'сцена'}${f.enc ? ', ' + f.enc : ''} (${hm(f.t0)}): раундов ${f.rounds}; участники: ${(f.who || []).join(', ') || '—'}; повержены: ${
          (f.down || []).join(', ') || 'никто'
        }`
      )
    );
  else out.push('— боев на столе с этой отметки не записано');
  const crit = msgs.filter(m => m.kind === 'roll' && /критическ/i.test(m.verdict || ''));
  out.push('');
  out.push('Заметные броски:');
  if (crit.length) crit.forEach(m => out.push(`— ${m.who || 'Бросок'}: ${m.title || ''} — ${m.verdict} (${m.total})`));
  else out.push('— критических успехов и провалов в ленте нет');
  const tabs = msgs.filter(m => m.kind === 'sys' && /^Таблица: /.test(m.who || ''));
  if (tabs.length) {
    out.push('');
    out.push('Случайные таблицы:');
    tabs.forEach(m => out.push(`— ${m.who.replace(/^Таблица: /, '')}: ${String(m.text).replace(/\n/g, '; ')}`));
  }
  // журнал кампании (camp-log.js): опыт, добыча, деньги, повышения уровня, итоги массового боя, сцены и время — данными, без разбора текста
  const ev = G$.CampLog ? await G$.CampLog.since(since) : [],
    scenes = [...new Set(ev.filter(e => e.kind === 'scene').map(e => e.text.replace(/^Сцена: /, '')))],
    mins = ev.filter(e => e.kind === 'time').reduce((n, e) => n + (Number((e.data || {}).min) || 0), 0),
    gains = ev.filter(e => ['xp', 'loot', 'money', 'level', 'mass'].includes(e.kind));
  out.push('');
  out.push('Сцены:');
  out.push(scenes.length ? '— ' + scenes.join(' → ') : '— смены сцен на столе с этой отметки не записано');
  out.push('');
  out.push('Прошло времени: ' + (mins ? G$.CampLog.fmtMin(mins) : 'на календаре не двигалось'));
  const OWN = /^(Награда|Повышение уровня|Массовый бой)/,
    gain = msgs.filter(
      m => m.kind !== 'roll' && !SERVICE.test(m.who || '') && !OWN.test(m.who || '') && /опыт|получ|наград|добыч/i.test(m.text || '')
    );
  out.push('');
  out.push('Опыт и предметы:');
  gains.forEach(e => out.push(`— ${hm(e.t)} ${e.text}`));
  gain.forEach(m => out.push(`— ${m.who}: ${String(m.text).split(String.fromCharCode(10)).join('; ')}`));
  if (!gains.length && !gain.length) out.push('— записей о выдаче нет: впиши сам, если что-то раздавалось');
  out.push('');
  out.push(
    `Всего в ленте с отметки: бросков ${msgs.filter(m => m.kind === 'roll').length}, сообщений ${msgs.filter(m => m.kind !== 'roll').length}.`
  );
  return out.join('\n');
}
const sessOf = B => ((B && B.chron && B.chron.sess) || []).slice().sort((a, b) => (b.n || 0) - (a.n || 0));
async function open(b) {
  if (G$.Lore) await G$.Lore.ensure();
  const d = (b && b.dataset) || {},
    st = G$.state || {},
    bookId = d.book || (st.view === 'table' ? TS.store.camp : '') || '',
    B = bookId && G$.Lore ? G$.Lore.book(bookId) : null,
    S = sessOf(B),
    cur = S.find(x => x.id === d.sess) || S.find(x => x.status === 'playing') || null,
    day0 = new Date();
  day0.setHours(0, 0, 0, 0);
  // since — отметка начала, если сессию уже закрыли (конец сетевой игры): у закрытой t0 сброшено
  const t0 = Number(d.since) || (cur && cur.t0) || 0;
  let since = t0 || day0.getTime();
  const text = await build(since);
  const box = G$.Rules.modal(
    '<h2>Итоги сессии: черновик</h2>' +
      `<div class="row gap wrap"><label class="f">Собирать с<input type="datetime-local" data-rcf="since" value="${local(since)}"></label>` +
      `<button type="button" class="btn ghost sm" data-rc="again" data-tip="Собрать заново с этого времени: правки в тексте пропадут">${icon('update')}Собрать заново</button></div>` +
      `<p class="muted small">${t0 ? 'Отметка — время «Начать сессию» в хронике.' : 'Идущей сессии в хронике нет: взято начало сегодняшнего дня.'} Текст можно править, сам он не сохраняется.</p>` +
      `<textarea class="rc-t" rows="16" aria-label="Черновик итогов">${esc(text)}</textarea>` +
      '<div class="row gap wrap">' +
      (B
        ? `<label class="f">Куда сохранить<select data-rcf="sess">${S.map(
            x => `<option value="${x.id}"${cur && x.id === cur.id ? ' selected' : ''}>Сессия ${x.n}: ${esc(x.title || '')}</option>`
          ).join(
            ''
          )}<option value="__new"${d.sess === '__new' || !(cur || S.length) ? ' selected' : ''}>Новая сессия</option></select></label>` +
          `<button type="button" class="btn" data-rc="save">${icon('check')}Сохранить в итоги сессии</button>`
        : '<span class="muted small">Кампания не выбрана: текст можно только скопировать.</span>') +
      `<button type="button" class="btn ghost sm" data-rc="copy">${icon('copy')}Скопировать</button></div>`,
    'wide rcm'
  );
  const ta = $('.rc-t', box);
  box.onclick = async e => {
    const t = e.target.closest('[data-rc]');
    if (!t) return;
    if (t.dataset.rc === 'again') {
      const v = new Date($('[data-rcf="since"]', box).value).getTime();
      if (v) since = v;
      ta.value = await build(since);
      return;
    }
    if (t.dataset.rc === 'copy') {
      try {
        await navigator.clipboard.writeText(ta.value);
        toast('Черновик скопирован');
      } catch (er) {
        ta.select();
        toast('Выдели текст и скопируй: Ctrl+C');
      }
      return;
    }
    if (t.dataset.rc === 'save' && B) {
      B.chron = B.chron || {};
      B.chron.sess = B.chron.sess || [];
      const id = $('[data-rcf="sess"]', box).value;
      let x = B.chron.sess.find(y => y.id === id);
      if (!x) {
        const n = B.chron.sess.reduce((m, y) => Math.max(m, y.n || 0), 0) + 1;
        x = { id: uid(), n, title: 'Сессия ' + n, date: new Date().toISOString().slice(0, 10), status: 'played', min: 0, html: '', gm: '' };
        B.chron.sess.push(x);
      }
      x.html =
        (x.html && x.html !== '<p></p>' ? x.html : '') +
        ta.value
          .split(/\n/)
          .map(l => (l.trim() ? `<p>${esc(l)}</p>` : ''))
          .join('');
      G$.Lore.save();
      await G$.Lore.flush();
      const m = $('#mdl');
      if (m) m.remove();
      toast(`Итоги сохранены: сессия ${x.n}`);
      // хроника открыта — показать сессию с сохраненным текстом
      if (st.view === 'chron') G$.go('chron', { chronBook: B.id, chronSec: 'sess', chronCur: x.id });
    }
  };
}
G$.Qol.act('recap', open);
const Recap = { open, build };
export { Recap };
