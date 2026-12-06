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
  await p.evaluate(() => localStorage.clear());
  await p.reload();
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
    const sword = G.make(S, f('Длинный меч'), 'gray', 'copper'),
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
      swordBase: f('Длинный меч').value,
      swordD: sword.weapons[0].damage,
      swordBaseD: f('Длинный меч').weapons[0].damage,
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
    'кожаный комплект: серое, без меди, СП 1',
    calc.leatherG.q === 'gray' && !calc.leatherG.m && calc.leatherSp === 1,
    JSON.stringify(calc.leatherG) + ' ' + calc.leatherSp
  );
  // подпись на листе и перенос копией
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
      row = (j.equipment || []).find(x => /Длинный меч/.test(x.description || '')),
      c2 = GURPS4.fromGCS(S, JSON.parse(JSON.stringify(j))),
      back = c2.data.equip.find(e => /Длинный меч|Longsword/.test(e.name || ''));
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
      wood = G.make(S, f('Укрепленный тарч'), '', 'steel'),
      mu = G.make(S, f('Старый мушкет'), '', 'copper'),
      mh = f('Каменный молот'),
      h0 = G.make(S, mh, '', ''),
      h1 = G.make(S, mh, 'blue', 'steel');
    return {
      bk: [bk.grade, bk.notes.slice(0, 40), bk.value],
      wood: wood.grade,
      mu: [mu.grade, mu.weapons[0].damage, f('Старый мушкет').weapons[0].damage],
      mhMetal: /Металл/.test(mh.notes),
      h0: [h0.grade, h0.value, mh.value],
      h1: h1.grade,
    };
  });
  ok(
    'щит: металлический баклер получает материал (СП щита 5 → 4 у меди), деревянный тарч — нет',
    x2.bk[0].m === 'copper' && /5\/20|4\/20/.test(x2.bk[1]) && /4\/20/.test(x2.bk[1]) && !(x2.wood || {}).m,
    JSON.stringify(x2.bk)
  );
  ok('мушкет: металлический, медь меняет урон', x2.mu[0].m === 'copper' && x2.mu[1] !== x2.mu[2], JSON.stringify(x2.mu));
  ok(
    'каменный молот: не металл, всегда серое качество, выбор не действует',
    !x2.mhMetal && x2.h0[0].q === 'gray' && x2.h1.q === 'gray' && !x2.h1.m && x2.h0[1] < x2.h0[2],
    JSON.stringify(x2)
  );
  // gmentor XML: качество и материал — обвесы предмета, туда и обратно
  const gx = await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      xml = GURPS4.toGMX(S, c),
      c2 = GURPS4.fromGMX(S, xml),
      sw = c2.data.equip.find(e => e.grade && e.grade.m === 'copper'),
      arm = c2.data.equip.find(e => /кожаный комплект/i.test(e.name) || /Rough Leather/i.test(e.name)),
      xml2 = GURPS4.toGMX(S, c2);
    return {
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
  ok('нет ошибок страницы', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED');
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
