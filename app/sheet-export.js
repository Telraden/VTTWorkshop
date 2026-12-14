import { $, $$, HTM, applyColors, applyFont, esc, h, setBg, setTheme, toast } from './util.js';
import { G$ } from './reg.js';
import { Tpl } from './sheet-layout.js';
import { Flags } from './ui-flags.js';
// Экспорт листа: альбомный PDF (блоки по колонкам), HTML-файл с вкладками, печать листа и бланка.
// Вынесено из app.js. Функции приложения (лист по движку, тема) берутся из реестра G$ в момент вызова.
const SH = (...a) => G$.SH(...a);
// Альбомный лист и HTML-файл: блоки листа идут колонками, широкие блоки — во всю ширину, высота у всех по содержимому.
// Готовит разметку в контейнере: шапка с именем, отметка широких блоков.
function flowPrep(pr, c, S) {
  pr.classList.add('pflow');
  // во всю ширину идут только блоки с широкими таблицами (от шести столбцов); остальные встают в колонки
  $$('.tg > .w', pr).forEach(w => {
    const cols = Math.max(0, ...$$('table', w).map(t => Math.max(0, ...[...t.rows].slice(0, 3).map(r => r.cells.length))));
    w.classList.toggle('pwide', cols >= 6);
  });
  // высокий блок (выше половины альбомного листа) встает во всю ширину, а его содержимое само идет колонками и переносится по страницам
  $$('.tg > .w', pr).forEach(w => w.classList.toggle('ptall', w.getBoundingClientRect().height > 360));
  const camp = c.campaign ? ' · ' + c.campaign : '';
  pr.insertAdjacentHTML(
    'afterbegin',
    HTM`<header class="pf-head"><b>${esc(c.name || 'Без имени')}</b><span>${esc(S.name || '')}${esc(camp)}</span>\
      <small>VTT Workshop · ${new Date().toLocaleDateString('ru-RU')}</small></header>`
  );
}
// Раскладка блоков по колонкам. Порядок блоков сохраняется: раздел читается сверху вниз по первой колонке, затем по второй и так далее.
// Блоки делятся на n подряд идущих групп так, чтобы самая высокая колонка была как можно ниже, — колонки выходят ровными.
// Широкие и высокие блоки остаются во всю ширину между группами колонок. Повторный вызов перекладывает заново.
// Функция не опирается ни на что снаружи: ее текст целиком кладется и в HTML-файл листа.
function flowCols(root, n) {
  root.querySelectorAll('.pf-cols').forEach(g => {
    [...g.querySelectorAll('.pf-col > .w')].sort((x, y) => x.dataset.pfi - y.dataset.pfi).forEach(w => g.parentNode.insertBefore(w, g));
    g.remove();
  });
  const build = (tg, run) => {
    const g = document.createElement('div');
    g.className = 'pf-cols';
    tg.insertBefore(g, run[0]);
    const cols = Array.from({ length: n }, () => {
      const c = document.createElement('div');
      c.className = 'pf-col';
      return g.appendChild(c);
    });
    // высоты меряются в колонке той же ширины, что будет на листе
    run.forEach(w => cols[0].appendChild(w));
    const H = run.map(w => w.offsetHeight + (parseFloat(getComputedStyle(w).marginBottom) || 0));
    const fits = cap => {
      let k = 1,
        s = 0;
      for (const h of H) {
        if (h > cap) return false;
        if (s + h > cap) {
          k++;
          s = 0;
        }
        s += h;
      }
      return k <= n;
    };
    let lo = Math.max(...H),
      hi = H.reduce((x, y) => x + y, 0);
    while (hi - lo > 1) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    const cap = fits(lo) ? lo : hi;
    let k = 0,
      s = 0;
    run.forEach((w, i) => {
      if (s > 0 && s + H[i] > cap) {
        k++;
        s = 0;
      }
      s += H[i];
      cols[Math.min(k, n - 1)].appendChild(w);
    });
  };
  root.querySelectorAll('.tg').forEach(tg => {
    const W = [...tg.children].filter(x => x.classList.contains('w'));
    W.forEach((w, i) => (w.dataset.pfi = i));
    let run = [];
    for (const w of W) {
      if (w.classList.contains('pwide') || w.classList.contains('ptall')) {
        if (run.length) build(tg, run);
        run = [];
      } else run.push(w);
    }
    if (run.length) build(tg, run);
  });
}
// Картинки самого приложения (значки систем, готовые рамки) в отдельном файле не откроются по своим адресам:
// каждая такая ссылка заменяется содержимым картинки. Картинки пользователя (vttimg) вкладывает главный процесс при сохранении.
async function inlineAssets(html) {
  const urls = [...new Set(html.match(/(?:systems|assets)\/[\w./-]+\.(?:png|jpe?g|webp|svg|gif)/g) || [])],
    MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', gif: 'image/gif' };
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      const buf = new Uint8Array(await r.arrayBuffer());
      let bin = '';
      for (let k = 0; k < buf.length; k += 8192) bin += String.fromCharCode.apply(null, buf.subarray(k, k + 8192));
      html = html.split(u).join(`data:${MIME[u.split('.').pop().toLowerCase()]};base64,${btoa(bin)}`);
    } catch (e) {
      /* картинка не прочиталась — в файле останется ссылка, остальной лист цел */
    }
  }
  return html;
}
// HTML-файл листа: один файл со всеми вкладками, стилями и картинками внутри; выглядит как лист в приложении (вкладки, сетка блоков),
// открывается в любом браузере; при печати вкладки идут подряд
async function sheetHtml(c, S) {
  const t = c.tpl.screen,
    pr = $('#print') || document.body.appendChild(h('<div id="print"></div>'));
  SH(S).bind(
    S,
    c,
    () => {},
    () => {},
    false
  );
  pr.className = 'measuring';
  applyFont(pr, c && c.font);
  if (SH(S).forTpl) SH(S).forTpl(t);
  Tpl.render(pr, t, SH(S).ctx(), { all: true });
  if (SH(S).forTpl) SH(S).forTpl(null);
  // HTML-файл открывается с закрытыми описаниями (раскрываются щелчком); раскрытие всех — только для альбомного PDF
  $$('details', pr).forEach(d => (d.open = false));
  // счетчики (ЕЖ, ЕУ, очки, запасы) в файле остаются живыми: значение меняется кнопками и запоминается браузером
  $$('.stepper', pr).forEach(x => {
    if ($('b', x) && $$('button', x).length >= 2) x.classList.add('ex-step');
  });
  $$(
    '.edit, .pb, button.btn, .w-ov, .stabs, .stepper:not(.ex-step) > button, .asp-act, [data-geon], .g-addrow, .pickbox, .cal-setbox, [data-cal]',
    pr
  ).forEach(x => x.remove());
  $$('button', pr).forEach(b =>
    b.closest('.ex-step')
      ? (b.removeAttribute('disabled'), (b.className = ('exb ' + b.className).trim()))
      : b.replaceWith(Object.assign(document.createElement('span'), { className: b.className, innerHTML: b.innerHTML }))
  );
  $$('input, select, textarea', pr).forEach(el => {
    const v =
      el.type === 'checkbox' || el.type === 'radio'
        ? el.checked
          ? '☑'
          : '☐'
        : el.tagName === 'SELECT'
          ? (el.selectedOptions[0] || {}).textContent || ''
          : el.value;
    el.replaceWith(Object.assign(document.createElement('span'), { className: 'pf-val', textContent: v }));
  });
  // файл повторяет лист в приложении: те же вкладки в том же порядке, блоки на тех же местах сетки; вкладки переключает встроенный скрипт
  Flags.scan(pr); // классы-флаги вместо :has() — и в файл листа (ui-flags.js)
  const pages = $$('.tpl-all > .tg, .tpl-all > .cvp', pr),
    camp = c.campaign ? ' · ' + c.campaign : '',
    many = t.pages.length > 1;
  const body = HTM`<header class="pf-head"><b>${esc(c.name || 'Без имени')}</b><span>${esc(S.name || '')}${esc(camp)}</span>\
    <small>VTT Workshop · ${new Date().toLocaleDateString('ru-RU')}</small></header>\
    <div class="sheet">${
      many
        ? HTM`<nav class="stabs">${t.pages
            .map((pg, i) => `<button type="button" class="stab${i ? '' : ' on'}" data-ptab="${esc(pg.id)}">${esc(pg.title)}</button>`)
            .join('')}\
          </nav>`
        : ''
    }${t.pages
      .map(
        (pg, i) =>
          HTM`<section class="ex-pg${i ? '' : ' on'}" data-pg="${esc(pg.id)}">${many ? `<h2 class="pg-title">${esc(pg.title)}</h2>` : ''}\
            ${pages[i] ? pages[i].outerHTML : ''}</section>`
      )
      .join('')}</div>`;
  // тема листа: цвета берутся так же, как для цветного PDF
  const prevSheet = document.body.dataset.sheet,
    prevStyle = document.body.getAttribute('style') || '',
    light = c.printColor === 'light';
  if (light) {
    document.body.dataset.sheet = 'light';
    applyColors(null);
  } else {
    setTheme(t.theme || c.theme, c.colors);
    setBg(c.bg, c.bgDim, c.bgPal); // фон листа переносится в файл
  }
  const bodySheet = document.body.dataset.sheet || '',
    bodyStyle = document.body.getAttribute('style') || '',
    root = document.documentElement;
  let css = '';
  for (const l of $$('link[rel="stylesheet"]')) {
    if (/fonts\.css/.test(l.href)) {
      // встроенные шрифты: в файл кладутся только те, что на листе действительно используются (основные начертания кириллицы и латиницы)
      const used = new Set(
        [pr, ...$$('*', pr)].map(el => (getComputedStyle(el).fontFamily.split(',')[0] || '').replace(/["']/g, '').trim().toLowerCase())
      );
      try {
        const faces = (await (await fetch(l.href)).text()).match(/@font-face\s*{[^}]*}/g) || [];
        for (const f of faces) {
          const fam = ((f.match(/font-family:\s*([^;]+)/) || [])[1] || '').replace(/["']/g, '').trim().toLowerCase(),
            u = (f.match(/url\(([^)]+)\)/) || [])[1];
          if (!u || !used.has(fam) || /-ext-/.test(u)) continue;
          const src = new URL(u.replace(/["']/g, ''), l.href).href,
            buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
          let bin = '';
          for (let k = 0; k < buf.length; k += 8192) bin += String.fromCharCode.apply(null, buf.subarray(k, k + 8192));
          css += f.replace(/url\([^)]+\)/, `url(data:font/woff2;base64,${btoa(bin)})`) + '\n';
        }
      } catch (e) {
        /* без файлов шрифтов лист откроется со шрифтами системы */
      }
      continue;
    }
    try {
      css += (await (await fetch(l.href)).text()) + '\n';
    } catch (e) {
      /* без этого файла стилей лист откроется, но проще оформленным */
    }
  }
  const html = HTM`<!doctype html><html lang="ru" class="${light ? '' : 'h-pcolor'}${document.body.classList.contains('has-bg') ? ' h-bg' : ''}" data-theme="${esc(root.dataset.theme || 'dark')}" style="${esc(root.getAttribute('style') || '')}"><head><meta charset="utf-8">\
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(c.name || 'Персонаж')} — лист</title>\
    <style>${css.replace(/<\/style/gi, '<\\/style')}</style><style>@page { size: A4 landscape; margin: 8mm; }</style></head>\
    <body class="exported${light ? '' : ' pcolor'}${document.body.classList.contains('has-bg') ? ' has-bg' : ''}" data-eng="${esc(S.engine || '')}" data-cid="${esc(c.id || '')}" data-sheet="${esc(bodySheet)}" style="${esc(bodyStyle)}">\
    <div id="print" class="exsheet ${esc(pr.className.replace('measuring', '').trim())}" style="${esc(pr.getAttribute('style') || '')}">${body}</div>\
    <script>(function () {
      var R = document.getElementById('print'), tabs = R.querySelectorAll('.stab'), pgs = R.querySelectorAll('.ex-pg');
      document.body.classList.add('ex-js');
      var show = function (id) {
        var ok = false;
        pgs.forEach(function (p) { if (p.getAttribute('data-pg') === id) ok = true; });
        if (!ok) return;
        pgs.forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-pg') === id); });
        tabs.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-ptab') === id); });
      };
      tabs.forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-ptab')); try { history.replaceState(null, '', '#' + b.getAttribute('data-ptab')); } catch (e) {} }); });
      if (location.hash) show(decodeURIComponent(location.hash.slice(1)));
      // живой файл: счетчики, броски и описания работают без приложения (значения счетчиков помнит браузер)
      var KEY = 'vttw:' + (document.body.getAttribute('data-cid') || document.title), st = {}, ENG = document.body.getAttribute('data-eng') || '';
      try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
      R.querySelectorAll('.ex-step').forEach(function (s, i) {
        var b = s.querySelector('b'), sm = s.querySelector('small'), bt = s.querySelectorAll('button'),
          max = sm ? parseInt((sm.textContent.match(/-?\\d+/) || [])[0], 10) : NaN;
        if (st[i] != null) b.textContent = st[i];
        var ch = function (d) {
          var v = (parseInt(String(b.textContent).replace('−', '-'), 10) || 0) + d;
          if (!isNaN(max)) v = Math.min(max, v);
          b.textContent = v; st[i] = v;
          try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {}
        };
        bt[0].addEventListener('click', function () { ch(-1); });
        bt[bt.length - 1].addEventListener('click', function () { ch(1); });
      });
      var box = document.createElement('div'); box.className = 'ex-pop'; document.body.appendChild(box);
      var tm, pop = function (head, text, keep) {
        box.innerHTML = ''; var hh = document.createElement('b'); hh.textContent = head; var pp = document.createElement('p'); pp.textContent = text;
        box.appendChild(hh); box.appendChild(pp); box.classList.add('on'); clearTimeout(tm);
        if (!keep) tm = setTimeout(function () { box.classList.remove('on'); }, 6000);
      };
      box.addEventListener('click', function () { box.classList.remove('on'); });
      var d = function (n) { return 1 + Math.floor(Math.random() * n); };
      R.addEventListener('click', function (e) {
        var r = e.target.closest ? e.target.closest('.roll') : null;
        if (r) {
          var t = r.textContent.trim().replace('−', '-'), row = r.closest('tr, li, .skc, div'), nm = (r.getAttribute('title') || r.getAttribute('data-tip') || r.getAttribute('aria-label') || '').trim(),
            fc = row && row.firstElementChild && row.firstElementChild !== r ? row.firstElementChild : null, ru = fc ? fc.querySelector('.nm2 span') : null,
            name = ((ru || fc || {}).textContent || nm || 'Бросок').trim().slice(0, 60),
            m = t.match(/^(\\d*)d(\\d*)\\s*([+-]\\s*\\d+)?/i), i, a = [], sum = 0;
          if (m) {
            for (i = 0; i < (parseInt(m[1], 10) || 1); i++) a.push(d(parseInt(m[2], 10) || 6));
            sum = a.reduce(function (x, y) { return x + y; }, 0) + (parseInt((m[3] || '0').replace(/\\s/g, ''), 10) || 0);
            return pop(name + ': ' + t, 'Кубы ' + a.join(', ') + ' → итог ' + Math.max(0, sum));
          }
          if (/^[+-]?\\d+$/.test(t)) {
            var n = parseInt(t, 10);
            if (/gurps/.test(ENG)) {
              a = [d(6), d(6), d(6)]; sum = a[0] + a[1] + a[2];
              return pop(name + ': 3d6 под ' + n, 'Кубы ' + a.join(', ') + ' = ' + sum + ' → ' + (sum <= n ? 'успех на ' + (n - sum) : 'провал на ' + (sum - n)));
            }
            if (/fate/.test(ENG)) {
              for (i = 0; i < 4; i++) a.push(d(3) - 2);
              sum = a.reduce(function (x, y) { return x + y; }, 0);
              return pop(name + ': 4dF' + (n < 0 ? '' : '+') + n, 'Кубы ' + a.map(function (x) { return x > 0 ? '+' : x < 0 ? '−' : '0'; }).join(' ') + ' → итог ' + (sum + n));
            }
            sum = d(20);
            return pop(name + ': d20' + (n < 0 ? '' : '+') + n, 'Куб ' + sum + ' → итог ' + (sum + n));
          }
          return;
        }
        var tp = e.target.closest ? e.target.closest('[data-tip]') : null;
        if (tp && tp.getAttribute('data-tip')) {
          var nn = tp.querySelector('.nm2 span') || tp.querySelector('.nm2') || tp;
          pop(nn.textContent.trim().slice(0, 80), tp.getAttribute('data-tip'), true);
        }
      });
    })();</script></body></html>`;
  const full = await inlineAssets(html);
  document.body.setAttribute('style', prevStyle);
  if (prevSheet) document.body.dataset.sheet = prevSheet;
  else delete document.body.dataset.sheet;
  pr.innerHTML = '';
  pr.className = '';
  setTheme(c.theme, c.colors);
  setBg(G$.state && G$.state.tab === 'sheet' ? c.bg : null, c.bgDim, c.bgPal);
  const f = await api.saveText((c.name || 'персонаж') + '.html', full, G$.SaveDirs ? G$.SaveDirs.where('pdf', { char: c }) : null);
  if (f) toast('HTML-файл листа сохранен');
}
async function printSheet({ c, S, t, blank = false, name = 'лист', paper = false, color = false, land = false }) {
  const pr = $('#print') || document.body.appendChild(h('<div id="print"></div>'));
  SH(S).bind(
    S,
    c,
    () => {},
    () => {},
    blank
  );
  pr.className = 'measuring';
  applyFont(pr, c && c.font);
  if (SH(S).forTpl) SH(S).forTpl(t);
  Tpl.render(pr, t, SH(S).ctx(), { all: true });
  if (SH(S).forTpl) SH(S).forTpl(null);
  if (!land || !c || c.printOpen !== false) $$('details', pr).forEach(d => (d.open = true));
  if (land) $$('.g-addrow, .pickbox, .cal-setbox, [data-cal]', pr).forEach(x => x.remove());
  $$('.edit, .pb, button.btn, .w-ov, .stabs, .stepper > button, .asp-act, [data-geon]', pr).forEach(x => x.remove());
  // на бумаге не нужны экранные детали листа: замок черты шаблона, «×», карандаш, «Указать книгу…», форма нового счетчика,
  // подсказки «Здесь появятся…» и «Портрет: щелчок — выбрать»
  $$('.g-lock, [data-gedel], .gy-pen, .bkv-set, .g-res-add, .muted.empty, .portrait > span', pr).forEach(x => x.remove());
  $$('.w-in', pr).forEach(x => (x.scrollTop = 0));
  // печать A4 (холст): поиск и школы над заклинаниями и ремесло под снаряжением — только для экрана, на бумаге место нужнее
  if (t.mode === 'canvas') $$('.sp-bar, details.craft', pr).forEach(x => x.remove());
  // доступные техники и «Общие приемы» (от навыков, 0 очков, gurps-tech-auto.js) — подсказка экрана; на бумаге — только купленные
  if (t.mode === 'canvas') $$('tbody.g-tq', pr).forEach(x => x.remove());
  if (t.mode === 'canvas') Tpl.markOver(pr);
  if (land) {
    // ширина как у альбомного листа A4 без полей: высоты блоков меряются в тех же колонках, что будут на бумаге
    flowPrep(pr, c, S);
    pr.style.width = '1062px';
    flowCols(pr, 3);
    pr.style.width = '';
  }
  const canvas = t.mode === 'canvas';
  const fields = [];
  if (canvas)
    $$('.cvp', pr).forEach((pg, i) => {
      const pr0 = pg.getBoundingClientRect(),
        k = 595.28 / pr0.width;
      $$('[data-ff]', pg).forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        const w = el.closest('.w');
        const wr = w ? w.getBoundingClientRect() : pr0;
        if (r.top >= wr.bottom - 2 || r.left >= wr.right - 2) return; // вне рамки блока — не видно на листе
        const top = Math.max(r.top, wr.top),
          bottom = Math.min(r.bottom, wr.bottom);
        fields.push({
          page: i,
          kind: el.dataset.ff,
          name: el.dataset.fn,
          value: el.dataset.fv,
          x: (r.left - pr0.left) * k,
          y: (top - pr0.top) * k,
          w: r.width * k,
          h: (bottom - top) * k,
          fs: parseFloat(getComputedStyle(el).fontSize) * k * (parseFloat((el.closest('.w-in') || {}).style?.zoom) || (t.pz || 62) / 100),
        });
      });
    });
  const prevSheet = document.body.dataset.sheet,
    prevStyle = document.body.getAttribute('style') || '';
  if (color && c) {
    setTheme(t.theme || c.theme, c.colors);
    document.body.classList.add('pcolor');
  } else {
    document.body.dataset.sheet = 'light';
    applyColors(null);
  }
  const st = document.head.appendChild(
    h(`<style id="pstyle">@page { size: A4${land ? ' landscape' : ''}; margin: ${land ? '8mm' : canvas || color ? 0 : '12mm'}; }</style>`)
  );
  pr.className = land ? 'pflow' : '';
  document.body.classList.toggle('pland', land);
  applyFont(pr, c && c.font);
  document.body.classList.add('printing');
  if (fields.length && api.desktop) document.body.classList.add('withfields');
  try {
    if (paper) await api.printPaper();
    else {
      const f = await api.printPdf({
        name,
        fields: api.desktop ? fields : [],
        canvas,
        where: G$.SaveDirs ? G$.SaveDirs.where('pdf', { char: c }) : null,
      });
      if (f) toast(fields.length ? `PDF сохранен, полей: ${fields.length}` : 'PDF сохранен');
    }
  } finally {
    document.body.classList.remove('printing', 'withfields', 'pcolor', 'pland');
    document.body.setAttribute('style', prevStyle);
    pr.innerHTML = '';
    st.remove();
    if (prevSheet) document.body.dataset.sheet = prevSheet;
    else delete document.body.dataset.sheet;
  }
}
export { flowCols, sheetHtml, printSheet };
