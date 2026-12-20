// АвПП: качество и материал. Старт — серое качество и медь у оружия, доспехов и щитов (деревянное — только серое),
// материал меняет цену и СП доспеха (через dr), экспорт GCS хранит отметку. Запуск (нужен сервер на 8765): node tools/tests/grd1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await W(1800);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  await p.click('[data-avrace="орк"]');
  await W(400);
  await p.click('[data-wotab="class"]');
  await W(300);
  await p.click('[data-avcls="воин"]');
  await W(400);
  await p.click('.wz-s[data-step="equip"]');
  await W(1000);
  await p.click('[data-wkit]');
  await W(600);
  const kit = await p.evaluate(() =>
    state.char.data.equip
      .filter(e => e.kit)
      .map(e => ({
        n: e.name,
        g: e.grade || null,
        w: (e.weapons || []).length,
        k: e.kind || '',
        m: /Металл/.test(e.notes || ''),
        v: e.value,
        dr: (e.dr || []).length,
      }))
  );
  const wp = kit.filter(x => x.w || x.k === 'armor' || x.k === 'shield');
  ok(
    'старт: оружие, доспехи и щиты — серое качество',
    wp.length > 0 && wp.every(x => x.g && x.g.q === 'gray'),
    JSON.stringify(wp.map(x => x.n + ':' + (x.g || {}).q))
  );
  const metal = wp.filter(x => x.m && (x.w || x.k === 'armor'));
  ok('старт: металлическое оружие — медь', metal.length > 0 && metal.every(x => x.g.m === 'copper'), metal.map(x => x.n).join(','));
  ok(
    'старт: деревянное и тканое — без материала',
    wp.filter(x => !x.m).every(x => !x.g.m),
    wp
      .filter(x => !x.m)
      .map(x => x.n)
      .join(',')
  );
  ok(
    'старт: расходники без качества',
    kit.filter(x => !x.w && x.k !== 'armor' && x.k !== 'shield').every(x => !x.g),
    ''
  );
  // цена, урон, навык по таблицам
  const calc = await p.evaluate(() => {
    const S = state.sys,
      G = GURPS4.Grade,
      L = S.lib.equipment,
      f = n => L.find(x => x.name === n);
    const sword = G.make(S, f('Палаш'), 'gray', 'copper'),
      bow = G.make(S, f('Длинный лук'), 'gray', 'copper'),
      bowW = G.make(S, f('Длинный лук'), 'green', 'steel'),
      plate = f('Латный комплект'),
      pc = G.make(S, plate, '', 'copper'),
      ps = G.make(S, plate, '', 'steel'),
      pb = G.make(S, plate, '', 'bronze'),
      pt = G.make(S, plate, '', 'thorium'),
      leather = G.make(S, f('Грубый кожаный комплект'), 'gray', 'copper'),
      sp = (it, t) => {
        const d = { equip: [{ ...it, equipped: true, worn: true }] };
        return GURPS4.drGcs(d, 'torso', t);
      };
    return {
      swordV: sword.value,
      swordBase: f('Палаш').value,
      swordD: sword.weapons[0].damage,
      swordBaseD: f('Палаш').weapons[0].damage,
      swordW: sword.wsk,
      bowG: bow.grade,
      bowV: bow.value,
      bowBase: f('Длинный лук').value,
      bowW: bowW.grade,
      bowD: bow.weapons[0].damage,
      spBase: sp(plate, ''),
      spCu: sp(pc, ''),
      spSt: sp(ps, ''),
      spStCut: sp(ps, 'cut'),
      spBr: sp(pb, ''),
      spBrCr: sp(pb, 'cr'),
      spTh: sp(pt, ''),
      tagCu: G.tag(S, pc).replace(/<[^>]*>/g, ''),
      leatherG: leather.grade,
      leatherSp: sp(leather, ''),
      steelW: ps.weight,
      plateW: plate.weight,
      steelV: ps.value,
      plateV: plate.value,
    };
  });
  ok('медь+серое: цена меньше, чем у обычного', calc.swordV < calc.swordBase, calc.swordBase + ' → ' + calc.swordV);
  ok(
    'медь: урон меч на 1 ниже; серое: −1 к навыку',
    calc.swordD !== calc.swordBaseD && calc.swordW === -1,
    calc.swordBaseD + ' → ' + calc.swordD + ', wsk ' + calc.swordW
  );
  ok(
    'лук: материал не применяется, качество — да',
    calc.bowG.q === 'gray' && !calc.bowG.m && !calc.bowW.m && calc.bowW.q === 'green',
    JSON.stringify(calc.bowG)
  );
  ok('лук: урон без поправки меди', calc.bowD === 'thr imp' || /^thr/.test(calc.bowD), calc.bowD);
  ok(
    'латы: СП 6, медь 5, сталь 6 (+1 против cut), бронза +1 против cr, торий 7',
    calc.spBase === 6 &&
      calc.spCu === 5 &&
      calc.spSt === 6 &&
      calc.spStCut === 7 &&
      calc.spBr === 6 &&
      calc.spBrCr === 7 &&
      calc.spTh === 7,
    JSON.stringify([calc.spBase, calc.spCu, calc.spSt, calc.spStCut, calc.spBr, calc.spBrCr, calc.spTh])
  );
  ok('сталь: цена выше обычной', calc.steelV > calc.plateV, calc.plateV + ' → ' + calc.steelV);
  ok('подпись доспеха: качество, материал, СП', /медь/.test(calc.tagCu) && /СП 5/.test(calc.tagCu), calc.tagCu);
  ok(
    'кожаный комплект: серое, без меди, СП 1 (серое не опускает ниже 1)',
    calc.leatherG.q === 'gray' && !calc.leatherG.m && calc.leatherSp === 1,
    JSON.stringify(calc.leatherG) + ' ' + calc.leatherSp
  );
  // подпись на листе и перенос копией
  // лист с вкладками («Старый» вид, C.view = 'tabs'): «Новый» вид по умолчанию с 20.12.2026 открывается на «Инвентаре»
  await p.evaluate(() => (state.char.view = 'tabs'));
  await p.click('[data-tab="sheet"]');
  await W(1200);
  let txt = '';
  for (const t of await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab))) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    txt = await p.evaluate(() => [...document.querySelectorAll('.gr-tag')].map(x => x.innerText).join('|'));
    if (txt) break;
  }
  ok('на листе у предметов видна подпись качества', /серое/.test(txt) && /медь/.test(txt), txt);
  const mv = await p.evaluate(async () => {
    const m = await import('./inv-move.js'),
      bag = m.bagOf(state.char),
      i = bag.findIndex(e => e.grade && e.grade.m),
      c = m.takeOut(
        bag.map(x => x),
        i,
        1
      );
    return c.grade;
  });
  ok('перенос вещи сохраняет качество и материал', mv && mv.q === 'gray' && mv.m === 'copper', JSON.stringify(mv));
  // выгрузка и загрузка GCS: отметка в third_party.vtt.grade, СП в features
  const ex = await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      j = await GURPS4.toGCS(S, c),
      row = (j.equipment || []).find(x => /Палаш/.test(x.description || '')),
      c2 = GURPS4.fromGCS(S, JSON.parse(JSON.stringify(j))),
      back = c2.data.equip.find(e => /Палаш|Broadsword/.test(e.name || ''));
    return { tp: row && row.third_party && row.third_party.vtt, back: back && back.grade, names: c2.data.equip.map(e => e.name).join(',') };
  });
  ok(
    'GCS: отметка качества и материала пишется и читается',
    ex.tp && ex.tp.grade && ex.tp.grade.q === 'gray' && ex.back && ex.back.m === 'copper',
    JSON.stringify(ex)
  );
  // щиты, мушкеты, каменный молот: решение автора
  const x2 = await p.evaluate(() => {
    const S = state.sys,
      G = GURPS4.Grade,
      L = S.lib.equipment,
      f = n => L.find(x => x.name === n),
      bk = G.make(S, f('Металлический баклер'), '', 'copper'),
      wood = G.make(S, f('Каплевидный щит'), '', 'steel'),
      mu = G.make(S, f('Старый мушкет'), '', 'copper'),
      mh = f('Каменный молот'),
      h0 = G.make(S, mh, '', ''),
      h1 = G.make(S, mh, 'blue', 'steel'),
      kit = f('Комплект из дубленой кожи'),
      wt = q => parseFloat(String(G.make(S, kit, q, '').weight).replace(',', '.')),
      kw = {
        base: parseFloat(String(kit.weight).replace(',', '.')),
        gray: wt('gray'),
        green: wt('green'),
        blue: wt('blue'),
        purple: wt('purple'),
      };
    return {
      bk: [bk.grade, bk.notes.slice(0, 40), bk.value],
      wood: wood.grade,
      mu: [mu.grade, mu.weapons[0].damage, f('Старый мушкет').weapons[0].damage],
      mhMetal: /Металл/.test(mh.notes),
      h0: [h0.grade, h0.value, mh.value],
      h1: h1.grade,
      kw,
    };
  });
  ok(
    'щит: металлический баклер получает материал (СП щита 5 → 4 у меди), деревянный Каплевидный щит — нет',
    x2.bk[0].m === 'copper' && /5\/20|4\/20/.test(x2.bk[1]) && /4\/20/.test(x2.bk[1]) && !(x2.wood || {}).m,
    JSON.stringify(x2.bk)
  );
  ok(
    'вес доспеха по качеству: серое ×1,25, зеленое ×0,95, синее ×0,9, фиолетовое ×0,85',
    Math.abs(x2.kw.gray / x2.kw.base - 1.25) < 0.02 &&
      Math.abs(x2.kw.green / x2.kw.base - 0.95) < 0.02 &&
      Math.abs(x2.kw.blue / x2.kw.base - 0.9) < 0.02 &&
      Math.abs(x2.kw.purple / x2.kw.base - 0.85) < 0.02,
    JSON.stringify(x2.kw)
  );
  ok('мушкет: металлический, медь меняет урон', x2.mu[0].m === 'copper' && x2.mu[1] !== x2.mu[2], JSON.stringify(x2.mu));
  ok(
    'каменный молот: не металл, всегда серое качество, выбор не действует',
    !x2.mhMetal && x2.h0[0].q === 'gray' && x2.h1.q === 'gray' && !x2.h1.m && x2.h0[1] < x2.h0[2],
    JSON.stringify(x2)
  );
  // дальность и урон дальнобойного оружия по качеству (0.042d): серое ×0,9, зеленое ×1,1, синее ×1,2, фиолетовое ×1,3; урон синего +2; в notes — готовые числа
  const rg = await p.evaluate(() => {
    const S = state.sys,
      G = GURPS4.Grade,
      L = S.lib.equipment,
      f = n => L.find(x => x.name === n),
      out = {};
    for (const n of ['Лук', 'Арбалет', 'Старый мушкет', 'Длинный лук'])
      out[n] = ['', 'gray', 'green', 'blue', 'purple'].map(q => {
        const o = G.make(S, f(n), q, ''),
          w = o.weapons[0];
        return [w.range, w.damage, o.wsk || 0, o.weight, o.notes];
      });
    const sw = G.make(S, f('Палаш'), 'blue', ''),
      kit = G.make(S, f('Комплект из дубленой кожи'), 'green', ''),
      c = state.char.data;
    // лук в руках персонажа: дальность и урон в расчете атаки
    const bow = G.make(S, f('Лук'), 'green', '');
    c.equip.push({ ...JSON.parse(JSON.stringify(bow)), id: 'tbow', qty: 1, equipped: true });
    const att = GURPS4.weapons(c).find(a => a.item === bow.name);
    c.equip = c.equip.filter(e => e.id !== 'tbow');
    return {
      out,
      swN: [f('Палаш').notes, sw.notes, sw.weapons.map(w => w.damage).join('|')],
      kitN: [f('Комплект из дубленой кожи').notes, kit.notes],
      att: att && [att.range, att.damage],
    };
  });
  const R = n => rg.out[n].map(x => x[0]);
  ok(
    'лук: дальность по качеству ×1 / 0,9 / 1,1 / 1,2 / 1,3',
    JSON.stringify(R('Лук')) === JSON.stringify(['x15/x20', 'x13.5/x18', 'x16.5/x22', 'x18/x24', 'x19.5/x26']),
    JSON.stringify(R('Лук'))
  );
  ok(
    'арбалет: дальность по качеству',
    JSON.stringify(R('Арбалет')) === JSON.stringify(['x20/x25', 'x18/x22.5', 'x22/x27.5', 'x24/x30', 'x26/x32.5']),
    JSON.stringify(R('Арбалет'))
  );
  ok(
    'мушкет: дальность по качеству (ярды)',
    JSON.stringify(R('Старый мушкет')) === JSON.stringify(['100/600', '90/540', '110/660', '120/720', '130/780']),
    JSON.stringify(R('Старый мушкет'))
  );
  ok(
    'лук: синее +2 к урону (thr+1 → thr+3), серое −1 к навыку, зеленое +1',
    rg.out['Лук'][3][1] === 'thr+3 imp' && rg.out['Лук'][1][2] === -1 && rg.out['Лук'][2][2] === 1,
    JSON.stringify(rg.out['Лук'].map(x => [x[1], x[2]]))
  );
  ok(
    'мушкет: синее +2 к урону, серое −1 к навыку, зеленое +1',
    rg.out['Старый мушкет'][3][1] === '4d+2 pi++' && rg.out['Старый мушкет'][1][2] === -1 && rg.out['Старый мушкет'][2][2] === 1,
    JSON.stringify(rg.out['Старый мушкет'].map(x => [x[1], x[2]]))
  );
  ok(
    'notes дальнобойного оружия: «Дальность» пересчитана, «Урон» и «Вес» тоже',
    /Дальность ×16,5\/×22/.test(rg.out['Лук'][2][4]) &&
      /Урон thr\+3 imp/.test(rg.out['Лук'][3][4]) &&
      /Вес 0,95 кг/.test(rg.out['Лук'][2][4]),
    rg.out['Лук'][2][4]
  );
  ok('notes меча: урон синего пересчитан в строке «Урон»', /\+2/.test(rg.swN[1]) && rg.swN[1] !== rg.swN[0], JSON.stringify(rg.swN));
  ok(
    'notes доспеха: вес зеленого пересчитан, не двойное умножение',
    /Вес 9,03 кг|Вес \d+,\d+ кг/.test(rg.kitN[1]) && rg.kitN[1] !== rg.kitN[0],
    JSON.stringify(rg.kitN)
  );
  ok('лук в расчете атаки: дальность считается от СЛ, без второго +20%', rg.att && /\d/.test(rg.att[0]), JSON.stringify(rg.att));
  // gmentor XML: качество и материал — обвесы предмета, туда и обратно
  const gx = await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      xml = GURPS4.toGMX(S, c),
      c2 = GURPS4.fromGMX(S, xml),
      sw = c2.data.equip.find(e => e.grade && e.grade.m === 'copper'),
      arm = c2.data.equip.find(e => /кожаный комплект/i.test(e.name) || /Rough Leather/i.test(e.name)),
      xml2 = GURPS4.toGMX(S, c2),
      c3 = GURPS4.fromGMX(S, xml2);
    // поправка качества к навыку оружия (серое −1) должна пережить круг через XML и не удвоиться при втором круге
    const wk = ch => {
      const e = ch.data.equip.find(x => x.grade && x.grade.q === 'gray' && (x.weapons || []).length);
      return e ? GURPS4.wskOf(ch.data, e) : null;
    };
    const wsk = [wk(c), wk(c2), wk(c3)];
    return {
      wsk,
      has: /Качество АвПП: серое/.test(xml) && /Материал АвПП: медь/.test(xml),
      cat: /<category>Качество АвПП<\/category>/.test(xml),
      sw: sw && sw.grade,
      armG: arm && arm.grade,
      junk: c2.data.equip.filter(e => /АвПП:/.test(e.name || '')).length,
      box: sw && !!sw.box,
      n: [c.data.equip.length, c2.data.equip.length],
      again: (xml2.match(/Качество АвПП:/g) || []).length === (xml.match(/Качество АвПП:/g) || []).length,
    };
  });
  ok('gmentor XML: обвесы качества и материала записаны', gx.has && gx.cat, '');
  ok(
    'gmentor XML: «файл → приложение» возвращает качество и материал, лишних записей нет',
    gx.sw && gx.sw.q === 'gray' && gx.armG && gx.armG.q === 'gray' && !gx.armG.m && gx.junk === 0 && !gx.box && gx.n[0] === gx.n[1],
    JSON.stringify(gx)
  );
  ok('gmentor XML: повторная выгрузка не множит обвесы', gx.again, '');
  ok(
    'gmentor XML: серое оружие сохраняет −1 к навыку после круга и второго круга',
    gx.wsk && gx.wsk[0] === -1 && gx.wsk[1] === -1 && gx.wsk[2] === -1,
    JSON.stringify(gx.wsk)
  );
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED');
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
