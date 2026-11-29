// Фоны листов по классу и расе → приложение.
// Вход: папка с картинками class-<класс>.png и race-<раса>.png (или .jpg, .webp), имена — из design/sheet-bg/PROMPT.md.
// Картинка приводится к 16:9 в своем разрешении (обрезка по центру, без растяжения) и сохраняется в app/assets/sheet-bg/<имя>.webp.
// Запуск: node tools/bg-import.js <папка> [--to <папка вместо app/assets/sheet-bg>]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const src = process.argv[2],
  ti = process.argv.indexOf('--to'),
  OUT = ti > 0 ? path.resolve(process.argv[ti + 1]) : path.join(__dirname, '..', 'app/assets/sheet-bg');
if (!src || !fs.existsSync(src)) {
  console.log('Укажи папку с картинками: node tools/bg-import.js <папка>');
  process.exit(1);
}
(async () => {
  const files = fs.readdirSync(src).filter(f => /^(class|race)-[a-z-]+\.(png|jpe?g|webp)$/i.test(f));
  if (!files.length) return console.log('Нет файлов вида class-<класс>.png или race-<раса>.png');
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(),
    p = await b.newPage(),
    done = [];
  for (const f of files) {
    const mime = /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg',
      url = `data:${mime};base64,${fs.readFileSync(path.join(src, f)).toString('base64')}`;
    const out = await p.evaluate(async url => {
      const im = new Image();
      im.src = url;
      await im.decode();
      // 16:9; ширина — как у исходника, но не больше 2560 и не меньше 1280: растягивать сверх исходника — мылить
      // узкая полоса (шире 3:1) сохраняется как есть: лист показывает ее шапкой сверху, а не на весь экран
      const strip = im.width / im.height > 3,
        W = strip ? im.width : Math.max(1280, Math.min(2560, im.width)),
        H = strip ? im.height : Math.round((W * 9) / 16),
        c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const k = Math.max(W / im.width, H / im.height),
        w = im.width * k,
        h = im.height * k;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      return c.toDataURL('image/webp', 0.93);
    }, url);
    const name = f.replace(/\.[^.]+$/, '').toLowerCase();
    fs.writeFileSync(path.join(OUT, name + '.webp'), Buffer.from(out.split(',')[1], 'base64'));
    done.push(name);
  }
  await b.close();
  console.log(`Готово: ${done.length} — ${done.join(', ')}. Папка: ${OUT}`);
})();
