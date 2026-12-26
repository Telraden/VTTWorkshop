// scn2 — находки обхода экранов 26.12.2026, по одной проверке на каждую:
//   390: «Атаки» D&D и «Удары» PF2e видны (их строки прятали карточки оружия GURPS), «Навыки» PF2e во всю ширину блока,
//        «Журнал» не шире экрана, выбранный раздел настроек не за краем, «3D» не закрывает инструменты стола;
//   1440: «Макет» — вкладки при прокрутке под шапкой, «Добавить» закрывается у персонажа другой системы и не под рядом сумок,
//        режим оружия АвПП без повтора названия, пустой текст — 0 знаков, названия ползунков токена слева.
// Запуск: node tools/tests/serve.js, затем node tools/tests/scn2.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
let bad = 0;
const ok = (n, v, i = '') => {
  if (!v) bad++;
  console.log(v ? 'OK  ' : 'FAIL', n, v ? '' : JSON.stringify(i));
};
const T = ms => new Promise(r => setTimeout(r, ms));
async function open(b, w, h) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  p.on('pageerror', e => ok('ошибка страницы', false, e.message));
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('.home');
  await T(900);
  await p.evaluate(() => document.querySelector('#wnCard')?.remove());
  const make = sys =>
    p.evaluate(async sys => {
      const z = ms => new Promise(r => setTimeout(r, ms));
      // под нагрузкой главная рисуется дольше: ждем ее, а не время
      for (let k = 0; k < 10 && !document.querySelector(`[data-sysgo="${sys}"]`); k++) {
        await VTT.go('home');
        await z(300);
        document.querySelector('[data-pick="new"]')?.click();
        await z(300);
      }
      document.querySelector(`[data-sysgo="${sys}"]`).click();
      for (let i = 0; i < 60 && !(VTT.state.char && VTT.state.char.system === sys); i++) await z(100);
      const c = VTT.state.char;
      delete c.wiz;
      if (sys === 'avpp') {
        const S = await Sys.get(sys),
          lib = await GURPS4.lib(S);
        c.data.phase = 'play';
        GURPS4.take(S, c, { raw: lib.equipment.find(x => x.name === 'Палаш'), type: 'item' });
        c.data.equip.forEach(e => (e.worn = true));
      }
      await window.api.charSave(c);
      return c.id;
    }, sys);
  const go = async (id, tab, page) => {
    await p.evaluate(([id, tab]) => VTT.go('char', { charId: id, tab }), [id, tab]);
    await T(700);
    if (page) {
      await p.evaluate(g => [...document.querySelectorAll(`#view [data-ptab="${g}"]`)].find(x => x.offsetWidth)?.click(), page);
      await T(400);
    }
  };
  return { p, make, go };
}
async function narrow(b) {
  const { p, make, go } = await open(b, 390, 844);
  const d = await make('dnd2024'),
    f = await make('pf2e');
  const row = s => p.evaluate(s => (document.querySelector(`#view ${s} tr:nth-child(2)`) || {}).offsetHeight || 0, s);
  await go(d, 'sheet', 'p3');
  ok('390: строка «Атаки» D&D видна', (await row('table.d-atk')) > 20);
  await go(f, 'sheet', 'p3');
  ok('390: строка «Удары» PF2e видна', (await row('table.p2-wp')) > 20);
  await go(f, 'sheet', 'p2');
  const sk = await p.evaluate(() => {
    const t = [...document.querySelectorAll('#view table.g-sk')].pop(),
      b = [...t.querySelectorAll('button')].filter(x => x.offsetWidth > 30).pop();
    return [t.getBoundingClientRect().right, b.getBoundingClientRect().right];
  });
  ok('390: числа «Навыков» PF2e у правого края блока', sk[0] - sk[1] < 24, sk);
  await go(f, 'sheet', 'jt');
  ok('390: «Журнал» не шире экрана', (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await p.evaluate(() => VTT.go('about'));
  await T(600);
  await p.evaluate(() => document.querySelector('[data-setg="help"]').click());
  const tab = await p.evaluate(() => {
    const r = document.querySelector('.set-tab.on').getBoundingClientRect();
    return [r.left, r.right];
  });
  ok('390: выбранный раздел настроек виден', tab[0] >= 0 && tab[1] <= 390, tab);
  await p.evaluate(() => VTT.go('table'));
  await p.waitForSelector('.tb-3d', { timeout: 15000 });
  await T(500);
  ok('390: «3D» справа', (await p.evaluate(() => document.querySelector('.tb-3d').getBoundingClientRect().left)) > 195);
}
async function wide(b) {
  const { p, make, go } = await open(b, 1440, 900);
  const a = await make('avpp'),
    d = await make('dnd2024');
  await go(a, 'sheet', 'p4');
  const m = await p.evaluate(() => [...document.querySelectorAll('#view td.g-wm')].map(x => x.textContent.trim()));
  ok('режим оружия АвПП без повтора названия', m.includes('замах') && !m.some(x => /Палаш/.test(x)), m);
  await p.evaluate(() => document.querySelector('[data-shopgo]').click());
  await p.waitForSelector('#cpSide');
  await T(400);
  const s = await p.evaluate(() => {
    const c = document.querySelector('#cpSide').getBoundingClientRect(),
      g = document.querySelector('.bbar').getBoundingClientRect();
    return [g.right, c.left];
  });
  ok('ряд сумок левее панели «Добавить»', s[0] <= s[1], s);
  await go(d, 'layout');
  ok('«Добавить» закрылась у персонажа другой системы', await p.evaluate(() => !document.querySelector('#cpSide')));
  await p.evaluate(() => window.scrollTo(0, 60));
  await T(300);
  const top = await p.evaluate(() => {
    const r = document.querySelector('.ted-bar .stabs button').getBoundingClientRect();
    return [r.top, !!document.elementFromPoint(r.left + r.width / 2, Math.min(80, r.bottom - 4)).closest('.top')];
  });
  ok('«Макет»: вкладки при прокрутке под шапкой', top[0] < 80 && top[1], top);
  await go(d, 'texts');
  const st = await p.evaluate(() => document.querySelector('.tx-stat').textContent);
  ok('пустой текст — 0 знаков', /Слов: 0 · знаков: 0/.test(st), st);
  await p.evaluate(() => VTT.go('tokens'));
  await p.waitForSelector('.tk-rng .rng');
  const tk = await p.evaluate(() =>
    [...document.querySelectorAll('.tk-rng')]
      .filter(x => x.offsetWidth)
      .every(x => x.querySelector('.row > span').getBoundingClientRect().right <= x.querySelector('.rng').getBoundingClientRect().left + 1)
  );
  ok('токены: название ползунка слева от него', tk);
}
(async () => {
  const b = await chromium.launch();
  await Promise.all([narrow(b), wide(b)]);
  await b.close();
  console.log(bad ? `scn2: ошибок ${bad}` : 'scn2: ALL OK');
  process.exit(bad ? 1 : 0);
})();
