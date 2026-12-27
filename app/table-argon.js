import { TS, netMine, netOwn } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, $, esc, icon, toast, escLayer, Inv } from './util.js';
import { Kind } from './item-kind.js';
import { Chars } from './data-io.js';
import { Act } from './actions.js';
import { figSrc } from './fig-src.js';
import { tbIcon } from './table-pop.js';
import { MAN } from './combat.js';
import { Dock } from './table-dock.js';
import { Recent } from './table-recent.js';
// Стол: боевая панель (решение автора 26.12.2026 по мотивам Argon Combat HUD: «главное чтобы панель со всем остальным ui
// не конфликтовала и не мешала ему и была закрываемой»). Стоит над панелью быстрых действий, места в ней ровно на строку:
// портрет с полосками, наборы оружия, первые атаки, группы (раскрываются вверх), пройденный путь, конец хода.
// Ячейки 1–0 (table-hotbar.js) — нижний ряд той же рамки, пока панель на экране; на телефоне их открывает кнопка «1–0»
// (макет, решение автора 27.12.2026).
// Своих правил и бросков нет: атаки, защиты и заклинания — части окна персонажа (quick.js embAtk, embBody), предметы и
// состояния — части карточки токена (table-panels.js tokParts), маневр — gurps-man-pick.js.
// Показ — vtt:argon: 'auto' (в бою, по умолчанию), 'on' (всегда), 'off'. VTT Workshop © Sardor Isakhodjaev
const KEY = 'vtt:argon',
  SETS = 3,
  ROMAN = ['I', 'II', 'III'],
  SHOW = [
    ['auto', 'Только в бою'],
    ['on', 'Всегда'],
    ['off', 'Не показывать'],
  ];
const ld = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null') || {};
  } catch {
    return {};
  }
};
const num = v => String(Math.round(Number(v) * 10) / 10).replace('.', ',');

// ---------- наборы оружия: у персонажа data.wsets = { cur, L: [[метки вещей], …] } ----------
// «В руках» у каждой системы свое поле: GURPS и PF2e — worn, D&D — equipped
const sysOf = S => (S.engine === 'gurps4' ? 'g' : S.engine === 'dnd2024' ? 'd' : S.engine === 'pf2e' ? 'p' : '');
function handItems(S, D) {
  const k = sysOf(S),
    L = D.equip || [];
  if (!k) return [];
  return L.filter(e => {
    if (e.stored || e.disabled || e.destroyed || Inv.inBox(L, e) || Inv.isAtt(L, e)) return false;
    if (!Inv.carried(L, e, 'dropped')) return false;
    if (k === 'p') return e.type === 'weapon' || e.type === 'shield';
    if (k === 'd') return !!e.dmg || Kind.shield(e, e);
    if (e.equipped === false) return false;
    return Kind.shield(e, G$.GURPS4.eqx ? G$.GURPS4.eqx(e) : e) || ((e.weapons || []).length > 0 && !Kind.worn(e));
  });
}
const setHand = (S, e, on) => (sysOf(S) === 'd' ? (e.equipped = on) : (e.worn = on));
const setsOf = D => {
  const W = D.wsets || {};
  return { cur: Number(W.cur) || 0, L: Array.from({ length: SETS }, (_, i) => ((W.L || [])[i] || []).slice()) };
};
// взять набор i: его вещи — в руки, прочее оружие и щиты — нет
function useSet(S, D, i) {
  const W = setsOf(D),
    H = handItems(S, D);
  if (!W.L[i].some(id => H.some(e => Inv.id(e) === id))) return false;
  for (const e of H) setHand(S, e, W.L[i].includes(Inv.id(e)));
  D.wsets = { ...W, cur: i };
  return true;
}
// отметка вещи в наборе; у набора, который сейчас в руках, вещь сразу берется или убирается
function markSet(S, D, i, id, on) {
  const W = setsOf(D);
  W.L[i] = W.L[i].filter(x => x !== id);
  if (on) W.L[i].push(id);
  D.wsets = W;
  if (W.cur === i) {
    const e = handItems(S, D).find(x => Inv.id(x) === id);
    if (e) setHand(S, e, on);
  }
}

