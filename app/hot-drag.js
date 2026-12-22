import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { dmgMin, gurpsHurt } from './util.js';
// Панель быстрых действий стола: откуда берется ячейка. Кнопка броска листа или окна персонажа перетаскивается на панель
// в этом или в другом окне программы. Модуль грузится при запуске: лист открыт и там, где стол еще не загружен
// (сама панель — table-hotbar.js, ленивая, со столом; до 22.12.2026 этот код жил в ней, и из окна без стола кнопка не перетаскивалась).
// VTT Workshop © Sardor Isakhodjaev
// кнопки бросков листа и окна персонажа, которые можно перетащить на панель
const SRC =
  'button[data-wroll], button[data-gdmg], button[data-roll], button[data-aroll], button[data-pr], button[data-qg], button[data-qd], button[data-qp], button[data-qr], button[data-tatk]';
const charHere = b => {
  const w = b.closest('[data-qcid]');
  if (w) return w.dataset.qcid;
  const st = G$.state;
  return st && st.view === 'char' && st.char ? st.char.id : '';
};
const label = b =>
  String(b.title || b.innerText || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
function fromButton(b) {
  const d = b.dataset,
    cid = charHere(b);
  if (d.wroll) {
    let sp = null;
    try {
      sp = JSON.parse(d.wroll);
    } catch (e) {
      return null;
    }
    return { kind: 'roll', spec: sp, name: sp.title || label(b), charId: cid };
  }
  if (d.gdmg) {
    const m = String(d.gdmg).match(/(\d+)d([+-]\d+)?(?:x(\d+))?/);
    if (!m) return null;
    const title = 'Урон: ' + (d.gdt || '');
    return {
      kind: 'roll',
      name: title,
      charId: cid,
      spec: {
        kind: 'expr',
        title,
        expr: m[3] ? `(${m[1]}d6${m[2] || ''})*${m[3]}` : `${m[1]}d6${m[2] || ''}`,
        ...dmgMin(d.gdmg),
        hurt: gurpsHurt(d.gdmg, 'torso'),
      },
    };
  }
  if (d.qg) {
    const [t, n] = d.qg.split('|');
    return { kind: 'quick', attrs: { qg: d.qg }, name: t, charId: cid, target: Number(n) };
  }
  if (d.qd) return { kind: 'quick', attrs: { qd: d.qd }, name: d.qd.split('|')[0], charId: cid };
  if (d.qp) return { kind: 'quick', attrs: { qp: d.qp }, name: label(b) || d.qp, charId: cid };
  // PF2e: проверки листа (восприятие, спасброски, навыки, инициатива) — то же окно модификаторов, что у листа
  if (d.pr && /^(per|init|save:|sk:)/.test(d.pr)) {
    const row = b.closest('tr, label, div'),
      nm = row && row.querySelector('small, td, span') ? row.querySelector('small, td, span').textContent.trim() : '';
    return {
      kind: 'quick',
      attrs: { qp: d.pr === 'init' ? 'per' : d.pr },
      name: (nm || label(b) || d.pr).replace(/\s+[А-Я]$/, '').slice(0, 40),
      charId: cid,
    };
  }
  if (d.pr) return { kind: 'click', sel: `[data-pr="${d.pr}"]`, name: label(b) || d.pr, charId: cid };
  if (d.qr !== undefined) return { kind: 'fom', skill: d.qr, name: d.qr || 'Навык +0', charId: cid };
  if (d.roll) return { kind: 'fom', skill: d.roll, name: d.roll, charId: cid };
  if (d.aroll) return { kind: 'click', sel: `[data-aroll="${d.aroll}"]`, name: label(b) || 'Атака', charId: cid };
  if (d.tatk !== undefined && TS.sel) {
    const tr = b.closest('tr, li, div');
    return {
      kind: 'tatk',
      tid: TS.sel.id,
      i: Number(d.tatk),
      name: `${TS.sel.name || 'Токен'}: ${label(tr && tr.querySelector('b') ? tr.querySelector('b') : b)}`,
    };
  }
  return null;
}
// перетаскивание кнопок бросков: кнопка становится перетаскиваемой при наведении (листы не правятся)
document.addEventListener(
  'mouseover',
  e => {
    const b = e.target.closest && e.target.closest(SRC);
    if (b && !b.draggable) b.draggable = true;
  },
  true
);
document.addEventListener(
  'dragstart',
  e => {
    const b = e.target.closest && e.target.closest(SRC);
    if (!b || !e.dataTransfer) return;
    const o = fromButton(b);
    if (!o) return;
    e.dataTransfer.setData('text/vtt-hot', JSON.stringify(o));
    e.dataTransfer.effectAllowed = 'copy';
  },
  true
);
export { fromButton };
