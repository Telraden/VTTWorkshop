// Сетевая игра, 27.12.2026 (замечания автора): игрок сразу игрок, ходит клавишами, карта не пропадает после Alt+Tab.
// Две копии приложения из исходников, порт 8765 не нужен.
// - игрок подключился, пока у него открыт собственный стол, — сразу стол ведущего без кнопок ведущего, без «Глазами игроков»;
// - сервер ведущего не выполняет чужое: ход и правка не своего токена, ход при запрете движения;
// - стрелки двигают свой токен на обеих копиях, сквозь стену нельзя, чужой токен не двигается, на паузе — тоже;
// - окно игрока теряло фокус, сворачивалось, ведущий за это время менял персонажа — карта и вид на месте.
// Запуск: node tools/tests/net12.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30993;
(async () => {
  const ud = k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net12-' + k)),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const nap = ms => new Promise(r => setTimeout(r, ms));
  const wait = async (f, ms = 10000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await f().catch(() => false)) return true;
      await nap(100);
    }
    return false;
  };
  const [host, pl] = await Promise.all(
    ['h-', 'p-'].map(k => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud(k)])))
  );
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    // окна проверки стоят на настоящем экране: мышь человека за компьютером двигала и приближала карту
    for (const a of [host, pl])
      await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.setIgnoreMouseEvents(true)));
    for (const [w, k] of [[h, 'ведущий'], [p, 'игрок']]) w.on('pageerror', e => errs.push(k + ': ' + e.message)); // prettier-ignore
    await Promise.all([h, p].map(w => w.waitForSelector('.home', { timeout: 30000 })));
    await h.evaluate(async () => {
      const mk = (id, name, mode) => api.charSave({ id, name, system: 'gurps4', data: { total: 150 }, fields: {}, netAccess: { mode, who: [] } }); // prettier-ignore
      await mk('n-hero', 'Герой', 'all');
      await mk('n-boss', 'Атаман', 'hidden');
      VTT.go('table');
      await new Promise(r => setTimeout(r, 1500));
      const T = VTT.Table.kit,
        sc = VTT.Table._dbg().sc,
        g = sc.grid.size;
      sc.w = g * 20;
      sc.h = g * 12;
      sc.bg = '#3b5a3b';
      sc.walls = [{ id: 'w1', x1: g * 8, y1: 0, x2: g * 8, y2: g * 12 }];
      sc.tokens.push(
        { id: 'hero', name: 'Герой', charId: 'n-hero', x: g * 5, y: g * 5, size: 1 },
        { id: 'wolf', name: 'Волк', side: 'enemy', x: g * 3, y: g * 3, size: 1, hp: { v: 5, max: 9 } }
      );
      await T.need(['n-hero']);
      T.draw();
      T.save();
    });
    // ---------- игрок сидит на своем столе и подключается ----------
    await p.evaluate(async () => {
      VTT.go('table');
      await new Promise(r => setTimeout(r, 1500));
    });
    ok('до игры у него свой стол, он там ведущий', await p.evaluate(() => !!document.querySelector('[data-tcurtain]')));
    await h.evaluate(port => api.netHostStart({ port, pw: '1', name: 'Мастер' }), PORT);
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Вася' }), PORT);
    const isPl = () =>
      p.evaluate(() => {
        const ts = VTT.Table.now().ts;
        return (
          !!ts.netp &&
          ts.player &&
          !!document.querySelector('.tb.netp canvas') &&
          !document.querySelector('[data-tcurtain], [data-tplayer], #tbFog, #tbPrev, [data-tui="left"], [data-tpause]')
        );
      });
    ok('подключился — сразу стол игрока, кнопок ведущего нет', await wait(isPl, 6000));
    await p.evaluate(() => api.netPick('n-hero'));
    const pos = (w, id) =>
      w.evaluate(i => {
        const sc = VTT.Table._dbg().sc,
          t = sc.tokens.find(q => q.id === i);
        return t ? [t.x / sc.grid.size, t.y / sc.grid.size].map(v => +v.toFixed(2)).join() : '';
      }, id);
    await wait(async () => (await pos(p, 'hero')) === '5,5' && p.evaluate(() => VTT.Table.now().ts.netChar === 'n-hero'));
    ok('после выбора персонажа он все еще игрок', await isPl());
    // ---------- сервер ведущего ----------
    await p.evaluate(() => {
      const g = VTT.Table._dbg().sc.grid.size;
      api.netMove({ tokenId: 'wolf', x: g * 9, y: g * 9 });
      api.netPatch({ sid: VTT.Table._dbg().sc.id, tokenId: 'wolf', f: { x: g * 9, y: g * 9, name: 'Кот' } });
      api.netTurn && api.netTurn({ tokenId: 'wolf' });
    });
    await nap(900);
    ok('чужой токен сервер ведущего не двигает и не правит', (await pos(h, 'wolf')) === '3,3' && (await h.evaluate(() => VTT.Table._dbg().sc.tokens.find(t => t.id === 'wolf').name)) === 'Волк'); // prettier-ignore
    // ---------- клавиши ----------
    await p.bringToFront();
    // фокус остался на переключателе панели, а не на карте
    await p.evaluate(() => {
      const b = document.querySelector('.tb-top button');
      if (b) b.focus();
    });
    await p.keyboard.press('ArrowRight');
    ok(
      'стрелка: ничего не выбрано — ходит свой персонаж',
      await wait(async () => (await pos(h, 'hero')) === '6,5', 3000),
      await pos(h, 'hero')
    );
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowLeft']) await p.keyboard.press(k);
    ok('три быстрых шага дошли все', (await wait(async () => (await pos(h, 'hero')) === '5,7', 3000)) && (await nap(900), await pos(p, 'hero')) === '5,7', `${await pos(h, 'hero')} / ${await pos(p, 'hero')}`); // prettier-ignore
    for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight');
    await nap(900);
    ok('сквозь стену нельзя', (await pos(h, 'hero')) === '7,7' && (await pos(p, 'hero')) === '7,7', `${await pos(h, 'hero')} / ${await pos(p, 'hero')}`); // prettier-ignore
    await p.evaluate(() => {
      const X = VTT.Table.now().ts;
      X.sel = X.sc.tokens.find(t => t.id === 'wolf');
    });
    await p.keyboard.press('ArrowLeft');
    await nap(700);
    ok('выбран чужой — он стоит, ходит свой', (await pos(h, 'wolf')) === '3,3' && (await pos(h, 'hero')) === '6,7', await pos(h, 'hero'));
    await h.evaluate(() => {
      const { sc } = VTT.Table._dbg();
      sc.paused = true;
      VTT.Table.kit.save();
      VTT.Table.kit.push();
    });
    await wait(() => p.evaluate(() => !!VTT.Table._dbg().sc.paused));
    await p.keyboard.press('ArrowLeft');
    await nap(500);
    ok('пауза: клавиши не двигают', (await pos(h, 'hero')) === '6,7' && (await pos(p, 'hero')) === '6,7');
    await h.evaluate(() => {
      VTT.Table._dbg().sc.paused = false;
      VTT.Table.kit.save();
      VTT.Table.kit.push();
    });
    // ---------- Alt+Tab ----------
    const look = () =>
      p.evaluate(() => {
        const ts = VTT.Table.now().ts,
          cv = ts.cv,
          c = cv.getContext('2d'),
          d = cv.width && cv.height ? c.getImageData(0, 0, cv.width, cv.height).data : [];
        let n = 0;
        for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 1] > 40) n++;
        return {
          v: [ts.view.x, ts.view.y, ts.view.s].map(v => +(+v).toFixed(3)),
          w: cv.clientWidth,
          h: cv.clientHeight,
          n,
          on: cv.isConnected,
          netp: ts.netp,
        };
      });
    const win = f => pl.evaluate(({ BrowserWindow }, k) => { const w = BrowserWindow.getAllWindows()[0]; w[k](); }, f); // prettier-ignore
    // свой вид: приближено к персонажу
    await p.evaluate(() => {
      const ts = VTT.Table.now().ts;
      ts.view.s *= 1.4;
      VTT.Table.kit.centerOn(ts.sc.tokens.find(t => t.id === 'hero'));
    });
    await nap(300);
    const a = await look();
    for (const [name, off, on] of [
      ['свернули и развернули', 'minimize', 'restore'],
      ['спрятали и показали', 'hide', 'show'],
      ['потеря фокуса', 'blur', 'focus'],
    ]) {
      // prettier-ignore
      await p.keyboard.down('Alt');
      await win(off);
      await p.evaluate(() => dispatchEvent(new Event('blur')));
      // пока игрока нет, ведущий правит персонажа и двигает волка
      await h.evaluate(async () => {
        const c = await api.charLoad('n-hero');
        c.data.note = String(Date.now());
        await api.charSave(c);
        const { sc } = VTT.Table._dbg();
        sc.tokens.find(t => t.id === 'wolf').tip = String(Date.now());
        VTT.Table.kit.save();
      });
      await nap(1500);
      await win(on);
      await p.evaluate(() => dispatchEvent(new Event('focus')));
      await p.keyboard.up('Alt');
      await nap(1800);
      const b = await look();
      ok(`Alt+Tab, ${name}: карта на месте и вид прежний`, b.on && b.netp && b.n > a.n * 0.7 && b.v.join() === a.v.join(), JSON.stringify([a, b])); // prettier-ignore
    }
    // ---------- у ведущего: игрок правит свой лист, ведущий возвращается в окно (замечание автора 27.12.2026: «карта постоянно
    // отдаляется и вечно обновляется») ----------
    const hostLook = () =>
      h.evaluate(() => {
        const ts = VTT.Table.now().ts;
        window.__cv = window.__cv || ts.cv;
        return { v: [ts.view.x, ts.view.y, ts.view.s].map(v => +(+v).toFixed(3)), same: window.__cv === ts.cv && ts.cv.isConnected };
      });
    await h.evaluate(() => {
      const ts = VTT.Table.now().ts;
      ts.view.s *= 1.7;
      VTT.Table.kit.centerOn(ts.sc.tokens.find(t => t.id === 'hero'));
    });
    await nap(500);
    const h0 = await hostLook(),
      note = 'правка ' + Date.now();
    await h.evaluate(() => dispatchEvent(new Event('blur')));
    await p.evaluate(async note => {
      const c = await api.charLoad('n-hero');
      c.data.note = note;
      await api.charSave(c);
    }, note);
    ok('правка игрока дошла до ведущего', await wait(() => h.evaluate(async n => (await api.charLoad('n-hero')).data.note === n, note)));
    await nap(700);
    await h.evaluate(() => dispatchEvent(new Event('focus')));
    await nap(2500);
    const h1 = await hostLook();
    ok('ведущий вернулся в окно: вид прежний, стол не собран заново', h1.same && h1.v.join() === h0.v.join(), JSON.stringify([h0, h1]));
    ok('у стола ведущего свежий лист игрока', (await h.evaluate(() => VTT.Table.now().chars['n-hero'].data.note)) === note);
    // ---------- «данные поменяли в другом окне»: без ложных срабатываний и без надписи (замечание автора 27.12.2026) ----------
    const fresh = w => w.evaluate(() => api.dataStale());
    await fresh(p);
    await h.evaluate(async () => {
      const c = await api.charLoad('n-hero');
      c.data.gmNote = 'от ведущего';
      await api.charSave(c);
    });
    ok('правка ведущего дошла до игрока', await wait(() => p.evaluate(async () => (await api.charLoad('n-hero')).data.gmNote === 'от ведущего'))); // prettier-ignore
    ok('игрок: правка ведущего пришла событием, окно не считается устаревшим', (await fresh(p)) === false);
    const other = (k, v) =>
      host.evaluate(({ ipcMain }, [k, v]) => ipcMain._invokeHandlers.get('kv:set')({ sender: { id: 99999 } }, k, v), [k, v]);
    await other('st-probe', { a: 1 });
    await fresh(h);
    await other('st-probe', { a: 1 });
    ok('другое окно записало то же самое — перечитывать нечего', (await fresh(h)) === false);
    await other('journal-win', { x: Date.now() });
    ok('место окна другого окна — перечитывать нечего', (await fresh(h)) === false);
    await other('st-probe', { a: 2 });
    ok('другое окно поменяло данные — окно их перечитает', (await fresh(h)) === true);
    await h.evaluate(() => {
      window._said = [];
      new MutationObserver(() => document.querySelectorAll('.toast').forEach(x => window._said.push(x.innerText))).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    // запись другим окном программы: стол перечитывается, но вид остается
    await host.evaluate(({ ipcMain }) => {
      const f = ipcMain._invokeHandlers.get('data:stale');
      ipcMain.removeHandler('data:stale');
      ipcMain.handle('data:stale', async e => (await f(e), true));
    });
    await h.evaluate(() => dispatchEvent(new Event('focus')));
    await nap(2500);
    const h2 = await hostLook();
    ok(
      'данные поменяло другое окно: стол обновлен на месте, вид прежний',
      h2.same && h2.v.join() === h0.v.join(),
      JSON.stringify([h0, h2])
    );
    ok('перечитано молча, без надписи', !(await h.evaluate(() => window._said)).some(x => /другом окне/.test(x)));
    // ---------- стол не собирается заново (замечание автора 27.12.2026) ----------
    // метка на узлах стола: полная сборка ее потеряла бы
    const tag = w => w.evaluate(() => document.querySelectorAll('.tb, .tb-cv, .tb-hot, .tb-rail').forEach(x => (x._keep = 1)));
    const kept = w =>
      w.evaluate(() => {
        const ts = VTT.Table.now().ts;
        return (
          [...document.querySelectorAll('.tb, .tb-cv, .tb-hot, .tb-rail')].filter(x => x._keep).length +
          ' ' +
          [ts.view.x, ts.view.y, ts.view.s].map(v => (+v).toFixed(2)).join() +
          ' ' +
          ((ts.sel || {}).id || '-')
        );
      });
    for (const [w, who] of [
      [h, 'ведущий'],
      [p, 'игрок'],
    ]) {
      // prettier-ignore
      await w.evaluate(() => {
        const { ts, sc } = VTT.Table.now();
        ts.sel = sc.tokens.find(t => t.id === 'hero');
        VTT.Table.kit.panel();
      });
      await tag(w);
      const was = await kept(w);
      for (const [name, f] of [
        ['общая перерисовка (отдых, передача вещи, «+10 мин»)', () => VTT.render()],
        ['переход «Стол» с самого стола', () => VTT.go('table')],
        ['кнопка «Обновить» в шапке', () => document.querySelector('#navRe').click()],
      ]) {
        await w.evaluate(f);
        await nap(900);
        const now = await kept(w);
        ok(`${who}, ${name}: стол на месте, вид и выделение прежние`, was[0] === '4' && now === was, was + ' → ' + now);
      }
      await w.evaluate(() => VTT.go('home'));
      await nap(700);
      await w.evaluate(() => VTT.go('table'));
      await nap(1800);
      const back = await kept(w);
      ok(`${who}, ушел на другой экран и вернулся: вид карты прежний`, back.split(' ')[1] === was.split(' ')[1], was + ' → ' + back);
    }
    // правка сцены на диске (другое окно) видна после обновления на месте
    await h.evaluate(async () => {
      await VTT.Table.flush();
      const { Parts } = await import('./util.js');
      window.__parts = !!Parts;
      if (!Parts) return;
      const st = await Parts.load('table', 'scenes');
      const sc = st.scenes.find(s => s.id === VTT.Table.now().sc.id);
      sc.tokens.find(t => t.id === 'wolf').name = 'Волчица';
      await Parts.save('table', 'scenes', st);
      await VTT.go('table');
    });
    await nap(900);
    ok('сцена с диска подхвачена без сборки', await h.evaluate(() => VTT.Table.now().sc.tokens.some(t => t.name === 'Волчица')), await h.evaluate(() => 'parts ' + window.__parts)); // prettier-ignore
    ok('после обновления игрок ходит', await p.evaluate(() => VTT.Table.now().ts.netp && !!document.querySelector('.tb.netp')));
    // ---------- проверка 27.12.2026: стрелки ведущего по гексам и меню «В игре» ----------
    const hexWalk = await h.evaluate(async () => {
      const T = VTT.Table.kit,
        { snapTok } = await import('./grid-snap.js'),
        ts = VTT.Table.now().ts,
        sc = ts.sc,
        t = sc.tokens.find(q => q.id === 'hero'),
        was = [sc.grid.type, t.x, t.y];
      sc.grid.type = 'hex';
      [t.x, t.y] = snapTok(sc.grid, t.size, sc.grid.size * 5, sc.grid.size * 6);
      ts.sel = t;
      T.panel();
      document.activeElement.blur();
      const P = [[t.x, t.y]];
      for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown']) {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
        await new Promise(r => setTimeout(r, 60));
        P.push([t.x, t.y]);
      }
      const on = P.every(([x, y]) => {
        const s = snapTok(sc.grid, t.size, x, y);
        return Math.hypot(s[0] - x, s[1] - y) < 1;
      });
      const X = P.map(q => q[0]),
        out = { on, spread: (Math.max(...X) - Math.min(...X)) / sc.grid.size, back: Math.hypot(P[8][0] - P[0][0], P[8][1] - P[0][1]), up: P[4][1] < P[0][1] }; // prettier-ignore
      [sc.grid.type, t.x, t.y] = was;
      T.draw();
      return out;
    });
    ok('ведущий: по гексам вверх и вниз — по сетке, вбок не уползает', hexWalk.on && hexWalk.up && hexWalk.spread < 0.7 && hexWalk.back < 1, JSON.stringify(hexWalk)); // prettier-ignore
    await wait(() => p.evaluate(() => document.querySelectorAll('.tb-users [data-tu]').length === 2));
    await p.evaluate(() => [...document.querySelectorAll('.tb-users [data-tu]')].find(x => /ты/.test(x.textContent)).click());
    const menuOk = await wait(() => p.evaluate(() => !!document.querySelector('.tu-pop [data-tuname]')), 4000);
    ok('«В игре»: щелчок по себе открывает меню', menuOk);
    if (menuOk) {
      await p.evaluate(() => {
        document.querySelector('.tu-pop [data-tuname]').value = 'Василий';
        document.querySelector('.tu-pop [data-tusave]').click();
      });
      ok('«В игре»: новое имя дошло до ведущего', await wait(() => h.evaluate(async () => (await api.netStatus()).host.players.some(x => x.name === 'Василий')), 5000)); // prettier-ignore
    }
    ok('ошибок на страницах нет', !errs.length, errs.slice(0, 3).join(' | '));
  } catch (e) {
    ok('прогон', false, String((e && e.stack) || e).slice(0, 600));
  }
  await Promise.all([host.close(), pl.close()].map(q => q.catch(() => null)));
  console.log(`${res.filter(Boolean).length}/${res.length}`);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
