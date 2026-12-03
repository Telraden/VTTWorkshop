// PF2e: проверки по замечаниям тестировщика (крит, навыки, предыстория, чемпион, «при смерти», список арканы, доспех,
// русские названия, удары с метанием, урон в итоге удара, отдых, ширина 390). Запуск: node tools/tests/pf2x.js (сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [],
    res = [];
  const ok = (name, cond, got) => res.push({ name, ok: !!cond, got });
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1000);
  await p.evaluate(() => (window.askText = async (t, d) => d || 'Тест'));
  p.setDefaultTimeout(5000);
  const W = (ms = 350) => p.waitForTimeout(ms);
  const go = async s => {
    await p.click(`[data-step="${s}"] >> nth=0`);
    await W(400);
    // «Концепция»: по умолчанию — вкладка «Класс»
    const t = s === 'class' && (await p.$('[data-wotab="class"]'));
    if (t) {
      await t.click();
      await W(200);
    }
  };
  const D = () => p.evaluate(() => state.char.data);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="pf2e"]');
  await W(2000);

  // ---------- движок: крит, смертоносное, фатальное, метание ----------
  const eng = await p.evaluate(async () => {
    const S = await Sys.get('pf2e'),
      d = PF2.blank(S);
    ['rapier', 'dagger', 'pick'].forEach(id => PF2.takeItem(S.lib, d, id, 1));
    const st = PF2.strikes(S, d),
      r = st.find(x => x.name === 'Rapier'),
      pk = st.find(x => /^Pick$/.test(x.name)),
      th = st.find(x => x.thrown);
    let parsed = null;
    try {
      VTT.rollAny({ kind: 'expr', title: 't', expr: r.crit });
      parsed = Dice.cur.res.parts.length;
    } catch (e) {
      parsed = 'ERR ' + e.message;
    }
    return {
      rc: r && r.crit,
      pk: pk && pk.crit,
      pkTr: pk && pk.traits,
      th: th && [th.name, th.range, th.dmg],
      tr: PF2.trait('deadly-d8') + ' | ' + PF2.trait('thrown-10') + ' | ' + PF2.trait('versatile-p'),
      parsed,
      dt: document.querySelector('#dTotal').textContent,
    };
  });
  ok('крит рапиры: удвоение + смертоносное к8', eng.rc === '(1d6)*2+1d8', eng.rc);
  ok('крит кирки: фатальное к10 (кость к10 и еще 1к10)', /^\(1d10\)\*2\+1d10$/.test(eng.pk || ''), [eng.pk, eng.pkTr]);
  ok('кинжал: отдельная строка «метнуть», дальность 10', eng.th && eng.th[1] === 10, eng.th);
  ok('крит: выражение понимает кубик, без «не понял»', typeof eng.parsed === 'number' && !/понял/.test(eng.dt), [eng.parsed, eng.dt]);
  ok('признаки по-русски', eng.tr === 'смертоносное к8 | метательное 10 фт. | смена урона: колющий', eng.tr);

  // ---------- русские названия наследий и особенностей народов (ru.json) ----------
  {
    const fs = require('fs'),
      lib = __dirname + '/../../app/systems/pf2e/lib/',
      raw = fs.readFileSync(lib + 'ru.json', 'utf8');
    let RUJ = null,
      perr = '';
    try {
      RUJ = JSON.parse(raw);
    } catch (e) {
      perr = e.message;
    }
    ok('ru.json: разбирается как JSON', !!RUJ, perr);
    const yo = raw.split(/\r?\n/).filter(l => /[ёЁ]/.test(l));
    ok('ru.json: без буквы «ё»', !yo.length, yo.slice(0, 5));
    if (RUJ) {
      const hers = JSON.parse(fs.readFileSync(lib + 'heritages.json', 'utf8')),
        ancs = JSON.parse(fs.readFileSync(lib + 'ancestries.json', 'utf8')),
        HR = RUJ.heritages || {},
        FR = RUJ.features || {};
      const noRu = hers.filter(h => !HR[h.name] || !/[а-я]/i.test(HR[h.name])).map(h => h.id);
      ok(`наследия: у всех ${hers.length} есть русское имя`, hers.length >= 330 && !noRu.length, [hers.length, noRu.slice(0, 10)]);
      const seen = {},
        dup = [];
      hers.forEach(h => {
        const k = (h.anc || '') + '|' + HR[h.name];
        if (HR[h.name] && seen[k]) dup.push([seen[k], h.id]);
        seen[k] = h.id;
      });
      ok('наследия: русские имена не повторяются внутри народа', !dup.length, dup.slice(0, 10));
      const same = hers.filter(h => HR[h.name] === h.name).map(h => h.id);
      ok('наследия: русское имя не совпадает с английским', !same.length, same.slice(0, 10));
      const noFe = [];
      ancs.forEach(a => (a.feats || []).forEach(f => (!FR[f] || !/[а-я]/i.test(FR[f])) && noFe.push(a.id + ': ' + f)));
      ok('народы: у особенностей (feats) есть русское имя', !noFe.length, noFe.slice(0, 10));
      const inApp = await p.evaluate(async () => {
        const S = await Sys.get('pf2e'),
          h = S.lib.heritages.find(x => x.id === 'tsukumogami-poppet') || S.lib.heritages.find(x => x.name === 'Tsukumogami Poppet');
        return h ? [PF2.herRu(h), PF2.featRu('Prehensile Tail')] : null;
      });
      ok(
        'приложение: новое наследие и особенность народа по-русски',
        inApp && inApp[0] === HR['Tsukumogami Poppet'] && inApp[1] === FR['Prehensile Tail'],
        inApp
      );
    }
  }

  // ---------- мастер: воин, человек, предыстория ----------
  await go('class');
  await p.fill('[data-c="name"]', 'Проверка');
  await p.click('[data-pcls="fighter"]');
  await W();
  // народ — вкладка «Народ» на шаге «Концепция»
  await p.click('[data-wotab="anc"]');
  await W();
  await p.click('[data-panc="human"]');
  await W();
  await p.click('[data-pher] >> nth=0');
  await W();
  await go('bg');
  await p.click('[data-pbg="barrister"]');
  await W();
  ok('предыстория: русское название в карточке', (await p.textContent('[data-pbg="barrister"]')).includes('Стряпчий'));
  ok('предыстория: «сразу дает» с чертой', (await p.textContent('.p2-note')).includes('черту'));
  await go('skills');
  const lbl = await p.textContent('.wz-body');
  ok('навык класса: понятная подпись', lbl.includes('Навык класса: Акробатика или Атлетика'));
  ok('таблица навыков без английских id', !/\bacrobatics\b|\bathletics\b/.test(await p.innerText('.p2-skt')));
  ok('знание предыстории дано само', lbl.includes('Знания: право') && lbl.includes('от предыстории'));
  const need = await p.evaluate(() => {
    const S = state.sys,
      d = state.char.data,
      c = PF2.by(S.lib, 'classes', d.cls);
    return c.addSkills + Math.max(0, PF2.calc(S, d).M.int);
  });
  const boxes = await p.$$eval('[data-psk]', x => x.map(y => y.dataset.psk));
  for (const k of boxes.slice(0, need + 3)) {
    await p.click(`[data-psk="${k}"]`);
    await W(250);
  }
  const picked = (await D()).skills.length;
  // правила предупреждают, но не запрещают: отмечается и больше, счетчик показывает превышение
  ok(`навыки: больше ${need} отмечается с предупреждением`, picked > need, picked);
  ok('счетчик «выбрано X из Y»', (await p.textContent('[data-p2cnt]')).includes(`из ${need}`));
  // лишние, если отметки уже есть (старый персонаж): итог красный
  await p.evaluate(() => {
    state.char.data.skills = Object.keys(PF2.SK);
  });
  await go('done');
  const bad = await p.$$eval('.wz-list li.bad', x => x.map(y => y.textContent).join(' | '));
  ok('итог: лишние навыки — ошибка', /Навыки на выбор: выбрано \d+ из \d+ — лишних/.test(bad), bad);
  await p.evaluate(
    n =>
      (state.char.data.skills = Object.keys(PF2.SK)
        .filter(k => !['society', 'diplomacy', 'deception'].includes(k))
        .slice(0, n)),
    need
  );

  // ---------- снаряжение: доспех и щит надеваются ----------
  await go('equip');
  await p.fill('.gq', 'Leather Armor');
  await W(900);
  await p.click('[data-peadd="leather-armor"]');
  await W();
  await p.fill('.gq', 'Wooden Shield');
  await W(900);
  await p.click('[data-peadd="wooden-shield"]');
  await W();
  await p.fill('.gq', 'Dagger');
  await W(900);
  await p.click('[data-peadd="dagger"]');
  await W();
  const eq = (await D()).equip.map(e => [e.id, e.worn]);
  ok(
    'кожаный доспех и щит надеты сразу',
    eq.some(x => x[0] === 'leather-armor' && x[1]) && eq.some(x => x[0] === 'wooden-shield' && x[1]),
    eq
  );

  // ---------- лист ----------
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await p.click('#topAct [data-tab="sheet"]');
  await W(800);
  const tabs = await p.$$eval('.stabs button', x => x.map(y => [y.dataset.ptab, y.textContent.trim()]));
  const tabOf = n => (tabs.find(t => t[1].includes(n)) || [])[0];
  await p.click(`.stabs [data-ptab="${tabOf('Черты')}"]`);
  await W();
  const ft = await p.innerText('#view');
  ok('черта предыстории на листе «от предыстории»', /от предыстории/.test(ft) && ft.includes('Group Impression'), ft.slice(0, 200));
  ok('особенности класса по-русски', ft.includes('Храбрость') || ft.includes('Ответный удар'));
  ok('блок «Дано происхождением»', ft.includes('Дано происхождением') && ft.includes('От народа'));
  await p.click(`.stabs [data-ptab="${tabOf('Навыки')}"]`);
  await W();
  ok('знание предыстории в навыках', (await p.innerText('#view')).includes('Знания: право'));
  await p.click(`.stabs [data-ptab="${tabOf('Бой')}"]`);
  await W();
  const bt = await p.innerText('#view');
  ok('удары: кинжал «метнуть» и признаки по-русски', bt.includes('Dagger — метнуть') && bt.includes('проворное'), bt.slice(0, 300));
  // крит-кнопка на листе
  await p.click('[data-pcrit] >> nth=0');
  await W();
  ok(
    'кнопка «Урон крита» бросает без ошибки',
    !/понял/.test(await p.textContent('#dTotal')) && /Критический урон/.test(await p.textContent('#dTitle'))
  );
  // удар с КС: обычный успех — кнопка «Урон» с костью оружия; крит — «Урон крита»
  const strikeRoll = async dc => {
    await p.click('[data-pstr="1|0"]');
    await W();
    await p.fill('[data-prdc]', String(dc));
    await p.click('[data-prgo]');
    await W();
    return p.textContent('#dTotal');
  };
  let t = '';
  for (let i = 0; i < 10; i++) {
    t = await strikeRoll(-100);
    if (/Критический успех/.test(t)) break;
  }
  ok('крит удара: кнопка «Урон крита»', /Урон крита/.test(t), t);
  await p.click('#dTotal [data-p2dmg]');
  await W();
  ok('«Урон крита» бросает урон', /Критический урон/.test(await p.textContent('#dTitle')));
  for (let i = 0; i < 20; i++) {
    t = await strikeRoll(await p.evaluate(() => PF2.strikes(state.sys, state.char.data)[1].hit + 11));
    if (/Успех/.test(t) && !/Критический/.test(t)) break;
  }
  if (/Успех/.test(t) && !/Критический/.test(t)) {
    await p.click('#dTotal [data-rolldmg]');
    await W();
    const faces = await p.evaluate(() => Dice.cur.res.parts.filter(x => x.f).map(x => x.f));
    ok('кнопка «Урон» бросает кость оружия (к4, не к6)', faces.join() === '4', faces);
  } else ok('обычный успех получен для проверки урона', false, t);

  // ---------- «при смерти» и «ранен» ----------
  await p.click(`.stabs [data-ptab="${tabs[0][0]}"]`);
  await W();
  await p.evaluate(() => {
    const d = state.char.data,
      K = PF2.calc(state.sys, d);
    d.hp.lost = K.hpMax - 2;
    d.hp.temp = 0;
    d.dying = 0;
    d.wounded = 1;
  });
  await p.fill('[data-phpn]', '5');
  await p.click('[data-hpbtn="dmg"]');
  await W();
  let dd = await D();
  ok('0 ОЗ: «при смерти» 1 + «ранен» 1 = 2, без сознания', dd.dying === 2 && (dd.conds || []).some(c => c.id === 'unconscious'), [
    dd.dying,
    dd.conds,
  ]);
  await p.fill('[data-phpn]', '3');
  await p.click('[data-hpbtn="heal"]');
  await W();
  dd = await D();
  ok(
    'лечение выше 0: «при смерти» снято, «ранен» 2',
    dd.dying === 0 && dd.wounded === 2 && !(dd.conds || []).some(c => c.id === 'unconscious'),
    [dd.dying, dd.wounded]
  );
  // ---------- отдых ----------
  await p.click('[data-prest]');
  await W();
  ok('отдых: спрашивает про лечение ран', !!(await p.$('#mdl [data-p2treat]')));
  await p.check('#mdl [data-p2treat]');
  await p.click('#mdl [data-p2rest]');
  await W();
  const rt = await p.textContent('#mdl');
  dd = await D();
  ok('отдых: показан итог, «ранен» снят', /итог/.test(rt) && /ОЗ \+/.test(rt) && dd.wounded === 0, rt);
  await p.click('#mdl [data-mclose] >> nth=-1');
  await W();

  // ---------- чемпион: фокусные божественные ----------
  await p.evaluate(() => {
    state.char.wiz = 1;
  });
  await p.click('#topAct [data-tab="wizard"]');
  await W(600);
  await go('class');
  await p.click('[data-pcls="champion"]');
  await W();
  await go('spells');
  const sp = await p.innerText('.wz-body');
  ok(
    'чемпион: нет «Список: все», есть фокусные',
    !sp.includes('Список: все') && sp.includes('Фокусные заклинания класса') && sp.includes('Lay on Hands'),
    sp.slice(0, 300)
  );
  ok('чемпион: божественная традиция', sp.includes('Божественная'));
  await p.click('[data-pspadd="lay-on-hands"]');
  await W();
  ok('фокус: запас 1 после первого фокусного', (await D()).focus.max === 1, (await D()).focus);
  // ---------- волшебник 19 уровня: весь арканный список ----------
  await go('class');
  await p.click('[data-pcls="wizard"]');
  await W();
  await p.selectOption('[data-plv]', '19');
  await W();
  await go('spells');
  const cnt = await p.evaluate(() => {
    const L = state.sys.lib;
    return [
      document.querySelectorAll('[data-p2list] li').length,
      L.spells.filter(s => !s.focus && s.rar === 'common' && s.trad.includes('arcane') && (s.cantrip || s.rank <= 10)).length,
    ];
  });
  ok('арканный список целиком (без обрезки 250)', cnt[0] === cnt[1] && cnt[0] > 250, cnt);

  // ---------- 390 ----------
  await p.setViewportSize({ width: 390, height: 844 });
  await go('skills');
  const w1 = await p.evaluate(() => [
    document.documentElement.scrollWidth,
    document.querySelector('.p2-skt').closest('.p2-scroll').scrollWidth,
  ]);
  ok('390: мастер, навыки не шире экрана', w1[0] <= 392, w1);
  await p.evaluate(async () => {
    delete state.char.wiz;
    await api.charSave(state.char);
  });
  await p.click('#topAct [data-tab="sheet"]');
  await W(800);
  await p.click(`.stabs [data-ptab="${tabOf('Бой')}"]`).catch(() => {});
  await W();
  const w2 = await p.evaluate(() => document.documentElement.scrollWidth);
  ok('390: лист, удары не шире экрана', w2 <= 392, w2);
  await p.screenshot({ path: __dirname + '/pf2x-390.png' });

  await b.close();
  res.forEach(r => console.log((r.ok ? 'OK   ' : 'FAIL ') + r.name + (r.ok ? '' : ' → ' + JSON.stringify(r.got))));
  errs.forEach(e => console.log('ERR  ' + e));
  const bad2 = res.filter(r => !r.ok).length + errs.length;
  console.log(bad2 ? `FAILED ${bad2}` : `ALL ${res.length} OK`);
  process.exit(bad2 ? 1 : 0);
})();
