import { reg } from './reg.js';
// Основа: выбор элементов, разметка HTM, экранирование, сообщения, значки, окно ввода, чистка чужой разметки, хранение частями
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// Общие помощники
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Разметка в несколько строк. HTM`…` — обычная шаблонная строка, в которой перенос строки после «\» и отступ следующей строки
// в текст не попадают: длинную разметку можно писать по тегу на строку, а получается та же самая строка, что и в одну линию.
const HTM_PARTS = new WeakMap();
const HTM_ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
function htmCook(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== '\\') {
      out += c;
      continue;
    }
    const n = raw[++i];
    if (n === '\n' || n === '\r') {
      // продолжение строки: пропустить перенос и отступ после него
      if (n === '\r' && raw[i + 1] === '\n') i++;
      while (raw[i + 1] === ' ' || raw[i + 1] === '\t') i++;
    } else if (n === 'x') {
      out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (n === 'u') {
      if (raw[i + 1] === '{') {
        const e = raw.indexOf('}', i);
        out += String.fromCodePoint(parseInt(raw.slice(i + 2, e), 16));
        i = e;
      } else {
        out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16));
        i += 4;
      }
    } else out += n in HTM_ESC ? HTM_ESC[n] : n;
  }
  return out;
}
function HTM(strings, ...vals) {
  let P = HTM_PARTS.get(strings);
  if (!P) HTM_PARTS.set(strings, (P = strings.raw.map(htmCook)));
  let out = P[0];
  for (let i = 0; i < vals.length; i++) out += `${vals[i]}${P[i + 1]}`;
  return out;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sign = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
// число по-русски: до d знаков после запятой, запятая вместо точки (2,5 вместо 2.5)
const numRu = (n, d = 2) => String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = o => JSON.parse(JSON.stringify(o));
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show ' + kind;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = 'toast'), 2600);
}
function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// значок из данных системы: SVG рисуется маской цветом текста (виден в любой теме, акцент полупрозрачный), остальное — картинкой
// путь для url("…") в style: кодируются только опасные знаки (кавычки, скобки, \, &, ;, < >) — иначе путь вроде
// «Hunter's Mark.svg» ломал бы правило; уже закодированные пути (%20 от icoSrc) не трогаются. more — только готовые атрибуты
const cssUrl = src => String(src).replace(/["'()\\&;<>]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
const icoTag = (src, cls = 'ico', more = '') =>
  /\.svg(\?|$)/i.test(String(src || ''))
    ? `<span class="${cls} ico-m" aria-hidden="true" style="--i:url(&quot;${cssUrl(src)}&quot;)"${more}></span>`
    : `<img class="${cls}" src="${esc(src)}" alt=""${more}>`;
const icon = (id, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
// ввод строки своим окном (window.prompt в приложении не работает)
function askText(title, def = '') {
  return new Promise(res => {
    const o = h(
      HTM`<div class="mdl ask"><div class="mdl-b"><h3>${esc(title)}</h3><input class="ask-in" value="${esc(def)}"><div class="row gap">\
        <span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn sm" data-ask="1">ОК</button>\
        </div></div></div>`
    );
    document.body.appendChild(o);
    const i = $('.ask-in', o);
    i.focus();
    i.select();
    const done = v => {
      o.remove();
      res(v);
    };
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-ask]');
      if (b) done(b.dataset.ask === '1' ? i.value.trim() || null : null);
      else if (e.target === o) done(null);
    });
    i.addEventListener('keydown', e => {
      if (e.key === 'Enter') done(i.value.trim() || null);
      if (e.key === 'Escape') {
        e.stopPropagation();
        done(null);
      }
    });
  });
}

// картинка для холста: файлы приложения (vttimg://) грузятся с CORS, иначе холст нельзя выгрузить в PNG
function imgX() {
  const i = new Image();
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(i, 'src', {
    set(v) {
      if (/^vttimg:/.test(v)) i.crossOrigin = 'anonymous';
      d.set.call(i, v);
    },
    get() {
      return d.get.call(i);
    },
    configurable: true,
  });
  return i;
}

