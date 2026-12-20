// Встречные правки в сетевой игре по аудиту сохранения 17.12.2026 (решение автора 16.12.2026: главнее ведущий, версия
// игрока — в истории версий). Две копии приложения из исходников, у каждой свои данные:
// - ведущий пишет того же персонажа дважды одной копией (без правок игрока) — ложного «поверх правки игрока» нет;
// - игрок пишет старую копию листа (прочитанную до правки ведущего) — она не уходит ведущему и не ложится на диск,
//   версия игрока — в истории у игрока и у ведущего;
// - обычная правка игрока после перечитывания проходит, следующая — тоже (номер версии из ответа);
// - ведущий пишет старую копию поверх принятой правки игрока — правка игрока в истории у ведущего.
// Запуск: node tools/tests/net7.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30981;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net7-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net7-p-')),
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
  const rd = (ud, id) => JSON.parse(fs.readFileSync(path.join(ud, 'characters', id + '.json'), 'utf8'));
  const hist = (ud, id) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(ud, 'history', id + '.json'), 'utf8'));
    } catch (e) {
      return [];
    }
  };
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(() =>
      api.charSave({ id: 'n7', name: 'Герой', system: 'gurps4', data: { total: 150 }, fields: {}, netAccess: { mode: 'all', who: [] } })
    );
    await h.evaluate(p => api.netHostStart({ port: p, pw: 'п', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: 'п', name: 'Вася' }), PORT);
    // ведущий выдает персонажа всем (как в net1: доступ по умолчанию) — игрок берет его
    await p.evaluate(() => api.netPick('n7'));
    ok('персонаж у игрока', await wait(() => fs.existsSync(path.join(udP, 'characters', 'n7.json')) && !!rd(udP, 'n7').netHost));
    await p.waitForTimeout(800);

    // 1. ведущий пишет дважды подряд одной копией; правок игрока между ними нет
    const n0 = hist(udH, 'n7').length;
    await h.evaluate(async () => {
      const c = await api.charLoad('n7');
      c.data.hpLost = 1;
      // номер версии в копии не обновляется (своя старая копия ведущего: другое окно, лист до ответа оболочки)
      await api.charSave(c);
      c.data.hpLost = 2;
      await api.charSave(c);
    });
    ok(
      'ведущий: две записи подряд — без снимка «поверх правки игрока»',
      !hist(udH, 'n7')
        .slice(n0)
        .some(x => /Правка игрока до записи ведущего/.test(x.note)),
      hist(udH, 'n7')
        .slice(n0)
        .map(x => x.note)
        .join(' | ')
    );
    ok('игрок получил правку ведущего', await wait(() => (rd(udP, 'n7').data || {}).hpLost === 2));

    // 2. старая копия у игрока: прочитана до третьей правки ведущего
    const stale = await p.evaluate(() => api.charLoad('n7'));
    await h.evaluate(async () => {
      const c = await api.charLoad('n7');
      c.name = 'Герой (ведущий)';
      await api.charSave(c);
    });
    ok('игрок получил новое имя от ведущего', await wait(() => rd(udP, 'n7').name === 'Герой (ведущий)'));
    const pn0 = hist(udP, 'n7').length,
      hn0 = hist(udH, 'n7').length;
    const rs = await p.evaluate(c => {
      c.name = 'Старая копия игрока';
      return api.charSave(c);
    }, stale);
    ok('старая копия игрока: запись не прошла (stale)', rs && rs.stale === true, JSON.stringify(rs));
    await p.waitForTimeout(1200);
    ok('старая копия игрока: на диске игрока — версия ведущего', rd(udP, 'n7').name === 'Герой (ведущий)', rd(udP, 'n7').name);
    ok('старая копия игрока: у ведущего — его версия', rd(udH, 'n7').name === 'Герой (ведущий)', rd(udH, 'n7').name);
    ok(
      'старая копия игрока: в истории у игрока',
      hist(udP, 'n7')
        .slice(pn0)
        .some(x => /старой копии/.test(x.note) && /Старая копия игрока/.test(x.j)),
      hist(udP, 'n7')
        .map(x => x.note)
        .join(' | ')
    );
    ok(
      'старая копия игрока: в истории у ведущего',
      await wait(() =>
        hist(udH, 'n7')
          .slice(hn0)
          .some(x => /в игре/.test(x.note) && /Старая копия игрока/.test(x.j))
      ),
      hist(udH, 'n7')
        .map(x => x.note)
        .join(' | ')
    );

    // 3. обычная правка игрока после перечитывания проходит; следующая с номером из ответа — тоже
    await p.evaluate(async () => {
      const c = await api.charLoad('n7');
      c.data.fpLost = 3;
      const r = await api.charSave(c);
      if (r && Number.isFinite(r.rev)) c.rev = r.rev;
      window.__n7 = c;
    });
    ok('правка игрока дошла до ведущего', await wait(() => (rd(udH, 'n7').data || {}).fpLost === 3));
    const rs2 = await p.evaluate(async () => {
      const c = window.__n7;
      c.data.fpLost = 4;
      return api.charSave(c);
    });
    ok('вторая правка игрока не считается старой копией', rs2 && !rs2.stale, JSON.stringify(rs2));
    ok('вторая правка игрока дошла до ведущего', await wait(() => (rd(udH, 'n7').data || {}).fpLost === 4));

    // 4. ведущий пишет копию, прочитанную до правки игрока: правка игрока — в историю у ведущего
    const hOld = await h.evaluate(() => api.charLoad('n7'));
    await p.evaluate(async () => {
      const c = await api.charLoad('n7');
      c.data.fpLost = 5;
      await api.charSave(c);
    });
    ok('третья правка игрока дошла', await wait(() => (rd(udH, 'n7').data || {}).fpLost === 5));
    const hn1 = hist(udH, 'n7').length;
    await h.evaluate(c => {
      c.name = 'Ведущий поверх';
      return api.charSave(c);
    }, hOld);
    ok('ведущий главнее: на диске его запись', rd(udH, 'n7').name === 'Ведущий поверх');
    ok(
      'правка игрока — в истории у ведущего',
      hist(udH, 'n7')
        .slice(hn1)
        .some(x => /Правка игрока до записи ведущего/.test(x.note) && /"fpLost":5/.test(x.j)),
      hist(udH, 'n7')
        .slice(hn1)
        .map(x => x.note)
        .join(' | ')
    );
    ok('игрок получил версию ведущего', await wait(() => rd(udP, 'n7').name === 'Ведущий поверх'));
  } catch (e) {
    ok('без исключений', false, e.stack);
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
  }
  const bad = res.filter(x => !x).length;
  console.log(`\n${res.length - bad}/${res.length}`);
  process.exit(bad ? 1 : 0);
})();
