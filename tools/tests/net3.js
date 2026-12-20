// Сетевая игра, 0.039d: доступ игроков к персонажам и персонажи игроков.
// Две копии приложения из исходников (ведущий и игрок, у каждой свои данные):
// - ведущий выдает персонажа только одному нику, скрывает другого: игрок видит и берет только выданного;
// - игрок приносит своего персонажа: он ложится у ведущего в кампанию, выдан этому игроку и сразу его;
// - правка ведущего, пока игрок в игре, доходит до игрока; при новом подключении ведущему уходит версия игрока;
// - сессия (0.041): выход по кнопке виден ведущему; возврат в ту же сессию — главный ведущий; после «Закончить игру» — главный игрок;
// - тип события от игрока не подменяется (просьба с полем type не становится правкой токена).
// Запуск: node tools/tests/net3.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30993;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net3-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net3-p-')),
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
  let pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow();
    let p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(async () => {
      await api.charSave({
        id: 'a-open',
        name: 'Общий',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'all', who: [] },
      });
      await api.charSave({
        id: 'a-vasya',
        name: 'Для Васи',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'owners', who: ['Вася'] },
      });
      await api.charSave({
        id: 'a-petya',
        name: 'Для Пети',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'owners', who: ['Петя'] },
      });
      await api.charSave({
        id: 'a-hid',
        name: 'Скрытый',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        netAccess: { mode: 'hidden', who: [] },
      });
      // закреплен за Васей у ведущего; у Васи есть свой с тем же именем — при входе он заменит версию ведущего
      await api.charSave({
        id: 'a-drake',
        name: 'Дракон',
        system: 'gurps4',
        data: { total: 150, note: 'ведущий' },
        fields: {},
        facts: [{ k: 'Внешность', v: 'чешуя' }],
        netAccess: { mode: 'owners', who: ['Вася'] },
      });
    });
    // у игрока — свой персонаж в его приложении
    await p.evaluate(async () => {
      await api.charSave({
        id: 'p-own',
        name: 'Мой воин',
        system: 'gurps4',
        portrait: 'https://example.com/spy.png',
        token: 'data:image/png;base64,AAAA',
        data: {
          total: 120,
          note: 'дома',
          bio: 'Шрам <img src="https://example.com/x.gif"> и <img src="data:image/png;base64,AA"> <img src="file://evil/y.png">',
          look: 'см. https://example.com',
        },
        fields: {},
      });
      await api.charSave({ id: 'p-drake', name: 'Дракон', system: 'gurps4', data: { total: 160, note: 'игрок' }, fields: {} });
    });
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    await wait(async () => ((await p.evaluate(() => api.netStatus())).client.chars || []).length > 0);
    const L0 = (await p.evaluate(() => api.netStatus())).client.chars,
      names = L0.filter(c => !c.limited)
        .map(c => c.name)
        .sort();
    ok(
      'игрок берет общего и своих, не видит скрытого',
      JSON.stringify(names) === JSON.stringify(['Для Васи', 'Дракон', 'Общий']),
      JSON.stringify(names)
    );
    const lim = L0.find(c => c.name === 'Для Пети');
    ok(
      'чужой закрепленный виден ограниченно (без данных листа)',
      lim && lim.limited && !lim.data && !lim.system === false,
      JSON.stringify(lim)
    );
    const dr = await wait(async () => ((await h.evaluate(() => api.charLoad('a-drake'))) || { data: {} }).data.note === 'игрок');
    ok('при входе персонаж с тем же именем, закрепленный за игроком, — версия игрока', dr);
    const deny = await p.evaluate(() =>
      api.netPick('a-petya').then(
        () => 'ok',
        e => e.message
      )
    );
    await new Promise(r => setTimeout(r, 600));
    const st1 = await p.evaluate(() => api.netStatus());
    ok('чужого персонажа взять нельзя', st1.client.charId !== 'a-petya', deny + ' ' + st1.client.charId);
    // ведущий скрыл общего — у игрока список обновился сам
    await h.evaluate(async () => {
      const c = await api.charLoad('a-open');
      c.netAccess = { mode: 'hidden', who: [] };
      await api.charSave(c);
      api.netAccess();
    });
    const upd = await wait(async () => !((await p.evaluate(() => api.netStatus())).client.chars || []).some(c => c.name === 'Общий'));
    ok('ведущий скрыл персонажа — список у игрока обновился сразу', upd);
    // игрок приносит своего персонажа
    await p.evaluate(() => api.netUpload('p-own'));
    const got = await wait(async () => !!(await h.evaluate(() => api.charLoad('p-own'))));
    const hc = await h.evaluate(() => api.charLoad('p-own'));
    ok(
      'принесенный персонаж лег у ведущего, выдан этому игроку',
      got && hc && hc.netBy === 'Вася' && hc.netAccess && hc.netAccess.who.includes('Вася'),
      JSON.stringify(hc && { netBy: hc.netBy, acc: hc.netAccess })
    );
    // картинки по ссылке из интернета и с чужого компьютера (file://хост) в чужом персонаже не грузятся: <img> — ссылка-текст,
    // адрес поля-картинки — в extImg; картинки из файла и ссылки-текст остались
    ok(
      'принесенный персонаж без картинок по внешним ссылкам',
      hc &&
        hc.portrait === '' &&
        hc.token === 'data:image/png;base64,AAAA' &&
        !/<img[^>]*(example\.com|evil)/.test(hc.data.bio) &&
        /Картинка по ссылке[^<]*example\.com\/x/.test(hc.data.bio) &&
        (hc.extImg || []).includes('https://example.com/spy.png') &&
        /data:image/.test(hc.data.bio) &&
        hc.data.look === 'см. https://example.com',
      JSON.stringify(hc && { p: hc.portrait, bio: hc.data.bio, look: hc.data.look, ext: hc.extImg })
    );
    const mine = await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'p-own');
    ok('принесенный персонаж сразу стал персонажем игрока', mine);
    // правка ведущего, пока игрок в игре, доходит до игрока
    await h.evaluate(async () => {
      const c = await api.charLoad('p-own');
      c.data.note = 'от ведущего';
      await api.charSave(c);
    });
    const seen = await wait(async () => ((await p.evaluate(() => api.charLoad('p-own'))) || { data: {} }).data.note === 'от ведущего');
    ok('правка ведущего дошла до игрока', seen);
    // игрок отключается, правит у себя, подключается снова — у ведущего версия игрока
    await p.evaluate(() => api.netLeave && api.netLeave());
    await new Promise(r => setTimeout(r, 500));
    await p.evaluate(async () => {
      const c = await api.charLoad('p-own');
      c.data.note = 'правка игрока вне игры';
      await api.charSave(c);
    });
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    const back = await wait(
      async () => ((await h.evaluate(() => api.charLoad('p-own'))) || { data: {} }).data.note === 'правка игрока вне игры',
      10000
    );
    ok('при новом подключении у ведущего — версия игрока', back);
    // штатный выход: ведущий узнает, что игрок ушел сам, а не потерял связь
    await h.evaluate(() => {
      window.__lv = [];
      api.onNet(e => e.type === 'leave' && window.__lv.push(e));
    });
    await p.evaluate(() => api.netLeave());
    const lv = await wait(async () => (await h.evaluate(() => window.__lv)).some(e => e.bye));
    ok('выход по кнопке: ведущий видит «вышел», а не обрыв связи', lv);
    // та же сессия: ведущий меняет персонажа без игрока, игрок правит у себя — при возврате главный ведущий
    await h.evaluate(async () => {
      const c = await api.charLoad('p-own');
      c.data.note = 'урон без игрока';
      await api.charSave(c);
    });
    await p.evaluate(async () => {
      const c = await api.charLoad('p-own');
      c.data.note = 'игрок без связи';
      await api.charSave(c);
    });
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    const keepGm = await wait(
      async () => ((await p.evaluate(() => api.charLoad('p-own'))) || { data: {} }).data.note === 'урон без игрока',
      10000
    );
    const gmStill = ((await h.evaluate(() => api.charLoad('p-own'))) || { data: {} }).data.note;
    ok('возврат в ту же сессию: главный ведущий, его правка не затерта', keepGm && gmStill === 'урон без игрока', gmStill);
    // ведущий закончил игру: сессия закрыта, следующий вход — новая игра, главный игрок
    await p.evaluate(() => api.netLeave());
    const r1 = await h.evaluate(() => api.netRunInfo(''));
    ok('незакрытая сессия видна, пока игра не закончена', !!r1, JSON.stringify(r1));
    await h.evaluate(() => api.netHostStop());
    const r2 = await h.evaluate(() => api.netRunInfo(''));
    ok('«Закончить игру» закрывает сессию', !r2, JSON.stringify(r2));
    await p.evaluate(async () => {
      const c = await api.charLoad('p-own');
      c.data.note = 'прокачка дома';
      await api.charSave(c);
    });
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    const newWin = await wait(
      async () => ((await h.evaluate(() => api.charLoad('p-own'))) || { data: {} }).data.note === 'прокачка дома',
      10000
    );
    ok('новая сессия: главный игрок, его версия у ведущего', newWin);
    // подмена типа события: просьба с type 'patch' не трогает токены
    const evs = await h.evaluate(() => {
      window.__evs = [];
      api.onNet(e => window.__evs.push(e.type));
      return true;
    });
    await p.evaluate(() => api.netReq && api.netReq({ op: 'join', type: 'patch', tokenId: 'x', hp: -500 }).catch(() => {}));
    await new Promise(r => setTimeout(r, 600));
    const types = await h.evaluate(() => window.__evs);
    ok('тип события от игрока не подменяется', evs && !types.includes('patch'), JSON.stringify(types));
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  const bad = res.filter(x => !x).length;
  console.log(`net3: ${res.length - bad} из ${res.length}`);
  await host.close().catch(() => {});
  await pl.close().catch(() => {});
  process.exit(bad ? 1 : 0);
})();
