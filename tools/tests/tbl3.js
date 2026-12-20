// Стол 0.037, как в Foundry: правая боковая панель с вкладками, чат во вкладке, окно персонажа, круговое меню токена (правый щелчок),
// сцены для игроков (глаз, «Позвать всех сюда»), заметки на карте, плейлисты, рамка выбора и правая кнопка — карта.
// Раскладка: страница стола не листается и не сдвигается при выборе токена, панель не закрывает верхние кнопки (1440 и 1920).
// Запуск (нужен сервер на 8765): node tools/tests/tbl3.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const FIX = __dirname + '/fixtures/beep.wav';
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const dbg = f => p.evaluate(f);
  const at = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const d = VTT.Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.left + d.view.x + x * d.view.s, r.top + d.view.y + y * d.view.s];
      },
      [x, y]
    );
  const tokAt = async name => {
    const [x, y, s] = await p.evaluate(n => {
      const t = VTT.Table._dbg().sc.tokens.find(q => q.name === n);
      return [t.x, t.y, t.size];
    }, name);
    return at(x + (s * 70) / 2, y + (s * 70) / 2);
  };
  const tok = name => p.evaluate(n => JSON.parse(JSON.stringify(VTT.Table._dbg().sc.tokens.find(q => q.name === n) || null)), name);
  const paneOn = k => p.$eval(`[data-tpane="${k}"]`, x => !x.hidden);
  const tab = async k => {
    if (!(await paneOn(k))) await p.click(`.tb-tabs [data-ttab="${k}"]`);
    await p.waitForTimeout(200);
  };
  const msgs = () => p.evaluate(() => VTT.Chat.msgs.map(m => ({ kind: m.kind, title: m.title || '', text: m.text || '' })));
  // раскладка: страница не прокручена, верхние кнопки и полоска инструментов ничем не закрыты
  const layout = () =>
    p.evaluate(() => {
      const se = document.scrollingElement,
        cov = [...document.querySelectorAll('.tb-top > button, .tb-top > label, .tb-rail > button')].filter(e => {
          const r = e.getBoundingClientRect(),
            h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          // всплывающее сообщение (toast) исчезает само — раскладку не портит
          return !(h && (h === e || e.contains(h) || h.closest('.toast')));
        });
      const tb = document.querySelector('.tb').getBoundingClientRect(),
        tabs = document.querySelector('#tabs, .tabs');
      return {
        st: se.scrollTop,
        sh: se.scrollHeight,
        ih: innerHeight,
        tbBottom: Math.round(tb.bottom),
        tabsTop: tabs ? Math.round(tabs.getBoundingClientRect().top) : 0,
        covered: cov.map(e => e.dataset.ttool || e.dataset.ttab || e.dataset.tui || e.className).slice(0, 5),
      };
    });
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(async () => {
      const S = await VTT.Sys.get('gurps4'),
        E = VTT.Sys.eng(S),
        c = { id: 't3g', name: 'Гурпс', system: 'gurps4', data: E.blank ? E.blank(S) : {} };
      await api.charSave(c);
      await api.charSave({ id: 't3f', name: 'Фейт', system: 'fom2', data: {} });
    });
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1400);
    const tabs0 = (await layout()).tabsTop;

    // ---------- вкладки боковой панели ----------
    const K = await p.$$eval('.tb-tabs [data-ttab]', L => L.map(x => x.dataset.ttab));
    ok(
      'вкладки: чат, бой, сцены, персонажи, токен, журналы, справочник, музыка, настройки',
      K.join(',') === 'chat,combat,scenes,actors,token,journal,comp,music,settings',
      K.join(',')
    );
    for (const k of K) {
      await tab(k);
      const v = await p.$$eval('[data-tpane]', L => L.filter(x => !x.hidden).map(x => x.dataset.tpane));
      ok(`вкладка «${k}» открывает свою панель`, v.length === 1 && v[0] === k, v.join(','));
    }
    ok(
      'во вкладке «Чат» — лента чата',
      await p.$eval('[data-tpane="chat"]', x => !!x.querySelector('#chat.ch-dock .ch-log')).catch(() => false)
    );
    ok('во вкладке «Музыка» — плейлисты', /Плейлист/.test(await p.textContent('[data-tpane="music"]')));
    ok('во вкладке «Сцены» — настройки сцены', !!(await p.$('[data-tpane="scenes"] details.pickbox')));
    await p.click('[data-tui="right"]');
    await p.waitForTimeout(200);
    ok(
      'боковая панель сворачивается до значков',
      (await p.$eval('.tb', x => x.classList.contains('no-r'))) && (await p.$$eval('[data-tpane]', L => L.every(x => x.hidden)))
    );
    await p.click('[data-tui="right"]');
    await p.waitForTimeout(200);

    // ---------- персонажи: окно персонажа, бросок в чат ----------
    await tab('actors');
    await p.waitForTimeout(300);
    ok('в «Персонажах» — список', (await p.$$('[data-tactor]')).length >= 2);
    await p.click('[data-tactor="t3g"]');
    await p.waitForTimeout(700);
    ok('щелчок открывает окно персонажа', !!(await p.$('.qwin[data-qcid="t3g"]')));
    await p.click('[data-tactor="t3f"]');
    await p.waitForTimeout(700);
    ok('открыто два окна персонажей', (await p.$$('.qwin')).length === 2);
    await tab('chat');
    const n0 = (await msgs()).length;
    // окна лежат стопкой: щелчок по шапке поднимает окно наверх
    await p.click('.qwin[data-qcid="t3g"] .qw-nm');
    ok(
      'щелчок по окну поднимает его наверх',
      await p.evaluate(() => {
        const W = [...document.querySelectorAll('.qwin')];
        return Number(W.find(w => w.dataset.qcid === 't3g').style.zIndex) === Math.max(...W.map(w => Number(w.style.zIndex)));
      })
    );
    await p.click('.qwin[data-qcid="t3g"] [data-qg]');
    await p.waitForTimeout(400);
    const m1 = (await msgs()).slice(n0);
    ok('бросок из окна персонажа — в чате', m1.length === 1 && m1[0].kind === 'roll' && /Гурпс/.test(m1[0].title), JSON.stringify(m1));
    ok('чат во вкладке показал бросок', /Гурпс/.test(await p.textContent('[data-tpane="chat"] .ch-log')));
    // бросок «с листа» — тот же путь: VTT.rollAny
    await p.evaluate(() => VTT.rollAny({ kind: 'gurps', title: 'Лист: Скрытность', target: 12 }));
    await p.waitForTimeout(300);
    ok('бросок с листа приходит в чат стола', /Лист: Скрытность/.test(await p.textContent('[data-tpane="chat"] .ch-log')));
    // ЕЖ в окне: правка видна на столе
    await p.click('.qwin[data-qcid="t3g"] [data-qhp="hpLost|1"]');
    await p.waitForTimeout(300);
    ok('правка ЕЖ в окне записана персонажу', (await p.evaluate(() => api.charLoad('t3g').then(c => c.data.hpLost))) === 1);
    // перетащить персонажа из вкладки на карту
    await tab('actors');
    const dp = await at(700, 420);
    await p.evaluate(([x, y]) => {
      const dt = new DataTransfer();
      document.querySelector('[data-tactor="t3g"]').dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
      document
        .querySelector('.tb-cv')
        .dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }, dp);
    await p.waitForTimeout(500);
    const g = await tok('Гурпс');
    ok(
      'персонаж из вкладки встает на карту, куда брошен',
      !!g && Math.abs(g.x + 35 - 700) <= 35 && Math.abs(g.y + 35 - 420) <= 35,
      g && `${g.x},${g.y}`
    );
    await p.evaluate(() => [...document.querySelectorAll('.qwin [data-qwx]')].forEach(x => x.click()));
    ok('окна персонажей закрываются', !(await p.$('.qwin')));

    // ---------- раскладка при выборе токена: 1440 ----------
    await p.click('[data-tui="left"]');
    await p.click('[data-taddn]');
    await p.click('[data-tui="left"]');
    await p.waitForTimeout(300);
    await dbg(() => {
      const s = VTT.Table._dbg().sc,
        m = s.tokens.find(t => !t.charId);
      m.name = 'Орк';
      m.x = 420;
      m.y = 280;
      m.hp = { v: 10, max: 10 };
      VTT.Table._dbg().ts.dirtyVis = true;
    });
    await p.mouse.click(...(await tokAt('Гурпс')));
    await p.waitForTimeout(500);
    let L = await layout();
    // с 0.047a щелчок по токену только выбирает (мини-лист — двойным щелчком, кнопкой или настройкой «Щелчок по токену открывает мини-лист»)
    ok(
      '1440: щелчок по токену только выбрал его, мини-лист не открылся',
      !(await p.$('.mns')) && (await dbg(() => VTT.Table._dbg().ts.sel && VTT.Table._dbg().ts.sel.name)) === 'Гурпс'
    );
    await dbg(() => VTT.Table.kit.mini.open(VTT.Table._dbg().ts.sel));
    await p.waitForSelector('.mns');
    ok('1440: страница не прокручена и не сдвинута', L.st === 0 && L.sh <= L.ih + 1 && L.tabsTop === tabs0, JSON.stringify(L));
    ok('1440: стол — ровно до низа окна', Math.abs(L.tbBottom - L.ih) <= 1, JSON.stringify(L));
    ok('1440: верхние кнопки и инструменты ничем не закрыты', !L.covered.length, L.covered.join(','));
    await p.focus('[data-tt="name"]');
    await p.keyboard.press('End');
    await p.waitForTimeout(200);
    ok('1440: фокус в поле панели не листает страницу', (await layout()).st === 0);
    await p.mouse.click(...(await at(1300, 150)));

    // ---------- рамка выбора левой кнопкой, правая кнопка двигает карту ----------
    const a1 = await at(300, 200),
      a2 = await at(900, 600);
    await p.mouse.move(...a1);
    await p.mouse.down();
    await p.mouse.move(...a2, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(200);
    ok(
      'левая кнопка по пустому месту — рамка выбора',
      (await dbg(() => VTT.Table._dbg().ts.multi.length)) === 2,
      JSON.stringify(
        await dbg(() => ({
          tool: VTT.Table._dbg().ts.tool,
          n: VTT.Table._dbg().ts.multi.length,
          T: VTT.Table._dbg().sc.tokens.map(t => [t.name, t.x, t.y]),
        }))
      )
    );
    const v0 = await dbg(() => ({ ...VTT.Table._dbg().view }));
    const e1 = await at(1200, 800);
    await p.mouse.move(...e1);
    await p.mouse.down({ button: 'right' });
    await p.mouse.move(e1[0] - 120, e1[1] - 60, { steps: 5 });
    await p.mouse.up({ button: 'right' });
    await p.waitForTimeout(200);
    const v1 = await dbg(() => ({ ...VTT.Table._dbg().view }));
    ok(
      'правая кнопка с движением двигает карту',
      Math.round(v1.x - v0.x) === -120 && Math.round(v1.y - v0.y) === -60,
      JSON.stringify([v0, v1])
    );
    ok('после движения карты меню токена не открылось', !(await p.$('.tb-hud')));
    ok(
      'подсказка «?» на полосе говорит про рамку и правую кнопку',
      /рамка выбора/.test(await p.textContent('#tbHintFull')) && /Правая кнопка/.test(await p.textContent('#tbHintFull'))
    );

    // ---------- круговое меню токена ----------
    await p.mouse.click(...(await tokAt('Орк')), { button: 'right' });
    await p.waitForTimeout(300);
    ok('правый щелчок по токену открывает круговое меню', !!(await p.$('.tb-hud')));
    await p.click('.tb-hud [data-hud="combat"]');
    ok(
      '«Добавить в бой» начинает бой с этим токеном',
      await dbg(() => {
        const s = VTT.Table._dbg().sc;
        return s.combat.on && s.combat.list.length === 1 && s.combat.list[0].tid === s.tokens.find(t => t.name === 'Орк').id;
      })
    );
    await p.click('.tb-hud [data-hud="hide"]');
    ok('«Спрятать от игроков»', (await tok('Орк')).hidden === true);
    await p.click('.tb-hud [data-hud="up"]');
    await p.click('.tb-hud [data-hud="up"]');
    ok('высота ▲ ▲ — две клетки вверх', (await tok('Орк')).elev === 3, String((await tok('Орк')).elev));
    await p.click('.tb-hud [data-hud="down"]');
    ok('высота ▼', (await tok('Орк')).elev === 1.5);
    await p.fill('.tb-hud [data-hbar="hp"]', '-4');
    await p.press('.tb-hud [data-hbar="hp"]', 'Enter');
    await p.waitForTimeout(200);
    ok('хиты в меню: «−4» снимает 4', (await tok('Орк')).hp.v === 6, JSON.stringify((await tok('Орк')).hp));
    await p.click('.tb-hud [data-hud="conds"]');
    ok('состояния — сеткой значков', (await p.$$('.tb-hud [data-hcnd]')).length > 5);
    const cid = await p.$eval('.tb-hud [data-hcnd]', x => x.dataset.hcnd);
    await p.click(`.tb-hud [data-hcnd="${cid}"]`);
    ok(
      'состояние ставится щелчком',
      ((await tok('Орк')).conds || []).some(c => c.id === cid)
    );
    await p.click(`.tb-hud [data-hcnd="${cid}"]`);
    ok('повторный щелчок снимает', !((await tok('Орк')).conds || []).some(c => c.id === cid));
    await p.click('.tb-hud [data-hud="target"]');
    ok(
      '«Цель» отмечает токен целью',
      await dbg(() => VTT.Table._dbg().ts.tgts.includes(VTT.Table._dbg().sc.tokens.find(t => t.name === 'Орк').id))
    );
    await p.keyboard.press('Escape');
    ok('Esc закрывает меню', !(await p.$('.tb-hud')));
    await p.mouse.click(...(await tokAt('Гурпс')), { button: 'right' });
    await p.waitForTimeout(300);
    const hudT = await p.textContent('.tb-hud'),
      hudH = await p.$$eval('.tb-hud [title]', x => x.map(y => y.title).join(' | '));
    ok('у персонажа GURPS — ЕЖ и ЕУ', /ЕЖ/.test(hudT + hudH) && /ЕУ/.test(hudT + hudH), hudT.slice(0, 80) + ' / ' + hudH.slice(0, 120));
    ok('у персонажа GURPS — палитра маневров', !!(await p.$('.tb-hud [data-hud="man"]')));
    await p.click('.tb-hud [data-hud="man"]');
    await p.click('.tb-hud [data-hman="aim"]');
    ok('маневр ставится из меню', (await tok('Гурпс')).man === 'aim');
    await p.click('.tb-hud [data-hud="cfg"]');
    ok('«Настройки токена» — окно настроек токена', !!(await p.$('.tkc')) && !(await p.$('.tb-hud')));
    await p.mouse.click(...(await at(1300, 150)));
    // бой: ход назад, статисты
    await tab('combat');
    await p.click('[data-tcaddsel]').catch(() => {});
    await dbg(() => {
      const s = VTT.Table._dbg().sc;
      if (!s.combat.list.some(r => r.tid === s.tokens.find(t => t.name === 'Гурпс').id))
        s.combat.list.push({ tid: s.tokens.find(t => t.name === 'Гурпс').id, side: 'Игроки', acted: false });
    });
    await p.click('[data-ttab="combat"]').catch(() => {});
    await tab('combat');
    await p.evaluate(() => VTT.Table._dbg().ts.root.click());
    await p.click('[data-tcnext]');
    await p.click('[data-tcnext]');
    const act2 = await dbg(() => VTT.Table._dbg().sc.combat.active);
    await p.click('[data-tcprev]');
    const act1 = await dbg(() => VTT.Table._dbg().sc.combat.active);
    ok('«Ход назад» возвращает ход предыдущему', act1 && act1 !== act2);
    ok('скрытый участник помечен в трекере', !!(await p.$('[data-tchide].on')));
    await p.click('[data-tcend]');

    // ---------- сцены и окно игроков ----------
    await tab('scenes');
    await p.click('[data-tsnew]');
    await p.waitForTimeout(300);
    const [s1, s2] = await dbg(() => VTT.Table._dbg().store.scenes.map(s => s.id));
    await p.click(`[data-tscene="${s1}"]`);
    await p.waitForTimeout(300);
    const pl = await ctx.newPage();
    pl.on('pageerror', e => errs.push('PL ' + e.message));
    await pl.goto(BASE + '?player=1');
    await pl.waitForTimeout(1200);
    const plScene = () => pl.evaluate(() => (VTT.Table._dbg().sc || {}).id);
    ok('окно игроков следует за ведущим', (await plScene()) === s1);
    await p.click(`[data-tsvis="${s2}"]`);
    await p.waitForTimeout(600);
    ok('глаз: сцена открыта игрокам', await dbg(() => VTT.Table._dbg().store.scenes[1].plVis === true));
    ok('у игроков появился выбор сцены', await pl.$eval('[data-plscn]', s => s.options.length === 2).catch(() => false));
    await p.click(`[data-tspull="${s2}"]`);
    await p.waitForTimeout(900);
    ok('«Позвать всех сюда»: окно игроков на второй сцене', (await plScene()) === s2);
    ok('ведущий остался на своей сцене', (await dbg(() => VTT.Table._dbg().sc.id)) === s1);
    ok('в списке сцен отмечено, что видят игроки', /у игроков/.test(await p.textContent('[data-tpane="scenes"]')));
    // игроки сами выбирают открытую сцену: первую тоже открыть глазом
    ok('закрытую сцену игроки выбрать не могут', !(await pl.$('[data-plscn]')));
    await p.click(`[data-tsvis="${s1}"]`);
    await pl.waitForTimeout(900);
    await pl.selectOption('[data-plscn]', s1);
    await pl.waitForTimeout(700);
    ok('игроки сами перешли на открытую сцену', (await plScene()) === s1);
    await p.click(`[data-tspull="${s2}"]`);
    await pl.waitForTimeout(900);
    ok('«Позвать всех» снова переводит игроков', (await plScene()) === s2);
    await p.click(`[data-tsvis="${s2}"]`);
    await p.click('[data-tsfollow]');
    await pl.waitForTimeout(900);
    ok('«Следовать за мной»: игроки снова у ведущего', (await plScene()) === s1);

    // ---------- заметки на карте ----------
    await p.click('[data-ttool="note"]');
    await p.mouse.click(...(await at(500, 500)));
    await p.waitForTimeout(300);
    ok('щелчок инструментом «Заметки» ставит булавку и открывает карточку', !!(await p.$('.tb-pin')) && !!(await p.$('.tb-note')));
    await p.fill('.tb-note [data-tnf="title"]', 'Тайник');
    await p.fill('.tb-note [data-tnf="text"]', 'Под плитой — ключ');
    await p.click('.tb-note [data-tnx]');
    ok('заметка сохранена в сцене', await dbg(() => (VTT.Table._dbg().sc.notes || []).some(n => n.title === 'Тайник' && n.gm === true)));
    await p.click('.tb-pin');
    ok('щелчок по булавке открывает заметку', /Под плитой/.test(await p.inputValue('.tb-note [data-tnf="text"]')));
    await pl.waitForTimeout(700);
    ok('заметку «только ведущему» игроки не видят', !(await pl.$('.tb-pin')));
    await p.uncheck('.tb-note [data-tnf="gm"]');
    await p.click('.tb-note [data-tnx]');
    await pl.waitForTimeout(900);
    ok('открытую заметку видят игроки', !!(await pl.$('.tb-pin')));
    await pl.click('.tb-pin');
    ok('игроки читают заметку', /Под плитой/.test(await pl.textContent('.tb-note')));
    await pl.close();
    await p.click('[data-ttool="select"]');

    // ---------- музыка: плейлист и дорожка ----------
    await tab('music');
    await p.click('[data-tpane="music"] [data-sk="newlist"]');
    await p.waitForTimeout(200);
    ok('плейлист создан', /Плейлист 1/.test(await p.inputValue('[data-tpane="music"] [data-sv="lname"]')));
    const lid = await p.getAttribute('[data-tpane="music"] [data-sv="lname"]', 'data-id');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(`[data-tpane="music"] [data-sk="ladd"][data-id="${lid}"]`)]);
    await fc.setFiles(FIX);
    await p.waitForTimeout(700);
    ok('дорожка добавлена в плейлист', (await p.$$('[data-tpane="music"] .snd-trs li [data-sk="ltrdel"]')).length === 1);
    await p.click(`[data-tpane="music"] [data-sk="lplay"][data-id="${lid}"]`);
    await p.waitForTimeout(700);
    ok('плейлист играет', await dbg(() => VTT.Sound.state().music.list !== ''));
    await p.fill('[data-tpane="music"] [data-sv="ch"][data-id2="music"]', '0.3').catch(() => {});
    await p.evaluate(() => {
      const r = document.querySelector('[data-tpane="music"] [data-sv="ch"][data-id2="music"]');
      r.value = '0.3';
      r.dispatchEvent(new Event('input', { bubbles: true }));
    });
    ok('громкость «Музыка» отдельно', (await dbg(() => VTT.Sound.state().ch.music)) === 0.3);
    await p
      .click('[data-tpane="music"] [data-sk="lstop"]')
      .catch(() => p.click(`[data-tpane="music"] [data-sk="lplay"][data-id="${lid}"]`));
    ok('музыка остановлена', await dbg(() => !VTT.Sound.state().music.playing));

    // ---------- 1920: раскладка ----------
    await p.setViewportSize({ width: 1920, height: 1080 });
    await p.waitForTimeout(400);
    await p.mouse.click(...(await tokAt('Гурпс')));
    await p.waitForTimeout(400);
    L = await layout();
    ok(
      '1920: страница не прокручена, стол до низа окна',
      L.st === 0 && L.sh <= L.ih + 1 && Math.abs(L.tbBottom - L.ih) <= 1,
      JSON.stringify(L)
    );
    ok('1920: верхние кнопки и инструменты ничем не закрыты', !L.covered.length, L.covered.join(','));
    // уход со стола: страница снова листается
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(600);
    ok('вне стола прокрутка страницы не заперта', await p.evaluate(() => !document.body.classList.contains('tb-on')));
  } catch (e) {
    errs.push('THROW ' + e.message.split('\n').slice(0, 3).join(' '));
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
