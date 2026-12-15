import { G$, bus } from './reg.js';
import { $, HTM, esc, escLayer, h, icon, sfxShare, sign, toast } from './util-base.js';
import { Ammo } from './util-ammo.js';
import { Chars, Net } from './data-io.js';
// Кубы: выражения и броски всех систем, окно броска и лоток, корзина модификаторов и постоянные эффекты, подтверждение броска
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// Кубы для всех систем: Fate 4dF, d20 (D&D, PF2e) с преимуществом и степенями успеха, 3d6 под цель (GURPS), любые выражения 2d6+3, 4d6kh3, d100.
const rollLog = [];
const Dice = { fate: null, cur: null, ladder: null };
const rnd = n => 1 + Math.floor(Math.random() * n);
// 3d6 GURPS: один бросок и проверки исхода — общие для листа, стола, чата и АвПП (Basic Set, с. 344–348).
// Кубики бросаются по одному через Math.random в том же порядке, что и прежние броски (проверки подменяют Math.random)
const roll3d6 = () => 3 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6);
// успех: 3–4 — всегда, 17–18 — всегда провал, иначе не больше цели
const ok3 = (r, tg) => r <= 4 || (r <= tg && r < 17);
// критический успех: 3–4; 5 при цели 15+; 6 при цели 16+
const crit3 = (r, tg) => r <= 4 || (r === 5 && tg >= 15) || (r === 6 && tg >= 16);
// критический провал: 18; 17 при цели до 15; провал на 10 и больше (только у неудачного броска)
const cfail3 = (r, tg) => !ok3(r, tg) && (r >= 18 || (r === 17 && tg <= 15) || r - tg >= 10);
function face(x) {
  return `<span class="face ${x > 0 ? 'p' : x < 0 ? 'm' : 'z'}">${x > 0 ? '+' : x < 0 ? '−' : '0'}</span>`;
}
const die = (v, cls = '') => `<span class="face num ${cls}">${v}</span>`;
// разбор выражения: 2d6+3, 4d6kh3, 2d20kl1, 4dF, d100 (d%), 1d8+1d6-1, (1d4)*2+(1d6)*3
function parseExpr(src) {
  const s = String(src || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[×х]/g, '*')
    .replace(/к/g, 'd')
    .replace(/д/g, 'd')
    .replace(/d%/g, 'd100');
  if (!s) throw 'пустое выражение';
  // части верхнего уровня по знакам + и −: «(1d4)*2+(1d6)*3», «2*(1d8+1)-1», «1d6*2»; у каждой своя группа и множитель
  const chunks = [];
  let depth = 0,
    st = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      if (--depth < 0) throw 'лишняя скобка';
    } else if ((ch === '+' || ch === '-') && depth === 0 && i > st) {
      chunks.push(s.slice(st, i));
      st = i;
    }
  }
  if (depth) throw 'не закрыта скобка';
  chunks.push(s.slice(st));
  if (chunks.length > 1 || /[()*]/.test(s)) {
    const out = [];
    for (const c0 of chunks) {
      const neg = c0[0] === '-',
        c = c0.replace(/^[+-]/, '');
      const gm = c.match(/^\((.+)\)(?:\*(\d+))?$/) || c.match(/^(\d+)\*\((.+)\)$/) || c.match(/^([^()*]+)\*(\d+)$/),
        inner = gm ? (/^\d+\*\(/.test(c) ? gm[2] : gm[1]) : null,
        k = gm ? Number((/^\d+\*\(/.test(c) ? gm[1] : gm[2]) || 1) : 1;
      if (gm && /[()*]/.test(c) && inner !== c) {
        for (const t of parseExpr(inner)) out.push({ ...t, sg: neg ? -t.sg : t.sg, m: (t.m || 1) * k });
      } else if (/[()*]/.test(c)) throw 'не понял: ' + c0;
      else out.push(...parseFlat(c0));
    }
    return out;
  }
  return parseFlat(s);
}
function parseFlat(s) {
  const terms = [];
  const re = /([+-]?)(\d*)d(f|\d+)(?:(kh|kl)(\d+))?|([+-]?)(\d+)/gy;
  let m,
    pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    m = re.exec(s);
    if (!m) throw 'не понял: ' + s.slice(pos);
    pos = re.lastIndex;
    if (m[3])
      terms.push({
        sg: m[1] === '-' ? -1 : 1,
        n: Math.min(100, Number(m[2] || 1)),
        f: m[3] === 'f' ? 'F' : Number(m[3]),
        k: m[4],
        kn: Number(m[5] || 0),
      });
    else terms.push({ sg: m[6] === '-' ? -1 : 1, c: Number(m[7]) });
  }
  return terms;
}
function rollExpr(src) {
  const t = parseExpr(src);
  let total = 0;
  const parts = [];
  for (const x of t) {
    if (x.c !== undefined) {
      total += x.sg * x.c * (x.m || 1);
      parts.push({ c: x.sg * x.c * (x.m || 1) });
      continue;
    }
    const r = Array.from({ length: x.n }, () => (x.f === 'F' ? [-1, 0, 1][rnd(3) - 1] : rnd(x.f)));
    let keep = r.map((v, i) => i);
    if (x.k) {
      const ord = r.map((v, i) => [v, i]).sort((a, b) => (x.k === 'kh' ? b[0] - a[0] : a[0] - b[0]));
      keep = ord.slice(0, x.kn).map(o => o[1]);
    }
    const sum = keep.reduce((a, i) => a + r[i], 0);
    total += x.sg * sum * (x.m || 1);
    parts.push({ f: x.f, r, keep, sg: x.sg, m: x.m || 1 });
  }
  return { total, parts };
}
function partsHTML(parts) {
  return parts
    .map(p =>
      p.c !== undefined
        ? `<span class="dmod">${p.c > 0 ? '+' : '−'}${Math.abs(p.c)}</span>`
        : (p.sg < 0 ? '<span class="dmod">−</span>' : '') +
          p.r
            .map((v, i) =>
              p.f === 'F' ? face(v) : die(v, (p.keep.includes(i) ? '' : 'drop') + (v === p.f ? ' max' : v === 1 ? ' min' : ''))
            )
            .join('') +
          (p.m > 1 ? `<span class="dmod">×${p.m}</span>` : '')
    )
    .join('');
}

