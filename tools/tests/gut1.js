// Электрон: правый край окна (замечание автора 23.12.2026 «там полоса черная»). Без прокрутки фон, шапка и линия вкладок
// доходят до края окна; с прокруткой — до полосы прокрутки; содержимое экрана и кнопки шапки при этом стоят на месте.
// Обычное окно 1440 и 1920, развернутое, полный экран, окно без рамки; лист АвПП (короткая и длинная вкладка), главная,
// стол; темная и светлая темы. Снимки — notes/right-edge/<метка>-*.png.
// Запуск: node tools/tests/gut1.js [папка исходников или сборки] [--tag=метка] [--dpi=1.25] [--part=1440,1920,max,full,frameless,z0.75,z1,z1.25,z1.5,turn]
// Части независимы (у каждой свое окно и своя папка данных) — можно запускать одновременно.
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const { _electron } = require('playwright');
const { elLaunch, ROOT } = require('./el-launch');
const arg = process.argv.slice(2),
  DIR = arg.find(a => !a.startsWith('--')),
  TAG = (arg.find(a => a.startsWith('--tag=')) || '--tag=after').slice(6);
const DPI = Number((arg.find(a => a.startsWith('--dpi=')) || '').slice(6)) || 0; // масштаб Windows: 1.25, 1.5
const PARTS = (arg.find(a => a.startsWith('--part=')) || '').slice(7).split(',').filter(Boolean),
  on = k => !PARTS.length || PARTS.includes(k);
const SHOTS = path.join(ROOT, 'notes', 'right-edge');
fs.mkdirSync(SHOTS, { recursive: true });
const UD = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-gut-'));
const W = ms => new Promise(r => setTimeout(r, ms));
const res = [],
  errs = [];
const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));

// замер: край окна, шапки, линии вкладок, фона; места неподвижных узлов
const measure = p =>
  p.evaluate(() => {
    const H = document.documentElement,
      R = s => {
        const e = document.querySelector(s);
        return e && e.getClientRects().length ? e.getBoundingClientRect() : null;
      },
      r1 = x => Math.round(x * 10) / 10,
      top = R('.top'),
      tabs = R('.top > .tabs'),
      // линия над вкладками рисуется дальше самого ряда (border-image-outset, ux-common.css)
      out = tabs ? parseFloat((getComputedStyle(document.querySelector('.top > .tabs')).borderImageOutset + ' 0 0').split(' ')[1]) || 0 : 0,
      view = R('#view'),
      last = [...document.querySelectorAll('.top button')]
        .filter(b => b.getClientRects().length && !b.closest('.tabs, .top-fold'))
        .map(b => r1(b.getBoundingClientRect().right));
    return {
      iw: innerWidth,
      cw: H.clientWidth,
      fixed: (() => {
        const e = document.createElement('i');
        e.style.cssText = 'position:fixed;inset:0;visibility:hidden';
        document.body.append(e);
        const w = e.getBoundingClientRect().right;
        e.remove();
        return w;
      })(),
      long: H.scrollHeight > H.clientHeight && getComputedStyle(H).overflowY !== 'hidden',
      hor: H.scrollWidth > H.clientWidth,
      top: top && r1(top.right),
      tabs: tabs && r1(tabs.right + out),
      view: view && [r1(view.left), r1(view.right)],
      btn: last.length ? Math.max(...last) : 0,
      bb: (R('.bbar') || {}).right,
    };
  });

