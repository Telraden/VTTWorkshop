// Сетевая игра: свои персонажи игрока при повторном заходе (замечание автора 20.12.2026: «игроки при повторном заходе
// персов не видели, пришлось переносить по новой», «и не могут их добавить»).
// Две копии приложения из исходников (ведущий и игрок, у каждой свои данные):
// - ключ приложения игрока постоянный (папка данных, net-key.json): после перезапуска приложения тот же;
// - новая игра на другом адресе (туннель дает новый адрес каждый раз) и перезапуск приложения игрока: принесенный
//   персонаж узнан, снова за игроком, у ведущего без копий;
// - персонаж, принесенный с прежним ключом на один запуск (до исправления): узнан по нику хозяина, ключ заменен
//   постоянным, копии нет; чужой такой же (другой ник) — только портрет и внешность;
// - «Принести в игру» снова предлагает своего персонажа, которого ведущий сейчас не показывает;
// - после перезапуска приложения игрок сам возвращается в последнюю игру (и ждет, если ведущий еще не запустил ее),
//   экрана входа нет; пароль хранится не открытым текстом; «Отключиться» игру забывает.
// Запуск: node tools/tests/net8.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30995;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net8-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net8-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 10000) => {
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
  const launch = ud => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  const host = await launch(udH);
  let pl = await launch(udP);
  // персонажи ведущего на диске (без копий игрока: у них netHost)
  const hostChars = () =>
    fs
      .readdirSync(path.join(udH, 'characters'))
      .filter(f => f.endsWith('.json'))
      .map(f => JSON.parse(fs.readFileSync(path.join(udH, 'characters', f), 'utf8')))
      .filter(c => !c.netHost);
  const pKey = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(udP, 'net-key.json'), 'utf8')).key;
    } catch (e) {
      return '';
    }
  };
  try {
    const h = await host.firstWindow();
    let p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.evaluate(() =>
      api.charSave({ id: 'p-own', name: 'Мой воин', system: 'gurps4', data: { total: 120, note: 'дома' }, fields: {} })
    );
    // первая игра: игрок приносит персонажа
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре');
    await p.evaluate(() => api.netUpload('p-own'));
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'p-own');
    const k1 = pKey(),
      hc1 = hostChars().find(c => c.id === 'p-own');
    ok('ключ игрока постоянный, записан в папке данных', /^p[a-f0-9]{32}$/.test(k1), k1);
    ok('принесенный персонаж у ведущего — с этим ключом', hc1 && hc1.netByKey === k1, hc1 && hc1.netByKey);
    // игрок выходит, ведущий заканчивает игру; игрок закрывает приложение
    await p.evaluate(() => api.netLeave());
    await new Promise(r => setTimeout(r, 400));
    await h.evaluate(() => api.netHostStop());
    await pl.close();
    // дома игрок правит персонажа
    pl = await launch(udP);
    p = await pl.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await p.evaluate(async () => {
      const c = await api.charLoad('p-own');
      c.data.note = 'прокачка дома';
      await api.charSave(c);
    });
    // новая игра на другом адресе (как новый адрес туннеля)
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT + 1);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT + 1);
    ok('после перезапуска приложения ключ тот же', pKey() === k1, pKey());
    const back = await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'p-own');
    ok('новая игра на другом адресе: свой персонаж сразу за игроком', back);
    const L2 = (await p.evaluate(() => api.netStatus())).client.chars || [];
    const hn = await wait(async () => (hostChars().find(c => c.id === 'p-own') || { data: {} }).data.note === 'прокачка дома');
    ok('у ведущего — версия игрока, сделанная дома', hn);
    ok(
      'у ведущего нет копий персонажа',
      hostChars().filter(c => c.name === 'Мой воин').length === 1,
      JSON.stringify(hostChars().map(c => c.id + ':' + c.name))
    );
    ok('персонаж виден игроку целиком, не «чужой»', !L2.some(c => c.id === 'p-own' && c.limited), JSON.stringify(L2));
    // персонажи, принесенные до исправления: ключ на один запуск (24 знака)
    await p.evaluate(() => api.netLeave());
    await new Promise(r => setTimeout(r, 400));
    await h.evaluate(() => api.netHostStop());
    const old = (id, name, by) => ({
      id,
      name,
      system: 'gurps4',
      data: { total: 100, note: 'у ведущего' },
      fields: {},
      campId: '',
      campaign: '',
      netBy: by,
      netByKey: '0123456789abcdef01234567',
      netAccess: { mode: 'owners', who: [by], self: [by] },
      rev: 3,
      updated: '2026-12-10T10:00:00.000Z',
    });
    const hdir = path.join(udH, 'characters'),
      pdir = path.join(udP, 'characters');
    fs.writeFileSync(path.join(hdir, 'l-old.json'), JSON.stringify(old('l-old', 'Старый', 'Вася')));
    fs.writeFileSync(path.join(hdir, 'l-pet.json'), JSON.stringify(old('l-pet', 'Петин', 'Петя')));
    // у игрока — своя копия с прежним адресом ведущего, правленая позже всех
    fs.writeFileSync(
      path.join(pdir, 'l-old.json'),
      JSON.stringify({
        ...old('l-old', 'Старый', 'Вася'),
        data: { total: 110, note: 'игрок дома' },
        netByKey: undefined,
        netHost: 'http://old-tunnel.example',
        netMine: true,
        netRun: 'abc',
        updated: new Date(Date.now() + 60000).toISOString(),
      })
    );
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT + 2);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT + 2);
    const lb = await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'l-old');
    ok('персонаж с прежним ключом узнан по нику хозяина и снова за игроком', lb, (await p.evaluate(() => api.netStatus())).client.charId);
    const hl = await wait(async () => {
      const c = hostChars().find(x => x.id === 'l-old');
      return c && c.netByKey === k1 && c.data.note === 'игрок дома';
    });
    ok('ключ заменен постоянным, у ведущего — версия игрока', hl, JSON.stringify(hostChars().find(x => x.id === 'l-old')));
    ok('копии прежнего персонажа нет', hostChars().filter(c => c.name === 'Старый').length === 1);
    const pc = await p.evaluate(() => api.charLoad('l-old'));
    ok('своя копия перешла на новый адрес ведущего', pc && pc.netHost === 'http://127.0.0.1:' + (PORT + 2), pc && pc.netHost);
    const L3 = (await p.evaluate(() => api.netStatus())).client.chars || [];
    const pet = L3.find(c => c.id === 'l-pet');
    ok('чужой персонаж с прежним ключом — только портрет и внешность', pet && pet.limited, JSON.stringify(pet));
    const po = L3.find(c => c.id === 'p-own');
    ok('и первый принесенный виден игроку целиком', po && !po.limited, JSON.stringify(po));
    // «Принести в игру»: свой персонаж, которого ведущий не показывает (пропал у ведущего), предлагается снова
    fs.unlinkSync(path.join(hdir, 'p-own.json'));
    await h.evaluate(() => api.netAccess && api.netAccess());
    await wait(async () => !((await p.evaluate(() => api.netStatus())).client.chars || []).some(c => c.id === 'p-own'));
    // проверка списка без стола: то же правило, что в table-side.js netPickHTML
    const rule = await p.evaluate(async () => {
      const st = (await api.netStatus()).client,
        L = await api.charList();
      const inGame = new Set([st.charId, ...(st.chars || []).filter(c => !c.limited).map(c => c.id)]);
      return L.filter(c => !c.net || c.netMine)
        .filter(c => !c.netMine || !inGame.has(c.id))
        .map(c => c.id);
    });
    ok(
      'свой персонаж, пропавший у ведущего, можно принести снова',
      rule.includes('p-own') && !rule.includes('l-old'),
      JSON.stringify(rule)
    );
    const up = await p.evaluate(() => api.netUpload('p-own'));
    const again = await wait(() => hostChars().some(c => c.id === 'p-own' && c.netByKey === k1));
    ok('принесен снова тем же номером', up && again);
    // возврат в игру после перезапуска приложения игрока, без экрана входа (замечание автора 20.12.2026)
    await p.evaluate(() => api.netLeave());
    await new Promise(r => setTimeout(r, 300));
    await h.evaluate(() => api.netHostStop());
    await h.evaluate(p => api.netHostStart({ port: p, pw: 'тайна', name: 'Мастер' }), PORT + 3);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: 'тайна', name: 'Вася' }), PORT + 3);
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре');
    const lastF = path.join(udP, 'net-last.json'),
      last = fs.existsSync(lastF) ? fs.readFileSync(lastF, 'utf8') : '';
    ok('последняя игра запомнена, пароль не открытым текстом', /127\.0\.0\.1/.test(last) && !last.includes('тайна'), last.slice(0, 200));
    const was = (await p.evaluate(() => api.netStatus())).client.charId;
    await pl.close();
    pl = await launch(udP);
    p = await pl.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    const rs = await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре', 15000);
    const st5 = (await p.evaluate(() => api.netStatus())).client;
    ok('после перезапуска игрок сам вернулся в игру', rs, JSON.stringify({ state: st5.state, url: st5.url }));
    ok('и тем же персонажем', await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === was), was);
    // ведущий еще не запустил игру: игрок ждет и возвращается, экрана входа нет
    await pl.close();
    await h.evaluate(() => api.netHostStop());
    // «Закончить игру» без подключенного игрока: запись у игрока осталась
    pl = await launch(udP);
    p = await pl.firstWindow();
    await p.waitForSelector('.home', { timeout: 30000 });
    await new Promise(r => setTimeout(r, 4000));
    await p.evaluate(() => VTT.go('net'));
    await new Promise(r => setTimeout(r, 800));
    const wt = await p.evaluate(async () => ({ st: (await api.netStatus()).client, form: !!document.querySelector('[data-net="join"]') }));
    ok(
      'пока ведущего нет — «возвращаюсь в игру», без экрана входа',
      wt.st.on && !wt.form,
      JSON.stringify({ on: wt.st.on, state: wt.st.state, form: wt.form })
    );
    await h.evaluate(p => api.netHostStart({ port: p, pw: 'тайна', name: 'Мастер' }), PORT + 3);
    ok(
      'ведущий запустил игру — игрок в ней',
      await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре', 15000)
    );
    // стол игрока: в панели «Персонажи» — «Принести в игру», «Импорт» и «Новый персонаж»
    await h.evaluate(() => VTT.go('table'));
    await p.evaluate(() => VTT.go('table'));
    const side = await wait(async () => {
      await p.evaluate(() => {
        const t = document.querySelector('.tb-tab[data-ttab="actors"]');
        if (t && !t.classList.contains('on')) t.click();
      });
      return p.evaluate(() => !!document.querySelector('[data-tactimp]') && !!document.querySelector('[data-tactnew]'));
    }, 25000);
    ok(
      'на столе игрока — «Импорт» и «Новый персонаж»',
      side,
      side
        ? ''
        : await p.evaluate(() =>
            (
              (document.querySelector('.tb-side') || {}).innerText ||
              'нет панели: ' + (document.querySelector('main') || document.body).innerText
            ).slice(0, 300)
          )
    );
    // «Отключиться» — после перезапуска в игру не возвращается
    await p.evaluate(() => api.netLeave());
    ok('«Отключиться» забывает игру', await wait(() => !fs.existsSync(lastF)));
    await pl.close();
    pl = await launch(udP);
    p = await pl.firstWindow();
    await p.waitForFunction(() => typeof api !== 'undefined' && !!window.VTT, null, { timeout: 30000 });
    await new Promise(r => setTimeout(r, 2500));
    ok('после «Отключиться» и перезапуска — не подключается сам', !(await p.evaluate(() => api.netStatus())).client.on);
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  const bad = res.filter(x => !x).length;
  console.log(`net8: ${res.length - bad} из ${res.length}`);
  await host.close().catch(() => {});
  await pl.close().catch(() => {});
  process.exit(bad ? 1 : 0);
})();
