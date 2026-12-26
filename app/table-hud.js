import { TS, combatOrder, netMine, scr } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, $, esc, icon, toast } from './util.js';
import { Conds } from './conds.js';
import { trRec, trTip } from './tr-view.js';
import { MAN, manText } from './combat.js';
import { tbIcon } from './table-pop.js';
import { combatSide } from './token-side.js';
import { Chars } from './data-io.js';
import { gurpsy } from './sys-ui.js';
// Стол: круговое меню токена (правый щелчок), как HUD токена в Foundry.
// Слева — высота над полом (▲ ▼), передний и задний план, настройки токена; сверху — вторая полоска (ЕУ, мана), снизу — хиты;
// справа — спрятать от игроков, состояния и эффекты, маневр GURPS, цель, в бой и из боя, прочие действия.
// Esc или щелчок мимо закрывает меню. VTT Workshop © Sardor Isakhodjaev
// запасные значки, пока маски не загружены
const FB = { 'u-to-combat': 'u-initiative', 'u-settings': 'settings', 'u-elevation': 'u-arrow-up' };
function makeHud(T) {
  const { chars } = TS;
  let cur = null,
    pal = '';
  const unit = () => (TS.sc && TS.sc.grid && TS.sc.grid.unitName) || '';
  const step = () => Number((TS.sc && TS.sc.grid && TS.sc.grid.unit) || 1) || 1;
  const charOf = t => t.charId && chars[t.charId];
  const holder = t => (charOf(t) ? charOf(t).data : t);
  const eng = t => Conds.eng(charOf(t) ? charOf(t).system : TS.sc.csys);
  const gurps = t => {
    const ch = charOf(t);
    return ch ? gurpsy(ch.system) : gurpsy(TS.sc.csys);
  };
  // две полоски: снизу — хиты, сверху — вторая (ЕУ GURPS, мана FoM2, синяя полоска статиста; у D&D и PF2e — КД для справки)
  function bars(t) {
    const ch = charOf(t);
    if (!ch) {
      const hpN = G$.Sys && G$.Sys.engineOf(TS.sc.csys) === 'gurps4' ? 'Хиты (ЕЖ)' : 'Хиты',
        hp = t.hp && t.hp.max ? { v: Number(t.hp.v) || 0, max: t.hp.max, n: hpN, k: 'hp' } : { v: '', max: '', n: hpN, k: 'hp' },
        b2 = t.b2 && t.b2.max ? { v: Number(t.b2.v) || 0, max: t.b2.max, n: 'Синяя', k: 'b2' } : null;
      return [hp, b2];
    }
    const B = (G$.Sys && G$.Sys.bars(ch, () => place())) || [],
      sys = ch.system;
    const hp = B[0]
      ? {
          v: B[0].v,
          max: B[0].max,
          n: sys === 'fom2' ? 'Стресс' : sys === 'pf2e' ? 'ОЗ' : gurpsy(sys) ? 'ЕЖ' : 'Хиты',
          k: 'hp',
        }
      : null;
    let b2 = null;
    // GURPS и АвПП: вторая полоска — ЕУ или один из запасов сил (мана, Ярость…); выбор у токена (t.b2k), кнопка-название переключает
    const opts = gurpsy(sys) ? B.slice(1).filter(x => x && x.k) : [],
      pick = opts.find(x => x.k === t.b2k) || opts[0];
    if (opts.length && pick) b2 = { v: pick.v, max: pick.max, n: pick.n, k: pick.k, cyc: opts.length > 1, col: pick.color };
    else if (B[1]) b2 = { v: B[1].v, max: B[1].max, n: sys === 'fom2' ? 'Мана' : 'ЕУ', k: sys === 'fom2' ? 'mana' : 'fp' };
    if (b2) void 0;
    else {
      const E = T.engOf(t),
        S = G$.Sys.now(sys);
      const d = E && E.defOf && S ? (() => { try { return E.defOf(S, ch.data); } catch (e) { return null; } })() : null; // prettier-ignore
      if (d && d.ac != null) b2 = { v: d.ac, n: 'КД', k: 'ac', ro: true };
    }
    return [hp, b2];
  }
  // новое значение полоски: «12» — столько, «+3» и «−2» — на столько больше или меньше
  const parseVal = (s, curV) => {
    const v = String(s).trim().replace('−', '-');
    if (!v) return null;
    if (/^[+-]\d+$/.test(v)) return (Number(curV) || 0) + Number(v);
    return /^\d+$/.test(v) ? Number(v) : null;
  };
  function setBar(t, k, raw) {
    const [hp, b2] = bars(t),
      b = k === 'hp' ? hp : b2;
    if (!b) return;
    const v = parseVal(raw, b.v);
    if (v == null) return draw();
    const ch = charOf(t);
    if (!ch) {
      const o = (t[k] = t[k] || { v: 0, max: 0 });
      if (!o.max) o.max = v;
      o.v = Math.max(0, Math.min(o.max, v));
      if (k === 'hp') T.multi.autoDown();
      T.save();
      T.panel();
      return draw();
    }
    const d = v - (Number(b.v) || 0);
    if (!d) return draw();
    if (ch.system === 'fom2') T.resCharTrack(ch, k === 'hp' ? 'phys' : 'mana', -d);
    else if (k === 'fp') {
      ch.data.fpLost = Math.max(0, (Number(ch.data.fpLost) || 0) - d);
      Chars.save(ch);
    } else if (String(k).startsWith('res:')) {
      // запас сил — свой счетчик персонажа, ЕУ не трогаем
      const r = (ch.data.res || []).find(x => x.name === String(k).slice(4));
      if (r) {
        r.v = Math.max(0, Math.min(Number(r.max) || Infinity, (Number(r.v) || 0) + d));
        Chars.save(ch);
      }
    } else T.hpTok(t, d, true);
    T.push();
    T.panel();
    draw();
  }
  // ---------- разметка ----------
  function html(t) {
    const [hp, b2] = bars(t),
      C = TS.sc.combat,
      inC = C.on && C.list.some(x => x.tid === t.id),
      tg = (TS.tgts || []).includes(t.id),
      H = holder(t),
      nc = (H.conds || []).length,
      bar = (b, cls) =>
        b
          ? HTM`<label class="hud-bar ${cls}"${b.col ? ` style="--bc:${b.col}"` : ''} data-tip="${esc(b.n)}${b.ro ? ' (с листа)' : ': число, или +3 / −2'}${b.cyc ? '. Щелчок по названию — другая полоска (ЕУ, запасы)' : ''}"><small${b.cyc ? ' class="hud-cyc" data-hcyc="1"' : ''}>${esc(b.n)}</small><input data-hbar="${b.k}" value="${esc(String(b.v ?? ''))}"${b.ro ? ' readonly' : ''} inputmode="numeric" aria-label="${esc(b.n)}">${
              b.max !== undefined && b.max !== '' ? `<small class="hud-mx">/ ${esc(String(b.max))}</small>` : ''
            }</label>`
          : '',
      btn = (k, ic, title, on) =>
        `<button type="button" class="hud-b${on ? ' on' : ''}" data-hud="${k}" data-tip="${esc(title)}" aria-label="${esc(title)}">${tbIcon(ic, FB[ic])}</button>`,
      ch = charOf(t),
      canAtk = !!(ch && T.engOf(t) && T.engOf(t).strikeList);
    return HTM`<div class="hud-col hud-l">\
      <div class="hud-elev" data-tip="Высота над полом, ${esc(unit())}">${btn('up', 'u-chevron-up', 'Выше')}<label class="hud-elw">${tbIcon('u-elevation', FB['u-elevation'])}<input data-hel="1" value="${esc(String(t.elev ?? 0))}" aria-label="Высота над полом"></label>${btn('down', 'u-chevron-down', 'Ниже')}</div>\
      ${btn('front', 'u-arrow-up', 'На передний план')}${btn('back', 'u-arrow-down', 'На задний план')}${btn('cfg', 'u-settings', 'Настройки токена: имя, размер, сторона, зрение')}</div>\
      ${bar(b2, 'hud-top')}${bar(hp, 'hud-bot')}\
      <div class="hud-col hud-r">${btn('hide', t.hidden ? 'u-hide' : 'u-show', t.hidden ? 'Показать игрокам' : 'Спрятать от игроков', t.hidden)}\
      ${T.faces.list(t).length > 1 ? btn('face', 'u-refresh', 'Следующий облик. Удержать — список') : ''}\
      ${btn('conds', 'u-conditions', 'Состояния и эффекты' + (nc ? ` (${nc})` : ''), pal === 'conds')}\
      ${gurps(t) ? btn('man', 'u-maneuver', 'Маневр GURPS' + (t.man && MAN[t.man] ? ': ' + MAN[t.man][0] : ''), pal === 'man') : ''}\
      ${btn('target', 'u-target', tg ? 'Снять цель' : 'Сделать целью атаки', tg)}\
      ${canAtk ? btn('atk', 'u-attack', 'Атака по цели: выбрать цель и ударить') : ''}\
      ${btn('combat', 'u-to-combat', inC ? 'Убрать из боя' : 'Добавить в бой', inC)}\
      ${btn('more', 'u-more', 'Еще: окно персонажа, метка, закрепить, копировать, убрать', pal === 'more')}</div>${palHTML(t)}`;
  }
  function palHTML(t) {
    if (pal === 'conds') {
      const H = holder(t),
        L = Conds.listWith(eng(t), H);
      return HTM`<div class="hud-pal hud-cnd" role="group" aria-label="Состояния">${L.map(c => {
        const on = (H.conds || []).find(x => x.id === c.id),
          // D&D и PF2e: текст книги из перевода (tr-view.js), иначе свое описание
          r = trRec(eng(t), 'conditions', c.id),
          ds = (r && r.ruDesc && trTip(r)) || c.desc;
        return `<button type="button" class="hud-c${on ? ' on' : ''}" data-hcnd="${esc(c.id)}" data-tip="${esc(c.name + (ds ? ' — ' + ds : ''))}" aria-pressed="${!!on}" style="--cc:${esc(c.color)}">${G$.Conds.symHtml(c)}<small>${esc(c.name)}</small>${on && on.n ? `<i>${on.n}</i>` : ''}</button>`;
      }).join('')}</div>`;
    }
    if (pal === 'man')
      return HTM`<div class="hud-pal hud-man" role="group" aria-label="Маневр">${Object.entries(MAN)
        .filter(([k]) => k)
        .map(
          ([k, m]) =>
            `<button type="button" class="hud-m${t.man === k ? ' on' : ''}" data-hman="${k}" data-tip="${esc(manText(k) || m[0])}">${esc(m[0])}</button>`
        )
        .join('')}<button type="button" class="hud-m" data-hman="">— без маневра —</button></div>`;
    if (pal === 'more') {
      const ch = charOf(t),
        F = T.floors();
      return HTM`<div class="hud-pal hud-more">${ch ? `<button type="button" data-hmore="quick">${icon('u-quick-sheet')}Окно персонажа</button><button type="button" data-hmore="sheet">${icon('sheet')}Полный лист</button>` : ''}\
        <button type="button" data-hmore="ping">${icon('u-ping')}Метка сюда и экраны игроков</button>\
        <button type="button" data-hmore="emo">${icon('u-chat')}Эмодзи над токеном</button>\
        <button type="button" data-hmore="summon">${icon('u-summon')}Призвать…</button>\
        <button type="button" data-hmore="morph">${icon('u-refresh')}${t.was ? 'Вернуть облик' : 'Превратить…'}</button>\
        <button type="button" data-hmore="lock">${icon(t.locked ? 'u-unlock' : 'u-lock')}${t.locked ? 'Открепить' : 'Закрепить на месте'}</button>\
        <button type="button" data-hmore="party">${icon('u-party')}Собрать партию сюда</button>${
          F.length > 1
            ? `${T.floorNext(1) ? `<button type="button" data-hmore="up">${icon('u-arrow-up')}На этаж выше</button>` : ''}${T.floorNext(-1) ? `<button type="button" data-hmore="down">${icon('u-arrow-down')}На этаж ниже</button>` : ''}`
            : ''
        }\
        <button type="button" data-hmore="dup">${icon('copy')}Копировать</button>\
        <button type="button" data-hmore="del" class="bad">${icon('delete')}Убрать со сцены</button></div>`;
    }
    return '';
  }
  // ---------- место на экране ----------
  // меню целиком на экране: квадрат у токена, колонки по бокам и полоски сверху и снизу (с полем 8 px)
  function hudBox(el) {
    const R = [el, ...el.querySelectorAll('.hud-col, .hud-bar')].map(x => x.getBoundingClientRect()).filter(r => r.width || r.height);
    return {
      left: Math.min(...R.map(r => r.left)) - 8,
      right: Math.max(...R.map(r => r.right)) + 8,
      top: Math.min(...R.map(r => r.top)) - 8,
      bottom: Math.max(...R.map(r => r.bottom)) + 8,
    };
  }
  function place() {
    const el = TS.root && $('.tb-hud', TS.root);
    if (!el || !cur) return;
    if (!TS.sc.tokens.includes(cur)) return close();
    const r = TS.cv.getBoundingClientRect(),
      c = TS.root.querySelector('.tb-c').getBoundingClientRect(),
      s = (Number(cur.size) || 1) * T.cell() * TS.view.s,
      // мелкий токен (карта отдалена): меню не меньше 96 px, по центру токена — кнопки не наезжают друг на друга
      w = Math.max(96, Math.round(s)),
      hc = ((Number(cur.size) || 1) * T.cell()) / 2,
      q = scr(cur.x + hc, cur.y + hc, hc),
      x = r.left - c.left + q[0] - w / 2,
      y = r.top - c.top + q[1] - w / 2;
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    el.style.width = el.style.height = w + 'px';
    el.classList.toggle('small', s < w - 1);
    // левая колонка (высота, план, настройки) не ложится на колонку инструментов и подменю слева: тогда она справа, за правой колонкой
    const L = el.querySelector('.hud-l'),
      lw = L ? L.offsetWidth + 10 : 54,
      busy = [...TS.root.querySelectorAll('.tb-rail, .tb-sub')]
        .map(q => q.getBoundingClientRect())
        .filter(q => q.width && q.height)
        .reduce((m, q) => Math.max(m, q.right - c.left), 0);
    el.classList.toggle('lin', x - lw < busy + 4);
    // мини-лист у токена: если меню ложится на окно, окно отходит в сторону (место после перетаскивания не запоминается)
    const M = G$.MiniSheet;
    if (M && M.avoid) M.avoid(hudBox(el), cur);
    // палитра (состояния, маневры, еще) не выходит за край карты: у правого края — слева от меню, по высоте — в пределах карты
    const P = el.querySelector('.hud-pal');
    if (!P) return;
    el.classList.toggle('flip', x + w + 60 + P.offsetWidth + (el.classList.contains('lin') ? lw : 0) > c.width);
    const ph = P.offsetHeight,
      top = y + w / 2 - ph / 2,
      fix = Math.min(0, c.height - 8 - (top + ph)) + Math.max(0, 8 - top);
    P.style.marginTop = Math.round(fix) + 'px';
  }
  // числа в полосках ЕЖ и ЕУ — актуальные: любое изменение (урон, лечение, трата, предмет, правка листа, сеть) подтягивается без перерисовки меню
  function sync() {
    const el = TS.root && $('.tb-hud', TS.root);
    if (!el || !cur || !TS.sc.tokens.includes(cur)) return;
    const a = document.activeElement,
      [hp, b2] = bars(cur);
    el.querySelectorAll('.hud-bar').forEach(L => {
      const b = L.classList.contains('hud-top') ? b2 : hp,
        inp = L.querySelector('input');
      if (!b || !inp || inp === a) return;
      const v = String(b.v == null ? '' : b.v);
      if (inp.value !== v) inp.value = v;
      const sm = L.querySelector('.hud-mx');
      if (sm && b.max !== undefined && b.max !== '') sm.textContent = '/ ' + b.max;
    });
  }
  function draw() {
    const el = TS.root && $('.tb-hud', TS.root);
    if (!el || !cur) return;
    // поле, в котором набирают, не перерисовывается
    const a = document.activeElement;
    if (a && el.contains(a) && a.tagName === 'INPUT') return place();
    // после действия стол зовет draw несколько раз подряд (панель, шина, само действие): разметка, не изменившаяся с прошлого раза,
    // не пересоздается, чтобы значки и цифры меню не мигали
    const h = html(cur);
    if (el._h !== h) {
      el._h = h;
      el.innerHTML = h;
    }
    place();
  }
  let syncT = 0;
  function open(t) {
    close();
    if (!t || TS.player) return;
    cur = t;
    pal = '';
    const el = document.createElement('div');
    el.className = 'tb-hud';
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', 'Меню токена: ' + (t.name || 'токен'));
    TS.root.querySelector('.tb-c').appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        // уход из поля сам вызывает change: значение применяется один раз
        e.target.blur();
      }
    });
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('contextmenu', e => e.preventDefault());
    draw();
    clearInterval(syncT);
    syncT = setInterval(sync, 250);
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  }
  const off = e => {
    const el = TS.root && $('.tb-hud', TS.root);
    if (el && el.contains(e.target)) return;
    close();
  };
  function close() {
    clearInterval(syncT);
    document.removeEventListener('pointerdown', off, true);
    const el = TS.root && $('.tb-hud', TS.root);
    if (el) el.remove();
    cur = null;
    pal = '';
  }
  const done = (redraw = true) => {
    TS.dirtyVis = true;
    T.save();
    T.panel();
    T.draw();
    if (redraw) draw();
  };
  // ---------- действия ----------
  function toggleCombat(t) {
    const C = TS.sc.combat;
    if (!C.on) {
      // бой начинается с этого токена: остальных добавляют так же или кнопкой «Добавить выбранных» во вкладке «Бой»
      C.on = true;
      C.round = 1;
      C.active = null;
      C.mode = T.defaultMode();
      C.list = [];
    }
    const i = C.list.findIndex(x => x.tid === t.id);
    if (i >= 0) {
      C.list.splice(i, 1);
      if (C.active === t.id) C.active = null;
      toast(`${t.name || 'Токен'}: из боя`);
    } else {
      C.list.push({ tid: t.id, side: combatSide(t), acted: false });
      toast(`${t.name || 'Токен'}: в бою (участников ${combatOrder().length})`);
    }
  }
  async function onClick(e) {
    // название второй полоски: следующая по кругу (ЕУ → запасы сил)
    const cyc = e.target.closest('[data-hcyc]');
    if (cyc && cur) {
      e.preventDefault();
      const ch = charOf(cur),
        S = ch && G$.Sys && G$.Sys.now(ch.system),
        E = S && G$.Sys.eng(S),
        L = ((E && E.bars && E.bars(S, ch.data)) || []).slice(1).filter(x => x && x.k),
        i = L.findIndex(x => x.k === (cur.b2k || L[0].k));
      cur.b2k = L[(i + 1) % L.length].k;
      T.save();
      return draw();
    }
    const b = e.target.closest('button');
    if (!b || !cur) return;
    const t = cur,
      k = b.dataset.hud;
    if (k === 'up' || k === 'down') {
      t.elev = Math.round(((Number(t.elev) || 0) + (k === 'up' ? step() : -step())) * 100) / 100;
      if (!t.elev) delete t.elev;
      return done();
    }
    if (k === 'front') TS.sc.tokens = [...TS.sc.tokens.filter(q => q !== t), t];
    if (k === 'back') TS.sc.tokens = [t, ...TS.sc.tokens.filter(q => q !== t)];
    if (k === 'front' || k === 'back') return done();
    // настройки токена — окном «Настройки токена» (token-cfg.js), атака по цели — компактным окном у токена
    if (k === 'cfg' || k === 'atk') {
      const r = T.menus.tokRect(t);
      close();
      return k === 'cfg' ? T.tokCfg.open(t) : T.menus.attack(t, r);
    }
    if (k === 'hide') {
      t.hidden = !t.hidden;
      return done();
    }
    if (k === 'face') {
      if (!T.faces.held()) T.faces.next(t);
      return draw();
    }
    if (k === 'target') {
      T.multi.target(t, true);
      return draw();
    }
    if (k === 'combat') {
      toggleCombat(t);
      return done();
    }
    if (k === 'conds' || k === 'man' || k === 'more') {
      pal = pal === k ? '' : k;
      return draw();
    }
    // игрок: состояния и маневр — только у своего токена; чужим их ставит ведущий
    if ((b.dataset.hcnd || b.dataset.hman !== undefined) && TS.netp && !netMine(t)) return toast('Это делает ведущий');
    if (b.dataset.hcnd) {
      const H = holder(t),
        id = b.dataset.hcnd;
      if (Conds.has(H, id)) Conds.remove(H, id);
      else Conds.add(eng(t), H, id);
      const ch = charOf(t);
      if (ch) await Chars.save(ch, 'hud', 'commit');
      T.push();
      return done();
    }
    if (b.dataset.hman !== undefined) {
      const v = b.dataset.hman;
      if (v) t.man = v;
      else delete t.man;
      if (v && manText(v)) toast(`${t.name || 'Токен'}: ${MAN[v][0]} — ${manText(v)}`);
      pal = '';
      return done();
    }
    const m = b.dataset.hmore;
    if (!m) return;
    if (m === 'quick') {
      close();
      return G$.Quick.win(t.charId);
    }
    if (m === 'sheet') {
      close();
      // лист из меню токена — вкладкой в фоне, стол остается
      if (G$.Tabs && G$.Tabs.openBg) {
        if (G$.flushAll) await G$.flushAll({ final: false });
        return G$.Tabs.openBg({ view: 'char', charId: t.charId, tab: 'sheet' });
      }
      return G$.go('char', { charId: t.charId, tab: 'sheet', char: null });
    }
    // остальное — те же действия, что у короткого меню токена
    close();
    return T.tokAct(t, m);
  }
  function onChange(e) {
    const i = e.target;
    if (!cur || i.tagName !== 'INPUT') return;
    if (i.dataset.hel) {
      const v = Number(String(i.value).replace(',', '.'));
      if (!Number.isFinite(v)) return draw();
      if (v) cur.elev = v;
      else delete cur.elev;
      i.blur();
      return done();
    }
    if (i.dataset.hbar && !i.readOnly) {
      const k = i.dataset.hbar,
        v = i.value;
      i.blur();
      setBar(cur, k, v);
    }
  }
  return { open, close, place, draw, sync, hudBox, get cur() { return cur; } }; // prettier-ignore
}
export { makeHud };
