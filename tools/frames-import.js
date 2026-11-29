// Рамки токенов от Gemini → приложение.
// Вход: папка с ответами по формам: <папка>/<circle|square|hex|oct|dodec|wave>/<id>.png (или .jpg, .webp), как сказано
// в design/frames-gemini/PROMPT.md. Фон и окно портрета у ответов залиты пурпурным #FF00FF — он вырезается в прозрачность
// (с мягким краем). Картинка приводится к 2048×2048 и сохраняется в app/assets/frames/<форма>/<id>.webp, миниатюра
// 160×160 — в app/assets/frames/thumb/<форма>/<id>.webp. Тема, у которой есть все шесть форм, дописывается в список
// FRAMES в app/tokens.js (название и группа — из таблиц PROMPT.md); прежние темы с теми же именами просто заменяются.
// Обработка идет в Chromium из Playwright (canvas): отдельная библиотека картинок не нужна.
// Запуск: node tools/frames-import.js <папка> [--dry] [--to <папка вместо app>]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const SHAPES = ['circle', 'square', 'hex', 'oct', 'dodec', 'wave'];
const src = process.argv[2],
  dry = process.argv.includes('--dry'),
  // --to <папка>: куда писать вместо app (для проверки): <папка>/assets/frames/… и <папка>/tokens.js
  ti = process.argv.indexOf('--to'),
  APP = ti > 0 ? path.resolve(process.argv[ti + 1]) : path.join(ROOT, 'app');
if (!src || !fs.existsSync(src)) {
  console.log('Укажи папку с ответами Gemini: node tools/frames-import.js <папка> [--dry]');
  process.exit(1);
}
// названия и группы тем — из таблиц промпта: «### Группа (…)» и строки «| `id` | Тема | … |»
function themes() {
  const t = fs.readFileSync(path.join(ROOT, 'design/frames-gemini/PROMPT.md'), 'utf8'),
    out = {};
  let grp = '';
  for (const l of t.split('\n')) {
    const h = l.match(/^###\s+(.+?)(?:\s+—.*|\s+\(\d+\).*)?$/);
    if (h) grp = h[1].replace(/\s*\(\d+\)\s*$/, '').trim();
    const r = l.match(/^\|\s*`([a-z0-9-]+)`\s*\|\s*([^|]+?)\s*\|/);
    if (r && grp) out[r[1]] = [r[2], grp];
  }
  return out;
}
(async () => {
  const T = themes(),
    found = {};
  for (const sh of SHAPES) {
    const d = path.join(src, sh);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      const m = f.match(/^([a-z0-9-]+)\.(png|jpe?g|webp)$/i);
      if (m) (found[m[1]] = found[m[1]] || {})[sh] = path.join(d, f);
    }
  }
  const ids = Object.keys(found).sort();
  if (!ids.length) return console.log('В папке нет файлов вида <форма>/<id>.png');
  const b = await chromium.launch(),
    p = await b.newPage();
  await p.setContent('<canvas id="c"></canvas>');
  let n = 0;
  for (const id of ids)
    for (const sh of SHAPES) {
      const f = found[id][sh];
      if (!f) continue;
      const mime = /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg',
        url = `data:${mime};base64,${fs.readFileSync(f).toString('base64')}`;
      // пурпурный фон → прозрачность: расстояние до #FF00FF, до 60 — прозрачно, 60–140 — плавный край;
      // с края снимается и пурпурный оттенок, чтобы не было розовой каймы
      const [big, small] = await p.evaluate(async url => {
        const im = new Image();
        im.src = url;
        await im.decode();
        const S = 2048,
          c = document.getElementById('c');
        c.width = c.height = S;
        const g = c.getContext('2d');
        g.clearRect(0, 0, S, S);
        const k = Math.min(S / im.width, S / im.height),
          w = im.width * k,
          h = im.height * k;
        g.drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
        const D = g.getImageData(0, 0, S, S),
          a = D.data;
        for (let i = 0; i < a.length; i += 4) {
          const r = a[i],
            gg = a[i + 1],
            bb = a[i + 2],
            dist = Math.sqrt((255 - r) ** 2 + gg ** 2 + (255 - bb) ** 2);
          if (dist < 60) a[i + 3] = 0;
          else if (dist < 140) {
            const t = (dist - 60) / 80;
            a[i + 3] = Math.round(a[i + 3] * t);
            const m = Math.min(r, bb) - gg;
            if (m > 0) {
              a[i] = Math.max(0, r - m * (1 - t));
              a[i + 2] = Math.max(0, bb - m * (1 - t));
            }
          }
        }
        g.putImageData(D, 0, 0);
        const bigU = c.toDataURL('image/webp', 0.92),
          t = document.createElement('canvas');
        t.width = t.height = 160;
        t.getContext('2d').drawImage(c, 0, 0, 160, 160);
        return [bigU, t.toDataURL('image/webp', 0.9)];
      }, url);
      if (!dry) {
        for (const [dir, u] of [
          [path.join(APP, 'assets/frames', sh), big],
          [path.join(APP, 'assets/frames/thumb', sh), small],
        ]) {
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, id + '.webp'), Buffer.from(u.split(',')[1], 'base64'));
        }
      }
      n++;
    }
  await b.close();
  // список FRAMES в tokens.js: дописать темы со всеми шестью формами, которых там еще нет
  const tf = path.join(APP, 'tokens.js');
  let js = fs.readFileSync(tf, 'utf8');
  const have = new Set([...js.matchAll(/\['([a-z0-9-]+)', '[^']*', '[^']*'\]/g)].map(m => m[1])),
    full = ids.filter(id => SHAPES.every(sh => found[id][sh] || fs.existsSync(path.join(APP, 'assets/frames', sh, id + '.webp')))),
    part = ids.filter(id => !full.includes(id)),
    add = full.filter(id => !have.has(id));
  if (add.length && !dry) {
    const rows = add
      .map(id => `    ['${id}', '${(T[id] || [id])[0].replace(/'/g, '’')}', '${(T[id] || [id, 'Новые'])[1].replace(/'/g, '’')}'],`)
      .join('\n');
    js = js.replace(/(\n  const FRAMES = \[\n[\s\S]*?)(\n  \];)/, `$1\n${rows}$2`);
    fs.writeFileSync(tf, js);
  }
  console.log(`Обработано картинок: ${n}${dry ? ' (пробный запуск, файлы не записаны)' : ''}.`);
  console.log(`Тем со всеми формами: ${full.length}; новых в списке рамок: ${add.length}${add.length ? ' — ' + add.join(', ') : ''}.`);
  if (part.length)
    console.log(
      'Не хватает форм (тема в список не добавлена): ' +
        part.map(id => `${id} — нет ${SHAPES.filter(sh => !found[id][sh]).join(', ')}`).join('; ')
    );
  const unk = ids.filter(id => !T[id]);
  if (unk.length) console.log('Нет в таблицах PROMPT.md (название = имя файла, группа «Новые»): ' + unk.join(', '));
})();
