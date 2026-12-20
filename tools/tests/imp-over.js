// Импорт поверх персонажа (задача К, 0.041): кнопка «Импорт» в мини-листе и в шапке листа, окно со списком изменений,
// «Обновить» и «Отмена»; свое игровое остается (раны и усталость с тем же текущим значением при новом максимуме, состояния,
// заметки к записям — и по английскому ключу, свои счетчики запасов, рецепты, кампания); «Вернуть» и Ctrl+Z откатывают.
// GURPS (мини-лист на столе) и АвПП (шапка листа). Запуск: сервер на 8765, затем node tools/tests/imp-over.js.
// Снимок окна изменений: _import-over.png в корне проекта.
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', '..');
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''));
};
// выгрузка GCS 5: первая версия и обновленная (новая черта, убранное умение, больше очков в Драке, +2 ЕЖ, новый предмет)
const gcs = v2 => ({
  version: 5,
  total_points: 150,
  profile: { name: 'Грок', tech_level: '3' },
  attributes: [{ attr_id: 'st', adj: 4 }, { attr_id: 'dx', adj: 2 }, ...(v2 ? [{ attr_id: 'hp', adj: 2 }] : [])],
  traits: [
    { id: 'tA', name: 'Combat Reflexes', base_points: 15 },
    ...(v2 ? [{ id: 'tB', name: 'High Pain Threshold', base_points: 10 }] : []),
  ],
  skills: [
    { id: 'sA', name: 'Brawling', difficulty: 'dx/e', points: v2 ? 8 : 4 },
    ...(v2 ? [] : [{ id: 'sE', name: 'Chemistry', difficulty: 'iq/h', points: 1 }]),
    { id: 'sF', name: 'Broadsword', difficulty: 'dx/a', points: 4 },
  ],
  equipment: [
    { id: 'eA', description: 'Backpack', base_weight: '10 lb', quantity: 1 },
    ...(v2 ? [{ id: 'eB', description: 'Torch', base_weight: '1 lb', quantity: 2 }] : []),
  ],
});
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонаж из первой версии файла (как кнопкой «Импорт» на главной), потом игра: раны, усталость, состояние, заметка, счетчик
  const make = async (name, sys) =>
    p.evaluate(
      async ([f, name, sys]) => {
        const { importChar } = await import('./home.js');
        f.profile.name = name;
        await importChar({ name: 'v1.gcs', text: JSON.stringify(f) }, { have: [] });
        const L = await api.charList(),
          c = await api.charLoad(L.find(x => x.name === name).id);
        if (sys) c.system = sys;
        const d = c.data;
        d.hpLost = 5;
        d.fpLost = 2;
        d.conds = [{ id: 'stun', n: 0, rounds: 2 }];
        d.recipes = ['r-potion'];
        d.res = [...(d.res || []), { name: 'Ярость', v: 2, max: 10, bar: true }];
        const br = d.skills.find(s => s.en === 'Brawling' || s.name === 'Brawling');
        br.unotes = 'Мой прием: подсечка';
        // заметка записана при русском имени: искать ее нужно по английскому ключу
        br.en = br.en || br.name;
        br.name = 'Драка';
        c.campaign = 'Кампания Грока';
        c.token = { ...(c.token || {}), ring: '#34d6c8' };
        await api.charSave(c);
        return c.id;
      },
      [gcs(false), name, sys]
    );
  const load = id => p.evaluate(id => api.charLoad(id), id);
  const hpOf = id =>
    p.evaluate(async id => {
      const c = await api.charLoad(id),
        K = GURPS4.calc(c.data);
      return { hp: K.hp, cur: K.hp - (c.data.hpLost || 0), fp: K.fp, fcur: K.fp - (c.data.fpLost || 0) };
    }, id);
  const stub = (v2, name) =>
    p.evaluate(
      ([f, name]) => {
        f.profile.name = name;
        api.openText = async () => ({ name: 'v2.gcs', text: JSON.stringify(f) });
      },
      [gcs(v2), name]
    );
  // ---------- GURPS: мини-лист на столе ----------
  const gid = await make('Грок', '');
  const g0 = await load(gid),
    h0 = await hpOf(gid);
  await p.evaluate(async id => {
    await VTT.go('table');
    await new Promise(r => setTimeout(r, 800));
    const K = VTT.Table.kit,
      sc = VTT.Table._dbg().sc,
      g = sc.grid.size;
    await K.need([id]);
    sc.tokens.push({ id: 'tg', name: 'Грок', charId: id, x: g * 4, y: g * 4, size: 1 });
    K.save(true);
    K.draw();
    K.mini.open(sc.tokens.find(t => t.id === 'tg'));
  }, gid);
  for (let i = 0; i < 30 && !(await p.$('.mns [data-mnsimp]')); i++) await W(100);
  ok('мини-лист: кнопка «Импорт» видна', !!(await p.$('.mns [data-mnsimp]')));
  // «Отмена» ничего не меняет
  await stub(true, 'Грок');
  await p.click('.mns [data-mnsimp]');
  await p.waitForSelector('.imo', { timeout: 5000 });
  const txt = await p.$eval('.imo', x => x.innerText);
  ok(
    'окно изменений: черта добавится, умение уберется, Драка и ЕЖ поменяются, предмет добавится',
    /High Pain Threshold|Высокий болевой порог/.test(txt) &&
      /−\s*(Chemistry|Химия)/.test(txt) &&
      /~\s*(Brawling|Драка)/.test(txt) &&
      /ЕЖ: 0 → \+2/.test(txt) &&
      /\+\s*(Torch|Факел)/.test(txt),
    txt.replace(/\n+/g, ' | ').slice(0, 400)
  );
  ok('окно: кнопки «Обновить» и «Отмена»', !!(await p.$('.imo [data-ch="upd"]')) && !!(await p.$('.imo [data-ch="no"]')));
  await p.screenshot({ path: path.join(OUT, '_import-over.png') });
  await p.click('.imo [data-ch="no"]');
  await W(500);
  ok('«Отмена»: персонаж не изменился', JSON.stringify((await load(gid)).data) === JSON.stringify(g0.data));
  // «Обновить»
  await p.click('.mns [data-mnsimp]');
  await p.waitForSelector('.imo', { timeout: 5000 });
  await p.click('.imo [data-ch="upd"]');
  await W(900);
  const g1 = await load(gid),
    h1 = await hpOf(gid);
  const nm = l => (l || []).map(x => x.en || x.name);
  ok(
    'черты обновились, умение убрано, Драка 8 очков, факел в снаряжении',
    nm(g1.data.traits).includes('High Pain Threshold') &&
      !nm(g1.data.skills).includes('Chemistry') &&
      g1.data.skills.find(s => s.en === 'Brawling' || s.name === 'Brawling' || s.name === 'Драка').points === 8 &&
      nm(g1.data.equip).some(x => /Torch|Факел/.test(x)),
    [nm(g1.data.traits), nm(g1.data.skills)]
  );
  ok('ЕЖ: максимум +2, текущее прежнее; ЕУ как было', h1.hp === h0.hp + 2 && h1.cur === h0.cur && h1.fcur === h0.fcur, [h0, h1]);
  ok(
    'состояния, рецепты, свой счетчик «Ярость» 2 из 10 остались',
    JSON.stringify(g1.data.conds) === JSON.stringify(g0.data.conds) &&
      JSON.stringify(g1.data.recipes) === '["r-potion"]' &&
      (g1.data.res || []).some(r => r.name === 'Ярость' && r.v === 2),
    [g1.data.conds, g1.data.res]
  );
  const br1 = g1.data.skills.find(s => s.en === 'Brawling' || s.name === 'Brawling' || s.name === 'Драка');
  ok('заметка к умению нашлась по английскому ключу', br1 && br1.unotes === 'Мой прием: подсечка', br1 && br1.unotes);
  ok('кампания, токен и id те же', g1.id === gid && g1.campaign === 'Кампания Грока' && g1.token && g1.token.ring === '#34d6c8');
  ok(
    'на столе персонаж токена свежий',
    await p.evaluate(() =>
      VTT.Table._dbg().chars[VTT.Table._dbg().sc.tokens.find(t => t.id === 'tg').charId].data.traits.some(
        t => (t.en || t.name) === 'High Pain Threshold'
      )
    )
  );
  const tt = await p.textContent('#toast');
  ok('сообщение «обновлен из файла» с «Вернуть»', /обновлен из файла/.test(tt) && !!(await p.$('#toast .toast-undo')), tt);
  await p.click('#toast .toast-undo');
  await W(900);
  const g2 = await load(gid);
  ok('«Вернуть»: персонаж как до импорта', JSON.stringify(g2.data) === JSON.stringify(g0.data) && g2.name === g0.name, nm(g2.data.traits));
  // ---------- АвПП: шапка листа, Ctrl+Z ----------
  const aid = await make('Тралл', 'avpp');
  const a0 = await load(aid),
    ha0 = await hpOf(aid);
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet', char: null }), aid);
  await W(1500);
  ok('лист: кнопка «Импорт» в шапке', !!(await p.$('#topAct [data-act="charimp"]')));
  await stub(true, 'Тралл');
  await p.click('#topAct [data-act="charimp"]');
  await p.waitForSelector('.imo', { timeout: 5000 });
  await p.click('.imo [data-ch="upd"]');
  await W(1500);
  const a1 = await load(aid),
    ha1 = await hpOf(aid);
  ok('АвПП остается АвПП, черта добавилась', a1.system === 'avpp' && nm(a1.data.traits).includes('High Pain Threshold'), [
    a1.system,
    nm(a1.data.traits),
  ]);
  ok(
    'АвПП: раны и состояния на месте, текущее ЕЖ прежнее',
    ha1.cur === ha0.cur && ha1.hp === ha0.hp + 2 && JSON.stringify(a1.data.conds) === JSON.stringify(a0.data.conds),
    [ha0, ha1]
  );
  ok(
    'лист открыт заново с новыми данными',
    await p.evaluate(() => VTT.state.char && VTT.state.char.data.traits.some(t => (t.en || t.name) === 'High Pain Threshold'))
  );
  await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await p.keyboard.press('Control+z');
  await W(1500);
  const a2 = await load(aid);
  ok(
    'Ctrl+Z: АвПП-персонаж как до импорта',
    !nm(a2.data.traits).includes('High Pain Threshold') && a2.data.hpLost === a0.data.hpLost && a2.system === 'avpp',
    nm(a2.data.traits)
  );
  // ---------- чужая система ----------
  await p.evaluate(() => {
    api.openText = async () => ({
      name: 'x.json',
      text: JSON.stringify({ build: { name: 'Эльф', class: 'Wizard', ancestry: 'Elf', level: 1, abilities: {} } }),
    });
  });
  await p.click('#topAct [data-act="charimp"]');
  await W(1200);
  ok(
    'файл другой системы: отказ без окна изменений',
    !(await p.$('.imo')) && /нельзя|не удалось/.test(await p.textContent('#toast')),
    await p.textContent('#toast')
  );
  // игрок в сетевой игре: значка нет у чужого персонажа ведущего (файл с netHost), есть у своего персонажа игры;
  // свой файл вне игры (без netHost) — тоже свой (замечание автора 20.12.2026, charOwn в table-state.js)
  const netv = await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const c0 = await api.charLoad(id);
    await api.charSave({ ...c0, netHost: 'http://127.0.0.1:1' });
    TS.netp = true;
    TS.netChar = 'someone-else';
    await VTT.go('char', { charId: id, tab: 'sheet', char: null });
    await new Promise(r => setTimeout(r, 800));
    const other = !!document.querySelector('#topAct [data-act="charimp"]');
    TS.netChar = id;
    await VTT.go('char', { charId: id, tab: 'sheet', char: null });
    await new Promise(r => setTimeout(r, 800));
    const own = !!document.querySelector('#topAct [data-act="charimp"]');
    TS.netp = false;
    TS.netChar = '';
    await api.charSave(c0);
    return { other, own };
  }, aid);
  ok('сетевой игрок: значка «Импорт» нет у чужого персонажа, есть у своего', !netv.other && netv.own, netv);
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5));
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
