// Шапка листа на телефоне сжимается при прокрутке (15.12.2026, app/sheet-head-fold.js, .sh-auto в css/ux-sheet.css):
// вниз — одна строка (имя, ЕЖ и ЕУ числами, «▾»), вверх — возвращается; раскрытая — не выше 45% экрана;
// «▾» на сжатой раскрывает; prefers-reduced-motion — без движения; на 1440 шапка не меняется.
// Виды оформления «Кованый», «Строгий», «Мягкий» в темной и светлой теме; лист АвПП в виде «Инвентарь» и GURPS в обычном.
// Нужен сервер на 8765. Снимки — notes/inventory-status-mockups/impl/header-390-*.png (аргумент «noshots» — без них).
/* global VTT, state, GURPS4, api, uiLook */
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = process.argv[2] === 'noshots' ? '' : path.join(__dirname, '../../notes/inventory-status-mockups/impl');
let n = 0,
  bad = 0;
const ok = (name, v, x = '') => {
  n++;
  if (!v) bad++;
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + x));
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await W(1500);
  const ids = {};
  for (const [k, sys, view] of [
    ['avpp', 'avpp', 'witcher'],
    ['gurps', 'gurps4', ''],
  ]) {
    await p.evaluate(() => VTT.go('home'));
    await W(700);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2200);
    ids[k] = await p.evaluate(async view => {
      const c = state.char;
      c.name = 'Шапкин Длинноименный';
      GURPS4.setPhase(c.data, 'play');
      delete c.wiz;
      if (view) c.view = view;
      await api.charSave(c);
      return c.id;
    }, view);
  }
  const prevMin = await p.evaluate(() => localStorage.getItem('vtt:headMin'));
  const open = async id => {
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
    await W(1300);
    await p.evaluate(() => window.scrollTo(0, 0));
    await W(300);
  };
  const st = () =>
    p.evaluate(() => {
      const h = document.querySelector('.shead');
      if (!h) return null;
      const R = h.getBoundingClientRect();
      const vis = [...h.children].filter(x => x.offsetWidth && x.offsetHeight);
      const tops = vis.map(x => Math.round(x.getBoundingClientRect().top + x.getBoundingClientRect().height / 2));
      const res = [...h.querySelectorAll('.sh-res')].filter(x => x.offsetWidth).map(x => x.textContent.replace(/\s+/g, ' ').trim());
      const f = h.querySelector('.sh-fold');
      // ничего не вылезает за правый край шапки и не наезжает на «▾»
      const els = [...h.querySelectorAll('.sh-nm b, .sh-res, .sh-fold')].filter(x => x.offsetWidth);
      const fr = f && f.getBoundingClientRect();
      const out = els.some(x => x.getBoundingClientRect().right > R.right + 1 || x.getBoundingClientRect().left < R.left - 1);
      const over =
        fr &&
        els
          .filter(x => x !== f)
          .map(x => x.getBoundingClientRect())
          .some(r => r.left < fr.right - 1 && fr.left < r.right - 1 && r.top < fr.bottom - 1 && fr.top < r.bottom - 1);
      return {
        fit: !out && !over,
        auto: h.classList.contains('sh-auto'),
        min: h.classList.contains('sh-min'),
        H: Math.round(R.height),
        top: Math.round(R.top),
        bottom: Math.round(R.bottom),
        rowSpan: tops.length ? Math.max(...tops) - Math.min(...tops) : 0,
        res,
        name: (h.querySelector('.sh-nm b') || {}).offsetWidth > 0,
        fold: f ? [f.textContent, f.getAttribute('aria-expanded'), f.offsetWidth > 0].join('|') : '',
        anim: getComputedStyle(h).animationName,
        vh: innerHeight,
        y: scrollY,
      };
    });
  // колесо — над местом листа без счетчиков и полей: колесо над «−/+» ЕЖ и ЕУ меняет число, а не листает страницу
  const wheel = async (dy, steps = 6) => {
    const y = await p.evaluate(() =>
      [700, 640, 760, 580, 820, 520].find(y => {
        const e = document.elementFromPoint(200, y);
        return e && !e.closest('.stepper, input, select, textarea, button');
      })
    );
    await p.mouse.move(200, y || 700);
    for (let i = 0; i < steps; i++) {
      await p.mouse.wheel(0, dy / steps);
      await W(60);
    }
    await W(500);
  };
  const expand = async () => {
    if (await p.$('.shead.sh-min')) await p.click('.shead .sh-fold');
    await W(300);
  };
  const looks = ['forged', 'quiet', 'soft'];
  for (const theme of ['dark', 'light'])
    for (const look of looks) {
      await p.evaluate(
        async ([t, l]) => {
          uiLook.set(l);
          const U = await import('./util.js');
          U.appTheme(t);
          U.applyUiColors(U.uiEffective());
        },
        [theme, look]
      );
      for (const k of Object.keys(ids)) {
        const tag = `390 ${look} ${theme} ${k}`;
        await open(ids[k]);
        await expand();
        let s = await st();
        ok(`${tag}: шапка раскрыта и не выше 45% экрана (${s.H} px)`, !s.min && !s.auto && s.H <= s.vh * 0.45 + 1, JSON.stringify(s));
        const full = s.H;
        if (SHOTS && k === 'avpp') await p.screenshot({ path: `${SHOTS}/header-390-${look}-${theme}-top.png` });
        await wheel(900);
        s = await st();
        ok(`${tag}: вниз — сжата в одну строку (${s.H} px)`, s.auto && s.H <= 64 && s.rowSpan <= 8, JSON.stringify(s));
        ok(
          `${tag}: в строке имя, ЕЖ и ЕУ, «▾»`,
          s.name && s.res.length === 2 && /^ЕЖ/.test(s.res[0]) && /^ЕУ/.test(s.res[1]) && s.fold === '▾|false|true',
          JSON.stringify(s)
        );
        ok(`${tag}: строка помещается, «▾» ничем не закрыта`, s.fit, JSON.stringify(s));
        ok(`${tag}: шапка не закрывает лист (низ ${s.bottom} px)`, s.bottom < 130, JSON.stringify(s));
        if (SHOTS && k === 'avpp') await p.screenshot({ path: `${SHOTS}/header-390-${look}-${theme}-down.png` });
        await wheel(-200, 4);
        s = await st();
        ok(`${tag}: вверх — шапка вернулась (${s.H} px)`, !s.auto && s.H === full && s.fold === '▴|true|true', JSON.stringify(s));
        if (SHOTS && k === 'avpp' && look === 'forged') await p.screenshot({ path: `${SHOTS}/header-390-${look}-${theme}-up.png` });
        // снова вниз и «▾» на сжатой — раскрывается полностью
        await wheel(400);
        s = await st();
        ok(`${tag}: снова вниз — снова сжата`, s.auto, JSON.stringify(s));
        await p.click('.shead .sh-fold');
        await W(300);
        s = await st();
        ok(`${tag}: «▾» на сжатой раскрывает шапку`, !s.auto && !s.min && s.H === full, JSON.stringify(s));
        await p.evaluate(() => window.scrollTo(0, 0));
        await W(400);
        s = await st();
        ok(`${tag}: у начала страницы — полная`, !s.auto, JSON.stringify(s));
      }
    }
  // свернутая вручную шапка тоже сжимается в строку с ЕЖ и ЕУ и возвращается свернутой
  await open(ids.avpp);
  await p.evaluate(() => localStorage.setItem('vtt:headMin', '1'));
  await open(ids.avpp);
  await wheel(900);
  let s = await st();
  ok('390: свернутая шапка при прокрутке — строка с ЕЖ и ЕУ', s.auto && s.min && s.res.length === 2 && s.H <= 64, JSON.stringify(s));
  await wheel(-200, 4);
  s = await st();
  ok('390: вверх — снова свернутая, как была', !s.auto && s.min && s.fold === '▾|false|true', JSON.stringify(s));
  // перерисовка листа (нажатие «+» у ЕЖ) на прокрученной странице не возвращает полную шапку
  await wheel(600);
  await p.evaluate(() => document.querySelector('.shead').classList.contains('sh-auto') && (state.char.data.hpLost = 1));
  await p.evaluate(() => VTT.go('char', { charId: state.char.id, tab: 'sheet' }));
  await W(900);
  s = await st();
  ok('390: после перерисовки листа сжатая шапка остается сжатой', s && s.auto, JSON.stringify(s));
  // меньше движения: без анимации
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.evaluate(() => window.scrollTo(0, 0));
  await W(500);
  await wheel(900);
  s = await st();
  ok('390: prefers-reduced-motion — сжатие без анимации', s.auto && s.anim === 'none', JSON.stringify(s));
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await wheel(-300, 4);
  s = await st();
  ok('390: без reduced-motion — сжатие с короткой анимацией (проверка обратного)', !s.auto, JSON.stringify(s));
  // широкий экран: шапка как прежде
  await p.setViewportSize({ width: 1440, height: 900 });
  for (const k of Object.keys(ids)) {
    await open(ids[k]);
    const a = await st();
    await wheel(900);
    const z = await st();
    ok(`1440 ${k}: шапка не сжимается при прокрутке`, !z.auto && z.H === a.H && !z.fold.endsWith('true'), JSON.stringify([a, z]));
  }
  await p.evaluate(
    async ([ids, prev]) => {
      for (const id of Object.values(ids)) await api.charDelete(id);
      if (prev == null) localStorage.removeItem('vtt:headMin');
      else localStorage.setItem('vtt:headMin', prev);
      uiLook.set('forged');
      const U = await import('./util.js');
      U.appTheme('dark');
    },
    [ids, prevMin]
  );
  ok('без ошибок на странице', !errs.length, errs.join('; '));
  console.log(`\n${n - bad}/${n}${bad ? ' — ЕСТЬ ОШИБКИ' : ''}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