// ---------- безопасность и устойчивость ----------
// Чужие данные (импорт персонажа, книги лора, пакета) могут нести разметку со скриптами.
// cleanHTML оставляет обычное оформление и убирает все исполняемое: теги script/iframe/object/embed/link/meta/base/form,
// атрибуты on*, ссылки javascript: и data: (кроме картинок).
function cleanHTML(html) {
  if (!html || typeof html !== 'string' || !/[<]/.test(html)) return html || '';
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  d.querySelectorAll('script,iframe,object,embed,link,meta,base,form,frame,frameset,applet,svg script').forEach(n => n.remove());
  d.body.querySelectorAll('*').forEach(n => {
    for (const a of [...n.attributes]) {
      const k = a.name.toLowerCase(),
        v = String(a.value || '')
          .replace(/[\s\u0000-\u001f]/g, '')
          .toLowerCase();
      if (
        k.startsWith('on') ||
        k === 'srcdoc' ||
        ((k === 'href' || k === 'src' || k === 'xlink:href' || k === 'action' || k === 'formaction') &&
          (v.startsWith('javascript:') || v.startsWith('vbscript:') || (v.startsWith('data:') && !v.startsWith('data:image/'))))
      )
        n.removeAttribute(a.name);
    }
  });
  return d.body.innerHTML;
}
function cleanChar(c) {
  if (!c) return c;
  (c.texts || []).forEach(t => {
    if (t.html) t.html = cleanHTML(t.html);
    if (Array.isArray(t.hist))
      t.hist.forEach(h => {
        if (h && h.html) h.html = cleanHTML(h.html);
      });
  });
  (c.journal || []).forEach(j => {
    if (j && j.html) j.html = cleanHTML(j.html);
  });
  return c;
}
// ошибки, которые никто не поймал: показываем коротко и пишем в консоль, чтобы сбой не проходил молча
(function () {
  let last = 0;
  const show = (m, e) => {
    console.error('[VTT Workshop]', m, e || '');
    const now = Date.now();
    if (now - last < 4000) return;
    last = now;
    try {
      toast('Что-то пошло не так: ' + String(m).slice(0, 140), 'bad');
    } catch (x) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  };
  window.addEventListener('error', e => {
    if (e && e.message && !/ResizeObserver loop/.test(e.message)) show(e.message, e.error);
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e && e.reason;
    show(r && r.message ? r.message : String(r), r);
  });
})();
// ссылки-заглушки и подсказки без встроенных обработчиков (нужно для политики безопасности содержимого)
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href="#"]');
  if (a) e.preventDefault();
  const t = e.target.closest && e.target.closest('[data-toast]');
  if (t) toast(t.dataset.toast);
});

// ---------- хранилище частями ----------
// Большие хранилища (лор, стол) лежат не одним файлом, а оглавлением и частями: «<ключ>» — оглавление со списком id,
// «<ключ>-<id>» — одна книга или сцена. При сохранении пишутся только изменившиеся части.
// Старый формат (все в одном файле) читается как есть и переходит на новый при первом сохранении.
const Parts = {
  seen: {},
  async load(key, list) {
    const ix = await api.kvGet(key, null);
    if (!ix) return null;
    if (!Array.isArray(ix.parts)) return ix;
    const got = await Promise.all(ix.parts.map(id => api.kvGet(key + '-' + id, null))),
      o = { ...ix };
    delete o.parts;
    o[list] = got.filter(Boolean);
    Parts.seen[key] = new Map(o[list].map(x => [x.id, JSON.stringify(x)]));
    return o;
  },
  // сохранения одного ключа идут строго по очереди; часть считается записанной только после успешной записи
  chain: {},
  save(key, list, obj) {
    const run = () => Parts.saveNow(key, list, obj);
    return (Parts.chain[key] = (Parts.chain[key] || Promise.resolve()).then(run, run));
  },
  async saveNow(key, list, obj) {
    const seen = (Parts.seen[key] = Parts.seen[key] || new Map()),
      items = obj[list] || [],
      ids = new Set(items.map(x => x.id)),
      jobs = [];
    for (const x of items) {
      const j = JSON.stringify(x);
      if (seen.get(x.id) !== j) {
        seen.set(x.id, j);
        // сбой записи: часть снова считается измененной и запишется при следующем сохранении
        jobs.push(
          api.kvSet(key + '-' + x.id, x).catch(e => {
            if (seen.get(x.id) === j) seen.delete(x.id);
            throw e;
          })
        );
      }
    }
    for (const id of [...seen.keys()])
      if (id !== '#index' && !ids.has(id)) {
        seen.delete(id);
        jobs.push(
          api.kvSet(key + '-' + id, null).catch(e => {
            seen.set(id, '#retry');
            throw e;
          })
        );
      }
    const ix = { ...obj, parts: items.map(x => x.id) };
    delete ix[list];
    const ij = JSON.stringify(ix);
    if (seen.get('#index') !== ij) {
      seen.set('#index', ij);
      jobs.push(
        api.kvSet(key, ix).catch(e => {
          if (seen.get('#index') === ij) seen.delete('#index');
          throw e;
        })
      );
    }
    await Promise.all(jobs);
    return jobs.length;
  },
};
// подмена окна ввода в проверках
reg(
  { askText: () => askText },
  {
    // eslint-disable-next-line no-func-assign
    askText: v => (askText = v),
  }
);
export {
  $,
  $$,
  HTM,
  HTM_ESC,
  HTM_PARTS,
  Parts,
  askText,
  cleanChar,
  cleanHTML,
  clone,
  esc,
  h,
  htmCook,
  icoTag,
  icon,
  imgX,
  numRu,
  sign,
  toast,
  uid,
};
