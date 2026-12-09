import { TS } from './table-state.js';
import { HTM, $, esc, icon, toast, uid } from './util.js';
// Стол: заметки на карте — булавки с названием и текстом. Видят все или только ведущий; открываются щелчком.
// Хранятся в сцене: sc.notes = [{ id, x, y, title, text, gm }]. Булавки — слой поверх полотна (уходят игрокам вместе со сценой).
// Инструмент «Заметки» (N): щелчок по карте ставит новую заметку. VTT Workshop © Sardor Isakhodjaev
function makeNotes(T) {
  // без заметок поле в сцене не появляется: иначе пустой список попадал бы в историю отмены как правка
  const list = () => (TS.sc && TS.sc.notes) || [];
  const layer = () => TS.root && $('.tb-notes', TS.root);
  // булавки по текущему виду карты
  // замер раскладки (getBoundingClientRect) — в следующем кадре, один раз на кадр: панель стола зовет place() после каждой пересборки,
  // и немедленный замер заставлял браузер пересчитывать раскладку посреди нее
  let rq = 0;
  function place() {
    const L = layer();
    if (!L || !TS.sc || !TS.cv) return;
    // нет заметок и нечего стирать — без замеров
    if (!list().length && !L._key) return;
    if (rq) return;
    rq = requestAnimationFrame(() => {
      rq = 0;
      placeNow();
    });
  }
  function placeNow() {
    const L = layer();
    if (!L || !TS.sc || !TS.cv) return;
    const N = list().filter(n => !(TS.player && n.gm)),
      r = TS.cv.getBoundingClientRect(),
      c = L.getBoundingClientRect(),
      key = N.map(n => n.id + '|' + n.gm + '|' + n.title).join(',');
    if (!L._on) {
      L._on = true;
      L.addEventListener('click', e => {
        const b = e.target.closest('[data-tnote]');
        if (b) open(b.dataset.tnote);
      });
      L.addEventListener('pointerdown', e => e.target.closest('[data-tnote]') && e.stopPropagation());
    }
    if (L._key !== key) {
      L._key = key;
      L.innerHTML = N.map(
        n =>
          HTM`<button type="button" class="tb-pin${n.gm ? ' gm' : ''}" data-tnote="${esc(n.id)}" title="${esc(n.title || 'Заметка')}${n.gm ? ' (видит только ведущий)' : ''}">${icon('u-pin')}<span>${esc(n.title || 'Заметка')}</span></button>`
      ).join('');
    }
    for (const n of N) {
      const b = L.querySelector(`[data-tnote="${CSS.escape(n.id)}"]`);
      if (!b) continue;
      b.style.left = Math.round(r.left - c.left + TS.view.x + n.x * TS.view.s) + 'px';
      b.style.top = Math.round(r.top - c.top + TS.view.y + n.y * TS.view.s) + 'px';
    }
  }
  function add(x, y) {
    const n = { id: uid(), x, y, title: 'Заметка ' + (list().length + 1), text: '', gm: true };
    (TS.sc.notes = TS.sc.notes || []).push(n);
    T.save();
    place();
    open(n.id, true);
    return n;
  }
  // карточка заметки: у ведущего — правка, у игроков — чтение
  function open(id, fresh) {
    const n = list().find(x => x.id === id);
    shut();
    if (!n) return;
    const L = layer(),
      box = document.createElement('div');
    box.className = 'tb-note';
    box.dataset.tnotebox = n.id;
    box.innerHTML = TS.player
      ? HTM`<header><b>${esc(n.title || 'Заметка')}</b><button type="button" class="x" data-tnx="1" title="Закрыть">${icon('close')}</button></header><div class="tb-nt">${esc(n.text || '').replace(/\n/g, '<br>')}</div>`
      : HTM`<header><b>Заметка на карте</b><button type="button" class="x" data-tnx="1" title="Закрыть (Esc)">${icon('close')}</button></header>\
        <label class="f">Название<input data-tnf="title" value="${esc(n.title || '')}"></label>\
        <label class="f">Текст<textarea rows="5" data-tnf="text">${esc(n.text || '')}</textarea></label>\
        <label class="chk"><input type="checkbox" data-tnf="gm"${n.gm ? ' checked' : ''}><span>Видит только ведущий</span></label>\
        <div class="row gap"><button type="button" class="btn sm" data-tnx="1">Готово</button><button type="button" class="btn danger sm" data-tndel="${esc(n.id)}">${icon('delete')}Убрать</button></div>`;
    (L ? L.parentElement : TS.root).appendChild(box);
    const r = TS.cv.getBoundingClientRect(),
      c = box.parentElement.getBoundingClientRect(),
      px = r.left - c.left + TS.view.x + n.x * TS.view.s,
      py = r.top - c.top + TS.view.y + n.y * TS.view.s;
    box.style.left = Math.max(8, Math.min(c.width - 300, px + 18)) + 'px';
    box.style.top = Math.max(8, Math.min(c.height - 260, py - 10)) + 'px';
    box.addEventListener('pointerdown', e => e.stopPropagation());
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tnx) return shut();
      if (b.dataset.tndel) {
        TS.sc.notes = list().filter(x => x.id !== n.id);
        T.save();
        shut();
        return place();
      }
    });
    box.addEventListener('input', e => {
      const f = e.target.dataset.tnf;
      if (!f) return;
      n[f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      T.save();
      place();
    });
    if (fresh) {
      const i = box.querySelector('[data-tnf="title"]');
      if (i) {
        i.focus();
        i.select();
      }
    }
  }
  function shut() {
    const o = TS.root && $('.tb-note', TS.root);
    if (o) o.remove();
  }
  // строка инструмента: список заметок сцены (щелчок — показать на карте)
  function subBar(tip) {
    const N = list();
    return (
      HTM`<div class="tb-nl"><small>Заметки сцены: ${N.length}</small>${N.map(
        n =>
          `<button type="button" class="tb-ib wide" data-tnotego="${esc(n.id)}" title="Показать на карте">${icon(n.gm ? 'u-hide' : 'u-show')}${esc(n.title || 'Заметка')}</button>`
      ).join('')}${
        N.length
          ? `<button type="button" class="tb-ib wide" data-tnoteall="1" title="Всем заметкам: видят все или только ведущий">${icon('u-show-players')}Видимость всех</button>`
          : ''
      }</div>` + tip('Щелчок по карте — новая заметка. Щелчок по булавке — открыть. Заметки «только ведущему» игроки не видят.')
    );
  }
  function click(b) {
    if (b.dataset.tnotego) {
      const n = list().find(x => x.id === b.dataset.tnotego);
      if (n) {
        TS.view.x = TS.cv.clientWidth / 2 - n.x * TS.view.s;
        TS.view.y = TS.cv.clientHeight / 2 - n.y * TS.view.s;
        T.draw();
        open(n.id);
      }
      return true;
    }
    if (b.dataset.tnoteall) {
      const N = list(),
        gm = !N.every(n => n.gm);
      N.forEach(n => (n.gm = gm));
      T.save();
      place();
      T.setTool(TS.tool);
      toast(gm ? 'Все заметки — только ведущему' : 'Все заметки видят игроки');
      return true;
    }
    return false;
  }
  return { place, add, open, shut, subBar, click, list };
}
export { makeNotes };
