import { TS, netOwn, can, charOwn } from './table-state.js';
import { G$, bus, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { figSrc } from './fig-src.js';
import { HTM, cleanHTML, esc, extBtn, icon, escLayer } from './util.js';
// Стол: мини-лист токена (как лист актера в Foundry и Roll20, но маленький). Плавающее окно у токена: открывается щелчком по токену,
// его двигают за шапку и растягивают за угол; место (после перетаскивания) и размер помнятся у пользователя (localStorage).
// Вкладки: «Лист» и «Описание». «Лист» в трех видах:
//   компактный — ресурсы с «+»/«−», маневр и цель, атаки и защиты, состояния, главные броски, предметы в руках;
//   гибридный — то же плюс характеристики, навыки, заклинания (тело окна персонажа) и журнал атак токена;
//   полный — полный лист открывается вкладкой или отдельным окном (лист Forge не встраивается: он завязан на экран листа).
// Вид по умолчанию задает ведущий в «Настройках стола» (у кампании), свой выбор пользователя важнее. «Описание» — портрет
// и внешность из листа; его видят все, а игрок, которому персонаж не принадлежит, видит только его (без чисел листа).
// Поля стола (data-tt, data-ttgt, data-tatk, состояния…) разбирают обычные обработчики стола, кнопки шапки и тела листа —
// окно персонажа (Quick.embClick). T — доступ к состоянию и функциям стола. VTT Workshop © Sardor Isakhodjaev
const KEY = 'vtt:mnsWin',
  MKEY = 'vtt:mnsMode';
const MODES = [
  ['compact', 'Компактный', 'Ресурсы, маневр, цель, состояния, атаки'],
  ['hybrid', 'Гибридный', 'Плюс характеристики, защиты, навыки, заклинания и журнал атак'],
  ['full', 'Полный', 'Полный лист персонажа'],
];
// что видно другим игрокам у чужого персонажа (как «ограниченный» доступ; net-main.js, lookOf)
const LOOK = /^(внешность|пол|возраст|рост|вес|волосы|глаза|кожа|раса|особые приметы)$/i;
const ld = k => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch (e) {
    return null;
  }
};
const sv = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {
    /* без памяти */
  }
};
function makeMini(T) {
  let W = null; // { el, tid, tab, moved, seq }
  const tok = () => (W && TS.sc && TS.sc.tokens.find(q => q.id === W.tid)) || null;
  const chOf = t => (t && t.charId && TS.chars[t.charId]) || null;
  // свой ли токен: ведущему — все, игроку в сетевой игре — свои
  const mine = t => !TS.player || !!(TS.netp && netOwn(t));
  // ---------- вид по умолчанию: у кампании (ведущий), у пользователя — свой ----------
  const book = () => (TS.sc && TS.sc.camp && G$.Lore && G$.Lore.book(TS.sc.camp)) || null;
  const campMode = () => {
    const B = book();
    return (B ? B.mnsMode : TS.store && TS.store.mnsMode) || 'hybrid';
  };
  const mode = () => {
    const m = ld(MKEY);
    return MODES.some(x => x[0] === m) ? m : campMode();
  };
  function setUserMode(v) {
    if (v) sv(MKEY, v);
    else
      try {
        localStorage.removeItem(MKEY);
      } catch (e) {
        /* без памяти */
      }
    refresh(true);
  }
  const userMode = () => {
    const m = ld(MKEY);
    return MODES.some(x => x[0] === m) ? m : '';
  };
  function setCampMode(v) {
    const B = book(),
      m = MODES.some(x => x[0] === v) ? v : 'hybrid';
    if (B) {
      B.mnsMode = m;
      G$.Lore.save();
    } else if (TS.store) {
      TS.store.mnsMode = m;
      T.save();
    }
    refresh(true);
  }
  // ---------- содержимое ----------
  function descHTML(t, ch) {
    const pic = figSrc(ch || t) || (ch && (ch.portrait || ch.pic)) || t.img || (ch && ch.token && ch.token.img) || '',
      name = (T.shownName ? T.shownName(t) : t.name) || 'Без имени',
      facts = ch ? (ch.facts || []).filter(x => x && x.v && LOOK.test(String(x.k || '').trim())) : [],
      // у чужого персонажа игрок получает только внешность (look из сети: [[k, v]])
      look = ch && Array.isArray(ch.look) ? ch.look.map(([k, v]) => ({ k, v })) : [],
      txt = ch
        ? (ch.texts || [])
            .filter(x => x && x.html && /внешност|описани|облик/i.test(String(x.title || '')))
            .map(x => ({ title: x.title, html: x.html }))
        : [];
    const rows = [...facts, ...look];
    return HTM`<div class="mns-desc">${pic ? `<img class="mns-art" src="${esc(pic)}" alt="">` : `<div class="mns-art mns-noart">${icon('character')}</div>`}${ch && ch.id ? extBtn(ch, '*') : ''}\
      <h3>${esc(name)}</h3>${
        rows.length ? `<dl class="mns-facts">${rows.map(x => `<dt>${esc(x.k)}</dt><dd>${esc(x.v)}</dd>`).join('')}</dl>` : ''
      }${txt.map(x => `<h4>${esc(x.title)}</h4><div class="mns-txt">${cleanHTML(x.html)}</div>`).join('')}${
        !rows.length && !txt.length ? '<p class="small muted">Описания нет: его заполняют в листе персонажа (внешность, тексты).</p>' : ''
      }</div>`;
  }
  // журнал атак этого токена (последние, с «Отменить»): обработчики стола (data-tundo)
  function logHTML(t) {
    const L = (TS.sc.atkLog || []).filter(x => x.who === t.name || x.tgt === t.name).slice(0, 4);
    if (!L.length) return '';
    return HTM`<h4>Последние атаки</h4><ul class="mns-alog">${L.map(
      x =>
        `<li class="${x.undone ? 'off' : ''}"><small class="muted">${esc(x.t)} · ${esc(x.who)} → ${esc(x.tgt)}</small>${x.lines
          .map(l => `<p>${esc(l)}</p>`)
          .join(
            ''
          )}${x.undone ? '<small class="muted">отменено</small>' : x.id ? `<button type="button" class="btn ghost sm" data-tundo="${esc(x.id)}">Отменить</button>` : ''}</li>`
    ).join('')}</ul>`;
  }
  // шапка окна персонажа (quick.js head) делится на верх (имя, ресурсы) и кнопки бросков (.sh-rl). Маневр и уклонение стоят
  // один раз — в блоке цели и в «Защитах» под атаками (решение автора 26.12.2026)
  function splitHead(html, atk) {
    if (!html) return ['', ''];
    const tp = document.createElement('template');
    tp.innerHTML = html;
    tp.content.querySelectorAll(`.q-man${atk ? ', .sh-rl [data-qg^="Уклонение|"]' : ''}`).forEach(x => x.remove());
    const rl = tp.content.querySelector('.sh-rl');
    if (rl) rl.remove();
    return [tp.innerHTML, rl && rl.children.length ? rl.outerHTML : ''];
  }
  async function sheetHTML(t, ch, m) {
    const P = T.tokParts(t),
      redraw = () => refresh(true);
    if (!ch) {
      // статист: хиты и полоски, состояния
      return `<div class="mns-tbl"><div class="grid2 small">${P.hp}</div>${P.bars}${P.conds}</div>`;
    }
    if (m === 'full')
      return HTM`<p class="small muted">Полный лист открывается вкладкой рядом со столом или отдельным окном.</p>\
        <div class="row gap"><button type="button" class="btn sm" data-mnsfull="tab">${icon('sheet')}Открыть вкладкой</button><button type="button" class="btn ghost sm" data-mnsfull="win">${icon('u-window-detach')}Отдельным окном</button></div>`;
    const Q = G$.Quick,
      h0 = Q && Q.embHead ? await Q.embHead(ch.id, redraw) : '',
      // цель выбрана — кнопки «атака по цели» уже в ее блоке, обычные атаки остаются ниже, в теле листа
      atk = Q && Q.embAtk && P.tgt && !TS.sc.tokens.some(q => q.id === t.tgt) ? await Q.embAtk(ch.id, redraw) : '',
      // порядок: ресурсы, маневр и цель, атаки и защиты, состояния, остальные броски
      [head, rolls] = splitHead(h0, atk),
      top = `<div class="mns-q mns-head">${head}</div>${P.tgt ? `<div class="mns-tbl">${P.tgt}</div>` : ''}${
        atk ? `<div class="mns-q mns-atk">${atk}</div>` : ''
      }<div class="mns-tbl">${P.conds}</div>${rolls ? `<div class="mns-q mns-rolls">${rolls}</div>` : ''}`,
      tbl = `<div class="mns-tbl">${P.use}${P.give}${P.fom}</div>`;
    if (m === 'compact') return top + tbl;
    const body = Q && Q.embBody ? await Q.embBody(ch.id, redraw, false, !atk) : '';
    return `${top}${tbl}<div class="mns-q q-body">${body}</div><div class="mns-tbl">${logHTML(t)}</div>`;
  }
  async function render() {
    const t = tok();
    if (!t) return close();
    const ch = chOf(t),
      own = mine(t),
      m = mode(),
      seq = ++W.seq;
    if (!own) W.tab = 'desc';
    const el = W.el;
    el.querySelector('.mns-nm').textContent = (T.shownName ? T.shownName(t) : t.name) || 'Токен';
    el.querySelector('.mns-cls').morphHTML = ch && G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco(ch) : '';
    const pic = figSrc(ch || t) || (ch && ch.portrait) || t.img || '';
    el.querySelector('.mns-pic').morphHTML = pic ? `<img src="${esc(pic)}" alt="">` : icon('character');
    el.querySelector('.mns-tabs').morphHTML = own
      ? [
          ['sheet', 'Лист'],
          ['desc', 'Описание'],
        ]
          .map(
            ([k, n]) =>
              `<button type="button" role="tab" class="tkc-tab${W.tab === k ? ' on' : ''}" aria-selected="${W.tab === k}" data-mnstab="${k}">${n}</button>`
          )
          .join('')
      : '<button type="button" role="tab" class="tkc-tab on" aria-selected="true">Описание</button>';
    // вид листа — маленький переключатель в шапке окна (одна строка вкладок вместо двух)
    el.querySelector('.mns-hm').morphHTML =
      own && W.tab === 'sheet' && ch
        ? `<select class="mns-msel" data-mnsmodesel="1" aria-label="Вид листа" data-tip="${esc(MODES.find(x => x[0] === m)[2])}">${MODES.map(
            ([k, n]) => `<option value="${k}"${m === k ? ' selected' : ''}>${n}</option>`
          ).join('')}</select>`
        : '';
    const html = W.tab === 'desc' || !own ? descHTML(t, ch) : await sheetHTML(t, ch, m);
    // пока считали, окно закрыли или перерисовали еще раз
    if (!W || W.el !== el || seq !== W.seq) return;
    const B = el.querySelector('.mns-b'),
      top = B.scrollTop;
    Morph.html(B, html); // точечно (ui-morph.js)
    B.scrollTop = top;
    el.querySelector('.mns-f').morphHTML = `${
      ch && own ? `<button type="button" class="btn ghost sm" data-mnsfull="tab">${icon('sheet')}Полный лист</button>` : ''
    }${
      own && T.tokCfg && can('look', t)
        ? `<button type="button" class="btn ghost sm" data-mnscfg="1">${icon('u-settings')}Настройки токена</button>`
        : ''
    }${
      ch && own && charOwn(ch)
        ? `<button type="button" class="btn ghost sm" data-mnsimp="1" data-tip="Обновить персонажа из файла (.gcs, .xml GMentor, .json, Pathbuilder): раны, состояния и траты остаются">${icon('u-import')}Импорт</button>`
        : ''
    }`;
    W.done = seq;
  }
  // ---------- окно ----------
  const remember = () => {
    if (!W) return;
    const r = W.el.getBoundingClientRect(),
      o = ld(KEY) || {};
    sv(KEY, {
      ...o,
      w: Math.round(r.width),
      h: Math.round(r.height),
      ...(W.moved ? { x: Math.round(r.left), y: Math.round(r.top), moved: true } : {}),
    });
  };
  // у токена: справа от него, иначе слева; место после перетаскивания — как запомнено
  function place(t) {
    const el = W.el,
      M = ld(KEY) || {},
      w = el.offsetWidth,
      h = el.offsetHeight;
    let x, y;
    if (M.moved && Number.isFinite(M.x)) {
      x = M.x;
      y = M.y;
    } else {
      // у токена — справа, слева, снизу или сверху: где окно закроет меньше других токенов (и меньше вылезет за экран)
      const R = T.menus && T.menus.tokRect,
        r = R ? R(t) : { left: innerWidth / 2, right: innerWidth / 2, top: 120, bottom: 160 },
        clamp = ([cx, cy]) => [Math.max(8, Math.min(innerWidth - w - 8, cx)), Math.max(8, Math.min(innerHeight - h - 8, cy))],
        cand = [
          [r.right + 16, r.top - 20],
          [r.left - 16 - w, r.top - 20],
          [r.left - 20, r.bottom + 12],
          [r.left - 20, r.top - 12 - h],
        ],
        others = R ? TS.sc.tokens.filter(q => q !== t && !q.hidden).map(R) : [],
        // открытое круговое меню токена (с колонками и полосками вокруг) окно тоже не закрывает
        hudEl = document.querySelector('.tb-hud'),
        hud = hudEl && T.hud && T.hud.hudBox ? T.hud.hudBox(hudEl) : null,
        over = (a, b) =>
          Math.max(0, Math.min(a.r, b.right) - Math.max(a.l, b.left)) * Math.max(0, Math.min(a.b, b.bottom) - Math.max(a.t, b.top));
      let best = null;
      // меню открыто — еще места по его краям
      if (hud)
        cand.push(
          [hud.right + 4, r.top - 20],
          [hud.left - 4 - w, r.top - 20],
          [r.left - 20, hud.bottom + 4],
          [r.left - 20, hud.top - 4 - h]
        );
      for (const c of cand) {
        const [cx, cy] = clamp(c),
          box = { l: cx, t: cy, r: cx + w, b: cy + h },
          // сам токен окно не закрывает никогда; чужие — чем меньше, тем лучше; сдвиг от желаемого места — небольшой штраф
          cost =
            over(box, r) * 1000 +
            (hud ? over(box, hud) * 500 : 0) +
            others.reduce((s, o) => s + over(box, o), 0) +
            Math.hypot(cx - c[0], cy - c[1]) * 2;
        if (!best || cost < best[2]) best = [cx, cy, cost];
      }
      [x, y] = best;
    }
    el.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, x))) + 'px';
    el.style.top = Math.round(Math.max(8, Math.min(innerHeight - h - 8, y))) + 'px';
  }
  // круговое меню токена (table-hud.js) легло на окно: окно встает туда, где меню и токен не закрыты
  function avoid(box, t) {
    if (!W) return;
    const el = W.el,
      r = el.getBoundingClientRect(),
      over = (a, b) =>
        Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
        Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (!over(r, box)) return;
    const w = r.width,
      h = r.height,
      clamp = ([cx, cy]) => [Math.max(8, Math.min(innerWidth - w - 8, cx)), Math.max(8, Math.min(innerHeight - h - 8, cy))],
      cand = [
        [box.right + 8, r.top],
        [box.left - 8 - w, r.top],
        [r.left, box.bottom + 8],
        [r.left, box.top - 8 - h],
      ];
    let best = null;
    for (const c of cand) {
      const [cx, cy] = clamp(c),
        cost = over({ left: cx, top: cy, right: cx + w, bottom: cy + h }, box) * 100 + Math.hypot(cx - r.left, cy - r.top);
      if (!best || cost < best[2]) best = [cx, cy, cost];
    }
    el.style.left = Math.round(best[0]) + 'px';
    el.style.top = Math.round(best[1]) + 'px';
    void t;
  }
  // нажатие в поле стола: на время разбора выбран токен окна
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
    }
  }
  function wire(el) {
    const inTbl = e => e.target.closest && e.target.closest('.mns-tbl');
    el.addEventListener('input', e => {
      if (inTbl(e)) run(() => T.onField(e, false));
    });
    el.addEventListener('change', e => {
      if (e.target.dataset && e.target.dataset.mnsmodesel) {
        sv(MKEY, e.target.value);
        return void render();
      }
      if (inTbl(e)) return void run(() => T.onField(e, true)).then(() => refresh(true));
      // часть тела для атак («Куда») — как в окне персонажа
      if (e.target.dataset.qwloc && G$.Quick.embLoc) {
        const ch = chOf(tok());
        if (ch) G$.Quick.embLoc(ch.id, e.target.value);
        refresh(true);
      }
    });
    el.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset,
        t = tok();
      if (d.mnsx) return close();
      if (d.mnstab) {
        W.tab = d.mnstab;
        return render();
      }
      if (d.mnsmode) {
        sv(MKEY, d.mnsmode);
        return render();
      }
      if (d.mnscfg) return t && T.tokCfg && T.tokCfg.open(t);
      if (d.mnsfull) {
        const ch = chOf(t);
        if (!ch) return;
        if (G$.flushAll) await G$.flushAll({ final: false });
        if (d.mnsfull === 'win') return api.winOpen({ view: 'char', charId: ch.id, tab: 'sheet', title: ch.name || 'Лист' });
        if (G$.Tabs && G$.Tabs.openBg) return G$.Tabs.openBg({ view: 'char', charId: ch.id, tab: 'sheet', title: ch.name || 'Лист' });
        return G$.go('char', { charId: ch.id, tab: 'sheet', char: null });
      }
      if (d.mnsimp) {
        const ch = chOf(t);
        if (!ch || !G$.importOver || !mine(t) || !charOwn(ch)) return;
        if (G$.flushAll) await G$.flushAll({ final: false });
        // после импорта и после «Вернуть»: свежий персонаж на столе и в окне
        return G$.importOver(ch.id, async c => {
          TS.chars[c.id] = c;
          T.draw();
          T.panel();
          refresh(true);
        });
      }
      if (inTbl(e)) {
        await run(() => T.onClick(e));
        return refresh(true);
      }
      const ch = chOf(t);
      if (ch && e.target.closest('.mns-q') && G$.Quick && G$.Quick.embClick) {
        G$.Quick.embClick(ch.id, e);
        setTimeout(() => refresh(true), 0);
      }
    });
    el.addEventListener('pointerdown', () => (el.style.zIndex = '58'));
    // сдвинули рукой (общий механизм окон) — окно остается на месте и не прыгает к выбранному токену
    el.addEventListener('wf-end', e => {
      if (e.detail && e.detail.mode !== 'move') return;
      W.moved = true;
      remember();
    });
    // перетаскивание за заголовок — общий механизм окон (win-float.js, win-float-adapters.js)
    if (typeof ResizeObserver !== 'undefined') {
      let rt = 0,
        first = true;
      new ResizeObserver(() => {
        if (first) return void (first = false);
        clearTimeout(rt);
        rt = setTimeout(remember, 300);
      }).observe(el);
    }
  }
  function open(t) {
    if (!t || !TS.sc || !TS.sc.tokens.includes(t) || t.prop || t.ground || t.party) return null;
    // окно игроков (не сетевая игра) — только смотрят
    if (TS.player && !TS.netp) return null;
    const M = ld(KEY) || {};
    if (!W) {
      const el = document.createElement('section');
      el.className = 'mns';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Мини-лист');
      el.style.width = Math.min(innerWidth - 16, Math.max(280, M.w || 380)) + 'px';
      el.style.height = Math.min(innerHeight - 16, Math.max(220, M.h || 520)) + 'px';
      el.innerHTML = HTM`<header class="mns-h"><span class="qw-pic mns-pic"></span><b class="mns-nm"></b><span class="mns-cls"></span><span class="sp"></span><span class="mns-hm"></span>\
        <button type="button" class="x" data-mnsx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>\
        <div class="mns-tabs tkc-tabs" role="tablist" aria-label="Мини-лист"></div><div class="mns-b"></div><footer class="mns-f row gap"></footer>`;
      document.body.appendChild(el);
      W = { el, tid: t.id, tab: 'sheet', moved: !!M.moved, seq: 0 };
      wire(el);
      place(t);
    } else if (W.tid !== t.id) {
      W.tid = t.id;
      W.tab = 'sheet';
      if (!W.moved) place(t);
    }
    W.el.style.zIndex = '57';
    render();
    return W.el;
  }
  function close() {
    if (!W) return;
    remember();
    W.el.remove();
    W = null;
  }
  // перерисовка после правок стола и персонажа; поле, в котором сейчас набирают, не трогается
  let rq = 0;
  function refresh(now) {
    if (!W) return;
    const a = document.activeElement;
    if (!now && a && W.el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    cancelAnimationFrame(rq);
    rq = requestAnimationFrame(() => {
      rq = 0;
      if (!W) return;
      // выбор на столе сменился (правый щелчок, клавиатура, список токенов): окно переходит к выбранному токену
      const s = TS.sel;
      if (
        s &&
        s.id !== W.tid &&
        TS.sc &&
        TS.sc.tokens.includes(s) &&
        !s.prop &&
        !s.ground &&
        !s.party &&
        (!TS.player || s.charId || netOwn(s))
      ) {
        W.tid = s.id;
        W.tab = 'sheet';
        if (!W.moved) place(s);
      }
      render();
    });
  }
  bus.on('sceneEnter', d => {
    if (W && !(d && d.sc && d.sc.tokens.some(q => q.id === W.tid))) close();
  });
  bus.on('char', e => {
    if (e.by !== 'save') refresh();
  });
  escLayer(
    () => W && W.el,
    () => {
      if (document.querySelector('.tb-pop, .tb-hud, .tkc')) return false;
      const a = document.activeElement;
      if (!(W.el.contains(a) || !a || a === document.body)) return false;
      close();
    },
    { out: () => close(), map: true }
  );
  const Mini = {
    open,
    close,
    // мини-лист уже открыт у какого-то токена (тогда щелчок по другому токену переводит его туда)
    shown: () => !!(W && W.el && W.el.isConnected),
    avoid,
    refresh,
    mode,
    campMode,
    setCampMode,
    setUserMode,
    userMode,
    MODES,
    // окно еще перерисовывается (содержимое считается асинхронно)
    get busy() {
      return !!W && (W.done !== W.seq || !!rq);
    },
    get tid() {
      return W ? W.tid : '';
    },
  };
  reg({ MiniSheet: () => Mini });
  return Mini;
}
export { makeMini };
