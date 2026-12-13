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
module.exports = { extImages };
