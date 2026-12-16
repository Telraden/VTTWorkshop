// Сторож внутреннего отступа у рамок (правило автора 16.12.2026: «тексты за рамки выходят… отступы там скажем обязательные»).
// Рамка — видимый блок с линией со всех четырех сторон (border или кольцо box-shadow «0 0 0 Npx»): карточка, панель,
// окно, плитка, вложенная рамка. Ее содержимое — тексты, поля, кнопки, картинки и вложенные рамки, у которых эта рамка
// ближайшая. Правило: содержимое не выходит за рамку и не ближе к ее внутренней кромке, чем токены
// (app/assets/tokens/layout.css, сторож читает их со страницы):
//   --pad-box     8 px — текст слева и справа;
//   --pad-box-y   4 px — текст сверху и снизу (строку держит еще и высота строки);
//   --pad-box-sm  4 px — кнопки, поля, картинки, вложенные рамки (у них свой отступ внутри) и весь текст
//                        в плотной рамке: ниже --pad-box-h (40 px) или уже --pad-box-w (120 px) — метка, клавиша, плитка.
// У плотной рамки ниже 40 px верх и низ не меряются (одна строка). Исключения — EXEMPT, каждое с причиной.
// Используют: scw1.js (каждый экран, флаг --pad) и pad-shots.js (снимки «до/после»).
// VTT Workshop © Sardor Isakhodjaev

