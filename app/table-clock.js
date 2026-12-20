import { TS } from './table-state.js';
import { esc, icon, toast } from './util.js';
import { Morph } from './ui-morph.js';
import { mdays, fest, wdOf, hm, PH, phaseIx, moonsOf } from './cal-calc.js';
// Стол: часы календаря внизу слева на карте (просьба автора 20.12.2026: «микровиджет календаря, где число, время, фаза луны»;
// стоит на месте прежней подсказки «?», она теперь на полосе инструментов — table-help.js).
// Показывает время, дату и часть суток кампании и фазы лун; щелчок — окно «Календарь» (table-cal.js).
// У ведущего — быстрый сдвиг времени и выключатель «Свет по времени суток» (сцена на улице, table-sky.js); у игрока — только просмотр.
// Данные — те же, что у окна календаря (у игрока — присланные ведущим вместе со сценой), перерисовка сверкой Morph.
// Выключатель — настройка стола clock. Cal — окно календаря стола, T — доступ к столу. VTT Workshop © Sardor Isakhodjaev
const QUICK = [
  [1 / 6, '+10 мин', '10 мин'],
  [1, '+1 ч', '1 ч'],
  [24, '+1 сут.', 'сутки'],
];
function makeTableClock(T, Cal) {
  const GM = () => !TS.player;
  const host = () => (TS.root && TS.root.querySelector('.tb-clock')) || null;
  let ro = null;
  // короткий день недели — как в сетке окна (длинное имя — две буквы)
  const wdShort = w => (w.length > 3 ? w.slice(0, 2) : w);
  function html() {
    const D = Cal.data;
    if (!D) return '';
    const { K, t } = D,
      M = moonsOf(K, t),
      festDay = fest(K, t.m),
      one = festDay && mdays(K, t.m, t.y) <= 1,
      wd = festDay ? '' : wdOf(K, t),
      day = `${one ? '' : t.d + ' '}${K.months[t.m][0]}`,
      part = Cal.partOf(Number(t.h) || 0),
      full = `${wd ? wd + ', ' : ''}${day}${K.era ? ' ' + K.era : ''} ${t.y}, ${hm(t)}, ${part}`,
      moons = M.map(m => {
        const ix = phaseIx(K, t, m);
        return { m, ix, txt: `${m.name}: ${PH[ix]}` };
      }),
      sc = TS.sc,
      sun = GM() && !!sc;
    const tip = [full, ...moons.map(x => x.txt), 'Щелчок — календарь кампании'].join('\n');
    return `<button type="button" class="tclk-main" data-tclkopen="1" aria-label="${esc(full + (moons.length ? '. ' + moons.map(x => x.txt).join('. ') : '') + '. Открыть календарь')}" data-tip="${esc(tip)}">\
<b class="tclk-t">${hm(t)}</b><span class="tclk-d"><span class="tclk-day">${esc(day)} ${t.y}</span><small>${wd ? esc(wdShort(wd)) + ' · ' : ''}${esc(part)}</small></span>${
      moons.length ? `<span class="tclk-m">${moons.map(x => Cal.moonSvg(x.ix, 16)).join('')}</span>` : ''
    }</button>${
      GM()
        ? `<span class="tclk-q">${QUICK.map(([h, n, w]) => `<button type="button" class="tclk-b" data-tclkh="${h}" data-tip="Время кампании вперед на ${w}">${n}</button>`).join('')}${
            sun
              ? `<button type="button" class="tclk-b tclk-sun${sc.outdoor ? ' on' : ''}" data-tclksun="1" aria-pressed="${sc.outdoor ? 'true' : 'false'}" aria-label="Свет сцены по времени суток" data-tip="${esc(
                  sc.outdoor
                    ? 'Свет сцены идет за временем суток: днем светло, ночью темно. Щелчок — выключить (темнота — как на ползунке)'
                    : 'Свет сцены по времени суток: включить (сцена на улице). Сейчас темнота — как на ползунке'
                )}">${icon('u-day-night')}</button>`
              : ''
          }</span>`
        : ''
    }`;
  }
  // часы не наезжают на панель быстрых действий: если она снизу на их месте — часы встают над ней
  function lift() {
    const el = host(),
      hot = TS.root && TS.root.querySelector('.tb-hot');
    if (!el || el.hidden) return;
    el.style.removeProperty('--tclk-b');
    if (!hot || !hot.offsetWidth) return;
    const a = el.getBoundingClientRect(),
      b = hot.getBoundingClientRect(),
      cross = a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
    if (cross) el.style.setProperty('--tclk-b', Math.round(a.bottom - b.top + 6 + parseFloat(getComputedStyle(el).bottom || '8')) + 'px');
  }
  function draw() {
    const el = host();
    if (!el) return;
    const on = TS.ui.clock !== false && !!Cal.data;
    if (el.hidden === on) el.hidden = !on;
    if (!on) return;
    Morph.html(el, html());
    lift();
  }
  // стол собран заново (или поменялись настройки стола и размер): найти место, повесить обработчики один раз
  function mount() {
    const el = host();
    if (!el) return;
    if (!el._tclk) {
      el._tclk = 1;
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', 'Время кампании');
      el.addEventListener('click', e => click(e).catch(err => console.error(err)));
      if (typeof ResizeObserver !== 'undefined') {
        if (ro) ro.disconnect();
        ro = new ResizeObserver(() => lift());
        ro.observe(el.parentElement);
      }
    }
    draw();
  }
  async function click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    const d = b.dataset;
    if (d.tclkopen) return Cal.toggle();
    if (!GM()) return;
    if (d.tclkh) {
      const h = Number(d.tclkh);
      return Cal.skip(h, QUICK.find(x => String(x[0]) === d.tclkh)[2]);
    }
    if (d.tclksun) {
      const sc = TS.sc;
      if (!sc) return;
      sc.outdoor = !sc.outdoor;
      // ползунок у сцены на улице — темнота ночи: при нуле ночь не наступит, поэтому ставится обычная ночная
      if (sc.outdoor && !(Number(sc.darkness) > 0)) {
        sc.darkness = 0.85;
        toast('Свет по времени суток. Темнота ночи — 85%, ползунок — в настройках света сцены');
      } else toast(sc.outdoor ? 'Свет сцены идет за временем суток' : 'Свет сцены — как на ползунке');
      T.save();
      if (T.syncSun) await T.syncSun();
      T.panel();
      T.draw();
      draw();
    }
  }
  return { mount, draw };
}
export { makeTableClock };
