// pet1: раздел листа «Спутники» (pets.js, pets-add.js; решения автора 15.12.2026).
// Спутник — отдельный лист той же системы (c.pet.owner), у хозяина порядок — c.petIds. Проверки: страница «Спутники» в макете
// (и у прежнего персонажа — разово), Ctrl+1 (вкладки приложения — с Ctrl+2), окно добавления (шаблон беса АвПП с чертой
// «Союзник», волк GURPS, пустой лист D&D без шаблонов), карточка и раскрытие на месте, «−» по ЕЖ пишется в лист спутника,
// «Открыть в окне» и «Открыть вкладкой», полоса «← к хозяину», на главной спутник под хозяином, «На стол» и урон по токену
// спутника пишется спутнику, права игрока-хозяина (myChar), удаление спутника и черты, удаление хозяина — вопрос о спутниках.
// Снимки 1440 и 390 — notes/pets-shots/. Запуск (нужен сервер на 8765): node tools/tests/pet1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
require('./oldview'); // лист с вкладками («Старый» вид) у персонажей без выбранного вида
const fs = require('fs'),
  path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'pets-shots');
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ')));
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 300)));
  };
  const W = (ms = 400) => p.waitForTimeout(ms);
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  const load = id => p.evaluate(i => api.charLoad(i), id);
  const tabOn = () => p.evaluate(() => ((document.querySelector('.stab.on[data-ptab], .wv-tab.on') || {}).textContent || '').trim());
  const yes = async () => {
    await p.waitForSelector('.mdl.ask [data-ask="1"]', { timeout: 4000 });
    await p.click('.mdl.ask [data-ask="1"]');
    await W(700);
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  const mk = async (sys, name) => {
    await p.evaluate(() => VTT.go('home'));
    await W(500);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2500);
    return p.evaluate(async nm => {
      const c = VTT.state.char;
      c.name = nm;
      delete c.wiz;
      await api.charSave(c);
      return c.id;
    }, name);
  };
  const sheet = async id => {
    await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet', char: null }), id);
    await W(1800);
  };
  // ---------- АвПП: чернокнижник и бес ----------
  const war = await mk('avpp', 'Чернокнижник');
  await sheet(war);
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.stab[data-ptab]')].map(x => x.textContent.trim()));
  ok('страница «Спутники» в макете АвПП после «Снаряжения»', tabs.indexOf('Спутники') === tabs.indexOf('Снаряжение') + 1, tabs.join('|'));
  await blur();
  await p.keyboard.press('Control+1');
  await W(1200);
  ok('Ctrl+1 — раздел «Спутники»', (await tabOn()) === 'Спутники' && !!(await p.$('.w-pets')), await tabOn());
  ok(
    'пустой раздел: только кнопка «Добавить спутника», без заглушек',
    await p.evaluate(
      () =>
        !document.querySelector('.pet-card') &&
        !!document.querySelector('[data-petadd]') &&
        !/Пусто/.test(document.querySelector('.w-pets').textContent)
    )
  );
  await p.click('[data-petadd]');
  await W(1500);
  ok('окно добавления: четыре источника у АвПП', (await p.$$('.pet-add [data-pa="src"]')).length === 4);
  ok(
    'шаблоны конструктора врагов и бес в списке',
    await p.evaluate(
      () => !!document.querySelector('#pa-tpl option[value="wolf"]') && !!document.querySelector('#pa-tpl option[value="ally-бес"]')
    )
  );
  await p.selectOption('#pa-tpl', 'ally-бес');
  await W(1300);
  const pv = await p.evaluate(() => ({
    r: document.querySelector('.pet-add .pa-r').innerText,
    kind: document.querySelector('#pa-kind').value,
    ally: document.querySelector('[data-pa="ally"]').checked,
  }));
  ok(
    'превью беса: атрибуты и доля очков героя',
    /СЛ 6/.test(pv.r) && /Союзник на 25% очков героя: 37 из 37/.test(pv.r) && /4 оч/.test(pv.r),
    pv.r.slice(0, 200)
  );
  ok('бес — по умолчанию «Фамильяр», флажок черты включен', pv.kind === 'familiar' && pv.ally, JSON.stringify(pv));
  if (process.argv.includes('--shots') || true) await p.screenshot({ path: path.join(SHOTS, 'add-1440.png') });
  await p.click('.pet-add [data-ask="1"]');
  await W(2200);
  const o1 = await load(war),
    imp = o1.petIds && o1.petIds[0],
    impC = imp ? await load(imp) : null;
  ok(
    'бес — отдельный лист: pet.owner, вид, система хозяина',
    !!impC && impC.pet.owner === war && impC.pet.kind === 'familiar' && impC.system === 'avpp',
    JSON.stringify(impC && impC.pet)
  );
  const tr = (o1.data.traits || []).find(t => t.petId === imp);
  ok(
    'у хозяина черта «Союзник: бес», связана со спутником',
    !!tr && /Союзник: бес/.test(tr.name) && impC.pet.ally.trait === tr.id,
    tr && tr.name
  );
  ok('у листа спутника нет страницы «Спутники»', !(impC.tpl.screen.pages || []).some(pg => pg.items.some(i => i.type === 'pets')));
  const card = await p.evaluate(() => ({
    t: (document.querySelector('.pet-card') || {}).innerText || '',
    open: !!document.querySelector('.pet-card.open .pet-q .shead'),
  }));
  ok(
    'карточка: имя, вид, полоски ЕЖ и ЕУ, доля очков',
    /Бес/.test(card.t) && /Фамильяр/.test(card.t) && /ЕЖ/.test(card.t) && /37 из 37/.test(card.t),
    card.t.slice(0, 160)
  );
  ok('новый спутник раскрыт на месте: игровая часть листа (окно персонажа)', card.open);
  // «−» по ЕЖ спутника — в его листе, хозяин не меняется
  await p.click('.pet-card.open .pet-q [data-qhp="hpLost|1"]');
  await W(1200);
  const hp = [(await load(imp)).data.hpLost, (await load(war)).data.hpLost || 0];
  ok('«−» ЕЖ в карточке — урон в листе спутника, хозяину ничего', hp[0] === 1 && hp[1] === 0, JSON.stringify(hp));
  ok('полоска ЕЖ на карточке обновилась', /7\/8/.test(await p.evaluate(() => document.querySelector('.pet-card .pet-bars').innerText)));
  await p.screenshot({ path: path.join(SHOTS, 'card-open-1440.png') });
  // свернуть и снова раскрыть
  await p.click('.pet-card [data-petx="fold"]');
  await W(800);
  ok('нажатие по шапке карточки сворачивает', !(await p.$('.pet-card.open')));
  await p.screenshot({ path: path.join(SHOTS, 'cards-1440.png') });
  await p.click('.pet-card [data-petx="fold"]');
  await W(1200);
  // открыть в окне
  await p.click('.pet-card [data-petx="win"]');
  await W(1200);
  ok('«Открыть в окне» — плавающее окно персонажа спутника', !!(await p.$(`.qwin[data-qcid="${imp}"]`)));
  await p.evaluate(id => VTT.Quick.winClose(id), imp);
  // открыть вкладкой
  await p.click('.pet-card [data-petx="tab"]');
  await W(1500);
  const tb = await p.evaluate(id => (VTT.Tabs.list ? VTT.Tabs.list() : []).some(t => t.snap && t.snap.charId === id), imp);
  ok('«Открыть вкладкой» — вкладка с листом спутника', tb);
  await sheet(imp);
  const ps = await p.evaluate(() => ({
    strip: (document.querySelector('.pet-strip') || {}).innerText || '',
    tabs: [...document.querySelectorAll('.stab[data-ptab]')].map(x => x.textContent.trim()),
    name: VTT.state.char.name,
  }));
  ok(
    'лист спутника — полный лист системы с полосой «← к хозяину»',
    /к хозяину «Чернокнижник»/.test(ps.strip) && ps.tabs.includes('Черты') && !ps.tabs.includes('Спутники'),
    JSON.stringify(ps)
  );
  await p.screenshot({ path: path.join(SHOTS, 'pet-sheet-1440.png') });
  // правка листа спутника пишется в его файл
  await p.evaluate(async () => {
    VTT.state.char.data.attrs.dx = (VTT.state.char.data.attrs.dx || 0) + 1;
    const { Chars } = await import('./data-io.js');
    await Chars.save(VTT.state.char);
  });
  ok('правка листа спутника — в его файле', (await load(imp)).data.attrs.dx === impC.data.attrs.dx + 1);
  // Ctrl+1 на листе спутника — «Спутники» хозяина
  await blur();
  await p.keyboard.press('Control+1');
  await W(2000);
  ok(
    'Ctrl+1 на листе спутника — раздел «Спутники» хозяина',
    (await p.evaluate(() => VTT.state.char.id)) === war && (await tabOn()) === 'Спутники'
  );
  await sheet(imp);
  await p.click('.pet-strip [data-petowner]');
  await W(2200);
  ok(
    '«← к хозяину» — лист хозяина на разделе «Спутники»',
    (await p.evaluate(() => VTT.state.char.id)) === war && (await tabOn()) === 'Спутники'
  );
  // Ctrl+1 в поле ввода не срабатывает
  await p.evaluate(() => VTT.go('char', { charId: VTT.state.char.id, tab: 'texts' }));
  await W(900);
  const inp = await p.$('main input:not([type]), main input[type="text"], main textarea');
  if (inp) {
    await inp.focus();
    await p.keyboard.press('Control+1');
    await W(900);
    ok('Ctrl+1 в поле ввода не срабатывает', (await p.evaluate(() => VTT.state.tab)) === 'texts');
  }
  // ---------- GURPS: волк и черта «Союзник» по B36 ----------
  const fig = await mk('gurps4', 'Охотник');
  await sheet(fig);
  await blur();
  await p.keyboard.press('Control+1');
  await W(1200);
  await p.click('[data-petadd]');
  await W(1500);
  ok(
    'у GURPS нет беса АвПП',
    await p.evaluate(
      () => !document.querySelector('#pa-tpl option[value="ally-бес"]') && !!document.querySelector('#pa-tpl option[value="wolf"]')
    )
  );
  await p.selectOption('#pa-freq', 'Появляется часто (12-)');
  await W(1000);
  ok(
    'превью волка: черта «Союзник (Волк)» — 25% ×2 = 2 оч.',
    /Союзник \(Волк\)»: 2 оч/.test(await p.evaluate(() => document.querySelector('.pet-add .pa-r').innerText))
  );
  await p.fill('#pa-name', 'Серый');
  await W(600);
  await p.keyboard.press('Enter');
  await W(2200);
  const o2 = await load(fig),
    wolf = await load(o2.petIds[0]),
    wtr = (o2.data.traits || []).find(t => t.petId === wolf.id);
  ok(
    'волк: свое имя, вид «Питомец», лист GURPS',
    wolf.name === 'Серый' &&
      wolf.pet.kind === 'pet' &&
      wolf.system === 'gurps4' &&
      (wolf.data.traits || []).some(t => t.name === 'Sharp Teeth')
  );
  ok(
    'черта хозяина «Ally (Серый)»: 25% и «часто»',
    !!wtr &&
      wtr.name === 'Ally (Серый)' &&
      wtr.mods.some(m => m.on && /^25%/.test(m.name)) &&
      wtr.mods.some(m => m.on && m.name === 'Появляется часто (12-)'),
    wtr && wtr.name
  );
  // ---------- D&D: без шаблонов, пустой лист ----------
  const dnd = await mk('dnd2024', 'Следопыт');
  await sheet(dnd);
  await blur();
  await p.keyboard.press('Control+1');
  await W(1200);
  ok('D&D: страница «Спутники» и Ctrl+1', (await tabOn()) === 'Спутники');
  await p.click('[data-petadd]');
  await W(1500);
  const srcs = await p.evaluate(() => [...document.querySelectorAll('.pet-add [data-pa="src"]')].map(x => x.value));
  ok('D&D: источники без шаблонов существ', srcs.join() === 'bst,char,blank', srcs.join());
  await p.click('.pet-add [data-pa="src"][value="blank"]');
  await W(800);
  await p.fill('#pa-name', 'Ястреб');
  await p.selectOption('#pa-kind', 'summon');
  await W(500);
  await p.click('.pet-add [data-ask="1"]');
  await W(2200);
  const o3 = await load(dnd),
    hawk = await load(o3.petIds[0]);
  ok(
    'D&D: пустой лист спутника, вид «Призванный», черт хозяину нет',
    hawk.system === 'dnd2024' && hawk.pet.kind === 'summon' && !(o3.data.traits || []).some(t => t.petId)
  );
  ok('D&D: полоска хитов на карточке', /Хиты/.test(await p.evaluate(() => document.querySelector('.pet-card').innerText)));
  // готовый лист: копия своего персонажа той же системы
  await p.click('[data-petadd]');
  await W(1200);
  ok(
    'D&D: «Готовый лист» без самого хозяина',
    await p.evaluate(
      id => ![...document.querySelectorAll('.pet-add [data-pa="src"]')].length || !document.querySelector(`#pa-char option[value="${id}"]`),
      dnd
    )
  );
  await p.keyboard.press('Escape');
  await W(500);
  ok('Esc закрывает окно добавления', !(await p.$('.pet-add')));
  // ---------- главная: спутник под хозяином ----------
  await p.evaluate(() => VTT.go('home'));
  await W(1500);
  const hm = await p.evaluate(
    ids => ({
      rows: ids.map(id => !!document.querySelector(`.citem [data-del="${id}"]`)),
      chip: [...document.querySelectorAll('.citem .cpets [data-open]')].map(x => x.textContent),
    }),
    [imp, wolf.id, hawk.id]
  );
  ok(
    'главная: спутники не отдельными строками, а под хозяином',
    hm.rows.every(x => !x) && ['Бес', 'Серый', 'Ястреб'].every(x => hm.chip.includes(x)),
    JSON.stringify(hm)
  );
  await p.screenshot({ path: path.join(SHOTS, 'home-1440.png') });
  // ---------- стол: токен спутника, урон пишется спутнику ----------
  await p.evaluate(() => VTT.go('table'));
  await W(2000);
  await sheet(war);
  await blur();
  await p.keyboard.press('Control+1');
  await W(1200);
  await p.click('.pet-card [data-petx="fold"]').catch(() => 0);
  await W(1000);
  if (!(await p.$('.pet-card.open'))) await p.click('.pet-card [data-petx="fold"]');
  await W(1000);
  await p.click('.pet-card.open [data-petx="table"]');
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(2200);
  const tk = await p.evaluate(async id => {
    const { TS } = await import('./table-state.js');
    const t = TS.sc.tokens.find(x => x.charId === id);
    if (!t) return null;
    await VTT.Table.kit.need([id]);
    VTT.Table.kit.hpTok(t, -3, true);
    await new Promise(r => setTimeout(r, 900));
    return { has: true };
  }, imp);
  ok('«На стол» — токен спутника на сцене', !!tk);
  const after = [(await load(imp)).data.hpLost, (await load(war)).data.hpLost || 0];
  ok('урон по токену спутника — в лист спутника, хозяину ничего', after[0] === 4 && after[1] === 0, JSON.stringify(after));
  const rights = await p.evaluate(
    async ([w, i, f]) => {
      const { TS, myChar, netMine, charOwn } = await import('./table-state.js');
      const keep = [TS.netChar, TS.netp, TS.player];
      TS.netChar = w;
      TS.netp = true;
      TS.player = true;
      const t = TS.sc.tokens.find(x => x.charId === i);
      const r = { pet: myChar(i), tok: netMine(t), own: charOwn({ id: i }), other: myChar(f) };
      [TS.netChar, TS.netp, TS.player] = keep;
      return r;
    },
    [war, imp, fig]
  );
  ok(
    'игрок-хозяин: токен и лист спутника — свои, чужой — нет',
    rights.pet && rights.tok && rights.own && !rights.other,
    JSON.stringify(rights)
  );
  // ---------- удаление спутника и черты ----------
  await sheet(fig);
  await blur();
  await p.keyboard.press('Control+1');
  await W(1200);
  await p.evaluate(() => (window.__ownDialogs = true)); // свои окна подтверждения, не confirm()
  await p.click('.pet-card .pet-m summary');
  await p.click('.pet-card [data-petx="del"]');
  await yes();
  await yes();
  await W(1200);
  const o4 = await load(fig);
  ok(
    'удаление спутника: лист удален, черта «Союзник» убрана',
    !(await load(wolf.id)) && !(o4.petIds || []).length && !(o4.data.traits || []).some(t => t.petId === wolf.id)
  );
  // ---------- прежний персонаж: страница появляется сама ----------
  const old = await p.evaluate(async () => {
    const c = JSON.parse(JSON.stringify(VTT.state.char));
    c.id = 'old' + Date.now();
    c.name = 'Прежний';
    delete c.migPets;
    delete c.schema; // файл прежней версии: номера схемы нет
    delete c.petIds;
    c.tpl.screen.pages = c.tpl.screen.pages.filter(pg => !pg.items.some(i => i.type === 'pets'));
    await api.charSave(c);
    return c.id;
  });
  await sheet(old);
  const ot = await p.evaluate(() => [...document.querySelectorAll('.stab[data-ptab]')].map(x => x.textContent.trim()));
  ok(
    'прежний персонаж: страница «Спутники» добавлена разово',
    ot.includes('Спутники') && (await p.evaluate(() => VTT.state.char.migPets === true)),
    ot.join('|')
  );
  // ---------- узкий экран ----------
  await p.setViewportSize({ width: 390, height: 844 });
  await sheet(war);
  await blur();
  await p.keyboard.press('Control+1');
  await W(1400);
  if (!(await p.$('.pet-card.open'))) await p.click('.pet-card [data-petx="fold"]');
  await W(1400);
  const nar = await p.evaluate(() => {
    const c = document.querySelector('.pet-card'),
      r = c && c.getBoundingClientRect();
    return r ? { l: r.left, r: r.right, w: innerWidth, sw: document.documentElement.scrollWidth } : null;
  });
  ok(
    '390: карточка в ширину экрана, без прокрутки вбок',
    !!nar && nar.l >= 0 && nar.r <= nar.w + 1 && nar.sw <= nar.w + 1,
    JSON.stringify(nar)
  );
  await p.screenshot({ path: path.join(SHOTS, 'card-open-390.png'), fullPage: false });
  await p.click('[data-petadd]');
  await W(1500);
  await p.screenshot({ path: path.join(SHOTS, 'add-390.png') });
  const aw = await p.evaluate(() => {
    const r = document.querySelector('.pet-add .mdl-b').getBoundingClientRect();
    return { l: r.left, r: r.right, w: innerWidth };
  });
  ok('390: окно добавления на экране', aw.l >= 0 && aw.r <= aw.w + 1, JSON.stringify(aw));
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1440, height: 900 });
  // ---------- удаление хозяина: вопрос о спутниках ----------
  await p.evaluate(() => VTT.go('home'));
  await W(1500);
  await p.click(`[data-del="${war}"]`);
  await yes();
  await p.waitForSelector('.mdl.ask select', { timeout: 4000 });
  const q = await p.evaluate(() => document.querySelector('.mdl.ask').innerText);
  ok('удаление хозяина: вопрос, что делать со спутниками', /Бес/.test(q) && /Оставить отдельными/.test(q), q.slice(0, 160));
  await p.selectOption('.mdl.ask select', 'keep');
  await p.click('.mdl.ask [data-ask="1"]');
  await W(1500);
  const kept = await load(imp);
  ok('«Оставить отдельными»: спутник — обычный персонаж', !!kept && !kept.pet && !(await load(war)));
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  console.log(`\npet1: ${n - bad} из ${n}`);
  process.exit(bad ? 1 : 0);
})();
