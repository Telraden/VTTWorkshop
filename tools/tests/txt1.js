// «Тексты»: перестановка разделов — перетаскивание за ручку (указатель), Alt+↑/↓ на разделе, стрелки, Ctrl+Z.
// Порядок сохраняется в персонаже и остается после перезагрузки.
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/txt1.js
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  const order = () => p.$$eval('.tx-list .tx-sec', L => L.map(x => x.textContent.trim()).join(','));
  const saved = () => p.evaluate(async id => (((await api.charLoad(id)) || {}).texts || []).map(x => x.title).join(','), cid);
  let cid;
  const open = async () => {
    await p.goto(URL0);
    await p.waitForTimeout(900);
    // приложение может открыться на последнем листе — тогда сначала на главную
    if (!(await p.$(`[data-open="${cid}"]`))) {
      await p.click('#goHome');
      await p.waitForTimeout(600);
    }
    await p.click(`[data-open="${cid}"]`);
    await p.waitForTimeout(800);
    await p.click('[data-tab="texts"]').catch(() => p.click('#topAct [data-tab="texts"]'));
    await p.waitForSelector('.tx-list .tx-sec');
    await p.waitForTimeout(300);
  };
  try {
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(900);
    cid = await p.evaluate(async () => {
      const L = await api.charList(),
        c = await api.charLoad(L[0].id);
      c.texts = ['А', 'Б', 'В', 'Г'].map(t => ({ id: 'tx' + t.charCodeAt(0), title: t, html: '<p>' + t + '</p>' }));
      await api.charSave(c);
      return c.id;
    });
    await open();
    ok(`начальный порядок: ${await order()}`, (await order()) === 'А,Б,В,Г');
    ok('у каждого раздела есть ручка', (await p.$$('.tx-list [data-grip]')).length === 4);

    // перетаскивание «В» выше «А» мышью, с чертой места вставки
    const g = await p.locator('.tx-list [data-grip="2"]').boundingBox(),
      a = await p.locator('.tx-list li[data-ti="0"]').boundingBox();
    await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await p.mouse.down();
    await p.mouse.move(g.x + g.width / 2, a.y + 6, { steps: 8 });
    const ind = await p.evaluate(() => ({
      before: !!document.querySelector('.tx-list li[data-ti="0"].drop-before'),
      dragging: !!document.querySelector('.tx-list li.tx-dragging'),
    }));
    ok('черта места вставки над «А» и раздел помечен перетаскиваемым', ind.before && ind.dragging);
    await p.mouse.up();
    await p.waitForTimeout(300);
    ok(`после перетаскивания: ${await order()}`, (await order()) === 'В,А,Б,Г');
    await p.waitForTimeout(1200);
    ok(`порядок сохранен: ${await saved()}`, (await saved()) === 'В,А,Б,Г');

    // после перезагрузки порядок тот же
    await open();
    ok(`после перезагрузки: ${await order()}`, (await order()) === 'В,А,Б,Г');

    // клавиатура: Alt+↓ на «В» дважды
    await p.focus('.tx-list .tx-sec >> nth=0');
    await p.keyboard.press('Alt+ArrowDown');
    await p.waitForTimeout(200);
    await p.keyboard.press('Alt+ArrowDown');
    await p.waitForTimeout(200);
    const kb = await order(),
      foc = await p.evaluate(() => document.activeElement && document.activeElement.textContent.trim());
    ok(`Alt+↓ дважды: ${kb}, фокус на «${foc}»`, kb === 'А,Б,В,Г' && foc === 'В');
    await p.keyboard.press('Alt+ArrowUp');
    await p.waitForTimeout(200);
    ok(`Alt+↑: ${await order()}`, (await order()) === 'А,В,Б,Г');

    // Ctrl+Z отменяет последнюю перестановку
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(300);
    ok(`Ctrl+Z: ${await order()}`, (await order()) === 'А,Б,В,Г');

    // стрелки по-прежнему работают
    await p.click('.tx-list [data-down="0"]');
    await p.waitForTimeout(250);
    ok(`стрелка «ниже» у «А»: ${await order()}`, (await order()) === 'Б,А,В,Г');
    await p.click('.tx-list [data-up="3"]');
    await p.waitForTimeout(250);
    ok(`стрелка «выше» у «Г»: ${await order()}`, (await order()) === 'Б,А,Г,В');

    // перетаскивание в самый конец и отмена без движения (щелчок по ручке ничего не меняет)
    const g1 = await p.locator('.tx-list [data-grip="0"]').boundingBox(),
      last = await p.locator('.tx-list li[data-ti="3"]').boundingBox();
    await p.mouse.move(g1.x + g1.width / 2, g1.y + g1.height / 2);
    await p.mouse.down();
    await p.mouse.move(g1.x + g1.width / 2, last.y + last.height - 2, { steps: 8 });
    const after = await p.evaluate(() => !!document.querySelector('.tx-list li[data-ti="3"].drop-after'));
    await p.mouse.up();
    await p.waitForTimeout(300);
    ok(`перетаскивание в конец (черта под последним ${after}): ${await order()}`, after && (await order()) === 'А,Г,В,Б');
    await p.click('.tx-list [data-grip="1"]');
    await p.waitForTimeout(250);
    ok('щелчок по ручке без движения ничего не меняет', (await order()) === 'А,Г,В,Б');
    await p.waitForTimeout(1200);
    ok(`итог сохранен: ${await saved()}`, (await saved()) === 'А,Г,В,Б');
  } catch (e) {
    errs.push('EX ' + e.message.split('\n')[0]);
  }
  errs.forEach(e => out.push('FAIL ' + e));
  console.log(out.join('\n'));
  const f = out.filter(x => x.startsWith('FAIL')).length;
  console.log(f ? `${f} FAIL` : `ALL OK (${out.length})`);
  await b.close();
  process.exit(f ? 1 : 0);
})();