// звуки броска (настройки «Удобств»): стук кубов; при критическом провале (промахе) после него — грустный тромбон.
// Обычный провал — без него: во всех системах
function rollSound(verdict, notes = []) {
  sfxShare('dice.mp3', 0.6, 'diceSnd');
  // D&D: натуральная 1 на d20 — тоже провал «на кубике»
  if (/критическ\S*\s+(провал|промах)/i.test(verdict) || (notes || []).includes('Натуральная 1'))
    setTimeout(() => sfxShare('fail.mp3', 0.5, 'failSnd'), 450);
}
// spec: {title, kind:'fate'|'d20'|'gurps'|'expr', mod, expr, adv:1|-1, dc, target, detail, system}
// минимум урона GURPS по типу (Basic Set, с. 378): дробящий — не ниже 0, любой другой — не ниже 1
const dmgMin = str => {
  const t = (String(str || '').match(/\b(cr|cut|imp|pi\+\+|pi\+|pi-|pi|burn|tox|cor|fat|aff|spec)(?![a-z])/) || [])[1];
  return t
    ? {
        min: t === 'cr' ? 0 : 1,
        minNote: 'Отрицательная добавка не опускает урон ниже 0 у дробящего и ниже 1 у остальных типов (Basic Set, с. 378)',
      }
    : {};
};
// огнестрел или луч GURPS: пометка атаки или навык в названии броска — Guns, Gunner, Beam Weapons (Basic Set, с. 198, 200)
const GUN_RE = /\b(Guns|Gunner|Beam Weapons)\b|Огнестрельное оружие|Тяжелое оружие|Лучевое оружие/i;
const isGun = spec => !!(spec && (spec.gun || GUN_RE.test(String(spec.title || ''))));
// цель и атакующий со стола, школа урона АвПП — подставляет стол перед броском (table-roll.js, событие шины preRoll):
// бросок кубов сам на стол не смотрит
// стрельба GURPS (Basic Set, с. 373): очередь не длиннее скорострельности, бонус к попаданию за число выстрелов,
// патроны тратятся из заряженного магазина или снаряды (стрелы, болты) — из снаряжения
const rofBonusN = n => (n >= 50 ? 6 : n >= 25 ? 5 : n >= 17 ? 4 : n >= 13 ? 3 : n >= 9 ? 2 : n >= 5 ? 1 : 0);
function charById(id) {
  if (!id) return [];
  const st = G$.state,
    a = st && st.char && st.char.id === id ? st.char : null,
    D = G$.Table && G$.Table.now ? G$.Table.now() : null,
    b = D && D.chars ? D.chars[id] : null;
  return [a || b, a && b && a !== b ? b : null];
}
function burst(spec) {
  if ((spec.kind || 'expr') !== 'gurps' || !spec.ranged) return spec;
  const shots = Math.max(1, Math.min(Number(spec.shots) || 1, Number(spec.rof) || 1)),
    out = { ...spec, shots },
    b = rofBonusN(shots);
  if (b) out.mods = [...(spec.mods || []), { n: `очередь ${shots}`, v: b }];
  const [ch, twin] = charById(spec.cid),
    w = ch && spec.item && (ch.data.equip || []).find(x => x.name === spec.item || x.ru === spec.item);
  if (w && !spec.noAmmo) {
    const sp = Ammo.tracked(ch.data.equip, w) ? Ammo.spend(ch.data.equip, w, shots) : Ammo.spendLoose(ch.data.equip, w, shots);
    if (sp && !sp.ok) {
      toast(`${spec.item}: ${sp.why}`, 'bad');
      return null;
    }
    if (sp) {
      out.ammoNote = `выстрелов ${shots}${sp.left != null ? ', осталось ' + sp.left : ''}`;
      if (twin) twin.data.equip = JSON.parse(JSON.stringify(ch.data.equip));
      Chars.save(ch);
    }
  }
  return out;
}
function rollAny(spec) {
  // перед броском модули стола дополняют заявку (цель, атакующий, модификаторы по цели, школа урона)
  const pre = { spec };
  bus.emit('preRoll', pre);
  spec = burst(pre.spec);
  if (!spec) return null;
  // навыки влияния (Дипломатия, Запугивание…): личные модификаторы реакции персонажа (Basic Set, с. 359)
  // повтор броска (_final): поправки уже внесены в цель/модификатор — второй раз не прибавляются
  const fin = !!spec._final;
  if (G$.Influence && !fin) spec = G$.Influence.apply(spec);
  if (!spec) return null;
  const k = spec.kind || 'expr';
  // исходный навык (до поправок) и поправки по одной — для записи в чате
  const base = k === 'gurps' ? Number(spec.target) || 10 : Number(spec.mod) || 0,
    mods = (spec.mods || []).filter(x => x && Number(x.v)).map(x => ({ n: String(x.n || ''), v: Number(x.v) }));
  if (mods.length && k !== 'expr' && !fin) {
    const sm = mods.reduce((n, x) => n + x.v, 0);
    spec = { ...spec };
    if (k === 'gurps') spec.target = base + sm;
    else spec.mod = base + sm;
  }
  let bnote = '';
  if (Basket.items.length && k !== 'expr' && !spec.noBasket && !fin) {
    const L = Basket.take(),
      sm = L.reduce((n, x) => n + x.v, 0);
    spec = { ...spec };
    if (k === 'gurps') spec.target = (Number(spec.target) || 10) + sm;
    else spec.mod = (Number(spec.mod) || 0) + sm;
    bnote = 'Корзина: ' + L.map(x => `${x.name} ${sign(x.v)}`).join(', ');
    mods.push(...L.map(x => ({ n: x.name, v: x.v })));
  }
  // постоянные эффекты по тегам: действуют на каждый подходящий бросок, пока их не уберут
  let fnote = '';
  if (k !== 'expr' && !spec.noBasket && !fin) {
    const fx = Basket.fx(spec.tags, spec.cid);
    if (fx.sum || fx.list.length) {
      spec = { ...spec };
      if (k === 'gurps') spec.target = (Number(spec.target) || 10) + fx.sum;
      else spec.mod = (Number(spec.mod) || 0) + fx.sum;
      fnote = fx.note;
      mods.push(...fx.list.map(x => ({ n: x.name, v: x.v })));
    }
  }
  const r = {
    title: spec.title || 'Бросок',
    detail: spec.detail || '',
    notes: fin ? spec._notes || [] : [bnote, fnote].filter(Boolean),
    bonus: 0,
    spec,
  };
  if (k === 'fate') r.res = rollExpr('4dF');
  else if (k === 'd20') {
    r.res = rollExpr(spec.adv ? `2d20${spec.adv > 0 ? 'kh1' : 'kl1'}` : '1d20');
  } else if (k === 'gurps') r.res = rollExpr('3d6');
  else r.res = rollExpr(spec.expr || '1d20');
  const now = new Date();
  r.log = { title: r.title, total: 0, t: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') };
  rollLog.unshift(r.log);
  rollLog.length = Math.min(rollLog.length, 50);
  Dice.cur = r;
  showRoll();
  // скрытый бросок (видимость чата не «Открыто») — звуки только у себя
  G$.SFX_PRIVATE = !!(Dice.vis && Dice.vis !== 'open');
  rollSound(r.log.v || '', r.notes);
  setTimeout(() => (G$.SFX_PRIVATE = false), 1000);
  // атака оружием с листа: выстрел или взмах (название оружия — до двоеточия в заголовке)
  if ((spec.tags || []).some(x => x === 'atk' || x === 'ratk'))
    Ammo.attackSfx({ name: spec.item || String(spec.title || '').split(':')[0] }, Number(spec.shots) || 1);
  else Ammo.spellSfx(spec.title);
  // всплывающая карточка итога: при видимом чате бросок и так в ленте — карточку не дублируем (решение автора 14.12.2026).
  // Fate-бросок карточку показывает всегда: на ней «Аспект +2» и «Переброс»
  if (k === 'fate' || popWanted()) {
    $('#dice').hidden = false;
    diceFade();
  } else $('#dice').hidden = true;
  trayLog();
  // бросок — в чат и окно игроков: кто видит — spec.vis или режим чата (открыто, только мастеру, вслепую)
  const vis = spec.vis || Dice.vis || 'open';
  if (vis !== 'open')
    $('#dTitle').insertAdjacentHTML(
      'beforeend',
      ` <small class="d-vis">${vis === 'gm' ? 'только ведущему' : vis === 'self' ? 'только себе' : 'вслепую'}</small>`
    );
  // очередь: одно попадание и еще по одному за каждую полную отдачу в запасе успеха, не больше числа выстрелов (с. 373)
  let hits = 0;
  if (k === 'gurps' && spec.shots > 1) {
    const raw = r.res.total,
      tg = Number(spec.target) || 10;
    hits = /провал/i.test(r.log.v || '') ? 0 : Math.min(spec.shots, 1 + Math.floor(Math.max(0, tg - raw) / (Number(spec.rcl) || 1)));
  }
  document.dispatchEvent(
    new CustomEvent('vtt-roll', {
      detail: {
        ...(k === 'gurps' && spec.shots > 1 ? { shots: spec.shots, hits, rcl: Number(spec.rcl) || 1 } : {}),
        ...(spec.ammoNote ? { ammo: spec.ammoNote } : {}),
        ...(Number(spec.dec) > 0 ? { dec: Number(spec.dec) } : {}),
        title: r.title,
        total: r.log.total,
        verdict: r.log.v || '',
        ...(r.notes.includes('Натуральная 20') ? { crit: 'n20' } : r.notes.includes('Натуральная 1') ? { crit: 'n1' } : {}),
        vis,
        who: spec.who || '',
        expr: k === 'gurps' ? '3d6 против ' + spec.target : k === 'd20' ? 'd20' : spec.expr || '',
        parts: r.res.parts,
        detail: r.detail || '',
        // урон оружия: кнопка «Урон» в записи чата
        dmg: spec.dmg || '',
        // часть тела атаки GURPS: урон из записи чата пойдет туда же
        dloc: spec.dloc || '',
        // урон: тип и делитель брони GURPS для кнопки «Нанести» в чате
        hurt: spec.hurt || null,
        // атака по цели: защиты цели в записи чата
        ...(spec.tgt
          ? { tgt: spec.tgt, atk: spec.atk || '', rng: ['t', 'ts'].includes(spec.rng) ? spec.rng : spec.rng ? 1 : 0, nat: spec.nat ? 1 : 0 }
          : {}),
        // огнестрел или луч (защиты: без блока и бонуса щита) и боевое заклинание (СП, только уклонение, оглушение молнией)
        ...(k === 'gurps' && isGun(spec) ? { gun: 1 } : {}),
        ...(spec.sd ? { sd: String(spec.sd) } : {}),
        // исходный навык и поправки: в записи чата — плашками
        ...(mods.length && k !== 'expr' ? { base, mods, target: k === 'gurps' ? spec.target : undefined } : {}),
        t: Date.now(),
      },
    })
  );
  // направленное заклинание: снаряд, луч или струя от заклинателя к цели на столе (успешный бросок)
  if (spec.fx && G$.SpellFx) G$.SpellFx.fromRoll(spec, !/провал/i.test(r.log.v || ''));
  // цена заклинания или техники — с выбранного ресурса (ЕУ или свой счетчик)
  if (spec.pay && spec.spell && G$.SpellCast) G$.SpellCast.after(spec, r.log.v || '');
  return r.log.total;
}
// «Всплывающий результат броска» в настройках: auto — только когда чата не видно (по умолчанию), always — всегда, never — никогда
const chatSeen = () => {
  const ch = document.getElementById('chat');
  // offsetParent у плавающего чата (position: fixed) всегда null — видимость по прямоугольникам
  return !!(ch && !ch.hidden && ch.getClientRects().length);
};
const popWanted = () => (G$.ROLL_POP === 'always' ? true : G$.ROLL_POP === 'never' ? false : !chatSeen());
const POP_OPTS = [
  ['auto', 'когда чат не виден'],
  ['always', 'всегда'],
  ['never', 'никогда'],
];
// строка настройки (settings.js, раздел «Броски»); выбор сохраняется здесь же
G$.RollPop = {
  html: () =>
    `<label class="f" style="margin-top:.5rem">Всплывающий результат броска<select data-rollpop="1" data-tip="Карточка итога броска внизу слева. Когда чат открыт и виден, бросок и так в его ленте" aria-label="Карточка итога броска внизу слева. Когда чат открыт и виден, бросок и так в его ленте">${POP_OPTS.map(
      ([v, n]) => `<option value="${v}"${(G$.ROLL_POP || 'auto') === v ? ' selected' : ''}>${n}</option>`
    ).join('')}</select></label>`,
};
document.addEventListener('change', e => {
  if (!(e.target.dataset && e.target.dataset.rollpop)) return;
  G$.ROLL_POP = e.target.value;
  api.kvSet('rollPop', G$.ROLL_POP);
  toast('Всплывающий результат броска: ' + (POP_OPTS.find(x => x[0] === G$.ROLL_POP) || POP_OPTS[0])[1]);
});
// когда открыт чат, бросок и так виден в ленте: карточка итога сама уходит через 6 с (пока на ней мышь — ждет)
let fadeT = 0;
function diceFade() {
  const d = $('#dice');
  clearTimeout(fadeT);
  d.classList.remove('fade');
  const ch = document.getElementById('chat');
  if (!ch || ch.hidden || !ch.offsetParent || navigator.webdriver) return;
  const tick = () => {
    if (d.matches(':hover, :focus-within')) return (fadeT = setTimeout(tick, 1500));
    d.classList.add('fade');
    fadeT = setTimeout(() => {
      d.hidden = true;
      d.classList.remove('fade');
    }, 260);
  };
  fadeT = setTimeout(tick, 6000);
}
function roll(title, mod, detail = '') {
  return rollAny({ kind: 'fate', title, mod, detail, tags: ['skill'] });
}
function showRoll() {
  const r = Dice.cur,
    sp = r.spec,
    k = sp.kind || 'expr',
    mod = Number(sp.mod) || 0,
    raw = r.res.total,
    sum = raw + (k === 'gurps' ? 0 : mod + r.bonus),
    // нижний предел итога (урон GURPS, Basic Set, с. 378: не ниже 0 у дробящего, не ниже 1 у остального)
    total = sp.min != null && k !== 'gurps' ? Math.max(Number(sp.min), sum) : sum;
  let line = '',
    verdict = '';
  if (k === 'gurps') {
    const tg = Number(sp.target) || 10,
      m = tg - raw;
    const cs = crit3(raw, tg),
      cf = cfail3(raw, tg);
    // 17 и 18 — всегда провал, даже при навыке выше (Basic Set, с. 171, 348)
    verdict = cs
      ? 'Критический успех'
      : cf
        ? 'Критический провал'
        : ok3(raw, tg)
          ? `Успех на ${m}`
          : raw >= 17 && raw <= tg
            ? 'Провал: 17 — всегда провал'
            : `Провал на ${-m}`;
    line = `${raw} против ${tg}`;
  } else {
    // без модификатора и прибавок — только итог («4», а не «4 = 4»)
    line =
      !mod && !r.bonus && total === sum && k !== 'fate'
        ? HTM`<b>${total}</b>`
        : HTM`${k === 'fate' ? sign(raw) : raw}${mod ? ` ${mod > 0 ? '+' : '−'} ${Math.abs(mod)}` : ''}${r.bonus ? ` + ${r.bonus}` : ''} = <b>${k === 'fate' ? sign(total) : total}\
          </b>${total !== sum ? ` <small data-tip="${esc(sp.minNote || '')}">(${sum}, но не меньше ${total})</small>` : ''}`;
    if (k === 'fate') {
      const lad = Dice.ladder && Dice.ladder[Math.max(-2, Math.min(8, total))];
      if (lad) line += ` <small>${esc(lad)}</small>`;
    }
    if (k === 'd20') {
      const nat = r.res.parts[0].keep.map(i => r.res.parts[0].r[i])[0];
      if (sp.dc !== undefined && sp.dc !== '' && sp.system === 'pf2') {
        const dc = Number(sp.dc);
        let deg = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
        if (nat === 20) deg = Math.min(3, deg + 1);
        if (nat === 1) deg = Math.max(0, deg - 1);
        verdict = ['Критический провал', 'Провал', 'Успех', 'Критический успех'][deg] + ` (КС ${dc})`;
      } else if (sp.dc !== undefined && sp.dc !== '') verdict = (total >= Number(sp.dc) ? 'Успех' : 'Провал') + ` (КС ${sp.dc})`;
      if (nat === 20) r.notes.includes('Натуральная 20') || r.notes.push('Натуральная 20');
      if (nat === 1) r.notes.includes('Натуральная 1') || r.notes.push('Натуральная 1');
      if (sp.adv) line = (sp.adv > 0 ? 'Преимущество: ' : 'Помеха: ') + line;
    }
  }
  $('#dTitle').textContent = r.title;
  $('#dFaces').innerHTML = partsHTML(r.res.parts);
  const nat20 = k === 'd20' && r.notes.includes('Натуральная 20') ? 'n20' : k === 'd20' && r.notes.includes('Натуральная 1') ? 'n1' : '',
    RF = G$.RollFx;
  // исход цветом, значком и словом: успех — зеленый ✔, провал — красный ✖, критический — ★ и ☠ (roll-fx.js)
  const vcls = RF ? RF.cls(verdict, nat20) : /провал/i.test(verdict) ? 'bad' : 'ok';
  $('#dTotal').innerHTML =
    line +
    (verdict
      ? `<div class="verdict ${vcls}">${RF ? RF.badge(verdict, nat20) : ''}${verdict}</div>`
      : RF && nat20
        ? `<div class="verdict ${vcls}">${RF.badge('', nat20)}${nat20 === 'n20' ? 'Натуральная 20' : 'Натуральная 1'}</div>`
        : '');
  // бросок атаки с известным уроном: кнопка урона прямо в итоге броска (как ссылка на урон в сообщении GURPS Game Aid)
  if (r.spec && r.spec.dmg && !/провал/i.test(verdict || ''))
    $('#dTotal').insertAdjacentHTML(
      'beforeend',
      `<button type="button" class="btn ghost sm" data-rolldmg="${esc(r.spec.dmg)}" data-rolldmgt="${esc(r.title.replace(/: атака$/, ''))}" data-rolldloc="${esc(r.spec.dloc || '')}" data-rolldatk="${esc(r.spec.atk || '')}">${icon('dice')}Урон ${esc(r.spec.dmg)}</button>`
    );
  $('#dDetail').textContent = [r.detail, r.notes.join('. ')].filter(Boolean).join('. ');
  // итог можно перетащить на токен на столе или на строку трекера: число снимется с хитов (как в Fantasy Grounds)
  const dt = $('#dTotal');
  dt.draggable = true;
  dt.dataset.v = total;
  dt.title = 'Перетащи итог на токен или строку трекера на столе — столько урона он получит';
  const f = k === 'fate' && Dice.fate ? Dice.fate.get() : null;
  $('#dAct').innerHTML =
    (f !== null
      ? HTM`${
          (Dice.aspects || []).length
            ? `<select class="d-asp" data-tip="Какой аспект призвать" aria-label="Какой аспект призвать"><option value="">Аспект…</option>${Dice.aspects.map(n => `<option>${esc(n)}</option>`).join('')}</select>`
            : ''
        }\
        <button \
        type="button" class="btn ghost sm" data-dice="invoke"${f ? '' : ' disabled'}>Аспект +2</button>\
        <button type="button" class="btn ghost sm" data-dice="reroll"${f ? '' : ' disabled'}>Переброс</button><span class="muted">жетонов: ${f}</span>`
      : '') + `<button type="button" class="btn ghost sm" data-dice="log">Журнал</button>`;
  r.log.total = k === 'gurps' ? `${raw}/${sp.target}` : total;
  r.log.v = verdict;
  // разбивка для журнала (как в журнале бросков D&D Beyond): кости и откуда взялись модификаторы
  r.log.d = [
    (r.res.parts || [])
      .map(p => (p.r || []).join(' '))
      .filter(Boolean)
      .join(' | '),
    $('#dDetail').textContent,
  ]
    .filter(Boolean)
    .join(' · ');
  trayLog();
}
document.addEventListener('click', e => {
  if (e.target.id === 'dClose') $('#dice').hidden = true;
  const b = e.target.closest('[data-dice]');
  if (!b || !Dice.cur) return;
  if (b.dataset.dice === 'log') {
    $('#dice').hidden = true;
    trayOpen();
    const t = $('#tray');
    if (t && t.hidden) t.hidden = false;
    const l = $('#trayLog');
    return l && l.scrollIntoView({ block: 'nearest' });
  }
  if (!Dice.fate) return;
  if (!Dice.fate.spend()) return toast('Нет жетонов судьбы', 'bad');
  if (b.dataset.dice === 'invoke') {
    const n = Dice.pickAspect || ($('.d-asp') || {}).value || '';
    Dice.pickAspect = null;
    Dice.cur.bonus += 2;
    Dice.cur.notes.push(n ? `Призван «${n}»: +2` : 'Призван аспект: +2');
  }
  if (b.dataset.dice === 'reroll') {
    Dice.cur.res = rollExpr('4dF');
    Dice.cur.notes.push('Переброс');
  }
  showRoll();
});
document.addEventListener('dragstart', e => {
  const t = e.target.closest && e.target.closest('#dTotal');
  if (t && t.dataset.v) {
    e.dataTransfer.setData('text/vtt-dmg', t.dataset.v);
    e.dataTransfer.effectAllowed = 'copy';
  }
});
// окно модификаторов: Esc — общий разбор окон (escLayer)
escLayer(
  () => $('#bsk'),
  () => $('#bsk').remove(),
  { stop: true }
);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    $('#dice').hidden = true;
    const t = $('#tray');
    if (t) t.hidden = true;
  }
});

