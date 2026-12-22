// Разовые переносы прежнего макета листа персонажа: шаги документа 'layout' (char-schema.js, номер — c.schema).
// Зовет их ensureTpl в app.js: Schema.up('layout', c, S). Сверка встроенных макетов по подписям прежних видов
// (tplMigrate, tplMigrateBuiltin) — не разовые флаги, а версии из system.json, она остается в app.js.
// VTT Workshop © Sardor Isakhodjaev
import { uid } from './util.js';
import { Schema } from './char-schema.js';
import { Pets } from './pets.js';

// Блок «Очки» GURPS и АвПП — сразу под атрибутами, а не в самом низу листа (решение автора 14.12.2026). Разово: в своем
// экранном макете персонажа блок, стоящий последним на вкладке (так он встает, когда его добавляют или он остался от прежнего
// вида), переносится под атрибуты; блок, который поставили выше конца вкладки, остается на месте. Нетронутые встроенные макеты
// обновляет tplMigrateBuiltin (system.json, tplRev 3).
function ptsMigrate(c) {
  const t = c.tpl.screen;
  c.migPts = true;
  for (const pg of t.pages || []) {
    const L = pg.items || [],
      a = L.find(i => i.type === 'gurps.attrs'),
      pt = L.find(i => i.type === 'gurps.points');
    if (!a || !pt) continue;
    const y = a.y + a.h;
    if (pt.y <= y || L.some(i => i !== pt && i.y >= pt.y)) continue;
    L.forEach(i => {
      if (i !== pt && i.y >= y) i.y += pt.h;
    });
    Object.assign(pt, { x: 0, y, w: t.cols || 12 });
  }
}
// 0.04: журнал в экранном шаблоне становится книгой, рядом календарь
function journalMigrate(c) {
  const t = c.tpl.screen;
  c.mig04 = true;
  {
    const has = t.pages.some(p => p.items.some(i => i.type === 'calendar'));
    for (const p of t.pages)
      for (const it of p.items)
        if (it.type === 'fom2.journal') {
          it.type = 'journalBook';
          it.p = it.p || {};
          if (!has && t.mode === 'grid') {
            p.items.forEach(x => {
              if (x !== it && x.y >= it.y) x.y += 4;
            });
            it.y += 4;
            p.items.push({ id: uid(), type: 'calendar', x: it.x, y: it.y - 4, w: it.w, h: 4, p: {} });
          }
        }
  }
}
// Переносы прежнего макета листа (документ 'layout'): порядок не меняется, новый шаг — в конец. Шаги сетки ждут (ready),
// пока экранный макет не станет сеткой: у «Прежнего вида» переносить нечего, но макет можно сменить позже.
{
  const scr = c => c.tpl && c.tpl.screen,
    grid = (S, c) => !!scr(c) && scr(c).mode === 'grid' && Array.isArray(scr(c).pages);
  Schema.add('layout', { id: 'journal04', legacy: c => !!c.mig04, skip: (S, c) => !scr(c), run: journalMigrate });
  Schema.add('layout', { id: 'pointsUnderAttrs', legacy: c => !!c.migPts, ready: grid, run: ptsMigrate });
  Schema.add('layout', {
    id: 'petsPage',
    legacy: c => !!c.migPets,
    ready: grid,
    skip: (S, c) => !!c.pet,
    run: (c, S) => Pets.tplAdd(c, S),
  });
}
