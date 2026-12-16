// fetchImg (main-img.js) — «20 секунд» это время тишины сокета, а не предел на всю загрузку:
// сервер, который отдает по байту раз в полсекунды, держит запрос сколько угодно (до 20 МБ). Код берется из проекта как есть.
const http = require('http');
const { fetchImg } = require(process.argv[2] + '/main-img.js');
const srv = http.createServer((q, s) => {
  s.writeHead(200, { 'content-type': 'image/png' });
  s.write(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
  const t = setInterval(() => s.write(Buffer.from([0])), 500);
  q.on('close', () => clearInterval(t));
}).listen(0, async () => {
  const t0 = Date.now();
  const r = await Promise.race([fetchImg('http://127.0.0.1:' + srv.address().port + '/a.png'), new Promise(r => setTimeout(() => r('ЕЩЕ ЖДЕТ'), 30000))]);
  console.log('через', Math.round((Date.now() - t0) / 1000), 'с:', typeof r === 'string' ? r + ' (обещанные 20 с прошли)' : JSON.stringify(r).slice(0, 80));
  process.exit(0);
});