// Лоток кубов: открывается кнопкой в шапке, работает в любой системе
const TRAY_QUICK = [
  ['4dF', 'Fate 4dF', { kind: 'fate' }],
  ['d20', 'd20', { kind: 'd20' }],
  ['d20+', 'd20 преим.', { kind: 'd20', adv: 1 }],
  ['d20-', 'd20 помеха', { kind: 'd20', adv: -1 }],
  ['3d6', '3d6', { kind: 'expr', expr: '3d6' }],
  ['2d6', '2d6', { kind: 'expr', expr: '2d6' }],
  ['d100', 'd100', { kind: 'expr', expr: '1d100' }],
  ['4d6kh3', '4d6, 3 лучших', { kind: 'expr', expr: '4d6kh3' }],
];
function trayLog() {
  const l = $('#trayLog');
  if (l)
    l.innerHTML =
      rollLog
        .map(
          r =>
            `<li><span>${r.t}</span> ${esc(r.title)}: <b>${esc(String(r.total))}</b>${r.v ? ` · ${esc(r.v)}` : ''}${
              r.d ? `<small class="muted">${esc(r.d)}</small>` : ''
            }</li>`
        )
        .join('') || '<li class="muted">Бросков еще не было.</li>';
}
// кубы «Свободного броска» (15.12.2026): свои простые очертания граней, цветом текста; щелчок — 1dN с модификатором окна
const D_SHAPES = {
  4: '<path d="M12 3 21.5 20h-19z"/><path d="M12 3v17" opacity=".45"/>',
  6: '<rect x="4" y="4" width="16" height="16" rx="2.5"/>',
  8: '<path d="M12 2.5 21 12l-9 9.5L3 12z"/><path d="M3 12h18" opacity=".45"/>',
  10: '<path d="M12 2.5 21 10.5 12 21.5 3 10.5z"/><path d="M3 10.5 12 14l9-3.5M12 14v7.5" opacity=".45"/>',
  12: '<path d="M12 2.5l9 6.5-3.4 10.5H6.4L3 9z"/><path d="M12 7l4.3 3.2-1.6 5H9.3l-1.6-5z" opacity=".45"/>',
  20: '<path d="M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4z"/><path d="M12 6.5l5 8.5H7zM12 2.5v4M3.5 16.6 7 15m10 0 3.5 1.6" opacity=".45"/>',
  100: '<path d="M8 3.5l5.5 5L8 15.5 2.5 8.5z"/><path d="M16 8.5l5.5 5-5.5 7-5.5-7z"/>',
};
const dieSvg = n =>
  `<svg class="tr-die-i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${D_SHAPES[n]}</svg>`;
