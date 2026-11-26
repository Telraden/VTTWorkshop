import { G$, reg } from './reg.js';
import { HTM, Dice, esc, h, icon, roll, rollAny, sign, toast } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { Sys } from './systems.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Quick: () => Quick });
// Боковой быстрый лист: персонаж под рукой на любом экране (стол, другой лист, конструктор)
// VTT Workshop © Sardor Isakhodjaev
const Quick = (() => {
  let el = null,
    cid = null,
    c = null,
    S = null;
  const LAST = 'vtt:lastChar';
  const remember = id => {
    try {
      localStorage.setItem(LAST, id);
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  };
  // ячейки счетчика FoM2: стресс горит по мере получения, мана — по остатку (так же, как на листе)
  const poolBoxes = (D, k, max) => {
    const used = Math.min(max, ((D.tracks = D.tracks || {})[k] || []).filter(Boolean).length),
      mana = k === 'mana',
      lit = mana ? max - used : used;
    return Array.from(
      { length: max },
      (_, i) =>
        `<button type="button" class="q-b${mana ? ' mana' : ''}${i < lit ? ' on' : ''}" data-qt="${k}|${i}" data-qmax="${max}" title="${i + 1}"></button>`
    ).join('');
  };
  async function pick() {
    if (typeof G$.state !== 'undefined' && G$.state.view === 'char' && G$.state.char) {
      c = G$.state.char;
      S = G$.state.sys;
      cid = c.id;
      return;
    }
    if (!cid) {
      try {
        cid = localStorage.getItem(LAST);
      } catch (e) {
        /* сбой не мешает работе: остается значение по умолчанию */
      }
    }
    if (!cid) {
      const l = await api.charList();
      cid = l[0] && l[0].id;
    }
    c = cid ? await api.charLoad(cid) : null;
    if (!c) {
      const l = await api.charList();
      cid = l[0] && l[0].id;
      c = cid ? await api.charLoad(cid) : null;
    }
    S = c ? await api.sysGet(c.system) : null;
  }
  async function toggle(force) {
    const on = force ?? !el;
    if (!on) {
      if (el) el.remove();
      el = null;
      return;
    }
    if (!el) {
      el = h('<aside class="quick" id="quick"></aside>');
      document.body.appendChild(el);
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
    }
    await pick();
    draw();
  }
  function persist() {
    c.updated = new Date().toISOString();
    api.charSave(c);
    if (typeof G$.state !== 'undefined' && G$.state.view === 'char' && G$.state.char && G$.state.char.id === c.id) {
      if (typeof G$.snap === 'function') G$.snap(c);
      G$.render();
    }
  }
  async function draw() {
    if (!el) return;
    const l = await api.charList();
    const head = HTM`<div class="q-h"><select class="q-sel">${l
      .map(x => `<option value="${x.id}"${c && x.id === c.id ? ' selected' : ''}>${esc(x.name || 'Без имени')}</option>`)
      .join('')}\
      </select>\
      <button type="button" class="x" data-qx="1" title="Закрыть (Ctrl+B)">${icon('close')}</button></div>`;
    if (!c) {
      el.innerHTML = head + '<p class="muted">Нет персонажей.</p>';
      return;
    }
    // вид быстрого листа дает движок системы (метод quick); у FoM2 он встроен ниже
    {
      const E = Sys.eng(S);
      if (E && E.quick) {
        if (E.lib) await E.lib(S);
        el.innerHTML = E.quick(S, c, head);
        return;
      }
    }
    if (S.engine !== 'fate-fom2') {
      el.innerHTML = head + '<p class="muted">Быстрый лист для этой системы еще не готов.</p>';
      return;
    }
    const D = c.data,
      v = FOM2.skills(S, D),
      R = FOM2.resources(S, D),
      rf = FOM2.refresh(S, D),
      fate = D.fate ?? rf;
    const box = (k, max) => poolBoxes(D, k, max);
    const sk = Object.entries(v)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
    el.innerHTML =
      head +
      HTM`<div class="q-body">
      <div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b><span class="q-fate">Жетоны <button type="button" class="x" \
        data-qf="-1">${icon('minus')}</button>\
        <output>${fate}</output><button type="button" class="x" data-qf="1">${icon('plus')}</button><small class="muted">обн. ${rf}</small>\
        </span></div>
      <h4>Аспекты</h4><ul class="q-asp">${
        D.aspects
          .filter(a => a.name)
          .map(a => `<li><small class="muted">${esc(a.slot)}</small>${esc(a.name)}</li>`)
          .join('') || '<li class="muted">—</li>'
      }</ul>
      \
        <h4>Треки</h4>${['phys', 'ment', 'mana']
          .map(k => `<div class="q-tr"><span>${esc(R[k].name)}</span><span class="q-bx">${box(k, R[k].max)}</span></div>`)
          .join('')}\
        
      \
        ${
          S.consequences.some(q => (D.cons || {})[q.id])
            ? HTM`<h4>Последствия</h4><ul class="q-asp">${S.consequences
                .filter(q => (D.cons || {})[q.id])
                .map(q => `<li><small class="muted">${esc(q.name)} (${q.value})</small>${esc(D.cons[q.id])}</li>`)
                .join('')}\
              </ul>`
            : ''
        }\
        
      \
        <h4>Навыки</h4>\
        <div class="q-sk">${sk
          .map(
            ([k, n]) =>
              HTM`<button type="button" data-qr="${esc(k)}" title="Бросок 4dF ${sign(n)}"><span>${esc(k)}</span><b>${sign(n)}</b>\
                </button>`
          )
          .join('')}\
        <button \
        type="button" data-qr="" title="Навык на +0">\
        <span>Другой навык</span><b>+0</b></button></div>
      <h4>Трюки</h4><ul class="q-st">${
        FOM2.allStunts(S, D)
          .map(s => `<li title="${esc(s.text || '')}">${esc(s.name)}${s.skill ? ` <small class="muted">${esc(s.skill)}</small>` : ''}</li>`)
          .join('') || '<li class="muted">—</li>'
      }\
        </ul>
      \
        <div class="row gap">\
        <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`;
  }
  function bindDice() {
    const D = c.data;
    Dice.fate = {
      get: () => D.fate ?? FOM2.refresh(S, D),
      spend: () => {
        const f = D.fate ?? FOM2.refresh(S, D);
        if (f < 1) return false;
        D.fate = f - 1;
        persist();
        draw();
        return true;
      },
    };
  }
  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !c) {
      if (b && b.dataset.qx) toggle(false);
      return;
    }
    if (b.dataset.qx) return toggle(false);
    if (b.dataset.qopen) {
      toggle(false);
      return G$.go('char', { charId: c.id, tab: 'sheet', char: null });
    }
    const D = c.data;
    if (b.dataset.qg) {
      const [t, n] = b.dataset.qg.split('|');
      return rollAny({ kind: 'gurps', title: `${c.name}: ${t}`, target: Number(n) });
    }
    if (b.dataset.qd) {
      const [t, n, k, a] = b.dataset.qd.split('|'),
        f = Conds.dnd(c.data, k || 'chk', a || '');
      if (f.fail) return toast('Автоматический провал: ' + f.why.join(', '), 'bad');
      return rollAny({
        kind: 'd20',
        title: `${c.name}: ${t}`,
        mod: Number(n) + f.mod,
        adv: f.adv,
        detail: f.why.length ? 'Состояния: ' + f.why.join(', ') : '',
      });
    }
    // нажатия внутри вида движка обрабатывает сам движок (метод quickClick); true — нужно сохранить и перерисовать
    {
      const E = Sys.eng(S);
      if (E && E.quickClick) {
        const r = E.quickClick(S, c, b);
        if (r === true) {
          persist();
          return draw();
        }
        if (r) return;
      }
    }
    if (b.dataset.qhp) {
      const [k, n] = b.dataset.qhp.split('|');
      D[k] = Math.max(0, (Number(D[k]) || 0) + Number(n));
      persist();
      return draw();
    }
    if (b.dataset.qf) {
      D.fate = Math.max(0, (D.fate ?? FOM2.refresh(S, D)) + Number(b.dataset.qf));
      persist();
      return draw();
    }
    if (b.dataset.qt) {
      // как на вкладке «Ресурсы»: щелчок по ячейке N заполняет счетчик до N (повторный — до N−1); у маны горят оставшиеся пункты
      const [k, i] = b.dataset.qt.split('|'),
        max = Number(b.dataset.qmax) || (D.tracks[k] || []).length,
        mana = k === 'mana',
        used = Math.min(max, (D.tracks[k] || []).filter(Boolean).length),
        lit = mana ? max - used : used,
        n = Number(i) + 1,
        t = n === lit ? lit - 1 : n,
        nu = mana ? max - t : t;
      D.tracks[k] = Array.from({ length: max }, (_, j) => (j < nu ? 1 : 0));
      persist();
      return draw();
    }
    if (b.dataset.qr !== undefined) {
      bindDice();
      const k = b.dataset.qr;
      return roll(k ? `${c.name}: ${k}` : `${c.name}: навык +0`, k ? FOM2.skills(S, D)[k] || 0 : 0);
    }
  }
  async function onChange(e) {
    if (e.target.classList.contains('q-sel')) {
      cid = e.target.value;
      remember(cid);
      // открытый на листе персонаж — тот же объект, иначе быстрый лист и лист затирали бы правки друг друга
      c = G$.state && G$.state.char && G$.state.char.id === cid ? G$.state.char : await api.charLoad(cid);
      if (!c) return;
      S = await api.sysGet(c.system);
      draw();
    }
  }
  document.addEventListener('click', e => {
    if (e.target.closest('#quickBtn')) toggle();
  });
  document.addEventListener('keydown', e => {
    // в тексте (лор, хроника) Ctrl+B — жирный шрифт, а не быстрый лист
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyB' && !(document.activeElement || {}).isContentEditable) {
      e.preventDefault();
      toggle();
    }
  });
  // Esc закрывает быстрый лист, если поверх нет окна (проверка до того, как окно закроется своим обработчиком)
  document.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && el && !document.querySelector('#mdl, .modal, #jump')) {
        e.stopImmediatePropagation();
        toggle(false);
      }
    },
    true
  );
  // при открытии листа быстрый лист переключается на этого персонажа
  function follow(ch) {
    remember(ch.id);
    if (el && (!c || c.id !== ch.id || c !== ch)) {
      cid = ch.id;
      c = ch;
      S = G$.state.sys;
      draw();
    } else if (el) draw();
  }
  // открыть быстрый лист конкретного персонажа (например, выбранного токена на столе)
  async function openFor(id) {
    cid = id;
    remember(id);
    c = null;
    await toggle(true);
  }
  // Шапка листа: портрет, ресурсы и основные броски — одна и та же на всех вкладках листа, для всех систем.
  // Кнопки несут те же data-атрибуты, что и быстрый лист, поэтому нажатия разбирает общий onClick.
  function head(S0, c0) {
    // значки ресурсов и основных бросков (набор пользователя)
    const RIC = { ЕЖ: 'u-health', ЕУ: 'u-fatigue', Хиты: 'u-health', ОЗ: 'u-health', Жетоны: 'u-fate-point' },
      BIC = [
        [/Уклонение/, 'u-dodge'],
        [/Инициатива/, 'u-initiative'],
        [/Восприятие|Зрение/, 'u-vision'],
        [/Воля/, 'u-concentrate'],
        [/Спас|Стойкость|Реакция/, 'u-defense'],
      ],
      ric = html =>
        html.replace(/(<button type="button" data-q[a-z]+="[^"]*"[^>]*>)<span>([^<]*)<\/span>/g, (m, open, t) => {
          const f = BIC.find(([re]) => re.test(t));
          return f ? `${open}${icon(f[1])}<span>${t}</span>` : m;
        });
    const D = c0.data || {},
      E = Sys.eng(S0),
      st = (lbl, cur, max, minus, plus) =>
        `<span class="sh-res">${RIC[lbl] ? icon(RIC[lbl]) : ''}<small>${lbl}</small><span class="stepper"><button type="button" ${minus} title="${lbl}: меньше">−</button><b>${cur}</b>${
          max != null ? `<small>/ ${max}</small>` : ''
        }<button type="button" ${plus} title="${lbl}: больше">+</button></span></span>`;
    let res = '',
      rolls = '',
      info = '';
    if (S0.engine === 'fate-fom2') {
      const R = FOM2.resources(S0, D),
        rf = FOM2.refresh(S0, D),
        v = FOM2.skills(S0, D);
      D.tracks = D.tracks || {};
      res =
        st('Жетоны', D.fate ?? rf, null, 'data-qf="-1"', 'data-qf="1"') +
        ['phys', 'ment', 'mana']
          .map(k => `<span class="sh-res"><small>${esc(R[k].name)}</small><span class="q-bx">${poolBoxes(D, k, R[k].max)}</span></span>`)
          .join('');
      rolls = Object.entries(v)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
        .slice(0, 6)
        .map(
          ([k, n]) =>
            `<button type="button" data-qr="${esc(k)}" title="Бросок 4dF ${sign(n)}"><span>${esc(k)}</span><b>${sign(n)}</b></button>`
        )
        .join('');
    } else if (E === G$.GURPS4) {
      const K = E.calc(D),
        bn = k => Number((K.B.attr || {})[k]) || 0,
        R = (t, n0, k = '', a = '') => {
          const n = n0 + G$.Conds.gurps(D, k, a);
          return `<button type="button" data-qg="${esc(t)}|${n}" title="3d6 под ${n}"><span>${esc(t)}</span><b>${n}</b></button>`;
        };
      res =
        st('ЕЖ', K.hp - (D.hpLost || 0), K.hp, 'data-qhp="hpLost|1"', 'data-qhp="hpLost|-1"') +
        st('ЕУ', K.fp - (D.fpLost || 0), K.fp, 'data-qhp="fpLost|1"', 'data-qhp="fpLost|-1"');
      rolls =
        R('Воля', K.will) +
        R('Восприятие', K.per) +
        R('Зрение', K.per + bn('vision')) +
        R('Слух', K.per + bn('hearing')) +
        R('Вкус и запах', K.per + bn('taste_smell')) +
        R('Осязание', K.per + bn('touch')) +
        R('Уклонение', K.dodge, 'def');
      info = `Ход ${K.move}`;
    } else if (E === G$.DND) {
      const K = E.calc(S0, D),
        R = (t, n, k = 'chk', a = '') =>
          `<button type="button" data-qd="${esc(t)}|${n}|${k}|${a}" title="d20 ${E.sg(n)}"><span>${esc(t)}</span><b>${E.sg(n)}</b></button>`,
        per = (K.skills || []).find(x => x.id === 'perception' || /perception/i.test(x.name || ''));
      res = st('Хиты', K.hp - ((D.hp || {}).lost || 0), K.hp, 'data-qdhp="1"', 'data-qdhp="-1"');
      rolls =
        R('Инициатива', K.init, 'init') +
        (per ? R('Восприятие', per.v, 'skill') : '') +
        E.AB.map(a => R('Спас ' + E.ABR[a], K.M[a] + (K.saves.has(a) ? K.pb : 0), 'save', a)).join('');
      info = `КД ${K.ac}`;
    } else if (E === G$.PF2) {
      const K = E.calc(S0, D),
        R = (t, k, v) => `<button type="button" data-qp="${esc(k)}" title="${esc(t)}"><span>${esc(t)}</span><b>${E.sg(v)}</b></button>`;
      res = st('ОЗ', K.hpMax - ((D.hp || {}).lost || 0), K.hpMax, 'data-qdhp="1"', 'data-qdhp="-1"');
      rolls =
        R('Восприятие', 'per', K.per.v) +
        R('Стойкость', 'save:fortitude', K.saves.fortitude.v) +
        R('Реакция', 'save:reflex', K.saves.reflex.v) +
        R('Воля', 'save:will', K.saves.will.v);
      info = `КД ${K.AC.v}`;
    } else return '';
    // отдых — те же кнопки, что на листе (data-fw: нажатие передается обработчику листа)
    const rest =
      S0.engine === 'fate-fom2'
        ? '<button type="button" class="btn ghost sm" data-fw="1" data-act="rest" title="Передышка">Передышка</button>'
        : E === G$.DND
          ? '<button type="button" class="btn ghost sm" data-fw="1" data-drest="short" title="Короткий отдых">Короткий</button><button type="button" class="btn ghost sm" data-fw="1" data-drest="long" title="Долгий отдых">Долгий</button>'
          : E === G$.PF2
            ? '<button type="button" class="btn ghost sm" data-fw="1" data-prest="1" title="Отдых (ночь)">Отдых</button>'
            : '';
    return HTM`<div class="shead"><button type="button" class="sh-pic" data-chside="1" title="Панель персонажа: оформление, токен, лавка, разделы">${c0.portrait ? `<img src="${c0.portrait}" alt="">` : icon('character')}</button>      <span class="sh-nm"><b>${esc(c0.name || 'Без имени')}</b>${info ? `<small>${esc(info)}</small>` : ''}</span>      <span class="sh-rs">${res}${rest ? `<span class="sh-rest">${icon('u-refresh-points')}${rest}</span>` : ''}</span><span class="sh-rl q-sk">${ric(rolls)}</span></div>`;
  }
  // нажатие в шапке листа: тот же разбор, что у быстрого листа, но для открытого персонажа
  function headClick(e) {
    if (typeof G$.state === 'undefined' || !G$.state.char) return;
    c = G$.state.char;
    S = G$.state.sys;
    cid = c.id;
    onClick(e);
  }
  return { toggle, follow, openFor, refresh: () => el && draw(), head, headClick };
})();

export { Quick };
