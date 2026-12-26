import { TS, dropToken, layRow } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, clone, esc, icon, toast, uid, askOk } from './util.js';
import { Conds } from './conds.js';
import { combatSide, charSide } from './token-side.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
import { TableStore } from './table-store.js';
import { makeTargets } from './table-targets.js';
import { makePatrol } from './table-patrol.js';
import { makeBlood } from './table-blood.js';
// Стол: несколько выбранных токенов (рамка мышью, Shift+щелчок) и действия над группой; статисты — сразу несколько,
// значения по умолчанию сцены, заготовки статистов; цели атаки по клавише T; «Повержен автоматически».
// T — доступ к состоянию и функциям стола.
function makeMulti(T) {
  const chars = TS.chars;
  TS.multi = TS.multi || [];
  TS.tgts = TS.tgts || [];
  T.targets = makeTargets(T);
  T.patrol = makePatrol(T);
  T.blood = makeBlood(T);
  // ---------- имена и заготовки ----------
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // имя с номером: следующий после самого большого номера на сцене (удаленные и токен партии нумерацию не сбивают)
  // always — номер и у первого («Статист 1»); иначе первый без номера, дальше «Орк 2», «Орк 3»
  function nextName(base, always = true) {
    base = String(base || 'Статист').trim() || 'Статист';
    const re = new RegExp('^' + reEsc(base) + '(?: (\\d+))?$');
    let max = 0,
      any = false;
    for (const t of TS.sc.tokens) {
      const m = re.exec(t.name || '');
      if (!m) continue;
      any = true;
      max = Math.max(max, m[1] ? Number(m[1]) : 1);
    }
    if (!any && !always) return base;
    return base + ' ' + (max + 1);
  }
  // имя без номера на конце: «Орк 3» → «Орк»
  const baseName = n => String(n || '').replace(/\s+\d+$/, '') || 'Статист';
  // какой системой считать статистов сцены: «Состояния статистов» или системы персонажей на сцене
  function sceneKind(sc = TS.sc) {
    const S = new Set([sc.csys || '', ...sc.tokens.map(t => (t.charId && chars[t.charId] ? chars[t.charId].system : '')).filter(Boolean)]);
    if ([...S].some(gurpsy)) return 'gurps';
    if (S.has('dnd2024') || S.has('pf2e')) return 'd20';
    if (S.has('fom2')) return 'fate';
    return '';
  }
  // поле защиты статиста по системе: GURPS — уклонение, D&D и PF2e — КД, FoM2 — навык защиты
  const DEF = { gurps: ['def', 'Уклонение'], d20: ['ac', 'КД'], fate: ['fdef', 'Защита (навык)'], '': ['def', 'Защита'] };
  const ARM = { gurps: ['dr', 'СП'], fate: ['farm', 'Броня, пунктов'] };
  // новый статист по значениям сцены
  function mookBase() {
    const D = TS.sc.mookDef || {},
      K = sceneKind(),
      hp = Number(D.hp) || 3,
      o = { hp: { v: hp, max: hp }, vision: { dark: 0 }, light: { dim: 0 } };
    if (D.def !== undefined && D.def !== '') o[DEF[K][0]] = Number(D.def) || 0;
    if (ARM[K] && D.dr !== undefined && D.dr !== '') o[ARM[K][0]] = Number(D.dr) || 0;
    return o;
  }
  // поля статиста, которые уходят в заготовку
  const KEEP = [
    'size',
    'img',
    'color',
    'side',
    'vision',
    'light',
    'def',
    'par',
    'blk',
    'dr',
    'ac',
    'fdef',
    'farm',
    'sm',
    'st',
    'ht',
    'dxv',
    'fskill',
    'flex',
    'tol',
    'hard',
    'vuln',
    'auras',
    'h',
    'b2',
    'b3',
    // стойкость цели: теги (нежить, демон… — по ним АвПП считает слабость к школам), D&D иммунитет/сопротивление/уязвимость, PF2e слабость и сопротивление
    'tags',
    'dmul',
    'pfweak',
    'pfres',
  ];
  // заготовки врагов — свои у каждой кампании (table-store.js): список открытой кампании стола
  TS.mooks = TS.mooks || [];
  let mCamp = null;
  const campNow = () => (TS.store && TS.store.camp) || '';
  const mookSave = () => TableStore.mooksSet(mCamp === null ? campNow() : mCamp, TS.mooks);
  // заготовки поменялись снаружи (конструктор врагов) или открыта другая кампания: перечитать
  const reloadMooks = () => {
    const c = (mCamp = campNow());
    return TableStore.mooksGet(c)
      .then(v => {
        if (c !== mCamp) return;
        TS.mooks = v;
        if (TS.root && TS.root.isConnected && !TS.player) T.panel();
      })
      .catch(() => {});
  };
  // стол открыт или сменилась кампания (TableStore.switchCamp)
  document.addEventListener('table-camp', () => {
    if (!TS.netp && !TS.player && campNow() !== mCamp) reloadMooks();
  });
  // первое открытие стола без смены кампании (сцена уже этой кампании) события не дает — прочитать сразу
  setTimeout(() => {
    if (mCamp === null && !TS.netp && !TS.player) reloadMooks();
  });
  function saveMook(t) {
    if (!t || t.charId || t.party) return toast('Заготовкой сохраняется статист', 'bad');
    const tok = {};
    for (const k of KEEP) if (t[k] !== undefined && t[k] !== '') tok[k] = clone(t[k]);
    if (t.hp && t.hp.max) tok.hp = { v: t.hp.max, max: t.hp.max };
    const name = baseName(t.name),
      have = TS.mooks.find(m => m.name === name);
    if (have) have.tok = tok;
    else TS.mooks.push({ id: uid(), name, tok });
    mookSave();
    T.panel();
    toast(`Заготовка «${name}» ${have ? 'обновлена' : 'сохранена'}: она в «Добавить на сцену»`);
  }
  // найти заготовку по имени (без регистра; допускается начало названия)
  function findMook(name) {
    const q = String(name || '')
      .trim()
      .toLowerCase();
    if (!q) return null;
    const L = TS.mooks || [];
    return L.find(m => String(m.name).toLowerCase() === q) || L.find(m => String(m.name).toLowerCase().startsWith(q)) || null;
  }
  // обновить защиты и стойкость статиста из его заготовки (хиты и состояния не трогаются); возвращает число обновленных полей
  function syncMook(t) {
    const m = t && (TS.mooks || []).find(x => x.id === t.from);
    if (!m) return -1;
    let n = 0;
    for (const k of KEEP) {
      if (k === 'hp' || k === 'img' || k === 'color') continue;
      const v = m.tok[k];
      if (v === undefined || v === '') {
        if (t[k] !== undefined && ['def', 'par', 'blk', 'dr', 'ac', 'vuln', 'tags', 'dmul', 'pfweak', 'pfres'].includes(k)) {
          delete t[k];
          n++;
        }
      } else if (JSON.stringify(t[k]) !== JSON.stringify(v)) {
        t[k] = clone(v);
        n++;
      }
    }
    return n;
  }
  function dropMook(id) {
    TS.mooks = TS.mooks.filter(m => m.id !== id);
    mookSave();
    T.panel();
  }
  // n статистов (по значениям сцены или из заготовки) у точки at (мир) или в центре видимой части карты
  function addMooks(n, at, mook) {
    n = Math.max(1, Math.min(50, Number(n) || 1));
    const made = [];
    for (let i = 0; i < n; i++) {
      const o = mook ? clone(mook.tok) : mookBase();
      // токен помнит, из какой заготовки он сделан: «Обновить из заготовки» пересчитывает его защиты и стойкость
      if (mook) o.from = mook.id;
      o.name = mook ? nextName(mook.name, false) : nextName((TS.sc.mookDef || {}).name || 'Статист');
      made.push(T.addToken(o, at, i < n - 1));
    }
    if (made.length > 1) {
      TS.multi = made;
      TS.sel = made[0];
    }
    T.panel();
    T.draw();
    return made;
  }
  // брошено из «Добавить на сцену» на карту
  async function dropAdd(cid, mk, x, y) {
    if (cid) {
      await T.need([cid]);
      const c = chars[cid];
      if (!c) return toast('Персонаж не найден');
      return T.addToken({ name: c.name || 'Персонаж', charId: c.id, size: Number((c.token || {}).size) || 1, ...charSide(c) }, [x, y]);
    }
    const m = TS.mooks.find(q => q.id === mk);
    if (m) addMooks(1, [x, y], m);
  }
  // ---------- выбор нескольких ----------
  const inMulti = t => TS.multi.includes(t);
  // токены, к которым применяется действие: группа или один выбранный
  const group = () => (TS.multi.length ? TS.multi.filter(t => TS.sc.tokens.includes(t)) : TS.sel ? [TS.sel] : []);
  function toggle(t) {
    if (!t) return;
    if (!TS.multi.length && TS.sel && TS.sel !== t) TS.multi = [TS.sel];
    TS.multi = inMulti(t) ? TS.multi.filter(q => q !== t) : [...TS.multi, t];
    TS.sel = TS.multi[TS.multi.length - 1] || null;
    if (TS.multi.length < 2) TS.multi = [];
  }
  // рамка: токены, чьи центры внутри
  function boxPick(a, b, add) {
    const [x1, x2] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])],
      [y1, y2] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])],
      L = TS.sc.tokens.filter(t => {
        const [cx, cy] = T.tc(t);
        return cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
      });
    const all = add ? [...new Set([...TS.multi, ...(TS.sel && !TS.multi.length ? [TS.sel] : []), ...L])] : L;
    TS.multi = all.length > 1 ? all : [];
    TS.sel = all[0] || null;
  }
  function clear() {
    TS.multi = [];
  }
  // ---------- цели атаки (клавиша T) ----------
  // T над токеном — сделать его целью (повторное T снимает), Shift+T — добавить к целям; T над пустым местом — снять все
  function target(t, add) {
    if (!t) {
      targets([]);
    } else if (add) targets(TS.tgts.includes(t.id) ? TS.tgts.filter(id => id !== t.id) : [...TS.tgts, t.id]);
    else targets(TS.tgts.length === 1 && TS.tgts[0] === t.id ? [] : [t.id]);
    const n = TS.tgts.length;
    toast(n ? `Целей: ${n}${t ? ` (${t.name || 'токен'})` : ''}` : 'Цели сняты');
  }
  // задать цели списком id (шаблон области, Alt+щелчок — table-targets.js)
  function targets(ids) {
    TS.tgts = ids;
    // выбранный атакующий сразу смотрит на первую цель: расстояние и поправки в панели — по ней
    const first = TS.tgts.map(id => TS.sc.tokens.find(q => q.id === id)).find(q => q && q !== TS.sel);
    if (TS.sel && first) TS.sel.tgt = first.id;
    // в сетевой игре цели видны всем цветом того, кто их отметил
    if (Net.has('tgts')) Net.send('tgts', T.targets.msg());
    T.panel();
    T.draw();
  }
  // ---------- «Повержен автоматически» ----------
  // хиты статиста или персонажа на нуле и ниже: «Без сознания» (или «Мертв» ниже −ЕЖ у GURPS не считается — решает ведущий),
  // боевые состояния снимаются, в бою его ход пропускается
  const COMBAT_CONDS = ['shock', 'stun', 'mstun', 'aim', 'evaluate', 'grappled', 'frightened'];
  function hpLeft(t) {
    const ch = t.charId && chars[t.charId];
    if (!ch) return t.hp && t.hp.max ? Number(t.hp.v) || 0 : null;
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.defOf || E.fate) return null;
    try {
      const d = E.defOf(S, ch.data);
      return d && d.hpMax ? d.hp : null;
    } catch (e) {
      return null;
    }
  }
  function autoDown() {
    if (!TS.sc || !TS.sc.autoDown || TS.player) return [];
    const out = [];
    for (const t of TS.sc.tokens) {
      if (t.party) continue;
      const v = hpLeft(t);
      if (v == null) continue;
      // вылечили выше нуля: снимается только то, что поставлено здесь автоматически (свое ведущего не трогается)
      if (v > 0) {
        const c0 = t.charId && chars[t.charId],
          h0 = c0 ? c0.data : t;
        if (h0.autoDown) {
          if (Conds.has(h0, h0.autoDown)) Conds.remove(h0, h0.autoDown);
          delete h0.autoDown;
          if (c0) Chars.save(c0);
          out.push(`${t.name || 'Токен'}: снова в строю`);
        }
        continue;
      }
      const ch = t.charId && chars[t.charId],
        eng = Conds.eng(ch ? ch.system : TS.sc.csys),
        h = ch ? ch.data : t,
        L = Conds.list(eng),
        down = L.find(x => x.id === 'unconscious') || L.find(x => /без сознания/i.test(x.name)) || L.find(x => x.id === 'dead');
      if (!down || Conds.has(h, down.id)) continue;
      for (const k of COMBAT_CONDS) if (Conds.has(h, k)) Conds.remove(h, k);
      Conds.add(eng, h, down.id);
      h.autoDown = down.id;
      delete t.man;
      if (ch) Chars.save(ch);
      out.push(`${t.name || 'Токен'}: ${down.name.toLowerCase()}`);
    }
    if (out.length) toast(out.join('; ').replace(/^/, out.some(x => !/снова в строю/.test(x)) ? 'Повержен: ' : ''));
    return out;
  }
  // токен выбыл из боя: хиты на нуле при «Повержен автоматически» или состояние без сознания или смерти
  function isDown(t) {
    const ch = t.charId && chars[t.charId],
      h = ch ? ch.data : t;
    if (['unconscious', 'dead', 'dying', 'down'].some(k => Conds.has(h, k))) return true;
    if (!TS.sc.autoDown) return false;
    const v = hpLeft(t);
    return v != null && v <= 0;
  }
  // умирающий персонаж D&D и PF2e ход не пропускает: в свой ход он бросает спасбросок от смерти или проверку восстановления
  function dyingActs(t) {
    const ch = t.charId && chars[t.charId];
    if (!ch || !['dnd2024', 'pf2e'].includes(ch.system)) return false;
    const d = ch.data || {};
    if (Conds.has(d, 'dead')) return false;
    if (ch.system === 'dnd2024') {
      const dd = d.death || {};
      return (Number(dd.f) || 0) < 3 && (Number(dd.s) || 0) < 3 && (hpLeft(t) ?? 1) <= 0;
    }
    return Number(d.dying) > 0;
  }
  // ---------- действия над группой ----------
  function groupHTML() {
    const G = group();
    if (G.length < 2) return '';
    const eng = Conds.eng(TS.sc.csys),
      L = Conds.list(eng);
    return HTM`<h3>Выбрано: ${G.length}</h3><p class="small muted">${G.map(t => esc(t.name || 'Токен')).join(', ')}</p>${layRow('')}\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tgm="hide">Скрыть от игроков</button>\
      <button type="button" class="btn ghost sm" data-tgm="show">Показать игрокам</button></div>\
      <div class="row gap tb-gm"><input type="number" min="1" value="${esc(String(TS.gmN || 1))}" data-tgmn="1" data-tip="Сколько" aria-label="Сколько хитов">\
      <button type="button" class="btn ghost sm" data-tgm="dmg">Урон всем</button><button type="button" class="btn ghost sm" data-tgm="heal">Лечение всем</button></div>\
      <div class="row gap tb-gm"><select data-tgmc="1" aria-label="Состояние">${L.map(
        c => `<option value="${esc(c.id)}"${TS.gmC === c.id ? ' selected' : ''}>${esc(c.name)}</option>`
      ).join('')}</select><button type="button" class="btn ghost sm" data-tgm="cond">Поставить всем</button></div>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tgm="combat">${icon('initiative')}В бой</button>\
      <button type="button" class="btn ghost sm" data-tgm="clear">Снять выделение</button>\
      <button type="button" class="btn danger sm" data-tgm="drop">${icon('delete')}Убрать со сцены</button></div>\
      <p class="small muted">Стрелки двигают всю группу на клетку (Shift — на полклетки). Тяни любой из выбранных — пойдут все.</p>`;
  }
  async function groupAct(k) {
    const G = group();
    if (!G.length) return;
    if (k === 'clear') {
      TS.multi = [];
      T.panel();
      return T.draw();
    }
    if (k === 'hide' || k === 'show') G.forEach(t => (t.hidden = k === 'hide'));
    if (k === 'dmg' || k === 'heal') {
      const n = Math.max(1, Number(TS.gmN) || 1);
      for (const t of G) T.hpTok(t, k === 'dmg' ? -n : n, true);
      toast(`${k === 'dmg' ? 'Урон' : 'Лечение'} ${n}: ${G.length} ток.`);
    }
    if (k === 'cond') {
      const e0 = Conds.eng(TS.sc.csys),
        id = TS.gmC || (Conds.list(e0)[0] || {}).id,
        nm = ((Conds.list(e0).find(x => x.id === id) || {}).name || '').toLowerCase();
      let n = 0;
      const miss = [];
      for (const t of G) {
        const ch = t.charId && chars[t.charId],
          eng = Conds.eng(ch ? ch.system : TS.sc.csys),
          h = ch ? ch.data : t,
          L = Conds.list(eng),
          // у токена другой системы — такое же состояние по id или по названию; нет такого — пропуск (не «?»)
          d = L.find(x => x.id === id) || (nm && L.find(x => String(x.name || '').toLowerCase() === nm));
        if (!d) {
          miss.push(t.name || 'токен');
          continue;
        }
        if (Conds.has(h, d.id)) continue;
        Conds.add(eng, h, d.id);
        n++;
        if (ch) await Chars.save(ch);
      }
      toast('Состояние поставлено: ' + n + (miss.length ? `. Нет такого состояния в системе: ${miss.join(', ')}` : ''));
    }
    if (k === 'combat') {
      const C = TS.sc.combat;
      if (!C.on) {
        C.on = true;
        C.round = 1;
        C.active = null;
        C.list = [];
        C.mode = T.defaultMode();
      }
      let add = 0;
      for (const t of G)
        if (!t.party && !C.list.some(x => x.tid === t.id)) {
          C.list.push({ tid: t.id, side: combatSide(t), acted: false });
          add++;
        }
      toast(add ? `В бою: +${add}` : 'Все выбранные уже в бою');
    }
    if (k === 'drop') {
      if (!(await askOk(`Убрать со сцены выбранные токены (${G.length})? Ctrl+Z вернет их.`))) return;
      G.forEach(t => dropToken(t));
      TS.multi = [];
      TS.sel = null;
    }
    TS.dirtyVis = true;
    T.save();
    T.panel();
    T.draw();
    T.push();
  }
  return {
    reloadMooks,
    nextName,
    baseName,
    sceneKind,
    DEF,
    ARM,
    mookBase,
    saveMook,
    findMook,
    syncMook,
    dropMook,
    addMooks,
    dropAdd,
    inMulti,
    group,
    toggle,
    boxPick,
    clear,
    target,
    targets,
    autoDown,
    isDown,
    dyingActs,
    groupHTML,
    groupAct,
  };
}
export { makeMulti };
