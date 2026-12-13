const { chromium } = require('playwright');
const O = __dirname + '/c1/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    window.askText = async (t, d) => d || 'Тест';
  });
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(4000);
      await fn();
      await p.waitForTimeout(350);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  const r = await p.evaluate(async () => {
    const out = {};
    for (const id of ['fom2', 'gurps4', 'dnd2024', 'pf2e']) {
      const S = await Sys.get(id),
        E = Sys.eng(S);
      const d = E.blank(S).data || E.blank(S);
      const c = { id: 't' + id, system: id, data: d };
      out[id] = { bars: JSON.stringify(Sys.bars(c)).slice(0, 90), book: Rules.book ? Rules.book(S).length : '-', can: Shop.can(S) };
      if (Shop.can(S)) {
        const it = (S.lib.equipment || []).find(x => Shop.price(S, x) > 0);
        out[id].price = Shop.price(S, it);
        if (id === 'gurps4') d.money = 5000;
        else d.coins = { gp: 500 };
        out[id].pay = JSON.stringify(Shop.pay(S, d, Shop.price(S, it))) + ' ' + Shop.wallet(S, d);
        const before = JSON.stringify(d).length;
        E.take(S, c, { raw: it, type: 'item', name: it.name });
        out[id].took = JSON.stringify(d).length > before;
      }
    }
    // campaign id
    await Lore.ensure();
    const l = await api.charList();
    const c = await api.charLoad(l[0].id);
    c.campaign = 'Альфа';
    c.calShared = true;
    await api.charSave(c);
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await step('lore', () => p.click('[data-mnuhsec="world"]').then(() => p.click('[data-go2="lore"]')));
  await step('nb', () => p.click('[data-lnb="campaign"]'));
  await step('name', () => p.fill('[data-lb="name"]', 'Альфа'));
  await p.locator('[data-lb="name"]').dispatchEvent('change');
  await p.waitForTimeout(900);
  console.log(
    'linked:',
    await p.evaluate(async () => {
      const l = await api.charList();
      return l
        .filter(x => x.campId)
        .map(x => x.campaign + ':' + !!x.campId)
        .join();
    })
  );
  await p.evaluate(async () => {
    const b = Lore.books().find(x => x.kind === 'campaign');
    await api.kvSet('cal:' + b.id, { stamp: 5, day: 3 });
  });
  await step('rename', () => p.fill('[data-lb="name"]', 'Бета'));
  await p.locator('[data-lb="name"]').dispatchEvent('change');
  await p.waitForTimeout(1200);
  console.log(
    'renamed:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const b = Lore.books().find(x => x.kind === 'campaign');
      const c = l.find(x => x.campId);
      return c.campaign + ' cal:' + JSON.stringify(await api.kvGet('cal:' + c.campId, null)) + ' chron:' + Lore.inCamp(c, Lore.book(b.id));
    })
  );
  await step('chron', () => p.click('[data-lchron]'));
  await p.waitForTimeout(600);
  console.log('pcs in chron:', await p.$$eval('.ch-card', x => x.length));
  console.log(errs.join('\n'));
  await b.close();
})();
