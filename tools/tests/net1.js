// Сетевая игра (net-main.js, app/net.js) на двух копиях приложения из исходников, у каждой свои данные:
// ведущий запускает игру с паролем, игрок подключается, выбирает персонажа, правки листа идут в обе стороны,
// чат общий, стол приходит в окно игроков, картинки подтягиваются с сервера ведущего, отключение и пароль.
// Запуск: node tools/tests/net1.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30991;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 8000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      try {
        if (await f()) return true;
      } catch (e) {
        /* еще нет */
      }
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  };
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    // у ведущего: два персонажа и картинка
    // имя файла — хеш содержимого, как у приложения: игрок сверяет скачанное с именем
    const imgB = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const img = require('crypto').createHash('sha1').update(imgB).digest('hex').slice(0, 20) + '.png';
    fs.mkdirSync(path.join(udH, 'images'), { recursive: true });
    fs.writeFileSync(path.join(udH, 'images', img), imgB);
    await h.evaluate(async () => {
      await api.charSave({
        id: 'n-hero',
        name: 'Герой',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'all', who: [] },
      });
      await api.charSave({
        id: 'n-mage',
        name: 'Маг',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'all', who: [] },
      });
    });
    const st = await h.evaluate(p => api.netHostStart({ port: p, pw: 'секрет', name: 'Мастер' }), PORT);
    ok('ведущий: сервер запущен, адреса локальной сети есть', st.on && st.port === PORT && Array.isArray(st.lan), JSON.stringify(st.lan));
    // неверный пароль
    const bad = await p.evaluate(
      p =>
        api.netConnect({ url: '127.0.0.1:' + p, pw: 'не тот', name: 'Вася' }).then(
          () => 'ok',
          e => e.message
        ),
      PORT
    );
    ok('неверный пароль — отказ', /Неверный пароль/.test(bad), bad);
    await new Promise(r => setTimeout(r, 2500));
    ok('после отказа приложение не переподключается само', !(await p.evaluate(() => api.netStatus())).client.on);
    // подключение: адрес без схемы и порта по умолчанию не нужен — указан явно
    const cs = await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: 'секрет', name: 'Вася' }), PORT);
    ok(
      'игрок подключился, видит ведущего и персонажей',
      cs.on && cs.gm === 'Мастер' && cs.chars.length === 2,
      JSON.stringify(cs.chars.map(c => c.name))
    );
    ok('ведущий видит игрока', await wait(async () => (await h.evaluate(() => api.netStatus())).host.players.some(x => x.name === 'Вася')));
    // выбор персонажа: копия у игрока с адресом ведущего, лист открывается сам
    await p.evaluate(() => api.netPick('n-hero'));
    ok('персонаж пришел игроку и помечен адресом ведущего', await wait(() => fs.existsSync(path.join(udP, 'characters', 'n-hero.json'))));
    const pc = JSON.parse(fs.readFileSync(path.join(udP, 'characters', 'n-hero.json'), 'utf8'));
    ok('копия игрока: netHost = адрес ведущего', /^http:\/\/127\.0\.0\.1:30991$/.test(pc.netHost), pc.netHost);
    ok(
      'у игрока открылся лист персонажа',
      await wait(() => p.evaluate(() => VTT.state.view === 'char' && VTT.state.char && VTT.state.char.id === 'n-hero'))
    );
    // второй игрок не может взять того же персонажа — проверяется списком: персонаж помечен занятым
    const st2 = await h.evaluate(() => api.netStatus());
    ok(
      'ведущий видит выбор игрока',
      st2.host.players.some(x => x.charName === 'Герой')
    );
    // правка игрока → у ведущего
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.name = 'Герой (правка игрока)';
      await api.charSave(c);
    });
    ok(
      'правка игрока сохранилась у ведущего (без пометки адреса)',
      await wait(() => {
        const j = JSON.parse(fs.readFileSync(path.join(udH, 'characters', 'n-hero.json'), 'utf8'));
        return j.name === 'Герой (правка игрока)' && !j.netHost;
      })
    );
    // игрок не может поменять чужого персонажа: подмена id — у ведущего без изменений
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      await api.charSave({ ...c, id: 'n-mage', name: 'Взлом' });
    });
    await new Promise(r => setTimeout(r, 800));
    ok('чужого персонажа игрок не меняет', JSON.parse(fs.readFileSync(path.join(udH, 'characters', 'n-mage.json'), 'utf8')).name === 'Маг');
    // правка ведущего → у игрока, открытый лист перечитывается
    await h.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.name = 'Герой (правка ведущего)';
      await api.charSave(c);
    });
    ok(
      'правка ведущего пришла игроку',
      await wait(() => JSON.parse(fs.readFileSync(path.join(udP, 'characters', 'n-hero.json'), 'utf8')).name === 'Герой (правка ведущего)')
    );
    ok(
      'открытый лист у игрока перечитан',
      await wait(() => p.evaluate(() => VTT.state.char && VTT.state.char.name === 'Герой (правка ведущего)'))
    );
    // чат в обе стороны; скрытый бросок ведущего игроку не уходит
    await p.evaluate(() => VTT.Chat.add({ who: 'Вася', text: 'привет от игрока', kind: 'say' }));
    ok('чат: сообщение игрока у ведущего', await wait(() => h.evaluate(() => VTT.Chat.msgs.some(m => m.text === 'привет от игрока'))));
    await h.evaluate(() => VTT.Chat.add({ who: 'Мастер', text: 'привет от ведущего', kind: 'say' }));
    await h.evaluate(() => VTT.Chat.add({ who: 'Мастер', text: 'тайный бросок', kind: 'say', vis: 'gm' }));
    ok('чат: сообщение ведущего у игрока', await wait(() => p.evaluate(() => VTT.Chat.msgs.some(m => m.text === 'привет от ведущего'))));
    await new Promise(r => setTimeout(r, 600));
    ok('чат: скрытый бросок ведущего игроку не ушел', !(await p.evaluate(() => VTT.Chat.msgs.some(m => m.text === 'тайный бросок'))));
    // скрытый бросок ведущего: у игрока «??? скрыто» без чисел; «Открыть всем» — результат
    await h.evaluate(() => VTT.Chat.add({ id: 'hidroll1', kind: 'roll', who: 'Мастер', title: 'Тайна', total: 17, vis: 'gm' }));
    ok(
      'чат: скрытый бросок ведущего у игрока — без чисел',
      await wait(() => p.evaluate(() => VTT.Chat.msgs.some(m => m.id === 'hidroll1' && m.hidden && m.total === undefined)))
    );
    await h.evaluate(() => VTT.Chat.reveal('hidroll1'));
    ok(
      'чат: «Открыть всем» — у игрока результат',
      await wait(() => p.evaluate(() => VTT.Chat.msgs.some(m => m.id === 'hidroll1' && !m.hidden && String(m.total) === '17')))
    );
    // стол: состояние ведущего → окно игроков у игрока
    await h.evaluate(() =>
      api.tablePush({ scene: { id: 's1', name: 'Сцена сети', tokens: [] }, big: {}, chars: {}, pscenes: [], lead: 's1' })
    );
    ok(
      'стол: главное окно игрока само перешло на «Стол», отдельное окно не открылось',
      (await wait(() => p.evaluate(() => VTT.state.view === 'table'))) &&
        (await pl.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) === 1
    );
    // картинка с сервера ведущего: у игрока ее нет, протокол берет у ведущего и сохраняет
    const got = await p.evaluate(
      n =>
        new Promise(r => {
          const i = new Image();
          i.onload = () => r(200);
          i.onerror = () => r(404);
          i.src = 'vttimg://i/' + n;
        }),
      img
    );
    ok('картинка пришла с сервера ведущего', got === 200 && fs.existsSync(path.join(udP, 'images', img)), String(got));
    // версии: у ведущего и у игрока одна и та же версия персонажа
    const hj = () => JSON.parse(fs.readFileSync(path.join(udH, 'characters', 'n-hero.json'), 'utf8')),
      pj = () => JSON.parse(fs.readFileSync(path.join(udP, 'characters', 'n-hero.json'), 'utf8'));
    ok(
      'версия персонажа у ведущего и игрока совпадает',
      await wait(() => hj().rev > 0 && pj().rev === hj().rev),
      `${hj().rev} / ${pj().rev}`
    );
    // запрет правки листа: правка игрока не принимается, у игрока — версия ведущего
    await h.evaluate(() => api.netPerms('c:n-hero', { sheet: false }));
    ok('игрок видит свои разрешения', await wait(async () => (await p.evaluate(() => api.netStatus())).client.perms.sheet === false));
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.name = 'Запрещенная правка';
      await api.charSave(c);
    });
    await new Promise(r => setTimeout(r, 900));
    ok(
      'запрет листа: у ведущего без изменений, у игрока откат',
      hj().name === 'Герой (правка ведущего)' && pj().name === 'Герой (правка ведущего)',
      pj().name
    );
    await h.evaluate(() => api.netPerms('c:n-hero', null));
    // партия: игрок вступает сам, кладет и берет общий лут, передает вещь другому персонажу
    await h.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.data.equip = [
        { name: 'Веревка', qty: 3 },
        { name: 'Факел', qty: 1 },
      ];
      await api.charSave(c);
      await VTT.Party.load();
      VTT.Party.of('').members.push('n-mage');
      await VTT.Party.save();
    });
    await wait(() => (pj().data.equip || []).length === 2);
    const jr = await p.evaluate(() => api.netReq({ op: 'join' }).then(String, e => 'ERR ' + e.message));
    ok(
      'игрок вступил в партию',
      await wait(async () => (await p.evaluate(() => api.netStatus())).client.party.members.some(m => m.id === 'n-hero')),
      jr
    );
    const put = await p.evaluate(() => api.netReq({ op: 'put', idx: 0, name: 'Веревка', n: 2 }).then(String, e => 'ERR ' + e.message));
    ok(
      'положил 2 веревки в общий инвентарь',
      await wait(async () => {
        const P = (await p.evaluate(() => api.netStatus())).client.party;
        return P.stash.some(x => x.name === 'Веревка' && x.qty === 2) && hj().data.equip.find(x => x.name === 'Веревка').qty === 1;
      }),
      put
    );
    ok('у игрока в листе осталась 1 веревка', await wait(() => (pj().data.equip.find(x => x.name === 'Веревка') || {}).qty === 1));
    const take = await p.evaluate(() => api.netReq({ op: 'take', k: 0, name: 'Веревка', n: 1 }).then(String, e => 'ERR ' + e.message));
    ok(
      'взял 1 веревку из общего',
      await wait(async () => {
        const P = (await p.evaluate(() => api.netStatus())).client.party;
        return (
          P.stash.some(x => x.name === 'Веревка' && x.qty === 1) &&
          hj()
            .data.equip.filter(x => x.name === 'Веревка')
            .reduce((a, x) => a + x.qty, 0) === 2
        );
      }),
      take
    );
    // окно партии у токена партии на столе игрока: состав, общий инвентарь, «Взять» кнопкой
    const pop = await p.evaluate(async () => {
      const okp = await VTT.Net.partyPop({ x: 400, y: 300 });
      await new Promise(r => setTimeout(r, 400));
      const b = document.querySelector('.netp-pop');
      return { okp, text: b ? b.innerText : '', take: !!(b && b.querySelector('[data-nettake]')) };
    });
    ok(
      'окно партии у игрока: состав и общий лут',
      pop.okp && /Веревка/.test(pop.text) && pop.take,
      pop.text.slice(0, 160).replace(/\n/g, ' / ')
    );
    if (pop.take) {
      await p.click('.netp-pop [data-nettake]');
      ok(
        '«Взять» в окне партии забирает вещь',
        await wait(async () => !(await p.evaluate(() => api.netStatus())).client.party.stash.some(x => x.name === 'Веревка'))
      );
      await p.keyboard.press('Escape');
    }
    // база партии (camp-base.js): игрок видит ее в окне партии, цены и замыслы ему не уходят
    await h.evaluate(async () => {
      const r = { cost: 77123, days: 3, left: 2, lvl: 0 };
      VTT.Party.of('').base = {
        name: 'Застава',
        kind: 'Крепость',
        show: true,
        rooms: [
          { ...r, id: 'b1', name: 'Кузница', st: 'work' },
          { ...r, id: 'b2', name: 'Тайный ход', st: 'plan' },
        ],
        jobs: [{ id: 'j1', who: 'n-hero', what: 'Чинит доспех', st: 'work', days: 3, left: 2 }],
      };
      await VTT.Party.save();
    });
    let bt = '',
      bs = '';
    ok(
      'база партии видна игроку без цен и замыслов',
      await wait(async () => {
        bs = JSON.stringify((await p.evaluate(() => api.netStatus())).client.party.base || null);
        bt = await p.evaluate(async () => {
          await VTT.Net.partyPop({ x: 400, y: 300 });
          return (document.querySelector('.netp-pop') || {}).innerText || '';
        });
        return /Застава/i.test(bt) && /Кузница/.test(bt) && /Чинит доспех/.test(bt) && !/77123|Тайный/.test(bs + bt);
      }),
      bs
    );
    await p.keyboard.press('Escape');
    const fi = await p.evaluate(async () => (await api.charLoad('n-hero')).data.equip.findIndex(x => x.name === 'Факел'));
    const gv = await p.evaluate(
      i => api.netReq({ op: 'give', to: 'n-mage', idx: i, name: 'Факел', n: 1 }).then(String, e => 'ERR ' + e.message),
      fi
    );
    ok(
      'передал факел Магу (участнику партии)',
      await wait(() => {
        const m = JSON.parse(fs.readFileSync(path.join(udH, 'characters', 'n-mage.json'), 'utf8'));
        return (m.data.equip || []).some(x => x.name === 'Факел') && !hj().data.equip.some(x => x.name === 'Факел');
      }),
      gv
    );
    const far = await p.evaluate(() =>
      api.netReq({ op: 'give', to: 'нет-такого', idx: 0, name: 'Веревка', n: 1 }).then(String, e => 'ERR ' + e.message)
    );
    ok('передать постороннему нельзя', /^ERR/.test(far), far);
    await h.evaluate(() => api.netPerms('', { loot: false }));
    const nol = await p.evaluate(() => api.netReq({ op: 'take', k: 0, name: 'Веревка', n: 1 }).then(String, e => 'ERR ' + e.message));
    ok('без разрешения общий инвентарь закрыт', /не разрешил/.test(nol), nol);
    await h.evaluate(() => api.netPerms('', { loot: true }));
    ok('в чате запись о передаче', await wait(() => p.evaluate(() => VTT.Chat.msgs.some(m => /Факел/.test(m.text || '')))));
    // журнал партии у игрока рисуется
    await p.evaluate(() => VTT.go('net'));
    ok(
      'журнал партии на экране игрока',
      await wait(() =>
        p.evaluate(() => /Журнал партии/.test(document.body.textContent) && !!document.querySelector('[data-netgto="n-mage"]'))
      )
    );
    // обрыв связи: игрок переподключается сам, тот же персонаж; правка без связи уходит ведущему после восстановления
    // перед обрывом версии должны совпасть: иначе правка без связи законно уступит более новой версии ведущего
    // лист, записанный по запросу игрока, уходит ему сразу и раньше ответа (net-main.js charSaved, net:reply), а не через паузу
    ok(
      'после передачи версия у игрока сразу та же, что у ведущего',
      await wait(() => pj().rev === hj().rev, 1000),
      `${hj().rev} / ${pj().rev}`
    );
    await wait(() => pj().rev === hj().rev, 15000);
    await h.evaluate(() => api.netDrop());
    ok('обрыв связи замечен', await wait(async () => !(await p.evaluate(() => api.netStatus())).client.live, 5000));
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.name = 'Правка без связи';
      await api.charSave(c);
    });
    ok(
      'переподключился сам, персонаж тот же',
      await wait(async () => {
        const c = (await p.evaluate(() => api.netStatus())).client;
        return c.live && c.charId === 'n-hero';
      }, 15000)
    );
    ok('правка без связи дошла до ведущего', await wait(() => hj().name === 'Правка без связи', 8000), hj().name);
    ok('версии снова совпадают', await wait(() => pj().rev === hj().rev), `${hj().rev} / ${pj().rev}`);
    // связь рвется, когда правка уже принята ведущим, но подтверждение не дошло: после переподключения она не считается потерянной
    await p.evaluate(() => ((window.__lost = 0), api.onNet(e => e.type === 'char' && e.lost && window.__lost++)));
    await h.evaluate(() => api.netDrop('noack'));
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.name = 'Правка в пути';
      await api.charSave(c);
    });
    ok('правка в пути дошла до ведущего', await wait(() => hj().name === 'Правка в пути', 8000), hj().name);
    ok(
      'после обрыва без подтверждения — снова в игре, правка цела, версии совпадают',
      await wait(async () => {
        const c = (await p.evaluate(() => api.netStatus())).client;
        return c.live && c.charId === 'n-hero' && !c.unsent && pj().name === 'Правка в пути' && pj().rev === hj().rev;
      }, 15000),
      `${hj().rev} / ${pj().rev}`
    );
    ok('и она не объявлена потерянной', (await p.evaluate(() => window.__lost)) === 0);
    // второй игрок (соединение напрямую, без приложения): версия, одинаковое имя, занятый персонаж
    const { WebSocket } = require('ws');
    const raw = hello =>
      new Promise(res => {
        const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/vtt'),
          got = [];
        ws.on('open', () => ws.send(JSON.stringify(hello)));
        ws.on('message', d => {
          const m = JSON.parse(String(d));
          got.push(m);
          if (m.t === 'welcome') ws.send(JSON.stringify({ t: 'pick', id: 'n-hero' }));
          if (m.t === 'err') res({ ws, got });
        });
        ws.on('error', () => res({ ws, got }));
        setTimeout(() => res({ ws, got }), 4000);
      });
    // стол по сети — без скрытого: скрытый токен, его лист и картинка, заметка ведущего, встречи, тайная дверь
    await h.evaluate(() =>
      api.tablePush({
        scene: {
          id: 's2',
          name: 'Засада',
          tokens: [
            { id: 'tv', name: 'Видимый', img: '7' },
            { id: 'th', name: 'Засада', hidden: true, charId: 'n-mage', img: '8' },
            { id: 'ts', name: 'Тайный', side: 'secret' },
          ],
          notes: [
            { id: 'n1', title: 'Всем' },
            { id: 'n2', title: 'Тайник', gm: true },
          ],
          walls: [{ x1: 0, y1: 0, x2: 10, y2: 0, door: true, secret: true }],
          encs: [{ id: 'e1', name: 'Орки' }],
        },
        big: { 7: 'x'.repeat(5000), 8: 'y'.repeat(5000) },
        chars: { 'n-mage': { id: 'n-mage', name: 'Маг', data: { secret: 1 } } },
        pscenes: [],
        lead: 's2',
      })
    );
    const tab = await new Promise(res => {
      const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/vtt');
      ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 2, pw: 'секрет', name: 'Смотрящий', key: 'k4' })));
      ws.on('message', d => {
        const m = JSON.parse(String(d));
        if (m.t === 'table') (ws.close(), res(m.d));
      });
      setTimeout(() => (ws.close(), res(null)), 4000);
    });
    const ts = (tab && tab.scene) || {};
    ok(
      'стол по сети: скрытого токена и его листа нет',
      tab && ts.tokens.length === 2 && !ts.tokens.some(t => t.id === 'th') && !tab.chars['n-mage'],
      JSON.stringify(ts.tokens)
    );
    ok(
      'стол по сети: картинка скрытого токена не ушла, видимого — ушла',
      tab && tab.big['7'] && !tab.big['8'],
      Object.keys((tab && tab.big) || {}).join()
    );
    ok('стол по сети: имя тайного токена скрыто', tab && (ts.tokens.find(t => t.id === 'ts') || {}).name === '?');
    ok(
      'стол по сети: без заметок ведущего, встреч и тайной двери',
      tab && ts.notes.length === 1 && !ts.encs && !ts.walls[0].door && !ts.walls[0].secret,
      JSON.stringify({ n: ts.notes, w: ts.walls, e: ts.encs })
    );
    // страница в браузере (заголовок Origin) к серверу ведущего не подключается
    const fromWeb = await new Promise(res => {
      const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/vtt', { headers: { origin: 'https://example.invalid' } });
      ws.on('open', () => (ws.close(), res('open')));
      ws.on('error', () => res('refused'));
      setTimeout(() => res('timeout'), 4000);
    });
    ok('страница из браузера не подключается', fromWeb === 'refused', fromWeb);
    // персонажа не из этой игры (выдуманный номер) не выбрать
    const alien = await new Promise(res => {
      const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/vtt');
      ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 2, pw: 'секрет', name: 'Чужак', key: 'k3' })));
      ws.on('message', d => {
        const m = JSON.parse(String(d));
        if (m.t === 'welcome') ws.send(JSON.stringify({ t: 'pick', id: '..\\main' }));
        if (m.t === 'err') (ws.close(), res(m));
      });
      setTimeout(() => (ws.close(), res({})), 4000);
    });
    ok(
      'чужой номер персонажа — отказ с пометкой выбора',
      /не найден/.test(alien.text || '') && alien.pick === '..\\main',
      JSON.stringify(alien)
    );
    // игрок не меняет кампанию своего персонажа; запись без изменений не поднимает версию
    await h.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.campId = 'k-host';
      c.campaign = 'Кампания ведущего';
      await api.charSave(c);
    });
    await wait(() => pj().campId === 'k-host');
    const r0 = hj().rev;
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.campId = 'k-player';
      c.campaign = 'Чужая';
      c.name = 'Правка с кампанией';
      await api.charSave(c);
    });
    ok('правка игрока принята', await wait(() => hj().name === 'Правка с кампанией'), hj().name);
    ok('а кампания осталась ведущего', hj().campId === 'k-host' && hj().campaign === 'Кампания ведущего', hj().campId);
    const r1 = hj().rev;
    await h.evaluate(async () => api.charSave(await api.charLoad('n-hero')));
    await new Promise(r => setTimeout(r, 800));
    ok('сохранение без изменений не поднимает версию', hj().rev === r1 && r1 === r0 + 1, `${r0} → ${r1} → ${hj().rev}`);
    const old = await raw({ t: 'hello', v: 99, pw: 'секрет', name: 'Старый' });
    ok('другая версия приложения — понятный отказ', /верси/i.test((old.got.find(m => m.t === 'err') || {}).text || ''));
    old.ws.close();
    const twin = await raw({ t: 'hello', v: 2, pw: 'секрет', name: 'Вася', key: 'другой' });
    ok('второй игрок с тем же именем получает свое имя', (twin.got.find(m => m.t === 'welcome') || {}).name === 'Вася (2)');
    ok('занятого персонажа второй игрок не получает', /уже взял/.test((twin.got.find(m => m.t === 'err') || {}).text || ''));
    twin.ws.close();
    // пять неверных паролей подряд — минута отказа с этого адреса (и верный пароль не проходит)
    for (let i = 0; i < 5; i++) (await raw({ t: 'hello', v: 2, pw: 'мимо' + i, name: 'Подбор' })).ws.close();
    const lock = await raw({ t: 'hello', v: 2, pw: 'секрет', name: 'Подбор' });
    ok('подбор пароля останавливается', /Слишком много/.test((lock.got.find(m => m.t === 'err') || {}).text || ''));
    lock.ws.close();
    // цвет и ник: у игрока свой цвет из палитры, не как у ведущего; смена ника и цвета в игре; ник ведущего не занять;
    // метка на карте доходит до ведущего с ником и цветом; запись чата игрока — с его цветом
    const pal = ['#2fb8ff', '#34d6c8', '#5b8cff', '#8f7bff', '#4be08a', '#7fd3ff', '#b9a7ff', '#2ee6e6', '#9fb6c8', '#e6f2ff'];
    const hs0 = (await h.evaluate(() => api.netStatus())).host,
      me0 = hs0.players.find(x => x.name === 'Вася');
    ok(
      'цвет: у игрока цвет из палитры, не как у ведущего',
      me0 && pal.includes(me0.color) && me0.color !== hs0.color,
      me0 && me0.color + ' / ' + hs0.color
    );
    await p.evaluate(() => api.netMe({ name: 'Василий', color: '#8f7bff' }));
    ok(
      'смена ника и цвета в игре видна ведущему и игроку',
      await wait(async () => {
        const H = (await h.evaluate(() => api.netStatus())).host,
          C = (await p.evaluate(() => api.netStatus())).client;
        return H.players.some(x => x.name === 'Василий' && x.color === '#8f7bff') && C.name === 'Василий' && C.color === '#8f7bff';
      })
    );
    await p.evaluate(() => api.netMe({ name: 'Мастер' }));
    ok('ник ведущего занять нельзя', await wait(async () => (await p.evaluate(() => api.netStatus())).client.name === 'Мастер (2)'));
    // цвет — любой из палитры (игрок выбирает сам); не цвет — не принимается, остается прежний
    await p.evaluate(() => api.netMe({ name: 'Вася', color: '#c0392b' }));
    ok(
      'свой цвет из палитры принимается (любой)',
      await wait(async () => {
        const C = (await p.evaluate(() => api.netStatus())).client;
        return C.name === 'Вася' && C.color === '#c0392b';
      })
    );
    await p.evaluate(() => api.netMe({ name: 'Вася', color: 'red' }));
    await new Promise(r => setTimeout(r, 800));
    ok('не цвет не принимается — остается прежний', (await p.evaluate(() => api.netStatus())).client.color === '#c0392b');
    await p.evaluate(() => api.netMe({ name: 'Вася', color: '#8f7bff' }));
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.color === '#8f7bff');
    await h.evaluate(
      () => (
        (window.__mk = []),
        (window.__chc = []),
        api.onNet(e => (e.type === 'mark' && window.__mk.push(e.m), e.type === 'chat' && window.__chc.push(e.m)))
      )
    );
    await p.evaluate(() => api.netMark({ x: 140, y: 210, sid: 'sc-1' }));
    ok(
      'метка игрока пришла ведущему с ником и цветом',
      await wait(() =>
        h.evaluate(() =>
          window.__mk.some(m => m.x === 140 && m.y === 210 && m.sid === 'sc-1' && m.name === 'Вася' && m.color === '#8f7bff')
        )
      )
    );
    await p.evaluate(() => api.netChat({ id: 'col-1', t: Date.now(), kind: 'text', who: 'Герой', text: 'цвет' }));
    ok(
      'запись чата игрока — с его цветом',
      await wait(() => h.evaluate(() => window.__chc.some(m => m.id === 'col-1' && m.netColor === '#8f7bff')))
    );
    // игрок отпускает персонажа и берет другого
    await p.evaluate(() => api.netPick(''));
    ok(
      'игрок отпустил персонажа',
      await wait(async () => {
        const c = (await p.evaluate(() => api.netStatus())).client,
          hp = (await h.evaluate(() => api.netStatus())).host.players;
        return !c.charId && hp.every(x => !x.charId);
      })
    );
    await p.evaluate(() => api.netPick('n-mage'));
    ok('и взял другого', await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'n-mage'));
    // отключение игрока ведущим
    const pid = (await h.evaluate(() => api.netStatus())).host.players[0].id;
    await h.evaluate(id => api.netKick(id), pid);
    ok('ведущий отключил игрока', await wait(async () => !(await p.evaluate(() => api.netStatus())).client.on));
    // конец игры
    const end = await h.evaluate(() => api.netHostStop());
    ok('ведущий закончил игру', !end.on);
    // лор и хроника кампании для игроков: без «только ведущему», закрытых секретов, заметок ведущего; галочки ведущего;
    // правки игрока вне игры уходят ведущему, а при встречной правке ведущего версия игрока остается в истории версий
    await h.evaluate(async () => {
      const db = (await VTT.Parts.load('lore', 'books')) || { books: [] };
      db.books = db.books.filter(b => b.id !== 'camp-t');
      db.books.push({
        id: 'camp-t',
        name: 'Тест-кампания',
        kind: 'campaign',
        desc: '',
        cats: ['Места'],
        pages: [
          {
            id: 'p1',
            title: 'Открытая',
            cat: 'Места',
            html: '<p>видно</p><div data-secret="s1"></div><div data-secret="s2"></div>',
            tags: [],
            img: '',
            gm: false,
            secrets: { s1: { html: '<p>ТАЙНА1</p>', open: false }, s2: { html: '<p>открытый секрет</p>', open: true } },
          },
          { id: 'p2', title: 'ТАЙНА2', cat: 'Места', html: '<p>ТАЙНА2</p>', tags: [], img: '', gm: true },
        ],
        chron: {
          npcs: [
            { id: 'n1', name: 'Открытый НИП', role: 'страж', gm: false, notes: 'ТАЙНА3', bio: 'био', looks: [], reveal: { bio: false } },
            { id: 'n2', name: 'ТАЙНА4', gm: true, looks: [] },
          ],
          events: [
            { id: 'e1', title: 'Событие', text: '', gm: false, refs: ['n:n1', 'n:n2'] },
            { id: 'e2', title: 'ТАЙНА5', gm: true, refs: [] },
          ],
          sess: [{ id: 'ss1', n: 1, title: 'Сессия 1', html: '<p>итоги</p>', gm: 'ТАЙНА6', status: 'played' }],
          threads: [{ id: 't1', title: 'ТАЙНА7' }],
          rels: [{ id: 'r1', a: 'n:n1', b: 'n:n2', type: 'ally', label: 'ТАЙНА8' }],
        },
      });
      await VTT.Parts.save('lore', 'books', db);
      const c = await api.charLoad('n-hero');
      await api.charSave({ ...c, campId: 'camp-t', campaign: 'Тест-кампания' });
    });
    await h.evaluate(p => api.netHostStart({ port: p, pw: 'секрет', name: 'Мастер', campId: 'camp-t', campName: 'Тест-кампания' }), PORT);
    await h.evaluate(() => VTT.go('net'));
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: 'секрет', name: 'Вася' }), PORT);
    await p.evaluate(() => api.netPick('n-hero'));
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'n-hero');
    const pBook = async () =>
      p.evaluate(async () => ((await VTT.Parts.load('lore', 'books')) || { books: [] }).books.find(b => b.id === 'camp-t') || null);
    ok('лор и хроника кампании пришли игроку и сохранились у него', await wait(async () => !!(await pBook()), 12000));
    const pb = (await pBook()) || {},
      pbj = JSON.stringify(pb);
    ok('у игрока — копия от ведущего', pb.net && pb.net.gm === 'Мастер', JSON.stringify(pb.net));
    ok(
      'страницы: открытая есть, с открытым секретом; скрытой и закрытого секрета нет',
      (pb.pages || []).length === 1 && /видно/.test(pb.pages[0].html) && /открытый секрет/.test(pb.pages[0].html),
      JSON.stringify((pb.pages || []).map(x => x.title))
    );
    ok(
      'ничего «только ведущему» у игрока нет (страницы, НИП, события, заметки, доска, связи со скрытым)',
      !/ТАЙНА/.test(pbj),
      (pbj.match(/.{30}ТАЙНА.{10}/) || [''])[0]
    );
    ok(
      'хроника: открытый НИП без скрытых полей, событие со ссылками только на видимое, сессия без заметок ведущего',
      pb.chron &&
        pb.chron.npcs.length === 1 &&
        pb.chron.npcs[0].bio === '' &&
        pb.chron.events.length === 1 &&
        pb.chron.events[0].refs.join() === 'n:n1' &&
        pb.chron.sess[0].title === 'Сессия 1' &&
        !('gm' in pb.chron.sess[0]),
      JSON.stringify(pb.chron && pb.chron.events)
    );
    // ведущий снимает галочку «Страницы лора» — у игрока страниц больше нет
    await h.evaluate(() => {
      const d = document.querySelector('details.net-more:has([data-netshare])');
      if (d) d.open = true;
      const cb = document.querySelector('[data-netshare="lore"]');
      cb.checked = false;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok(
      'галочка ведущего: страницы лора у игрока убраны, хроника осталась',
      await wait(async () => {
        const b = await pBook();
        return b && b.pages.length === 0 && b.chron && b.chron.npcs.length === 1;
      }, 12000)
    );
    // правка игрока вне игры уходит ведущему при подключении
    await p.evaluate(() => api.netLeave());
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      await api.charSave({ ...c, name: 'Герой-офлайн' });
    });
    const dirty = JSON.parse(fs.readFileSync(path.join(udP, 'characters', 'n-hero.json'), 'utf8'));
    ok('правка вне игры помечена «не у ведущего»', dirty.netDirty === true);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: 'секрет', name: 'Вася' }), PORT);
    await p.evaluate(() => api.netPick('n-hero'));
    ok(
      'правка вне игры пришла ведущему при подключении',
      await wait(async () => (await h.evaluate(() => api.charLoad('n-hero'))).name === 'Герой-офлайн')
    );
    ok(
      'после подтверждения копия игрока чистая',
      await wait(() => !JSON.parse(fs.readFileSync(path.join(udP, 'characters', 'n-hero.json'), 'utf8')).netDirty)
    );
    // встречная правка: игрок и ведущий меняли персонажа вне игры — остается версия ведущего, версия игрока в истории у обоих
    await p.evaluate(() => api.netLeave());
    await p.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      await api.charSave({ ...c, name: 'Офлайн-2' });
    });
    await h.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      await api.charSave({ ...c, name: 'Ведущий-2' });
    });
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: 'секрет', name: 'Вася' }), PORT);
    await p.evaluate(() => api.netPick('n-hero'));
    ok(
      'встречная правка: у обоих версия ведущего',
      await wait(
        async () =>
          (await p.evaluate(() => api.charLoad('n-hero'))).name === 'Ведущий-2' &&
          (await h.evaluate(() => api.charLoad('n-hero'))).name === 'Ведущий-2'
      )
    );
    const histName = async (w, ud) => w.evaluate(() => api.histGet('n-hero')).then(L => (L || []).map(x => JSON.parse(x.j).name));
    ok(
      'версия игрока — в истории версий у ведущего и у игрока',
      await wait(async () => (await histName(h)).includes('Офлайн-2') && (await histName(p)).includes('Офлайн-2')),
      JSON.stringify(await histName(h))
    );
    // стол игрока в приложении (как в Foundry: тот же стол, права игрока): сцена ведущего без скрытого, свой токен двигается
    // и поворачивается, урон по чужой цели — по разрешению «Урон по целям», «Закончить ход» передает ход
    await h.evaluate(async () => {
      VTT.go('table');
      await new Promise(r => setTimeout(r, 1500));
      const D = VTT.Table._dbg(),
        sc = D.sc;
      // токены — по клеткам сетки сцены (ведущий ставит ход в клетку)
      const g = sc.grid.size;
      sc.tokens.push(
        { id: 'tp-hero', name: 'Герой', charId: 'n-hero', x: g * 2, y: g * 2, size: 1 },
        // «Числа видят все»: без этой отметки хитов врага игрок не получает (аудит 5, п. 2), а проверка правит их у игрока
        { id: 'tp-orc', name: 'Орк', x: g * 6, y: g * 2, size: 1, hp: { v: 20, max: 20 }, barNums: 'all' },
        { id: 'tp-hid', name: 'Засада', x: g * 8, y: g * 4, size: 1, hidden: true }
      );
      sc.combat = {
        on: true,
        round: 1,
        list: [
          { tid: 'tp-hero', init: 12 },
          { tid: 'tp-orc', init: 10 },
        ],
        active: 'tp-hero',
        mode: 'init',
      };
      document.querySelector('.tb-first') && document.querySelector('.tb-first').remove();
      VTT.Table.kit.save(true);
      VTT.Table.kit.draw();
    });
    await p.evaluate(() => VTT.go('table'));
    ok(
      'стол игрока: экран «Стол» показывает стол ведущего в роли игрока',
      await wait(
        () => p.evaluate(() => !!document.querySelector('.tb.netp') && VTT.Table._dbg().sc.tokens.some(t => t.id === 'tp-orc')),
        15000
      )
    );
    const pv = await p.evaluate(() => {
      const D = VTT.Table._dbg();
      return {
        hid: D.sc.tokens.some(t => t.id === 'tp-hid'),
        walls:
          !!document.querySelector('.tb.netp [data-ttool="walls"]') &&
          getComputedStyle(document.querySelector('.tb.netp [data-ttool="walls"]')).display !== 'none',
        tabs: [...document.querySelectorAll('.tb-tabs [data-ttab]')].map(b => b.dataset.ttab).join(','),
      };
    });
    ok('стол игрока: скрытого токена нет, инструментов ведущего не видно', !pv.hid && !pv.walls, JSON.stringify(pv));
    ok(
      'стол игрока: вкладки игрока — чат, бой, персонаж, токен, журналы (записки партии, 0.046), справочник, звук, настройки',
      pv.tabs === 'chat,combat,actors,token,journal,comp,music,settings',
      pv.tabs
    );
    // ход и поворот своего токена
    await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        t = D.sc.tokens.find(x => x.id === 'tp-hero');
      // ровно на клетку вправо: ведущий ставит ход в клетку сетки
      window.__nx = t.x + D.sc.grid.size;
      t.x = window.__nx;
      t.face = 90;
      VTT.Table.kit.save();
    });
    const nx = await p.evaluate(() => window.__nx);
    ok(
      'стол игрока: ход и поворот своего токена дошли до ведущего',
      await wait(() =>
        h.evaluate(nx => (t => t && t.x === nx && t.face === 90)(VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-hero')), nx)
      ),
      JSON.stringify({
        host: await h.evaluate(() => (t => t && { x: t.x, face: t.face })(VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-hero'))),
        me: await p.evaluate(() => ({
          ch: VTT.Table._dbg().ts.netChar,
          perms: VTT.Table._dbg().ts.netPerms,
          own: VTT.Table.netOwn(VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-hero')),
          patch: !!api.netPatch,
        })),
      })
    );
    // чужой токен: игрок не двигает его — у ведущего на месте
    await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc');
      t.x += VTT.Table._dbg().sc.grid.size * 3;
      VTT.Table.kit.save();
    });
    await new Promise(r => setTimeout(r, 900));
    ok(
      'стол игрока: чужой токен игрок не сдвинет',
      await h.evaluate(() => (D => D.sc.tokens.find(x => x.id === 'tp-orc').x === D.sc.grid.size * 6)(VTT.Table._dbg()))
    );
    // урон по чужой цели: без разрешения — не сам, с разрешением «Урон по целям» — сам
    await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc');
      t.hp.v = 14;
      VTT.Table.kit.save();
    });
    await new Promise(r => setTimeout(r, 900));
    ok(
      'стол игрока: урон без разрешения ведущего не применяется сам',
      (await h.evaluate(() => VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc').hp.v)) === 20
    );
    await h.evaluate(() => api.netPerms('', { dmg: true }));
    await new Promise(r => setTimeout(r, 400));
    await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc');
      t.hp.v = Math.max(0, t.hp.v - 5);
      VTT.Table.kit.save();
    });
    ok(
      'стол игрока: с разрешением «Урон по целям» урон применяется',
      await wait(() => h.evaluate(() => VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc').hp.v === 15))
    );
    // аудит 5, п. 2: у врага игрок не знает СП и защит — урон единым путем стола уходит просьбой даже с «Урон по целям»
    const pvOrc = await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc');
      const r = { pv: !!t._pv, charId: t.charId || '', dr: t.dr === undefined };
      VTT.Table.kit.hpTok(t, -3, true);
      return r;
    });
    await new Promise(r => setTimeout(r, 900));
    ok(
      'стол игрока: урон по врагу без его данных — просьбой ведущему («посчитано без СП и защит цели»)',
      pvOrc.pv &&
        (await h.evaluate(
          () => VTT.Table._dbg().sc.tokens.find(x => x.id === 'tp-orc').hp.v === 15 && document.body.innerText.includes('посчитано без СП')
        )),
      JSON.stringify(pvOrc)
    );
    // конец своего хода
    await p.evaluate(() => api.netTurn({ tokenId: 'tp-hero' }));
    ok(
      'стол игрока: «Закончить ход» передает ход дальше',
      await wait(() => h.evaluate(() => VTT.Table._dbg().sc.combat.active === 'tp-orc'))
    );
    // правка одного токена у ведущего уходит игроку разницей по токенам (не всей сценой) и доходит до его стола
    const tb0 = (await p.evaluate(() => api.netStatus())).client.tbl;
    await h.evaluate(() => {
      const D = VTT.Table._dbg(),
        t = D.sc.tokens.find(x => x.id === 'tp-orc');
      t.x = D.sc.grid.size * 8;
      VTT.Table.kit.save();
    });
    ok(
      'сеть: правка токена ведущим — разницей, у игрока на месте',
      await wait(() => p.evaluate(() => (D => D.sc.tokens.find(x => x.id === 'tp-orc').x === D.sc.grid.size * 8)(VTT.Table._dbg()))),
      JSON.stringify({ before: tb0, after: (await p.evaluate(() => api.netStatus())).client.tbl })
    );
    const tb1 = (await p.evaluate(() => api.netStatus())).client.tbl;
    ok('сеть: разница по токенам используется', tb1.diff > tb0.diff, JSON.stringify({ tb0, tb1 }));
    // музыка и обстановка ведущего: файл докачивается у ведущего, у игрока играет с его громкостью
    const aud =
      require('crypto')
        .createHash('sha1')
        .update(fs.readFileSync(path.join(__dirname, 'fixtures', 'beep.wav')))
        .digest('hex')
        .slice(0, 20) + '.wav';
    fs.mkdirSync(path.join(udH, 'audio'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'fixtures', 'beep.wav'), path.join(udH, 'audio', aud));
    // ведущий сам раз в 15 с рассылает свое настоящее состояние звука (здесь — тишина): засчитывается приход посылки к игроку
    await p.evaluate(() => {
      window.__mus = '';
      api.onNet(e => e.type === 'music' && e.mus && (window.__mus = VTT.Sound._netText ? VTT.Sound._netText() || 'пришло' : 'пришло'));
    });
    await h.evaluate(a => api.netMusic({ env: [{ a, vol: 0.5 }], mus: { a, vol: 0.7, loop: true, t: 0 } }), aud);
    ok(
      'звук ведущего: музыка и обстановка доходят до игрока, файл докачан',
      await wait(
        () =>
          fs.existsSync(path.join(udP, 'audio', aud)) &&
          p.evaluate(() => !!window.__mus || /Играет музыка/.test(VTT.Sound._netText ? VTT.Sound._netText() : ''))
      ),
      JSON.stringify({
        file: fs.existsSync(path.join(udP, 'audio', aud)),
        txt: await p.evaluate(() => (VTT.Sound._netText ? VTT.Sound._netText() : 'нет')),
        wins: await pl.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().map(w => w.id + ':' + w.webContents.getURL().slice(-30))
        ),
      })
    );
    await h.evaluate(() => api.netMusic({ env: [], mus: null }));
    ok('звук ведущего: «тишина» у ведущего — тишина у игрока', await wait(() => p.evaluate(() => VTT.Sound._netText() === '')));
    await h.evaluate(() => api.netHostStop());
    // экран «Сетевая игра» открывается и рисуется без ошибок
    await h.evaluate(() => VTT.go('net'));
    ok(
      'экран «Сетевая игра» у ведущего',
      await wait(() =>
        h.evaluate(() => /Провести игру/.test(document.body.textContent) && /Подключиться к игре/.test(document.body.textContent))
      )
    );
  } catch (e) {
    ok('без исключений', false, e.message);
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
    for (const d of [udH, udP]) fs.rmSync(d, { recursive: true, force: true });
  }
  const bad = res.filter(x => !x).length;
  console.log(`net1: ${res.length - bad} из ${res.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
