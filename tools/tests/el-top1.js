// Электрон: шапка при прокрутке (top-hide.js, main-win.js win:watch) в обычном окне, в окне без рамки и в полном экране.
// Настоящий курсор не трогается: место курсора (screen.getCursorScreenPoint) подменяется в главном процессе — как его видит
// опрос оболочки; а что Windows считает в точке окна (заголовок — тянет окно, или страница) — спрашивается у самого окна
// сообщением WM_NCHITTEST. Окна невидимые, фокус не забирают и щелчки пропускают. Данные — во временной папке.
// Не проверяется: само перетаскивание окна мышью (только то, что Windows видит там заголовок).
// Запуск: node tools/tests/el-top1.js [папка сборки или исходников]
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  { spawnSync } = require('child_process');
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
const W = ms => new Promise(r => setTimeout(r, ms));
let n = 0,
  bad = 0;
const ok = (name, c, info = '') => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c ? '' : ' ' + JSON.stringify(info)));
};
const errs = [];

async function start(mode, ud) {
  const app = await _electron.launch(elLaunch(process.argv[2], mode ? { VTT_WIN: mode } : {}, ['--dbg', '--user-data-dir=' + ud]));
  await app.evaluate(({ BrowserWindow, screen }) => {
    const P = BrowserWindow.prototype;
    P.show = function () {
      this.setOpacity(0);
      this.setIgnoreMouseEvents(true);
      this.showInactive();
    };
    P.focus = () => {};
    P.isFocused = () => true;
    global.__cur = { x: -9999, y: -9999 };
    screen.getCursorScreenPoint = () => global.__cur;
  });
  const p = await app.firstWindow();
  p.on('pageerror', e => errs.push(mode + ': ' + e.message));
  await p.waitForSelector('#topFold', { state: 'attached' });
  await p.waitForSelector('.tabs .tab', { state: 'attached' });
  await W(2500);
  await p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov').forEach(x => x.remove()));
  return { app, p };
}
const st = p =>
  p.evaluate(() => {
    const t = document.querySelector('header.top'),
      r = t.getBoundingClientRect(),
      tb = t.querySelector('.tabs').getBoundingClientRect(),
      add = t.querySelector('.tab-add').getBoundingClientRect(),
      tab = t.querySelector('.tabs .tab .tab-b').getBoundingClientRect(),
      f = document.querySelector('#topFold').getBoundingClientRect(),
      wco = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--wco-r')) || 0;
    return {
      up: r.top < -8,
      th: getComputedStyle(document.documentElement).getPropertyValue('--top-h'),
      bar: [(add.right + tb.right) / 2, tb.top + tb.height / 2],
      tab: [tab.left + tab.width / 2, tab.top + tab.height / 2],
      foldOk: f.right <= innerWidth - (tb.top < 20 ? wco : 0) + 1 && f.left >= tb.right - 1,
      fold: [f.left + f.width / 2, f.top + f.height / 2],
      f: [f.left, f.right],
      wco,
      w: innerWidth,
      cls: document.documentElement.className + ' | ' + document.body.className,
    };
  });
// курсор «встал» в точку страницы: место на экране берет главный процесс
const cur = (app, x, y) =>
  app.evaluate(
    ({ BrowserWindow }, [x, y]) => {
      const w = BrowserWindow.getAllWindows()[0],
        b = w.getContentBounds(),
        z = w.webContents.getZoomFactor();
      global.__cur = { x: Math.round(b.x + x * z), y: Math.round(b.y + y * z) };
    },
    [x, y]
  );
