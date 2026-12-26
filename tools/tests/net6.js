// net6: подключение через медленную и рвущуюся связь (замечание автора 13.12.2026: «чтобы все спокойно через тот же
// туннель подрубались»). Две копии приложения; между игроком и ведущим — посредник TCP (как туннель): задержка
// и ограничение скорости, обрыв посреди рукопожатия и посреди игры. Стол ведущего большой: карта 3000×2000 и 20 токенов
// с картинками. Проверяется: первое подключение на медленной связи (время и объем), повтор при обрыве рукопожатия,
// переподключение само после обрыва в игре, стол ведущего на диске после всего не изменился, ход игрока после
// возврата доходит. Запуск: node tools/tests/net6.js [папка сборки]; задержка и скорость — VTT_NET6_LAT (мс в одну
// сторону, 400) и VTT_NET6_KBPS (КБ/с, 256)
const { _electron } = require('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  net = require('net');
const { elLaunch } = require('./el-launch.js');
const PORT = 30996,
  PX = 30997,
  LAT = Number(process.env.VTT_NET6_LAT || 400),
  KBPS = Number(process.env.VTT_NET6_KBPS || 256);
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 300));
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wait = async (f, ms = 60000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try {
      if (await f()) return Date.now() - t;
    } catch (e) {
      /* еще нет */
    }
    await sleep(150);
  }
  return 0;
};
// посредник: каждый кусок идет не раньше чем через LAT мс и не быстрее KBPS; cut — оборвать после n байт к игроку
const PXY = { down: 0, up: 0, socks: new Set(), cut: 0, last: Date.now() };
function pipe(from, to, dir, pair) {
  let free = 0;
  from.on('data', b => {
    PXY[dir] += b.length;
    PXY.last = Date.now();
    if (dir === 'down' && PXY.cut && PXY.down > PXY.cut) {
      PXY.cut = 0;
      for (const s of pair) s.destroy();
      return;
    }
    const now = Date.now(),
      at = Math.max(now + LAT, free + (b.length / (KBPS * 1024)) * 1000);
    free = at;
    setTimeout(() => {
      if (to.destroyed) return;
      to.write(b);
      PXY.last = Date.now();
    }, at - now);
  });
  from.on('close', () => setTimeout(() => to.destroy(), LAT));
  from.on('error', () => to.destroy());
}
const proxy = net.createServer(c => {
  const u = net.connect(PORT, '127.0.0.1'),
    pair = [c, u];
  PXY.socks.add(c);
  c.on('close', () => PXY.socks.delete(c));
  pipe(c, u, 'up', pair);
  pipe(u, c, 'down', pair);
});
(async () => {
  await new Promise(r => proxy.listen(PX, '127.0.0.1', r));
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net6-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net6-p-'));
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  const errs = [];
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    for (const w of [h, p]) {
      w.on('pageerror', e => errs.push(e.message));
      w.on('dialog', d => d.accept());
      await w.waitForFunction(() => window.VTT && VTT.state && VTT.state.view, null, { timeout: 30000 });
    }
    await sleep(1500);
    // стол ведущего: кампания, карта 3000×2000 с шумом (крупный файл), 20 токенов с картинками
    const camp = await h.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const B = L.newCampaign('Проверка связи', 'gurps4');
      L.save();
      await L.flush();
      return B.id;
    });
    await h.evaluate(async c => (await VTT.go('table', { tableCamp: c }), VTT.Table.openAll && VTT.Table.openAll()), camp);
    await sleep(1500);
    await h.evaluate(async () => {
      const D = VTT.Table._dbg(),
        sc = D.sc,
        cv = document.createElement('canvas');
      cv.width = 3000;
      cv.height = 2000;
      const x = cv.getContext('2d'),
        im = x.createImageData(3000, 2000);
      for (let i = 0; i < im.data.length; i += 4) {
        const v = (Math.sin(i / 997) * 60 + Math.random() * 50) | 0;
        im.data[i] = 40 + v;
        im.data[i + 1] = 70 + v;
        im.data[i + 2] = 90 + (v >> 1);
        im.data[i + 3] = 255;
      }
      x.putImageData(im, 0, 0);
      sc.map = cv.toDataURL('image/jpeg', 0.85);
      sc.w = 3000;
      sc.h = 2000;
      sc.name = 'Большая карта';
      // у игрока нет персонажа: под туманом токены ему не отправляются (net10)
      sc.fog = false;
      const t = document.createElement('canvas');
      t.width = t.height = 256;
      const tx = t.getContext('2d');
      for (let i = 0; i < 20; i++) {
        tx.fillStyle = `hsl(${i * 18},60%,45%)`;
        tx.fillRect(0, 0, 256, 256);
        for (let k = 0; k < 400; k++)
          ((tx.fillStyle = `hsl(${(k * 7 + i) % 360},50%,${30 + (k % 40)}%)`), tx.fillRect((k * 37) % 256, (k * 91) % 256, 9, 9));
        sc.tokens.push({
          id: 'n' + i,
          name: 'Токен ' + i,
          x: 140 + (i % 10) * 140,
          y: 210 + Math.floor(i / 10) * 210,
          size: 1,
          img: t.toDataURL('image/png'),
          hp: { v: 10, max: 10 },
        });
      }
      VTT.Table.kit.save(true);
    });
    await sleep(2500);
    const hostDisk = () =>
      h.evaluate(async () => {
        const st = await VTT.Parts.load('table', 'scenes'),
          sc = st.scenes.find(s => s.id === st.active);
        return JSON.stringify({
          camp: st.camp,
          active: st.active,
          n: st.scenes.length,
          toks: sc.tokens.map(t => [t.id, t.x, t.y, t.img]),
          map: sc.map,
          grid: sc.grid,
        });
      });
    let disk0 = await hostDisk();
    ok('стол ведущего: карта и 20 токенов файлами', /vttimg:/.test(disk0) && JSON.parse(disk0).toks.length === 20);
    await h.evaluate(([port, c]) => api.netHostStart({ port, pw: '', name: 'Мастер', campId: c }), [PORT, camp]);
    await sleep(800);
    // 1) первое подключение по медленной связи
    PXY.down = PXY.up = 0;
    const t0 = Date.now();
    await p.evaluate(px => api.netConnect({ url: '127.0.0.1:' + px, pw: '', name: 'Вася' }).catch(e => String(e)), PX);
    const tIn = await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре');
    const tIn0 = Date.now() - t0;
    const tTab = await wait(async () => {
      const t = await p.evaluate(() => api.netTableLast());
      return t && t.scene && t.scene.tokens && t.scene.tokens.length === 20;
    });
    const tTab0 = Date.now() - t0;
    // все докачано: к игроку ничего не идет 3 секунды
    await wait(async () => Date.now() - PXY.last > 3000, 120000);
    const tAll = PXY.last - t0;
    console.log(
      `ПЕРВОЕ ПОДКЛЮЧЕНИЕ (задержка ${LAT} мс в одну сторону, ${KBPS} КБ/с): в игре через ${(tIn0 / 1000).toFixed(1)} с, стол с токенами через ${(tTab0 / 1000).toFixed(1)} с, все картинки через ${(tAll / 1000).toFixed(1)} с; к игроку ${(PXY.down / 1024).toFixed(0)} КБ, от игрока ${(PXY.up / 1024).toFixed(0)} КБ`
    );
    ok('медленная связь: игрок в игре', tIn > 0, tIn0 + ' мс');
    ok('медленная связь: стол с 20 токенами у игрока', tTab > 0, tTab0 + ' мс');
    const pmap = await p.evaluate(async () => {
      const t = await api.netTableLast();
      return t && t.scene ? String(t.scene.map || '').slice(0, 30) : '';
    });
    ok('у игрока карта сцены', !!pmap, pmap);
    // 2) обрыв посреди игры: связь рвется, игрок возвращается сам
    for (const s of PXY.socks) s.destroy();
    const tBack = await wait(async () => {
      const s = (await p.evaluate(() => api.netStatus())).client;
      return s.state === 'в игре' && s.on;
    }, 60000);
    ok('обрыв в игре: игрок вернулся сам (без «Подключиться»)', tBack > 0, tBack + ' мс');
    // ход игрока после возврата доходит до ведущего (токен его персонажа не нужен: метка на карте)
    const sent = await p.evaluate(() => (api.netPing ? api.netPing({ x: 500, y: 500 }) : null)).catch(() => null);
    ok(
      'после возврата связь работает в обе стороны',
      await wait(async () => (await h.evaluate(() => api.netStatus())).host.players.some(x => x.name === 'Вася'), 15000),
      String(sent)
    );
    // 3) обрыв посреди рукопожатия: связь рвется на n-м байте к игроку (60 — посреди ответа HTTP на переход к
    // WebSocket, 300 — после перехода, до приветствия ведущего целиком, 2048 — посреди приветствия) — повтор проходит сам
    for (const cut of [60, 300, 2048]) {
      await p.evaluate(() => api.netLeave());
      await sleep(800);
      PXY.down = 0;
      PXY.cut = cut;
      const r3 = await p.evaluate(
        px =>
          api.netConnect({ url: '127.0.0.1:' + px, pw: '', name: 'Вася' }).then(
            () => 'ok',
            e => String(e)
          ),
        PX
      );
      const t3 = await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре', 30000);
      ok(`обрыв рукопожатия на ${cut}-м байте: подключение повторилось и прошло`, t3 > 0 && PXY.cut === 0, r3);
      PXY.cut = 0;
    }
    // 3б) счетчик: ведущий передвинул токен (отпустил) — игроку одно сообщение стола, на диск одна запись сцены
    await sleep(3000);
    await h.evaluate(() => (api.netStatsReset(), api.dbgIo(true)));
    await h.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens[0];
      t.x += 70;
      VTT.Table.kit.save();
    });
    await sleep(2500);
    const ns = await h.evaluate(() => api.netStats()),
      io = await h.evaluate(() => api.dbgIo(true)),
      cl = ns.clients[0] || {},
      wr = Object.entries(io.by).filter(([k]) => /^w:store-table/.test(k));
    console.log(`ХОД ТОКЕНА: игроку ${cl.msgs} сообщ. ${((cl.out || 0) / 1024).toFixed(1)} КБ; записей на диск ${JSON.stringify(io.by)}`);
    ok(
      'ход токена: игроку одно сообщение стола (разница)',
      // считаются только сообщения стола: список игроков (раз в 5 с) и музыка (раз в 15 с) идут сами по себе;
      // одна разница — около 150 байт, две — вдвое больше
      Object.keys(cl.types || {})
        .filter(k => /^(table|tdiff|big)/.test(k))
        .join() === 'tdiff' && cl.types.tdiff < 250,
      JSON.stringify(cl.types)
    );
    ok('ход токена: на диск одна запись сцены', wr.length === 1 && wr[0][1] === 1, JSON.stringify(io.by));
    disk0 = await hostDisk();
    // 4) стол ведущего после всего — тот же (игрок не переписал его своим)
    await sleep(1500);
    const disk1 = await hostDisk();
    ok('стол ведущего на диске не изменился', disk0 === disk1, disk0 === disk1 ? '' : disk1.slice(0, 200));
    const mem = await h.evaluate(() => VTT.Table._dbg().sc.tokens.length);
    ok('стол ведущего в памяти: 20 токенов', mem === 20, mem);
    ok('нет ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
    proxy.close();
  }
  const good = res.filter(Boolean).length;
  console.log(`net6: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
