// Картинки внутри данных (data:image/…;base64,…) → ссылки vttimg://i/<sha1>.<вид>.
// Разбор без регулярного выражения: на картинке больше ~5 МБ движок регулярных выражений V8 переполнял стек
// («Maximum call stack size exceeded» при kv:set — стол с большой картой не сохранялся).
// Маска тумана (поля explored и fogMask) остается внутри данных, как и короткие картинки (меньше 1024 знаков).
const HEAD = 'data:image/',
  KINDS = ['png', 'jpeg', 'jpg', 'webp', 'gif'],
  KEEP = /"(?:explored|fogMask)":"$/,
  MIN = 1024;
const b64 = c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 43 || c === 47 || c === 61;
// save(вид, base64) → имя файла или null (тогда картинка остается как была)
function extImages(s, save) {
  s = String(s);
  let out = '',
    from = 0,
    at = 0,
    i;
  while ((i = s.indexOf(HEAD, at)) !== -1) {
    at = i + HEAD.length;
    const semi = s.indexOf(';base64,', at);
    if (semi < 0) break;
    const kind = s.slice(at, semi);
    if (!KINDS.includes(kind) || KEEP.test(s.slice(Math.max(0, i - 12), i))) continue;
    const st = semi + 8;
    let j = st;
    while (j < s.length && b64(s.charCodeAt(j))) j++;
    if (j - st < MIN) continue;
    const name = save(kind, s.slice(st, j));
    if (!name) continue;
    out += s.slice(from, i) + 'vttimg://i/' + name;
    from = at = j;
  }
  return from ? out + s.slice(from) : s;
}
// Картинка по ссылке (решение 13.12.2026, пункт 5 аудита 3): скачивается один раз в главном процессе и дальше живет
// файлом, как выбранная с диска. Только http и https, не больше трех переадресаций, 20 МБ и 20 секунд; вид — по первым
// байтам файла (png, jpeg, webp, gif), а не по заголовку сервера. Ответ: { kind, b64 } или { err }
const IMG_MAX = 20 * 1024 * 1024;
function sniff(b) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.length > 6 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return 'gif';
  return '';
}
function fetchImg(url, hops = 0) {
  return new Promise(res => {
    let u;
    try {
      u = new URL(String(url || '').trim());
    } catch (e) {
      return res({ err: 'это не адрес картинки' });
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return res({ err: 'картинка грузится только по адресу http или https' });
    const mod = u.protocol === 'https:' ? require('https') : require('http');
    const rq = mod.get(u, { timeout: 20000, headers: { 'user-agent': 'VTT-Workshop', accept: 'image/*' } }, r => {
      const st = r.statusCode || 0;
      if (st >= 300 && st < 400 && r.headers.location) {
        r.resume();
        if (hops >= 3) return res({ err: 'слишком много переадресаций' });
        return fetchImg(new URL(r.headers.location, u).href, hops + 1).then(res);
      }
      if (st !== 200) return (r.resume(), res({ err: 'сервер ответил ' + st }));
      if (Number(r.headers['content-length']) > IMG_MAX) return (r.destroy(), res({ err: 'картинка больше 20 МБ' }));
      const bufs = [];
      let got = 0;
      r.on('data', d => {
        got += d.length;
        if (got > IMG_MAX) return (r.destroy(), res({ err: 'картинка больше 20 МБ' }));
        bufs.push(d);
      });
      r.on('end', () => {
        const b = Buffer.concat(bufs),
          kind = sniff(b);
        res(kind ? { kind, b64: b.toString('base64') } : { err: 'по ссылке не картинка (png, jpeg, webp или gif)' });
      });
      r.on('error', e => res({ err: e.message }));
    });
    rq.on('timeout', () => (rq.destroy(), res({ err: 'сервер не ответил за 20 секунд' })));
    rq.on('error', e => res({ err: e.message }));
  });
}
module.exports = { extImages, fetchImg, sniff };
