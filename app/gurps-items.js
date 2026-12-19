import { GURPS4 } from './gurps-core.js';
import { Inv, icoTag } from './util.js';
import { chCap } from './sys-ui.js';
import { G$ } from './reg.js';
// GURPS: шаг очков навыка, подгонка по фигуре, прочность предметов, обвесы, пол и кукла по расе, классы АвПП, фоны листа
// VTT Workshop © Sardor Isakhodjaev. Вынесено из gurps-core.js (tools/split-tail.js).
// Следующее число очков навыка при «+» и «−»: 1, 2, 4, далее +4; у универсального (Дж) — втрое: 3, 6, 12, далее +12
GURPS4.skillStep = (s, up) => {
  const k = GURPS4.diffOf(s) === 'w' ? 3 : 1,
    p = (Number(s.points) || 0) / k,
    // допустимые числа: 1, 2, 4, 8, 12…; с нестандартного (3, 6 — из файла) шаг идет к ближайшему допустимому
    n = up
      ? p < 1
        ? 1
        : p < 2
          ? 2
          : p < 4
            ? 4
            : Math.floor(p / 4) * 4 + 4
      : p > 8
        ? Math.ceil(p / 4) * 4 - 4
        : p > 4
          ? 4
          : p > 2
            ? 2
            : p > 1
              ? 1
              : 0;
  return Math.round(n * k);
};
// Подгонка одежды и доспеха по фигуре (Basic Set, с. 20, «Shopping for the Big, Tall, Thin, and Small»): при Skinny, Fat
// и Dwarfism вещь шьют на заказ за +10%, при Very Fat и Gigantism — за +20%. В большом городе на ТУ6+ готовое по фигуре
// можно найти — тогда наценку снимают, поправив цену в окне покупки. Возвращает { k, why } или null.
GURPS4.fit = (S, d, it) => {
  if (!d || !it) return null;
  const tg = (it.tags || []).join('|');
  if (!/Body Armor|Limb Armor|Clothing|Headgear|Gloves|Footwear/i.test(tg)) return null;
  const T = (d.traits || []).map(t => String(t.en || t.name || '').trim());
  const big = T.find(n => /^(Very Fat|Gigantism)$/i.test(n)),
    mid = T.find(n => /^(Skinny|Fat|Dwarfism)$/i.test(n));
  const n = big || mid;
  return n ? { k: big ? 1.2 : 1.1, why: `${big ? '+20%' : '+10%'} за подгонку по фигуре: ${n} (B20)` } : null;
};

// Прочность предмета (Basic Set, с. 483, «Damage to Objects»). ЕЖ: 4 × ∛вес (фунты) у сложных предметов (механизмы, огнестрел,
// приборы — Unliving) и 8 × ∛вес у цельных (клинки, топоры, щиты, дубины — Homogenous), округление вверх; ведущий может
// поправить. ЗД: 10 у механизмов, 12 у цельных. Свое значение у предмета (hpMax, ht) важнее расчетного.
GURPS4.objSolid = e => {
  const W = e.weapons || [],
    t = (e.tags || []).join(' ') + ' ' + (e.name || '');
  if (/shield|щит/i.test(t)) return true;
  if (W.some(w => /^(Guns|Beam|Gunner|Liquid Projector)/.test(((w.defaults || []).find(x => x.type === 'skill') || {}).name || '')))
    return false;
  return W.length > 0 && !W.some(w => w.shots && !/^T/i.test(String(w.shots)));
};
GURPS4.objHP = e => {
  if (Number(e.hpMax) > 0) return Number(e.hpMax);
  const w = GURPS4.lbs(e.weight) || 0;
  return Math.max(1, Math.ceil((GURPS4.objSolid(e) ? 8 : 4) * Math.cbrt(w) - 1e-9));
};
GURPS4.objHT = e => (Number(e.ht) > 0 ? Number(e.ht) : GURPS4.objSolid(e) ? 12 : 10);
// состояние по ЕЖ (с. 483): цел, поврежден (< 1/3), 0 и ниже — бросок ЗД при использовании, −ЕЖ — бросок на разрушение, −5×ЕЖ — уничтожен
GURPS4.objState = e => {
  const H = GURPS4.objHP(e),
    cur = H - (Number(e.hpLost) || 0);
  if (e.destroyed) return { cur, H, k: 'gone', txt: 'уничтожен' };
  if (e.disabled) return { cur, H, k: 'off', txt: 'выведен из строя' };
  if (cur <= -5 * H) return { cur, H, k: 'gone', txt: 'уничтожен' };
  if (cur <= -H) return { cur, H, k: 'crit', txt: 'на грани разрушения: бросок ЗД, при провале уничтожен' };
  if (cur <= 0) return { cur, H, k: 'bad', txt: 'сломан: бросок ЗД при каждом использовании' };
  if (cur < H / 3) return { cur, H, k: 'low', txt: 'поврежден: может работать хуже' };
  if (cur < H) return { cur, H, k: 'hurt', txt: 'поцарапан' };
  return { cur, H, k: 'ok', txt: 'цел' };
};

