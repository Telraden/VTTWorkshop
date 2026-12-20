// Оформление «Дневник» (решение автора 12.12.2026): три раскраски diary-a|b|c в настройках, вид до первой отрисовки (theme-boot.js),
// бумага и обложка за блоками, листы с темой по умолчанию берут тот же вид, своя тема листа остается, картинки грузятся,
// текст на бумаге и плашках читается (WCAG AA), шапка над бумажным листом в темной теме — в цветах приложения.
// Запуск (нужен сервер на 8765): node tools/tests/dia1.js
const { chromium } = require('playwright');
require('./oldview'); // лист с вкладками («Старый» вид) у персонажей без выбранного вида
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const W of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: W, height: W > 800 ? 900 : 844 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('requestfailed', r => /assets\/diary/.test(r.url()) && errs.push('нет файла ' + r.url()));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    // два персонажа: с темой по умолчанию и со своей темой «Серебро»
    for (const [name, theme] of [
      ['Тарен', 'sea-night'],
      ['Серебряный', 'silver'],
    ]) {
      await p.evaluate(
        async ([name, theme]) => {
          const S = await Sys.get('gurps4');
          await GURPS4.lib(S);
          const c = { system: 'gurps4', name, theme, items: [], attacks: [], journal: [], fields: {}, data: GURPS4.blank(S) };
          api.openText = async () => ({ text: JSON.stringify(c), name: 't.json' });
          document.querySelector('#goHome').click();
        },
        [name, theme]
      );
      await p.waitForTimeout(500);
      await p.evaluate(() => document.querySelector('#imp').click());
      await p.waitForTimeout(1200);
    }
    for (const mode of ['light', 'dark'])
      for (const L of 'abc') {
        const tag = `${W} ${mode} ${L}:`;
        await p.evaluate(
          async ([mode, L]) => {
            const m = await import('./util-themes.js');
            localStorage.setItem('vtt:appTheme', mode);
            m.appTheme(mode);
            m.uiColors({ ...m.presetCols('diary-' + L) });
            document.querySelector('#goHome').click();
          },
          [mode, L]
        );
        await p.waitForTimeout(500);
        const home = await p.evaluate(() => ({
          skin: document.documentElement.dataset.skin,
          bg: getComputedStyle(document.body).backgroundImage,
          blk: getComputedStyle(document.querySelector('.blk')).backgroundImage,
        }));
        ok(`${tag} раскраска ставит вид`, home.skin === 'diary-' + L, home.skin);
        if (mode === 'light') ok(`${tag} фон главной — бумага`, home.bg.includes(`assets/diary/${L}/page.webp`), home.bg.slice(0, 90));
        else ok(`${tag} в темной теме нет обложки (решение автора 12.12.2026)`, !home.bg.includes('cover.webp'), home.bg.slice(0, 90));
        ok(`${tag} уголки на блоках`, home.blk.includes(`assets/diary/${L}/corner-tl.webp`));
        // после перезапуска вид стоит до модулей
        await p.reload({ waitUntil: 'domcontentloaded' });
        ok(`${tag} theme-boot ставит вид до модулей`, (await p.evaluate(() => document.documentElement.dataset.skin)) === 'diary-' + L);
        await p.waitForTimeout(1200);
        // лист по умолчанию → тот же вид
        await p.evaluate(() => [...document.querySelectorAll('.copen')].find(x => /Тарен/.test(x.textContent)).click());
        await p.waitForTimeout(900);
        const sh = await p.evaluate(() => {
          const lum = c => {
            const m = (
              c.startsWith('#')
                ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
                : c
                    .match(/\d+(\.\d+)?/g)
                    .slice(0, 3)
                    .map(Number)
            ).map(v => v / 255);
            const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
            return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
          };
          const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
          const cs = getComputedStyle(document.body),
            v = k => cs.getPropertyValue(k).trim(),
            top = document.querySelector('header.top'),
            tb = top.querySelector('.tab-b') || top;
          const h = document.querySelector('#view .sheet .blk > :is(h2, h3):first-child');
          const hs = h && getComputedStyle(h);
          return {
            sheet: document.body.dataset.sheet,
            bg: cs.backgroundImage,
            text: cr(v('--sh-text'), v('--sh-bg')),
            text2: cr(v('--sh-text-2'), v('--sh-bg')),
            text2p: cr(v('--sh-text-2'), v('--sh-panel-2')),
            plate: hs ? hs.backgroundImage : '',
            topText: getComputedStyle(tb).color,
            topBg: getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim(),
          };
        });
        ok(`${tag} лист с темой по умолчанию — «Дневник»`, sh.sheet === 'diary-' + L, sh.sheet);
        ok(`${tag} лист на бумаге`, sh.bg.includes(`assets/diary/${L}/page.webp`));
        ok(
          `${tag} текст листа ≥ 4,5:1, подписи ≥ 4,5:1`,
          sh.text >= 4.5 && sh.text2 >= 4.5 && sh.text2p >= 4.5,
          [sh.text, sh.text2, sh.text2p].map(x => x.toFixed(1)).join(' / ')
        );
        ok(`${tag} заголовок раздела на плашке`, sh.plate.includes(`assets/diary/${L}/header.webp`));
        // рамки полей и кружки характеристик (решение автора 12.12.2026)
        const kit = await p.evaluate(() => {
          const at = document.querySelector('#view .sheet .g-at > .roll'),
            fld = document.querySelector('#view .sheet button.roll:not(.g-at > .roll)');
          return {
            med: at ? getComputedStyle(at).backgroundImage : '',
            medW: at ? at.getBoundingClientRect().width : 0,
            frame: fld ? getComputedStyle(fld).borderImageSource : '',
          };
        });
        ok(`${tag} атрибуты GURPS в кружках`, kit.med.includes(`assets/diary/${L}/medallion.webp`) && kit.medW >= 40, kit.medW);
        ok(`${tag} поля листа в рамках`, kit.frame.includes(`assets/diary/${L}/frame.webp`), kit.frame.slice(0, 80));
        if (mode === 'dark') {
          const topCr = await p.evaluate(
            ([a, b]) => {
              const rgb = s =>
                s.startsWith('#') ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) : s.match(/\d+/g).slice(0, 3).map(Number);
              const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
              return lum(rgb(a)) - lum(rgb(b));
            },
            [sh.topText, sh.topBg]
          );
          ok(`${tag} шапка над бумажным листом светлым текстом на темном`, topCr > 100, sh.topText + ' на ' + sh.topBg);
        }
        // своя тема листа не меняется
        await p.evaluate(() => document.querySelector('#goHome').click());
        await p.waitForTimeout(500);
        await p.evaluate(() => [...document.querySelectorAll('.copen')].find(x => /Серебряный/.test(x.textContent)).click());
        await p.waitForTimeout(900);
        ok(`${tag} своя тема листа (Серебро) остается`, (await p.evaluate(() => document.body.dataset.sheet)) === 'silver');
      }
    for (const sys of ['dnd2024', 'pf2e']) {
      await p.evaluate(() => document.querySelector('#goHome').click());
      await p.waitForTimeout(300);
      await p.evaluate(() => document.querySelector('[data-pick="new"]').click());
      await p.waitForTimeout(300);
      await p.evaluate(s => document.querySelector(`[data-sysgo="${s}"]`).click(), sys);
      await p.waitForTimeout(1500);
      await p.evaluate(() => {
        delete state.char.wiz;
        document.querySelector('#topAct [data-tab="sheet"]').click();
      });
      await p.waitForTimeout(900);
      const d = await p.evaluate(() => {
        const a = document.querySelector('#view .sheet .d-a'),
          m = a && a.querySelector(':scope > .roll, :scope > .pr-am');
        return { card: a ? getComputedStyle(a).borderImageSource : '', med: m ? getComputedStyle(m).backgroundImage : '' };
      });
      ok(
        `${W} ${sys}: характеристики в кружках, карточки в рамках`,
        /medallion\.webp/.test(d.med) && /frame\.webp/.test(d.card),
        JSON.stringify(d).slice(0, 120)
      );
    }
    // другая раскраска снимает вид
    await p.evaluate(async () => {
      const m = await import('./util-themes.js');
      m.uiColors(null);
      document.querySelector('#goHome').click();
    });
    await p.waitForTimeout(400);
    ok(`${W}: «Базовый» снимает вид «Дневник»`, (await p.evaluate(() => document.documentElement.dataset.skin)) === undefined);
    await p.close();
  }
  ok('без ошибок страницы и потерянных картинок', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`dia1: ${n} из ${res.length} OK`);
  process.exit(n === res.length ? 0 : 1);
})();
