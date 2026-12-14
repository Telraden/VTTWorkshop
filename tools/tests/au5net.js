// au5net: защита ведущего от листа игрока (аудит 5, п. 1 и сетевые пункты). Без Electron и без сервера 8765:
// node tools/tests/au5net.js. Модули главного процесса берутся из корня проекта (или из AU5_ROOT — для проверки,
// что на прежнем коде случаи падают).
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const ROOT = process.env.AU5_ROOT || path.join(__dirname, '..', '..');
const img = require(path.join(ROOT, 'main-img.js'));
const wire = require(path.join(ROOT, 'net-wire.js'));
let bad = 0;
const ok = (name, v, info = '') => {
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + info));
  if (!v) bad++;
};
// PNG 1×1 больше 1024 байт не нужен: ownImgs сохраняет любой файл-картинку
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082',
  'hex'
);
(async () => {
  let hits = 0;
  const srv = http.createServer((q, r) => {
    hits++;
    r.writeHead(200, { 'content-type': 'image/png' });
    r.end(PNG);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const U = 'http://127.0.0.1:' + srv.address().port + '/';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'au5-'));
  try {
    // 1) лист от игрока: присланные extImg и extAt не принимаются
    const fn = wire.noExtImgNet || wire.noExtImg;
    const c = fn({ id: 'x', name: 'Чужой', extImg: [U + 'a.png'], extAt: { [U + 'a.png']: '__proto__.polluted' } });
    ok('присланный extImg отброшен', !(c.extImg || []).includes(U + 'a.png'), JSON.stringify(c.extImg));
    ok('присланный extAt отброшен', !c.extAt || !Object.keys(c.extAt).length, JSON.stringify(c.extAt));
    // ссылка в самом листе по-прежнему уходит в extImg (пусть и с путем поля)
    const c2 = fn({ id: 'y', portrait: 'https://example.com/p.png' });
    ok(
      'ссылка из листа — в extImg, поле пустое',
      !c2.portrait && (c2.extImg || [])[0] === 'https://example.com/p.png' && c2.extAt['https://example.com/p.png'] === 'portrait',
      JSON.stringify(c2)
    );
    // п. 27: ссылки на чужой компьютер (UNC) в любом виде file: уходят из листа; путь с буквой диска остается
    for (const u of ['file:////evil/share/x.png', 'file:/\\\\evil\\x.png', 'file://evil/x.png', '\\\\evil\\x.png']) {
      const cu = fn({ id: 'u', portrait: u });
      ok('ссылка ' + u + ' не остается в листе', !cu.portrait, String(cu.portrait));
    }
    const cl = fn({ id: 'l', portrait: 'file:///C:/img/x.png' });
    ok('путь с буквой диска не считается чужим', cl.portrait === 'file:///C:/img/x.png', String(cl.portrait));
    // 2) путь поля «__proto__.x» не дописывает свойство всем объектам
    const ch = { id: 'z', extImg: [U + 'p.png'], extAt: { [U + 'p.png']: '__proto__.polluted' } };
    await img.ownImgs(ch, dir, { ext: true });
    ok('Object.prototype не изменен', {}.polluted === undefined, String({}.polluted));
    // 3) адреса из сети — только общедоступные: 127.0.0.1 не скачивается
    const ch2 = { id: 'w', extImg: [U + 'q.png'], extAt: { [U + 'q.png']: 'portrait' } };
    await img.ownImgs(ch2, dir, { ext: true });
    ok('ссылка из сети на 127.0.0.1 не скачана', hits === 0 && !ch2.portrait, 'обращений ' + hits + ', портрет ' + ch2.portrait);
    // 4) свой адрес ведущего (кнопка, вставка в своем листе) по-прежнему скачивается
    const own = await img.fetchImg(U + 'own.png');
    ok('свой адрес в домашней сети скачивается по просьбе', own && own.kind === 'png', JSON.stringify(own).slice(0, 80));
    const pubR = await img.fetchImg(U + 'n.png', 0, { pub: true });
    ok('с запретом домашней сети — отказ', pubR && pubR.err, JSON.stringify(pubR).slice(0, 80));
    if (img.privIp) {
      const P = [
        '127.0.0.1',
        '10.1.2.3',
        '172.16.0.1',
        '172.31.255.1',
        '192.168.1.1',
        '169.254.1.1',
        '0.0.0.0',
        '::1',
        'fc00::1',
        'fd12::1',
        'fe80::1',
        '::ffff:127.0.0.1',
        '::ffff:192.168.0.1',
      ];
      const Q = ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700::1111'];
      ok('частные адреса распознаются', P.every(img.privIp), P.filter(a => !img.privIp(a)).join(' '));
      ok('общедоступные адреса не считаются частными', !Q.some(img.privIp), Q.filter(img.privIp).join(' '));
    } else ok('privIp есть', false);
  } finally {
    srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(bad ? `au5net: ошибок ${bad}` : 'au5net: ALL OK');
  process.exit(bad ? 1 : 0);
})();
