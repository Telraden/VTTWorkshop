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
// Адреса домашней и служебной сети (аудит 5, п. 1): ссылки, пришедшие по сети, по ним не скачиваются — иначе игрок
// заставил бы приложение ведущего обращаться к его роутеру или к сервисам на его компьютере
function privIp(a) {
  a = String(a || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  const m4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  if (m4) {
    const [p, q] = [Number(m4[1]), Number(m4[2])];
    return (
      p === 0 ||
      p === 10 ||
      p === 127 ||
      (p === 169 && q === 254) ||
      (p === 172 && q >= 16 && q <= 31) ||
      (p === 192 && q === 168) ||
      (p === 100 && q >= 64 && q <= 127) ||
      p >= 224
    );
  }
  if (!a.includes(':')) return false;
  return a === '::' || a === '::1' || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || /^ff/.test(a) || /^::ffff:/.test(a);
}
// o.pub — только общедоступные адреса: имя проверяется после разрешения DNS, соединение идет на проверенный адрес
// (и после каждой переадресации)
function pubLookup(host, opts, cb) {
  require('dns').lookup(host, { ...(typeof opts === 'object' ? opts : {}), all: false }, (e, addr, fam) => {
    if (e) return cb(e);
    if (privIp(addr)) return cb(new Error('адрес из домашней сети: по ссылке из сети не скачивается'));
    cb(null, addr, fam);
  });
}
// Срок: 20 с тишины и общий предел на всю загрузку с поиском имени (DNS) и переадресациями — o.all, по умолчанию 30 с.
// Прежде «20 с» было только сроком тишины: медленный сервер держал запрос сколько угодно, DNS — без срока
// (аудит «с пристрастием» 17.12.2026, п. 3)
const IMG_ALL = 30000;
function fetchImg(url, hops = 0, o = {}) {
  if (!o.until) o = { ...o, until: Date.now() + (Number(o.all) > 0 ? Number(o.all) : IMG_ALL) };
  return new Promise(res0 => {
    let fin = false,
      rq = null;
    const res = v => {
      if (fin) return;
      fin = true;
      clearTimeout(tm);
      res0(v);
    };
    const left = o.until - Date.now();
    const tm = setTimeout(
      () => {
        try {
          if (rq) rq.destroy();
        } catch (e) {
          /* уже закрыт */
        }
        res({ err: 'картинка не скачалась за ' + Math.round((Number(o.all) > 0 ? Number(o.all) : IMG_ALL) / 1000) + ' с' });
      },
      Math.max(0, left)
    );
    if (left <= 0) return;
    let u;
    try {
      u = new URL(String(url || '').trim());
    } catch (e) {
      return res({ err: 'это не адрес картинки' });
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return res({ err: 'картинка грузится только по адресу http или https' });
    if (o.pub && (privIp(u.hostname) || /^localhost$|\.localhost$/i.test(u.hostname)))
      return res({ err: 'адрес из домашней сети: по ссылке из сети не скачивается' });
    const mod = u.protocol === 'https:' ? require('https') : require('http');
    const opt = { timeout: 20000, headers: { 'user-agent': 'VTT-Workshop', accept: 'image/*' } };
    if (o.pub) opt.lookup = pubLookup;
    rq = mod.get(u, opt, r => {
      const st = r.statusCode || 0;
      if (st >= 300 && st < 400 && r.headers.location) {
        r.resume();
        if (hops >= 3) return res({ err: 'слишком много переадресаций' });
        return fetchImg(new URL(r.headers.location, u).href, hops + 1, o).then(res);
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
      r.on('aborted', () => res({ err: 'связь оборвалась' }));
    });
    rq.on('timeout', () => (rq.destroy(), res({ err: 'сервер не ответил за 20 секунд' })));
    rq.on('error', e => res({ err: e.message }));
  });
}
// картинка base64 → файл в папке картинок под тем же именем, что дает main.js ext (sha1 от base64, 20 знаков)
function saveB64(dir, kind, b64) {
  const fs = require('fs'),
    path = require('path'),
    crypto = require('crypto');
  const e = kind === 'jpg' ? 'jpeg' : kind,
    name = crypto.createHash('sha1').update(b64).digest('hex').slice(0, 20) + '.' + e,
    p = path.join(dir, name);
  // через временный файл и переименование, как остальные записи (main.js wfile): оборванная запись не оставит
  // половину картинки под ее окончательным именем
  // та же картинка уже есть: время файла — сейчас, иначе уборка картинок без ссылок (main.js, файлы старше суток)
  // могла удалить ее до первой записи данных со ссылкой (аудит «с пристрастием», п. 7)
  if (fs.existsSync(p))
    try {
      const t = new Date();
      fs.utimesSync(p, t, t);
    } catch (e) {
      /* только для чтения — не страшно */
    }
  else {
    const tmp = p + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, Buffer.from(b64, 'base64'));
    try {
      fs.renameSync(tmp, p);
    } catch (e) {
      try {
        fs.unlinkSync(tmp);
      } catch (x) {
        /* временного файла нет */
      }
      if (!fs.existsSync(p)) throw e;
    }
  }
  return 'vttimg://i/' + name;
}
// Свои картинки по ссылке → файлы (замечание автора 13.12.2026: «если игрок у себя поставил картинку или токен, они у меня
// должны отображаться тоже»). Поле-картинка (портрет, токен, облики…) со ссылкой http/https скачивается сразу при записи
// персонажа и в любом случае до отправки ведущему; ext — еще и адреса, отложенные в extImg (место — extAt): только для
// своего персонажа. Удачные адреса помнятся (повторная запись не качает заново), неудачные — 10 минут не повторяются.
// Ответ — сколько картинок поставлено
const IMG_KEY = /^(portrait|token|img|image|images|art|icon|pic|avatar|bg|background|src|cover|photo)$/i,
  URL_RE = /^\s*https?:\/\//i,
  okUrl = new Map(),
  badUrl = new Map();
async function urlRef(dir, u, o = {}) {
  u = String(u).trim();
  if (okUrl.has(u)) return okUrl.get(u);
  if (badUrl.has(u) && Date.now() - badUrl.get(u) < 10 * 60 * 1000) return '';
  const r = await fetchImg(u, 0, o);
  if (r.err) return (badUrl.set(u, Date.now()), '');
  let ref = '';
  try {
    ref = saveB64(dir, r.kind, r.b64);
  } catch (e) {
    return '';
  }
  okUrl.set(u, ref);
  return ref;
}
// одна загрузка адреса на всех ждущих (две записи персонажа подряд не качают одно и то же дважды)
const inflight = new Map();
function urlRefP(dir, u, o = {}) {
  u = String(u).trim();
  if (okUrl.has(u)) return Promise.resolve(okUrl.get(u));
  if (inflight.has(u)) return inflight.get(u);
  const p = urlRef(dir, u, o).finally(() => inflight.delete(u));
  inflight.set(u, p);
  return p;
}
const hasUrl = (o, d = 0) =>
  !!o &&
  typeof o === 'object' &&
  d < 40 &&
  Object.keys(o).some(k => (typeof o[k] === 'string' ? IMG_KEY.test(k) && URL_RE.test(o[k]) : hasUrl(o[k], d + 1)));
const BAD_KEY = new Set(['__proto__', 'constructor', 'prototype']);
// o.wait — сколько мс ждать скачивания (запись персонажа): что не успело, остается ссылкой в этой записи и докачивается
// дальше; o.later получает список таких загрузок (main.js ставит картинку второй записью). Без o.wait — ждет до конца
async function ownImgs(c, dir, o = {}) {
  if (!c || typeof c !== 'object' || !dir) return 0;
  let n = 0;
  const later = [];
  let stop = null;
  const until = o.wait > 0 ? new Promise(r => (stop = setTimeout(() => r(''), o.wait))) : null;
  const get = (u, oo) => {
    const p = urlRefP(dir, u, oo);
    if (!until) return p;
    return Promise.race([p, until]).then(ref => {
      if (!ref && inflight.has(String(u).trim())) later.push(p);
      return ref;
    });
  };
  const walk = async (x, d) => {
    if (!x || typeof x !== 'object' || d > 40) return;
    for (const k of Object.keys(x)) {
      if (d === 0 && (k === 'extImg' || k === 'extAt')) continue;
      const v = x[k];
      if (typeof v === 'string') {
        if (IMG_KEY.test(k) && URL_RE.test(v)) {
          const ref = await get(v);
          if (ref) ((x[k] = ref), n++);
        }
      } else if (v && typeof v === 'object') await walk(v, d + 1);
    }
  };
  if (hasUrl(c)) await walk(c, 0);
  if (o.ext && Array.isArray(c.extImg) && c.extImg.length) {
    const at = c.extAt && typeof c.extAt === 'object' ? c.extAt : {},
      left = [];
    for (const u of c.extImg) {
      // путь поля — только по своим полям объекта (аудит 5, п. 1: «__proto__.x» дописал бы свойство всем объектам)
      const p = String((Object.hasOwn(at, u) && at[u]) || 'portrait').split('.');
      let t = c;
      for (const s of p.slice(0, -1)) t = t && typeof t === 'object' && !BAD_KEY.has(s) && Object.hasOwn(t, s) ? t[s] : null;
      const last = p[p.length - 1],
        free = t && typeof t === 'object' && !BAD_KEY.has(last) && !(Object.hasOwn(t, last) && t[last] && String(t[last]).trim());
      // адреса в extImg всегда пришли по сети — только общедоступные
      const ref = free && URL_RE.test(u) ? await get(u, { pub: true }) : '';
      if (ref) ((t[last] = ref), n++, delete at[u]);
      else if (free) left.push(u);
      else delete at[u];
    }
    if (left.length) ((c.extImg = left), (c.extAt = at));
    else (delete c.extImg, delete c.extAt);
  }
  clearTimeout(stop);
  if (Array.isArray(o.later)) o.later.push(...later);
  return n;
}
module.exports = { extImages, fetchImg, sniff, saveB64, ownImgs, hasUrl, privIp };
