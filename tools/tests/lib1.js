// lib1: папки файлов кампаний и окно выбора картинки (main-lib.js, app/lib-win.js, решения автора 20.12.2026).
// Две копии приложения (Electron из исходников): ведущий с данными рядом с программой (--vtt-portable), игрок — обычный.
// Проверяется: папки кампании (Токены, Карты, Арты, Игроки) и «Общее» создаются; файл, брошенный в папку проводником,
// виден в окне выбора без импорта, новый — по «Обновить»; превью грузится; «Выбрать» дает картинку данных (vttimg://);
// Esc — отмена; пути за пределы папок не проходят (список, файл, превью); игрок по сети видит только папку «Игроки»
// кампании игры и берет оттуда картинку; без ключа соединения сервер ведущего папку не отдает.
// Запуск: node tools/tests/lib1.js
const { _electron } = require('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  http = require('http');
const { elLaunch, ROOT } = require('./el-launch');
const PORT = 30994;
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 300));
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wait = async (f, ms = 30000) => {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try {
      if (await f()) return true;
    } catch (e) {
      /* еще нет */
    }
    await sleep(150);
  }
  return false;
};
const PNG = fs.readFileSync(path.join(ROOT, 'app/assets/cond/bleeding.png')),
  PNG2 = fs.readFileSync(path.join(ROOT, 'app/assets/cond/blessed.png')),
  WEBP = fs.readFileSync(path.join(ROOT, 'app/assets/diary/a/check-on.webp'));
const get = url =>
  new Promise(r => {
    http
      .get(url, x => {
        x.resume();
        r(x.statusCode);
      })
      .on('error', () => r(0));
  });

