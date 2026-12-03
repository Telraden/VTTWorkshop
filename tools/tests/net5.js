// Сетевая игра, 0.040b: нагрузка и качество связи. Две копии приложения (ведущий и игрок).
// Сценарий: 12 токенов с крупными картинками, 200 перемещений токена за 2 секунды, обновление тумана, чат между ними.
// Проверяет: итог у игрока тот же, пакетов и байт мало, сжатие включено, задержка и КБ/с видны, после обрыва связь возвращает состояние.
// Запуск: node tools/tests/net5.js [папка сборки] ; для сравнения «до»: VTT_NET_NOZ=1 (без сжатия)
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30995;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net5-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net5-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 15000) => {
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
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow();
    const p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    ok('игрок подключился', await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре'));
    await h.evaluate(() => VTT.go('table'));
    await sleep(1500);
    // полезная нагрузка стола, как ее собирает стол ведущего (table.js push): токены со ссылками на картинки, крупные части отдельно
    const setup = () => {
      const rnd = n => {
        let s = '';
        const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        for (let i = 0; i < n; i++) s += a[(Math.random() * 64) | 0];
        return s;
      };
      const big = {};
      const toks = [];
      for (let i = 0; i < 12; i++) {
        big['\u0002' + (i + 1)] = 'data:image/png;base64,' + rnd(90000);
        toks.push({
          id: 't' + i,
          name: 'Токен ' + i,
          x: 100 + i * 70,
          y: 200,
          size: 1,
          color: '#2fb8ff',
          img: '\u0002' + (i + 1),
          hp: { v: 10, max: 10 },
        });
      }
      window.__net5 = { big, toks, n: 0, expl: 'data:image/png;base64,' + rnd(120000), fog: 'data:image/png;base64,' + rnd(120000) };
    };
    await h.evaluate(setup);
    const burst = () =>
      h.evaluate(async () => {
        const S = window.__net5,
          SAME = '\u0002same';
        let last = null;
        const t0 = Date.now();
        for (let i = 0; i < 200; i++) {
          S.n++;
          S.toks[0].x = 100 + S.n * 3;
          S.toks[0].y = 200 + (S.n % 7) * 5;
          // каждое 20-е обновление — новое разведанное (туман), как при ходе токена по карте
          const fogNew = S.n % 20 === 0;
          if (fogNew) S.expl = S.expl.slice(0, 30) + String(S.n) + S.expl.slice(30 + String(S.n).length);
          const payload = {
            scene: {
              id: 's1',
              name: 'Нагрузка',
              grid: { size: 70 },
              tokens: JSON.parse(JSON.stringify(S.toks)),
              explored: fogNew ? S.expl : SAME,
              fogMask: SAME,
            },
            curtain: null,
            roll: null,
            chars: {},
            pscenes: [{ id: 's1', name: 'Нагрузка' }],
            lead: 's1',
            pull: 0,
            // крупные части уходят один раз (стол отправляет их при первом упоминании)
            big: i === 0 && S.n <= 200 ? S.big : {},
          };
          last = payload;
          api.tablePush(payload);
          await new Promise(r => setTimeout(r, 10));
        }
        S.last = { x: S.toks[0].x, y: S.toks[0].y, expl: S.expl, ms: Date.now() - t0 };
        return S.last.ms;
      });
    // первый полный стол + картинки, чтобы измерять только поток перемещений
    await h.evaluate(() => api.netStatsReset());
    const ms = await burst();
    await sleep(1500);
    const st = await h.evaluate(() => api.netStats());
    const c = st.clients[0] || {};
    const secs = ms / 1000;
    console.log(
      `НАГРУЗКА: ${ms} мс на 200 обновлений; игроку ушло ${c.msgs} сообщений, ${(c.out / 1024).toFixed(0)} КБ на проводе (${(c.raw / 1024).toFixed(0)} КБ до сжатия), типы:`,
      JSON.stringify(c.types)
    );
    console.log(`          сообщений/с: ${(c.msgs / secs).toFixed(1)}; КБ/с на проводе: ${(c.out / 1024 / secs).toFixed(0)}`);
    const got = await p.evaluate(async () => {
      const t = await api.netTableLast();
      const sc = t && t.scene;
      const tk = sc && sc.tokens ? sc.tokens.find(x => x.id === 't0') : null;
      return tk ? { x: tk.x, y: tk.y, n: sc.tokens.length, expl: sc.explored && sc.explored.length } : null;
    });
    const want = await h.evaluate(() => ({ x: window.__net5.last.x, y: window.__net5.last.y }));
    ok(
      'итог у игрока тот же: токен на месте, все 12 токенов',
      got && got.x === want.x && got.y === want.y && got.n === 12,
      JSON.stringify([got, want])
    );
    ok('разведанное у игрока дошло целиком', got && got.expl > 100000, String(got && got.expl));
    // лимит: не больше 40 сообщений в секунду игроку и разумный объем
    ok('сообщений игроку меньше 40 в секунду', c.msgs / secs < 40, (c.msgs / secs).toFixed(1));
    ok('сжатие включено у игрока (если не отключено проверкой)', process.env.VTT_NET_NOZ ? !c.z : c.z === true, String(c.z));
    ok('задержка и КБ/с измеряются', typeof c.kbps === 'number' && c.q, JSON.stringify({ kbps: c.kbps, q: c.q, rtt: c.rtt }));
    // чат не ждет тяжелого стола: во время нагрузки сообщение доходит быстро
    await h.evaluate(() => {
      window.__net5chat = Date.now();
    });
    const burst2 = burst();
    await sleep(300);
    await h.evaluate(() => api.netChat({ id: 'net5-c1', t: Date.now(), kind: 'text', text: 'пинг-тест', who: 'Мастер', vis: 'all' }));
    const t0 = Date.now();
    const gotChat = await wait(
      async () => await p.evaluate(() => (VTT.Chat && VTT.Chat.msgs ? VTT.Chat.msgs.some(m => m.id === 'net5-c1') : false)),
      8000
    );
    const lat = Date.now() - t0;
    ok('чат во время нагрузки доходит быстро (до 1,5 с)', gotChat && lat < 1500, lat + ' мс');
    await burst2;
    // 8 игроков: рассылка одной сериализацией на всех — загрузка ведущего растет не пропорционально числу игроков
    const WS = require('ws');
    const cpu = () => host.evaluate(() => process.cpuUsage()).then(u => (u.user + u.system) / 1000);
    const c1a = await cpu();
    await burst();
    const one = (await cpu()) - c1a;
    const raws = [];
    for (let i = 0; i < 7; i++) {
      const r = { msgs: 0, bytes: 0, tab: 0 };
      r.ws = new WS('ws://127.0.0.1:' + PORT + '/vtt');
      r.ws.on('open', () => r.ws.send(JSON.stringify({ t: 'hello', v: 2, z: 1, pw: '', name: 'Бот' + i, key: 'bot' + i })));
      r.ws.on('message', (d, bin) => {
        r.msgs++;
        r.bytes += d.length;
        if (!bin) {
          try {
            const m = JSON.parse(String(d));
            if (m.t === 'table' || m.t === 'tdiff') r.tab++;
          } catch (e) {
            /* не JSON */
          }
        } else r.tab++;
      });
      raws.push(r);
    }
    await sleep(2500);
    const c8a = await cpu();
    await burst();
    const eight = (await cpu()) - c8a;
    await sleep(800);
    console.log(
      `8 ИГРОКОВ: нагрузка ведущего (процесс стола) ${one.toFixed(0)} мс процессора при 1 игроке, ${eight.toFixed(0)} мс при 8; получили у ботов: ${raws.map(r => r.tab).join('/')} сообщений стола`
    );
    ok(
      'все 7 дополнительных игроков получают стол',
      raws.every(r => r.tab > 10),
      raws.map(r => r.tab).join(',')
    );
    ok(
      'нагрузка ведущего при 8 игроках меньше чем в 4 раза выше, чем при одном',
      eight < Math.max(one, 50) * 4,
      `${one.toFixed(0)} → ${eight.toFixed(0)} мс`
    );
    for (const r of raws) r.ws.close();
    // обрыв связи и возврат: состояние восстанавливается полной сценой
    await p.evaluate(() => api.netLeave());
    await sleep(500);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    ok('игрок вернулся в игру', await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре'));
    const back = await wait(async () => {
      const t = await p.evaluate(() => api.netTableLast());
      const tk = t && t.scene && t.scene.tokens ? t.scene.tokens.find(x => x.id === 't0') : null;
      const w = await h.evaluate(() => ({ x: window.__net5.last.x }));
      return tk && tk.x === w.x;
    }, 15000);
    ok('после возврата связи стол восстановлен (resync)', back);
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
  }
  const good = res.filter(Boolean).length;
  console.log(`net5: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