const TRAY_DICE = [4, 6, 8, 10, 12, 20, 100];
// значок кнопки модификаторов к броску в шапке (#bskBtn): «±» в рамке куба; тот же — в index.html
const BSK_SVG =
  '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M12 7v6M9 10h6M9 16.5h6"/></svg>';
// набор кубов (решение автора 14.12.2026): щелчок по кубу добавляет его в набор (число — на значке), Shift+щелчок или
// правая кнопка убирает; строка показывает команду чата по режиму видимости (/roll, /gmroll, /broll, /sroll), «Бросить» —
// один бросок всего набора с модификатором окна
const TRAY_VIS = [
  ['open', 'Открыто: видят все', 'u-show', '/roll'],
  ['gm', 'Только ведущему', 'u-gm-screen', '/gmroll'],
  ['blind', 'Вслепую: игроки не видят результат', 'u-invisible', '/broll'],
  ['self', 'Только себе', 'u-lock', '/sroll'],
];
const trPool = {};
let trVis = '';
const trExprOf = () =>
  TRAY_DICE.filter(n => trPool[n])
    .map(n => trPool[n] + 'd' + n)
    .join('+');
function trPaint() {
  const t = $('#tray');
  if (!t) return;
  for (const b of t.querySelectorAll('[data-trd]')) {
    const k = trPool[b.dataset.trd] || 0,
      i = b.querySelector('.tr-dn');
    i.hidden = !k;
    i.textContent = k || '';
    b.classList.toggle('on', !!k);
    b.setAttribute('aria-label', 'd' + b.dataset.trd + (k ? ', в наборе: ' + k : ''));
  }
  const ex = trExprOf(),
    v = trVis || Dice.vis || 'open',
    mod = Number(($('#trMod') || {}).value) || 0;
  t.querySelector('.tr-pool').hidden = !ex;
  $('#trCmd').textContent = ex ? `${TRAY_VIS.find(x => x[0] === v)[3]} ${ex}${mod ? (mod > 0 ? '+' : '') + mod : ''}` : '';
  for (const b of t.querySelectorAll('[data-trv]')) {
    const on = b.dataset.trv === v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
}
function trAdd(n, d) {
  trPool[n] = Math.max(0, Math.min(99, (trPool[n] || 0) + d));
  if (!trPool[n]) delete trPool[n];
  trPaint();
}
document.addEventListener('contextmenu', e => {
  const b = e.target.closest && e.target.closest('#tray [data-trd]');
  if (!b) return;
  e.preventDefault();
  trAdd(b.dataset.trd, -1);
});
document.addEventListener('input', e => {
  if (e.target && e.target.id === 'trMod') trPaint();
});
function trayOpen() {
  let t = $('#tray');
  if (!t) {
    t = h(
      HTM`<aside class="tray" id="tray" hidden><div class="row between"><h3>${icon('dice')} Свободный бросок</h3><button type="button" class="x" data-tray="close" aria-label="Закрыть" data-tip="Закрыть">×</button>\
        </div>
    <div class="tr-dice" role="group" aria-label="Набор кубов">${TRAY_DICE.map(n => `<button type="button" class="tr-die" data-trd="${n}" aria-label="d${n}">${dieSvg(n)}<span>d${n}</span><i class="tr-dn" hidden></i></button>`).join('')}</div>
    <div class="tr-pool" hidden><code class="tr-cmd" id="trCmd" aria-live="polite"></code><span class="tr-vis" role="radiogroup" aria-label="Кто видит бросок">${TRAY_VIS.map(
      ([v, n, ic]) =>
        `<button type="button" class="tr-v" role="radio" data-trv="${v}" aria-label="${n}" data-tip="${n}">${icon(ic)}</button>`
    ).join(
      ''
    )}</span><button type="button" class="btn sm" data-tray="pool">Бросить</button><button type="button" class="btn ghost sm" data-tray="clear">Убрать</button></div>
    <div class="pal">${TRAY_QUICK.map(([id, l]) => `<button type="button" class="pal-i" data-tq="${id}">${l}</button>`).join('')}</div>
    <div \
        class="grid2 small">\
        <label class="f">Модификатор<input type="number" id="trMod" value="0"></label><label class="f">КС (D&amp;D, PF2e)<input type="number" id="trDc" placeholder="нет">\
        </label></div>
    <label class="chk"><input type="checkbox" id="trPf2"><span>Степени успеха PF2e</span></label>
    <div class="row gap">\
        <label class="f grow">GURPS: 3d6 под цель<input type="number" id="trTg" value="12"></label><button type="button" class="btn ghost" data-tray="gurps">Бросить \
        3d6</button>\
        </div>
    <div class="row gap"><label class="f grow">Свое выражение<input id="trExpr" placeholder="2d6+3, 1d8+1d6, 4dF+2, d%, (1d6)*2+1d4">\
        </label><button type="button" class="btn" data-tray="expr">Бросить</button></div>
    <h4>Журнал бросков</h4><ul class="log" id="trayLog">\
        </ul></aside>`
    );
    document.body.appendChild(t);
  }
  t.hidden = !t.hidden;
  trPaint();
  trayLog();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tq],[data-trd],[data-trv],[data-tray],#trayBtn');
  if (!b) return;
  if (b.id === 'trayBtn') return trayOpen();
  if (b.dataset.tray === 'close') {
    $('#tray').hidden = true;
    return;
  }
  const mod = Number($('#trMod').value) || 0,
    dc = $('#trDc').value,
    pf2 = $('#trPf2').checked;
  if (b.dataset.trd) return trAdd(b.dataset.trd, e.shiftKey ? -1 : 1);
  if (b.dataset.trv) {
    trVis = b.dataset.trv;
    return trPaint();
  }
  if (b.dataset.tray === 'clear') {
    for (const k in trPool) delete trPool[k];
    return trPaint();
  }
  if (b.dataset.tray === 'pool') {
    const ex = trExprOf();
    if (!ex) return;
    const v = trVis || Dice.vis || 'open';
    for (const k in trPool) delete trPool[k];
    trPaint();
    return rollAny({ kind: 'expr', expr: ex + (mod ? (mod > 0 ? '+' : '') + mod : ''), title: ex, vis: v });
  }
  if (b.dataset.tq) {
    const q = TRAY_QUICK.find(x => x[0] === b.dataset.tq);
    return rollAny({ ...q[2], title: q[1], mod, dc: q[2].kind === 'd20' ? dc : undefined, system: pf2 ? 'pf2' : '' });
  }
  if (b.dataset.tray === 'gurps')
    return rollAny({ kind: 'gurps', title: '3d6 под ' + $('#trTg').value, target: Number($('#trTg').value) || 10 });
  if (b.dataset.tray === 'expr') {
    const ex = $('#trExpr').value.trim();
    try {
      parseExpr(ex);
    } catch (err) {
      return toast('Выражение: ' + err, 'bad');
    }
    return rollAny({ kind: 'expr', expr: ex + (mod ? (mod > 0 ? '+' : '') + mod : ''), title: ex });
  }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-wroll]');
  if (b && !b.closest('.editing')) {
    try {
      const sp = JSON.parse(b.dataset.wroll);
      // очередь: число выстрелов — из поля рядом с кнопкой (окно персонажа, лист)
      const sh = b.parentElement && b.parentElement.querySelector('[data-shots]');
      if (sh && sp.rof > 1) sp.shots = Math.max(1, Math.min(sp.rof, Number(sh.value) || 1));
      // заклинание: энергия из поля рядом — урон и цена (spell-cast.js)
      if ((sp.sd || sp.pay) && G$.SpellCast) G$.SpellCast.prep(sp, b.closest('[data-sprow]'));
      if (G$.ROLL_CONFIRM && !e.shiftKey) return rollConfirm(sp);
      rollAny(sp);
    } catch (err) {
      toast('Бросок: ' + err, 'bad');
    }
  }
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'trExpr' && e.key === 'Enter') $('[data-tray="expr"]').click();
});