(async () => {
  const app = await _electron.launch(
    elLaunch(DIR, {}, [
      '--dbg',
      '--disable-features=CalculateNativeWinOcclusion',
      '--user-data-dir=' + UD,
      ...(DPI ? ['--force-device-scale-factor=' + DPI] : []),
    ])
  );
  const find = async () => {
    for (let i = 0; i < 60; i++) {
      for (const p of app
        .windows()
        .filter(x => !x.isClosed())
        .reverse()) {
        try {
          if (await p.evaluate(() => !!(document.querySelector('.top') && window.VTT))) return p;
        } catch (e) {
          /* окно закрылось — следующее */
        }
      }
      await W(250);
    }
    throw new Error('нет окна');
  };
  let p = await find();
  p.on('pageerror', e => errs.push(e.message));
  await W(2500);
  await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment,
      d = GURPS4.blank(S),
      c = { id: 'gut-avpp', system: 'avpp', name: 'Край', view: 'witcher', data: d };
    for (const k of ['texts', 'facts', 'items', 'attacks', 'journal']) c[k] = [];
    c.fields = {};
    d.origin = { race: 'человек' };
    const add = n => {
      const raw = L.find(x => x.name === n);
      if (raw) GURPS4.take(S, c, { raw, type: 'item' });
    };
    ['Палаш', 'Каплевидный щит', 'Рюкзак', 'Лечебное зелье', 'Железная руда'].forEach(add);
    await api.charSave(c);
  });
  const win = (f, a) =>
    app.evaluate(
      ({ BrowserWindow }, [f, a]) => {
        const w = BrowserWindow.getAllWindows()[0];
        return w[f](...a);
      },
      [f, a || []]
    );
  const theme = t => p.evaluate(t => (document.documentElement.dataset.theme = t), t);
  const sheet = async () => {
    await p.evaluate(() => VTT.go('home'));
    await W(500);
    await p.evaluate(() => document.querySelector('[data-open="gut-avpp"]').click());
    await W(1500);
  };
  const tabsOf = () => p.$$eval('.wv-nav [data-ptab], .stabs .stab[data-ptab]', x => [...new Set(x.map(e => e.dataset.ptab))]);
  const tabGo = async t => {
    await p.evaluate(t => document.querySelector(`.wv-nav [data-ptab="${t}"], .stabs .stab[data-ptab="${t}"]`).click(), t);
    await W(500);
    await p.evaluate(() => scrollTo(0, 0));
    await W(300);
  };
  const shot = n => p.screenshot({ path: path.join(SHOTS, `${TAG}-${n}.png`) });
  const edge = (n, m) => {
    const lim = m.long ? m.cw : m.iw;
    ok(`${n}: фон до края`, Math.abs(m.fixed - lim) <= 1 && (m.long || m.cw === m.iw), JSON.stringify(m));
    if (m.top) ok(`${n}: шапка до края`, Math.abs(m.top - lim) <= 1, JSON.stringify(m));
    if (m.tabs) ok(`${n}: линия вкладок до края`, Math.abs(m.tabs - lim) <= 1, JSON.stringify(m));
    ok(`${n}: страница не шире окна`, !m.hor, JSON.stringify(m));
  };
  const run = async (mode, full) => {
    await sheet();
    const seen = [];
    for (const t of await tabsOf()) {
      await tabGo(t);
      const m = await measure(p);
      seen.push([t, m]);
      console.log('    ', mode, t, JSON.stringify(m));
    }
    const short = seen.find(x => !x[1].long),
      long = seen.find(x => x[1].long);
    for (const [k, x] of [
      ['короткая', short],
      ['длинная', long],
    ]) {
      if (!x) {
        console.log('     нет вкладки:', mode, k);
        continue;
      }
      await tabGo(x[0]);
      edge(`${mode}, лист, ${k}`, await measure(p));
      const f = `${mode}-sheet-${k === 'короткая' ? 'short' : 'long'}`;
      await shot(f + '-dark');
      if (full) {
        await theme('light');
        await W(300);
        await shot(f + '-light');
        await theme('dark');
      }
    }
    if (short && long) {
      const a = short[1],
        b = long[1];
      ok(`${mode}: кнопки шапки на месте`, Math.abs(a.btn - b.btn) < 0.6, `${a.btn} / ${b.btn}`);
      ok(`${mode}: ряд сумок на месте`, Math.abs((a.bb || 0) - (b.bb || 0)) < 0.6, `${a.bb} / ${b.bb}`);
    }
    // одна и та же вкладка: страница стала длинной — содержимое стоит
    if (short) {
      await tabGo(short[0]);
      const a = await measure(p);
      await p.evaluate(() => {
        const x = document.createElement('div');
        x.id = 'gutPad';
        x.style.height = '3000px';
        document.getElementById('view').append(x);
      });
      const b = await p.evaluate(
        () =>
          new Promise(r =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                const v = document.getElementById('view').getBoundingClientRect();
                r([Math.round(v.left * 10) / 10, Math.round(v.right * 10) / 10]);
              })
            )
          )
      );
      ok(`${mode}: содержимое не прыгает`, String(a.view) === String(b), `${a.view} / ${b}`);
      await p.evaluate(() => document.getElementById('gutPad').remove());
    }
    for (const v of ['home', 'table']) {
      await p.evaluate(v => VTT.go(v), v);
      await W(v === 'table' ? 2500 : 900);
      const m = await measure(p);
      console.log('    ', mode, v, JSON.stringify(m));
      edge(`${mode}, ${v}`, m);
      await shot(`${mode}-${v}-dark`);
      if (full) {
        await theme('light');
        await W(300);
        await shot(`${mode}-${v}-light`);
        await theme('dark');
      }
    }
  };
  for (const w of [1440, 1920].filter(w => on(String(w)))) {
    await win('setContentSize', [w, w === 1440 ? 860 : 980]);
    await win('setPosition', [0, 0]);
    await W(800);
    await run('win' + w, true);
  }
  if (on('max')) {
    await win('maximize');
    await W(1000);
    await run('max', false);
  }
  if (on('full')) {
    await p.evaluate(() => void window.vttWin.full());
    await W(1500);
    await run('full', true);
  }
  if (on('frameless')) {
    await p.evaluate(() => void window.vttWin.set('frameless'));
    await W(4500);
    p = await find();
    p.on('pageerror', e => errs.push(e.message));
    await W(2000);
    await run('frameless', false);
  }
  // ---------- подгонка под размер окна: масштаб страницы и Windows, разворачивание, полный экран и обратно ----------
  if (await p.evaluate(() => window.vttWin.mode() !== 'normal')) {
    await p.evaluate(() => void window.vttWin.set('normal'));
    await W(4500);
    p = await find();
    p.on('pageerror', e => errs.push(e.message));
    await W(1500);
  }
  await win('unmaximize');
  await W(500);
  // содержимое = окно; ничего видимого не вылезает за правый край; фон, шапка и вкладки — до края
  const fit = async (n, z) => {
    const cb = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getContentBounds()),
      s = await p.evaluate(() => ({
        w: innerWidth,
        h: innerHeight,
        th: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')),
        out: [...document.querySelectorAll('.top *, #view *')]
          .filter(e => {
            const r = e.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || r.right <= innerWidth + 1) return false;
            if (getComputedStyle(e).visibility === 'hidden') return false;
            for (let a = e.parentElement; a && a !== document.body; a = a.parentElement)
              if (getComputedStyle(a).overflowX !== 'visible') return false;
            return true;
          })
          .slice(0, 4)
          .map(e => e.id || String(e.className.baseVal ?? e.className)),
      })),
      m = await measure(p);
    ok(
      `${n}: содержимое по размеру окна`,
      Math.abs(s.w * z - cb.width) <= 2 && Math.abs(s.h * z - cb.height) <= 2,
      JSON.stringify([s, cb])
    );
    ok(`${n}: ничего не за краем`, !s.out.length, s.out.join(' | '));
    edge(n, m);
    return s.w;
  };
  const screens = async (n, z) => {
    for (const v of ['home', 'sheet', 'table']) {
      if (v === 'sheet') await sheet();
      else await p.evaluate(v => VTT.go(v), v);
      await W(v === 'table' ? 1800 : 700);
      const w = await fit(`${n}, ${v}`, z);
      if (v === 'home') console.log('     ширина страницы', n, w);
    }
  };
  for (const z of [0.75, 1, 1.25, 1.5].filter(z => on('z' + z))) {
    await p.evaluate(z => api.zoom(z), z);
    for (const w of [1280, 1440, 1920]) {
      await win('setContentSize', [w, 900]);
      await W(500);
      await screens(`масштаб ${z}, окно ${w}`, z);
    }
  }
  await p.evaluate(() => api.zoom(1));
  if (on('turn')) {
    // раскладка пересчитывается на открытом экране, без перехода
    await win('setContentSize', [1300, 860]);
    await sheet();
    const w0 = await fit('до разворачивания', 1);
    for (const [n, f] of [
      ['развернуто', () => win('maximize')],
      ['полный экран', () => win('setFullScreen', [true])],
      ['из полного экрана', () => win('setFullScreen', [false])],
      ['возврат к размеру', () => win('unmaximize')],
    ]) {
      await f();
      await W(1200);
      const w = await fit(n, 1);
      if (n === 'возврат к размеру') ok('размер окна прежний', Math.abs(w - w0) <= 2, `${w0} / ${w}`);
    }
  }
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await app.close();
  const n = res.filter(Boolean).length;
  console.log(`\ngut1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
