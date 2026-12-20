// Запасы сил (мана, Ярость, Осколки души…) и ЕУ — отдельные пулы везде: лист (счетчики рядом с ЕЖ и ЕУ), расчет (ЕУ и усталость не зависят от запасов),
// заклинания (цена списывается из запаса, а не из ЕУ, и наоборот), полосы токена (название, ключ и цвет у каждой), меню токена (вторая полоска
// переключается между ЕУ и запасами), мини-лист стола, сводка отряда, обмен с GCS.
// Запуск (нужен сервер на 8765): node tools/tests/rsv2.js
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
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await W(1500);
  // ---------- 1. расчет и полосы ----------
  const R = await p.evaluate(async () => {
    const S = await VTT.Sys.get('avpp');
    S.lib = null;
    await GURPS4.lib(S);
    const mk = (id, cls) => {
      const c = {
        id,
        name: 'Тест ' + cls,
        system: 'avpp',
        data: { total: 150, tl: 3, attrs: {}, origin: { race: 'человек', cls }, traits: [], skills: [], spells: [], equip: [], conds: [] },
      };
      GURPS4.applyOrigin(S, c.data);
      return c;
    };
    const mage = mk('rv-mage', 'маг'),
      wl = mk('rv-wl', 'чернокнижник'),
      wr = mk('rv-wr', 'воин');
    const out = {};
    for (const [k, c] of [
      ['mage', mage],
      ['wl', wl],
      ['wr', wr],
    ]) {
      const K = GURPS4.calc(c.data);
      out[k] = {
        fp: K.fp,
        res: (c.data.res || []).map(r => `${r.name}:${r.v}/${r.max}`),
        bars: GURPS4.bars(S, c.data).map(x => `${x.k}|${x.n}|${x.color}`),
      };
    }
    // трата запаса не меняет ЕУ и расчет; трата ЕУ не меняет запас
    const m = mage.data,
      K0 = GURPS4.calc(m),
      mana = m.res.find(r => r.name === 'Мана');
    mana.v = 0;
    const K1 = GURPS4.calc(m);
    out.noFpChange = K0.fp === K1.fp && K0.move === K1.move && K0.dodge === K1.dodge && (m.fpLost || 0) === 0;
    GURPS4.hurt(S, m, 2, 'fp');
    out.manaStays = mana.v === 0 && m.fpLost === 2;
    mana.v = mana.max;
    out.fpAfter = K1.fp - m.fpLost;
    // у чернокнижника два запаса — две отдельные полосы разных цветов
    out.wlColors = new Set(
      GURPS4.bars(S, wl.data)
        .filter(x => /^res:/.test(x.k))
        .map(x => x.color)
    ).size;
    return out;
  });
  ok('у мага запас «Мана» отдельным счетчиком, ЕУ = 10', R.mage.res.join() === 'Мана:1/1' && R.mage.fp === 10, JSON.stringify(R.mage));
  ok(
    'полосы токена: ЕЖ, ЕУ и Мана — у каждой имя, ключ и свой цвет',
    R.mage.bars.length === 3 &&
      /^hp\|ЕЖ/.test(R.mage.bars[0]) &&
      /^fp\|ЕУ/.test(R.mage.bars[1]) &&
      /^res:Мана\|Мана\|#4a8fe7/.test(R.mage.bars[2]),
    R.mage.bars.join(' ; ')
  );
  ok(
    'у воина запас «Ярость» своим цветом, не цветом ЕУ',
    R.wr.bars.some(x => /^res:Ярость\|Ярость\|#e0603a/.test(x)),
    R.wr.bars.join(' ; ')
  );
  ok(
    'у чернокнижника два запаса (Мана, Осколки души) и разные цвета полос',
    R.wl.res.length === 2 && R.wlColors === 2,
    JSON.stringify(R.wl.res)
  );
  ok('запас 0 не меняет ЕУ, Ход и Уклонение', R.noFpChange);
  ok('потеря ЕУ не трогает запас, а запас — потерянные ЕУ', R.manaStays && R.fpAfter === 8, String(R.fpAfter));
  // ---------- 2. заклинание платится запасом, ЕУ не меняются ----------
  const sp = await p.evaluate(async () => {
    const S = await VTT.Sys.get('avpp');
    const L = await GURPS4.lib(S);
    const c = {
      id: 'rv-sp',
      name: 'Маг-2',
      system: 'avpp',
      data: {
        total: 150,
        tl: 3,
        attrs: {},
        origin: { race: 'человек', cls: 'маг' },
        traits: [],
        skills: [],
        spells: [],
        equip: [],
        conds: [],
      },
    };
    GURPS4.applyOrigin(S, c.data);
    // уровневая запись шаблона: размер запаса — уровень (раньше имя «Запас сил 5 (Мана)»)
    c.data.traits.find(t => t.en === 'Energy Reserve' || /^Запас сил/.test(t.ru || t.name)).levels = 5;
    GURPS4.calc(c.data);
    const s0 = JSON.parse(JSON.stringify(L.spells.find(x => x.name === 'Fireball') || L.spells[0]));
    s0.points = 8;
    c.data.spells.push(s0);
    c.data.res.find(r => r.name === 'Мана').v = 5;
    await api.charSave(c);
    window.__c = c;
    VTT.state.char = c;
    VTT.state.charId = c.id;
    const SC = VTT.SpellCast;
    const spec = { spell: 1, cid: c.id, sd: s0.name, sk: s0.name, title: s0.name, pay: { res: 'Мана', fixed: null, n: 2, full: 2 } };
    SC.prep && 0;
    if (!SC || !SC.after) return { skip: true };
    // оплата после успешного броска: запас
    SC.after(spec, 'Успех на 1');
    const was = { mana: c.data.res.find(r => r.name === 'Мана').v, fp: c.data.fpLost || 0 };
    // оплата ЕУ у заклинания, помеченного ЕУ
    const live = (VTT.state.char && VTT.state.char.data.spells[0]) || s0;
    live.spend = { res: 'fp', n: 2 };
    const spec2 = { ...spec, pay: { res: 'fp', fixed: null, n: 2, full: 2 } };
    SC.after(spec2, 'Успех на 1');
    return { was, now: { mana: c.data.res.find(r => r.name === 'Мана').v, fp: c.data.fpLost || 0 } };
  });
  ok('заклинание платит запасом: Мана 5 → 3, потерянных ЕУ 0', !sp.skip && sp.was.mana === 3 && sp.was.fp === 0, JSON.stringify(sp));
  ok('заклинание «за ЕУ» платит ЕУ, а Мана остается 3', !sp.skip && sp.now.mana === 3 && sp.now.fp === 2, JSON.stringify(sp));
  // ---------- 3. лист: счетчики рядом с ЕЖ и ЕУ ----------
  await p.evaluate(async () => {
    VTT.state.charId = 'rv-sp';
    VTT.state.char = await api.charLoad('rv-sp');
    VTT.state.sys = await VTT.Sys.get('avpp');
    delete VTT.state.char.wiz;
    // лист с вкладками («Старый» вид, C.view = 'tabs'): «Новый» вид по умолчанию с 20.12.2026 открывается на «Инвентаре»
    VTT.state.char.view = 'tabs';
    VTT.state.view = 'char';
    VTT.state.tab = 'sheet';
    VTT.go('char');
  });
  await W(1500);
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
  let found = false;
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
    if (await p.$('.g-trk-res')) {
      found = true;
      break;
    }
  }
  ok('на листе рядом с ЕЖ и ЕУ есть счетчик запаса «Мана»', found && /Мана/.test(await p.$eval('.g-trk-res', x => x.innerText)));
  const before = await p.evaluate(() => ({
    m: VTT.state.char.data.res.find(r => r.name === 'Мана').v,
    f: VTT.state.char.data.fpLost || 0,
  }));
  await p.click('.g-trk-res [data-gres$="|-1"]');
  await W(500);
  const after = await p.evaluate(() => ({ m: VTT.state.char.data.res.find(r => r.name === 'Мана').v, f: VTT.state.char.data.fpLost || 0 }));
  ok('кнопка «−» у запаса меняет только запас', after.m === before.m - 1 && after.f === before.f, JSON.stringify([before, after]));
  // ---------- 4. стол: полосы на токене, меню токена, мини-лист, сводка ----------
  await p.evaluate(async () => {
    const c = await api.charLoad('rv-sp');
    c.data.fpLost = 0;
    c.data.res.find(r => r.name === 'Мана').v = 5;
    await api.charSave(c);
    await VTT.go('table');
    VTT.Table.openAll();
  });
  await W(1600);
  if (await p.$eval('.tb-l', x => x.hidden).catch(() => false)) await p.click('[data-tui="left"]');
  await W(300);
  await p.click('[data-taddc="rv-sp"]');
  await W(700);
  await W(900);
  const tok = await p.evaluate(async () => {
    const { sc } = VTT.Table._dbg();
    const t = sc.tokens.find(x => x.charId === 'rv-sp');
    let n = 0;
    for (let i = 0; i < 10 && n < 3; i++) {
      const D = VTT.Table._dbg();
      const ch = D.chars && D.chars[t.charId];
      n = ch ? ((await VTT.Sys.get(ch.system), VTT.Sys.bars(ch, () => {})) || []).length : -1;
      await new Promise(r => setTimeout(r, 300));
    }
    return t ? { id: t.id, bars: n } : null;
  });
  ok('токен мага на сцене: три полосы (ЕЖ, ЕУ, Мана)', tok && tok.bars === 3, JSON.stringify(tok));
  const pos = await p.evaluate(() => {
    const { sc, view } = VTT.Table._dbg(),
      t = sc.tokens.find(x => x.charId === 'rv-sp'),
      r = document.querySelector('.tb-cv').getBoundingClientRect();
    return [r.x + view.x + (t.x + 35) * view.s, r.y + view.y + (t.y + 35) * view.s];
  });
  await p.mouse.click(pos[0], pos[1], { button: 'right' });
  await W(500);
  ok(
    'меню токена открылось, вторая полоска — ЕУ',
    !!(await p.$('.tb-hud')) && /^ЕУ/.test(await p.$eval('.hud-top', x => x.dataset.tip || x.getAttribute('title') || ''))
  );
  ok('у названия второй полоски есть переключатель', !!(await p.$('.hud-top [data-hcyc]')));
  await p.click('.hud-top [data-hcyc]');
  await W(400);
  ok('после щелчка вторая полоска — «Мана»', /^Мана/.test(await p.$eval('.hud-top', x => x.dataset.tip || x.getAttribute('title') || '')));
  const fBefore = await p.evaluate(async () => (await api.charLoad('rv-sp')).data.fpLost || 0);
  await p.fill('.hud-top input', '3');
  await p.keyboard.press('Enter');
  await W(600);
  const hud = await p.evaluate(async () => {
    const c = await api.charLoad('rv-sp');
    return { m: c.data.res.find(r => r.name === 'Мана').v, f: c.data.fpLost || 0 };
  });
  ok('число в полоске «Мана» меняет только запас', hud.m === 3 && hud.f === fBefore, JSON.stringify(hud));
  // сводка отряда
  const party = await p.evaluate(async () => {
    document.querySelector('[data-tov]').click();
    await new Promise(r => setTimeout(r, 500));
    const t = (document.querySelector('.tb-ov') || {}).innerText || '';
    (document.querySelector('#mdl') || { remove() {} }).remove();
    return t.replace(/\n+/g, ' ');
  });
  ok('сводка отряда: колонка «Запасы сил» показывает Мана 3/5', /Мана 3\/5/.test(party), party);
  // мини-лист
  const qm = await p.evaluate(async () => {
    await VTT.Quick.openFor('rv-sp');
    await new Promise(r => setTimeout(r, 700));
    const q = document.querySelector('.qwin, .qw, [data-qwin]');
    return q ? q.innerText : document.body.innerText.slice(0, 2000);
  });
  ok('мини-лист: отдельный счетчик «Мана» рядом с ЕЖ и ЕУ', /Мана/.test(qm) && /ЕУ/.test(qm), qm.slice(0, 120).replace(/\n/g, ' / '));
  // ---------- 5. GCS: запас — черта, к ЕУ не прибавляется ----------
  const gcs = await p.evaluate(async () => {
    const S = await VTT.Sys.get('avpp');
    const c = await api.charLoad('rv-sp');
    const j = await GURPS4.toGCS(S, c);
    const fp = (j.attributes || []).find(a => a.attr_id === 'fp'),
      er = (j.traits || []).some(t => /Запас сил|Energy Reserve/i.test(t.name || ''));
    return { fpAdj: fp && fp.adj, er, fpCur: fp && fp.calc && fp.calc.current };
  });
  ok('GCS: запас — отдельная черта «Запас сил», у ЕУ нет прибавки', gcs.er && !gcs.fpAdj, JSON.stringify(gcs));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`rsv2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
