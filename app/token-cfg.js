import { TS, can } from './table-state.js';
import { bus, reg } from './reg.js';
import { HTM, esc, icon, escLayer } from './util.js';
import { figOf, figHtml, setFig, setPm, pmOf } from './token-fig.js';
// Стол: окно «Настройки токена» (как Token Configuration в Foundry). Плавающее, его двигают за шапку и растягивают за угол;
// место и размер помнятся (localStorage). Вкладки: Основное, Вид, Зрение, Свет (и ауры), Бой (и ресурсы), Патруль — коротко, чтобы встали в один ряд. Поля — те же, что в боковой
// панели (tokParts в table-panels.js, data-tt, data-tvt и др.): их разбирают обычные обработчики стола. На время разбора выбранным
// становится токен окна, потом выбор возвращается. Открывается из кругового и короткого меню токена, двойным щелчком по статисту
// (у ведущего) и кнопкой в окне персонажа.
// T — доступ к состоянию и функциям стола. VTT Workshop © Sardor Isakhodjaev
const KEY = 'vtt:tkcWin';
const TABS = [
  ['main', 'Основное'],
  ['look', 'Вид'],
  ['sight', 'Зрение'],
  ['light', 'Свет', 'Свет и ауры'],
  ['res', 'Бой', 'Полоски, хиты, укрытие, сундук и торговец'],
  ['patrol', 'Патруль'],
];
// кто видит числа на полосках токена (table-draw.js, drawBars)
const NUMS = [
  ['', 'по умолчанию: ведущий и хозяин, остальные — по настройке сцены'],
  ['all', 'все'],
  ['own', 'ведущий и владелец'],
  ['gm', 'только ведущий'],
  ['none', 'никто'],
];
// ключ полоски: у персонажа — название из листа, у статиста — hp, b2, b3
const barKey = (b, i) => String(b.k || b.n || i);
function makeTokCfg(T) {
  let W = null; // { el, tid, tab }
  const tok = () => (W && TS.sc && TS.sc.tokens.find(q => q.id === W.tid)) || null;
  const mem = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  };
  const remember = () => {
    if (!W) return;
    const r = W.el.getBoundingClientRect();
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), tab: W.tab })
      );
    } catch (e) {
      /* без памяти */
    }
  };
  // ---------- содержимое вкладок ----------
  function resHTML(t, P) {
    const bars = (T.tokenBars ? T.tokenBars(t, true) : []) || [],
      off = new Set(t.barOff || []);
    const list = bars.length
      ? `<div class="tkc-bars">${bars
          .map((b, i) => {
            const k = barKey(b, i);
            return HTM`<label class="chk"><input type="checkbox" data-tkbar="${esc(k)}"${off.has(k) ? '' : ' checked'}><span><i class="tkc-sw" style="background:${esc(b.color || '#888')}"></i>${esc(b.n || (k === 'hp' ? 'Хиты' : k === 'b2' ? 'Синяя' : k === 'b3' ? 'Зеленая' : 'Полоска ' + (i + 1)))}</span></label>`;
          })
          .join('')}</div>`
      : '<p class="small muted">Полосок пока нет: у статиста задай хиты или полоски ниже.</p>';
    return HTM`<h4>Полоски на токене</h4>${list}\
      <label class="f">Числа на полосках видят<select data-tknums="1">${NUMS.map(
        ([k, n]) => `<option value="${k}"${(t.barNums || '') === k ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>${
        P.hp || P.bars ? `<h4>Хиты и полоски статиста</h4><div class="grid2 small">${P.hp}</div>${P.bars}` : ''
      }${P.fcov ? `<h4>Укрытие от осколков</h4>${P.fcov}` : ''}${P.loot ? `<h4>Сундук или торговец</h4>${P.loot}` : ''}`;
  }
  // игрок по сети (с разрешением «Имя и картинка»): только имя и картинка своего токена
  const PLAYER_IMG = `<div class="row gap wrap"><button type="button" class="btn ghost sm" data-timglib="1">Картинка из библиотеки</button><button type="button" class="btn ghost sm" data-timg="1">Картинка с диска…</button></div>`;
  function body(t) {
    const P = T.tokParts(t);
    if (TS.player)
      return `${P.name}<h4>Картинка</h4>${PLAYER_IMG}<h4>Фигурка на 3D-столе</h4>${figHtml(figOf(t), pmOf(t))}<p class="small muted">Остальное в настройках токена меняет ведущий.</p>`;
    switch (W.tab) {
      case 'look':
        return `${P.img}${T.faces.html(t)}<h4>Фигурка на 3D-столе</h4>${figHtml(figOf(t), pmOf(t))}<h4>Размер и высота</h4>${P.size}${T.blood.html(t)}${P.snd}<h4>Привязка</h4>${P.att}`;
      case 'sight':
        return P.sight + P.pc;
      case 'light':
        return `${P.light}<h4>Ауры</h4>${P.aura}`;
      case 'patrol':
        return T.patrol.html(t);
      case 'res':
        return resHTML(t, P);
      default:
        return `<div class="grid2 small">${P.name}${P.side}</div>${P.hidden}${P.anon}${P.layer}${P.boss}${P.tags}${P.xp}`;
    }
  }
  function render() {
    const t = tok();
    if (!t) return close();
    W.el.querySelector('.tkc-nm').textContent = t.name || 'Токен';
    W.el.querySelector('.tkc-tabs').hidden = !!TS.player;
    W.el.querySelectorAll('[data-tkctab]').forEach(b => {
      const on = b.dataset.tkctab === W.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    const B = W.el.querySelector('.tkc-b'),
      top = B.scrollTop,
      P = T.tokParts(t);
    B.morphHTML = body(t);
    B.scrollTop = top;
    W.el.querySelector('.tkc-f').morphHTML = TS.player
      ? ''
      : `${P.mook}<span class="sp"></span><button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать со стола</button>`;
  }
  // ---------- события: поля и кнопки окна разбирают обработчики стола, выбранным на это время становится токен окна ----------
  async function run(fn) {
    const t = tok();
    if (!t) return close();
    const keep = TS.sel;
    TS.sel = t;
    try {
      await fn();
    } finally {
      const gone = !TS.sc.tokens.includes(t);
      if (keep && keep !== t && TS.sc.tokens.includes(keep)) TS.sel = keep;
      else if (gone) TS.sel = null;
      if (gone) close();
      T.panel();
      T.draw();
    }
  }
  // свои поля окна: какие полоски на токене и кто видит числа
  function own(e) {
    const el = e.target,
      t = tok();
    if (!t) return false;
    if (!TS.player && T.faces.field(t, el)) return true;
    if (T.patrol.field(t, el) || T.blood.field(t, el)) {
      if (el.type !== 'number') render();
      return true;
    }
    if (el.dataset.tkbar !== undefined) {
      const off = new Set(t.barOff || []);
      if (el.checked) off.delete(el.dataset.tkbar);
      else off.add(el.dataset.tkbar);
      if (off.size) t.barOff = [...off];
      else delete t.barOff;
    } else if (el.dataset.tknums) {
      if (el.value) t.barNums = el.value;
      else delete t.barNums;
    } else return false;
    T.save();
    T.draw();
    return true;
  }
  function wire(el) {
    el.addEventListener('input', e => {
      if (e.target.closest('.tkc-b') && !own(e)) run(() => T.onField(e, false));
    });
    el.addEventListener('change', e => {
      if (!e.target.closest('.tkc-b') || own(e)) return;
      if (e.target.dataset.tkpm) {
        const t = tok();
        if (t && can('look', t) && !setPm(t, e.target.checked)) T.save();
        return render();
      }
      const re = e.target.tagName === 'SELECT' || e.target.type === 'checkbox';
      run(() => T.onField(e, true)).then(() => {
        if (!W) return;
        if (re) return render();
        const t = tok();
        if (t) W.el.querySelector('.tkc-nm').textContent = t.name || 'Токен';
      });
    });
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tkcx) return close();
      if (b.dataset.tkctab) {
        W.tab = b.dataset.tkctab;
        remember();
        return render();
      }
      if (b.dataset.ptgo) {
        T.patrol.click(tok(), b.dataset.ptgo);
        return render();
      }
      if (!TS.player && ['fcadd', 'fcx', 'fcgm'].some(k => b.dataset[k])) return void T.faces.click(tok(), b, render);
      if (b.dataset.tkfig !== undefined) {
        const t = tok();
        if (!t || !can('look', t)) return;
        if (!setFig(t, b.dataset.tkfig)) T.save();
        T.draw();
        return render();
      }
      run(() => T.onClick(e)).then(() => W && render());
    });
    // перетаскивание за заголовок — общий механизм окон (win-float.js, win-float-adapters.js)
    // растянули за угол — размер запоминается
    if (typeof ResizeObserver !== 'undefined') {
      let rt = 0;
      new ResizeObserver(() => {
        clearTimeout(rt);
        rt = setTimeout(remember, 300);
      }).observe(el);
    }
  }
  function open(t, tab) {
    if (!t || !TS.sc || !TS.sc.tokens.includes(t)) return null;
    // игрок открывает только свой токен и только с разрешением «Имя и картинка» (остальное ведущий все равно не примет)
    if (!can('look', t)) return null;
    const M = mem();
    if (!W) {
      const el = document.createElement('section');
      el.className = 'tkc';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Настройки токена');
      const w = Math.min(innerWidth - 16, Math.max(320, M.w || 420)),
        h = Math.min(innerHeight - 16, Math.max(260, M.h || 520));
      el.style.width = w + 'px';
      el.style.height = h + 'px';
      el.style.left = Math.max(8, Math.min(innerWidth - w - 8, M.x ?? innerWidth - w - 380)) + 'px';
      el.style.top = Math.max(8, Math.min(innerHeight - h - 8, M.y ?? 90)) + 'px';
      el.innerHTML = HTM`<header class="tkc-h">${icon('u-settings')}<b><span class="muted">Настройки токена:</span> <span class="tkc-nm"></span></b><span class="sp"></span>\
        <button type="button" class="x" data-tkcx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>\
        <div class="tkc-tabs" role="tablist" aria-label="Разделы настроек токена">${TABS.map(([k, n, tip]) => `<button type="button" role="tab" class="tkc-tab" data-tkctab="${k}"${tip ? ` data-tip="${tip}"` : ''}>${n}</button>`).join('')}</div>\
        <div class="tkc-b"></div><footer class="tkc-f row gap"></footer>`;
      document.body.appendChild(el);
      W = { el, tid: t.id, tab: tab || M.tab || 'main' };
      wire(el);
    } else {
      W.tid = t.id;
      if (tab) W.tab = tab;
    }
    W.el.style.zIndex = '56';
    render();
    return W.el;
  }
  function close() {
    if (!W) return;
    remember();
    W.el.remove();
    W = null;
  }
  // другая сцена: окно токена прежней сцены закрывается
  bus.on('sceneEnter', d => {
    if (W && !(d && d.sc && d.sc.tokens.some(q => q.id === W.tid))) close();
  });
  // Esc закрывает окно, если поверх нет диалога и фокус не в поле с текстом
  escLayer(
    () => W && W.el,
    () => {
      if (document.querySelector('.tb-pop, .tb-hud')) return false;
      const a = document.activeElement;
      if (!(W.el.contains(a) || !a || a === document.body)) return false;
      close();
    },
    { out: () => close() }
  );
  const TokCfg = {
    open,
    close,
    // перерисовать, если окно открыто (сменился токен на сцене, правка из другого места)
    refresh: () => W && render(),
    get tid() {
      return W ? W.tid : '';
    },
    barKey,
  };
  reg({ TokCfg: () => TokCfg });
  return TokCfg;
}
export { makeTokCfg, barKey };