// Поправка к навыку от обвеса (лазерный прицел +1, B412): своя отметка attSk, модификатор gmentor («+1 к навыку»)
// или заметка («+1 to skill»). Прицел «+2 к точности только для прицельных выстрелов» навык не меняет.
GURPS4.attSk = a => {
  if (a.attSk != null) return Number(a.attSk) || 0;
  const fx = ((a.gcs || {}).fx || a.fx || []).join('; ') + '; ' + (a.notes || '');
  return [...fx.matchAll(/([+-]\d+)\s*(?:к навыку|к умению|to skill)/gi)].reduce((n, m) => n + Number(m[1]), 0);
};
// Сколько поправки из обвесов было вписано в само оружие при переносе из gmentor: в файле она стоит у вложенных
// предметов, а при переносе попадает в свойство «этому оружию». Вписанное = это свойство минус свой модификатор предмета
// (его XML хранится без вложенных предметов).
GURPS4.wskBaked = e => {
  if (e.wskAtt != null) return Number(e.wskAtt) || 0;
  const g = e.gcs || {};
  if (!g._gmx) return 0;
  const feat = (g.features || [])
      .filter(f => f.type === 'skill_bonus' && f.selection_type === 'this_weapon')
      .reduce((n, f) => n + (Number(f.amount) || 0), 0),
    own = [...String(g._gmx).matchAll(/<skill_level[^>]*>\s*([+-]?\d+)/g)].reduce((n, m) => n + Number(m[1]), 0);
  // gw — поправка качества из XML gmentor (grade.gw): она стоит в свойствах оружия, но это не обвесы
  return feat - own - (Number((e.grade || {}).gw) || 0);
};
// итог: своя поправка предмета (качество) без вписанной при переносе + обвесы, прикрепленные сейчас и не выведенные из строя
GURPS4.wskOf = (d, e) => {
  const L = d.equip || [];
  return (
    (Number(e.wsk) || 0) -
    GURPS4.wskBaked(e) +
    Inv.atts(L, e)
      .filter(a => !a.disabled && !a.destroyed)
      .reduce((n, a) => n + GURPS4.attSk(a), 0)
  );
};

