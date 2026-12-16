// Повтор fetchAsset (net-main.js:754-790) с тем же кодом: сервер отдал заголовки и часть тела и замолчал / оборвал связь
const http = require('http');
function fetchAsset(url, timeout) {
  return new Promise(res => {
    http.get(url, { headers: {}, timeout }, r => {
      if (r.statusCode !== 200) { r.resume(); return res(null); }
      const bufs = []; let got = 0;
      r.on('data', d => { got += d.length; bufs.push(d); });
      r.on('end', () => res(Buffer.concat(bufs)));
    }).on('error', () => res(null));
  });
}
const mode = process.argv[2] || 'stall';
const srv = http.createServer((q, s) => {
  s.writeHead(200, { 'content-length': 100000 });
  s.write(Buffer.alloc(1000));
  if (mode === 'drop') setTimeout(() => q.socket.destroy(), 300);
  // stall: молчит
}).listen(0, async () => {
  const t0 = Date.now();
  const r = await Promise.race([fetchAsset('http://127.0.0.1:' + srv.address().port + '/img/x', 1000), new Promise(r => setTimeout(() => r('ЗАВИСЛО'), 6000))]);
  console.log(mode, 'итог через', Date.now() - t0, 'мс:', r === 'ЗАВИСЛО' ? 'промис не завершился (таймаут 1 с не сработал)' : r ? 'буфер ' + r.length : 'null');
  process.exit(0);
});
