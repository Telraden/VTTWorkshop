// Части тела в виде листа «Новый» (gurps-limbs.js, sheet-gurps-inv.js), 14.12.2026: состав тела по чертам (Extra Arm,
// One Arm, One Eye, Lame (Missing Legs), Flight (Winged), хвост), выбита / искалечена / отсутствует щелчком по плитке
// «СП по частям тела», отметка на плитке и на слоте (строки под фигурой нет — замечание автора 16.12.2026), строка в чат, закрепленное чертой не снимается,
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
    'Lame (Missing Legs): нет одной (левой) ноги и ступни (с. 141)',
    ['leg-l:lost', 'foot-l:lost', 'leg-r', 'foot-r'].every(k => body.legless.includes(k)),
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
  // плитка с частью тела: пара вместе («arm») или по сторонам («larm», «rarm») — раскладка gurps-limbs.js drTiles (16.12.2026)
  const tileFor = async (zone, side) => ((await p.$(`.wv-drs [data-wvlimb="${zone}"]`)) ? zone : (side === 'r' ? 'r' : 'l') + zone);
  const openFor = async (zone, side) => {
    const k = await tileFor(zone, side);
    if ((await p.getAttribute(`.wv-drs [data-wvlimb="${k}"]`, 'aria-expanded')) !== 'true') await p.click(`.wv-drs [data-wvlimb="${k}"]`);
    await W(300);
    return k;
  };
  ok(
    'вид «Новый»: все плитки — кнопки, с ЖВО',
    (await p.$$('.wv-drs [data-wvlimb]')).length === 9 && !!(await p.$('.wv-drs [data-wvlimb="vitals"]'))
  );
  ok('Голова: глаз по черте отмечен «нет»', /нет/.test(await p.textContent('.wv-drs [data-wvlimb="skull"]')));
  ok(
    'под фигурой строки о частях тела нет (замечание автора 16.12.2026)',
    !/отсутствует|искалечена|выбита/.test(await p.textContent('.wv-doll figcaption'))
  );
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
  ok(
    'руки разошлись: «Л. рука» с отметкой «иск.», «П. рука» без нее',
    /иск\./.test(await p.textContent('.wv-drs [data-wvlimb="larm"]')) &&
      !/иск\./.test(await p.textContent('.wv-drs [data-wvlimb="rarm"]')) &&
      !(await p.$('.wv-drs [data-wvlimb="arm"]'))
  );
  ok('на слоте «Руки: левая» — значок', await p.$('[data-wvslot="arms-l"] .wv-lb.st-crip'));
  ok('под фигурой — без строки «Левая рука: искалечена»', !/Левая рука: искалечена/.test(await p.textContent('.wv-doll figcaption')));
  ok('в чате «левая рука — искалечена»', await p.evaluate(() => VTT.Chat.msgs.some(m => /левая рука — искалечена/.test(m.text || ''))));
  ok('окно остается открытым, выбор отмечен', (await p.getAttribute('.wv-lpop [data-wvls="arm-l|crip"]', 'aria-checked')) === 'true');
  await openFor('arm', 'r');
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
  await openFor('arm', 'l');
  await p.click('.wv-lpop [data-wvls="arm-l|"]');
  await W(500);
  c = await load();
  ok('«цела» снимает отметку', !c.data.limbs || !c.data.limbs['arm-l'], JSON.stringify(c.data.limbs));
  ok('правая выбита осталась', c.data.limbs && c.data.limbs['arm-r'] === 'out');
  // ---------- последствия по Basic Set ----------
  const fx = () =>
    p.evaluate(() => {
      const D = VTT.state.char.data,
        K = VTT.GURPS4.calc(D);
      return {
        bm: K.bm,
        bs: K.bs,
        move: K.move,
        atk: VTT.Conds.gurps(D, 'atk', 'dx'),
        ratk: VTT.Conds.gurps(D, 'ratk', 'dx'),
        lmb: VTT.Limbs.rollMod(D, 'atk'),
        why: VTT.Conds.gurpsWhy(D, 'atk', 'dx'),
        arms: VTT.Hands ? VTT.Hands.handsOf(D).arms : null,
        prone: VTT.Conds.has(D, 'prone'),
      };
    });
  let f = await fx();
  ok('один глаз (черта): −1 к ближней атаке, −3 к дистанционной (с. 147)', f.atk === -1 && f.ratk === -3, JSON.stringify(f));
  ok('в окне броска видно «Один глаз −1»', /Один глаз −1/.test(f.why), f.why);
  ok('Базовый ход без хромоты — как был', f.bm === Math.floor(f.bs), JSON.stringify(f));
  // ступня искалечена: Lame (Crippled Legs) — Базовый ход не больше половины Базовой скорости, −3 к ближнему бою, падает
  await p.click('.wv-lpop [data-wvlclose]').catch(() => {});
  await p.click('.wv-drs [data-wvlimb="foot"]');
  await W(300);
  await p.click('.wv-lpop [data-wvls="foot-l|crip"]');
  await W(500);
  f = await fx();
  ok(
    'ступня искалечена: Базовый ход ⌊Базовой скорости / 2⌋, −3 и −1 к ближней атаке',
    f.bm === Math.floor(f.bs / 2) && f.lmb === -4,
    JSON.stringify(f)
  );
  ok('падает: состояние «Лежа» (с. 421)', f.prone, JSON.stringify(f));
  ok(
    'в чате «падает (с. 421)»',
    await p.evaluate(() => VTT.Chat.msgs.some(m => /ступня — искалечена; падает \(с\. 421\)/.test(m.text || '')))
  );
  ok('в окне — «Учтено в листе: …»', /Учтено в листе: искалечена ступня/.test(await p.textContent('.wv-lpop')));
  // нога отсутствует: Lame (Missing Legs) — Базовый ход 2, −6
  await p.click('.wv-lpop [data-wvlclose]');
  await p.click('.wv-drs [data-wvlimb="leg"]');
  await W(300);
  await p.click('.wv-lpop [data-wvls="leg-l|lost"]');
  await W(500);
  f = await fx();
  ok('нет ноги: Базовый ход 2, −6 и −1 к ближней атаке', f.bm === Math.min(2, Math.floor(f.bs)) && f.lmb === -7, JSON.stringify(f));
  await openFor('leg', 'r');
  await p.click('.wv-lpop [data-wvls="leg-r|crip"]');
  await W(500);
  f = await fx();
  ok('все ноги: Базовый ход 0, Ход 0 (Legless)', f.bm === 0 && f.move === 0, JSON.stringify(f));
  // рука искалечена — держит одна рука (с. 421)
  await p.click('.wv-lpop [data-wvlclose]');
  await openFor('arm', 'l');
  await p.click('.wv-lpop [data-wvls="arm-l|crip"]');
  await W(500);
  f = await fx();
  ok('рука искалечена: свободных рук для оружия 1', f.arms === 1, JSON.stringify(f));
  ok(
    'в чате «роняет то, что было в этой руке»',
    await p.evaluate(() => VTT.Chat.msgs.some(m => /роняет то, что было в этой руке/.test(m.text || '')))
  );
  await p.screenshot({ path: path.join(SHOTS, 'limbs-fx-1440.png') });
  // 390
  await p.setViewportSize({ width: 390, height: 844 });
  await W(700);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  ok('390: ничего не выходит за край', over <= 1, String(over));
  await p.$eval('.wv-lpop, .wv-drs', x => x.scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: path.join(SHOTS, 'limbs-390.png') });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `Все ${n} проверок прошли` : `ПРОВАЛ: ${res.length - n}`);
  await b.close();
  process.exit(n === res.length ? 0 : 1);
})();