// Пол персонажа ('m' | 'f' | ''): поле «Пол» в личных данных (оно же приходит из GCS и gmentor и меняется в «Текстах»),
// иначе c.gender — выбор при создании. Пол ставится при создании и меняется только в самом персонаже.
GURPS4.sexIn = c => {
  const f = ((c && c.facts) || []).find(x => /^пол$/i.test(String(x.k || '').trim()));
  return GURPS4.sexWord(f && f.v) || (c && (c.gender === 'm' || c.gender === 'f') ? c.gender : '');
};
// Кукла брони — по полу персонажа; пол не указан — мужская кукла (переключателя на кукле нет: решение автора 12.12.2026).
GURPS4.genderOf = c => GURPS4.sexIn(c) || 'm';
GURPS4.setGender = (c, g) => {
  c.gender = g === 'f' ? 'f' : 'm';
  c.facts = c.facts || [];
  let f = c.facts.find(x => /^пол$/i.test(String(x.k || '').trim()));
  if (!f) c.facts.push((f = { k: 'Пол', v: '' }));
  f.v = c.gender === 'f' ? 'женский' : 'мужской';
};
// картинка куклы: assets/doll/<раса>-<m|f>.webp; имена файлов латиницей (tools/ascii-names.js)
GURPS4.DOLL_RACE = {
  человек: 'human',
  дворф: 'dwarf',
  'ночной-эльф': 'night-elf',
  гном: 'gnome',
  дреней: 'draenei',
  'высший-эльф': 'high-elf',
  орк: 'orc',
  отрекшийся: 'forsaken',
  таурен: 'tauren',
  тролль: 'troll',
  'эльф-крови': 'blood-elf',
  гоблин: 'goblin',
  полуэльф: 'half-elf',
  'юный-дракон': 'young-dragon',
};
GURPS4.dollArt = c => {
  const d = (c && c.data) || {},
    id =
      (d.origin || {}).race ||
      String(d.raceName || '')
        .toLowerCase()
        .replace(/\s+/g, '-');
  let slug = GURPS4.DOLL_RACE[id] || 'human';
  // юный дракон ходит в облике одной из рас — кукла берется от нее
  if (slug === 'young-dragon') slug = d.dollForm || 'young-dragon';
  return `assets/doll/${slug}-${GURPS4.genderOf(c)}.webp`;
};
// облик юного дракона: в каком виде он ходит среди смертных (от этого зависит кукла брони)
GURPS4.isDragon = c => GURPS4.DOLL_RACE[(((c && c.data) || {}).origin || {}).race] === 'young-dragon';
GURPS4.DOLL_FORMS = Object.entries(GURPS4.DOLL_RACE)
  .filter(([, v]) => v !== 'young-dragon')
  .map(([k, v]) => [v, k.charAt(0).toUpperCase() + k.slice(1).replace(/-/g, ' ')]);