// Корзина модификаторов: сюда складываются поправки (кнопкой, из списка на листе, своим числом); следующий бросок
// проверки забирает их все и пишет, откуда что взялось. Fate и d20 — к итогу, GURPS — к цели. На броски урона не действует.
// теги бросков: лист помечает бросок видом (атака, защита, навык…), эффект с тегом сам подхватывается такими бросками
const ROLL_TAGS = [
  ['', 'любой бросок проверки'],
  ['atk', 'атака (в GURPS и PF2e — ближняя)'],
  ['ratk', 'дальняя атака (GURPS, PF2e)'],
  ['def', 'защита (GURPS)'],
  ['skill', 'навык'],
  ['attr', 'атрибут (GURPS)'],
  ['save', 'спасбросок (D&D, PF2e)'],
  ['chk', 'проверка характеристики или навыка (D&D, PF2e)'],
  ['init', 'инициатива (D&D, PF2e)'],
];
const Basket = {
  items: [],
  own: [],
  effects: [],
  // персонаж, чьи постоянные эффекты действуют: из броска (cid), открытый лист или выбранный на столе
  charFor(cid) {
    const st = G$.state,
      D = G$.Table && G$.Table.now ? G$.Table.now() : null;
    if (cid) return (st && st.char && st.char.id === cid ? st.char : null) || (D && D.chars && D.chars[cid]) || null;
    if (st && st.view === 'char' && st.char) return st.char;
    const sel = D && D.ts && D.ts.sel;
    return (sel && sel.charId && D.chars && D.chars[sel.charId]) || null;
  },
  // сумма постоянных эффектов для броска с такими тегами: общие и персонажа (как свои модификаторы у актера в GGA)
  fx(tags, cid) {
    const T = tags || [],
      ch = this.charFor(cid),
      own = ch ? (ch.data.bfx || []).map(x => ({ ...x, name: x.name + ' (' + (ch.name || 'персонаж') + ')' })) : [],
      L = [...this.effects, ...own].filter(x => !x.tag || T.includes(x.tag));
    return {
      list: L,
      sum: L.reduce((n, x) => n + x.v, 0),
      note: L.length ? 'Эффекты: ' + L.map(x => `${x.name} ${sign(x.v)}`).join(', ') : '',
    };
  },
  loaded: false,
  sum() {
    return this.items.reduce((n, x) => n + x.v, 0);
  },
  add(name, v) {
    v = Number(v) || 0;
    if (!v) return;
    this.items.push({ name: String(name || 'Модификатор').slice(0, 60), v });
    this.paint();
  },
  // колесо мыши над кнопкой модификатора (как в Foundry): вверх +1, вниз −1, с Shift — по 5; ноль убирает запись
  nudge(d) {
    let it = this.items.find(x => x.wheel);
    if (!it) {
      it = { name: 'Быстрый модификатор', v: 0, wheel: true };
      this.items.push(it);
    }
    it.v += d;
    if (!it.v) this.items = this.items.filter(x => x !== it);
    this.paint();
    const h = $('.hot-bsk');
    if (h) h.textContent = ($('#bskBtn') || {}).textContent || '±0';
  },
  take() {
    const l = this.items;
    this.items = [];
    this.paint();
    return l;
  },
  paint() {
    const b = $('#bskBtn');
    if (b) {
      const n = this.sum();
      // значок «±» и число рядом, только когда модификаторы есть (15.12.2026: кнопки шапки — значками); textContent — число
      // или «±0» (скрыт, только для текста кнопки): его повторяет быстрая панель стола
      b.innerHTML =
        BSK_SVG +
        (this.items.length ? `<b class="bsk-n">${sign(n)}</b>` : '<span class="sr-only">±0</span>') +
        (this.effects.length ? '<b class="bsk-fx"> ●</b>' : '');
      const lab =
        'Модификаторы к следующему броску' +
        (this.items.length ? ': ' + sign(n) : '') +
        (this.effects.length ? '. Постоянных эффектов: ' + this.effects.length : '');
      b.setAttribute('aria-label', lab);
      b.dataset.tip = lab;
      b.removeAttribute('title');
      b.classList.toggle('on', !!this.items.length);
    }
    const p = $('#bsk');
    if (p) p.innerHTML = this.html();
  },
  html() {
    return HTM`<div class="bsk-h"><b>Модификаторы к броску</b><button type="button" class="x" data-bsk="close" data-tip="Закрыть" aria-label="Закрыть">×</button>\
      </div>
    <p class="small muted">Все модификаторы ниже прибавятся к следующему броску проверки и потом уберутся. На урон не влияют.</p>
    ${
      this.items.length
        ? HTM`<ul class="bsk-l">${this.items
            .map(
              (x, i) =>
                HTM`<li><span>${esc(x.name)}</span><b>${sign(x.v)}</b><button type="button" class="x" data-bsk="del" data-i="${i}" data-tip="Убрать" aria-label="Убрать">×</button>\
                  </li>`
            )
            .join('')}\
          </ul>\
          <div class="row gap"><b>Итого ${sign(this.sum())}</b><button type="button" class="btn ghost sm" data-bsk="clear">Очистить</button>\
          </div>`
        : '<p class="muted">Пока ничего нет.</p>'
    }\
      
    \
      <div class="bsk-n">${[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]
        .map(n => `<button type="button" class="btn ghost sm" data-bsk="num" data-v="${n}">${sign(n)}</button>`)
        .join('')}\
      </div>
    \
      <div class="row gap">\
      <input id="bskName" placeholder="За что (укрытие, спешка…)" maxlength="60"><input id="bskVal" type="number" step="1" value="-2" style="width:5em">\
      <button type="button" class="btn sm" data-bsk="add">Добавить</button><button type="button" class="btn ghost sm" data-bsk="save">Сохранить</button>\
      </div>
    <div class="bsk-o"><small class="muted">Постоянные эффекты: действуют на каждый подходящий бросок, пока их не уберешь</small>${
      this.effects
        .map(
          (x, i) =>
            HTM`<span class="bsk-c"><span class="chip">${esc(x.name)} ${sign(x.v)} · ${esc(
              (ROLL_TAGS.find(t => t[0] === x.tag) || ROLL_TAGS[0])[1]
            )}</span>\
              <button type="button" class="x" data-bsk="fdel" data-i="${i}" data-tip="Убрать эффект" aria-label="Убрать эффект">×</button></span>`
        )
        .join('') || ''
    }\
      <div \
      class="row gap"><select id="bskTag">${ROLL_TAGS.map(t => `<option value="${t[0]}">${t[1]}</option>`).join('')}</select>\
      <button type="button" class="btn ghost sm" data-bsk="fadd">Сделать постоянным</button>${
        this.charFor() ? '<button type="button" class="btn ghost sm" data-bsk="cadd">Персонажу</button>' : ''
      }</div>${(() => {
        const ch = this.charFor();
        return ch && (ch.data.bfx || []).length
          ? `<div class="bsk-c-l"><small class="muted">У персонажа «${esc(ch.name || '')}»</small>${(ch.data.bfx || [])
              .map(
                (x, i) =>
                  `<span class="bsk-c"><span class="chip">${esc(x.name)} ${sign(x.v)} · ${esc((ROLL_TAGS.find(t => t[0] === x.tag) || ROLL_TAGS[0])[1])}</span><button type="button" class="x" data-bsk="cdel" data-i="${i}" data-tip="Убрать эффект" aria-label="Убрать эффект">×</button></span>`
              )
              .join('')}</div>`
          : '';
      })()}</div>
    ${G$.Influence ? G$.Influence.panel(this.charFor()) : ''}
    <details class="bsk-sec"><summary>Готовые модификаторы</summary>${BSK_SECTIONS.map(
      ([hd, L]) =>
        `<div class="bsk-o"><small class="muted">${hd}</small><div class="bsk-n">${L.map(([n, v]) => `<button type="button" class="btn ghost sm" data-bskadd="${esc(n)}|${v}">${esc(n)} ${sign(v)}</button>`).join('')}</div></div>`
    ).join('')}</details>${
      G$.Net && G$.Net.isHost && G$.Net.isHost() && Net.has('mod')
        ? '<div class="row gap"><button type="button" class="btn ghost sm" data-bsk="send" data-tip="Название и число из полей выше уходят в корзины всех игроков к следующему броску">Всем игрокам</button></div>'
        : ''
    }
    ${
      this.own.length
        ? HTM`<div class="bsk-o"><small class="muted">Сохраненные</small>${this.own
            .map(
              (x, i) =>
                HTM`<span class="bsk-c"><button type="button" class="btn ghost sm" data-bsk="own" data-i="${i}">${esc(x.name)} ${sign(x.v)}</button>\
                  <button type="button" class="x" data-bsk="odel" data-i="${i}" data-tip="Убрать из сохраненных" aria-label="Убрать из сохраненных">×</button></span>`
            )
            .join('')}\
          </div>`
        : ''
    }`;
  },
  async toggle() {
    let p = $('#bsk');
    const btn = $('#bskBtn');
    if (p) {
      if (btn) btn.setAttribute('aria-expanded', 'false');
      return p.remove();
    }
    if (!this.loaded) {
      this.own = (await api.kvGet('basket', [])) || [];
      this.effects = (await api.kvGet('basketFx', [])) || [];
      this.loaded = true;
    }
    p = document.createElement('div');
    p.id = 'bsk';
    p.className = 'bsk';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', 'Модификаторы к следующему броску');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    document.body.appendChild(p);
    this.paint();
  },
};
document.addEventListener(
  'wheel',
  e => {
    const t = e.target.closest && e.target.closest('#bskBtn, .hot-bsk');
    if (!t || !e.deltaY) return;
    e.preventDefault();
    e.stopPropagation();
    Basket.nudge((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 5 : 1));
  },
  { passive: false, capture: true }
);
document.addEventListener('click', e => {
  const q = e.target.closest('[data-bskadd]');
  if (q) {
    const [n, v] = q.dataset.bskadd.split('|');
    Basket.add(n, v);
    return toast(`К следующему броску: ${n} ${sign(Number(v))}`);
  }
  if (e.target.closest('#bskBtn')) return Basket.toggle();
  const b = e.target.closest('[data-bsk]');
  if (!b) return;
  const a = b.dataset.bsk,
    i = Number(b.dataset.i),
    nm = () => (($('#bskName') || {}).value || '').trim(),
    vl = () => Number(($('#bskVal') || {}).value) || 0;
  if (a === 'close') {
    if ($('#bskBtn')) $('#bskBtn').setAttribute('aria-expanded', 'false');
    return $('#bsk').remove();
  }
  if (a === 'del') Basket.items.splice(i, 1);
  if (a === 'clear') Basket.items = [];
  if (a === 'num') Basket.add(sign(Number(b.dataset.v)), b.dataset.v);
  if (a === 'add') Basket.add(nm() || sign(vl()), vl());
  if (a === 'save' && vl()) {
    Basket.own.push({ name: nm() || 'Модификатор', v: vl() });
    api.kvSet('basket', Basket.own);
  }
  if (a === 'fadd' && vl()) {
    Basket.effects.push({ name: nm() || 'Эффект', v: vl(), tag: ($('#bskTag') || {}).value || '' });
    api.kvSet('basketFx', Basket.effects);
  }
  if (a === 'fdel') {
    Basket.effects.splice(i, 1);
    api.kvSet('basketFx', Basket.effects);
  }
  // постоянный эффект персонажа — в его листе (data.bfx)
  if ((a === 'cadd' && vl()) || a === 'cdel') {
    const ch = Basket.charFor();
    if (ch) {
      ch.data.bfx = ch.data.bfx || [];
      if (a === 'cadd') ch.data.bfx.push({ name: nm() || 'Эффект', v: vl(), tag: ($('#bskTag') || {}).value || '' });
      else ch.data.bfx.splice(i, 1);
      Chars.save(ch);
    }
  }
  if (a === 'send' && vl() && Net.has('mod')) {
    Net.send('mod', { name: nm() || 'Модификатор ведущего', v: vl() });
    toast(`Всем игрокам: ${nm() || 'модификатор'} ${sign(vl())}`);
  }
  if (a === 'own') Basket.add(Basket.own[i].name, Basket.own[i].v);
  if (a === 'odel') {
    Basket.own.splice(i, 1);
    api.kvSet('basket', Basket.own);
  }
  Basket.paint();
});

