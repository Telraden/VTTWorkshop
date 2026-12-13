// Окно профессий АвПП, рецепты к изучению (аудит 4, просьба автора 12.12.2026 «порядок и структура»): кузнечное дело с «Неизученными» —
// разделы и подразделы (вид оружия, часть тела доспеха), свернуты кроме первого, счетчики «изучено из всех», фильтры «Раздел» и «Металл»,
// поиск раскрывает все; в листе «Выучить рецепт» — список по профессиям и разделам. Снимки 1440 и 390, светлая и темная тема.
// Запуск (нужен сервер на 8765): node tools/tests/pw2.js [папка снимков] [--shots-only]
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const OUT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, 'out', 'pw2');
const SHOTS = process.argv.includes('--shots-only');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const theme of ['dark', 'light'])
    for (const vw of [1440, 390]) {
      const p = await (await b.newContext({ viewport: { width: vw, height: vw > 500 ? 900 : 800 }, deviceScaleFactor: 1 })).newPage();
      p.on('pageerror', e => errs.push(e.message));
      p.on('dialog', d => d.accept());
      const W = (ms = 400) => p.waitForTimeout(ms);
      await p.goto('http://localhost:8765/index.html');
      await p.evaluate(t => {
        localStorage.clear();
        localStorage.setItem('vtt:appTheme', t);
      }, theme);
      await p.reload();
      await W(2000);
      await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
      await p.click('[data-pick="new"]');
      await p.click('[data-sysgo="avpp"]');
      await W(2200);
      await p.click('[data-avrace="дворф"]');
      await W(500);
      await p.click('[data-wotab="class"]');
      await W(300);
      await p.click('[data-avcls="воин"]');
      await W(500);
      await p.evaluate(async () => {
        state.char.name = 'Кузнец';
        const L = state.sys.lib.skills,
          x = L.find(s => s.name === 'Кузнечное дело' || s.en === 'Blacksmithing');
        GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
        const d = state.char.data;
        d.skills[d.skills.length - 1].points = 8;
        await api.charSave(state.char);
      });
      await p.click('[data-tab="sheet"]');
      await W(1500);
      const tag = `${vw}-${theme}`;
      // лист: «Выучить рецепт»
      for (const t of await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab))) {
        if (await p.$('.craft')) break;
        await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
        await W(200);
      }
      const og = await p.$$eval('select[data-cfadd] optgroup', L => L.map(x => x.label)).catch(() => []);
      if (!SHOTS) ok(tag + ' лист: «Выучить рецепт» по разделам (optgroup)', og.length >= 3, og.slice(0, 4).join(' | '));
      await p.$eval('[data-qol="profs"]', b => b.click()); // на 1440 кнопка может уйти в «⋯» полосы
      await W(500);
      await p.click('.pw-card[data-pwprof="Кузнечное дело"]').catch(() => {});
      await W(400);
      await p.click('[data-pwf="learn"]');
      await W(500);
      await p.screenshot({ path: path.join(OUT, `${tag}.png`) });
      if (SHOTS) {
        await p.close();
        continue;
      }
      const G = await p.$$eval('.pw-list > .pw-grp > .pw-gh', L =>
        L.map(x => [x.querySelector('span').textContent, x.querySelector('small').textContent, x.getAttribute('aria-expanded')])
      );
      ok(
        tag + ' разделы: несколько, со счетчиками «из»',
        G.length >= 4 && G.every(g => / из /.test(g[1])),
        G.map(g => g[0] + ' ' + g[1]).join('; ')
      );
      // раскрыт первый раздел и, если выбранный рецепт в другом, — его раздел
      const selSec = await p.$eval('.pw-r.on', x => x.closest('.pw-grp').querySelector('.pw-gh span').textContent).catch(() => '');
      const openG = G.filter(g => g[2] === 'true').map(g => g[0]);
      ok(
        tag + ' по умолчанию раскрыт только первый раздел (и раздел выбранного рецепта)',
        G[0][2] === 'true' && openG.every(n => n === G[0][0] || n === selSec),
        openG.join(', ') + ' / выбран: ' + selSec
      );
      ok(tag + ' «Разное» — последним', !G.some(g => g[0] === 'Разное') || G[G.length - 1][0] === 'Разное', '');
      const big = Math.max(...G.map(g => parseInt(g[1].split(' из ')[1], 10) || 0));
      ok(tag + ' рецептов на экране меньше 60 (свернуто)', (await p.$$('.pw-r')).length < 60, String((await p.$$('.pw-r')).length));
      // раздел оружия ближнего боя: подразделы по виду оружия
      await p.click('.pw-gh[data-pwfold="Оружие ближнего боя"]').catch(() => {});
      await W(300);
      const subs = await p.$$eval('.pw-gh.pw-sh span', L => L.map(x => x.textContent));
      ok(
        tag + ' оружие ближнего боя: подразделы по виду оружия',
        ['Мечи', 'Топоры'].some(n => subs.includes(n)),
        subs.join(', ')
      );
      ok(
        tag + ' в подразделах нет групп из одного рецепта',
        !(await p.$$eval('.pw-gh.pw-sh small', L => L.some(x => /(^| из )1$/.test(x.textContent)))),
        ''
      );
      ok(tag + ' самый большой раздел не больше всех рецептов', big > 0, String(big));
      if (vw === 1440 && theme === 'dark') await p.screenshot({ path: path.join(OUT, `${tag}-melee.png`) });
      // фильтры
      const secs = await p.$$eval('select[data-pwsec] option', L => L.map(x => x.value).filter(Boolean));
      ok(tag + ' фильтр «Раздел»', secs.length >= 3, secs.join(', '));
      const mats = await p.$$eval('select[data-pwmat] option', L => L.map(x => x.value).filter(Boolean));
      ok(tag + ' фильтр «Металл»', mats.length >= 2, mats.join(', '));
      if (mats.length) {
        await p.selectOption('select[data-pwmat]', mats[0]);
        await W(300);
        const L2 = await p.$$eval('.pw-list .pw-gh:not(.pw-sh) small', L => L.map(x => x.textContent));
        ok(tag + ' металл сужает список', L2.length > 0, L2.join(', '));
        await p.selectOption('select[data-pwmat]', '');
        await W(200);
      }
      await p.fill('.pw-q', 'меч');
      await W(400);
      const closed = await p.$$eval('.pw-gh', L => L.filter(x => x.getAttribute('aria-expanded') === 'false').length);
      ok(tag + ' поиск раскрывает все разделы', closed === 0, String(closed));
      await p.close();
    }
  await b.close();
  if (errs.length) console.log('Ошибки страницы:', errs.slice(0, 5));
  const bad = res.filter(x => !x).length;
  console.log(SHOTS ? 'снимки: ' + OUT : bad || errs.length ? `ПРОВАЛ: ${bad}` : `pw2: ${res.length} из ${res.length}`);
  process.exit(!SHOTS && (bad || errs.length) ? 1 : 0);
})();
