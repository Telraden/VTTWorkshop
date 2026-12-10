// Мастерская токенов: удаление фона (палочка, по всей картинке, ластик, «вернуть», отмена), пакет в библиотеку,
// бумажные фигурки, сторона токена на столе.
// Запуск (нужен сервер): node tools/tests/tkx1.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto(URL);
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    // картинка 200×200: белый фон, синий круг r=60 в центре, внутри круга белая точка r=8 (не связана с фоном)
    const pngOf = async (fill, dot = true) =>
      Buffer.from(
        await p.evaluate(
          ([fill, dot]) => {
            const c = document.createElement('canvas');
            c.width = c.height = 200;
            const g = c.getContext('2d');
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, 200, 200);
            g.fillStyle = fill;
            g.beginPath();
            g.arc(100, 100, 60, 0, 7);
            g.fill();
            if (dot) {
              g.fillStyle = '#ffffff';
              g.beginPath();
              g.arc(100, 100, 8, 0, 7);
              g.fill();
            }
            return c.toDataURL('image/png').split(',')[1];
          },
          [fill, dot]
        ),
        'base64'
      );
    await p.evaluate(() => VTT.go('tokens'));
    await p.waitForTimeout(900);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-tka="img"]')]);
    await fc.setFiles({ name: 'test.png', mimeType: 'image/png', buffer: await pngOf('#2050c0') });
    await p.waitForTimeout(400);
    await p.click('[data-tka="cut"]');
    await p.waitForSelector('.tkc canvas');
    ok('правка фона открыта, поле токена спрятано', await p.$eval('.tk-main', e => e.hidden));
    // прозрачность пикселя рабочей копии (рабочий размер = 200, картинка меньше предела)
    const alpha = (x, y) => p.$eval('.tkc canvas', (c, [x, y]) => c.getContext('2d').getImageData(x, y, 1, 1).data[3], [x, y]);
    const at = async (x, y) => {
      const r = await p.$eval('.tkc canvas', c => {
        const b = c.getBoundingClientRect();
        return [b.x, b.y, b.width / c.width];
      });
      return [r[0] + (x + 0.5) * r[2], r[1] + (y + 0.5) * r[2]];
    };
    const click = async (x, y) => p.mouse.click(...(await at(x, y)));
    await click(5, 5);
    ok('палочка: щелкнутый цвет стал прозрачным', (await alpha(5, 5)) === 0 && (await alpha(195, 195)) === 0);
    ok('палочка: синий круг остался', (await alpha(100, 60)) === 255);
    ok('палочка: белая точка внутри круга не тронута (не связана)', (await alpha(100, 100)) === 255);
    await p.click('[data-tkca="undo"]');
    ok('отмена возвращает пиксели', (await alpha(5, 5)) === 255);
    await p.check('[data-tkcv="all"]');
    await click(5, 5);
    ok('по всей картинке: белая точка внутри тоже ушла', (await alpha(100, 100)) === 0 && (await alpha(5, 5)) === 0);
    // ластик и «вернуть» мазком по синему
    await p.click('[data-tkc="erase"]');
    const [x0, y0] = await at(70, 70),
      [x1, y1] = await at(130, 70);
    await p.mouse.move(x0, y0);
    await p.mouse.down();
    await p.mouse.move(x1, y1, { steps: 6 });
    await p.mouse.up();
    ok('ластик стирает', (await alpha(100, 70)) === 0);
    await p.click('[data-tkc="restore"]');
    await p.mouse.move(x0, y0);
    await p.mouse.down();
    await p.mouse.move(x1, y1, { steps: 6 });
    await p.mouse.up();
    ok('«вернуть» восстанавливает', (await alpha(100, 70)) === 255);
    await p.click('[data-tkca="undo"]');
    ok('отмена мазка «вернуть»', (await alpha(100, 70)) === 0);
    await p.click('[data-tkca="done"]');
    await p.waitForTimeout(300);
    const src = await p.evaluate(() => VTT.Tokens._dbg().st.src.slice(0, 22));
    ok(
      '«Готово»: картинка токена — PNG с прозрачностью, поле токена снова видно',
      src === 'data:image/png;base64,' && !(await p.$eval('.tk-main', e => e.hidden)),
      src
    );
    // пакет: три файла в библиотеку, подпись из имени
    await p.click('[data-tkm="batch"] > summary');
    await p.setInputFiles('[data-tkb="files"]', [
      { name: 'goblin_archer.png', mimeType: 'image/png', buffer: await pngOf('#208060', false) },
      { name: 'orc-chief.png', mimeType: 'image/png', buffer: await pngOf('#603090', false) },
      { name: 'wolf.png', mimeType: 'image/png', buffer: await pngOf('#305070', false) },
    ]);
    await p.waitForFunction(() => VTT.Tokens._dbg().lib.length === 3, null, { timeout: 8000 }).catch(() => {});
    const L = await p.evaluate(() => VTT.Tokens._dbg().lib.map(t => [t.name, t.png.slice(0, 14), t.recipe.label]));
    ok('пакет: 3 токена в библиотеке', L.length === 3, JSON.stringify(L.map(x => x[0])));
    ok(
      'пакет: подпись из имени файла',
      L.some(x => x[0] === 'goblin archer' && x[2] === 'goblin archer') && L.every(x => x[1] === 'data:image/png')
    );
    ok('пакет: сохранено в kv tokens', (await p.evaluate(() => JSON.parse(localStorage.getItem('forge:kv:tokens')).length)) === 3);
    ok('пакет: полоска хода дошла до конца', /Готово: 3/.test(await p.textContent('.tk-prog')));
    ok('пакет: миниатюры в библиотеке', (await p.$$('.tk-lib .tk-it')).length === 3);
    // бумажные фигурки: все источники, по 2 копии
    await p.click('[data-tkm="minis"] > summary');
    await p.waitForSelector('[data-mna="all"]');
    await p.click('[data-mna="all"]');
    await p.fill('[data-mn="copies"]', '2');
    await p.dispatchEvent('[data-mn="copies"]', 'change');
    await p.click('[data-mna="show"]');
    const m = await p.evaluate(() => ({
      src: document.querySelectorAll('.mn-it').length,
      st: document.querySelectorAll('.mn-pv .mn-st').length,
      pg: document.querySelectorAll('.mn-pv .mn-pg').length,
      faces: document.querySelectorAll('.mn-pv .mn-st:first-child .mn-face').length,
      back: document.querySelectorAll('.mn-pv .mn-st:first-child .mn-back').length,
      bases: document.querySelectorAll('.mn-pv .mn-st:first-child .mn-base').length,
      w: Math.round(document.querySelector('.mn-pv .mn-st').getBoundingClientRect().width / 0.42),
    }));
    ok('фигурки: на листе N = источники × копии', m.src >= 3 && m.st === m.src * 2, JSON.stringify(m));
    ok('фигурки: лицо, оборот и два клапана', m.faces === 2 && m.back === 1 && m.bases === 2);
    ok('фигурки: ширина — клетка 1 дюйм (~96 px)', Math.abs(m.w - 96) <= 3, m.w);
    const per = await p.evaluate(async () => (await import('./tokens-minis.js')).minisLayout({ cell: '25.4', tall: '1.5' }).per);
    ok('фигурки: листов столько, сколько нужно', m.pg === Math.ceil(m.st / per), `на лист ${per}, листов ${m.pg}`);
    // поворот рамки: ползунок с полем и сбросом, PNG без обрезки по краю, библиотека и пакет
    ok(
      'поворот рамки: ползунок, поле и сброс',
      !!(await p.$('[data-tk="frot"]')) && !!(await p.$('[data-tkn="frot"]')) && !!(await p.$('[data-tkr="frot"]'))
    );
    // края PNG: сколько непрозрачных пикселей на рамке холста (0 — ничего не обрезано) и есть ли рисунок у верхнего или левого края (рамка не сжалась)
    const edges = (size = 512) =>
      p.evaluate(
        size =>
          new Promise(res => {
            const S = { ...VTT.Tokens._dbg().st, bg: 'none', src: '', label: '', size },
              i = new Image();
            i.onload = () => {
              const c = document.createElement('canvas');
              c.width = c.height = size;
              const g = c.getContext('2d');
              g.drawImage(i, 0, 0);
              const d = g.getImageData(0, 0, size, size).data,
                a = (x, y) => d[(y * size + x) * 4 + 3];
              let edge = 0,
                near = 0;
              for (let t = 0; t < size; t++) edge += (a(t, 0) > 0) + (a(t, size - 1) > 0) + (a(0, t) > 0) + (a(size - 1, t) > 0);
              for (let x = 0; x < size; x++) for (let y = 0; y < size * 0.04; y++) near += (a(x, y) > 0) + (a(y, x) > 0);
              res({ edge, near });
            };
            i.src = VTT.Tokens.png(S);
          }),
        size
      );
    const setRot = async v => {
      await p.fill('[data-tkn="frot"]', String(v));
      await p.dispatchEvent('[data-tkn="frot"]', 'input');
    };
    await p.selectOption('[data-tk="shape"]', 'square');
    await p.selectOption('[data-tk="ring"]', 'metal');
    await setRot(45);
    ok('поворот рамки: значение в настройках', (await p.evaluate(() => VTT.Tokens._dbg().st.frot)) === 45);
    ok('поворот рамки: ползунок идет за полем', (await p.$eval('[data-tk="frot"]', e => e.value)) === '45');
    for (const [shape, deg] of [
      ['square', 45],
      ['square', 20],
      ['hex', 30],
      ['hex', 17],
      ['oct', 10],
      ['wave', 33],
    ]) {
      await p.selectOption('[data-tk="shape"]', shape);
      await setRot(deg);
      const e1 = await edges(512),
        e2 = await edges(2048);
      ok(`поворот рамки: ${shape} ${deg}° — не обрезана (512 и 2048)`, !e1.edge && !e2.edge && e1.near > 0, JSON.stringify([e1, e2]));
    }
    // готовая рамка-картинка: квадратная и шестиугольная, повернутые, тоже не выходят за край
    await p.selectOption('[data-tk="ring"]', 'custom');
    await p.click('[data-tfr]');
    for (const [shape, deg] of [
      ['square', 45],
      ['hex', 30],
    ]) {
      await p.selectOption('[data-tk="shape"]', shape);
      await setRot(deg);
      await p.waitForFunction(() => {
        const i = new Image();
        i.src = VTT.Tokens._dbg().st.frame;
        return i.decode().then(() => true);
      });
      await p.waitForTimeout(300);
      const e1 = await edges(512);
      ok(`поворот рамки: готовая рамка ${shape} ${deg}° — не обрезана`, !e1.edge && e1.near > 0, JSON.stringify(e1));
    }
    await p.selectOption('[data-tk="ring"]', 'metal');
    // повернутый шестиугольник отличается от неповернутого
    await p.selectOption('[data-tk="shape"]', 'hex');
    await setRot(0);
    const h0 = await p.evaluate(() => VTT.Tokens.png({ ...VTT.Tokens._dbg().st, size: 256 }));
    await setRot(30);
    const h30 = await p.evaluate(() => VTT.Tokens.png({ ...VTT.Tokens._dbg().st, size: 256 }));
    ok('поворот рамки: рисунок меняется', h0 !== h30);
    await p.click('[data-tkr="frot"]');
    ok(
      'поворот рамки: сброс к 0',
      (await p.evaluate(() => VTT.Tokens._dbg().st.frot)) === 0 && (await p.$eval('[data-tkn="frot"]', e => e.value)) === '0'
    );
    // пакет берет поворот рамки из текущих настроек
    await setRot(30);
    await p.setInputFiles('[data-tkb="files"]', [{ name: 'bat.png', mimeType: 'image/png', buffer: await pngOf('#405060', false) }]);
    await p.waitForFunction(() => VTT.Tokens._dbg().lib.length === 4, null, { timeout: 8000 }).catch(() => {});
    ok('поворот рамки: пакет записывает поворот в рецепт', (await p.evaluate(() => VTT.Tokens._dbg().lib[0].recipe.frot)) === 30);
    // токен из библиотеки открывается со своим поворотом; прежний токен без поля — с поворотом 0
    await setRot(0);
    await p.click(`[data-tkl="${await p.evaluate(() => VTT.Tokens._dbg().lib[0].id)}"]`);
    ok('поворот рамки: из библиотеки — со своим поворотом', (await p.evaluate(() => VTT.Tokens._dbg().st.frot)) === 30);
    const oldId = await p.evaluate(() => {
      const t = VTT.Tokens._dbg().lib[1];
      delete t.recipe.frot;
      return t.id;
    });
    await p.click(`[data-tkl="${oldId}"]`);
    ok('поворот рамки: прежний токен без поля — поворот 0', (await p.evaluate(() => VTT.Tokens._dbg().st.frot)) === 0);
    // сторона на столе
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    await p.evaluate(() => {
      const { sc } = VTT.Table._dbg();
      sc.grid.size = 70;
      sc.fog = false;
      sc.tokens = [
        { id: 'en', name: 'Статист', x: 140, y: 140, size: 1 },
        { id: 'pc', name: 'Свой', pc: true, x: 280, y: 140, size: 1 },
      ];
    });
    const side = await p.evaluate(async () => {
      const S = await import('./token-side.js'),
        [en, pc] = VTT.Table._dbg().sc.tokens;
      return [S.sideOf(en), S.sideOf(pc), S.sideColor(en), S.sideColor({ side: 'secret' }, true)];
    });
    ok('сторона по умолчанию: статист — враг, игрок — союзник', side[0] === 'enemy' && side[1] === 'ally', side.join(' '));
    ok('скрытого игроки видят как нейтрала', side[3] === '#7f95ad');
    const pt = await p.evaluate(() => {
      const { view } = VTT.Table._dbg(),
        r = document.querySelector('.tb-cv').getBoundingClientRect();
      return [r.x + view.x + 175 * view.s, r.y + view.y + 175 * view.s];
    });
    await p.mouse.click(pt[0], pt[1]);
    await p.waitForSelector('[data-tt="side"]');
    await p.selectOption('[data-tt="side"]', 'neutral');
    await p.waitForTimeout(300);
    const t = await p.evaluate(async () => {
      const S = await import('./token-side.js'),
        en = VTT.Table._dbg().sc.tokens[0];
      return [en.side, S.sideColor(en)];
    });
    ok('панель токена: сторона записана в данные токена', t[0] === 'neutral' && t[1] === '#7f95ad', t.join(' '));
    // кольцо на холсте: снять выбор щелчком по пустому месту и проверить цвет пикселя на кольце
    const empty = await p.evaluate(() => {
      const { view } = VTT.Table._dbg(),
        r = document.querySelector('.tb-cv').getBoundingClientRect();
      return [r.x + view.x + 600 * view.s, r.y + view.y + 600 * view.s];
    });
    await p.mouse.click(empty[0], empty[1]);
    await p.waitForTimeout(300);
    const px = await p.evaluate(() => {
      const { view } = VTT.Table._dbg(),
        c = document.querySelector('.tb-cv'),
        k = c.width / c.getBoundingClientRect().width,
        x = Math.round((view.x + 175 * view.s) * k),
        y = Math.round((view.y + (140 + 2.5) * view.s) * k),
        d = c.getContext('2d').getImageData(x, y - 2, 1, 5).data;
      // из пяти пикселей по вертикали — ближайший к цвету нейтрала (#7f95ad): это кольцо, остальное — заливка или фон
      const dist = (r, g, b) => Math.abs(r - 0x7f) + Math.abs(g - 0x95) + Math.abs(b - 0xad);
      let best = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) if (dist(d[i], d[i + 1], d[i + 2]) < dist(...best)) best = [d[i], d[i + 1], d[i + 2]];
      return best;
    });
    ok(
      'кольцо нейтрала на холсте серо-синее',
      Math.abs(px[0] - 0x7f) < 30 && Math.abs(px[1] - 0x95) < 30 && Math.abs(px[2] - 0xad) < 30,
      px.join(',')
    );
  } catch (e) {
    ok('сценарий без сбоя', false, e.message);
  }
  ok('нет ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `tkx1: FAIL ${bad} из ${res.length}` : `tkx1: OK ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