GURPS4.dollFormHtml = c =>
  GURPS4.isDragon(c)
    ? `<label class="f doll-form">Облик дракона<select data-gform="1" data-tip="В облике какой расы ходит дракон: от этого зависит кукла брони" aria-label="В облике какой расы ходит дракон: от этого зависит кукла брони"><option value="">— выбери облик —</option>${GURPS4.DOLL_FORMS.map(
        ([v, n]) => `<option value="${v}"${c.data.dollForm === v ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>`
    : '';

// «iq/h» → «ИН/Т»: атрибут и сложность одним языком (атрибут — сокращение листа, сложность — Л, С, Т, ОТ, Дж)
GURPS4.diffRu = s => {
  const [a, d] = String((s && s.difficulty) || s || '')
    .toLowerCase()
    .split('/');
  if (!d) return a ? GURPS4.DNAME[a] || a.toUpperCase() : '';
  return `${GURPS4.ANAME[a] || a.toUpperCase()}/${GURPS4.DNAME[d] || d.toUpperCase()}`;
};

// малый значок класса АвПП персонажа (art/classes/s0…s9, одноцветный при настройке «Иконки»): мини-лист, трекер, партия, списки.
// Порядок классов — как в app/systems/avpp/lib/avpp.json (classes[]); у других систем и без класса — пустая строка
GURPS4.AV_CLASSES = ['воин', 'паладин', 'охотник', 'разбойник', 'жрец', 'шаман', 'маг', 'чернокнижник', 'друид', 'разрушитель-чар'];
GURPS4.AV_CLASS_RU = ['Воин', 'Паладин', 'Охотник', 'Разбойник', 'Жрец', 'Шаман', 'Маг', 'Чернокнижник', 'Друид', 'Разрушитель чар'];
GURPS4.avClassIco = (c, cls = 'ico av-cls') => {
  // полный персонаж (data.origin) или строка списка (peek.acls)
  const i = chCap(c, 'classes') ? GURPS4.AV_CLASSES.indexOf(((c.data || {}).origin || {}).cls || (c.peek || {}).acls) : -1;
  return i < 0 ? '' : icoTag(`systems/avpp/art/classes/c${i}.webp`, cls, ` title="${GURPS4.AV_CLASS_RU[i]}"`);
};

// фон листа по классу и расе (АвПП): assets/sheet-bg/class-<имя>.webp, затем race-<имя>.webp; нет файла — фона нет
GURPS4.CLASS_SLUG = {
  воин: 'warrior',
  паладин: 'paladin',
  охотник: 'hunter',
  разбойник: 'rogue',
  жрец: 'priest',
  шаман: 'shaman',
  маг: 'mage',
  чернокнижник: 'warlock',
  друид: 'druid',
  'разрушитель-чар': 'spellbreaker',
};
GURPS4.sheetBgList = c => {
  const o = ((c && c.data) || {}).origin || {},
    out = [];
  if (GURPS4.CLASS_SLUG[o.cls]) out.push(`assets/sheet-bg/class-${GURPS4.CLASS_SLUG[o.cls]}.webp`);
  if (GURPS4.DOLL_RACE[o.race]) out.push(`assets/sheet-bg/race-${GURPS4.DOLL_RACE[o.race]}.webp`);
  return out;
};
// фон листа на странице ставит gurps-view.js (sheetBg): движок правил страницы не касается
// Прибавки к урону строки оружия (GURPS4.weapons): точило или грузило на оружии (АвПП: «+1 к режущему и проникающему урону до конца
// первого боя» — w.coat.dmg, item-use.js) и Мастер оружия (Basic Set, с. 99): +1 за кубик базового укола или замаха при навыке
// ЛВ+1, +2 за кубик при ЛВ+2 и выше — только мускульное оружие (урон от thr или sw), специализация называет навык или само оружие;
// большие прибавки переводятся в кубики (B269)
const DTYPE = /(pi\+\+|pi\+|pi-|pi|cut|imp|burn|cor|tox|fat|cr)(?![a-z])/i;
GURPS4.dmgAdd = (d, e, w, dmg, C, skn) => {
  const m = String(dmg || '').match(/^(\d+)d([+-]\d+)?(.*)$/);
  if (!m || !e) return dmg;
  const ty = ((m[3].match(DTYPE) || [])[1] || '').toLowerCase(),
    cd = (e.coat && e.coat.dmg) || {};
  let add = (cd.all || 0) + (cd[ty] || 0);
  if (!e.trait && /^\s*(thr|sw)\b/i.test(String(w.damage || '')) && skn) {
    const o = (d.skills || []).find(x => !x.tech && (x.name === skn || x.en === skn)),
      rel = o ? (GURPS4.skillLevel(d, o, C).lvl || 0) - C.dx : 0,
      keys = [skn, o && o.ru, e.name, e.ru, e.en].filter(Boolean).map(x => String(x).toLowerCase()),
      wm = (d.traits || []).find(t => {
        const sp = (String(t.name || '').match(/^Weapon Master\s*\((.+)\)\s*$/i) || [])[1];
        return !t.disabled && sp && !/@/.test(sp) && keys.some(k => sp.toLowerCase().includes(k));
      });
    if (wm && rel >= 1) add += (rel >= 2 ? 2 : 1) * Number(m[1]);
  }
  let n = Number(m[1]),
    k = (Number(m[2]) || 0) + add;
  // необязательное правило B269 (как в GMentor): +4 к урону — это +1к, +7 — +2к; 2к+5 → 3к+1. Прибавки «за кубик» — до перевода.
  // Выключается в настройках («Прибавки к урону — в кубики», Qol dieAdds)
  if (!(G$.Qol && G$.Qol.get && G$.Qol.get('dieAdds') === false)) while (k >= 4) [n, k] = k >= 7 ? [n + 2, k - 7] : [n + 1, k - 4];
  return `${n}d${k ? (k > 0 ? '+' : '') + k : ''}${m[3]}`;
};
