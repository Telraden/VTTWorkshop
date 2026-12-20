// Цены черт по Basic Set после поправок app/gurps-bs.js: примеры из книги и правила множителей, групп и модификаторов с количеством.
// Запуск: node tools/tests/bs1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1400, height: 1000 } }),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.waitForTimeout(2500);
  // окна правки записей GURPS — ленивый модуль (app/lazy.js, gurpsEdit): проверка зовет их напрямую, без листа
  await p.evaluate(() => VTT.Lazy.need('gurpsEdit'));
  const r = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      G = Sys.eng(S);
    await G.lib(S);
    const T = n => JSON.parse(JSON.stringify(S.lib.traits.find(x => x.name.trim() === n))),
      pick = (t, ...L) => {
        for (const x of L) {
          const [re, n] = Array.isArray(x) ? x : [x, 0],
            m = t.mods.find(m => (typeof re === 'string' ? m.name === re : re.test(m.name + ' ' + (m.note || ''))));
          if (!m) return 'нет: ' + re;
          m.on = true;
          if (n) m.n = n;
        }
        return G.traitCost(t);
      },
      lvl = (t, n) => ((t.levels = n), t),
      res = {};
    res.duty = pick(T('Duty (@Duty@)'), /^Quite rarely/, 'Involuntary');
    res.tobacco = pick(T('Addiction (@Substance@)'), 'Cheap', /^Highly Addictive/, 'Legal');
    res.heroin = pick(T('Addiction (@Substance@)'), 'Very Expensive', 'Incapacitating', /^Totally Addictive/, 'Illegal');
    res.maint = pick(T('Maintenance'), 'People Required: 6400-12799', 'Frequency: Daily');
    res.maintBi = pick(T('Maintenance'), 'People Required: 1', 'Frequency: Bi-weekly');
    res.magery = pick(lvl(T('Magery'), 3), /^One College/);
    res.rep = pick(lvl(T('Good Reputation'), 2), /People Affected @Small class/, /^Recognized sometimes/);
    res.patron = pick(T('Patron'), /twice the PC/, 'Появляется часто (12-)');
    res.patronRare = pick(T('Patron'), /twice the PC/, 'Появляется редко (6-)');
    res.rank = pick(lvl(T('@Type@ Rank'), 3), 'Replaces Status');
    res.armST = pick(lvl(T('Arm ST'), 2), /^Only one arm/);
    res.size = pick(lvl(T('Increased Strength'), 5), [/^Size/, 3]);
    res.dr = pick(lvl(T('Damage Resistance'), 5), [/^Hardened/, 2]);
    res.enemyTwin = pick(T('Enemy (@Who@)'), /^Evil Twin More skilled and/, 'Unknown', 'Hunter', 'Появляется иногда (9-)');
    res.ally = pick(T('Ally (@Who@)'), /^100% of your/, 'Появляется почти всегда (15-)');
    res.chronic = pick(T('Chronic Pain'), /^Severe/, '4 hour interval', /^Quite often/);
    res.incCons = G.traitCost(lvl(T('Increased Consumption'), 4));
    res.noCrippling = !S.lib.traits.some(x => x.name === 'Neurological Disorder (Crippling)');
    res.liftNFM = T('Lifting ST').mods.some(m => /No Fine Manipulators/.test(m.name));
    res.modArm = pick(lvl(T('Modified Arm'), 2), /^Short/);
    res.mindESP = T('Precognition').mods.some(m => m.name === 'ESP' && m.adj === '-10%');
    // окно правки: группа «Частота появления», поле количества у Size
    const d = G.blank(S),
      c = { id: 'bs-x', system: 'gurps4', name: 'Проба', data: d, texts: [], facts: [], items: [], attacks: [], journal: [], fields: {} };
    G.take(S, c, { raw: S.lib.traits.find(x => x.name.trim() === 'Patron'), type: 'trait' });
    SysUi.get('gurps4').recEdit(S, c, 't', c.data.traits[c.data.traits.length - 1], { onSave: () => {} });
    const dlg = document.querySelector('.gx-dlg');
    res.dlgFreq = [...dlg.querySelectorAll('fieldset legend')].some(l => /Частота появления/.test(l.textContent));
    dlg.querySelector('[data-gxx], .gx-cancel, [data-gxcancel]')?.click();
    document.querySelectorAll('.gx-ov, .gx-dlg').forEach(x => x.remove());
    G.take(S, c, { raw: S.lib.traits.find(x => x.name.trim() === 'Increased Strength'), type: 'trait' });
    const t2 = c.data.traits[c.data.traits.length - 1];
    t2.levels = 5;
    SysUi.get('gurps4').recEdit(S, c, 't', t2, { onSave: () => {} });
    const n = document.querySelector('.gx-dlg input[data-gxn]');
    res.dlgN = !!n;
    if (n) {
      n.value = '3';
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }
    res.dlgCost = document.querySelector('.gx-dlg .gx-cost')?.textContent;
    return res;
  });
  eq('Duty (6-, Involuntary) = −7 (B133)', r.duty, -7);
  eq('табак: дешево, сильное привыкание, законно = −5 (B122)', r.tobacco, -5);
  eq('героин: очень дорого, выводит из строя, полное привыкание, незаконно = −40 (B122)', r.heroin, -40);
  eq('Maintenance: 10 000 почитателей ежедневно = −130 (B143)', r.maint, -130);
  eq('Maintenance: 1 человек раз в две недели = −10 × 1/3 → −3', r.maintBi, -3);
  eq('Magery 3, One College = 5 + 30 × 0,6 = 23 (B66)', r.magery, 23);
  eq('Репутация +2, малая группа, иногда: 10 × 1/3 × 1/2 = 1,67 → 1 (B27)', r.rep, 1);
  eq('Patron 15 очков, 12- = 30 (B72)', r.patron, 30);
  eq('Patron 15 очков, 6- = 7,5 → 8', r.patronRare, 8);
  eq('Rank 3 вместо Status = 30 (B29)', r.rank, 30);
  eq('Arm ST +2 одной руки = 6 (B40)', r.armST, 6);
  eq('Increased Strength +5, SM+3 = 50 × 0,7 = 35 (B15)', r.size, 35);
  eq('DR 5, Hardened 2 = 25 × 1,4 = 35 (B47)', r.dr, 35);
  eq('Злой двойник сильнее, неизвестный, охотник, 9- = −25', r.enemyTwin, -25);
  eq('Ally 100%, 15- = 15 (B36)', r.ally, 15);
  eq('Chronic Pain: сильная, 4 часа, 12- = −10 × 1,5 × 2 = −30', r.chronic, -30);
  eq('Increased Consumption 4 = −40 (B139)', r.incCons, -40);
  eq('нет лишней записи Neurological Disorder (Crippling)', r.noCrippling, true);
  eq('у Lifting ST нет скидки No Fine Manipulators (B65)', r.liftNFM, false);
  eq('Modified Arm, Short на двух руках = −10 (B53)', r.modArm, -10);
  eq('у Precognition есть ESP −10%', r.mindESP, true);
  eq('окно: у Patron группа «Частота появления»', r.dlgFreq, true);
  eq('окно: у Size поле количества, SM+3 при ST+5 = 35 оч.', [r.dlgN, r.dlgCost], [true, '35 оч.']);
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : JSON.stringify(x.got) + ' ≠ ' + JSON.stringify(x.want));
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = out.filter(x => !x.ok).length + errs.length;
  console.log(`bs1: ${out.length - out.filter(x => !x.ok).length} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