(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-lib1-base-')),
    udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-lib1-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-lib1-p-'));
  const host = await _electron.launch(elLaunch(null, {}, ['--user-data-dir=' + udH, '--vtt-portable=' + base]));
  const pl = await _electron.launch(elLaunch(null, {}, ['--user-data-dir=' + udP]));
  const errs = [];
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    for (const w of [h, p]) {
      w.on('pageerror', e => errs.push(e.message));
      await w.waitForFunction(() => window.VTT && VTT.state && VTT.state.view, null, { timeout: 30000 });
    }
    await sleep(1200);
    const camp = await h.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const B = L.newCampaign('Папки: проверка', 'gurps4');
      L.save();
      await L.flush();
      return B.id;
    });
    const camps = [{ id: camp, name: 'Папки: проверка' }];
    const roots = await h.evaluate(c => api.libRoots(c), camps);
    const data = path.join(base, 'data'),
      cdir = path.join(data, 'Кампании', 'Папки_ проверка');
    ok(
      'папка кампании с Токены, Карты, Арты, Игроки',
      ['Токены', 'Карты', 'Арты', 'Игроки'].every(s => fs.existsSync(path.join(cdir, s))),
      JSON.stringify(roots)
    );
    ok(
      '«Общее» с Токены, Карты, Арты',
      ['Токены', 'Карты', 'Арты'].every(s => fs.existsSync(path.join(data, 'Общее', s)))
    );
    ok('корень — data рядом с программой', roots && path.resolve(roots.base) === path.resolve(data), roots && roots.base);
    // «проводником»: файлы прямо в папки
    fs.writeFileSync(path.join(cdir, 'Токены', 'гоблин.png'), PNG);
    fs.mkdirSync(path.join(cdir, 'Токены', 'Нежить'), { recursive: true });
    fs.writeFileSync(path.join(cdir, 'Токены', 'Нежить', 'скелет.webp'), WEBP);
    fs.writeFileSync(path.join(cdir, 'Токены', 'заметка.txt'), 'не картинка');
    fs.writeFileSync(path.join(cdir, 'Игроки', 'герой.png'), PNG2);
    fs.writeFileSync(path.join(data, 'Служебное', 'секрет.png'), PNG);
    // переименование папки кампании проводником: по записке программа находит ее и под другим именем
    const L1 = await h.evaluate(c => api.libList('c:' + c[0].id, 'Токены', c), camps);
    ok(
      'список: картинка и вложенная папка, без .txt',
      L1.files.map(f => f.name).join() === 'гоблин.png' && L1.dirs.join() === 'Нежить',
      JSON.stringify(L1)
    );

    // окно выбора: как из любого места программы, где выбирают картинку
    await h.evaluate(() => {
      window.__pick = 'wait';
      api.imgPick({ ref: true }).then(r => (window.__pick = r));
    });
    ok('окно папок открылось вместо окна Windows', await wait(() => h.evaluate(() => !!document.querySelector('#libw .lbw-side'))));
    // окно открывается в текущей кампании или «Общем»: перейти в Токены кампании
    await h.evaluate(c => {
      const b = [...document.querySelectorAll('#libw [data-lbk]')].find(x => x.dataset.lbk === 'c:' + c && x.dataset.lbr === 'Токены');
      b.click();
    }, camp);
    ok(
      'в «Токенах» видна брошенная картинка',
      await wait(() => h.evaluate(() => !!document.querySelector('#libw [data-lbf="Токены/гоблин.png"]')))
    );
    ok(
      'превью загрузилось',
      await wait(() => h.evaluate(() => (document.querySelector('#libw [data-lbf="Токены/гоблин.png"] img') || {}).naturalWidth > 0))
    );
    // новый файл — по «Обновить»
    fs.writeFileSync(path.join(cdir, 'Токены', 'орк.png'), PNG2);
    await h.evaluate(() => document.querySelector('#libw [data-lbre]').click());
    ok('новый файл виден по «Обновить»', await wait(() => h.evaluate(() => !!document.querySelector('#libw [data-lbf="Токены/орк.png"]'))));
    // вложенная папка
    await h.evaluate(() => document.querySelector('#libw .lbw-fold').click());
    ok(
      'вложенная папка открывается',
      await wait(() => h.evaluate(() => !!document.querySelector('#libw [data-lbf="Токены/Нежить/скелет.webp"]')))
    );
    await h.evaluate(() => document.querySelector('#libw .lbw-cr').click());
    await wait(() => h.evaluate(() => !!document.querySelector('#libw .lbw-fold')));
    await h.evaluate(c => {
      const b = [...document.querySelectorAll('#libw [data-lbk]')].find(x => x.dataset.lbk === 'c:' + c && x.dataset.lbr === 'Токены');
      b.click();
    }, camp);
    await wait(() => h.evaluate(() => !!document.querySelector('#libw [data-lbf="Токены/гоблин.png"]')));
    await h.evaluate(() => document.querySelector('#libw [data-lbf="Токены/гоблин.png"]').click());
    const okOn = await h.evaluate(() => !document.querySelector('#libw [data-lbok]').disabled);
    await h.evaluate(() => document.querySelector('#libw [data-lbok]').click());
    ok(
      '«Выбрать» дает картинку данных vttimg://',
      okOn && (await wait(() => h.evaluate(() => /^vttimg:\/\/i\//.test(String(window.__pick)))))
    );
    ok('окно закрылось', await h.evaluate(() => !document.querySelector('#libw')));
    // Esc — отмена
    await h.evaluate(() => {
      window.__pick = 'wait';
      api.imgPick().then(r => (window.__pick = r));
    });
    await wait(() => h.evaluate(() => !!document.querySelector('#libw .lbw-side')));
    await h.keyboard.press('Escape');
    ok('Esc — отмена (null)', await wait(() => h.evaluate(() => window.__pick === null)));
    // пути наружу
    const out = await h.evaluate(async c => {
      const k = 'c:' + c[0].id;
      const a = await api.libList(k, '../../Служебное', c),
        b = await api.libTake(k, '../../Служебное/секрет.png', {}, c),
        d = await api.libTake('common', '..\\Служебное\\секрет.png', {}, c),
        e = await api.libList('common', 'C:/Windows', c);
      let f = 0;
      try {
        const r = await fetch('vttlib://x/?k=common&p=' + encodeURIComponent('../Служебное/секрет.png'));
        f = r.status;
      } catch (err) {
        f = -1;
      }
      return { a: !!a.err, b, d, e: !!e.err, f };
    }, camps);
    ok('пути за пределы папок не проходят', out.a && out.b === null && out.d === null && out.e && out.f !== 200, JSON.stringify(out));

    // сеть: игрок видит только «Игроки» кампании игры
    await h.evaluate(
      ([port, c]) => api.netHostStart({ port, pw: '', name: 'Мастер', campId: c, campName: 'Папки: проверка' }),
      [PORT, camp]
    );
    await sleep(800);
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '', name: 'Вася' }).catch(e => String(e)), PORT);
    ok('игрок в игре', await wait(async () => (await p.evaluate(() => api.netStatus())).client.state === 'в игре'));
    const pr = await p.evaluate(async () => {
      const r = await api.libRoots([]);
      const a = await api.libList('net', ''),
        b = await api.libList('net', '..'),
        c = await api.libTake('net', '../Токены/гоблин.png', {}),
        d = await api.libTake('net', 'герой.png', { ref: true });
      return { net: r.net, a, b, c, d };
    });
    ok('игрок: папка «Игроки» ведущего в окне', pr.net === true);
    ok('игрок: в ней герой.png', pr.a && pr.a.files && pr.a.files.map(f => f.name).join() === 'герой.png', JSON.stringify(pr.a));
    ok('игрок: выше «Игроков» и в «Токены» не пускает', !!(pr.b && pr.b.err) && pr.c === null, JSON.stringify({ b: pr.b, c: pr.c }));
    ok('игрок: взял картинку из «Игроков»', /^vttimg:\/\/i\//.test(String(pr.d)), pr.d);
    // окно выбора у игрока: корень «Ведущий»
    await p.evaluate(() => {
      window.__pick = 'wait';
      api.imgPick({ ref: true }).then(r => (window.__pick = r));
    });
    await wait(() => p.evaluate(() => !!document.querySelector('#libw [data-lbk="net"]')));
    await p.evaluate(() => document.querySelector('#libw [data-lbk="net"]').click());
    ok(
      'игрок: в окне видна картинка ведущего',
      await wait(() => p.evaluate(() => (document.querySelector('#libw [data-lbf="герой.png"] img') || {}).naturalWidth > 0))
    );
    await p.evaluate(() =>
      document.querySelector('#libw [data-lbf="герой.png"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    );
    ok('игрок: двойной щелчок — картинка данных', await wait(() => p.evaluate(() => /^vttimg:\/\/i\//.test(String(window.__pick)))));
    // сервер ведущего без ключа соединения
    const s1 = await get(`http://127.0.0.1:${PORT}/plib/list?rel=`),
      s2 = await get(`http://127.0.0.1:${PORT}/plib/file?rel=${encodeURIComponent('герой.png')}&k=${'0'.repeat(32)}`);
    ok('сервер ведущего без ключа — 404', s1 === 404 && s2 === 404, s1 + ' ' + s2);
    ok('нет ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  } finally {
    await host.close().catch(() => {});
    await pl.close().catch(() => {});
  }
  const bad = res.filter(x => !x).length;
  console.log(bad ? `lib1: ${bad} из ${res.length} не прошли` : `lib1: все ${res.length} прошли`);
  process.exit(bad ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
