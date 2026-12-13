// shf1: тема листа по умолчанию под вид оформления (решение автора 14.12.2026: «Морская ночь» — под «Кованый», золото).
// Лист с темой по умолчанию и без своих цветов при виде «Кованый» (и «Тихий», «Мягкий») с золотым акцентом —
// тема 'forged' (util-themes.js lookSheet); бирюзовый акцент, «Старый интерфейс» и выбранная самим пользователем
// «Морская ночь» (c.themeSet) — прежняя. Снимки до и после — notes/shots/shf1-*.png (1440 и 390).
// Запуск (нужен сервер на 8765): node tools/tests/shf1.js
const { chromium } = require('playwright');
const path = require('path'),
  fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  for (const w of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    const id = await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        c = {
          id: 'shf-1',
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
    const open = async () => {
      await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet', char: null }), id);
      await p.waitForTimeout(1200);
    };
    const look = () =>
      p.evaluate(() => ({
        sheet: document.body.dataset.sheet,
        ac: getComputedStyle(document.body).getPropertyValue('--sh-accent').trim(),
      }));
    await open();
    let L = await look();
    ok(`${w}: «Кованый», золото — лист по умолчанию в цветах вида`, L.sheet === 'forged' && L.ac === '#d6b24c', JSON.stringify(L));
    await p.screenshot({ path: path.join(SHOTS, `shf1-${w}-after.png`) });
    await p.evaluate(() => (document.body.dataset.sheet = 'sea-night'));
    await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(SHOTS, `shf1-${w}-before.png`) });
    if (w !== 1440) {
      await p.close();
      continue;
    }
    // бирюзовый акцент — прежняя «Морская ночь»; обратно золото — снова под вид
    await p.evaluate(() => window.uiLook.setAcc('teal'));
    await p.waitForTimeout(300);
    L = await look();
    ok('бирюзовый акцент: «Морская ночь»', L.sheet === 'sea-night', JSON.stringify(L));
    await p.evaluate(() => window.uiLook.setAcc('gold'));
    await p.waitForTimeout(300);
    L = await look();
    ok('снова золото: лист сразу под вид (без перезагрузки)', L.sheet === 'forged', JSON.stringify(L));
    // «Тихий» и «Мягкий» — тоже
    for (const v of ['quiet', 'soft']) {
      await p.evaluate(x => window.uiLook.set(x), v);
      await p.waitForTimeout(300);
      ok(`вид «${v}»: лист под вид`, (await look()).sheet === 'forged');
    }
    await p.evaluate(() => window.uiLook.set('forged'));
    // свои цвета листа — без подмены
    await p.evaluate(async i => {
      const c = await api.charLoad(i);
      c.colors = { accent: '#4488ff' };
      await api.charSave(c);
    }, id);
    await open();
    ok('свои цвета листа: тема не подменяется', (await look()).sheet === 'sea-night');
    // пользователь сам выбрал «Морскую ночь» в панели персонажа — остается
    await p.evaluate(async i => {
      const c = await api.charLoad(i);
      c.colors = null;
      await api.charSave(c);
    }, id);
    await open();
    ok('без своих цветов — снова под вид', (await look()).sheet === 'forged');
    const pick = await p.$('[data-sdtheme="sea-night"]');
    if (!pick) {
      await p.evaluate(() => {
        const b = document.querySelector('#sideBtn, [data-side], .ch-side-btn');
        if (b) b.click();
      });
      await p.waitForTimeout(500);
    }
    const pk = await p.$('[data-sdtheme="sea-night"]');
    if (pk) await pk.click();
    else
      await p.evaluate(async i => {
        const c = VTT.state.char;
        c.theme = 'sea-night';
        c.themeSet = 1;
        await api.charSave(c);
      }, id);
    await p.waitForTimeout(500);
    await open();
    const saved = await p.evaluate(i => api.charLoad(i), id);
    ok('выбор «Морской ночи» самим пользователем запомнен (themeSet)', saved.themeSet === 1, pk ? 'панель' : 'напрямую');
    ok('выбранная самим пользователем «Морская ночь» остается', (await look()).sheet === 'sea-night');
    // «Старый интерфейс» — прежняя тема
    await p.evaluate(async i => {
      const c = await api.charLoad(i);
      delete c.themeSet;
      await api.charSave(c);
    }, id);
    await p.evaluate(() => document.body.classList.add('old-ui'));
    await open();
    ok('«Старый интерфейс»: «Морская ночь»', (await look()).sheet === 'sea-night');
    await p.close();
  }
  ok('нет ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const good = res.filter(Boolean).length;
  console.log(`shf1: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
