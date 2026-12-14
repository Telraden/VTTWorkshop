// Части тела в виде листа «Новый» (gurps-limbs.js, sheet-gurps-inv.js), 14.12.2026: состав тела по чертам (Extra Arm,
// One Arm, One Eye, Lame (Missing Legs), Flight (Winged), хвост), выбита / искалечена / отсутствует щелчком по плитке
// «СП по частям тела», отметка на плитке, на слоте и строкой под фигурой, строка в чат, закрепленное чертой не снимается,
// Esc закрывает окно; хранение D.limbs; GURPS и АвПП; 1440 и 390. Снимки — notes/witcher-shots/limbs-*.png.
// Запуск (нужен сервер на 8765): node tools/tests/lmb1.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'witcher-shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  // ---------- состав тела по чертам (без экрана) ----------
  const body = await p.evaluate(async () => {
    const { Limbs } = await import('./gurps-limbs.js');
    const keys = D => Limbs.bodyOf(D).map(x => x.key + (x.fixed ? ':' + x.fixed : ''));
    return {
      plain: keys({ traits: [] }),
      xarm: keys({ traits: [{ name: 'Extra Arm', levels: 2 }] }),
      one: keys({ traits: [{ name: 'One Arm' }, { name: 'One Eye' }] }),
      legless: keys({ traits: [{ name: 'Lame (Missing Legs)' }] }),
      wings: keys({ traits: [{ name: 'Flight', modifiers: [{ name: 'Winged' }] }, { name: 'Crushing Striker (Tail)' }] }),
      off: keys({ traits: [{ name: 'One Arm', disabled: true }] }),
    };
  });
  ok(
    'обычное тело: 2 руки, 2 кисти, 2 ноги, 2 ступни, 2 глаза',
    body.plain.length === 10 && !body.plain.some(k => k.includes(':')),
    body.plain.join()
  );
  ok(
    'Extra Arm 2: руки 3 и 4',
    body.xarm.includes('arm-3') && body.xarm.includes('arm-4') && body.xarm.includes('hand-4'),
    body.xarm.join()
  );
  ok(
    'One Arm и One Eye: левой руки, кисти и глаза нет (закреплено)',
    ['arm-l:lost', 'hand-l:lost', 'eye-l:lost'].every(k => body.one.includes(k)),
    body.one.join()
  );
  ok(
    'Lame (Missing Legs): ног и ступней нет',
    ['leg-r:lost', 'leg-l:lost', 'foot-r:lost', 'foot-l:lost'].every(k => body.legless.includes(k)),
    body.legless.join()
  );
  ok(
    'Flight (Winged) и хвост: крылья и хвост',
    ['wing-r', 'wing-l', 'tail'].every(k => body.wings.includes(k)),
    body.wings.join()
  );
  ok('выключенная черта не в счет', !body.off.some(k => k.includes(':')), body.off.join());
  // ---------- персонаж АвПП с One Eye ----------
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      d = GURPS4.blank(S),
      c = {
        id: 'lmb1-1',
        system: 'avpp',
        name: 'Гаррош',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        view: 'witcher',
      };
    d.origin = { race: 'орк' };
    d.raceName = 'Орк';
    d.traits.push({ id: 'lmb-t1', name: 'One Eye', ru: 'Одноглазый', base_points: -15 });
    await api.charSave(c);
    return c.id;
  });
  const load = () => p.evaluate(i => api.charLoad(i), id);
  await p.click('#goHome');
  await W();
  await p.click(`[data-open="${id}"]`);
  await W(1000);
  ok('вид «Новый»: плитки рук, кистей, ног, ступней и головы — кнопки', (await p.$$('.wv-drs [data-wvlimb]')).length === 5);
  ok('Голова: глаз по черте отмечен «нет»', /нет/.test(await p.textContent('.wv-drs [data-wvlimb="skull"]')));
  ok('под фигурой: «Левый глаз: отсутствует»', /Левый глаз: отсутствует/.test(await p.textContent('.wv-doll figcaption')));
  // рука: искалечена
  await p.click('.wv-drs [data-wvlimb="arm"]');
  await W(400);
  ok(
    'окно «Руки»: правая и левая, четыре состояния',
    (await p.$$('.wv-lpop .wv-lrow')).length === 2 && (await p.$$('.wv-lpop [data-wvls^="arm-l|"]')).length === 4
  );
  await p.click('.wv-lpop [data-wvls="arm-l|crip"]');
  await W(600);
  let c = await load();
  ok('левая рука искалечена: D.limbs', c.data.limbs && c.data.limbs['arm-l'] === 'crip', JSON.stringify(c.data.limbs));
  ok('плитка «Руки» — отметка «иск.»', /иск\./.test(await p.textContent('.wv-drs [data-wvlimb="arm"]')));
  ok('на слоте «Руки» — значок', await p.$('[data-wvslot="arms"] .wv-lb.st-crip'));
  ok('под фигурой — «Левая рука: искалечена»', /Левая рука: искалечена/.test(await p.textContent('.wv-doll figcaption')));
  ok('в чате «левая рука — искалечена»', await p.evaluate(() => VTT.Chat.msgs.some(m => /левая рука — искалечена/.test(m.text || ''))));
  ok('окно остается открытым, выбор отмечен', (await p.getAttribute('.wv-lpop [data-wvls="arm-l|crip"]', 'aria-checked')) === 'true');
  await p.click('.wv-lpop [data-wvls="arm-r|out"]');
  await W(500);
  await p.screenshot({ path: path.join(SHOTS, 'limbs-1440.png') });
  await p.keyboard.press('Escape');
  await W(400);
  ok('Esc закрывает окно', !(await p.$('.wv-lpop')));
  // голова: глаз по черте — без кнопок
  await p.click('.wv-drs [data-wvlimb="skull"]');
  await W(400);
  ok(
    'глаз по черте: подпись «черта «Одноглазый»», без кнопок',
    /черта «Одноглазый»/.test(await p.textContent('.wv-lpop')) && !(await p.$('.wv-lpop [data-wvls^="eye-l|"]'))
  );
  await p.click('.wv-lpop [data-wvlclose]');
  await W(300);
  // снять
  await p.click('.wv-drs [data-wvlimb="arm"]');
  await W(300);
  await p.click('.wv-lpop [data-wvls="arm-l|"]');
  await W(500);
  c = await load();
  ok('«цела» снимает отметку', !c.data.limbs || !c.data.limbs['arm-l'], JSON.stringify(c.data.limbs));
  ok('правая выбита осталась', c.data.limbs && c.data.limbs['arm-r'] === 'out');
  // 390
  await p.setViewportSize({ width: 390, height: 844 });
  await W(700);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok('390: ничего не выходит за край', over <= 1, String(over));
  await p.$eval('.wv-lpop', x => x.scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: path.join(SHOTS, 'limbs-390.png') });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `Все ${n} проверок прошли` : `ПРОВАЛ: ${res.length - n}`);
  await b.close();
  process.exit(n === res.length ? 0 : 1);
})();