// готовые разделы корзины (как в GURPS Game Aid): сложность задачи (Basic Set, с. 345), дальность (с. 550), часть тела (с. 398)
const BSK_SECTIONS = [
  [
    'Сложность задачи',
    [
      ['Автоматическая', 10],
      ['Пустяковая', 8],
      ['Очень легкая', 6],
      ['Легкая', 4],
      ['Очень благоприятная', 2],
      ['Благоприятная', 1],
      ['Неблагоприятная', -1],
      ['Очень неблагоприятная', -2],
      ['Трудная', -4],
    ],
  ],
  ['Дальность, ярдов', [2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200].map((y, i) => [`до ${y}`, -i])],
  [
    'Часть тела',
    [
      ['Жизненно важные', -3],
      ['Череп', -7],
      ['Глаз', -9],
      ['Лицо', -5],
      ['Шея', -5],
      ['Пах', -3],
      ['Рука или нога', -2],
      ['Кисть или стопа', -4],
    ],
  ],
];
// части тела GURPS (Basic Set, с. 398–399): короткие названия и поправка к попаданию
const LOC_SHORT = [
  ['torso', 'Торс', 0],
  ['vitals', 'Жизненно важные', -3],
  ['skull', 'Череп', -7],
  ['eye', 'Глаз', -9],
  ['face', 'Лицо', -5],
  ['neck', 'Шея', -5],
  ['groin', 'Пах', -3],
  ['limb', 'Рука или нога', -2],
  ['ext', 'Кисть или стопа', -4],
  // правая и левая сторона — своя броня (четвертое поле — общая часть)
  ['rarm', 'Правая рука', -2, 'limb'],
  ['larm', 'Левая рука', -2, 'limb'],
  ['rleg', 'Правая нога', -2, 'limb'],
  ['lleg', 'Левая нога', -2, 'limb'],
  ['rhand', 'Правая кисть', -4, 'ext'],
  ['lhand', 'Левая кисть', -4, 'ext'],
  ['rfoot', 'Правая ступня', -4, 'ext'],
  ['lfoot', 'Левая ступня', -4, 'ext'],
];
const GTYPE = /(?:^|[\s\d)])(pi\+\+|pi\+|pi-|pi|cut|imp|burn|cor|tox|fat|cr)(?![a-z+-])/i;
// тип урона и делитель брони GURPS из строки урона («7d pi», «2d+1 cut (2)»); не GURPS — null
function gurpsHurt(raw, loc) {
  const s = String(raw || ''),
    m = s.match(GTYPE);
  if (!m) return null;
  return {
    g: 1,
    type: m[1].toLowerCase(),
    div: Number((s.match(/\((\d+(?:\.\d+)?)\)/) || [])[1]) || 1,
    loc: LOC_SHORT.some(x => x[0] === loc) ? loc : 'torso',
    // взрыв («6d cr ex»): рассеянного ранит без предела (Basic Set, с. 380)
    ...(/\bex\b/i.test(s) ? { ex: 1 } : {}),
  };
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-rolldmg]');
  if (!b) return;
  // очередь: урон по каждому попаданию — отдельной записью (у каждой своя кнопка «Нанести»)
  const n = Math.max(1, Math.min(100, Number(b.dataset.rollhits) || 1));
  for (let i = 1; i <= n; i++) rollDmgBtn(b, n > 1 ? ` (попадание ${i} из ${n})` : '');
});
function rollDmgBtn(b, suf) {
  // тип урона GURPS и часть тела: запись урона в чате получит кнопку «Нанести» с расчетом по СП цели
  const hurt = gurpsHurt(b.dataset.rolldmg, b.dataset.rolldloc || '');
  // боевое заклинание: какая СП защищает и оглушение молнией (spell-dmg.js) — для «Нанести»
  if (hurt && b.dataset.rolldsd) hurt.sd = b.dataset.rolldsd;
  // АвПП: школа урона атакующего (выбор в панели атаки, описание заклинания или предмета) — для «Нанести» из чата
  if (hurt && G$.AvSchools && b.dataset.rolldatk && G$.Table && G$.Table.now) {
    const D = G$.Table.now(),
      at = D.sc && D.sc.tokens.find(t => t.id === b.dataset.rolldatk),
      ach = at && at.charId && D.chars[at.charId];
    if (at && G$.capOf && (G$.chCap(ach, 'schools') || G$.capOf(D.sc.csys, 'schools'))) {
      hurt.sch = G$.AvSchools.schoolOf(at, { name: String(b.dataset.rolldmgt || '').replace(/\s*\([^)]*\)$/, '') }, ach);
      hurt.av = 1;
    }
  }
  // урон с размером кости (D&D и PF2: «1d4+3», «(1d6)*2+1d8») — как есть; GURPS («2d+1 cut», «6dx4») — кости d6
  const full = String(b.dataset.rolldmg).match(/^\s*([\d()+\-*×xdк\s]*\d[dк]\d+[\d()+\-*×xdк\s]*)/i);
  if (full)
    return rollAny({
      kind: 'expr',
      title: 'Урон: ' + b.dataset.rolldmgt + suf,
      expr: full[1].replace(/\s+/g, '').replace(/[×x](?=\d)/g, '*'),
      hurt,
    });
  const m = String(b.dataset.rolldmg).match(/(\d+)d(?:6)?([+-]\d+)?(?:\s*[x×*](\d+))?/);
  if (!m) return toast('Не понял урон: ' + b.dataset.rolldmg, 'bad');
  rollAny({
    kind: 'expr',
    title: 'Урон: ' + b.dataset.rolldmgt + suf,
    expr: m[3] ? `(${m[1]}d6${m[2] || ''})*${m[3]}` : `${m[1]}d6${m[2] || ''}`,
    ...dmgMin(b.dataset.rolldmg),
    hurt,
  });
}
// Броски прямо в тексте: [[/r 2d6+3]] или [[/r 2d6+3|Урон мечом]]; для GURPS [[/r 3d6 против 12|Зрение]].
// Работает в любом тексте, который показывается (лор, итоги сессий, заметки, тексты листа), кроме полей правки и <code> (образцы записи).
(function () {
  const RE = /\[\[\s*\/(?:r|б)\s+([^\]|]{1,60})(?:\|([^\]]{1,80}))?\]\]/gi,
    // ссылка-бросок по персонажу (как OtF в GURPS Game Aid): [[Скрытность -2]], [[ЛВ]], [[Уклонение]]; [[+2 прицел]] — в корзину
    OTF = /\[\[\s*([^\]/][^\]]{0,60}?)\s*\]\]/g;
  let t = 0;
  function scan(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n =>
          n.nodeValue.includes('[[') && !n.parentElement.closest('[contenteditable],textarea,input,script,style,code,.rl') ? 1 : 2,
      }),
      L = [];
    let n;
    while ((n = w.nextNode())) L.push(n);
    for (const n of L) {
      const v = n.nodeValue;
      RE.lastIndex = 0;
      OTF.lastIndex = 0;
      if (!RE.test(v) && !OTF.test(v)) continue;
      RE.lastIndex = 0;
      OTF.lastIndex = 0;
      const span = document.createElement('span');
      span.innerHTML = esc(v)
        .replace(
          RE,
          (m, ex, lb) =>
            HTM`<button type="button" class="rl" data-rl="${esc(ex.trim())}" data-rlt="${esc((lb || '').trim())}">${esc((lb || ex).trim())}\
              </button>`
        )
        .replace(OTF, (m, q) => {
          const x = q.trim(),
            md = /^[+\-−]\d/.test(x);
          return `<button type="button" class="rl rl-otf" data-otf="${x}" data-tip="${md ? 'В корзину модификаторов' : 'Бросок выбранного персонажа: лист или токен'}">${x}</button>`;
        });
      n.replaceWith(...span.childNodes);
    }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const v = document.body;
    new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        try {
          scan(v);
        } catch (e) {
          /* сбой не мешает работе: остается значение по умолчанию */
        }
      }, 120);
    }).observe(v, { childList: true, subtree: true, characterData: true });
  });
  document.addEventListener(
    'click',
    e => {
      const o = e.target.closest('.rl[data-otf]');
      if (o) {
        e.preventDefault();
        e.stopPropagation();
        return otfRun(o.dataset.otf);
      }
      const b = e.target.closest('.rl[data-rl]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const ex = b.dataset.rl,
        title = b.dataset.rlt || ex,
        g = ex.match(/^3d6?\s*(?:против|vs|<=?)\s*(-?\d+)$/i);
      try {
        if (g) rollAny({ kind: 'gurps', target: Number(g[1]), title });
        else rollAny({ kind: 'expr', expr: ex.replace(/\s+/g, ''), title });
      } catch (er) {
        toast('Не понял бросок: ' + ex, 'bad');
      }
    },
    true
  );
})();

