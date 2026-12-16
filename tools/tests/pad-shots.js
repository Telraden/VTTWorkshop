// Снимки «до/после» для правила отступов у рамок (16.12.2026): места, где сторож box-pad.js нашел нарушения.
// Запуск: node tools/tests/serve.js, затем node tools/tests/pad-shots.js before|after [место…]
// Снимки — notes/pad-shots/<before|after>/<место>-<ширина>-<тема>.png, в подписи — число нарушений сторожа в кадре.
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { EXEMPT, boxPadScan } = require('./box-pad.js');
const TAG = process.argv[2] === 'after' ? 'after' : 'before';
const ONLY = process.argv.slice(3);
const OUT = path.join(__dirname, '..', '..', 'notes', 'pad-shots', TAG);
fs.mkdirSync(OUT, { recursive: true });
const WAIT = ms => new Promise(r => setTimeout(r, ms));

// место: как открыть и что снять (селектор рамки)
const PLACES = {
  updates: {
    sel: '#updBox',
    go: async p => {
      await p.evaluate(() => VTT.go('about'));
      await WAIT(900);
      await p.evaluate(() => document.querySelector('[data-setg="about"]')?.click());
      await WAIT(300);
      await p.evaluate(() => {
        const r = document.querySelector('#updRes');
        if (r) r.innerHTML = 'Скачиваю v0.049b… <progress max="100" value="16"></progress> 16%';
      });
    },
  },
  savedirs: {
    sel: '#saveDirs',
    go: async p => {
      await p.evaluate(() => VTT.go('about'));
      await WAIT(900);
      await p.evaluate(() => document.querySelector('[data-setg="data"]')?.click());
    },
  },
  systems: {
    sel: '#sysSet',
    go: async p => {
      await p.evaluate(() => VTT.go('about'));
      await WAIT(900);
      await p.evaluate(() => document.querySelector('[data-setg="systems"]')?.click());
    },
  },
};
// главная: список персонажей (строки-карточки в рамке списка)
PLACES.home = {
  sel: '#clist',
  mark: 'clist',
  go: async p => {
    await p.evaluate(async () => {
      if (!(await window.api.charList()).length)
        for (const sys of ['avpp', 'dnd2024']) {
          await VTT.go('home');
          await new Promise(x => setTimeout(x, 500));
          document.querySelector('[data-pick="new"]')?.click();
          await new Promise(x => setTimeout(x, 300));
          document.querySelector(`[data-sysgo="${sys}"]`)?.click();
          await new Promise(x => setTimeout(x, 1800));
          const c = VTT.state.char;
          c.name = 'Проверка ' + sys;
          delete c.wiz;
          await window.api.charSave(c);
        }
      await VTT.go('home');
    });
  },
};
// «Случайные таблицы» без таблиц: колонка в рамке окна
PLACES.tables = {
  sel: '.rt-side',
  mark: 'rt-side',
  go: async p => {
    await p.evaluate(async () => {
      const x = VTT.MainMenu.subsOf('comp').find(x => x.k === 'tables');
      if (x) await x.run();
    });
  },
};

(async () => {
  const b = await chromium.launch();
  const rows = [];
  for (const [W, themes] of [
    [1440, ['dark', 'light']],
    [390, ['dark', 'light']],
    [1280, ['dark']],
  ])
    for (const th of themes) {
      const ctx = await b.newContext({ viewport: { width: W, height: W < 500 ? 844 : 900 }, deviceScaleFactor: 2 });
      const p = await ctx.newPage();
      await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
      await p.evaluate(t => (localStorage.clear(), localStorage.setItem('vtt:appTheme', t)), th);
      await p.reload();
      await WAIT(1500);
      await p.evaluate(() => {
        document.querySelector('.tour [data-tour="skip"]')?.click();
        document.querySelector('#wnCard')?.remove();
      });
      for (const [k, pl] of Object.entries(PLACES)) {
        if (ONLY.length && !ONLY.includes(k)) continue;
        try {
          await pl.go(p);
          await WAIT(700);
          const el = await p.$(pl.sel);
          if (!el) {
            rows.push(`${k} ${W} ${th}: нет ${pl.sel}`);
            continue;
          }
          await el.scrollIntoViewIfNeeded();
          await WAIT(200);
          const bad = (await p.evaluate(boxPadScan, { exempt: EXEMPT })).filter(x => x[1].includes(pl.mark || pl.sel.replace(/^[#.]/, '')));
          const bb = await el.boundingBox();
          const m = 16,
            vw = W,
            vh = W < 500 ? 844 : 900;
          const clip = {
            x: Math.max(0, bb.x - m),
            y: Math.max(0, bb.y - m),
            width: Math.min(vw, bb.x + bb.width + m) - Math.max(0, bb.x - m),
            height: Math.min(vh, bb.y + bb.height + m) - Math.max(0, bb.y - m),
          };
          await p.screenshot({ path: path.join(OUT, `${k}-${W}-${th}.png`), clip });
          rows.push(`${k} ${W} ${th}: нарушений ${bad.length}${bad.length ? ' — ' + bad.map(x => x[1]).join(' ; ') : ''}`);
        } catch (e) {
          rows.push(`${k} ${W} ${th}: ошибка ${e.message.split('\n')[0]}`);
        }
      }
      await ctx.close();
    }
  await b.close();
  fs.writeFileSync(path.join(OUT, 'list.txt'), rows.join('\n') + '\n');
  console.log(rows.join('\n'));
})();