// исключения: селектор → причина. Рамка из списка не проверяется, текст внутри исключения не считается содержимым рамки.
const EXEMPT = [
  ['button, [role=button], [role=tab], [role=switch], summary, a.btn, .btn', 'кнопка: отступ внутри задает стиль кнопок (--ctl-h)'],
  ['input, select, textarea, [contenteditable=true]', 'поле ввода: свой внутренний отступ у поля'],
  ['progress, meter, hr, img, video, canvas, iframe, svg', 'графика или полоса: текста внутри нет'],
  ['td, th', 'ячейка таблицы: линии сетки, отступ задает таблица'],
  ['legend', 'подпись fieldset: стоит на линии рамки по задумке HTML'],
  ['.seg, .ted-seg', 'переключатель из кнопок: кнопки вплотную к рамке — одна деталь'],
  [
    '.ted-stage, .ted-stage *',
    'холст «Макета»: превью листа нарочно сжато под сетку и ставится вплотную; отступы тех же блоков проверяются на самом листе',
  ],
  ['.tb-cv, .tb-cv *, .map-cv, .m3d, .mm-cv, .mm-cv *', 'холст карты: рамки токенов и клеток — часть рисунка'],
  ['.tip, .ui-tip', 'всплывающая подсказка: живет секунду, отступ задает ui-tip'],
];
function boxPadScan(opt) {
  opt = opt || {};
  const root = getComputedStyle(document.documentElement);
  const tok = (k, d) => {
    const v = parseFloat(root.getPropertyValue(k));
    return isNaN(v) ? d : v;
  };
  const PAD = tok('--pad-box', 8),
    PAD_Y = tok('--pad-box-y', 4),
    PAD_SM = tok('--pad-box-sm', 4),
    HSM = tok('--pad-box-h', 40),
    WSM = tok('--pad-box-w', 120);
  const EX = (opt.exempt || []).map(x => x[0]).join(',');
  const W = innerWidth,
    H = innerHeight,
    out = [];
  const cache = new Map();
  const cs = el => {
    let v = cache.get(el);
    if (!v) cache.set(el, (v = getComputedStyle(el)));
    return v;
  };
  const nm = el => {
    const parts = [];
    for (let x = el, i = 0; x && x !== document.body && i < 3; x = x.parentElement, i++) {
      let s = x.tagName.toLowerCase();
      if (x.id) s += '#' + x.id;
      const c = [...x.classList].filter(k => !/^(on|sel|open|act|active|hov|lk-big|f-.*)$/.test(k)).slice(0, 2);
      if (c.length) s += '.' + c.join('.');
      parts.unshift(s);
      if (x.id) break;
    }
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 36);
    return parts.join(' > ') + (t ? ' «' + t + '»' : '');
  };
  const shown = el => {
    if (!el.isConnected || el.closest('[hidden],[inert],[aria-hidden="true"]')) return null;
    const dt = el.closest('details:not([open])');
    if (dt && !el.closest('summary')) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const s = cs(el);
    if (s.visibility === 'hidden' || +s.opacity < 0.05 || s.display === 'contents') return null;
    return r;
  };
  const clear = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0(\.0+)?\)$/.test(c);
  // ширина видимой линии по сторонам [верх, право, низ, лево]; кольцо box-shadow — со всех сторон
  const frame = el => {
    const s = cs(el);
    const side = k => {
      const w = parseFloat(s['border' + k + 'Width']) || 0,
        st = s['border' + k + 'Style'];
      return w >= 0.5 && st !== 'none' && st !== 'hidden' && !clear(s['border' + k + 'Color']) ? w : 0;
    };
    const b = ['Top', 'Right', 'Bottom', 'Left'].map(side);
    let ring = 0;
    if (s.boxShadow && s.boxShadow !== 'none')
      for (const part of s.boxShadow.split(/,(?![^(]*\))/)) {
        const col = (part.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/i) || [''])[0];
        const nums = part.replace(col, '').replace('inset', '').trim().split(/\s+/).map(parseFloat);
        if (nums.length >= 4 && !nums[0] && !nums[1] && !nums[2] && nums[3] >= 0.5 && !clear(col)) ring = Math.max(ring, nums[3]);
      }
    return { b, ring, on: b.every(x => x > 0) || ring > 0, inset: /inset/.test(s.boxShadow || '') };
  };
  const clips = s => /hidden|auto|scroll|clip/.test(s.overflowX + ' ' + s.overflowY);
  const els = [...document.body.querySelectorAll('*')].filter(el => !(el instanceof SVGElement));
  const boxes = new Set();
  for (const el of els) {
    if (EX && el.matches(EX)) continue;
    const r = shown(el);
    if (!r || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
    if (r.height < 14 || r.width < 24) continue; // полоса, точка, отметка
    if (frame(el).on) boxes.add(el);
  }
  // ближайшая рамка; если между ней и узлом прокрутка или обрезка — граница у прокрутки, рамке узел не считаем
  const boxOf = el => {
    let clip = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (boxes.has(a)) return clip ? null : a;
      if (clips(cs(a))) clip = true;
    }
    return null;
  };
  const content = new Map();
  const push = (box, rect, what, kind, ins) => {
    if (!content.has(box)) content.set(box, []);
    content.get(box).push([rect, what, kind, ins || [0, 0, 0, 0]]);
  };
  // 1) тексты
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.textContent.trim()) continue;
    const p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|OPTION|TEXTAREA)$/.test(p.tagName) || !shown(p)) continue;
    const box = boxes.has(p) ? p : boxOf(p);
    if (!box) continue;
    // текст внутри кнопки, поля, исключения — у них свой отступ
    const ex = EX && p.closest(EX);
    if (ex && ex !== box && box.contains(ex)) continue;
    // строка с обрезкой («…»): на экране текст кончается краем строки — меряем ее, а не текст под обрезкой
    if (p !== box && clips(cs(p))) {
      const pr = p.getBoundingClientRect(),
        ps = cs(p),
        q = k => parseFloat(ps['padding' + k]) || 0;
      const cr = { top: pr.top + q('Top'), right: pr.right - q('Right'), bottom: pr.bottom - q('Bottom'), left: pr.left + q('Left') };
      push(box, cr, 'текст «' + n.textContent.trim().slice(0, 30) + '»', 'text');
      continue;
    }
    const rg = document.createRange();
    rg.selectNodeContents(n);
    for (const rr of rg.getClientRects())
      if (rr.width > 0.5 && rr.height > 0.5) push(box, rr, 'текст «' + n.textContent.trim().slice(0, 30) + '»', 'text');
  }
  // 2) кнопки, поля, картинки, вложенные рамки
  const CTL = 'button, input:not([type=hidden]), select, textarea, img, canvas, video, progress, meter, .btn, [role=button], [role=tab]';
  for (const el of els) {
    const isBox = boxes.has(el);
    if (!isBox && !el.matches(CTL)) continue;
    const box = boxOf(el);
    if (!box) continue;
    const outer = el.parentElement && el.parentElement.closest(CTL);
    if (outer && box.contains(outer)) continue; // кнопка внутри кнопки — считается внешняя
    const ex = EX && el.parentElement && el.parentElement.closest(EX);
    if (ex && ex !== box && box.contains(ex)) continue;
    const r = shown(el);
    if (!r) continue;
    const s = cs(el);
    // значок в углу и кнопка «×» с position: absolute — поставлены на рамку нарочно
    if (s.position === 'absolute' || s.position === 'fixed' || s.position === 'sticky') continue;
    const br = box.getBoundingClientRect();
    // полоса во всю ширину (заголовок <summary>) — продолжение рамки, отступ у нее свой
    if (r.width >= br.width - 4 && (el.tagName === 'SUMMARY' || el.closest('summary'))) continue;
    // картинка во всю рамку (портрет в круглой рамке) — рисунок и есть содержимое рамки
    if (/^(IMG|CANVAS|VIDEO)$/.test(el.tagName) && r.width >= br.width * 0.8 && r.height >= br.height * 0.8) continue;
    // кнопка или поле без своей рамки: до их текста еще их внутренний отступ
    const ins = frame(el).on || isBox ? [0, 0, 0, 0] : ['Top', 'Right', 'Bottom', 'Left'].map(k => parseFloat(s['padding' + k]) || 0);
    push(box, r, (isBox ? 'рамка ' : '') + nm(el), 'ctl', ins);
  }
  const r1 = x => Math.round(x * 10) / 10;
  for (const box of boxes) {
    const L = content.get(box) || [];
    if (!L.length) continue; // пустая рамка: рисунок, место для картинки
    const s = cs(box),
      r = box.getBoundingClientRect(),
      f = frame(box);
    const low = r.height < HSM,
      tight = low || r.width < WSM;
    // составное поле (поле ввода и кнопка-лупа в одной рамке): рамка принадлежит полю
    if (low && box.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')) continue;
    const bw = f.b.map(x => x || (f.inset ? f.ring : 0));
    const pad = ['Top', 'Right', 'Bottom', 'Left'].map(k => r1(parseFloat(s['padding' + k]) || 0));
    const scroll = /auto|scroll/.test(s.overflowX + ' ' + s.overflowY),
      cut = clips(s);
    const inner = { t: r.top + bw[0], r: r.right - bw[1], b: r.bottom - bw[2], l: r.left + bw[3] };
    const where = `${nm(box)} [${Math.round(r.width)}×${Math.round(r.height)}]`;
    let worst = null,
      outside = null;
    for (const [cr, what, kind, ins] of L) {
      // в прокрутке: что за видимой частью, то прокручивается; верх и низ у прокрутки не меряем
      if (scroll && (cr.bottom > inner.b + 1 || cr.top < inner.t - 1 || cr.right > inner.r + 1 || cr.left < inner.l - 1)) continue;
      const raw = { верх: cr.top - inner.t, право: inner.r - cr.right, низ: inner.b - cr.bottom, лево: cr.left - inner.l };
      const ix = { верх: ins[0], право: ins[1], низ: ins[2], лево: ins[3] };
      for (const k of Object.keys(raw)) {
        const vert = k === 'верх' || k === 'низ';
        if (vert && (low || scroll)) continue;
        if (raw[k] < -1.5) {
          // за рамкой с обрезкой — не видно, это «обрезан текст» (проверка scw1), не наезд на рамку
          if (!cut && !outside) outside = [k, raw[k], what];
          continue;
        }
        const need = kind === 'ctl' || tight ? PAD_SM : vert ? PAD_Y : PAD;
        const v = raw[k] + ix[k];
        if (v < need - 0.75 && (!worst || v - need < worst[1] - worst[3])) worst = [k, v, what, need];
      }
    }
    if (outside) out.push(['за рамкой', `${where}: ${outside[2]} — ${outside[0]} ${Math.round(outside[1])} px`]);
    else if (worst)
      out.push(['у рамки', `${where}: ${worst[2]} — ${worst[0]} ${r1(worst[1])} px, нужно ${worst[3]} (padding ${pad.join('/')})`]);
  }
  return out;
}
module.exports = { EXEMPT, boxPadScan };