// ---------- дальность атак: [радиусы в единицах сцены] ----------
function reachOf(S, D, a) {
  const k = sysOf(S);
  if (k === 'g') {
    if (a.ranged) return [a.halfD, a.maxR].filter(n => n > 0);
    const R = [...String(a.reach || '').matchAll(/\d+/g)].map(m => Number(m[0]));
    return R.length ? [Math.max(...R)] : [];
  }
  if (k === 'd') {
    const w = G$.DND.attacks(S, D).find(x => a.name === x.name || a.name === x.name + ' (метание)') || {};
    if (a.ranged) return String(w.range || w.thrown || '').split('/').map(Number).filter(Boolean); // prettier-ignore
    return [(w.propsList || []).includes('reach') ? 10 : 5];
  }
  if (k === 'p') {
    const w = G$.PF2.strikes(S, D).find(x => x.name === a.name) || {};
    if (a.ranged) return Number(w.range) ? [Number(w.range)] : [];
    return [a.reach ? 10 : 5];
  }
  return [];
}

function makeArgon(T) {
  let cfg = ld(),
    el = null,
    open = '',
    seq = 0,
    rq = 0,
    done = 0;
  const sv = o => {
    cfg = { ...cfg, ...o };
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg));
    } catch {
      /* без хранилища настройка живет до перезапуска */
    }
  };
  const show = () => (SHOW.some(x => x[0] === cfg.show) ? cfg.show : 'auto');
  const ctl = t => t && !t.prop && !t.ground && !t.party && (!TS.player || netOwn(t));
  // чья панель: выбранный свой токен; никого не выбрано — тот, чей ход, а у игрока — его единственный токен
  function tok() {
    const sc = TS.sc;
    if (!sc) return null;
    if (TS.sel) return ctl(TS.sel) && sc.tokens.includes(TS.sel) ? TS.sel : null;
    const a = sc.combat.on && sc.tokens.find(t => t.id === sc.combat.active);
    if (ctl(a)) return a;
    const L = TS.netp ? sc.tokens.filter(ctl) : [];
    return L.length === 1 ? L[0] : null;
  }
  const chOf = t => (t && t.charId && TS.chars[t.charId]) || null;
  const phone = () => innerWidth <= 760;
  // полка ячеек 1–0: в рамке панели, а без панели — на своем месте внизу карты
  function cells(on) {
    if (!el) return;
    const box = $('.arg-hot', el),
      home = TS.root && $('.tb-c', TS.root),
      own = home && $('.tb-hot', home);
    if (on && own) box.replaceChildren(own);
    else if (!on && box.firstElementChild) {
      if (home && !own) home.insertBefore(box.firstElementChild, $('.tb-clock', home));
      else box.replaceChildren();
    }
    box.hidden = !box.firstElementChild || TS.ui.hot === false || (phone() && !cfg.cells);
    G$.Hotbar.fit();
  }
  const visible = () => {
    // отдельное окно игроков только показывает карту
    if (!TS.root || !TS.root.isConnected || !TS.sc || (TS.player && !TS.netp)) return false;
    return show() === 'on' || (show() === 'auto' && !!TS.sc.combat.on);
  };
  // ---------- разметка ----------
  const barsOf = (t, ch) => {
    if (ch) return ((G$.Sys && G$.Sys.bars(ch, () => refresh())) || []).filter(b => b && b.max).slice(0, 2);
    return [t.hp, t.b2].filter(b => b && b.max).map((b, i) => ({ v: Number(b.v) || 0, max: b.max, n: i ? 'Синяя' : 'Хиты' }));
  };
  const barHTML = (b, i) =>
    `<span class="arg-bar b${i}" data-tip="${esc(b.n || '')}"${b.color ? ` style="--bc:${esc(b.color)}"` : ''}><i style="width:${Math.max(
      0,
      Math.min(100, (b.v / b.max) * 100)
    )}%"></i><b>${esc(String(b.v))} / ${esc(String(b.max))}</b></span>`;
  function moveHTML(t) {
    const C = TS.sc.combat;
    if (!C.on || !C.list.some(x => x.tid === t.id)) return '';
    const L = T.moveLimit ? T.moveLimit(t) : null;
    if (!L) return '';
    const m = Number((G$.TurnAct ? G$.TurnAct.ta(t).moved : 0) || 0),
      over = m > L.lim + 0.01,
      u = TS.sc.grid.unitName || '';
    return `<span class="arg-mv${over ? ' over' : ''}" data-tip="${esc(`Пройдено за ход. Предел: ${L.why}`)}"><i style="width:${
      L.lim ? Math.min(100, (m / L.lim) * 100) : over ? 100 : 0
    }%"></i><b>${num(m)} / ${num(L.lim)}${u ? ' ' + esc(u) : ''}</b></span>`;
  }
  function turnHTML(t) {
    const C = TS.sc.combat,
      r = C.on && C.list.find(x => x.tid === t.id);
    if (!r) return '';
    if (C.mode === 'init' && (r.init == null || r.init === ''))
      return `<button type="button" class="btn ghost sm arg-end" data-tcroll="${esc(t.id)}">${icon('dice')}Инициатива</button>`;
    if (C.active !== t.id || (TS.netp && !netMine(t))) return '';
    return `<button type="button" class="btn ghost sm arg-end on" data-tcnext="1">Закончить ход</button>`;
  }
  function setsHTML(S, D) {
    const H = handItems(S, D);
    if (!H.length) return '';
    const W = setsOf(D),
      nm = i =>
        W.L[i]
          .map(id => H.find(e => Inv.id(e) === id))
          .filter(Boolean)
          .map(e => itemName(S, e))
          .join(', ');
    return `<span class="arg-sets" role="group" aria-label="Наборы оружия">${ROMAN.map((n, i) => {
      const x = nm(i),
        on = x && W.cur === i;
      return `<button type="button" class="arg-set${on ? ' on' : ''}${x ? '' : ' none'}" data-argset="${i}" aria-pressed="${!!on}" aria-label="Набор оружия ${n}" data-tip="${esc(x ? 'Взять в руки: ' + x : 'Набор пуст. Нажми, чтобы собрать')}">${n}</button>`;
    }).join('')}</span>`;
  }
  const itemName = (S, e) => (sysOf(S) === 'g' && G$.GURPS4.ruName && G$.GURPS4.ruName(S, 'e', e)) || e.ru || e.name || 'Вещь';
  // группы: ключ, название, значок
  function groups(t, ch, S) {
    const D = ch && ch.data,
      L = [];
    if (ch && T.engOf(t) && T.engOf(t).strikeList) L.push(['atk', 'Атаки', 'u-attack']);
    if (ch && Recent.has(ch.id)) L.push(['rec', 'Недавнее', 'u-history']);
    if (T.gurpsTok(t)) L.push(['man', 'Маневр', 'u-maneuver', t.man && MAN[t.man] ? 'Сейчас: ' + MAN[t.man][0] : '']);
    if (ch && spellHTML(S, ch)) L.push(['mag', 'Магия', 'u-spellbook']);
    if (ch && G$.ItemUse && G$.ItemUse.tokenList(t, ch)) L.push(['use', 'Вещи', 'u-potion']);
    if (D) L.push(['rolls', 'Броски', 'dice']);
    L.push(['cnd', 'Состояния', 'u-conditions']);
    return L;
  }
  const spellHTML = (S, ch) =>
    (sysOf(S) === 'g' ? G$.SpellCast && G$.SpellCast.winHtml(S, ch) : sysOf(S) && G$.SpellCast5 && G$.SpellCast5.winHtml(S, ch)) || '';
  const openDet = h => String(h || '').replace(/<details(?![^>]*\sopen)/, '<details open');
  async function popHTML(t, ch, S) {
    const Q = G$.Quick,
      P = () => T.tokParts(t);
    if (open === 'atk') {
      const p = P();
      return `${p.tgt && t.tgt ? `<div class="mns-tbl">${p.tgt}</div>` : ''}<div class="mns-q">${await Q.embAtk(ch.id, () => refresh())}</div>`;
    }
    if (open === 'rec')
      return `<div class="mns-q q-body">${Recent.html(ch.id, (await Q.embAtk(ch.id, () => refresh())) + (await Q.embBody(ch.id, () => refresh(), false, false)))}</div>`;
    if (open === 'man')
      return `<div class="arg-mans" role="group" aria-label="Маневр">${Object.entries(MAN)
        .filter(([k]) => k)
        .map(([k, m]) => `<button type="button" class="hud-m${t.man === k ? ' on' : ''}" data-argman="${k}">${esc(m[0])}</button>`)
        .join('')}<button type="button" class="hud-m" data-argman="">Без маневра</button></div>`;
    if (open === 'mag') {
      await Q.embAtk(ch.id, () => refresh()); // персонаж для нажатий внутри блока
      return `<div class="mns-q">${openDet(spellHTML(S, ch))}</div>`;
    }
    if (open === 'use') return `<div class="mns-tbl">${openDet(P().use)}${P().give || ''}</div>`;
    if (open === 'cnd') return `<div class="mns-tbl">${P().conds}</div>`;
    if (open === 'rolls') return `<div class="mns-q q-body">${await Q.embBody(ch.id, () => refresh(), false, false)}</div>`;
    if (open === 'sets') {
      const D = ch.data,
        W = setsOf(D);
      return `<div class="arg-take"><span>Взять в руки</span>${setsHTML(S, D)}</div><h4>Наборы оружия</h4><table class="arg-st"><thead><tr><th>Вещь</th>${ROMAN.map(n => `<th>${n}</th>`).join('')}</tr></thead><tbody>${handItems(
        S,
        D
      )
        .map(
          e =>
            `<tr><td>${esc(itemName(S, e))}</td>${ROMAN.map(
              (n, i) =>
                `<td><input type="checkbox" data-argmark="${i}|${esc(Inv.id(e))}"${W.L[i].includes(Inv.id(e)) ? ' checked' : ''} aria-label="${esc(itemName(S, e))}: набор ${n}"></td>`
            ).join('')}</tr>`
        )
        .join('')}</tbody></table><p class="small muted">Набор берется в руки одним нажатием, остальное оружие и щиты убираются.</p>`;
    }
    return '';
  }
  // первые атаки прямо в строке: те же кнопки, что в списке
  function quickAtk(html) {
    const tp = document.createElement('template');
    tp.innerHTML = html;
    return [...tp.content.querySelectorAll('.qw-arow')]
      .slice(0, 3)
      .map((r, i) => {
        const n = r.querySelector('span');
        return `<span class="arg-a" data-argrow="${i}"><small>${esc(n ? n.textContent : '')}</small><span>${[
          ...r.querySelectorAll('button.roll'),
        ]
          .slice(0, 2)
          .map(b => b.outerHTML)
          .join('')}</span></span>`;
      })
      .join('');
  }
  async function render() {
    // телефон: пока открыта нижняя шторка, карта и так мала — как и полка быстрых действий, панель ждет
    const t = visible() && $('.tb-c', TS.root) && !(phone() && TS.ui.right) ? tok() : null;
    if (!t) return hide();
    const n = ++seq,
      ch = chOf(t),
      S = ch ? await api.sysGet(ch.system) : null,
      G = ch ? (T.engOf(t), groups(t, ch, S)) : groups(t, null, null);
    if (open && open !== 'sets' && !G.some(g => g[0] === open)) open = '';
    if (open === 'sets' && !ch) open = '';
    const mini = !!cfg.mini,
      atk = !mini && G.some(g => g[0] === 'atk') ? quickAtk(await G$.Quick.embAtk(ch.id, () => refresh())) : '',
      pop = open ? await popHTML(t, ch, S) : '';
    if (n !== seq) return;
    if (!el) build();
    el.dataset.tid = t.id;
    el.classList.toggle('mini', mini);
    const nm = (T.shownName ? T.shownName(t) : t.name) || 'Токен',
      pic = figSrc(ch || t) || (ch && ch.portrait) || t.img || '';
    const P = $('.arg-pop', el),
      top = P.scrollTop;
    P.morphHTML = pop;
    P.hidden = !pop;
    P.scrollTop = top;
    $('.arg-row', el).morphHTML =
      HTM`<button type="button" class="arg-pic" data-argmini="1" aria-label="${esc(nm)}: мини-лист" data-tip="Открыть мини-лист">${
        pic ? `<img src="${esc(pic)}" alt="">` : icon('character')
      }</button><span class="arg-who"><b>${esc(nm)}</b>${barsOf(t, ch).map(barHTML).join('')}</span>${ch ? setsHTML(S, ch.data) : ''}${
        ch && handItems(S, ch.data).length
          ? `<button type="button" class="x arg-ed${open === 'sets' ? ' on' : ''}" data-argopen="sets" aria-label="Собрать наборы оружия" aria-expanded="${open === 'sets'}">${icon('u-edit')}</button>`
          : ''
      }${atk ? `<span class="arg-atk">${atk}</span>` : ''}<span class="arg-gr" role="group" aria-label="Действия">${G.map(
        ([k, n1, ic, tip]) =>
          `<button type="button" class="arg-g${open === k ? ' on' : ''}" data-argopen="${k}" aria-expanded="${open === k}" aria-label="${esc(n1)}"${mini || tip ? ` data-tip="${esc([mini ? n1 : '', tip || ''].filter(Boolean).join('. '))}"` : ''}>${tbIcon(ic, ic)}<span>${esc(n1)}</span></button>`
      ).join('')}${
        phone() && TS.ui.hot !== false
          ? `<button type="button" class="arg-g${cfg.cells ? ' on' : ''}" data-argcells="1" aria-expanded="${!!cfg.cells}" aria-label="Ячейки 1–0"><b>1–0</b></button>`
          : ''
      }</span>${moveHTML(t)}${turnHTML(t)}<span class="arg-ctl"><button type="button" class="x" data-argx="1" aria-label="Закрыть боевую панель" data-tip="Закрыть. Вернуть — кнопкой в верхней строке стола">${icon(
        'close'
      )}</button><button type="button" class="x" data-argsize="1" aria-label="${mini ? 'Обычный вид' : 'Компактный вид'}" data-tip="${mini ? 'Обычный вид' : 'Компактный вид'}">${icon(
        mini ? 'u-chevron-up' : 'u-chevron-down'
      )}</button></span>`;
    el.hidden = false;
    cells(true);
    done = n;
    place();
  }
  function hide() {
    seq++;
    done = seq;
    rings(null);
    if (el) el.hidden = true;
    cells(false);
    open = '';
    Dock.soon();
  }
  // место считает общая раскладка нижних блоков (table-dock.js); здесь — только высота раскрытой группы
  function place() {
    if (!el || el.hidden) return;
    const host = TS.root && $('.tb-c', TS.root);
    if (!host) return;
    // узкая карта: без атак в строке (они в своей группе), совсем узкая — в два ряда без подписей
    const w = host.clientWidth;
    el.classList.toggle('tight', w < 1080);
    el.classList.toggle('two', w < 700);
    const foot = $('.arg-row', el).getBoundingClientRect().top;
    $('.arg-pop', el).style.maxHeight =
      Math.max(120, Math.round(Math.min(foot - host.getBoundingClientRect().top - 60, innerHeight * 0.45))) + 'px';
    Dock.soon();
  }
  // ---------- дальность под курсором ----------
  function rings(i) {
    const old = document.querySelector('.arg-rng');
    if (old) old.remove();
    const t = i == null ? null : tok(),
      ch = chOf(t),
      E = ch && T.engOf(t),
      S = ch && G$.Sys.now(ch.system);
    if (!E || !S || document.querySelector('.d3-on')) return;
    let R = [];
    try {
      const a = E.strikeList(S, ch.data)[i];
      R = a ? reachOf(S, ch.data, a) : [];
    } catch (e) {
      console.warn('боевая панель: дальность', e);
    }
    if (!R.length) return;
    const cv = TS.cv.getBoundingClientRect(),
      [cx, cy] = T.tc(t),
      v = TS.view,
      cell = T.cell(),
      u = Number(TS.sc.grid.unit) || 1,
      un = esc(TS.sc.grid.unitName || ''),
      x = cx * v.s + v.x,
      y = cy * v.s + v.y,
      sg = document.createElement('div');
    sg.className = 'arg-rng';
    sg.style.cssText = `left:${cv.left}px;top:${cv.top}px;width:${cv.width}px;height:${cv.height}px`;
    sg.innerHTML = `<svg width="100%" height="100%" aria-hidden="true">${R.map((r, j) => {
      const rr = ((t.size || 1) / 2 + r / u) * cell * v.s;
      return `<circle cx="${x}" cy="${y}" r="${rr}" class="r${j}"/><text x="${x}" y="${Math.max(16, y - rr - 4)}">${num(r)} ${un}</text>`;
    }).join('')}</svg>`;
    document.body.appendChild(sg);
  }
  // ---------- нажатия ----------
  // действие стола — от токена панели: на время разбора он выбран (как у мини-листа)
  async function run(fn) {
    const t = tok(),
      keep = TS.sel;
    if (!t) return;
    TS.sel = t;
    try {
      await fn();
    } finally {
      TS.sel = keep && TS.sc.tokens.includes(keep) ? keep : keep ? null : keep;
    }
  }
  const toggleOpen = k => {
    open = open === k ? '' : k;
    render();
  };
  async function onClick(e) {
    const b = e.target.closest('button');
    // ячейки 1–0 разбирают свои нажатия сами
    if (!b || b.closest('.arg-hot')) return;
    const d = b.dataset,
      t = tok(),
      ch = chOf(t);
    if (d.argx) return setShow('off', true);
    if (d.argsize) {
      sv({ mini: !cfg.mini });
      return render();
    }
    if (d.argcells) {
      sv({ cells: !cfg.cells });
      return render();
    }
    if (d.argopen) return toggleOpen(d.argopen);
    if (!t) return;
    if (d.argmini) return T.mini && T.mini.open(t);
    if (d.argset !== undefined) {
      const S = await api.sysGet(ch.system),
        i = Number(d.argset);
      if (!useSet(S, ch.data, i)) {
        open = 'sets';
        return render();
      }
      await Chars.commit(ch, 'wset');
      toast(`${ch.name || 'Персонаж'}: в руках набор ${ROMAN[i]}`);
      return render();
    }
    if (d.argrec !== undefined && ch) {
      const x = Recent.get(ch.id, Number(d.argrec));
      return x && x.spec && G$.Hotbar.run({ kind: 'roll', spec: x.spec, charId: ch.id }, e.shiftKey);
    }
    if (d.argman !== undefined) {
      G$.ManPick.set('t:' + t.id, d.argman);
      open = '';
      return render();
    }
    if (e.target.closest('.mns-tbl') || d.tcnext || d.tcroll) {
      await run(() => T.onClick(e));
      return refresh();
    }
    if (ch && G$.Quick) {
      G$.Quick.embClick(ch.id, e);
      setTimeout(refresh, 0);
    }
  }
  async function onChange(e) {
    const d = e.target.dataset,
      ch = chOf(tok());
    if (d.argmark && ch) {
      const [i, id] = d.argmark.split('|');
      markSet(await api.sysGet(ch.system), ch.data, Number(i), id, e.target.checked);
      await Chars.commit(ch, 'wset');
      return render();
    }
    if (d.qwloc && ch) {
      G$.Quick.embLoc(ch.id, e.target.value);
      return render();
    }
    if (e.target.closest('.mns-tbl')) run(() => T.onField(e, true)).then(refresh);
  }
  function build() {
    el = document.createElement('section');
    el.className = 'tb-arg';
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', 'Боевая панель');
    el.innerHTML = '<div class="arg-pop" hidden></div><div class="arg-row"></div><div class="arg-hot" hidden></div>';
    document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('input', e => e.target.closest('.mns-tbl') && run(() => T.onField(e, false)));
    const row = e => e.target.closest && e.target.closest('.arg-a, .arg-pop .qw-arow');
    const idx = r =>
      r.dataset.argrow !== undefined ? Number(r.dataset.argrow) : [...r.parentElement.querySelectorAll('.qw-arow')].indexOf(r);
    el.addEventListener('pointerover', e => rings(row(e) ? idx(row(e)) : null));
    el.addEventListener('pointerleave', () => rings(null));
    el.addEventListener('focusin', e => rings(row(e) ? idx(row(e)) : null));
    el.addEventListener('focusout', () => rings(null));
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(place);
      ro.observe(el);
    }
  }
  function refresh() {
    if (rq) return;
    rq = requestAnimationFrame(() => {
      rq = 0;
      const a = document.activeElement;
      // поле, в котором набирают, не перерисовывается под руками
      if (el && a && el.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox') return;
      render();
    });
  }
  function setShow(v, tell) {
    sv({ show: v });
    render();
    document.querySelectorAll('[data-targon]').forEach(b => b.classList.toggle('on', visible()));
    if (tell && v === 'off') toast('Боевая панель закрыта. Вернуть — кнопка «Боевая панель» в верхней строке стола');
  }
  const toggle = () => setShow(visible() ? 'off' : 'on');
  escLayer(
    () => (el && !el.hidden && open ? $('.arg-pop', el) : null),
    () => {
      open = '';
      render();
    },
    { stop: true }
  );
  document.addEventListener('pointerdown', e => {
    // щелчок по карте закрывает раскрытую группу
    if (open && TS.cv && e.target === TS.cv) toggleOpen(open);
  });
  for (const k of ['char', 'recent', 'turnStart', 'turnEnd', 'sceneEnter', 'combatEnd']) bus.on(k, () => void refresh());
  bus.on('table-side', () => void refresh());
  addEventListener('resize', refresh);
  // ушли со стола — панели нет
  new MutationObserver(refresh).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  Act.add('argon', {
    name: 'Боевая панель',
    kind: 'Стол',
    when: () => !!(TS.root && TS.root.isConnected && !(TS.player && !TS.netp)),
    run: toggle,
  });
  return {
    refresh,
    toggle,
    visible,
    show,
    setShow,
    place,
    settings: () =>
      `<label class="f" data-tip="Портрет, наборы оружия, атаки, магия, вещи, путь за ход">Боевая панель<select data-targshow="1">${SHOW.map(
        ([k, n]) => `<option value="${k}"${show() === k ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>`,
    get busy() {
      return !!rq || done !== seq;
    },
  };
}
export { makeArgon, handItems, useSet, markSet, setsOf, reachOf };
