import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, esc, icon } from './util.js';
import { Pop } from './table-pop.js';
import { SIDES, sideDef, sideName } from './token-side.js';
// Стол: компактные окна у места действия (table-pop.js) — атака по цели, настройки токена, быстрые настройки сцены.
// Поля и кнопки в них те же, что в боковой панели (те же data-атрибуты), поэтому разбирают их обычные обработчики стола.
// T — доступ к состоянию и функциям стола. VTT Workshop © Sardor Isakhodjaev
function makeMenus(T) {
  const { chars } = TS;
  // прямоугольник токена на экране
  function tokRect(t) {
    const r = TS.cv.getBoundingClientRect(),
      s = (Number(t.size) || 1) * T.cell() * TS.view.s,
      x = r.left + TS.view.x + t.x * TS.view.s,
      y = r.top + TS.view.y + t.y * TS.view.s;
    return { left: x, top: y, right: x + s, bottom: y + s };
  }
  // события окна идут в обработчики стола; after — перерисовать окно после действия
  function wire(box, after) {
    if (!box) return box;
    box.addEventListener('input', e => T.onField(e, false));
    box.addEventListener('change', async e => {
      await T.onField(e, true);
      if (after) setTimeout(after, 0);
    });
    box.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b || b.dataset.popx || b.dataset.popgo) return;
      await T.onClick(e);
      if (after) after();
    });
    return box;
  }
  const pick = t => {
    TS.sel = t;
    TS.multi = [];
    TS.selLight = TS.selDraw = TS.selWall = null;
    T.panel();
    T.draw();
  };
  // ---------- атака по цели ----------
  function attack(t, anchor) {
    if (!t || !t.charId || !chars[t.charId]) return null;
    pick(t);
    const html = () => T.attackPop(t);
    const box = Pop.open(anchor || tokRect(t), html(), { title: 'Атака: ' + (t.name || 'токен'), id: 'atk', cls: 'tb-pop-atk' });
    return wire(box, () => Pop.id === 'atk' && TS.sc.tokens.includes(t) && TS.sel === t && Pop.fill(html()));
  }
  // ---------- настройки токена ----------
  function token(t, anchor) {
    if (!t) return null;
    pick(t);
    const ch = t.charId && chars[t.charId],
      u = esc(TS.sc.grid.unitName || ''),
      hpN = G$.Sys && G$.Sys.engineOf(TS.sc.csys) === 'gurps4' ? 'Хиты (ЕЖ)' : 'Хиты';
    const html = HTM`<div class="grid2 small"><label class="f">Имя<input data-tt="name" value="${esc(t.name || '')}"></label>\
      <label class="f" title="0,5 — крошечное существо (меньше клетки)">Размер, клеток<input type="number" min="0.5" step="0.5" max="6" data-tt="size" value="${t.size}"></label>\
      <label class="f tb-span" title="Цвет кольца на карте. Скрытого игроки видят как нейтрала">Сторона<select data-tt="side"><option value="">Авто: ${sideName(sideDef(t)).toLowerCase()}</option>${SIDES.map(
        ([k, n]) => `<option value="${k}"${t.side === k ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>${
        ch
          ? ''
          : HTM`<label class="f">${hpN}<input type="number" data-thp="v" value="${t.hp ? t.hp.v : ''}"></label><label class="f">Макс.<input type="number" data-thp="max" value="${t.hp ? t.hp.max : ''}"></label>`
      }</div>\
      <label class="chk"><input type="checkbox" data-tt="hidden"${t.hidden ? ' checked' : ''}><span>Скрыт от игроков</span></label>${Pop.more(
        HTM`<div class="grid2 small"><label class="f" title="Насколько токен выше пола: летит, стоит на ящике, на балконе">Над полом, ${u}<input type="number" step="0.5" data-th="elev" value="${esc(String(t.elev ?? ''))}" placeholder="0"></label>\
          <label class="f" title="Пусто — по размеру. Глаза — на этой высоте над полом">Рост, ${u}<input type="number" step="0.5" min="0" data-th="h" value="${t.h ?? ''}" placeholder="${T.tokH({ size: t.size })}"></label></div>\
          ${G$.TableVision ? G$.TableVision.tokenVisionHtml(t) : ''}\
          <div class="row gap"><button type="button" class="btn ghost sm" data-popgo="token" title="Ауры, состояния, сундук, картинка — во вкладке «Выбранное» справа">${icon('settings')}Все свойства токена</button></div>`
      )}`;
    const box = Pop.open(anchor || tokRect(t), html, { title: 'Токен: ' + (t.name || 'без имени'), id: 'tok', cls: 'tb-pop-tok' });
    return wire(box, () => {});
  }
  // ---------- быстрые настройки сцены ----------
  function scene(anchor) {
    const sc = TS.sc,
      opt = (L, cur) => L.map(([k, n]) => `<option value="${k}"${(cur || '') === k ? ' selected' : ''}>${n}</option>`).join(''),
      pct = v => Math.round((Number(v) || 0) * 100) + '%';
    const html = HTM`<label class="f">${sc.outdoor ? 'Темнота ночью' : 'Темнота сцены'} <output>${pct(sc.darkness)}</output><input type="range" min="0" max="1" step="0.05" data-tvis="darkness" value="${Number(sc.darkness) || 0}"></label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tvis="day" title="Плавно убрать темноту">День</button><button type="button" class="btn ghost sm" data-tvis="night" title="Плавно сделать полную темноту">Ночь</button>\
      <button type="button" class="btn ghost sm" data-tvis="doors" title="Закрыть все двери сцены">Закрыть двери</button></div>\
      <label class="chk" title="Игроки видят только то, что видят их токены"><input type="checkbox" data-tvis="fog"${sc.fog ? ' checked' : ''}><span>Зрение токенов</span></label>\
      <label class="chk" title="Ведущий сам открывает и закрывает области инструментом «Туман вручную» (F)"><input type="checkbox" data-tvis="fogMan"${sc.fogMan ? ' checked' : ''}><span>Туман вручную</span></label>\
      <label class="f">Движение токенов<select data-ts="moveRule">${opt(
        [
          ['', 'свободно'],
          ['warn', 'в бою — предупреждать о чужом ходе'],
          ['turn', 'в бою — только чей ход'],
          ['none', 'остановлено'],
        ],
        sc.moveRule
      )}</select></label>${Pop.more(
        HTM`<label class="f">Видимость сетки<input type="range" min="0" max="0.6" step="0.02" data-tg="alpha" value="${sc.grid.alpha}"></label>\
          <label class="chk" title="Темнота идет за часом календаря кампании"><input type="checkbox" data-ts="outdoor"${sc.outdoor ? ' checked' : ''}><span>Сцена на улице</span></label>\
          <label class="chk" title="Имена под токенами крупнее"><input type="checkbox" data-ts="bigLabels"${sc.bigLabels ? ' checked' : ''}><span>Крупные подписи</span></label>\
          <label class="f" title="Что игроки видят о здоровье противников: по умолчанию ничего, только арт">Здоровье противников<select data-ts="hpWords">${opt(
            [
              ['', 'не показывать, только арт'],
              ['bars', 'полосками без чисел'],
              ['on', 'словами'],
              ['combat', 'словами, только в бою'],
              ['seg', 'полосой из 4 делений'],
              ['segc', 'полосой из 4 делений, только в бою'],
            ],
            sc.hpWords
          )}</select></label>\
          <div class="row gap"><button type="button" class="btn ghost sm" data-popgo="scenes">${icon('settings')}Все настройки сцены</button></div>`
      )}`;
    const box = Pop.open(anchor, html, { title: 'Сцена: ' + (sc.name || ''), id: 'scq', cls: 'tb-pop-scq' });
    return wire(box, () => {});
  }
  // кнопки «Все свойства…» открывают вкладку и закрывают окно
  if (!makeMenus._on) {
    makeMenus._on = true;
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('.tb-pop [data-popgo]');
      if (!b) return;
      document.dispatchEvent(new CustomEvent('vtt-side', { detail: b.dataset.popgo }));
      Pop.close();
    });
  }
  return { attack, token, scene, wire, tokRect };
}
export { makeMenus };
