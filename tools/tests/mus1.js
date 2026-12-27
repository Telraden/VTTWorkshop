// Плейлисты (замечание автора 27.12.2026: «по порядку постоянно на 1 выдает»): порядок с выбранной дорожки, «Вперемешку»,
// «Одна дорожка по кругу», «Список по кругу», удаление и сортировка на ходу. Нужен сервер на 8765: node tools/tests/mus1.js
const { chromium } = require('playwright');
let bad = 0,
  n = 0;
const ok = (name, c, x) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c ? '' : ' ' + JSON.stringify(x)));
};
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1440, height: 900 } }),
    errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  // вместо звука — запись: дорожку заканчивает проверка
  await p.addInitScript(() => {
    window.__au = [];
    window.Audio = class {
      constructor(u) {
        this.src = u;
        this.paused = true;
        this.volume = 1;
        window.__au.push(this);
      }
      play() {
        this.paused = false;
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
      removeAttribute() {}
      addEventListener() {}
      load() {}
    };
  });
  await p.goto('http://localhost:8765/index.html');
  await p.waitForFunction(() => window.VTT && VTT.go);
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    await VTT.go('table');
    await new Promise(r => setTimeout(r, 1500));
    if (VTT.Sound.load) await VTT.Sound.load();
    const S = VTT.Sound.data;
    S.files = [1, 2, 3, 4, 5].map(i => ({ id: 'f' + i, name: '0' + i, src: 'x/' + i + '.mp3' }));
    S.lists = [{ id: 'L', name: 'W3', tracks: [1, 2, 3, 4, 5].map(i => ({ id: 't' + i, fid: 'f' + i })) }];
  });
  await p.click('.tb-tabs [data-ttab="music"]');
  await p.waitForSelector('[data-tpane="music"] [data-sk="lplay"]', { timeout: 5000 });
  const nap = ms => p.waitForTimeout(ms),
    cur = () => p.evaluate(() => VTT.Sound.state().music.track),
    live = () => p.evaluate(() => window.__au.filter(a => !a.paused && a.onended).length),
    // браузер: у зацикленной дорожки конца нет
    end = async () => {
      await p.evaluate(() => {
        const a = window.__au.filter(x => !x.paused && x.onended).pop();
        if (a && !a.loop) ((a.paused = true), a.onended());
      });
      await nap(60);
      return cur();
    },
    start = async t => (await p.click(`[data-tpane="music"] .snd-trs [data-sk="lplay"][data-id2="${t}"]`), await nap(60), cur()),
    mode = async m => (await p.selectOption('[data-tpane="music"] [data-sv="lmode"]', m), await nap(60)),
    run = async k => {
      const o = [];
      for (let i = 0; i < k; i++) o.push(await end());
      return o.join(' ');
    };
  ok(
    'подписи режимов',
    (await p.$$eval('[data-tpane="music"] [data-sv="lmode"] option', L => L.map(x => x.textContent).join('|'))) ===
      'По порядку|Вперемешку|Одна дорожка по кругу'
  );
  ok('щелчок по третьей дорожке', (await start('t3')) === 't3', await cur());
  let r = await run(5);
  ok('по порядку с третьей: 4, 5, снова с первой', r === 't4 t5 t1 t2 t3', r);
  ok('играет одна дорожка', (await live()) === 1, await live());
  await p.uncheck('[data-tpane="music"] [data-sv="lloop"]');
  await start('t4');
  r = [await end(), await end()];
  ok('«Список по кругу» снят: после последней — тишина', r[0] === 't5' && r[1] === '' && (await live()) === 0, r);
  await p.check('[data-tpane="music"] [data-sv="lloop"]');
  // одна дорожка
  await start('t2');
  await mode('one');
  ok('одна дорожка: та же и дальше', (await run(3)) === 't2 t2 t2', await cur());
  ok('у одной дорожки нет флажка «Список по кругу»', !(await p.$('[data-tpane="music"] [data-sv="lloop"]')));
  await mode('seq');
  r = await run(2);
  ok('обратно «По порядку» на ходу: следующая, а не первая', r === 't3 t4', r);
  // вперемешку
  await mode('shuffle');
  r = (await run(4)).split(' ');
  ok('вперемешку: остальные по разу', new Set(['t4', ...r]).size === 5, r);
  const last = r[3];
  r = (await run(5)).split(' ');
  ok('вперемешку: новый круг — все по разу и не с той же', new Set(r).size === 5 && r[0] !== last, [last, r]);
  // правка списка на ходу
  await mode('seq');
  await start('t2');
  await p.click('[data-tpane="music"] [data-sk="ltrdel"][data-id2="t2"]');
  await nap(80);
  ok('убрали играющую: включилась следующая', (await cur()) === 't3', await cur());
  await p.evaluate(() => VTT.Sound.data.lists[0].tracks.reverse());
  r = await run(2);
  ok('порядок списка поменяли: следующая — по новому порядку', r === 't1 t5', r);
  // файлов нет: перебор останавливается
  await p.evaluate(() => (VTT.Sound.data.files.length = 0));
  await end();
  ok('файлы пропали: остановка без бесконечного перебора', (await cur()) === '' && (await live()) === 0, await cur());
  ok('ошибок страницы нет', !errs.length, errs);
  await b.close();
  console.log(`mus1: ${n - bad} из ${n}`);
  process.exit(bad ? 1 : 0);
})().catch(e => (console.error(e), process.exit(1)));