// Ссылка-бросок: «+2 прицел» — в корзину; иначе атрибут, защита, навык или заклинание персонажа GURPS/АвПП
// (открытый лист или выбранный токен), с необязательной поправкой в конце: «Скрытность -2».
const OTF_ATR = {
  сл: ['st', 'СЛ'],
  лв: ['dx', 'ЛВ'],
  ин: ['iq', 'ИН'],
  зд: ['ht', 'ЗД'],
  воля: ['will', 'Воля'],
  восприятие: ['per', 'Восприятие'],
};
function otfFind(ch, q) {
  const G = G$.GURPS4,
    d = ch.data,
    S = G$.Sys && G$.Sys.now(ch.system),
    low = q.toLowerCase();
  if (OTF_ATR[low]) {
    const K = G.calc(d);
    return { target: K[OTF_ATR[low][0]], title: OTF_ATR[low][1], tags: ['attr', OTF_ATR[low][0]] };
  }
  if (/^(уклонение|парирование|блок)$/.test(low)) {
    const D = (S && G.defOf(S, d)) || {},
      v = { уклонение: D.dodge, парирование: D.parry, блок: D.block }[low];
    return v == null ? null : { target: v, title: q, tags: ['def'] };
  }
  const nm = (kind, x) => [x.name, x.en, x.ru, S && G.ruName ? G.ruName(S, kind, x) : ''].map(y => String(y || '').toLowerCase());
  for (const [list, kind] of [
    [d.skills, 's'],
    [d.spells, 'p'],
  ]) {
    const x = (list || []).find(y => nm(kind, y).includes(low));
    if (x) return { target: G.skillLevel(d, x).lvl, title: q, tags: ['skill'] };
  }
  return null;
}
function otfRun(q) {
  const s = String(q).trim(),
    mm = s.match(/^([+\-−]\d+)\s*(.*)$/);
  if (mm) {
    const v = Number(mm[1].replace('−', '-'));
    Basket.add(mm[2] || sign(v), v);
    return toast(`К следующему броску: ${mm[2] ? mm[2] + ' ' : ''}${sign(v)}`);
  }
  const ch = Basket.charFor();
  if (!ch || !G$.GURPS4 || !(G$.gurpsy && G$.gurpsy(ch.system)))
    return toast('Открой лист или выбери токен персонажа GURPS или АвПП', 'bad');
  const m2 = s.match(/^(.*?)\s*([+\-−]\d+)?$/),
    name = (m2[1] || '').trim(),
    mod = m2[2] ? Number(m2[2].replace('−', '-')) : 0,
    f = otfFind(ch, name);
  if (!f || f.target == null) return toast(`У ${ch.name} нет «${name}»`, 'bad');
  return rollAny({
    kind: 'gurps',
    title: `${ch.name}: ${f.title}`,
    target: f.target,
    who: ch.name,
    tags: f.tags,
    cid: ch.id,
    ...(mod ? { mods: [{ n: 'из ссылки', v: mod }] } : {}),
  });
}
// Окно подтверждения броска (настройка «Подтверждать бросок»): видно цель или модификатор и корзину, можно дописать поправку.
// Shift+клик бросает сразу.
function rollConfirm(sp) {
  const k = sp.kind || 'expr',
    bs = Basket.sum(),
    base = k === 'gurps' ? Number(sp.target) || 10 : Number(sp.mod) || 0;
  // малое окно у кнопки броска: цель или модификатор, поле «еще модификатор» и «Бросить»; из чего сложилось — под «Подробнее»
  const more = [
    Basket.items.length && k !== 'expr' ? `Модификаторы броска ${sign(bs)}: ${Basket.items.map(x => esc(x.name)).join(', ')}.` : '',
    sp.detail ? esc(sp.detail) + '.' : '',
    'Enter — бросить. Чтобы бросать без этого окна, жми на кнопку листа с Shift.',
  ].filter(Boolean);
  // атака GURPS: выбор части тела прямо здесь (поправка к цели, урон из чата пойдет туда же)
  const atkG = k === 'gurps' && (sp.tags || []).some(x => x === 'atk' || x === 'ratk'),
    locOf = () => LOC_SHORT.find(x => x[0] === ((box.querySelector('#rcLoc') || {}).value || sp.dloc || 'torso')) || LOC_SHORT[0];
  // GURPS: техники навыка этого броска (купленные и доступные без очков, gurps-tech-auto.js); выбор заменяет навык уровнем техники
  const TQ = k === 'gurps' && G$.TechAuto ? G$.TechAuto.forRoll(sp) : [],
    tqOf = () => TQ.find(x => x.key === ((box.querySelector('#rcTech') || {}).value || '')) || null,
    sgn0 = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
  // малое окно без затемнения: стол и чат остаются доступны, окно двигается за заголовок; Esc закрывает
  const old = $('#rcWin');
  if (old) old.remove();
  const box = h(
    HTM`<section class="rc-win" id="rcWin" role="dialog" aria-label="${esc(sp.title || 'Бросок')}"><header class="rc-h" data-tip="Перетащи, чтобы сдвинуть"><b>${esc(sp.title || 'Бросок')}</b><button type="button" class="x" data-rcx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">×</button></header>\
      <p class="rc-l">${
        k === 'gurps' ? `Цель <b>${base}</b>` : k === 'expr' ? `Бросок <b>${esc(sp.expr || '')}</b>` : `Модификатор <b>${sign(base)}</b>`
      }${Basket.items.length && k !== 'expr' ? ` <span class="muted">· модификаторы ${sign(bs)}</span>` : ''}${
        k === 'expr' ? '' : ` → итог <b id="rcTot">${k === 'gurps' ? base + bs : sign(base + bs)}</b>`
      }</p>\
      <div class="rc-row">${
        atkG
          ? `<label class="f rc-f">Куда<select id="rcLoc">${LOC_SHORT.map(
              ([id, n, p]) => `<option value="${id}"${id === (sp.dloc || 'torso') ? ' selected' : ''}>${n}${p ? ' ' + p : ''}</option>`
            ).join('')}</select></label>`
          : ''
      }${
        k === 'expr'
          ? ''
          : `<label class="f rc-f">Модификатор<span class="stepper"><button type="button" data-rcd="-1" data-tip="Меньше на 1" aria-label="Меньше на 1">−</button><input type="number" id="rcMod" value="0"><button type="button" data-rcd="1" data-tip="Больше на 1" aria-label="Больше на 1">+</button></span></label>`
      }${
        TQ.length
          ? `<label class="f rc-f">Техника<select id="rcTech"><option value="">Без техники</option>${TQ.map(
              x => `<option value="${esc(x.key)}">${esc(x.ru)}: ур. ${x.lvl} (${sgn0(x.d)})${x.own ? '' : ', 0 оч.'}</option>`
            ).join('')}</select></label>`
          : ''
      }<button type="button" class="btn" id="rcGo">Бросить</button></div>${
        // ближний бой GURPS: обманная атака (−2 к навыку за −1 к защитам цели, навык не ниже 10) и быстрый удар (две атаки по −6)
        atkG && !sp.ranged
          ? `<div class="rc-row rc-opts"><label class="f rc-f" data-tip="Basic Set, с. 369: за каждые −2 к навыку защиты цели −1; итог не ниже 10">Обманная<select id="rcDec">${[
              0, 1, 2, 3, 4,
            ]
              .map(n => `<option value="${n}">${n ? '−' + n + ' к защите (−' + 2 * n + ')' : 'нет'}</option>`)
              .join(
                ''
              )}</select></label><label class="chk sm" data-tip="Basic Set, с. 370: две атаки, обе −6"><input type="checkbox" id="rcRapid"><span>Быстрый удар</span></label></div>`
          : ''
      }\
      <details class="pop-more"><summary>Подробнее</summary>${more.map(x => `<p class="small muted">${x}</p>`).join('')}</details></section>`
  );
  document.body.appendChild(box);
  // у места нажатия, не выходя за край экрана
  const px = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, lastPt[0] - 40)),
    py = lastPt[1] + 12 + box.offsetHeight > innerHeight - 8 ? Math.max(8, lastPt[1] - 12 - box.offsetHeight) : lastPt[1] + 12;
  if (innerWidth > 600) {
    box.style.left = px + 'px';
    box.style.top = py + 'px';
  }
  const m = $('#rcMod', box),
    upd = () => {
      if (!m) return;
      const t = base + bs + (Number(m.value) || 0) + (atkG ? locOf()[2] : 0) + ((tqOf() || {}).d || 0);
      $('#rcTot', box).textContent = k === 'gurps' ? t : sign(t);
    };
  upd();
  if (m) {
    m.oninput = upd;
    setTimeout(() => m.select(), 30);
  }
  box.addEventListener('change', e => (e.target.id === 'rcLoc' || e.target.id === 'rcTech') && upd());
  box.addEventListener('click', e => {
    if (e.target.closest('[data-rcx]')) return box.remove();
    const b = e.target.closest('[data-rcd]');
    if (!b || !m) return;
    m.value = (Number(m.value) || 0) + Number(b.dataset.rcd);
    upd();
  });
  // перетаскивание за заголовок
  box.querySelector('.rc-h').addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const r = box.getBoundingClientRect(),
      ox = e.clientX - r.left,
      oy = e.clientY - r.top,
      mv = ev => {
        box.style.left = Math.max(0, Math.min(innerWidth - 60, ev.clientX - ox)) + 'px';
        box.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - oy)) + 'px';
      },
      up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
      };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  });
  const go = () => {
    const x = m ? Number(m.value) || 0 : 0,
      L = atkG ? locOf() : null,
      dec = Number(($('#rcDec', box) || {}).value) || 0,
      rapid = !!($('#rcRapid', box) || {}).checked;
    box.remove();
    const M = [...(sp.mods || []), ...(x ? [{ n: 'модификатор', v: x }] : [])];
    // техника: поправка к цели (уровень техники минус навык) и название в заголовке броска и в чате
    const tq = tqOf();
    if (tq) {
      M.push({ n: `техника «${tq.ru}» (уровень ${tq.lvl}${tq.own ? '' : ', без очков'})`, v: tq.d, tq: 1 });
      sp = { ...sp, title: `${sp.title || 'Бросок'} — ${tq.ru}`, techUsed: tq.ru };
    }
    if (dec) {
      // обманная атака не опускает итог ниже 10
      const eff = base + bs + x + (L ? L[2] : 0) + (rapid ? -6 : 0) + (tq ? tq.d : 0),
        d2 = Math.max(0, Math.min(dec, Math.floor((eff - 10) / 2)));
      if (d2 < dec) toast(`Обманная атака: навык не ниже 10 — только −${d2} к защите`, d2 ? '' : 'bad');
      if (d2) {
        M.push({ n: `обманная атака −${d2} к защите`, v: -2 * d2 });
        sp = { ...sp, dec: d2 };
      }
    }
    if (rapid) {
      M.push({ n: 'быстрый удар', v: -6 });
      const one = n =>
        rollAny({
          ...sp,
          mods: L ? [...M.filter(q => !q.loc), ...(L[2] ? [{ n: L[1].toLowerCase(), v: L[2], loc: 1 }] : [])] : M,
          ...(L ? { dloc: L[0] } : {}),
          title: `${sp.title || 'Атака'} (быстрый удар ${n} из 2)`,
        });
      one(1);
      return one(2);
    }
    if (L) {
      // часть тела, выбранная заранее (быстрое окно), заменяется выбранной здесь: штраф не вычитается дважды
      const old = (sp.mods || []).find(q => q.loc),
        title0 = old ? String(sp.title || '').replace(` (${old.n})`, '') : String(sp.title || '');
      return rollAny({
        ...sp,
        mods: [...M.filter(q => !q.loc), ...(L[2] ? [{ n: L[1].toLowerCase(), v: L[2], loc: 1 }] : [])],
        dloc: L[0],
        title: L[2] ? title0.replace(/(: [^:]*)?$/, ` (${L[1].toLowerCase()})$1`) : title0,
      });
    }
    rollAny(k === 'expr' ? sp : { ...sp, mods: M });
  };
  $('#rcGo', box).onclick = go;
  box.onkeydown = e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      return box.remove();
    }
    if (e.key === 'Enter' && !e.target.closest('summary, [data-rcd], [data-rcx], select')) {
      e.preventDefault();
      go();
    }
  };
  setTimeout(() => (m || $('#rcGo', box)).focus({ preventScroll: true }), 20);
}
// место последнего нажатия: окно подтверждения броска встает рядом
let lastPt = [innerWidth / 2, innerHeight / 3];
document.addEventListener('pointerdown', e => (lastPt = [e.clientX, e.clientY]), true);
api.kvGet('basketFx', []).then(v => {
  Basket.effects = v || [];
  Basket.paint();
});
api.kvGet('rollConfirm', false).then(v => {
  G$.ROLL_CONFIRM = !!v;
});
api.kvGet('rollPop', 'auto').then(v => {
  G$.ROLL_POP = ['auto', 'always', 'never'].includes(v) ? v : 'auto';
});
export {
  LOC_SHORT,
  gurpsHurt,
  Basket,
  Dice,
  ROLL_TAGS,
  TRAY_QUICK,
  die,
  face,
  parseExpr,
  partsHTML,
  rnd,
  roll,
  rollAny,
  rollConfirm,
  rollExpr,
  rollLog,
  showRoll,
  trayLog,
  trayOpen,
  dmgMin,
  roll3d6,
  ok3,
  crit3,
  cfail3,
};
