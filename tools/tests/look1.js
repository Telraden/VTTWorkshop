// Вид кнопок и окон (ui-look.js, css/ux-look.css, assets/tokens/look.css; решение автора 14.12.2026 — три вида с выбором).
// Проверки: вид по умолчанию «Кованый» и детали вкл; переключение вида и деталей без перезагрузки; классы до первой
// отрисовки; «Старый интерфейс» и «Плоское оформление» возвращают прежнее (двойной контур, глянец); своя раскраска
// не заменяется палитрой вида; одна рамка без второго контура; кнопка: покой плоский, нажатие — внутренняя тень.
// Снимки (--shots): главная, лист, окно подтверждения, стол — в трех видах, темная и светлая, 1440 и 390 →
// notes/design-variants/impl/.
// Запуск (нужен сервер на 8765): node tools/tests/look1.js [--shots]
/* global VTT, uiLook, Sys, GURPS4, api */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'design-variants', 'impl');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
const LOOKS = ['forged', 'quiet', 'soft'];
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const cls = () => p.evaluate(() => document.body.className);
  ok('по умолчанию «Кованый» с деталями', /\blook-forged\b/.test(await cls()) && /\bdeco\b/.test(await cls()), await cls());
  ok(
    'список видов',
    JSON.stringify(await p.evaluate(() => uiLook.LOOKS.map(l => l.id + ':' + l.label))) ===
      JSON.stringify(['forged:Кованый', 'quiet:Строгий', 'soft:Мягкий'])
  );
  // классы ставятся до первой отрисовки: скрипт в начале body, до модулей
  ok(
    'ui-look.js — обычный скрипт в начале body',
    await p.evaluate(() => {
      const s = document.body.querySelector('script');
      return !!s && /ui-look\.js$/.test(s.src) && s.type !== 'module';
    })
  );
  const css = (sel, prop) =>
    p.evaluate(([s, k]) => (document.querySelector(s) ? getComputedStyle(document.querySelector(s))[k] : null), [sel, prop]);
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(500);
  const blkSel = '.home > section, .blk';
  const sh0 = await css(blkSel, 'boxShadow');
  ok('нет второго контура у блока (сдвинутой копии 5px 6px)', sh0 !== null && !/ 5px 6px /.test(sh0), sh0);
  const bw = await css(blkSel, 'borderTopWidth');
  ok('рамка блока одна и видна (1px)', bw === '1px', bw);
  // палитра «АвПП, мягкая» по умолчанию
  const bg = await p.evaluate(() => getComputedStyle(document.body).getPropertyValue('--c-turquoise').trim());
  ok('акцент по умолчанию — золото', bg.toLowerCase() === '#d6b24c', bg);
  await p.evaluate(() => uiLook.setAcc('teal'));
  const t2 = await p.evaluate(() => getComputedStyle(document.body).getPropertyValue('--c-turquoise').trim());
  ok('бирюза на выбор', t2.toLowerCase() === '#4fb8ad', t2);
  await p.evaluate(() => uiLook.setAcc('gold'));
  // переключение
  for (const id of LOOKS) {
    await p.evaluate(id => uiLook.set(id), id);
    const c = await cls();
    ok(
      'вид ' + id + ' ставится сразу',
      new RegExp('\\blook-' + id + '\\b').test(c) && LOOKS.filter(x => x !== id).every(x => !c.includes('look-' + x)),
      c
    );
    ok('детали только у «Кованого» (' + id + ')', /\bdeco\b/.test(c) === (id === 'forged'), c);
  }
  await p.evaluate(() => uiLook.set('forged'));
  await p.evaluate(() => uiLook.setDeco(false));
  ok('«Детали оформления» выключаются', !/\bdeco\b/.test(await cls()));
  ok('выбор хранится', (await p.evaluate(() => [uiLook.get(), uiLook.getDeco()].join())) === 'forged,false');
  await p.reload();
  await p.waitForTimeout(1200);
  ok('выбор после перезапуска', /\blook-forged\b/.test(await cls()) && !/\bdeco\b/.test(await cls()));
  await p.evaluate(() => uiLook.setDeco(true));
  // кнопка: в покое плоская (без градиента), нажатие — внутренняя тень
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(400);
  const ghost = '.home .btn.ghost:not(:disabled)';
  const gi = await css(ghost, 'backgroundImage');
  ok('обычная кнопка без глянцевого блика', gi !== null && !/rgba\(255, 255, 255, 0\.28\)/.test(gi), gi);
  const h = await p.$(ghost);
  if (h) {
    const bx = await h.boundingBox();
    await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
    await p.mouse.down();
    await p.waitForTimeout(250);
    const act = await css(ghost, 'boxShadow');
    await p.mouse.up();
    ok('нажатие вдавливает (внутренняя тень)', /inset/.test(act || ''), act);
  } else ok('обычная кнопка на главной', false);
  // «Старый интерфейс» и «Плоское оформление» — прежний вид
  await p.evaluate(() => VTT.Qol.set('oldUi', true));
  await p.waitForTimeout(500);
  const shOld = await css(blkSel, 'boxShadow');
  ok('«Старый интерфейс»: прежний второй контур', / 5px 6px /.test(shOld || ''), shOld);
  const accOld = await p.evaluate(() => getComputedStyle(document.body).getPropertyValue('--c-turquoise').trim());
  ok('«Старый интерфейс»: прежняя раскраска', accOld.toLowerCase() !== '#d6b24c', accOld);
  await p.evaluate(() => VTT.Qol.set('oldUi', false));
  await p.evaluate(() => VTT.Qol.set('flat', true));
  await p.waitForTimeout(300);
  ok(
    '«Плоское оформление»: деталей нет (нет body.mat — правила деталей не действуют)',
    !(await p.evaluate(() => document.body.classList.contains('mat')))
  );
  await p.evaluate(() => VTT.Qol.set('flat', false));
  // своя раскраска не заменяется
  await p.evaluate(async () => {
    const U = await import('./util.js');
    U.uiColors(U.UI_PRESETS.steel.dark);
  });
  await p.waitForTimeout(200);
  const own = await p.evaluate(() => [
    document.documentElement.classList.contains('ui-mine'),
    getComputedStyle(document.body).getPropertyValue('--c-turquoise').trim(),
  ]);
  ok('своя раскраска остается', own[0] && own[1].toLowerCase() === '#b9c6d6', own.join(' '));
  await p.evaluate(async () => (await import('./util.js')).uiColors(null));
  ok('без своей — снова палитра вида', !(await p.evaluate(() => document.documentElement.classList.contains('ui-mine'))));
  // тема листа по умолчанию — под тему приложения: светлое приложение → светлый лист 'forged-light' (14.12.2026)
  const cid = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      c = {
        id: 'look-lt',
        system: 'gurps4',
        name: 'Эрик',
        theme: 'sea-night',
        data: GURPS4.blank(S),
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      };
    await api.charSave(c);
    return c.id;
  });
  const openC = async () => {
    await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet', char: null }), cid);
    await p.waitForTimeout(1000);
  };
  const shOf = () =>
    p.evaluate(() => [document.body.dataset.sheet, getComputedStyle(document.body).getPropertyValue('--sh-bg').trim()].join(' '));
  const setApp = t =>
    p.evaluate(async t => {
      const U = await import('./util.js');
      U.appTheme(t);
      U.applyUiColors(U.uiEffective());
    }, t);
  await setApp('light');
  await openC();
  ok('светлое приложение: лист по умолчанию светлый (forged-light)', (await shOf()) === 'forged-light #f4efe2', await shOf());
  // смена темы приложения с открытым листом — перекраска сразу, в том же кадре
  const sw = await p.evaluate(async () => {
    const U = await import('./util.js');
    U.appTheme('dark');
    const a = document.body.dataset.sheet;
    U.appTheme('light');
    return [a, document.body.dataset.sheet].join(',');
  });
  ok('смена темы приложения: лист перекрашивается сразу', sw === 'forged,forged-light', sw);
  await p.evaluate(() => uiLook.setAcc('teal'));
  ok('бирюза при светлом приложении: прежняя «Морская ночь»', (await shOf()).startsWith('sea-night '), await shOf());
  await p.evaluate(() => uiLook.setAcc('gold'));
  for (const v of ['quiet', 'soft']) {
    await p.evaluate(x => uiLook.set(x), v);
    ok(`светлое приложение, вид «${v}»: лист светлый`, (await shOf()).startsWith('forged-light '), await shOf());
  }
  await p.evaluate(() => uiLook.set('forged'));
  // «Как приложение» в светлой теме — тоже под вид
  await p.evaluate(async i => {
    const c = await api.charLoad(i);
    c.theme = 'auto';
    await api.charSave(c);
  }, cid);
  await openC();
  ok('«Как приложение» в светлой теме: forged-light', (await shOf()).startsWith('forged-light '), await shOf());
  // явный выбор темы листа не меняется: «Морская ночь» и «Светлая», выбранные самим пользователем
  for (const th of ['sea-night', 'light']) {
    await p.evaluate(
      async ([i, th]) => {
        const c = await api.charLoad(i);
        c.theme = th;
        c.themeSet = 1;
        await api.charSave(c);
      },
      [cid, th]
    );
    await openC();
    ok(`явная тема «${th}» при светлом приложении остается`, (await shOf()).startsWith(th + ' '), await shOf());
  }
  await setApp('dark');
  ok('явная «Светлая» при темном приложении остается', (await shOf()).startsWith('light '), await shOf());
  await p.close();

  if (process.argv.includes('--shots')) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const W of [1440, 390]) {
      for (const theme of ['dark', 'light']) {
        for (const id of LOOKS) {
          // только часть снимков: LOOK_SHOT=forged,light,1440 (любое из трех можно опустить)
          const only = (process.env.LOOK_SHOT || '').split(',').filter(Boolean);
          if (only.some(x => ![id, theme, String(W)].includes(x))) continue;
          const q = await (await b.newContext({ viewport: { width: W, height: W < 800 ? 844 : 900 } })).newPage();
          q.on('pageerror', e => errs.push(e.message));
          await q.goto(URL);
          await q.evaluate(
            ([t, id]) => {
              localStorage.clear();
              localStorage.setItem('vtt:appTheme', t);
              localStorage.setItem('vtt:look', id);
              localStorage.setItem('vtt:tourDone', '1');
            },
            [theme, id]
          );
          await q.reload();
          await q.waitForTimeout(1500);
          await q.evaluate(async () => {
            document.querySelectorAll('.wn-pop,.tour,.whatsnew,[data-wnclose]').forEach(x => x.remove());
            VTT.Qol.set('tourDone', true);
            await VTT.Qol.run('sample');
            VTT.go('home');
          });
          await q.waitForTimeout(1200);
          await q.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.classList.remove('show')));
          const name = k => path.join(SHOTS, `${k}-${id}-${theme}-${W}.png`);
          await q.screenshot({ path: name('home') });
          // окно подтверждения: «Удалить» у персонажа на главной (свое окно у кнопки), Esc — отмена
          await q.evaluate(() => (window.__ownDialogs = true));
          const del = await q.$('.citem [data-del]');
          if (del) {
            await del.click();
            await q.waitForTimeout(500);
            await q.screenshot({ path: name('ask') });
            await q.keyboard.press('Escape');
            await q.waitForTimeout(200);
          }
          // лист: первый персонаж-пример
          await q.evaluate(() => {
            const o = document.querySelector('[data-open]');
            if (o) o.click();
          });
          await q.waitForTimeout(1500);
          await q.evaluate(() => {
            const t = document.querySelector('[data-tab="sheet"]');
            if (t) t.click();
          });
          await q.waitForTimeout(1200);
          await q.screenshot({ path: name('sheet') });
          await q.evaluate(() => VTT.go('table'));
          await q.waitForTimeout(2000);
          await q.screenshot({ path: name('table') });
          await q.close();
        }
      }
    }
    console.log('снимки:', SHOTS);
  }
  await b.close();
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  const n = res.filter(Boolean).length;
  console.log(`look1: ${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
