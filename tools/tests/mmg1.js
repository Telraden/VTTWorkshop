// Картограф: генератор подземелий и пещер (комнаты, двери, «Еще раз», один шаг отмены, зерно), номера комнат и ключ
// (не уходят на стол и в печать для игроков), вид подземелья (штриховка, тень, стены от руки, скругление),
// линейка масштаба и роза ветров, печать в масштабе (листы, нахлест, проверочный квадрат, ключ),
// путь по гексам на карте региона, река по высотам. Снимки: mmg1-gen.png, mmg1-look.png.
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/mmg1.js
// Адрес: VTT_URL (по умолчанию http://localhost:8765/index.html)
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 })).newPage();
  const errs = [],
    out = [];
  const ok = (name, v) => out.push((v ? 'OK   ' : 'FAIL ') + name);
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await p.waitForTimeout(500);
  const M = () => p.evaluate(() => JSON.parse(JSON.stringify(VTT.Maps._dbg().M)));
  const steps = () => p.evaluate(() => VTT.Maps._dbg().steps);
  const all = m => m.layers.flatMap(l => l.items);
  const cellsKey = m => m.layers.map(l => (l.cells || []).slice().sort().join(';')).join('|');
  const at = async (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const s = document.querySelector('.mm-svg'),
          r = s.getBoundingClientRect(),
          v = VTT.Maps._dbg().view;
        return [r.left + (x - v.x) * v.s, r.top + (y - v.y) * v.s];
      },
      [x, y]
    );
  const clickMap = async (x, y) => {
    await p.mouse.click(...(await at(x, y)));
    await p.waitForTimeout(80);
  };
  const drag = async (x1, y1, x2, y2) => {
    const a = await at(x1, y1),
      c = await at(x2, y2);
    await p.mouse.move(...a);
    await p.mouse.down();
    await p.mouse.move(...c, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(80);
  };
  const svg = o => p.evaluate(o => VTT.Maps.svgOf(VTT.Maps._dbg().M, o), o);
  try {
    // ---------- генератор: комнаты и коридоры ----------
    await p.click('[data-mmnew="dungeon"]');
    await p.waitForTimeout(800);
    const s0 = await steps();
    await p.click('[data-mmgenfold]');
    await p.selectOption('[data-mmg="doors"]', 'many');
    await p.click('[data-mmgen="new"]');
    await p.waitForTimeout(300);
    let m = await M();
    const D = m.layers.find(l => l.role === 'dungeon'),
      rooms1 = all(m).filter(i => i.t === 'room'),
      doors1 = all(m).filter(i => i.t === 'door');
    ok(
      `генератор: клетки (${D.cells.length}), комнаты (${rooms1.length}), двери (${doors1.length})`,
      D.cells.length > 200 && rooms1.length >= 3 && doors1.length >= 1
    );
    ok('генерация — один шаг отмены', (await steps()) === s0 + 1);
    ok('номера комнат включены', m.nums === true && !!(await p.$('.mm-keyl li')));
    // двери стоят на краю пола: по одну сторону полуклетка пола
    const S = new Set(D.cells),
      st = m.cell / 2,
      onEdge = doors1.every(d =>
        d.v
          ? S.has(`${d.x / st - 1},${Math.floor(d.y / st)}`) || S.has(`${d.x / st},${Math.floor(d.y / st)}`)
          : S.has(`${Math.floor(d.x / st)},${d.y / st - 1}`) || S.has(`${Math.floor(d.x / st)},${d.y / st}`)
      );
    ok('двери на линиях сетки у пола', onEdge && doors1.every(d => Number.isInteger(d.x / st) && Number.isInteger(d.y / st)));
    const k1 = cellsKey(m);
    await p.screenshot({ path: path.join(__dirname, 'mmg1-gen.png') });

    // «Еще раз»: другое подземелье, шагов отмены по-прежнему один
    await p.click('[data-mmgen="again"]');
    await p.waitForTimeout(300);
    m = await M();
    ok('«Еще раз» дает другое подземелье', cellsKey(m) !== k1 && m.layers.find(l => l.role === 'dungeon').cells.length > 200);
    ok('после «Еще раз» шаг отмены тот же', (await steps()) === s0 + 1);
    await p.click('[data-mmundo]');
    await p.waitForTimeout(200);
    m = await M();
    ok(
      'Ctrl+Z убирает генерацию целиком',
      m.layers.every(l => !(l.cells || []).length) && !all(m).some(i => i.t === 'door' || i.t === 'room')
    );

    // зерно: одинаковое зерно — одинаковая карта; круглые комнаты и коридор в 2 клетки
    await p.fill('[data-mmg="seed"]', '777');
    await p.selectOption('[data-mmg="cw"]', '2');
    await p.click('[data-mmgen="new"]');
    await p.waitForTimeout(300);
    const kA = cellsKey(await M());
    await p.click('[data-mmgen="new"]'); // на слое уже есть подземелье: окно подтверждения принимается
    await p.waitForTimeout(300);
    ok('одно зерно — одно и то же подземелье', cellsKey(await M()) === kA);
    await p.fill('[data-mmg="seed"]', '');

    // ---------- пещера ----------
    await p.selectOption('[data-mmg="kind"]', 'cave');
    await p.waitForTimeout(100);
    ok('у пещеры нет полей коридоров и дверей', !(await p.$('[data-mmg="doors"]')) && !(await p.$('[data-mmg="layout"]')));
    await p.selectOption('[data-mmg="furn"]', 'random');
    await p.click('[data-mmgen="new"]');
    await p.waitForTimeout(300);
    m = await M();
    const cave = m.layers.find(l => l.role === 'dungeon'),
      CS = new Set(cave.cells),
      furn = all(m).filter(i => String(i.furn || '').startsWith('fg'));
    ok(
      `пещера: пол (${cave.cells.length}), залы с номерами (${all(m).filter(i => i.t === 'room').length}), без дверей`,
      cave.cells.length > 200 && all(m).some(i => i.t === 'room') && !all(m).some(i => i.t === 'door')
    );
    ok(
      `обстановка пещеры только на полу (${furn.length})`,
      furn.length > 0 && furn.every(i => CS.has(`${Math.floor(i.x / st)},${Math.floor(i.y / st)}`))
    );
    await p.selectOption('[data-mmg="kind"]', 'rooms');
    await p.selectOption('[data-mmg="furn"]', '');
    await p.click('[data-mmgen="new"]');
    await p.waitForTimeout(300);

    // ---------- номера и ключ только для ведущего ----------
    m = await M();
    const r1 = all(m).find(i => i.t === 'room');
    await p.fill(`[data-mmrn="${r1.id}"]`, 'Логово крыс');
    await p.waitForTimeout(450);
    m = await M();
    ok('заметка комнаты сохранена', all(m).find(i => i.id === r1.id).note === 'Логово крыс');
    ok('номера видны в редакторе и в SVG для ведущего', (await svg({})).includes('mm-room') && !!(await p.$('.mm-svg .mm-room')));
    ok('номеров нет в картинке для стола', !(await svg({ noGrid: true })).includes('mm-room'));
    ok('номеров нет в печати для игроков', !(await svg({ players: true })).includes('mm-room'));
    ok('заметки не рисуются на карте', !(await svg({})).includes('Логово крыс'));

    // номера для нарисованного вручную: выключить, стереть, нарисовать комнату, включить — номер найден сам
    await p.evaluate(() => {
      const X = VTT.Maps._dbg().M;
      X.layers.forEach(l => ((l.cells = []), (l.items = l.items.filter(i => i.t !== 'room' && i.t !== 'door'))));
      X.nums = false;
    });
    await p.click('[data-mmt="room"]');
    await drag(200, 200, 440, 400);
    ok('без номеров комната не нумеруется', !all(await M()).some(i => i.t === 'room'));
    await p.check('[data-mmnums]');
    await p.waitForTimeout(200);
    ok('включение номеров находит нарисованную комнату', all(await M()).filter(i => i.t === 'room').length === 1);
    await drag(600, 200, 800, 360);
    ok('новая комната получает номер', all(await M()).filter(i => i.t === 'room').length === 2);

    // скругленные углы комнаты: клеток меньше, чем у прямоугольника
    const n0 = (await M()).layers.find(l => l.role === 'dungeon').cells.length;
    await p.fill('[data-mmo="rrad"]', '2');
    await drag(200, 600, 440, 840);
    const n1 = (await M()).layers.find(l => l.role === 'dungeon').cells.length;
    ok(`скругленная комната меньше квадратной (${n1 - n0} < 144)`, n1 - n0 > 100 && n1 - n0 < 144);

    // ---------- вид подземелья ----------
    await p.selectOption('[data-mmdl="hatch"]', 'old');
    await p.selectOption('[data-mmdl="shadow"]', 'soft');
    await p.selectOption('[data-mmdl="rough"]', '2');
    m = await M();
    const s1 = await svg({ inkscape: true });
    ok(
      'штриховка «старая школа», мягкая тень, стены от руки — в SVG',
      m.dlook &&
        m.dlook.hatch === 'old' &&
        s1.includes('url(#mm-p-hatch-old)') &&
        s1.includes('filter="url(#mm-blur)"') &&
        s1.includes('stroke-opacity=".55"')
    );
    await p.selectOption('[data-mmdl="rough"]', '0');
    await p.check('[data-mmdl="round"]');
    ok('скругление углов — кривые в контуре', / Q[\d.]+ [\d.]+ [\d.]+ [\d.]+ L/.test(await svg({})));
    await p.check('[data-mmdlown]');
    await p.selectOption('[data-mmdl="hatch"]', 'none');
    m = await M();
    ok('свой вид у слоя', m.layers.find(l => l.role === 'dungeon').dlook.hatch === 'none' && m.dlook.hatch === 'old');
    await p.screenshot({ path: path.join(__dirname, 'mmg1-look.png') });

    // ---------- линейка масштаба и роза ветров ----------
    await p.click('[data-mmt="deco"]');
    await p.fill('[data-mmo="decoCells"]', '5');
    await clickMap(100, 1060);
    m = await M();
    const bar = all(m).find(i => i.t === 'scale');
    ok('линейка масштаба на карте: 5 клеток', !!bar && bar.cells === 5);
    ok('линейка считает 5 × 1,5 м = 7,5 м', (await svg({})).includes('7,5 м'));
    await p.click('[data-mmt="select"]');
    await p.fill('[data-mmm="unit"]', '5');
    await p.fill('[data-mmm="unitName"]', 'фт');
    await p.press('[data-mmm="unitName"]', 'Tab');
    await p.waitForTimeout(150);
    ok('клетка 5 фт: линейка 25 фт', (await svg({})).includes('25 фт'));
    await p.click('[data-mmt="deco"]');
    await p.selectOption('[data-mmo="deco"]', 'rose');
    await clickMap(1450, 150);
    await p.selectOption('[data-mmo="deco"]', 'sea');
    await clickMap(1450, 450);
    m = await M();
    const roses = all(m).filter(i => i.t === 'compass');
    ok('розы ветров двух видов', roses.length === 2 && roses[0].style === 'rose' && roses[1].style === 'sea');
    ok(
      'роза ветров и линейка уходят в картинку для стола',
      (await svg({ noGrid: true })).includes('>С</text>') && (await svg({ noGrid: true })).includes('25 фт')
    );

    // ---------- печать в масштабе ----------
    await p.click('[data-mmt="select"]');
    await p.fill('.mm-keyl [data-mmrn]', 'Логово крыс');
    await p.waitForTimeout(450);
    // печать подменяется: запоминаются листы и картинка карты (blob — запоминается при создании ссылки)
    await p.evaluate(() => {
      window.__pr = [];
      const mk = URL.createObjectURL.bind(URL);
      URL.createObjectURL = o => ((window.__blob = o), mk(o));
      api.printPdf = async () => {
        const pr = document.querySelector('#print');
        window.__pr.push({
          html: pr.innerHTML,
          page: document.getElementById('pstyle').textContent,
          map: await window.__blob.text(),
          on: document.body.classList.contains('printing'),
        });
        return 'карта.pdf';
      };
    });
    await p.click('[data-mmex="print"]');
    await p.waitForSelector('.mm-print');
    const plan = await p.textContent('.mm-prn');
    await p.click('[data-ask="pdf"]');
    await p.waitForTimeout(600);
    let pr = await p.evaluate(() => window.__pr[0]);
    const n = Number((plan.match(/Листов с картой: (\d+)/) || [])[1]),
      pages = (pr.html.match(/class="mmp-page/g) || []).length;
    ok(`печать: листов ${pages} = ${n} + лист сборки`, n > 1 && pages === n + 1);
    ok('лист A4 без полей, печать во #print', /size: A4; margin: 0/.test(pr.page) && pr.on);
    ok('клетка 25,4 мм: проверочный квадрат', pr.html.includes('одна клетка: 25,4 × 25,4 мм') && pr.html.includes('width:27.4mm'));
    ok(
      'номера листов, нахлест и метки',
      pr.html.includes(`Лист 2 из ${n + 1}`) && pr.html.includes('справа лист 3') && pr.html.includes('stroke-dasharray')
    );
    const W = (m.w / m.cell) * 25.4;
    ok('картинка листа в настоящем размере', pr.html.includes(`width:${W}mm`));
    ok('печать для ведущего: номера и ключ с заметкой', pr.map.includes('mm-room') && pr.html.includes('Логово крыс'));
    ok(
      'после печати #print пуст',
      await p.evaluate(() => !document.querySelector('#print').innerHTML && !document.body.classList.contains('printing'))
    );
    await p.click('[data-mmex="print"]');
    await p.waitForSelector('.mm-print');
    await p.selectOption('[data-pr="mm"]', '25');
    await p.selectOption('[data-pr="land"]', '1');
    await p.check('[data-pr="players"]');
    await p.click('[data-ask="pdf"]');
    await p.waitForTimeout(600);
    pr = await p.evaluate(() => window.__pr[1]);
    ok(
      'печать для игроков: без номеров и ключа, альбомная, клетка 25 мм',
      !pr.map.includes('mm-room') && !pr.html.includes('Логово крыс') && /landscape/.test(pr.page) && pr.html.includes('клетка 25 мм')
    );

    // ---------- путь по гексам (карта региона) ----------
    await p.click('[data-mmback]');
    await p.waitForTimeout(300);
    await p.click('[data-mmnew="region"]');
    await p.waitForTimeout(800);
    await p.click('[data-mmt="route"]');
    await p.fill('[data-mmm="unit"]', '10');
    await p.press('[data-mmm="unit"]', 'Tab');
    await p.fill('[data-mmm="pace"]', '30');
    await p.press('[data-mmm="pace"]', 'Tab');
    await p.waitForTimeout(150);
    // гексы ряда 0: середины через 60 px
    await clickMap(300, 0);
    await clickMap(600, 0);
    await p.waitForTimeout(100);
    const live = await p.textContent('[data-mmroute]');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    m = await M();
    const route = all(m).find(i => i.t === 'line');
    ok(`путь: 5 гексов, 50 км, 1,7 дня (${live})`, !!route && /Гексов: 5 · 50 км · дней: 1,7/.test(live));
    ok('итог пути в свойствах линии', /Гексов: 5/.test(await p.textContent('.mm-side')));

    // ---------- река по высотам ----------
    await p.click('[data-mmt="height"]');
    await p.selectOption('[data-mmo="elev"]', '2');
    await drag(1000, 600, 1400, 1000);
    await p.click('[data-mmt="river"]');
    await clickMap(1200, 800);
    await p.waitForTimeout(150);
    m = await M();
    const river = all(m).find(i => i.t === 'line' && i.kind === 'river'),
      lines = m.layers.find(l => l.role === 'lines');
    const end = river && river.pts[river.pts.length - 1];
    ok('река по высотам — линия «Река» на слое линий', !!river && lines.items.some(i => i.id === river.id));
    ok(
      'река начинается у истока и доходит до края карты',
      !!river &&
        Math.hypot(river.pts[0][0] - 1200, river.pts[0][1] - 800) < 40 &&
        (end[0] <= 0.5 || end[1] <= 0.5 || end[0] >= m.w - 0.5 || end[1] >= m.h - 0.5)
    );
  } catch (e) {
    out.push('STEP ' + e.message.split('\n')[0]);
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'ошибок страницы нет');
  console.log(out.some(l => !l.startsWith('OK')) || errs.length ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ OK');
  await b.close();
})();
