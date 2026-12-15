// Одна таблица команд для чата, строки команд стола и панели быстрых действий (как чат-команды GURPS Game Aid).
// Команда: [имена, справка, обработчик(аргументы, ctx)]; ctx.who — от чьего имени, ctx.sel — выбранные токены.
// Чат сначала разбирает свои (/r, /g, /me, /w…), остальное — здесь; строка стола — наоборот.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { toast, smartHit, rollExpr, ok3, roll3d6 } from './util.js';
import { collisionDice } from './combat.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';

const K = () => (G$.Table && G$.Table.kit) || null;
const on = () => !!(TS.sc && TS.root && TS.root.isConnected);
const chOf = t => (t && t.charId && TS.chars && TS.chars[t.charId]) || null;
const say = (text, who = 'Команда', vis = 'open') => G$.Chat && G$.Chat.add({ kind: 'sys', who, text, vis });
const selected = () => (TS.multi && TS.multi.length ? TS.multi : TS.sel ? [TS.sel] : []);
const pcs = () => (TS.sc ? TS.sc.tokens.filter(t => t.charId && !t.hidden && (t.pc || (chOf(t) && !chOf(t).npc))) : []);
const num = s => Number(String(s || '').replace('−', '-'));
// /bleed и /poison из кнопки записи чата: «id:<токен>» — этот токен вместо выбранных; «skip» — пропустить накопленные проверки
const ongTargets = a => {
  const m = String(a || '').match(/id:(\S+)/);
  return m ? (TS.sc ? TS.sc.tokens.filter(t => t.id === m[1]) : []) : selected();
};
const ongSkip = a => /(^|\s)(skip|пропуск\S*)(\s|$)/i.test(String(a || ''));
const nameHit = (list, q, f = x => x.name) => {
  const s = String(q || '').toLowerCase();
  return list.find(x => String(f(x) || '').toLowerCase() === s) || list.find(x => smartHit(String(f(x) || ''), s));
};
// срок для /status: «2 хода», «3 раунда», «5 мин», «1 ч», «до конца боя»
function durOf(s) {
  const m = String(s || '').match(/(\d+)\s*(ход|раунд|мин|ч)/i);
  if (/до конца боя/i.test(s)) return { n: 1, unit: 'combat' };
  if (!m) return null;
  const n = Number(m[1]),
    u = m[2].toLowerCase();
  const now = Number(TS.sc && TS.sc.wmin) || 0;
  if (u === 'мин') return { n, unit: 'min', exp: now + n, now };
  if (u === 'ч') return { n, unit: 'hour', exp: now + n * 60, now };
  if (u === 'раунд') return { rounds: n };
  return { n, unit: 'turn', until: 'end', who: 'self' };
}
const CMDS = [
  [['hp', 'хп'], '/hp -5 — урон (или +3 лечение) выбранному токену', a => K() && K().command('/hp ' + a)],
  [['fp', 'еу'], '/fp -2 — ЕУ персонажа GURPS', a => K() && K().command('/fp ' + a)],
  [['mook', 'статист'], '/mook Орк 12 — новый статист с хитами', a => K() && K().command('/mook ' + a)],
  [
    ['status', 'st', 'сост'],
    '/status Шок [2 хода | 3 раунда | 5 мин | 1 ч | до конца боя] — поставить или снять состояние выбранным',
    a => {
      const L = selected();
      if (!L.length) return toast('Сначала выбери токен', 'bad');
      const dur = durOf(a),
        nm = String(a)
          .replace(/(\d+)\s*(ход\S*|раунд\S*|мин\S*|ч\S*)|до конца боя/gi, '')
          .trim();
      for (const t of L) {
        const ch = chOf(t),
          C = G$.Conds,
          eng = C.eng(ch ? ch.system : TS.sc.csys),
          h = ch ? ch.data : t,
          d = nameHit(C.list(eng), nm);
        if (!d) return toast(`Нет состояния «${nm}»`, 'bad');
        if (C.get(h).some(x => x.id === d.id) && !dur) C.remove(h, d.id);
        else {
          C.add(eng, h, d.id);
          if (dur && dur.rounds) C.get(h).find(x => x.id === d.id).rounds = dur.rounds;
          else if (dur) C.setDur(h, d.id, dur);
        }
        if (ch) Chars.save(ch);
      }
      const k = K();
      if (k) (k.save(), k.panel(), k.draw());
    },
  ],
  [
    ['everyone', 'всем'],
    '/everyone /fp -1 — команда каждому персонажу игроков на сцене',
    async a => {
      if (!on()) return toast('Открой стол', 'bad');
      const keep = TS.sel,
        keepM = TS.multi;
      for (const t of pcs()) {
        TS.sel = t;
        TS.multi = [];
        await run(a);
      }
      TS.sel = keep;
      TS.multi = keepM;
    },
  ],
  [
    ['if', 'если'],
    '/if 12 /status Шок | /hp -2 — бросок 3d6 против числа: успех — первая команда, провал — вторая',
    async (a, ctx) => {
      const m = String(a).match(/^(-?\d+)\s+([\s\S]*)$/);
      if (!m) return toast('Формат: /if 12 команда | команда', 'bad');
      const [ok, bad] = m[2].split('|').map(x => x.trim()),
        r = roll3d6(),
        tg = Number(m[1]),
        win = ok3(r, tg);
      say(`3d6 = ${r} против ${tg}: ${win ? 'успех' : 'провал'}`, ctx.who || 'Если');
      const next = win ? ok : bad;
      if (next) await run(next, ctx);
    },
  ],
  [
    ['sendmb', 'всемод'],
    '/sendmb Темно -3 — модификатор ведущего в корзины всех игроков',
    a => {
      const m = String(a).match(/^(.*?)\s*([+-−]?\d+)\s*$/);
      if (!m || !Net.has('mod')) return toast('Формат: /sendmb Название -3 (сетевая игра ведущего)', 'bad');
      Net.send('mod', { name: m[1] || 'Модификатор ведущего', v: num(m[2]) });
      toast(`Всем игрокам: ${m[1] || 'модификатор'} ${m[2]}`);
    },
  ],
  [['uses', 'заряды'], '/uses Аптечка -1 — заряды (использования) предмета выбранного персонажа', a => itemAdj(a, 'uses')],
  [['qty', 'кол'], '/qty Стрела -3 — количество предмета выбранного персонажа', a => itemAdj(a, 'qty')],
  [
    ['li', 'свет'],
    '/li 4 [8] — свет на выбранный токен: яркий и тусклый, клеток (/li 0 — погасить)',
    a => {
      const [b, d] = String(a).split(/\s+/).map(num);
      for (const t of selected())
        t.light = Number(b) > 0 ? { ...(t.light || {}), bright: b, dim: Number(d) || b * 2 } : { ...(t.light || {}), bright: 0, dim: 0 };
      TS.dirtyVis = true;
      const k = K();
      if (k) (k.save(), k.draw());
    },
  ],
  [
    ['show', 'сравнить'],
    '/show Скрытность — уровни навыка у персонажей сцены',
    a => {
      const G = G$.GURPS4,
        rows = [];
      for (const t of pcs()) {
        const ch = chOf(t);
        if (!ch || !G || !gurpsy(ch.system)) continue;
        const sk =
          nameHit(ch.data.skills || [], a, s => s.ru || G.ruName(G$.Sys.now(ch.system), 's', s) || s.name) ||
          nameHit(ch.data.skills || [], a);
        rows.push(`${ch.name}: ${sk ? G.skillLevel(ch.data, sk).lvl : '—'}`);
      }
      say(rows.length ? rows.join('\n') : 'На сцене нет персонажей GURPS', `Навык: ${a}`);
    },
  ],
  [
    ['select', 'выбрать'],
    '/select Орк — выбрать токен по имени',
    a => {
      const t = TS.sc && nameHit(TS.sc.tokens, a);
      if (!t) return toast(`Нет токена «${a}»`, 'bad');
      TS.sel = t;
      TS.multi = [];
      const k = K();
      if (k) (k.panel(), k.draw());
    },
  ],
  [
    ['man', 'маневр'],
    '/man Атака — маневр выбранного токена GURPS',
    a => {
      const M = G$.MAN || {},
        k0 =
          Object.keys(M).find(k => k && String(M[k][0]).toLowerCase() === String(a).toLowerCase()) ||
          Object.keys(M).find(k => k && smartHit(M[k][0], String(a).toLowerCase()));
      if (!k0) return toast(`Нет маневра «${a}»`, 'bad');
      for (const t of selected()) t.man = k0;
      const k = K();
      if (k) (k.save(), k.panel(), k.draw());
      toast(`Маневр: ${M[k0][0]}`);
    },
  ],
  [
    ['tr', 'ресурс'],
    '/tr Энергия -2 — свой ресурс персонажа (лист GURPS → «Ресурсы»)',
    a => {
      const m = String(a).match(/^(.*?)\s*([+-−]?\d+)\s*$/),
        t = selected()[0],
        ch = chOf(t) || (G$.state && G$.state.char);
      if (!m || !ch) return toast('Формат: /tr Имя -2, нужен выбранный персонаж', 'bad');
      const R = nameHit(ch.data.res || [], m[1]);
      if (!R) return toast(`У ${ch.name} нет ресурса «${m[1]}»`, 'bad');
      R.v = Math.max(R.min ?? -Infinity, Math.min(R.max ?? Infinity, (Number(R.v) || 0) + num(m[2])));
      Chars.save(ch);
      say(`${R.name}: ${R.v}${R.max != null ? ' из ' + R.max : ''}`, ch.name);
    },
  ],
  [
    ['fc', 'frightcheck', 'страх'],
    '/fc [-3] — проверка страха выбранным персонажам GURPS',
    a => {
      const L = selected().map(chOf).filter(Boolean);
      if (!L.length && G$.state && G$.state.char) L.push(G$.state.char);
      if (!G$.Fright) return;
      if (String(a).trim()) for (const c of L) G$.Fright.check(c, num(a), 'поправка');
      else G$.Fright.open(L);
    },
  ],
  [
    ['slam', 'таран'],
    '/slam — таран выбранным токеном по цели (T): урон обоим по скорости за ход (Basic Set, с. 371)',
    () => {
      const t = selected()[0],
        g = TS.sc && TS.sc.tokens.find(x => x.id === (TS.tgts || [])[0]);
      if (!t || !g || !K()) return toast('Выбери тарана и отметь цель клавишей T', 'bad');
      return slam(t, g);
    },
  ],
  [
    ['fall', 'падение'],
    '/fall 10 [мягкая] — падение выбранных токенов GURPS на 10 ярдов: дробящий урон (Basic Set, с. 430–431), мягкая поверхность — без удвоения ЕЖ',
    a => {
      const m = String(a).match(/(\d+(?:[.,]\d+)?)/),
        L = selected();
      if (!m || !L.length || !K()) return toast('Формат: /fall 10 [мягкая]; нужен выбранный токен', 'bad');
      return fallTo(L, num(String(m[1]).replace(',', '.')), /мягк|soft|вод|сен|болот/i.test(String(a)));
    },
  ],
  [
    ['stealth', 'скрытность'],
    '/stealth [+2] — бросок Скрытности выбранных персонажей GURPS (Basic Set, с. 222): нагрузка, движение за ход быстрее Хода 1 −5, кашель — нельзя',
    a => {
      const G = G$.GURPS4,
        L = selected().filter(t => chOf(t) && gurpsy(chOf(t).system));
      if (!L.length || !G || !G.stealth) return toast('Выбери токен персонажа GURPS', 'bad');
      const m = num(String(a).trim()) || 0;
      for (const t of L) {
        const ch = chOf(t),
          moved = Number(((G$.TurnAct && G$.TurnAct.ta(t)) || {}).moved) || 0,
          S = G.stealth(ch.data, moved);
        if (S.v == null) {
          say(S.why.join(', '), ch.name);
          continue;
        }
        const r = roll3d6(),
          tg = S.v + m;
        say(
          `Скрытность: 3d6 = ${r} против ${tg} (${[...S.why, ...(m ? [`поправка ${m > 0 ? '+' : ''}${m}`] : [])].join(', ')}) — ${ok3(r, tg) ? 'успех' : 'провал'}. Против часового — Быстрое состязание с его Восприятием; против тонкого нюха −5 (решает ведущий)`,
          ch.name
        );
      }
    },
  ],
  [
    ['bleed', 'кровь'],
    '/bleed [skip] — кровотечение GURPS выбранных токенов: накопленные проверки ЗД (или одна сейчас), skip — пропустить (Basic Set, с. 420); раз в минуту по часам сцены в чат приходит запись с кнопками',
    a => {
      const L = ongTargets(a),
        O = G$.Ongoing;
      if (!L.length || !O) return toast('Выбери токен с состоянием «Кровотечение»', 'bad');
      const n = L.filter(t => O.gurpsNow(t, 'bleeding', ongSkip(a))).length;
      if (!n) toast('У выбранных нет кровотечения GURPS', 'bad');
    },
  ],
  [
    ['poison', 'яд'],
    '/poison [skip] — яд GURPS выбранных токенов: накопленные циклы (или один сейчас), skip — пропустить (Basic Set, с. 437–439); цикл по часам сцены — запись с кнопками в чате',
    a => {
      const L = ongTargets(a),
        O = G$.Ongoing;
      if (!L.length || !O) return toast('Выбери токен с состоянием «Отравлен»', 'bad');
      const n = L.filter(t => O.gurpsNow(t, 'poisoned', ongSkip(a))).length;
      if (!n) toast('У выбранных нет яда GURPS', 'bad');
    },
  ],
  [
    ['pause', 'пауза'],
    '/pause — пауза игры для игроков',
    () => {
      if (!TS.sc) return;
      TS.sc.paused = !TS.sc.paused;
      if (!TS.sc.paused) delete TS.sc.paused;
      const k = K();
      if (k) (k.save(), k.draw());
      toast(TS.sc.paused ? 'Пауза' : 'Игра продолжается');
    },
  ],
  [
    ['dr', 'сп'],
    '/dr [корпус | череп | лицо | шея | пах | конечность | кисть | глаз | жизненно | правая рука | левая нога …] — СП выбранных персонажей GURPS',
    a => {
      const L = selected().map(t => [t, chOf(t)]),
        G = G$.GURPS4;
      if (G$.state && G$.state.view === 'char' && G$.state.char) L.splice(0, L.length, [null, G$.state.char]);
      if (!L.length || !G) return toast('Выбери токен персонажа GURPS или открой его лист', 'bad');
      const loc = Object.entries(DRL).find(([re]) => new RegExp(re, 'i').test(a))?.[1] || (String(a).trim() ? '' : 'torso');
      if (!loc) return toast('Не знаю такую часть тела: ' + a, 'bad');
      const out = L.map(([t, ch]) => {
        if (!ch || !gurpsy(ch.system)) return `${(t && t.name) || '?'}: СП ${(t && t.dr) || 0}`;
        const all = G.drAt(ch.data, loc, ''),
          by = ['cr', 'cut', 'imp', 'pi', 'burn', 'cor', 'tox'].map(k => [k, G.drAt(ch.data, loc, k)]).filter(([, v]) => v !== all);
        return `${ch.name}: СП ${all}${by.length ? ' (' + by.map(([k, v]) => `${k} ${v}`).join(', ') + ')' : ''}`;
      });
      say(`СП, ${DRN[loc]}:${String.fromCharCode(10)}${out.join(String.fromCharCode(10))}`, 'СП');
    },
  ],
  [
    ['mod', 'мод'],
    '/mod +2 прицел — модификатор к следующему броску (в корзину)',
    a => {
      const m = String(a).match(/^([+\-−]?\d+)\s*(.*)$/);
      if (!m || !G$.Basket) return toast('Формат: /mod +2 прицел', 'bad');
      const v = num(m[1]);
      G$.Basket.add(m[2] || (v > 0 ? '+' + v : String(v)), v);
      toast(`К следующему броску: ${m[2] ? m[2] + ' ' : ''}${v > 0 ? '+' + v : v}`);
    },
  ],
  [
    ['rolltable', 'таблица'],
    '/rolltable Встречи в лесу [2] — бросок по случайной таблице',
    async a => {
      const m = String(a).match(/^(.*?)(?:\s+(\d+))?$/);
      if (!G$.RTables || !m[1]) return toast('Укажи имя таблицы', 'bad');
      const r = await G$.RTables.roll(m[1].trim(), Math.min(20, Number(m[2]) || 1));
      if (!r) toast('Нет таблицы «' + m[1].trim() + '»', 'bad');
    },
  ],
  [
    ['anim', 'эффект'],
    '/anim огонь [луч | конус] — магический эффект от выбранного токена к цели',
    a => {
      const sc = TS.sc,
        from = selected()[0],
        to = sc && sc.tokens.find(t => t.id === (TS.tgts || [])[0]);
      if (!from || !to || !G$.SpellFx) return toast('Нужен выбранный токен и цель (T)', 'bad');
      const fx = G$.SpellFx.spellFx({ name: a }, { force: true });
      if (/луч|beam|молни/i.test(a)) fx.k = 'beam';
      else if (/конус|cone|струя/i.test(a)) fx.k = 'cone';
      if (!G$.SpellFx.play(fx, from, to)) toast('Эффект не показан: стол закрыт', 'bad');
    },
  ],
  [
    ['wait', 'ждать'],
    '/wait 2 — пауза в цепочке команд (секунды; больше 50 — миллисекунды)',
    a => new Promise(r => setTimeout(r, Math.min(30000, (n => (n > 50 ? n : n * 1000))(Math.max(0, num(a) || 1))))),
  ],
  [
    ['sound', 'звук'],
    '/sound Взрыв — звук саундпада, свой эффект или набор обстановки; /sound стоп — тишина',
    async a => {
      if (!G$.Sound || !G$.Sound.playName) return;
      const n = await G$.Sound.playName(a);
      if (!n) toast('Нет звука «' + a + '»', 'bad');
    },
  ],
];
// части тела для /dr: слово → ключ СП (engine-gurps.js, DRLOC)
const DRL = {
  'корп|торс|torso': 'torso',
  'жизн|vital': 'vitals',
  'череп|skull|голов': 'skull',
  'глаз|eye': 'eye',
  'лиц|face': 'face',
  'ше[яи]|neck': 'neck',
  'пах|groin': 'groin',
  'прав\\S* кист|right hand': 'rhand',
  'лев\\S* кист|left hand': 'lhand',
  'прав\\S* ступн|right foot': 'rfoot',
  'лев\\S* ступн|left foot': 'lfoot',
  'прав\\S* рук|right arm': 'rarm',
  'лев\\S* рук|left arm': 'larm',
  'прав\\S* ног|right leg': 'rleg',
  'лев\\S* ног|left leg': 'lleg',
  'кист|ступн|hand|foot': 'ext',
  'рук|ног|конеч|arm|leg|limb': 'limb',
};
const DRN = {
  torso: 'корпус',
  vitals: 'жизненно важные органы',
  skull: 'череп',
  eye: 'глаз',
  face: 'лицо',
  neck: 'шея',
  groin: 'пах',
  ext: 'кисть и ступня',
  limb: 'конечности',
  rarm: 'правая рука',
  larm: 'левая рука',
  rleg: 'правая нога',
  lleg: 'левая нога',
  rhand: 'правая кисть',
  lhand: 'левая кисть',
  rfoot: 'правая ступня',
  lfoot: 'левая ступня',
};
// таран (Basic Set, с. 371): оба получают дробящий урон — кубиков (ЕЖ × скорость) / 100 своего тела, скорость — пройдено
// за ход; урон тарана не меньше урона цели — цель бросает ЛВ или падает, вдвое больше — падает сама; вдвое меньше — падает таран
function slam(t, g) {
  const A = G$.Actor,
    a = A.actorOf(t),
    b = A.actorOf(g),
    v = Math.max(1, Math.round(Number((G$.TurnAct ? G$.TurnAct.ta(t) : {}).moved) || 1)),
    hpA = (a.hp() || {}).max || 10,
    hpB = (b.hp() || {}).max || 10,
    dA = collisionDice(hpA, v),
    dB = collisionDice(hpB, v),
    r = s => (s ? Math.max(0, rollExpr(String(s).replace(/d(?!\d)/g, 'd6')).total) : 0),
    xa = r(dA),
    xb = r(dB),
    k = K(),
    L = [`Таран на скорости ${v}: ${a.name} ${dA || '0'} = ${xa}, ${b.name} ${dB || '0'} = ${xb}`];
  // урон по СП корпуса через общий путь (GURPS: СП торса)
  const hit = (tok, ch, n) => {
    if (!n) return;
    let inj = n;
    if (G$.GURPS4 && G$.GURPS4.injury) {
      // СП торса и ЕЖ — общая сборка для травмы (GURPS4.injOpts); у листа другой системы ЕЖ — по actorOf
      const gd = G$.GURPS4.gData(ch),
        O = G$.GURPS4.injOpts(tok, gd, 'torso', 'cr');
      inj = G$.GURPS4.injury({
        dmg: n,
        type: 'cr',
        dr: O.dr,
        loc: 'torso',
        hp: gd || !ch ? O.hp : (G$.Actor.actorOf(tok).hp() || {}).max,
      }).inj;
    }
    if (inj > 0 && k) L.push(`${tok.name}: травма ${inj}`, ...k.injure(tok, inj, { noSave: true }));
  };
  hit(g, b.ch, xa);
  hit(t, a.ch, xb);
  const C = G$.Conds,
    fall = (tok, ch) => {
      const h = ch ? ch.data : tok;
      if (C && !C.has(h, 'prone')) C.add(C.eng(ch ? ch.system : TS.sc.csys), h, 'prone');
    };
  if (xa >= 2 * xb && xa > 0) (fall(g, b.ch), L.push(`${b.name} сбит с ног`));
  else if (xb >= 2 * xa && xb > 0) (fall(t, a.ch), L.push(`${a.name} падает сам`));
  else if (xa >= xb) L.push(`${b.name}: бросок ЛВ, иначе падает`);
  say(L.join(String.fromCharCode(10)), 'Таран');
  if (k) (k.save(), k.panel(), k.draw());
}
// скорость падения (Basic Set, с. 431, «Falling Velocity Table»): [до скольки ярдов, ярд/с]; дальше — корень из 21,4 × высота
const FALLV = [
  [1, 5],
  [2, 7],
  [3, 8],
  [4, 9],
  [5, 10],
  [6, 11],
  [7, 12],
  [8, 13],
  [9, 14],
  [11, 15],
  [12, 16],
  [14, 17],
  [15, 18],
  [17, 19],
  [19, 20],
  [21, 21],
  [23, 22],
  [25, 23],
  [27, 24],
  [29, 25],
  [32, 26],
  [34, 27],
  [37, 28],
  [39, 29],
  [42, 30],
  [45, 31],
  [48, 32],
  [51, 33],
  [54, 34],
  [57, 35],
  [61, 36],
  [64, 37],
  [67, 38],
  [71, 39],
  [75, 40],
  [79, 41],
  [82, 42],
  [86, 43],
  [90, 44],
  [95, 45],
  [99, 46],
  [103, 47],
  [108, 48],
  [112, 49],
];
const fallVel = yd => {
  const d = Math.max(0, Number(yd) || 0);
  if (!d) return 0;
  const r = FALLV.find(x => d <= x[0]);
  return r ? r[1] : Math.round(Math.sqrt(21.4 * d));
};
// падение (с. 430–431): столкновение с землей; твердая поверхность — вдвое больше ЕЖ падающего; урон дробящий, СП торса
function fallTo(list, yd, soft) {
  const v = fallVel(yd),
    k = K(),
    r = x => (x ? Math.max(0, rollExpr(String(x).replace(/d(?!\d)/g, 'd6')).total) : 0),
    L = [`Падение на ${yd} яр.: скорость ${v} яр/с${soft ? ', мягкая поверхность' : ', твердая поверхность (ЕЖ ×2)'}`];
  if (v > 60) L.push('Это выше предела скорости человека (60–100 яр/с, с. 431): предел решает ведущий');
  for (const t of list) {
    const A = G$.Actor.actorOf(t),
      ch = A.ch,
      hp = (A.hp() || {}).max || Number((t.hp || {}).max) || 10,
      dice = collisionDice(hp * (soft ? 1 : 2), v),
      n = r(dice),
      dr = G$.GURPS4 ? G$.GURPS4.injOpts(t, G$.GURPS4.gData(ch), 'torso', 'cr').dr : Number(t.dr) || 0,
      inj = G$.GURPS4 && G$.GURPS4.injury ? G$.GURPS4.injury({ dmg: n, type: 'cr', dr, loc: 'torso', hp }).inj : Math.max(0, n - dr);
    L.push(`${t.name}: ${dice || '0'} = ${n}${dr ? ', СП ' + dr : ''}, травма ${inj}`);
    if (inj > 0) L.push(...k.injure(t, inj, { noSave: true, gurps: true }));
  }
  say(L.join(String.fromCharCode(10)), 'Падение');
  k.save();
  k.panel();
  k.draw();
}
// изменить счетчик предмета выбранного персонажа (или открытого листа)
function itemAdj(a, key) {
  const m = String(a).match(/^(.*?)\s*([+-−]?\d+)\s*$/),
    t = selected()[0],
    ch = chOf(t) || (G$.state && G$.state.char);
  if (!m || !ch) return toast('Формат: имя предмета и число; нужен выбранный персонаж', 'bad');
  const it = nameHit(ch.data.equip || [], m[1], x => x.ru || x.name);
  if (!it) return toast(`У ${ch.name} нет «${m[1]}»`, 'bad');
  const k = key === 'qty' ? (it.qty != null ? 'qty' : 'quantity') : 'uses';
  it[k] = Math.max(0, (Number(it[k]) || 0) + num(m[2]));
  Chars.save(ch);
  say(`${it.ru || it.name}: ${key === 'qty' ? 'количество' : 'заряды'} ${it[k]}`, ch.name);
}
const find = c => CMDS.find(([n]) => n.includes(String(c).toLowerCase()));
// выполнить строку: «/команда аргументы»; false — такой команды нет
async function run(line, ctx = {}) {
  // несколько строк — цепочка команд по очереди (с /wait между ними)
  const lines = String(line || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    let any = false;
    for (const l of lines) any = (await run(l, ctx)) || any;
    return any;
  }
  const m = String(line || '')
    .trim()
    .match(/^\/(\S+)\s*([\s\S]*)$/);
  if (!m) return false;
  const C = find(m[1]);
  if (!C) {
    // чат: броски, реплики, шепот
    if (G$.Chat && G$.Chat.send) return (G$.Chat.send(line, ctx.who), true);
    return false;
  }
  await C[2](m[2].trim(), ctx);
  return true;
}
const help = () => CMDS.map(([n, h]) => `/${n[0]} — ${h.replace(/^\/\S+\s*/, '')}`);
const Commands = { run, find, help, CMDS };
reg({ Commands: () => Commands });
export { Commands };
