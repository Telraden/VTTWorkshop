// Скрипт tools/frames-import.js: ответы Gemini (пурпурный фон) → WebP 2048 с прозрачным фоном и окном, миниатюры 160,
// тема со всеми шестью формами дописывается в список FRAMES (название и группа — из design/frames-gemini/PROMPT.md),
// тема без одной формы — нет. Пишет во временную папку (--to), настоящие рамки и tokens.js не трогает.
// Запуск: node tools/tests/frx1.js (сервер не нужен)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..');
const SHAPES = ['circle', 'square', 'hex', 'oct', 'dodec', 'wave'];
(async () => {
  const out = [],
    ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frx1-')),
    src = path.join(tmp, 'gemini'),
    dst = path.join(tmp, 'app');
  fs.mkdirSync(dst, { recursive: true });
  // копия списка рамок без двух тестовых тем: проверяем, что скрипт сам добавит полную и не добавит неполную
  fs.writeFileSync(
    path.join(dst, 'tokens.js'),
    fs
      .readFileSync(path.join(ROOT, 'app/tokens.js'), 'utf8')
      .split('\n')
      .filter(l => !/'gen-(steel|ice)',/.test(l))
      .join('\n')
  );
  // пробные ответы: пурпурный фон, сине-бирюзовое кольцо, пурпурное окно в центре; 1024 px, как у Gemini
  const b = await chromium.launch(),
    p = await b.newPage();
  const png = await p.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = '#ff00ff';
    g.fillRect(0, 0, 1024, 1024);
    g.beginPath();
    g.arc(512, 512, 490, 0, Math.PI * 2);
    g.fillStyle = '#2a8fb0';
    g.fill();
    g.beginPath();
    g.arc(512, 512, 384, 0, Math.PI * 2);
    g.fillStyle = '#ff00ff';
    g.fill();
    return c.toDataURL('image/png').split(',')[1];
  });
  for (const sh of SHAPES) {
    fs.mkdirSync(path.join(src, sh), { recursive: true });
    fs.writeFileSync(path.join(src, sh, 'gen-steel.png'), Buffer.from(png, 'base64'));
    if (sh !== 'wave') fs.writeFileSync(path.join(src, sh, 'gen-ice.png'), Buffer.from(png, 'base64'));
  }
  const log = execFileSync(process.execPath, [path.join(ROOT, 'tools/frames-import.js'), src, '--to', dst], { encoding: 'utf8' });
  const big = path.join(dst, 'assets/frames/circle/gen-steel.webp'),
    th = path.join(dst, 'assets/frames/thumb/hex/gen-steel.webp');
  ok(
    'файлы: 2048 webp и миниатюра 160 для каждой формы',
    fs.existsSync(big) && fs.existsSync(th) && SHAPES.every(sh => fs.existsSync(path.join(dst, 'assets/frames', sh, 'gen-steel.webp')))
  );
  // размеры и прозрачность: угол и центр прозрачные, кольцо непрозрачное и без пурпура
  const px = await p.evaluate(
    async ([a, t]) => {
      const load = async u => {
        const im = new Image();
        im.src = u;
        await im.decode();
        return im;
      };
      const A = await load(a),
        B = await load(t),
        c = document.createElement('canvas');
      c.width = c.height = 2048;
      const g = c.getContext('2d');
      g.drawImage(A, 0, 0);
      const at = (x, y) => [...g.getImageData(x, y, 1, 1).data];
      return { w: A.width, h: A.height, tw: B.width, corner: at(10, 10), center: at(1024, 1024), ring: at(1024, 1024 - 880) };
    },
    [
      'data:image/webp;base64,' + fs.readFileSync(big).toString('base64'),
      'data:image/webp;base64,' + fs.readFileSync(th).toString('base64'),
    ]
  );
  ok(`размер 2048 × 2048, миниатюра 160 (${px.w} × ${px.h}, ${px.tw})`, px.w === 2048 && px.h === 2048 && px.tw === 160);
  ok(`пурпурный фон и окно — прозрачные (угол α ${px.corner[3]}, центр α ${px.center[3]})`, px.corner[3] === 0 && px.center[3] === 0);
  ok(`кольцо осталось и без пурпура (${px.ring.join(', ')})`, px.ring[3] > 240 && px.ring[2] > px.ring[0]);
  const js = fs.readFileSync(path.join(dst, 'tokens.js'), 'utf8');
  ok('тема со всеми формами — в списке рамок с названием и группой из PROMPT.md', /\['gen-steel', 'Простая сталь', 'Общие'\]/.test(js));
  ok('тема без одной формы в список не попала, отчет называет недостающую', !/'gen-ice'/.test(js) && /gen-ice — нет wave/.test(log));
  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(out.join('\n'));
  const bad = out.some(x => x.startsWith('FAIL'));
  console.log(bad ? 'ЕСТЬ ОШИБКИ\n' + log : 'ВСЕ OK');
  process.exit(bad ? 1 : 0);
})();
