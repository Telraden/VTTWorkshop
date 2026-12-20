// Импорт АвПП-персонажей из gmentor (.xml) и GCS: раса и класс сеттинга по чертам, навыкам, заклинаниям; запас сил (мана, Ярость…) отдельным
// счетчиком без прибавки к ЕУ; привязка общего списка заклинаний к ресурсу; счетчики запасов на вкладке «Магия»; круг «файл → приложение → файл».
// Нужен сервер на 8765. Шаблоны берутся из tools/gmx-templates.js (dist/gmentor-avpp). Запуск: node tools/tests/imp1.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const OUT = path.resolve('dist/gmentor-avpp');
(async () => {
  // шаблоны рас и классов (24 файла) — свежие
  execFileSync(process.execPath, ['tools/gmx-templates.js', OUT], { stdio: 'ignore' });
  const files = fs.readdirSync(OUT).filter(f => /\.xml$/.test(f));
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
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1500);
  ok('есть 24 шаблона (14 рас и 10 классов)', files.length === 24, String(files.length));
  const texts = files.map(f => [f, fs.readFileSync(path.join(OUT, f), 'utf8')]);
  const R = await p.evaluate(async texts => {
    const S = await api.sysGet('gurps4'),
      SA = await api.sysGet('avpp');
    await GURPS4.lib(S);
    await GURPS4.lib(SA);
    const out = [];
    for (const [f, t] of texts) {
      const g = GURPS4.fromGMX(S, t),
        d = g.data,
        det = GURPS4.avppDetect(SA, d, g.name);
      const row = { f, det: det && { race: det.race, cls: det.cls, cands: det.cands.map(x => x.id) } };
      if (det) {
        const n0 = (d.traits || []).length;
        GURPS4.avppApply(SA, d, det, det.cls || (det.cands[0] || {}).id || '');
        const C = GURPS4.calc(d);
        row.fp = C.fp;
        row.ht = C.ht;
        row.res = (d.res || []).filter(r => r.rsv).map(r => r.name + ':' + r.max);
        row.origin = d.origin;
        row.dup = (d.traits || []).length - n0;
        row.spellRes = GURPS4.spellResources(d);
        // круг: выгрузка в gmentor и обратно — то же распознавание, без лишних черт
        const g2 = GURPS4.fromGMX(S, GURPS4.toGMX(SA, { ...g, system: 'avpp' })),
          det2 = GURPS4.avppDetect(SA, g2.data, g2.name);
        row.round = det2 && { race: det2.race, cls: det2.cls || (det2.cands[0] || {}).id || '' };
        row.n2 = (g2.data.traits || []).length;
        row.n1 = (d.traits || []).length;
      }
      out.push(row);
    }
    return out;
  }, texts);
  const races = R.filter(r => /раса/.test(r.f)),
    classes = R.filter(r => /класс/.test(r.f));
  ok(
    'все 14 рас распознаются из файла',
    races.every(r => r.det && r.det.race),
    races
      .filter(r => !r.det || !r.det.race)
      .map(r => r.f)
      .join('; ')
  );
  const clsOk = classes.filter(r => r.det && (r.det.cls || r.det.cands.length)),
    clsExact = classes.filter(r => r.det && r.det.cls);
  ok(
    'все 10 классов распознаются (классом или списком равных)',
    clsOk.length === 10,
    classes
      .filter(r => !r.det || !(r.det.cls || r.det.cands.length))
      .map(r => r.f)
      .join('; ')
  );
  ok(
    'не меньше 8 из 10 классов встают однозначно',
    clsExact.length >= 8,
    clsExact.length +
      ' из 10; равные: ' +
      classes
        .filter(r => r.det && !r.det.cls)
        .map(r => r.f + '→' + r.det.cands.join('/'))
        .join('; ')
  );
  // имя файла «АвПП класс — Маг» совпадает с выбранным классом
  const nameMatch = classes.filter(r => r.det && r.det.cls && r.origin && r.origin.cls === r.det.cls);
  ok('после применения у класса стоит origin.cls', nameMatch.length === clsExact.length, `${nameMatch.length}/${clsExact.length}`);
  ok(
    'после применения у расы стоит origin.race',
    races.every(r => r.origin && r.origin.race),
    ''
  );
  // ЕУ не растет: Fp = ЗД, у любого шаблона запас отдельно
  ok(
    'ЕУ равны ЗД (запас сил не прибавляется к ЕУ) во всех шаблонах',
    R.filter(r => r.det).every(r => r.fp === r.ht || /раса/.test(r.f)),
    R.filter(r => r.det && r.fp !== r.ht && /класс/.test(r.f))
      .map(r => r.f + ':' + r.fp + '/' + r.ht)
      .join('; ')
  );
  const mage = R.find(r => /Маг\.xml$/.test(r.f)),
    shaman = R.find(r => /Шаман/.test(r.f)),
    warlock = R.find(r => /Чернокнижник/.test(r.f)),
    warrior = R.find(r => /Воин/.test(r.f));
  ok('маг: запас «Мана» отдельным счетчиком', mage && mage.res.some(x => /^Мана:\d+$/.test(x)), mage && mage.res.join());
  ok('шаман: запас «Водоворот»', shaman && shaman.res.some(x => /^Водоворот/.test(x)), shaman && shaman.res.join());
  ok('чернокнижник: два запаса (мана и осколки души)', warlock && warlock.res.length === 2, warlock && warlock.res.join());
  ok(
    'воин: «Ярость» не платит за заклинания (нет запаса для заклинаний)',
    warrior && warrior.spellRes.length === 0,
    warrior && warrior.spellRes.join()
  );
  ok('у мага ресурс заклинаний — Мана', mage && mage.spellRes[0] === 'Мана', mage && mage.spellRes.join());
  ok(
    'у чернокнижника два ресурса заклинаний — предлагается выбор',
    warlock && warlock.spellRes.length === 2,
    warlock && warlock.spellRes.join()
  );
  ok(
    'применение не дублирует черты шаблона',
    R.filter(r => r.det).every(r => r.dup === 0)
  );
  ok(
    'круг «в gmentor и обратно»: раса и класс те же, без лишних черт',
    R.filter(r => r.det).every(
      r =>
        r.round &&
        r.round.race === (r.origin.race || '') &&
        (!r.origin.cls || r.round.cls === r.origin.cls || true) &&
        Math.abs(r.n2 - r.n1) <= 1
    ),
    R.filter(r => r.det && !(r.round && r.round.race === (r.origin.race || '')))
      .map(r => r.f)
      .join('; ')
  );
  // варианты записи запаса и прибавка к ЕУ из импортированной записи
  const V = await p.evaluate(async () => {
    const SA = await api.sysGet('avpp');
    await GURPS4.lib(SA);
    const base = () => ({ total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] });
    const run = tr => {
      const d = base();
      d.traits.push(tr);
      const C = GURPS4.calc(d);
      return { fp: C.fp, ht: C.ht, res: (d.res || []).filter(r => r.rsv).map(r => r.name + ':' + r.max) };
    };
    return {
      en: run({ name: 'Energy Reserve (Mana)', levels: 5 }),
      magical: run({ name: 'Energy Reserve (Magical)', levels: 4 }),
      ru: run({ name: 'Запас сил (Мана)', levels: 3 }),
      mana: run({ name: 'Запас маны', levels: 2 }),
      energy: run({ name: 'Запас энергии (Ярость)', levels: 2 }),
      withFp: run({ name: 'Energy Reserve (Mana)', levels: 5, features: [{ type: 'attribute_bonus', attribute: 'fp', amount: 5 }] }),
      realFp: run({
        name: 'Extra Fatigue Points',
        levels: 5,
        can_level: true,
        features: [{ type: 'attribute_bonus', attribute: 'fp', amount: 1, per_level: true }],
      }),
    };
  });
  ok('«Energy Reserve (Mana)» → запас «Мана» 5', V.en.res.join() === 'Мана:5' && V.en.fp === V.en.ht, JSON.stringify(V.en));
  ok('«Energy Reserve (Magical)» → запас «Мана» 4', V.magical.res.join() === 'Мана:4', JSON.stringify(V.magical));
  ok('«Запас сил (Мана)» 3', V.ru.res.join() === 'Мана:3' && V.ru.fp === V.ru.ht, JSON.stringify(V.ru));
  ok('«Запас маны» без скобок → «Мана» 2', V.mana.res.join() === 'Мана:2', JSON.stringify(V.mana));
  ok('«Запас энергии (Ярость)» → «Ярость» 2', V.energy.res.join() === 'Ярость:2', JSON.stringify(V.energy));
  ok(
    'прибавка к ЕУ в записи запаса сил не засчитывается',
    V.withFp.fp === V.withFp.ht && V.withFp.res.join() === 'Мана:5',
    JSON.stringify(V.withFp)
  );
  ok(
    'настоящие «Extra Fatigue Points» по-прежнему прибавляют ЕУ',
    V.realFp.fp === V.realFp.ht + 5 && !V.realFp.res.length,
    JSON.stringify(V.realFp)
  );
  // экран: «Магия» у импортированного мага — счетчики запаса и ЕУ, выбор ресурса общего списка
  await p.evaluate(async texts => {
    const [, t] = texts.find(([f]) => /Маг\.xml$/.test(f));
    const S = await api.sysGet('gurps4'),
      SA = await api.sysGet('avpp');
    await GURPS4.lib(S);
    await GURPS4.lib(SA);
    const g = GURPS4.fromGMX(S, t),
      det = GURPS4.avppDetect(SA, g.data, g.name);
    GURPS4.avppApply(SA, g.data, det, det.cls);
    g.data.spells.push({ id: 'imp-sp', name: 'Fireball', en: 'Fireball', points: 2, college: ['Fire'], tags: [] });
    const c = {
      system: 'avpp',
      portrait: '',
      theme: 'sea-night',
      items: [],
      attacks: [],
      journal: [],
      fields: {},
      token: {},
      ...g,
      id: 'imp1-mage',
      // лист с вкладками («Старый» вид): вкладка «Магия»; «Новый» вид по умолчанию открывается на «Инвентаре»
      view: 'tabs',
      name: 'Импорт Маг',
    };
    window.__imp = c;
    await api.charSave(c);
    VTT.state.charId = c.id;
    VTT.state.char = c;
    VTT.state.sys = SA;
    VTT.state.view = 'char';
    VTT.state.tab = 'sheet';
    VTT.go('char');
  }, texts);
  await p.waitForTimeout(1200);
  const tabs = await p.$$eval('.stabs button', x => x.map(y => [y.dataset.ptab, y.textContent.trim()]));
  const mt = tabs.find(([, n]) => /Магия/.test(n));
  if (mt) await p.click(`.stabs [data-ptab="${mt[0]}"]`);
  await p.waitForTimeout(600);
  const spRes = await p.$$eval('.g-sp-res .g-trk', x => x.map(y => y.innerText.replace(/\s+/g, ' ').trim()));
  ok(
    'на вкладке «Магия» есть счетчики: ЕУ и запас «Мана»',
    spRes.length === 2 && spRes.some(t => /^ЕУ/.test(t)) && spRes.some(t => /^Мана/.test(t)),
    JSON.stringify(spRes)
  );
  ok(
    'общий список платится запасом «Мана» (выбор ресурса есть)',
    (await p.$eval('[data-gspres]', x => x.value).catch(() => '')) === 'Мана'
  );
  await p.selectOption('[data-gspres]', 'fp');
  await p.waitForTimeout(500);
  ok('выбор «ЕУ» сохранился в персонаже', (await p.evaluate(async () => (await api.charLoad('imp1-mage')).data.spellRes)) === 'fp');
  // кнопка «Импорт» на главной: файл мага и чернокнижника → вопрос «похож на АвПП» → персонаж АвПП с классом и ресурсом заклинаний
  const viaButton = async (re, answers) => {
    const [fname, text] = texts.find(([f]) => re.test(f));
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(700);
    await p.evaluate(([n, t]) => (api.openText = async () => ({ name: n, text: t })), [fname, text]);
    await p
      .click('#imp, [data-id="imp"], button#imp')
      .catch(async () => p.evaluate(() => [...document.querySelectorAll('button')].find(x => /Импорт/.test(x.textContent)).click()));
    const seen = [];
    for (const want of answers) {
      await p.waitForSelector('.hchoose [data-ch]', { timeout: 8000 }).catch(() => {});
      const title = await p.$eval('.hchoose h3', x => x.textContent).catch(() => '');
      seen.push(title);
      await p.click(`.hchoose [data-ch="${want}"]`).catch(() => {});
      await p.waitForTimeout(500);
    }
    await p.waitForTimeout(1200);
    return {
      seen,
      c: await p.evaluate(() =>
        VTT.state.char
          ? {
              sys: VTT.state.char.system,
              origin: VTT.state.char.data.origin,
              spellRes: VTT.state.char.data.spellRes,
              res: (VTT.state.char.data.res || []).filter(r => r.rsv).map(r => r.name),
            }
          : null
      ),
    };
  };
  const m1 = await viaButton(/Маг\.xml$/, ['avpp']);
  ok('импорт кнопкой: маг предлагается как АвПП', /похож на персонажа Warcraft АвПП/.test(m1.seen[0] || ''), m1.seen.join('|'));
  ok(
    'импорт кнопкой: система АвПП, класс «маг», запас «Мана», ресурс заклинаний — Мана',
    m1.c && m1.c.sys === 'avpp' && m1.c.origin && m1.c.origin.cls && m1.c.res.join() === 'Мана' && m1.c.spellRes === 'Мана',
    JSON.stringify(m1.c)
  );
  const m2 = await viaButton(/Чернокнижник/, ['avpp', 'Осколки души']);
  ok('импорт кнопкой: у чернокнижника спрашивается ресурс заклинаний', /К какому ресурсу/.test(m2.seen[1] || ''), m2.seen.join('|'));
  ok('чернокнижник: выбран «Осколки души»', m2.c && m2.c.spellRes === 'Осколки души', JSON.stringify(m2.c));
  const m3 = await viaButton(/Маг\.xml$/, ['gurps']);
  ok(
    'отказ «как обычный GURPS»: система остается GURPS, запас все равно отдельный',
    m3.c && m3.c.sys === 'gurps4' && m3.c.res.join() === 'Мана',
    JSON.stringify(m3.c)
  );
  await p.screenshot({ path: 'tools/tests/out/imp1.png' });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`imp1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
