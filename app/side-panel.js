import { G$ } from './reg.js';
import {
  $,
  BACKDROPS,
  SHEET_ART,
  HTM,
  SH_KEYS,
  allThemes,
  bgColdFile,
  bgCss,
  esc,
  h,
  icon,
  setBg,
  setTheme,
  sheetTheme,
  shrinkImg,
  themeCard,
  escLayer,
  extBtn,
} from './util.js';
import { Chars } from './data-io.js';
// Боковая панель листа: открывается справа поверх листа и показывает одно из двух —
// панель персонажа (щелчок по портрету в шапке листа): быстрая смена схемы, фона и портрета, переходы к разделам;
// описание записи (щелчок по названию навыка, черты, заклинания, предмета с описанием).
// VTT Workshop © Sardor Isakhodjaev
function initSide({ state, go, render, TABS }) {
  let mode = '', // '' | 'char' | 'look' | 'info'
    info = null,
    // «Оформление листа»: открытая вкладка и выбранные наборы (помнятся между запусками)
    lookTab = localStorage.getItem('vtt:lookTab') || 'bg',
    bgSet = '',
    thSet = '';
  const el = () => $('#chSide');
  const close = () => {
    const x = el();
    if (x) x.remove();
    mode = '';
  };
  const c = () => state.char;
  const save = async (redraw = true) => {
    await Chars.save(c());
    if (redraw) draw();
  };
  // карточка схемы с превью: фон листа, блок с заголовком и текстом, кнопка акцента — в цветах самой схемы
  const card = t =>
    themeCard({
      name: t.name,
      on: (c().theme || 'sea-night') === t.id,
      attrs: `data-sdtheme="${esc(t.id)}" data-sheet="${esc(sheetTheme(t.id))}"`,
      vars: Object.fromEntries(
        Object.entries(t.colors || {})
          .filter(([k]) => SH_KEYS.some(x => x[0] === k))
          .map(([k, v]) => ['sh-' + k, v])
      ),
    });
  const head = (title, back) =>
    HTM`<div class="chs-top">${back ? `<button type="button" class="x" data-sdgo="char" data-tip="Назад к панели персонажа" aria-label="Назад к панели персонажа">${icon('u-chevron-left')}</button>` : ''}<b>${esc(
      title
    )}</b><span class="sp"></span><button type="button" class="x" data-sdx="1" data-tip="Закрыть панель" aria-label="Закрыть панель">${icon('close')}</button></div>`;
  function html() {
    const ch = c();
    if (mode === 'info' && info)
      return HTM`${head(info.kind || 'Описание', false)}<div class="chs-body"><h3>${esc(info.title)}</h3>${
        info.sub ? `<p class="muted small">${esc(info.sub)}</p>` : ''
      }<p class="chs-txt">${esc(info.text)}</p></div>`;
    if (!ch) return '';
    if (mode === 'look') {
      const all = allThemes(),
        grp = [
          ['Основные', all.filter(t => !t.colors)],
          ['По классам', all.filter(t => t.group === 'Классы')],
          ['По народам', all.filter(t => t.group === 'Народы')],
          ['Сочетания', all.filter(t => t.group === 'Сочетания')],
          ['Свои', all.filter(t => t.colors && !t.preset)],
        ].filter(g => g[1].length);
      // «Авто» — картина по классу и расе (GURPS и АвПП): у этих систем фон ставится сам, пока не выбран другой
      const auto = /gurps|avpp/.test(String(ch.system || ''));
      // две вкладки вместо длинного списка: «Фон» и «Цвета»; набор выбирается списком, внутри — плитки с превью
      const tab = lookTab === 'colors' ? 'colors' : 'bg';
      const tabsHtml = `<div class="chs-tabs" role="tablist">${[
        ['bg', 'Фон'],
        ['colors', 'Цвета'],
      ]
        .map(
          ([k, n]) =>
            `<button type="button" role="tab" data-sdlook="${k}" aria-selected="${tab === k}"${tab === k ? ' class="on"' : ''}>${n}</button>`
        )
        .join('')}</div>`;
      const sel = (key, opts, cur) =>
        `<label class="f chs-set">Набор<select data-${key}="1">${opts
          .map(([v, n]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(n)}</option>`)
          .join('')}</select></label>`;
      if (tab === 'colors') {
        const curT = ch.theme || 'sea-night',
          g = grp.find(x => x[0] === thSet) || grp.find(x => x[1].some(t => t.id === curT)) || grp[0];
        return HTM`${head('Оформление листа', true)}<div class="chs-body">${tabsHtml}
          ${sel(
            'sdthset',
            grp.map(x => [x[0], `${x[0]} (${x[1].length})`]),
            g[0]
          )}
          <div class="chs-cards">${g[1].map(card).join('')}</div>
          <p class="small muted">Свои цвета и шрифты — во вкладке «Макет», часть «Оформление».</p></div>`;
      }
      const sets = [['base', 'Основные']].concat(
          ['Классы', 'Народы'].filter(x => SHEET_ART.some(a => a.group === x)).map(x => [x, x === 'Классы' ? 'АвПП: классы' : 'АвПП: расы'])
        ),
        curSet = bgSet && sets.some(x => x[0] === bgSet) ? bgSet : (SHEET_ART.find(a => a.src === ch.bg) || {}).group || 'base';
      const tiles =
        curSet === 'base'
          ? (auto
              ? `<button type="button" class="chs-bg${!ch.bg && !ch.bgOff ? ' on' : ''}" data-sdbg="auto"><span>Авто</span></button>`
              : '') +
            `<button type="button" class="chs-bg${!ch.bg && (ch.bgOff || !auto) ? ' on' : ''}" data-sdbg="" data-tip="Без фона" aria-label="Без фона"><span>Нет</span></button>` +
            BACKDROPS.map(
              b =>
                `<button type="button" class="chs-bg${ch.bg === 'g:' + b.id ? ' on' : ''}" data-sdbg="g:${b.id}" style="background:${b.css}" data-tip="${esc(b.name)}"><span>${esc(b.name)}</span></button>`
            ).join('') +
            (ch.bg && !String(ch.bg).startsWith('g:') && !SHEET_ART.some(a => a.src === ch.bg)
              ? `<button type="button" class="chs-bg on" style="background:${esc(bgCss(ch.bg))}"><span>Своя</span></button>`
              : '')
          : SHEET_ART.filter(a => a.group === curSet)
              .map(
                a =>
                  `<button type="button" class="chs-bg${ch.bg === a.src ? ' on' : ''}" data-sdbg="${a.src}" style="background:url('${a.thumb || a.src}') center / cover" data-tip="${esc(a.name)}"><span>${esc(a.name)}</span></button>`
              )
              .join('');
      return HTM`${head('Оформление листа', true)}<div class="chs-body">${tabsHtml}
        ${palRow(ch, auto)}
        ${sets.length > 1 ? sel('sdbgset', sets, curSet) : ''}
        <div class="chs-bgs${curSet === 'base' ? '' : ' chs-art'}">${tiles}</div>
        <div class="row gap"><button type="button" class="btn ghost sm" data-sdbgpick="1">${icon('u-builder-token')}Своя картинка</button></div>
        ${
          ch.bg
            ? `<label class="f chs-dim">Затемнение фона<input type="range" min="0" max="0.9" step="0.05" data-sddim="1" value="${ch.bgDim == null ? 0.4 : ch.bgDim}"></label>`
            : ''
        }</div>`;
    }
    const tabs = TABS.filter(t => t[0] !== 'sheet');
    return HTM`${head('Персонаж', false)}<div class="chs-body">
      <button type="button" class="chs-pic" data-sdpic="1" data-tip="Сменить портрет">${ch.portrait ? `<img src="${ch.portrait}" alt="">` : icon('character')}</button>${extBtn(ch, '*')}
      <h3 class="chs-name">${esc(ch.name || 'Без имени')}</h3>
      <button type="button" class="btn chs-look" data-sdgo="look">${icon('template')}Оформление: схема и фон</button>
      <h4>Персонаж</h4><div class="chs-list">${tabs
        .map(([id, t, ic]) => `<button type="button" data-sdtab="${id}">${icon(ic)}<span>${t}</span></button>`)
        .join('')}</div>
      <h4>Игра</h4><div class="chs-list"><button type="button" data-sdact="token">${icon('u-builder-token')}<span>Токен персонажа</span></button>
        <button type="button" data-sdact="shop">${icon('u-merchant')}<span>Лавка и снаряжение</span></button>
        <button type="button" data-sdact="comp">${icon('u-compendium')}<span>Компендиум</span></button>
        <button type="button" data-sdact="dice">${icon('u-dice-roller')}<span>Свободный бросок</span></button></div></div>`;
  }
  function draw() {
    let x = el();
    if (!mode) return close();
    if (!x) {
      x = h('<aside id="chSide" class="ch-side"></aside>');
      document.body.append(x);
    }
    x.className = 'ch-side' + (mode === 'info' ? ' ch-pop' : ''); // описание — карточка-попап по центру, панель персонажа — справа
    x.morphHTML = html();
  }
  const open = m => {
    mode = m;
    draw();
  };
  // панель «Оформление листа» — действие палитры Ctrl+K (на листе персонажа)
  G$.Act.add('sheet.look', {
    name: 'Оформление листа: фон и схема',
    kind: 'Персонаж',
    when: () => state.view === 'char' && !!c(),
    run: () => open('look'),
  });
  // палитра картинки фона («Оригинал» или наш «Холодная») — строка в панели «Оформление листа» под заголовком «Фон листа»;
  // видна, когда фон — картинка (своя из набора или «Авто» по классу и расе), у градиентов и «Нет» ее нет;
  // у встроенного фона без холодного варианта (классы, кроме паладина, — с 11.12.2026) ее тоже нет
  function palRow(ch, auto) {
    const pic =
      (ch.bg && !String(ch.bg).startsWith('g:') && !(/^assets\/sheet-bg\//.test(ch.bg) && !bgColdFile(ch.bg))) ||
      (auto && !ch.bg && !ch.bgOff);
    if (!pic) return '';
    const cold = ch.bgPal === 'cold';
    return `<div class="chs-pal" role="group" aria-label="Палитра фона"><small>Палитра</small><button type="button" data-sdpal="" aria-pressed="${!cold}"${cold ? '' : ' class="on"'}>Оригинал</button><button type="button" data-sdpal="cold" aria-pressed="${cold}"${cold ? ' class="on"' : ''}>Холодная</button></div>`;
  }
  document.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest && t.closest('[data-sdpal]') && c()) {
      const b = t.closest('[data-sdpal]');
      c().bgPal = b.dataset.sdpal === 'cold' ? 'cold' : undefined;
      setBg(state.tab === 'sheet' ? c().bg : null, c().bgDim, c().bgPal);
      await save();
      await render();
      return draw();
    }
    if (!t.closest) return;
    // портрет в шапке листа
    if (t.closest('[data-chside]') && c()) return open(mode === 'char' ? '' : 'char');
    const side = t.closest('#chSide');
    if (!side) {
      // щелчок по названию с описанием: описание открывается в панели; кнопки и поля работают как раньше
      const tip = t.closest('#view [data-tip]');
      // промежуток в ряду плиток со своими подсказками — пустое место (ряд «СП по частям тела»)
      const gap = tip && tip === t && tip.querySelector('[data-tip]');
      if (tip && tip.dataset.tip && !gap && !t.closest('button, input, select, textarea, a, label, summary')) {
        // описание — попап рядом с названием (полная запись компендиума, если она нашлась)
        if (G$.InfoPop && G$.InfoPop.showFor(t, e.clientX, e.clientY)) return mode === 'info' ? close() : undefined;
        // название без приписок: у записи без русского имени берется текст до заметок, счетчиков и кнопок
        const nm = tip.querySelector('.nm2'),
          bare = () => {
            const k = tip.cloneNode(true);
            k.querySelectorAll('small, details, button, input, .stepper, .badge').forEach(x => x.remove());
            return k.textContent;
          },
          ru = nm ? (nm.querySelector('span') || nm).textContent : bare(),
          en = nm && nm.querySelector('small') ? nm.querySelector('small').textContent : '';
        info = { title: ru.trim().slice(0, 120), sub: en.trim(), text: tip.dataset.tip };
        return open('info');
      }
      if (mode === 'info') close(); // щелчок мимо карточки закрывает ее
      return;
    }
    const b = t.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.sdx) return close();
    if (ds.sdgo) return open(ds.sdgo);
    if (ds.sdlook) {
      lookTab = ds.sdlook;
      localStorage.setItem('vtt:lookTab', lookTab);
      draw();
      const f = el() && el().querySelector(`[data-sdlook="${lookTab}"]`);
      return f && f.focus();
    }
    if (ds.sdtab) {
      close();
      const tb = $(`#topAct [data-tab="${ds.sdtab}"]`);
      if (tb) return tb.click();
      state.tab = ds.sdtab;
      return render();
    }
    if (ds.sdact === 'token') {
      close();
      return go('tokens', { tokFor: c().id });
    }
    if (ds.sdact === 'shop' || ds.sdact === 'comp' || ds.sdact === 'dice') {
      close();
      if (ds.sdact === 'shop') return G$.Act.run('shop');
      if (ds.sdact === 'comp') return G$.Act.run('compendium');
      const x = $('#trayBtn');
      return x && x.click();
    }
    if (ds.sdtheme) {
      c().theme = ds.sdtheme;
      c().themeSet = 1;
      setTheme(c().theme, c().colors);
      setBg(state.tab === 'sheet' ? c().bg : null, c().bgDim, c().bgPal);
      return save();
    }
    if (ds.sdbg !== undefined) {
      // «Авто» — фон по классу и расе; «Нет» — без фона совсем; иначе выбранный фон (он главнее автоматического)
      c().bg = ds.sdbg === 'auto' ? '' : ds.sdbg || '';
      c().bgOff = ds.sdbg === '' ? true : undefined;
      setBg(state.tab === 'sheet' ? c().bg : null, c().bgDim, c().bgPal);
      // лист перерисовывается: автофон GURPS и АвПП включается или уходит
      await save();
      await render();
      // панель перерисовывается: у картинки появляется строка «Палитра» под заголовком «Фон листа»
      return draw();
    }
    if (ds.sdbgpick) {
      const img = await api.imgPick();
      if (!img) return;
      c().bg = await shrinkImg(img);
      setBg(state.tab === 'sheet' ? c().bg : null, c().bgDim, c().bgPal);
      return save();
    }
    if (ds.sdpic) {
      const img = await api.imgPick();
      if (!img) return;
      c().portrait = img;
      await save();
      return render();
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (!t.dataset || !t.dataset.sddim || !c()) return;
    c().bgDim = Number(t.value);
    setBg(state.tab === 'sheet' ? c().bg : null, c().bgDim, c().bgPal);
  });
  document.addEventListener('change', e => {
    const d = e.target.dataset || {};
    if (d.sddim && c()) save(false);
    if (d.sdbgset || d.sdthset) {
      if (d.sdbgset) bgSet = e.target.value;
      else thSet = e.target.value;
      draw();
      const f = el() && el().querySelector(d.sdbgset ? '[data-sdbgset]' : '[data-sdthset]');
      if (f) f.focus();
    }
  });
  escLayer(el, () => close());
  // «Добавить» (rules-compendium.js) открыта для системы прежнего персонажа: «+» положил бы чужую запись в этот лист
  const dropAlien = () => {
    const p = document.getElementById('cpSide');
    if (!p || !c() || p.dataset.sys === c().system) return;
    p.remove();
    document.body.classList.remove('has-cpside');
  };
  // панель живет только рядом с листом: при уходе с листа закрывается
  return { close, open, sync: () => (dropAlien(), state.view !== 'char' || !c() ? close() : mode && mode !== 'info' ? draw() : null) };
}
export { initSide };