// что Windows видит в точках страницы: 1 — страница, 2 — заголовок, 8, 9, 20 — кнопки окна, 10–17 — край для размера
async function hit(app, pts) {
  const q = await app.evaluate(({ BrowserWindow, screen }, pts) => {
    const w = BrowserWindow.getAllWindows()[0],
      b = w.getContentBounds(),
      z = w.webContents.getZoomFactor(),
      h = w.getNativeWindowHandle();
    return {
      h: String(h.length === 8 ? h.readBigUInt64LE() : h.readUInt32LE()),
      pts: pts.map(([x, y]) => screen.dipToScreenPoint({ x: Math.round(b.x + x * z), y: Math.round(b.y + y * z) })),
    };
  }, pts);
  const ps = `Add-Type 'using System;using System.Runtime.InteropServices;public class U{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,IntPtr l);}'
[void][U]::SetProcessDPIAware()
${q.pts.map(a => `[U]::SendMessage([IntPtr]${q.h},0x84,[IntPtr]::Zero,[IntPtr]${((a.y & 0xffff) << 16) | (a.x & 0xffff)}).ToInt64()`).join('\n')}`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
  return (r.stdout || '').trim().split(/\s+/).map(Number);
}
const scrollDown = async p => {
  await p.evaluate(() => {
    if (!document.getElementById('t1pad')) {
      const d = document.createElement('div');
      d.id = 't1pad';
      d.style.height = '2500px';
      document.body.append(d);
    }
  });
  await p.mouse.move(500, 500);
  for (let i = 0; i < 4; i++) {
    await p.mouse.wheel(0, 120);
    await W(60);
  }
  await W(500);
};
// наведение: край, пустое место вкладок, вкладка, уход. move — чем двигать: курсор оболочки или мышь страницы
async function hovers(name, p, move) {
  const a = await st(p);
  ok(name + ': шапка спрятана, кнопка «Свернуть меню» на месте', a.up && a.foldOk, a);
  await move(...a.tab);
  await W(700);
  ok(name + ': над вкладкой не выезжает', (await st(p)).up);
  await move(a.w / 2, 2);
  await W(700);
  const b = await st(p);
  ok(name + ': верхний край показывает, --top-h прежняя', !b.up && b.th === a.th, b);
  await move(a.w / 2, 30);
  await W(800);
  ok(name + ': курсор на шапке — не уходит', !(await st(p)).up);
  await move(a.w / 2, 500);
  await W(1000);
  ok(name + ': курсор ушел — спряталась', (await st(p)).up);
  await move(...a.bar);
  await W(700);
  ok(name + ': пустое место строки вкладок показывает', !(await st(p)).up);
  await move(a.w / 2, 500);
  await W(1000);
  ok(name + ': и снова спряталась', (await st(p)).up);
}
const UD = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-top-'));

async function normal() {
  const { app, p } = await start('normal', UD());
  await scrollDown(p);
  await hovers('обычное окно', p, (x, y) => p.mouse.move(x, y));
  await app.close();
}
async function frameless() {
  const ud = UD();
  let { app, p } = await start('frameless', ud);
  ok('без рамки: окно без рамки', /wf-hidden/.test((await st(p)).cls));
  await scrollDown(p);
  await hovers('без рамки, прокрутка', p, (x, y) => cur(app, x, y));
  let s = await st(p);
  let h = await hit(app, [s.bar, s.tab, s.fold, [s.w / 2, 500]]);
  ok('без рамки: Windows видит заголовок на пустом месте вкладок, страницу — на вкладке и кнопке', h.join() === '2,1,1,1', h);
  await cur(app, s.w - s.wco / 2, 3);
  await W(700);
  ok('без рамки: над кнопками Windows не выезжает', s.wco > 60 && (await st(p)).up, s.wco);
  // «Свернуть меню»
  await p.evaluate(() => (scrollTo(0, 0), document.querySelector('#topFold').click()));
  await cur(app, 500, 500);
  await W(1100);
  await hovers('без рамки, свернута', p, (x, y) => cur(app, x, y));
  // показанная шапка тоже тянет окно, ее кнопки нажимаются
  await cur(app, 500, 2);
  await W(700);
  const q = await p.evaluate(() => {
    const m = document.querySelector('#menuBtn').getBoundingClientRect(),
      b = document.querySelector('#hdrSearch').getBoundingClientRect();
    return [
      [m.x + m.width / 2, m.y + m.height / 2],
      [b.left - 30, m.y + m.height / 2],
    ];
  });
  h = await hit(app, q);
  ok('без рамки: показанная шапка тянет окно, «Меню» нажимается', h.join() === '1,2', h);
  await cur(app, 500, 500);
  await W(1000);
  // развернутое окно: верхний край — тоже заголовок
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize());
  await W(1000);
  await hovers('без рамки, развернуто', p, (x, y) => cur(app, x, y));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.25));
  await W(700);
  await hovers('без рамки, масштаб 125%', p, (x, y) => cur(app, x, y));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
  // перезапуск
  await app.close();
  ({ app, p } = await start('frameless', ud));
  s = await st(p);
  ok('перезапуск: шапка свернута', s.up && /top-folded/.test(s.cls), s);
  await cur(app, 500, 2);
  await W(700);
  ok('перезапуск: наведение работает', !(await st(p)).up);
  await cur(app, 500, 500);
  await W(1000);
  // полный экран
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F12' })
  );
  await W(1500);
  ok('полный экран включен', /wf-full/.test((await st(p)).cls));
  await hovers('полный экран', p, (x, y) => p.mouse.move(x, y));
  await app.close();
}
(async () => {
  const r = await Promise.allSettled([normal(), frameless()]);
  for (const x of r) if (x.status === 'rejected') (bad++, console.log('FAIL ' + String(x.reason.message).split('\n')[0]));
  ok('нет ошибок страницы', !errs.length, errs.slice(0, 3));
  console.log(`el-top1: ${n - bad}/${n}`);
  process.exit(bad ? 1 : 0);
})();
