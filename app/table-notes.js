import { TS, scr } from './table-state.js';
import { HTM, $, esc, icon, toast, uid } from './util.js';
import { G$ } from './reg.js';
import { LorePv } from './lore-pv.js';
// Стол: заметки на карте — булавки с названием и текстом. Видят все или только ведущий; открываются щелчком.
// Хранятся в сцене: sc.notes = [{ id, x, y, title, text, gm, lore: { book, page } }].
// Заметка со страницей лора (lore): наведение показывает начало страницы, у ведущего «Открыть» — окно записи;
// игрок читает страницу из своей копии лора (Lore.read 'player': без страниц ведущему и закрытых секретов). Булавки — слой поверх полотна (уходят игрокам вместе со сценой).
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
      key = N.map(n => n.id + '|' + n.gm + '|' + n.title + '|' + (n.lore ? n.lore.page : '')).join(',');
    if (!L._on) {
      L._on = true;
      L.addEventListener('click', e => {
        const b = e.target.closest('[data-tnote]');
        if (b) open(b.dataset.tnote);
      });
      L.addEventListener('pointerdown', e => e.target.closest('[data-tnote]') && e.stopPropagation());
      // превью страницы лора у заметки со ссылкой
      L.addEventListener('mouseover', e => {
        const b = e.target.closest('[data-tnote]'),
          n = b && list().find(x => x.id === b.dataset.tnote);
        if (n && n.lore && G$.Lore) LorePv.showPage(b, n.lore, TS.player ? 'players' : 'gm');
      });
      L.addEventListener('mouseout', e => e.target.closest('[data-tnote]') && LorePv.hide());
    }
    if (L._key !== key) {
      L._key = key;
      L.morphHTML = N.map(
        n =>
          HTM`<button type="button" class="tb-pin${n.gm ? ' gm' : ''}${n.lore ? ' lore' : ''}" data-tnote="${esc(n.id)}"${n.lore ? '' : ` data-tip="${esc(n.title || 'Заметка')}${n.gm ? ' (видит только ведущий)' : ''}"`}>${icon(n.lore ? 'u-lore' : 'u-pin')}<span>${esc(n.title || 'Заметка')}</span></button>`
      ).join('');
    }
    for (const n of N) {
      const b = L.querySelector(`[data-tnote="${CSS.escape(n.id)}"]`);
      if (!b) continue;
      const q = scr(n.x, n.y);
      b.style.left = Math.round(r.left - c.left + q[0]) + 'px';
      b.style.top = Math.round(r.top - c.top + q[1]) + 'px';
    }
  }
  // страница лора заметки: { b, p } или null
  const pageOf = n => {
    const L = G$.Lore,
      b = L && n.lore && L.book(n.lore.book);
    return { b, p: b && (b.pages || []).find(x => x.id === n.lore.page) };
  };
  function add(x, y, lore) {
    const n = { id: uid(), x, y, title: 'Заметка ' + (list().length + 1), text: '', gm: true };
    if (lore && lore.book && lore.page) {
      n.lore = { book: lore.book, page: lore.page };
      if (lore.title) n.title = String(lore.title).slice(0, 120);
    }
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
    if (TS.player && T.puz.shut(n)) return T.puz.play(n);
    const L = layer(),
      box = document.createElement('div');
    box.className = 'tb-note';
    box.dataset.tnotebox = n.id;
    const lp = n.lore ? pageOf(n) : { p: null };
    box.innerHTML = TS.player
      ? HTM`<header><b>${esc(n.title || 'Заметка')}</b><button type="button" class="x" data-tnx="1" data-tip="Закрыть" aria-label="Закрыть">${icon('close')}</button></header><div class="tb-nt">${esc(n.text || '').replace(/\n/g, '<br>')}</div>${n.lore ? '<div class="tb-nlore rx-view"></div>' : ''}`
      : HTM`<header><b>Заметка на карте</b><button type="button" class="x" data-tnx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>\
        <label class="f">Название<input data-tnf="title" value="${esc(n.title || '')}"></label>\
        <label class="f">Текст<textarea rows="5" data-tnf="text">${esc(n.text || '')}</textarea></label>\
        <label class="chk"><input type="checkbox" data-tnf="gm"${n.gm ? ' checked' : ''}><span>Видит только ведущий</span></label>${T.puz.row(n)}\
        <div class="tb-nlink small">${
          n.lore
            ? lp.p
              ? HTM`${icon('u-lore')}<b>${esc(lp.p.title)}</b>${lp.p.gm ? ' <span class="muted">(только ведущему: игроки увидят только заметку)</span>' : ''}\
                <span class="row gap"><button type="button" class="btn ghost sm" data-tnlore="open">Открыть</button><button type="button" class="btn ghost sm" data-tnlore="pick">Другая страница</button><button type="button" class="btn ghost sm" data-tnlore="off">Отвязать</button></span>`
              : HTM`<span class="muted">Страница лора не найдена: возможно, ее удалили.</span> <button type="button" class="btn ghost sm" data-tnlore="pick">Другая страница</button><button type="button" class="btn ghost sm" data-tnlore="off">Отвязать</button>`
            : HTM`<button type="button" class="btn ghost sm" data-tnlore="pick">${icon('u-lore')}Связать со страницей лора</button>`
        }</div>\
        <div class="row gap"><button type="button" class="btn sm" data-tnx="1">Готово</button><button type="button" class="btn danger sm" data-tndel="${esc(n.id)}">${icon('delete')}Убрать</button></div>`;
    (L ? L.parentElement : TS.root).appendChild(box);
    const r = TS.cv.getBoundingClientRect(),
      c = box.parentElement.getBoundingClientRect(),
      q = scr(n.x, n.y),
      px = r.left - c.left + q[0],
      py = r.top - c.top + q[1];
    box.style.left = Math.max(8, Math.min(c.width - 300, px + 18)) + 'px';
    box.style.top = Math.max(8, Math.min(c.height - 260, py - 10)) + 'px';
    box.addEventListener('pointerdown', e => e.stopPropagation());
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tnx) return shut();
      if (b.dataset.tnlore === 'open' && n.lore) return G$.Lore && G$.Lore.openWindow({ book: n.lore.book, id: n.lore.page });
      if (b.dataset.tnlore === 'off') {
        delete n.lore;
        T.save();
        place();
        return open(n.id);
      }
      if (b.dataset.tnlore === 'pick')
        return LorePv.pick(
          'Страница лора для заметки',
          'Наведение на булавку покажет начало страницы. Игроки прочтут ее, если она им видна.'
        ).then(r => {
          if (!r) return;
          // название по умолчанию («Заметка 3») меняется на название страницы
          if (!n.title || /^Заметка \d+$/.test(n.title)) n.title = r.title;
          n.lore = { book: r.book, page: r.page };
          T.save();
          place();
          open(n.id);
        });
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
    // игрок: текст страницы из своей копии лора — только видимое ему
    const lb = box.querySelector('.tb-nlore');
    if (lb && G$.Lore)
      G$.Lore.ensure().then(() => {
        const r = G$.Lore.read(n.lore.book, n.lore.page, 'players');
        if (!lb.isConnected) return;
        if (!r) return lb.remove();
        lb.morphHTML = HTM`<h4>${esc(r.title)}</h4>${r.html.replace(/<a [^>]*>([^<]*)<\/a>/g, '$1')}`;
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
          `<button type="button" class="tb-ib wide" data-tnotego="${esc(n.id)}" data-tip="Показать на карте">${icon(n.gm ? 'u-hide' : 'u-show')}${esc(n.title || 'Заметка')}</button>`
      ).join('')}${
        N.length
          ? `<button type="button" class="tb-ib wide" data-tnoteall="1" data-tip="Всем заметкам: видят все или только ведущий">${icon('u-show-players')}Видимость всех</button>`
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
