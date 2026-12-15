// Превью вида оформления (15.12.2026) для окна выбора с превью (qol.js, pick-win.js): снимки главной с примерами
// персонажей в каждом виде (Кованый, Строгий, Мягкий) и теме (темная, светлая), уменьшенные до 320×200 WebP →
// app/assets/ui/look/<вид>-<тема>.webp. Нужен сервер на 8765. Запуск: node tools/look-previews.js
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const OUT = path.join(__dirname, '..', 'app', 'assets', 'ui', 'look');
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    const x = document.querySelector('#wnCard');
    if (x) x.remove();
    for (const [i, s] of [
      ['gurps4', 'Арвен'],
      ['avpp', 'Торгар'],
      ['dnd5e', 'Лира'],
    ].entries()) {
      const S = await VTT.Sys.get(s[0]);
      await api.charSave({
        id: 'lkp' + i,
        system: s[0],
        name: s[1],
        data: s[0] === 'dnd5e' ? {} : GURPS4.blank(S),
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      });
    }
    VTT.go('home');
  });
  await p.waitForTimeout(1200);
  for (const theme of ['dark', 'light'])
    for (const look of ['forged', 'quiet', 'soft']) {
      await p.evaluate(
        ([t, l]) => {
          localStorage.setItem('vtt:appTheme', t);
          window.uiLook.set(l);
        },
        [theme, look]
      );
      await p.reload();
      await p.waitForTimeout(1500);
      await p.evaluate(() => {
        const x = document.querySelector('#wnCard');
        if (x) x.remove();
      });
      const png = await p.screenshot({ clip: { x: 80, y: 0, width: 1280, height: 800 } });
      const webp = await p.evaluate(async b64 => {
        const im = new Image();
        im.src = 'data:image/png;base64,' + b64;
        await im.decode();
        const c = document.createElement('canvas');
        c.width = 320;
        c.height = 200;
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(im, 0, 0, 320, 200);
        return c.toDataURL('image/webp', 0.86).split(',')[1];
      }, png.toString('base64'));
      fs.writeFileSync(path.join(OUT, `${look}-${theme}.webp`), Buffer.from(webp, 'base64'));
      console.log(look, theme);
    }
  await b.close();
})();
