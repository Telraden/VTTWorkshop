import { G$, reg, bus } from './reg.js';
import { Act } from './actions.js';
import { HTM, Dice, dmgMin, esc, h, icon, roll, rollAny, sign, toast, escLayer } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { Sys } from './systems.js';
// кнопки бросков листа и окна персонажа перетаскиваются на панель быстрых действий стола и из окна, где стол не загружен
import './hot-drag.js';
import { TS } from './table-state.js';
import { LOC_SHORT } from './util-dice.js';
import { atkRu, dmgRuShort } from './attack-util.js';
import './spell-cast-d20.js';
import { Chars } from './data-io.js';
import { figSrc } from './fig-src.js';
import './fig-pic.js';
import { QSide } from './quick-side.js';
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
  // перерисовка после нажатия: боковой быстрый лист (по блокам, quick-side.js) или окно персонажа, в котором нажали
  let redraw = () => side();
  // часть тела для атак GURPS в боковом листе
  let sideLoc = '';
  // персонаж бокового листа для блоков quick-side.js
  const sideX = () => ({
    S,
    c,
    E: Sys.eng(S),
    loc: sideLoc,
    atk() {
      return atkHTML({ c: this.c, S: this.S, loc: sideLoc }, this.E);
    },
    save() {
      persist(this.c);
      side();
    },
  });
  // обновить боковой лист: только изменившиеся блоки; сменился набор блоков — целиком
  function side() {
    if (!el || !c) return draw();
    if (!el.querySelector('.qs-list') || !QSide.patch(el, sideX())) return draw();
  }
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
        `<button type="button" class="q-b${mana ? ' mana' : ''}${i < lit ? ' on' : ''}" data-qt="${k}|${i}" data-qmax="${max}" data-tip="${i + 1}" aria-label="${i + 1}"></button>`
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
      el.addEventListener('input', e => c && QSide.input(e.target, sideX()));
    }
    await pick();
    draw();
  }
  function persist(ch = c) {
    // открытый лист, стол и другие окна этого персонажа перерисовываются по событию
    Chars.commit(ch);
  }
  async function draw() {
    if (!el) return;
    const l = await api.charList();
    const head = HTM`<div class="q-h"><select class="q-sel" aria-label="Персонаж">${l
      .map(x => `<option value="${x.id}"${c && x.id === c.id ? ' selected' : ''}>${esc(x.name || 'Без имени')}</option>`)
      .join('')}\
      </select>\
      <button type="button" class="x" data-qx="1" data-tip="Закрыть (Ctrl+B)" aria-label="Закрыть">${icon('close')}</button></div>`;
    if (!c) {
      el.morphHTML = head + '<p class="muted">Нет персонажей.</p>';
      return;
    }
    // чей это лист — для перетаскивания бросков на панель быстрых действий
    el.dataset.qcid = c.id;
    // вид быстрого листа дает движок системы (метод quick); у FoM2 он встроен ниже
    {
      const E = Sys.eng(S);
      if (E && E.quick) {
        if (E.lib) await E.lib(S);
        // блоки быстрого листа (quick-side.js); вид движка раскладывается по ним
        const X = sideX();
        el.morphHTML = head + `<div class="q-body qs">${QSide.html(X)}</div>`;
        QSide.mark(el, X);
        return;
      }
    }
    if (S.engine !== 'fate-fom2') {
      el.morphHTML = head + '<p class="muted">Быстрый лист для этой системы еще не готов.</p>';
      return;
    }
    el.morphHTML = head + fomBody(S, c);
  }
  // вид FoM2 (у остальных систем его дает движок, метод quick)
  function fomBody(S, c) {
    const D = c.data,
      v = FOM2.skills(S, D),
      R = FOM2.resources(S, D),
      rf = FOM2.refresh(S, D),
      fate = D.fate ?? rf;
    const box = (k, max) => poolBoxes(D, k, max);
    const sk = Object.entries(v)
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
    return HTM`<div class="q-body">
      <div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b><span class="q-fate">Жетоны <button type="button" class="x" \
      data-qf="-1">${icon('minus')}</button>\
      <output>${fate}</output><button type="button" class="x" data-qf="1">${icon('plus')}</button><small class="muted">обн. ${rf}</small>\
      </span></div>
      <h4>Аспекты</h4><ul class="q-asp">${
        (D.aspects || [])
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
        (S.consequences || []).some(q => (D.cons || {})[q.id])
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
            HTM`<button type="button" data-qr="${esc(k)}"><span>${esc(k)}</span><b>${sign(n)}</b>\
              </button>`
        )
        .join('')}\
      <button \
      type="button" data-qr="">\
      <span>Другой навык</span><b>+0</b></button></div>
      <h4>Трюки</h4><ul class="q-st">${
        FOM2.allStunts(S, D)
          .map(
            s => `<li data-tip="${esc(s.text || '')}">${esc(s.name)}${s.skill ? ` <small class="muted">${esc(s.skill)}</small>` : ''}</li>`
          )
          .join('') || '<li class="muted">—</li>'
      }\
      </ul>
      \
      <div class="row gap">\
      <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`;
  }
  function bindDice() {
    const cc = c,
      SS = S,
      D = cc.data,
      rd = redraw;
    Dice.fate = {
      get: () => D.fate ?? FOM2.refresh(SS, D),
      spend: () => {
        const f = D.fate ?? FOM2.refresh(SS, D);
        if (f < 1) return false;
        D.fate = f - 1;
        persist(cc);
        rd();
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
    // кнопки блоков бокового листа (сворачивание, настройка, закрепление, состояния, переходы)
    if (el && el.contains(b)) {
      const r = QSide.click(b, sideX());
      if (r === 'full') return draw();
      if (r === 'patch') return side();
      if (r === 'close') return toggle(false);
      if (r) return;
    }
    if (b.dataset.qopen) {
      toggle(false);
      // из стола — вкладкой в фоне; с других экранов — как раньше, здесь
      if (G$.Tabs && G$.Tabs.openBg && G$.state && G$.state.view === 'table')
        return G$.Tabs.openBg({ view: 'char', charId: c.id, tab: 'sheet' });
      return G$.go('char', { charId: c.id, tab: 'sheet', char: null });
    }
    const D = c.data;
    if (b.dataset.qg) {
      const [t, n] = b.dataset.qg.split('|');
      return rollAny({ kind: 'gurps', title: `${c.name}: ${t}`, target: Number(n), who: c.name || '' });
    }
    // заклинания D&D и PF2: «Сотворить» списывает ячейку или очко фокуса (spell-cast-d20.js)
    if (b.dataset.sc5 && G$.SpellCast5) {
      if (G$.SpellCast5.click(S, c, b)) {
        persist();
        redraw();
      }
      return;
    }
    if (b.dataset.qd) {
      const [t, n, k, a] = b.dataset.qd.split('|'),
        f = Conds.dnd(c.data, k || 'chk', a || '');
      if (f.fail) return toast('Автоматический провал: ' + f.why.join(', '), 'bad');
      return rollAny({
        kind: 'd20',
        title: `${c.name}: ${t}`,
        who: c.name || '',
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
          return redraw();
        }
        if (r) return;
      }
    }
    if (b.dataset.qhp) {
      const [k, n] = b.dataset.qhp.split('|');
      D[k] = Math.max(0, (Number(D[k]) || 0) + Number(n));
      persist();
      return redraw();
    }
    if (b.dataset.qf) {
      D.fate = Math.max(0, (D.fate ?? FOM2.refresh(S, D)) + Number(b.dataset.qf));
      persist();
      return redraw();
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
      return redraw();
    }
    if (b.dataset.qr !== undefined) {
      bindDice();
      const k = b.dataset.qr;
      return roll(k ? `${c.name}: ${k}` : `${c.name}: навык +0`, k ? FOM2.skills(S, D)[k] || 0 : 0);
    }
  }
  async function onChange(e) {
    if (e.target.dataset.qwloc && c) {
      sideLoc = e.target.value;
      return side();
    }
    if (c && QSide.change(e.target, sideX()) === 'full') return draw();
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
  Act.add('quick', { name: 'Быстрый лист сбоку', kind: 'Действие', key: 'Ctrl+B', run: () => toggle() });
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
  escLayer(
    () => el,
    () => toggle(false),
    { stop: true, map: true }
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
        `<span class="sh-res">${RIC[lbl] ? icon(RIC[lbl]) : ''}<small>${lbl}</small><span class="stepper"><button type="button" ${minus} aria-label="${lbl}: меньше">−</button><b>${cur}</b>${
          max != null ? `<small>/ ${max}</small>` : ''
        }<button type="button" ${plus} aria-label="${lbl}: больше">+</button></span></span>`;
    let res = '',
      rolls = '',
      info = '',
      man = '';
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
        .map(([k, n]) => `<button type="button" data-qr="${esc(k)}"><span>${esc(k)}</span><b>${sign(n)}</b></button>`)
        .join('');
    } else if (E === G$.GURPS4) {
      const K = E.calc(D),
        bn = k => Number((K.B.attr || {})[k]) || 0,
        R = (t, n0, k = '', a = '') => {
          const n = n0 + G$.Conds.gurps(D, k, a);
          return `<button type="button" data-qg="${esc(t)}|${n}" ${n !== n0 ? ` data-tip="было ${n0}: ${esc(G$.Conds.gurpsWhy(D, k, a))}"` : ''}><span>${esc(t)}</span><b>${n}</b></button>`;
        };
      res =
        st('ЕЖ', K.hp - (D.hpLost || 0), K.hp, 'data-qhp="hpLost|1"', 'data-qhp="hpLost|-1"') +
        st('ЕУ', K.fp - (D.fpLost || 0), K.fp, 'data-qhp="fpLost|1"', 'data-qhp="fpLost|-1"') +
        // запасы сил — отдельные счетчики (в ЕУ не входят)
        (D.res || [])
          .map((r, i) =>
            r.rsv
              ? st(esc(r.name), Number(r.v) || 0, Number(r.max) || 0, `data-qres="${c0.id}|${i}|-1"`, `data-qres="${c0.id}|${i}|1"`)
              : ''
          )
          .join('');
      rolls =
        R('Воля', K.will) +
        R('Восприятие', K.per) +
        R('Зрение', K.per + bn('vision')) +
        R('Слух', K.per + bn('hearing')) +
        R('Вкус и запах', K.per + bn('taste_smell')) +
        R('Осязание', K.per + bn('touch')) +
        R('Уклонение', K.dodge, 'def');
      info = `Ход ${K.move}`;
      // текущий маневр — если токен персонажа на открытой сцене
      man = (G$.ManPick ? G$.ManPick.html : () => '')(c0.id, '', 'sm');
    } else if (E === G$.DND) {
      const K = E.calc(S0, D),
        R = (t, n, k = 'chk', a = '', lab = t) =>
          `<button type="button" data-qd="${esc(t)}|${n}|${k}|${a}" data-tip="${lab === t ? '' : esc(t) + ': '}d20 ${E.sg(n)}"><span>${esc(lab)}</span><b>${E.sg(n)}</b></button>`,
        per = (K.skills || []).find(x => x.id === 'perception' || /perception/i.test(x.name || ''));
      res = st('Хиты', K.hp - ((D.hp || {}).lost || 0), K.hp, 'data-qdhp="1"', 'data-qdhp="-1"');
      // спасброски — одной группой с общей подписью (решение автора 26.12.2026)
      rolls =
        R('Инициатива', K.init, 'init') +
        (per ? R('Восприятие', per.v, 'skill') : '') +
        `<span class="sh-sv" role="group" aria-label="Спасброски"><small>Спасброски</small>${E.AB.map(a =>
          R('Спас ' + E.ABR[a], K.M[a] + (K.saves.has(a) ? K.pb : 0) + (K.svb || 0), 'save', a, E.ABR[a])
        ).join('')}</span>`;
      info = `КД ${K.ac}`;
    } else if (E === G$.PF2) {
      const K = E.calc(S0, D),
        R = (t, k, v) => `<button type="button" data-qp="${esc(k)}" data-tip="${esc(t)}"><span>${esc(t)}</span><b>${E.sg(v)}</b></button>`;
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
        ? `<button type="button" class="btn ghost sm" data-fw="1" data-act="rest">Передышка</button>`
        : E === G$.DND
          ? '<button type="button" class="btn ghost sm" data-fw="1" data-drest="short">Короткий</button><button type="button" class="btn ghost sm" data-fw="1" data-drest="long">Долгий</button>'
          : E === G$.PF2
            ? '<button type="button" class="btn ghost sm" data-fw="1" data-prest="1">Отдых</button>'
            : '';
    return HTM`<div class="shead"><button type="button" class="sh-pic" data-chside="1" data-tip="Панель персонажа: оформление, токен, лавка, разделы">${figSrc(c0) || c0.portrait ? `<img src="${esc(figSrc(c0) || c0.portrait)}" alt="">` : icon('character')}</button>      <span class="sh-nm"><b>${esc(c0.name || 'Без имени')}</b>${info ? `<small>${esc(info)}</small>` : ''}${man ? `<span class="q-man">${man}</span>` : ''}</span>      <span class="sh-rs">${res}${rest ? `<span class="sh-rest">${icon('u-refresh-points')}${rest}</span>` : ''}</span><span class="sh-rl q-sk">${ric(rolls)}</span></div>`;
  }
  // нажатие в шапке листа: тот же разбор, что у быстрого листа, но для открытого персонажа
  function headClick(e) {
    if (typeof G$.state === 'undefined' || !G$.state.char) return;
    c = G$.state.char;
    S = G$.state.sys;
    cid = c.id;
    onClick(e);
  }
  // ---------- окна персонажей (как лист актера в Foundry): плавающие, их можно двигать и растягивать, открыто несколько ----------
  const wins = new Map();
  // нажатие выполняется для своего персонажа: на время разбора им подменяется персонаж бокового листа
  function swap(X, fn) {
    const k = [c, S, cid, redraw];
    c = X.c;
    S = X.S;
    cid = X.c.id;
    redraw = X.draw;
    try {
      return fn();
    } finally {
      [c, S, cid, redraw] = k;
    }
  }
  // тот же объект персонажа, что у стола и открытого листа: правка видна везде сразу
  async function charOf(id) {
    const T = TS.chars;
    if (T && T[id]) return T[id];
    if (G$.state && G$.state.char && G$.state.char.id === id) return G$.state.char;
    return api.charLoad(id);
  }
  // ---------- мини-лист стола (mini-sheet.js): части окна персонажа в чужом окне, нажатия — как в окне персонажа ----------
  const emb = new Map();
  async function embX(id, draw) {
    const ch = await charOf(id);
    if (!ch) return null;
    const S0 = await api.sysGet(ch.system),
      E = Sys.eng(S0);
    if (E && E.lib) await E.lib(S0);
    // часть тела для атак («Куда») помнится между перерисовками
    const X = { id, c: ch, S: S0, loc: (emb.get(id) || {}).loc, draw: draw || (() => {}) };
    emb.set(id, X);
    return X;
  }
  // шапка: ресурсы с «+»/«−», маневр, главные броски (как шапка листа)
  async function embHead(id, draw) {
    const X = await embX(id, draw);
    return X ? head(X.S, X.c) : '';
  }
  // тело: характеристики, защиты, навыки, атаки, заклинания, разделы; conds: false — без состояний (они есть в мини-листе)
  async function embBody(id, draw, conds = true, atk = true) {
    const X = await embX(id, draw);
    if (!X) return '';
    return winBody(X, conds, atk);
  }
  // атаки и защиты отдельно (мини-лист, решение автора 26.12.2026): они нужны чаще всего и стоят первыми
  async function embAtk(id, draw) {
    const X = await embX(id, draw),
      E = X && Sys.eng(X.S);
    if (!E) return '';
    let def = '';
    if (E === G$.GURPS4) {
      const d = E.defOf(X.S, X.c.data),
        cm = G$.Conds.gurps(X.c.data, 'def', '');
      def = [
        ['Уклонение', E.calc(X.c.data).dodge + cm],
        d.parry != null ? ['Парирование', d.parry] : ['Парирование без оружия', d.parryU],
        ['Блок', d.block],
      ]
        .filter(x => x[1] != null)
        .map(([n, v]) => `<button type="button" data-qg="${n}|${v}"><span>${n}</span><b>${v}</b></button>`)
        .join('');
    }
    return `${atkHTML(X, E)}${def ? `<h4>Защиты</h4><div class="q-sk qw-def">${def}</div>` : ''}`;
  }
  const embLoc = (id, v) => {
    const X = emb.get(id);
    if (X) X.loc = v;
  };
  // нажатие в мини-листе: true — разобрано здесь
  function embClick(id, e) {
    const X = emb.get(id),
      b = e.target.closest && e.target.closest('button');
    if (!X || !b) return false;
    if ((b.dataset.cnd || b.dataset.cndadd !== undefined) && G$.Conds) {
      G$.Conds.click(b, G$.Conds.eng(X.c.system), X.c.data, async () => {
        persist(X.c);
        X.draw();
      });
      return true;
    }
    swap(X, () => onClick({ target: b }));
    return true;
  }
  // atk: false — без атак: в мини-листе они стоят выше, сразу под маневром и целью (embAtk)
  async function winBody(X, conds = true, atk = true) {
    const E = Sys.eng(X.S);
    if (E && E.lib) await E.lib(X.S);
    let body = E && E.quick ? E.quick(X.S, X.c, '') : X.S.engine === 'fate-fom2' ? fomBody(X.S, X.c) : '';
    // «Полный лист» внизу вида движка заменяют кнопки шапки окна
    body = body.replace(/<div class="row gap">\s*<button type="button" class="btn ghost sm" data-qopen="1">[\s\S]*?<\/div>/, '');
    const eng = G$.Conds ? G$.Conds.eng(X.c.system) : '',
      cnd = G$.Conds ? G$.Conds.chips(eng, X.c.data, { rounds: true }) : '';
    return HTM`${body || '<p class="muted">Быстрый лист для этой системы еще не готов.</p>'}${atk ? atkHTML(X, E) : ''}${G$.SpellCast ? G$.SpellCast.winHtml(X.S, X.c) : ''}${G$.SpellCast5 ? G$.SpellCast5.winHtml(X.S, X.c) : ''}${G$.QuickMore ? G$.QuickMore.html(X.S, X.c, { head: !conds }) : ''}${conds ? `<h4>Состояния</h4><div class="qw-cnd">${cnd}</div>` : ''}`;
  }
  // атаки и урон в окне персонажа: те же броски, что на листе (кнопки data-wroll: бросок и перетаскивание на панель стола)
  function atkHTML(X, E) {
    if (!E || !E.strikeList || E.fate) return '';
    let L = [];
    try {
      L = E.strikeList(X.S, X.c.data) || [];
    } catch (e) {
      return '';
    }
    if (!L.length) return '';
    const who = X.c.name || '',
      w = sp => esc(JSON.stringify({ ...sp, who })),
      gurps = L.some(a => a.kind === 'gurps'),
      // часть тела для атак GURPS (как выбор места удара в GURPS Game Aid): поправка к попаданию, урон из чата пойдет туда же
      LC = LOC_SHORT.find(x => x[0] === X.loc) || LOC_SHORT[0];
    const locSel = gurps
      ? `<label class="qw-loc" data-tip="Куда бьет: поправка к попаданию; урон из чата снимется по СП этой части тела"><span>Куда</span><select data-qwloc="1">${LOC_SHORT.map(
          ([k, n, p]) => `<option value="${k}"${k === LC[0] ? ' selected' : ''}>${n}${p ? ' ' + p : ''}</option>`
        ).join('')}</select></label>`
      : '';
    return HTM`<h4 class="qw-ah">Атаки${locSel}</h4><div class="qw-atk">${L.slice(0, 24)
      .map(a => {
        const g = a.kind === 'gurps',
          // название по-русски (как на столе: attack-util.js atkRu); английское — в подсказке
          N = atkRu(a, X.S, G$.GURPS4 && G$.GURPS4.ruName),
          nm = N.ru || a.name,
          ttl = `${nm}${g && LC[2] ? ` (${LC[1].toLowerCase()})` : ''}: атака`,
          raw = a.raw || a.dmg,
          hit = g
            ? {
                kind: 'gurps',
                title: ttl,
                target: Number(a.hit) || 10,
                tags: [a.ranged ? 'ratk' : 'atk'],
                cid: X.c.id,
                ...(a.natural ? {} : { wpn: a.item || a.name }),
                ...(raw ? { dmg: raw, dloc: LC[0] } : {}),
                ...(LC[2] ? { mods: [{ n: LC[1].toLowerCase(), v: LC[2], loc: 1 }] } : {}),
                // цель подставляет сам бросок: отмеченная сейчас, а не та, что была при отрисовке окна
                ...(a.ranged ? { rng: a.thrown ? (a.small ? 'ts' : 't') : 1 } : {}),
                // стрельба: скорострельность, отдача и оружие (патроны тратятся при броске)
                ...(a.ranged ? { ranged: 1, rof: a.rof || 1, rcl: a.rcl || 1, item: a.item || a.name } : {}),
                ...(a.natural || a.thrust ? { nat: 1 } : {}),
                ...(a.gun ? { gun: 1 } : {}),
                ...(TS.sc && TS.sc.tokens.some(t => t.charId === X.c.id) ? { atk: TS.sc.tokens.find(t => t.charId === X.c.id).id } : {}),
              }
            : { kind: 'd20', title: ttl, mod: Number(a.hit) || 0, tags: ['atk'], ...(raw ? { dmg: raw } : {}) },
          dm = a.dmg
            ? {
                kind: 'expr',
                title: `Урон: ${nm}`,
                expr: a.mul > 1 ? `(${a.dmg})*${a.mul}` : a.dmg,
                ...(g ? { ...dmgMin(raw), hurt: { g: 1, type: a.type, div: a.div || 1, loc: LC[0] } } : {}),
                cid: X.c.id,
              }
            : null;
        return HTM`<div class="qw-arow"><span data-tip="${esc(N.en || a.name)}">${esc(nm)}</span>${
          g && a.ranged && a.rof > 1
            ? `<input type="number" class="qw-shots" data-shots="1" min="1" max="${a.rof}" value="1" data-tip="Выстрелов (скорострельность ${a.rof}, отдача ${a.rcl || 1})" aria-label="Выстрелов">`
            : ''
        }<button type="button" class="roll" data-wroll='${w(hit)}' aria-label="Бросок атаки: ${esc(nm)}">${
          a.kind === 'gurps' ? esc(String(a.hit)) : sign(Number(a.hit) || 0)
        }</button>${dm ? `<button type="button" class="roll" data-wroll='${w(dm)}' aria-label="Бросок урона: ${esc(nm)}">${esc(g ? dmgRuShort(a.raw || a.dmg) : a.raw || a.dmg)}</button>` : ''}</div>`;
      })
      .join('')}</div>`;
  }
  async function winDraw(X) {
    if (!X.el.isConnected) return;
    const b = X.el.querySelector('.qw-b'),
      top = b ? b.scrollTop : 0,
      c0 = X.c;
    X.el.querySelector('.qw-nm').textContent = c0.name || 'Без имени';
    const pic = X.el.querySelector('.qw-pic');
    pic.morphHTML = figSrc(c0) || c0.portrait ? `<img src="${esc(figSrc(c0) || c0.portrait)}" alt="">` : icon('character');
    // сверху — избранные броски персонажа (fav.js)
    b.innerHTML = (G$.Fav ? G$.Fav.quickHtml(X.id) : '') + (await winBody(X));
    b.scrollTop = top;
  }
  async function win(id, at) {
    const old = wins.get(id);
    if (old && old.el.isConnected) {
      old.el.style.zIndex = String(++zTop);
      return old.el;
    }
    const ch = await charOf(id);
    if (!ch) return toast('Персонаж не найден', 'bad');
    const S0 = await api.sysGet(ch.system);
    const n = wins.size,
      x = at ? at[0] : Math.max(8, Math.min(innerWidth - 380, 120 + n * 28)),
      y = at ? at[1] : Math.max(60, Math.min(innerHeight - 300, 110 + n * 28));
    const box = h(
      HTM`<section class="qwin" data-qcid="${esc(id)}" role="dialog" aria-label="Окно персонажа" style="left:${x}px;top:${y}px;z-index:${++zTop}">\
        <header class="qw-h"><span class="qw-pic"></span><b class="qw-nm"></b><span class="sp"></span>\
        <button type="button" class="x" data-qwopen="tab" data-tip="Открыть полный лист вкладкой (стол остается на месте; Ctrl+Shift — сразу перейти)" aria-label="Открыть полный лист вкладкой (стол остается на месте; Ctrl+Shift — сразу перейти)">${icon('sheet')}</button>\
        <button type="button" class="x" data-qwopen="win" data-tip="Открыть полный лист в отдельном окне" aria-label="Открыть полный лист в отдельном окне">${icon('u-window-detach')}</button>\
        ${TS.player || !G$.TokCfg ? '' : `<button type="button" class="x" data-qwopen="tok" data-tip="Настройки токена этого персонажа на сцене" aria-label="Настройки токена этого персонажа на сцене">${icon('u-settings')}</button>`}\
        <button type="button" class="x" data-qwx="1" data-tip="Закрыть окно (Esc)" aria-label="Закрыть окно">${icon('close')}</button></header><div class="qw-b q-body"></div></section>`
    );
    document.body.appendChild(box);
    const X = { id, c: ch, S: S0, el: box, draw: () => winDraw(X) };
    wins.set(id, X);
    box.addEventListener('pointerdown', () => (box.style.zIndex = String(++zTop)));
    // перетаскивание за заголовок — общий механизм окон (win-float.js, win-float-adapters.js)
    // часть тела для атак: помнится, пока окно открыто
    box.addEventListener('change', e => {
      if (!e.target.dataset.qwloc) return;
      X.loc = e.target.value;
      X.draw();
    });
    box.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.qwx) return winClose(id);
      if (b.dataset.qwopen === 'tab') {
        // вкладка рядом с текущей, текущий экран (стол) остается; без панели вкладок — как раньше, здесь
        if (G$.Tabs && G$.Tabs.openBg) {
          if (G$.flushAll) await G$.flushAll({ final: false });
          return G$.Tabs.openBg({ view: 'char', charId: id, tab: 'sheet', title: X.c.name || 'Лист' });
        }
        return G$.go('char', { charId: id, tab: 'sheet', char: null });
      }
      if (b.dataset.qwopen === 'tok') {
        const t = TS.sc && TS.sc.tokens.find(q => q.charId === id);
        if (!t || !G$.TokCfg) return toast('Токена этого персонажа нет на текущей сцене', 'bad');
        return G$.TokCfg.open(t);
      }
      if (b.dataset.qwopen === 'win') {
        if (G$.flushAll) await G$.flushAll({ final: false });
        return api.winOpen({ view: 'char', charId: id, tab: 'sheet', title: X.c.name || 'Лист' });
      }
      if ((b.dataset.cnd || b.dataset.cndadd !== undefined) && G$.Conds) {
        G$.Conds.click(b, G$.Conds.eng(X.c.system), X.c.data, async () => {
          persist(X.c);
          X.draw();
        });
        return;
      }
      swap(X, () => onClick({ target: b }));
    });
    await X.draw();
    return box;
  }
  let zTop = 60;
  // новый бросок персонажа бокового листа — блок «Последние броски»
  QSide.setLogHook(who => el && c && (c.name || '') === who && side());
  function winClose(id) {
    const X = wins.get(id);
    if (X) X.el.remove();
    wins.delete(id);
  }
  // правка персонажа в другом месте (стол, другое окно, боковой лист) — окна этого персонажа перерисовываются
  bus.on('char', ({ id, c: ch }) => {
    // боковой лист того же персонажа — по блокам
    if (el && c && id === c.id) {
      if (ch !== c) c = ch;
      side();
    }
    const X = wins.get(id);
    if (!X) return;
    if (ch !== X.c) X.c = ch;
    X.draw();
  });
  // Esc закрывает верхнее окно персонажа, если поверх нет диалога
  const topWin = () => [...wins.values()].sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex))[0];
  escLayer(
    () => (wins.size ? (topWin() || {}).el : null),
    () => {
      if (document.querySelector('.tb-hud')) return false;
      const top = topWin();
      if (top) winClose(top.id);
    },
    { map: true }
  );
  // повторить нажатие кнопки быстрого листа для персонажа (панель быстрых действий стола)
  async function replay(id, attrs) {
    const ch = await charOf(id);
    if (!ch) return toast('Персонаж не найден', 'bad');
    const S0 = await api.sysGet(ch.system),
      E = Sys.eng(S0);
    if (E && E.lib) await E.lib(S0);
    const b = document.createElement('button');
    for (const [k, v] of Object.entries(attrs || {})) b.dataset[k] = v;
    const X = { id, c: ch, S: S0, draw: () => (wins.get(id) ? wins.get(id).draw() : null) };
    swap(X, () => onClick({ target: b }));
  }
  return {
    toggle,
    follow,
    openFor,
    refresh: () => el && draw(),
    head,
    headClick,
    win,
    winClose,
    replay,
    embHead,
    embBody,
    embAtk,
    embLoc,
    embClick,
    wins: () => [...wins.keys()],
    // персонаж из открытого окна (для списания ресурса заклинанием и счетчиков окна)
    charOf: id => (wins.get(id) || {}).c || (el && c && c.id === id ? c : null),
  };
})();

export { Quick };
