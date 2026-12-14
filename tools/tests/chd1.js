// Кубики в чате (14.12.2026): значки d4–d100 набором, счетчики, модификатор, команда в поле по режиму видимости
// (/roll, /gmroll, /broll, /sroll), «Бросить», правый щелчок и «×», Enter; режимы значками с подсказкой через 2 с;
// ручка высоты поля ввода (тянуть вверх, запоминается); всплывающая карточка броска не дублирует видимый чат.
// Снимки chd1-<ширина>-<вид>-<тема>.png. Запуск: node tools/tests/serve.js, затем node tools/tests/chd1.js
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  const page = async w => {
    const p = await (await b.newContext({ viewport: { width: w, height: w > 500 ? 900 : 800 } })).newPage();
    p.on('pageerror', e => errs.push(w + ' PE ' + e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(6000);
    return p;
  };
  const ta = p => p.inputValue('#chat [data-chin]');
  const last = p => p.evaluate(() => VTT.Chat.msgs[VTT.Chat.msgs.length - 1]);
  try {
    const p = await page(1440);
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(900);
    await p.click('#chatBtn');
    await p.waitForTimeout(300);
    await p.click('#chat [data-chvis="open"]');
    ok(
      '7 значков кубиков d4–d100',
      (await p.$$eval('#chat [data-chdie]', L => L.map(x => x.dataset.chdie).join())) === '4,6,8,10,12,20,100'
    );
    ok('режимы — значки без надписей', (await p.$$eval('#chat .ch-mb', L => L.map(x => x.textContent.trim()).join(''))) === '');
    await p.click('#chat [data-chdie="6"]');
    await p.click('#chat [data-chdie="6"]');
    await p.click('#chat [data-chdie="8"]');
    ok(`набор в поле: «${await ta(p)}»`, (await ta(p)) === '/roll 2d6+1d8');
    ok('счетчик на значке d6 = 2', (await p.textContent('#chat [data-chdie="6"] .ch-dn')) === '2');
    await p.click('#chat [data-chdmod="1"]');
    ok(`модификатор: «${await ta(p)}»`, (await ta(p)) === '/roll 2d6+1d8+1');
    await p.click('#chat [data-chdie="6"]', { button: 'right' });
    ok(`правый щелчок убирает один: «${await ta(p)}»`, (await ta(p)) === '/roll 1d6+1d8+1');
    await p.click('#chat [data-chvis="gm"]');
    ok(`режим «Только ведущему» меняет команду: «${await ta(p)}»`, (await ta(p)) === '/gmroll 1d6+1d8+1');
    ok('рядом видна команда режима', (await p.textContent('#chat .ch-cmd')) === '/gmroll');
    await p.click('#chat [data-chvis="blind"]');
    ok(`вслепую: «${await ta(p)}»`, (await ta(p)) === '/broll 1d6+1d8+1');
    await p.click('#chat [data-chvis="self"]');
    ok(`только себе: «${await ta(p)}»`, (await ta(p)) === '/sroll 1d6+1d8+1');
    await p.click('#chat [data-chvis="open"]');
    // подпись после команды сохраняется
    await p.fill('#chat [data-chin]', '/roll 1d6+1d8+1 удар');
    await p.click('#chat [data-chdie="20"]');
    ok(`подпись остается: «${await ta(p)}»`, (await ta(p)) === '/roll 1d6+1d8+1d20+1 удар');
    await p.click('#chat [data-chdpool="roll"]');
    await p.waitForTimeout(350);
    let m = await last(p);
    ok(
      `«Бросить»: в ленте ${m && m.expr} = ${m && m.total} («${m && m.title}»)`,
      m && m.expr === '1d6+1d8+1d20+1' && m.title === 'удар' && m.vis === 'open'
    );
    ok('после броска набор и поле пустые', (await ta(p)) === '' && !(await p.$('#chat .ch-dn')));
    ok('карточка броска не всплывает при видимом чате', await p.$eval('#dice', d => d.hidden));
    for (const [k, c] of [
      ['gm', 'gm'],
      ['blind', 'blind'],
      ['self', 'self'],
    ]) {
      await p.click(`#chat [data-chvis="${k}"]`);
      await p.click('#chat [data-chdie="4"]');
      await p.press('#chat [data-chin]', 'Enter');
      await p.waitForTimeout(300);
      m = await last(p);
      ok(`Enter в режиме ${k}: бросок ${m && m.expr}, видимость ${m && m.vis}`, m && m.expr === '1d4' && m.vis === c);
    }
    await p.click('#chat [data-chvis="open"]');
    await p.click('#chat [data-chdie="10"]');
    await p.click('#chat [data-chdpool="clear"]');
    ok('«×» убирает набор', (await ta(p)) === '' && (await p.$eval('#chat [data-chdpool="roll"]', x => x.disabled)));
    // подсказка — только через 2 с
    await p.hover('#chat [data-chvis="gm"]');
    await p.waitForTimeout(1200);
    const early = !!(await p.$('.ui-tip'));
    await p.waitForTimeout(1200);
    const tip = await p.$('.ui-tip');
    ok(
      `подсказка не раньше 2 с, потом «${tip && (await tip.textContent()).slice(0, 30)}»`,
      !early && tip && /Только ведущему/.test(await tip.textContent())
    );
    // ручка высоты поля ввода
    const h0 = await p.$eval('#chat [data-chin]', x => x.offsetHeight),
      g = await p.$eval('#chat .ch-grip', x => {
        const r = x.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
    await p.mouse.move(g[0], g[1]);
    await p.mouse.down();
    await p.mouse.move(g[0], g[1] - 100, { steps: 5 });
    await p.mouse.up();
    const h1 = await p.$eval('#chat [data-chin]', x => x.offsetHeight);
    ok(`ручка вверх — поле выше (${h0} → ${h1})`, h1 >= h0 + 90);
    await p.waitForTimeout(300);
    await p.reload();
    await p.waitForTimeout(900);
    await p.click('#chatBtn');
    await p.waitForTimeout(300);
    const h2 = await p.$eval('#chat [data-chin]', x => x.offsetHeight);
    ok(`высота запомнена после перезагрузки (${h2})`, Math.abs(h2 - h1) < 3);
    // режимы, кубики и поле не перекрываются
    const over = await p.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect();
      const a = r('#chat .ch-mode'),
        d = r('#chat .ch-dice'),
        t = r('#chat [data-chin]');
      return a.bottom <= d.top + 1 && d.bottom <= t.top + 1;
    });
    ok('режимы, кубики и поле ввода не перекрываются', over);
    // чат закрыт — карточка всплывает; настройка «всегда/никогда»
    await p.click('#chatBtn');
    await p.waitForTimeout(200);
    await p.evaluate(() => VTT.rollAny({ kind: 'expr', expr: '1d6', title: 'без чата' }));
    ok('чат закрыт — карточка броска всплывает', !(await p.$eval('#dice', d => d.hidden)));
    await p.evaluate(() => (VTT.G$ ? (VTT.G$.ROLL_POP = 'never') : 0));
    await p.close();
    // снимки: 1440 и 390, три вида, две темы
    for (const w of [1440, 390])
      for (const look of ['forged', 'quiet', 'soft'])
        for (const th of ['dark', 'light']) {
          const q = await page(w);
          await q.goto(URL0);
          await q.evaluate(
            ([l, t]) => {
              localStorage.clear();
              localStorage.setItem('vtt:look', l);
              localStorage.setItem('vtt:appTheme', t);
            },
            [look, th]
          );
          await q.reload();
          await q.waitForTimeout(900);
          await q.click('#chatBtn').catch(() => q.evaluate(() => VTT.Chat.toggle(true)));
          await q.waitForTimeout(300);
          await q.click('#chat [data-chdie="6"]');
          await q.click('#chat [data-chdie="6"]');
          await q.click('#chat [data-chdie="20"]');
          await q.click('#chat [data-chdmod="1"]');
          const fit = await q.evaluate(() => {
            const c = document.querySelector('#chat').getBoundingClientRect();
            return [...document.querySelectorAll('#chat .ch-foot *')].every(x => {
              const r = x.getBoundingClientRect();
              return !r.width || (r.left >= c.left - 1 && r.right <= c.right + 1);
            });
          });
          ok(`${w} ${look} ${th}: нижняя часть чата в пределах панели`, fit);
          await q.screenshot({ path: path.join(__dirname, `chd1-${w}-${look}-${th}.png`) });
          await q.close();
        }
  } catch (e) {
    out.push('FAIL исключение: ' + e.message);
  }
  await b.close();
  console.log(out.join('\n'));
  if (errs.length) console.log(errs.join('\n'));
  const bad = out.filter(x => x.startsWith('FAIL')).length + errs.length;
  console.log(bad ? `ОШИБОК: ${bad}` : 'ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ');
  process.exit(bad ? 1 : 0);
})();
