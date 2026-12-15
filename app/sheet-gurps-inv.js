import { HTM, Inv, esc, icon, toast, toastAct, toastUndo, askOk, askText, escLayer } from './util.js';
import { G$, reg } from './reg.js';
import { Sel } from './ui-select.js';
import { icoSrc } from './icons.js';
import { gearOf, MATS, PARTS } from './gurps-gear-kind.js';
import { Wear } from './gurps-wear.js';
import './wv-icons.js';
import { Limbs } from './gurps-limbs.js';
import { sysCap } from './sys-ui.js';
// Лист GURPS и АвПП, вид «Инвентарь» в духе инвентаря «Ведьмака 3» (решение автора 13.12.2026): сверху деньги, нагрузка и очки,
// листание разделов листа «◀ … ▶»; слева сетка вещей с фильтрами и контейнерами, в центре манекен по расе и полу или свой арт
// в полный рост (C.fullArt), вокруг слоты; справа подсказка предмета и главные числа. Вид выбирается у персонажа (C.view = 'witcher')
// во вкладке «Макет» («Вид листа»: «Старый / Новый», GSheet.setView), по умолчанию старый. Новых данных у предметов нет: надеть и снять — прежние поля worn, equipped, stored и inside
// (броня — общим Wear.wear из gurps-wear.js, как кукла брони).
// VTT Workshop © Sardor Isakhodjaev

// вкладка вида «Инвентарь» среди вкладок листа
const INV = '__inv';
// вкладка макета «Снаряжение» (только блок снаряжения, с нагрузкой и героем) — дубль «Инвентаря»: в этом виде ее нет.
// Страница «одним листом» со всеми блоками остается
const GEAR_ONLY = new Set(['gurps.equip', 'gurps.enc', 'gurps.hero']);
const gearPage = p => {
  const T = (p.items || []).map(x => x.type);
  return T.includes('gurps.equip') && T.every(x => GEAR_ONLY.has(x));
};
// слоты: сторона (l — слева от манекена, r — справа, b — под ним), вид предметов, части тела брони (ключи СП GURPS)
// порядок — как в утвержденном макете (вариант 4, 15.12.2026): слева руки, дальнобойное, боеприпасы, шея, плащ, кольцо 1;
// справа голова, тело, руки, кисти, ноги, ступни, кольцо 2 — по 7 в колонке, ряд в ряд; sl — подпись с мягким переносом (телефон)
const SLOTS = [
  { k: 'rh', n: 'Правая рука', side: 'l', kind: 'melee', ic: 'wv-sword' },
  { k: 'lh', n: 'Левая рука', side: 'l', kind: 'off', ic: 'wv-shield' },
  { k: 'rng', n: 'Дальнобойное', sl: 'Дально\u00adбойное', side: 'l', kind: 'rng', ic: 'wv-bow' },
  { k: 'ammo', n: 'Боеприпасы', sl: 'Боепри\u00adпасы', side: 'l', kind: 'ammo', ic: 'wv-quiver' },
  { k: 'neck', n: 'Шея', side: 'l', kind: 'neck', P: ['neck'], ic: 'wv-neck' },
  { k: 'cloak', n: 'Плащ', side: 'l', kind: 'cloak', ic: 'wv-cloak' },
  { k: 'ring1', n: 'Кольцо 1', side: 'l', kind: 'ring', ic: 'wv-ring' },
  { k: 'head', n: 'Голова', side: 'r', kind: 'armor', P: ['skull', 'face', 'eye'], ic: 'wv-head' },
  { k: 'body', n: 'Тело', side: 'r', kind: 'armor', P: ['torso', 'vitals', 'groin'], ic: 'wv-body' },
  { k: 'arms', n: 'Руки', side: 'r', kind: 'armor', P: ['arm'], ic: 'wv-arms' },
  { k: 'hands', n: 'Кисти', side: 'r', kind: 'armor', P: ['hand'], ic: 'wv-hands' },
  { k: 'legs', n: 'Ноги', side: 'r', kind: 'armor', P: ['leg'], ic: 'wv-legs' },
  { k: 'feet', n: 'Ступни', side: 'r', kind: 'armor', P: ['foot'], ic: 'wv-feet' },
  { k: 'ring2', n: 'Кольцо 2', side: 'r', kind: 'ring', ic: 'wv-ring' },
  { k: 'belt', n: 'Пояс', side: 'b', kind: 'belt', ic: 'wv-belt' },
  { k: 'bags', n: 'Сумки', side: 'b', kind: 'bag', ic: 'wv-bag' },
];
// АвПП: руки, кисти, ноги и ступни — по сторонам, у каждой стороны своя ячейка (решение автора 15.12.2026; в GURPS — как прежде).
// Пара (перчатки, сапоги) ложится в обе ячейки сразу, одна сторона — в свою. tw — общий слот, sd — сторона (r — правая, l — левая)
const SIDED = SLOTS.filter(s => /^(arms|hands|legs|feet)$/.test(s.k)).flatMap(s =>
  ['r', 'l'].map(sd => ({
    ...s,
    k: `${s.k}-${sd}`,
    n: `${s.n}: ${sd === 'r' ? 'правая' : 'левая'}`,
    sl: '',
    P: [sd + s.P[0]],
    tw: s.k,
    sd,
  }))
);
const SLOT = Object.fromEntries([...SLOTS, ...SIDED].map(s => [s.k, s]));
// слоты фигуры для системы листа
const slotsOf = S =>
  sysCap(S, 'classes') ? SLOTS.flatMap(s => (SIDED.some(x => x.tw === s.k) ? SIDED.filter(x => x.tw === s.k) : [s])) : SLOTS;
// фильтры сетки
const FILTERS = [
  ['', 'Все', 'wv-all'],
  ['weap', 'Оружие', 'wv-sword'],
  ['armor', 'Броня', 'wv-body'],
  ['cons', 'Расходники', 'wv-potion'],
  ['mat', 'Материалы', 'wv-mat'],
  ['misc', 'Прочее', 'wv-misc'],
];
const BELT = 4;
// уровни нагрузки — по русскому изданию «GURPS 4е», с. 17 (таблица «Базового груза и Нагрузки»; «Сверхтяжелая» — как в тексте, с. 355)
const ENC_RU = ['нет', 'легкая', 'средняя', 'тяжелая', 'сверхтяжелая'];
// названия частей тела в подсказке — как у фильтров лавки (gurps-gear-kind.js PARTS)
const locRu = l => (PARTS.find(([, , L]) => L.includes(l)) || [])[1] || l;
// свой арт — только файлом или из данных приложения (ссылки из интернета не показываются, как у портрета)
const okArt = v => typeof v === 'string' && /^(vttimg:|data:image\/|assets\/|systems\/)/.test(v);

// деньги и вес с уровнем нагрузки — верхняя строка вида «Инвентарь» и окна профессий (prof-win.js)
const wvMoney = (G, S, D) =>
  G.mrule(S)
    ? G.coins(Number(D.money) || 0)
    : '$' + (Math.round(((Number(D.money) || 0) + (G.Purse ? G.Purse.sum(D) : 0)) * 100) / 100).toLocaleString('ru-RU');
function wvLoad(G, S, D, c) {
  const lim = c.bl * [1, 2, 3, 6, 10][Math.min(4, c.enc)];
  return `<span class="wv-tb${c.enc >= 3 ? ' bad' : ''}" data-tip="Вес с собой и предел текущей нагрузки (Basic Set, с. 17): базовый груз ${esc(
    G.wf(S, D, c.bl)
  )} × 1, 2, 3, 6, 10">${icon('u-weight')}<b>${esc(G.wf(S, D, c.wt ?? 0))}</b><small>/ ${esc(G.wf(S, D, lim))}</small><small>нагрузка: ${ENC_RU[c.enc]} (${c.enc})${
    c.enc ? `, ход ×${String([1, 0.8, 0.6, 0.4, 0.2][c.enc]).replace('.', ',')}` : ''
  }</small></span>`;
}
function makeGInv(X) {
  // выбранный предмет (подсказка закреплена), открытое окно слота, раскрыт ли кошелек
  let sel = -1,
    popK = '',
    // открытое окно состояния частей тела (ключ плитки «СП по частям тела»: arm, hand, leg…)
    limbK = '',
    moneyOpen = false,
    drag = null,
    // несколько выбранных вещей (Ctrl+щелчок): номера в D.equip; перетаскиваются и удаляются пачкой
    multi = new Set(),
    // открыта ли полная карточка вещи по щелчку (решение автора 15.12.2026: карточки card2 + card4)
    card = false,
    // выбранная вещь и длина списка на прошлой отрисовке: вещь убрали или список сдвинулся — номер выбора пересчитывается
    selE = null,
    lastLen = -1,
    // чей лист: выбранный предмет и открытый слот не переходят к другому персонажу
    who = null;
  const on = () => !!X.C && X.C.view === 'witcher';
  // признаки предметов: вид для фильтра, подходящие слоты, что сейчас надето
  function kit() {
    const G = X.G,
      S = X.S,
      D = X.D,
      L = (D.equip = D.equip || []),
      SL = slotsOf(S);
    const nm = e => G.ruName(S, 'e', e) || e.name || 'предмет',
      txt = e => [...(e.tags || []), e.grp || '', e.name || '', e.ru || '', e.en || ''].join(' '),
      W = e => e.weapons || [],
      hasDR = e => (G.eqx(e).dr || []).length > 0,
      cats = e => X.invCatOf(e),
      rngW = w => !!(w.ranged || (w.range && !w.reach)),
      isShield = e =>
        Number(G.eqx(e).db) > 0 ||
        (e.tags || []).some(t => /^shield$/i.test(t)) ||
        // «щит» с начала слова (не «зелье защиты»); подвеска «…Щита» и чары — не щит
        (/(^|[^а-яё])щит|\bshield\b|баклер|buckler/i.test(`${e.name} ${e.ru || ''}`) &&
          !/подвеск|pendant|амулет|amulet|зель|potion|чары|enchant/i.test(`${e.name} ${e.ru || ''} ${e.en || ''}`)),
      isRanged = e => W(e).length > 0 && W(e).every(rngW),
      isWeap = e => W(e).length > 0,
      isBox = e => Inv.isBox(L, e) && !Inv.isAtt(L, e),
      isAmmo = e => !isWeap(e) && cats(e).includes('Боеприпасы'),
      isQuiver = e => {
        const K = isBox(e) ? Inv.kids(L, e).filter(k => !k.att) : [];
        return K.length > 0 && K.every(isAmmo);
      },
      isRing = e => !hasDR(e) && !isBox(e) && /\bring\b|кольц|перстен/i.test(`${e.name} ${e.ru || ''} ${e.en || ''}`),
      isNeck = e =>
        !isBox(e) &&
        (/amulet|necklace|pendant|talisman|амулет|ожерел|подвеск|медальон|кулон|талисман|оберег/i.test(
          `${e.name} ${e.ru || ''} ${e.en || ''}`
        ) ||
          Wear.locsOf(G, e).has('neck')),
      isCloak = e => !isBox(e) && /cloak|cape|mantle|плащ|накидк|мантия|пелерин/i.test(`${e.name} ${e.ru || ''} ${e.en || ''}`),
      isCons = e =>
        !isWeap(e) &&
        !isBox(e) &&
        // вид — по своей метке или концу группы («Снаряжение и зелья / Снаряжение» — не зелье), иначе по названию
        ((e.tags || []).some(t => /^(Зелья и эликсиры|Еда|Напитки|Перевязка|Medical Gear|Food|Drink)$/i.test(t)) ||
          /\/\s*(Зелья и эликсиры|Еда|Напитки|Перевязка)\s*$/i.test(e.grp || '') ||
          /\b(potion|elixir|ointment|food|ration|drink|oil|poison|grenade|bomb|scroll|bandage)\b|зель|эликсир|мазь|снадоб|(^|[^а-яё])(еда|яд|паек)|напит|пищ|масл|ядов|бомб|гранат|свит|настойк|отвар|бинт/i.test(
            `${e.name || ''} ${e.ru || ''} ${e.en || ''}`
          )),
      isMat = e =>
        !isWeap(e) &&
        !hasDR(e) &&
        /сырье|ингредиент|ресурс|материал|material|ingot|слит|руда|\bore\b|шкур|hide|herb|трав[аы]|ткань|cloth|нит[ки]|thread|кристалл|crystal|эссенц|essence|пыль|dust|reagent|реагент|древесин|lumber/i.test(
          txt(e)
        );
    const catOf = e =>
      isWeap(e) || isAmmo(e)
        ? 'weap'
        : hasDR(e) ||
            isShield(e) ||
            isRing(e) ||
            isNeck(e) ||
            isCloak(e) ||
            /armor|helmet|headgear|gloves|footwear|доспех|брон|шлем|перчат|обувь|сапог|ботин/i.test(txt(e))
          ? 'armor'
          : isCons(e)
            ? 'cons'
            : isMat(e)
              ? 'mat'
              : 'misc';
    const live = e => !e.destroyed && !e.disabled && Inv.carried(L, e, 'equipped') && !e.stored,
      worn = e => live(e) && !Inv.isAtt(L, e) && Inv.worn(L, e),
      atHand = e => live(e) && !Inv.isAtt(L, e) && !Inv.inBox(L, e);
    // что в каком слоте. Руки: отметка вещи hand ('r' — правая, 'l' — левая; ставят слоты рук, решение автора 13.12.2026);
    // без отметки (прежние персонажи, «надето» в обычном листе) — по порядку в инвентаре: щит — в левую, оружие — в свободную
    const fill = () => {
      const all = L.filter(e => !Inv.isAtt(L, e)),
        wornW = all.filter(e => worn(e) && isWeap(e) && !isBox(e)),
        inH = all.filter(e => worn(e) && !isBox(e) && (isShield(e) || (isWeap(e) && !isRanged(e)))),
        rng = wornW.filter(e => isRanged(e) && !isShield(e)),
        rings = all.filter(e => worn(e) && isRing(e)),
        m = {};
      let rh = inH.find(e => e.hand === 'r' && !isShield(e)),
        lh = inH.find(e => e.hand === 'l' && e !== rh);
      const free = () => inH.filter(e => e !== rh && e !== lh && e.hand !== 'r' && e.hand !== 'l');
      if (!lh) lh = free().find(isShield);
      if (!rh) rh = free().find(e => !isShield(e));
      if (!lh) lh = free()[0];
      m.rh = rh ? [rh] : [];
      m.lh = lh ? [lh] : [];
      m.rng = rng.slice(0, 1);
      m.ammo = all.filter(e => atHand(e) && (isAmmo(e) || isQuiver(e)));
      m.neck = all.filter(e => worn(e) && isNeck(e));
      m.cloak = all.filter(e => worn(e) && isCloak(e));
      m.ring1 = rings.slice(0, 1);
      m.ring2 = rings.slice(1, 2);
      const arm = Wear.wornArmor(G, L).filter(e => !e.destroyed && !e.disabled && !e.stored && !isShield(e) && !isCloak(e));
      SL.filter(s => s.kind === 'armor').forEach(s => (m[s.k] = arm.filter(e => Wear.covers(G, e, s.P))));
      m.belt = all.filter(e => atHand(e) && isCons(e));
      m.bags = all.filter(e => isBox(e) && !Inv.inBox(L, e) && !isQuiver(e) && e.equipped !== false);
      // в руках сверх слотов (третий меч): видно подсказкой у рук
      m.more = [...inH.filter(e => e !== rh && e !== lh), ...rng.slice(1)];
      return m;
    };
    const fits = (s, e) => {
      if (!e || Inv.isAtt(L, e) || e.destroyed) return false;
      switch (s.kind) {
        case 'melee':
          return isWeap(e) && !isShield(e) && !isRanged(e);
        case 'off':
          return isShield(e) || (isWeap(e) && !isRanged(e));
        case 'rng':
          return isRanged(e) && !isShield(e);
        case 'ammo':
          return isAmmo(e) || isQuiver(e);
        case 'neck':
          return isNeck(e);
        case 'cloak':
          return isCloak(e);
        case 'ring':
          return isRing(e);
        case 'armor':
          return !isShield(e) && !isCloak(e) && Wear.covers(G, e, s.P);
        case 'belt':
          return isCons(e);
        case 'bag':
          return isBox(e) && !Inv.inBox(L, e) && !isQuiver(e);
      }
      return false;
    };
    return { G, S, D, L, SL, nm, W, hasDR, isShield, isRanged, isBox, isAmmo, isQuiver, isCons, catOf, live, worn, atHand, fill, fits };
  }
  // слот, куда предмет встает по двойному щелчку или «Надеть» в подсказке: сначала свободный подходящий
  const slotFor = (K, F, e) => {
    const ok = K.SL.filter(s => K.fits(s, e));
    return ok.find(s => !(F[s.k] || []).length) || ok[0] || null;
  };
  const inSlot = (F, e) => [...SLOTS, ...SIDED].find(s => (F[s.k] || []).includes(e)) || null;

  // ---------- где лежит вещь (решение автора 15.12.2026, макет notes/inventory-status-mockups, вариант 4) ----------
  // Четыре места: «Надето» (слот фигуры, пояс, в руках), «В инвентаре» (при себе, не в сумке), «В сумке» (id сумки) и «Не с собой»
  // (equipped === false или stored; сброшенная сумка — тоже здесь). «С собой» — не место, а итог веса в верхней строке.
  // Новых полей нет: место считается из worn, equipped, stored и inside.
  const PL_EQ = 'eq',
    PL_INV = 'self',
    PL_AWAY = 'away';
  function placeOf(K, F, e) {
    if (e.equipped === false || e.stored) return PL_AWAY;
    const p = Inv.parent(K.L, e);
    if (p) return Inv.id(p);
    return inSlot(F, e) || F.more.includes(e) ? PL_EQ : PL_INV;
  }
  // вещь, которая при себе и не в сумке сама встает в слот: расходник — на пояс, боеприпасы и колчан — в «Боеприпасы», сумка — в «Сумки»
  const autoSlot = (K, e) => K.isCons(e) || K.isAmmo(e) || K.isQuiver(e) || K.isBox(e);
  const carriedBox = (K, b) => Inv.carried(K.L, b, 'equipped') && !b.stored;
  // все сумки и контейнеры: сначала с собой, потом сброшенные
  const boxList = K => {
    const B = K.L.filter(e => K.isBox(e));
    return [...B.filter(b => carriedBox(K, b)), ...B.filter(b => !carriedBox(K, b))];
  };
  // сумки, куда можно положить e: не она сама и не то, что лежит в ней
  const bagsFor = (K, e) =>
    boxList(K).filter(b => {
      for (let y = b, n = 0; y && n < 8; y = Inv.parent(K.L, y), n++) if (y === e) return false;
      return true;
    });
  const wOf = (K, e) => K.G.lbs(e.weight) * Inv.qty(e);
  const wIn = (K, b) => Inv.kids(K.L, b).reduce((n, k) => n + wOf(K, k) + wIn(K, k), 0);
  // вместимость — только из текста предмета (заметка, описание): «Держит до 20 кг», «входит до 100 фунтов», «Holds 20 arrows», «на 100 стрел»
  function capOf(K, b) {
    const t = `${b.name || ''} ${b.ru || ''} ${b.notes || ''} ${(K.G.descOf && K.G.descOf(K.S, b)) || ''}`;
    let m = /(?:держит|входит|вмещает|holds)\s+(?:до\s+|up to\s+)?(\d+(?:[.,]\d+)?)\s*(кг|kg|фунт|lbs?)/i.exec(t);
    if (m) return { lb: K.G.lbs(`${m[1].replace(',', '.')} ${/кг|kg/i.test(m[2]) ? 'kg' : 'lb'}`) };
    m = /(?:на|входит|holds|:)\s*(\d+)\s*(стрел|болт|выстрел|пул|патрон|arrow|bolt)/i.exec(t);
    return m ? { n: Number(m[1]) } : null;
  }
  // штук в колчане: «Стрелы, 20 шт» × количество
  const ammoN = (K, b) =>
    Inv.kids(K.L, b)
      .filter(k => !k.att)
      .reduce((n, k) => n + Inv.qty(k) * (Number((/(\d+)\s*шт/.exec(`${k.name || ''} ${k.ru || ''}`) || [])[1]) || 1), 0);
  const plural = (n, a, b, c) =>
    n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;
  const things = n => `${n} ${plural(n, 'вещь', 'вещи', 'вещей')}`;
  // число без единиц: «13,95» из «13,95 кг» (плитки полки узкие)
  const bare = v => String(v).replace(/\s*(кг|kg|lbs?|фунт\S*)\.?$/i, '');
  // колчан и магазин (контейнер только с боеприпасами или «на 100 стрел»): не место на полке, а вещь со своим содержимым —
  // число патронов на значке, сами патроны — в карточке (как строка «внутри: 30 × …» прежнего списка)
  const ammoBox = (K, b) => K.isBox(b) && (K.isQuiver(b) || !!(capOf(K, b) || {}).n);
  const placeBox = (K, b) => K.isBox(b) && !ammoBox(K, b);
  // одинаковые вещи одного места — одним значком «×N» (прежний список: одинаковые строки подряд одной строкой)
  const sigOf = (K, e) =>
    placeBox(K, e)
      ? 'box:' + Inv.id(e)
      : [
          e.name,
          e.ru || '',
          Inv.qty(e),
          e.weight,
          e.value,
          e.notes || '',
          JSON.stringify(e.grade || ''),
          e.hand || '',
          e.worn === true ? 1 : 0,
          Number(e.hpLost) || 0,
          e.destroyed ? 1 : 0,
          Inv.kids(K.L, e)
            .filter(k => !k.att)
            .map(k => `${k.name}|${Inv.qty(k)}`)
            .join(','),
          Inv.atts(K.L, e)
            .map(a => a.name)
            .join(','),
        ].join('¦');
  const hashOf = s => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };
  // обвес оружия: прицел, глушитель, фонарь, сошка, подствольник, модификатор оружия (как перетаскивание в прежнем списке)
  const ATT_RX =
    /модификатор оружия|weapon modifier|оружейн\S* аксессуар|weapon and combat accessor|прицел|scope|sight|глушител|suppress|silencer|сошк|bipod|подствол|качеств|quality/i;
  const attOk = (K, a, w) =>
    !!a &&
    !!w &&
    a !== w &&
    K.W(w).length > 0 &&
    !Inv.isAtt(K.L, w) &&
    !K.isBox(a) &&
    !K.W(a).length &&
    ATT_RX.test(`${(a.tags || []).join(' ')} ${a.name} ${a.ru || ''} ${a.grp || ''}`);
  function attach(K, a, w) {
    const L = K.L;
    a.att = true;
    a.inside = Inv.id(w);
    delete a.hand;
    L.splice(L.indexOf(a), 1);
    L.splice(L.indexOf(w) + 1, 0, a);
    toast(`Прикреплено к «${K.nm(w)}»: ${K.nm(a)}`);
  }
  // снять обвес: остается в инвентаре рядом с оружием (там же, где оружие)
  function detach(K, a) {
    const L = K.L,
      p = Inv.parent(L, a);
    delete a.att;
    a.inside = p ? p.inside || '' : '';
    a.worn = false;
    if (p) {
      L.splice(L.indexOf(a), 1);
      L.splice(L.indexOf(p) + 1, 0, a);
    }
    toast(`Снято с «${p ? K.nm(p) : 'оружия'}»: ${K.nm(a)}`);
  }
  // что дает обвес или вещь (метки fx модификатора GMentor и GCS)
  const fxOf = e => [...((e.gcs || {}).fx || e.fx || [])].filter(x => x && x !== 'боеприпас');
  // качество GURPS через обвес «Отличное качество…» (Basic Set, с. 274, 280); у АвПП — своя отметка качества (Grade)
  const qualAtt = (K, e) =>
    Inv.atts(K.L, e)
      .filter(a => /качеств|quality/i.test(a.name + ' ' + (a.ru || '') + ' ' + (a.tags || []).join(' ')))
      .map(a =>
        /отличн|fine/i.test(a.name + ' ' + (a.ru || ''))
          ? /very|превосх/i.test(a.name + ' ' + (a.ru || ''))
            ? 'превосходное'
            : 'отличное'
          : /дешев|cheap/i.test(a.name + ' ' + (a.ru || ''))
            ? 'дешевое'
            : 'хорошее'
      )[0] || '';
  // качество АвПП для рамки ячейки: id из таблицы сеттинга (rules.grades.quality); у белого (обычного) и без таблицы — нет
  const qId = (K, e) => {
    const T = (((K.S.lib || {}).setting || {}).rules || {}).grades,
      q = (e.grade || {}).q;
    return T && q && /^[a-z]+$/.test(q) && (T.quality || []).some(x => x.id === q) ? q : '';
  };
  // места полки: «Все», «Надето», «Инвентарь», каждая сумка, «Не с собой» — вес, вместимость, заполнение
  function placesOf(K, F) {
    const { G, S, D, L } = K,
      wf = v => G.wf(S, D, v),
      items = L.filter(e => !Inv.isAtt(L, e)),
      P = new Map(items.map(e => [e, placeOf(K, F, e)])),
      boxes = boxList(K).filter(b => !ammoBox(K, b)),
      // в группе «Надето» и «Не с собой» сумки не повторяются: у каждой своя группа (колчан и магазин — вещь, не место)
      at = k => items.filter(e => P.get(e) === k && !((k === PL_EQ || k === PL_AWAY) && placeBox(K, e))),
      sum = A => A.reduce((n, e) => n + wOf(K, e), 0),
      c = X.calc(),
      away = items.filter(e => !Inv.carried(L, e, 'equipped') || e.stored);
    const out = [
      { k: 'all', n: 'Все', ic: 'wv-all', w: c.wt || 0, items: items.filter(e => !away.includes(e)) },
      { k: PL_EQ, n: 'Надето', ic: 'wv-body', items: at(PL_EQ) },
      { k: PL_INV, n: 'Инвентарь', ic: 'wv-hands', items: at(PL_INV) },
      ...boxes.map(b => {
        const cap = capOf(K, b),
          w = wIn(K, b),
          n = cap && cap.n ? ammoN(K, b) : 0;
        return {
          k: Inv.id(b),
          b,
          n: K.nm(b),
          w,
          cap,
          drop: !carriedBox(K, b),
          items: at(Inv.id(b)),
          txt: cap ? (cap.lb ? `${wf(w)} / ${wf(cap.lb)}` : `${n} / ${cap.n} шт.`) : wf(w),
          short: cap ? (cap.lb ? `${bare(wf(w))} / ${bare(wf(cap.lb))}` : `${n} / ${cap.n}`) : bare(wf(w)),
          pct: cap ? Math.min(100, Math.round(((cap.lb ? w / cap.lb : n / cap.n) || 0) * 100)) : null,
        };
      }),
      { k: PL_AWAY, n: 'Не с собой', ic: 'wv-misc', w: sum(away), items: at(PL_AWAY) },
    ];
    out.forEach(p => {
      if (p.w == null) p.w = sum(p.items);
      if (!p.txt) p.txt = wf(p.w);
      if (!p.short) p.short = bare(p.txt);
    });
    return { list: out, P };
  }
  // положить вещь в место: 'eq' — надеть в подходящий слот, 'self' — при себе, 'away' — не с собой, иначе — id сумки
  function setPlace(K, e, to) {
    const F = K.fill(),
      cur = placeOf(K, F, e);
    if (to === cur) return false;
    if (to === PL_EQ) {
      const s = slotFor(K, F, e);
      if (!s) return (toast(`${K.nm(e)}: некуда надеть, на фигуре для нее нет места`, 'bad'), false);
      return equip(K, s, e);
    }
    if (to === PL_AWAY) return moveTo(K, e, 'away');
    if (to === PL_INV) {
      e.equipped = true;
      delete e.stored;
      e.inside = '';
      e.worn = false;
      delete e.hand;
      toast(
        K.isCons(e)
          ? `При себе: ${K.nm(e)} — на поясе`
          : K.isAmmo(e) || K.isQuiver(e)
            ? `При себе: ${K.nm(e)} — в слоте «Боеприпасы»`
            : K.isBox(e)
              ? `При себе: ${K.nm(e)} — в слоте «Сумки»`
              : 'В инвентаре: ' + K.nm(e)
      );
      return true;
    }
    if (!moveTo(K, e, to)) return false;
    e.equipped = true;
    delete e.stored;
    e.worn = false;
    delete e.hand;
    return true;
  }
  // сбросить сумку: подтверждение с весом и нагрузкой до и после, потом сообщение с «Вернуть»
  async function dropBag(K, b) {
    const { G, S, D, L } = K,
      had = Object.prototype.hasOwnProperty.call(b, 'equipped'),
      prev = b.equipped,
      back = () => (had ? (b.equipped = prev) : delete b.equipped),
      c0 = X.calc();
    b.equipped = false;
    const c1 = G.calc(D);
    back();
    const wf = v => G.wf(S, D, v),
      enc = c => `${ENC_RU[c.enc]} (${c.enc})`,
      all = [];
    for (const q = [b]; q.length;) Inv.kids(L, q.shift()).forEach(k => k.att || (all.push(k), q.push(k)));
    const ok = await askOk(
      `Сбросить «${K.nm(b)}»?\nВ ней ${things(all.length)}: сумка и вещи останутся у персонажа в «Не с собой», сумку можно поднять обратно.\nВес с собой: ${wf(
        c0.wt
      )} → ${wf(c1.wt)}\nНагрузка: ${enc(c0)} → ${enc(c1)}, ход ${c0.move} → ${c1.move}`,
      'Сбросить'
    );
    if (!ok || !X.D || !(X.D.equip || []).includes(b)) return;
    b.equipped = false;
    commit();
    toastAct(`Сброшено: ${K.nm(b)}. Вес с собой ${wf(c0.wt)} → ${wf(c1.wt)}`, 'Вернуть', () => {
      if (!X.D || !(X.D.equip || []).includes(b)) return;
      back();
      if (!had) delete b.equipped;
      commit();
    });
  }
  // все содержимое сумки a — в сумку b (вопрос «Вы уверены…», решение автора 15.12.2026)
  async function moveAll(K, a, b) {
    const A = Inv.kids(K.L, a).filter(k => !k.att && k !== b);
    if (!A.length) return toast(`В «${K.nm(a)}» ничего нет`);
    if (!(await askOk(`Вы уверены, что хотите перенести все содержимое «${K.nm(a)}» в «${K.nm(b)}»?`, 'Да', { danger: false, no: 'Нет' })))
      return;
    if (!X.D || !(X.D.equip || []).includes(a) || !X.D.equip.includes(b)) return;
    A.forEach(k => (k.inside = Inv.id(b)));
    b.box = true;
    toast(`Перенесено в «${K.nm(b)}»: ${things(A.length)}`);
    commit();
  }
  // Delete: убрать выбранные вещи сразу, без вопроса; вернуть — «Вернуть» в сообщении или Ctrl+Z (история листа).
  // Обвесы уходят с вещью, содержимое сумки остается там, где лежала сумка (как «×» в карточке)
  function delSel() {
    const K = kit(),
      L = K.L,
      A = (multi.size ? [...multi] : [sel]).map(i => L[i]).filter(Boolean);
    if (!A.length) return false;
    const nm = K.nm(A[0]);
    A.forEach(x => {
      if (!L.includes(x)) return;
      Inv.atts(L, x).forEach(a => L.splice(L.indexOf(a), 1));
      Inv.kids(L, x).forEach(k => (k.inside = x.inside || ''));
      L.splice(L.indexOf(x), 1);
    });
    sel = -1;
    multi.clear();
    commit();
    toastUndo(A.length === 1 ? `Удален: ${nm}` : `Удалено: ${things(A.length)}`, () => G$.undoChar && G$.undoChar(-1));
    return true;
  }
  function pickBag(K, b) {
    b.equipped = true;
    delete b.stored;
    toast('Поднято: ' + K.nm(b));
    commit();
  }
  // перенос: worn, не заданное явно (прежние персонажи и новые вещи), записывается так, как показывает фигура. Вещь, которая
  // влияет на расчет (оружие, СП, щит), сохраняет прежнее значение Inv.worn — атаки и защиты не меняются; вес и нагрузка от
  // worn не зависят, поле equipped (GCS «с собой») не трогается. Ответ — было ли что записать.
  function normWorn(K) {
    const F = K.fill(),
      { G, L } = K;
    let n = 0;
    for (const e of L) {
      if (e.worn !== undefined || Inv.isAtt(L, e)) continue;
      const eff = Inv.worn(L, e),
        x = G.eqx(e);
      e.worn = eff && (!!inSlot(F, e) || F.more.includes(e) || K.W(e).length > 0 || !!(x.dr || []).length || Number(x.db) > 0);
      n++;
    }
    return n > 0;
  }

  // ---------- действия ----------
  function equip(K, s, e) {
    const { G, L, D, S } = K,
      F = K.fill(),
      cur = (F[s.k] || []).filter(y => y !== e);
    switch (s.kind) {
      case 'melee':
      case 'off':
      case 'rng':
      case 'ring':
        cur.forEach(y => ((y.worn = false), delete y.hand));
        Wear.takeOut(L, e);
        e.worn = true;
        // рука — у вещи: остается там, куда положили (сохраняется, уходит по сети и в GCS — third_party.vtt.hand)
        if (s.kind === 'melee') e.hand = 'r';
        else if (s.kind === 'off') e.hand = 'l';
        break;
      case 'armor':
        Wear.wear(G, L, e);
        break;
      case 'neck':
      case 'cloak':
        if (K.hasDR(e)) Wear.wear(G, L, e);
        else {
          cur.filter(y => !K.hasDR(y)).forEach(y => (y.worn = false));
          Wear.takeOut(L, e);
          e.worn = true;
        }
        break;
      case 'ammo':
      case 'belt':
        Wear.takeOut(L, e);
        e.inside = '';
        break;
      case 'bag':
        e.equipped = true;
        delete e.stored;
        break;
    }
    toast(
      `${s.kind === 'belt' ? 'На поясе' : s.kind === 'bag' ? 'Ношу' : s.kind === 'ammo' ? 'Под рукой' : 'Надето'}: ${K.nm(e)} (${s.n.toLowerCase()})`
    );
    // руки: правила предупреждают, но не мешают (gurps-hands.js)
    const h = G$.Hands && ['melee', 'off', 'rng'].includes(s.kind) ? G$.Hands.handsOf(D, S) : null;
    if (h && h.over) toast(`Рук не хватает: в руках ${h.total} из ${h.arms}`, 'bad');
    return true;
  }
  function unequip(K, s, e) {
    const { L } = K;
    if (s.kind === 'belt' || s.kind === 'ammo') {
      const bags = L.filter(b => b !== e && K.isBox(b) && !Inv.inBox(L, b) && Inv.carried(L, b, 'equipped')),
        bag = (K.isAmmo(e) && bags.find(K.isQuiver)) || bags.find(b => !K.isQuiver(b));
      if (!bag) return (toast('Убрать некуда: нет сумки или рюкзака с собой', 'bad'), false);
      e.inside = Inv.id(bag);
      bag.box = true;
      toast(`Убрано в «${K.nm(bag)}»: ${K.nm(e)}`);
      return true;
    }
    if (s.kind === 'bag') {
      e.equipped = false;
      toast(`Сброшен: ${K.nm(e)} — вес не идет в нагрузку`);
      return true;
    }
    e.worn = false;
    delete e.hand;
    toast('Снято: ' + K.nm(e));
    return true;
  }
  // перенести в раздел сетки: «С собой», контейнер или «Не с собой» (как перетаскивание в обычном виде)
  function moveTo(K, e, zone) {
    const { L } = K;
    if (zone === 'away') {
      e.equipped = false;
      e.worn = false;
      e.inside = '';
      toast('Не с собой: ' + K.nm(e));
      return true;
    }
    if (zone === 'self') {
      e.equipped = true;
      delete e.stored;
      e.inside = '';
      return true;
    }
    const bx = L.find(x => Inv.id(x) === zone);
    if (!bx || bx === e) return false;
    for (let y = bx, n = 0; y && n < 8; y = Inv.parent(L, y), n++)
      if (y === e) return (toast('Нельзя положить контейнер в самого себя', 'bad'), false);
    e.inside = zone;
    bx.box = true;
    // вещь, убранная в сумку, снимается (кольцо в рюкзаке не надето)
    if (e.worn === true) e.worn = false;
    toast(`В «${K.nm(bx)}»: ${K.nm(e)}`);
    return true;
  }
  const commit = () => X.save(true);

  // ---------- разметка ----------
  const pic = (K, e) =>
    e.icon && !/\.svg$/i.test(e.icon) && !/^systems\//.test(e.icon)
      ? `<img class="g-ic g-art" src="${icoSrc(e.icon)}" alt="">`
      : K.G.iconOf(K.S, 'e', e) || icon('u-inventory');
  const drv = (K, gl) => K.G.drGcs(K.D, gl, '') + (gl === 'skull' ? 2 : 0);
  // ячейка вещи; opt.mark — место вещи для отметок во «Все»: точка — надето, значок сумки — в сумке, пунктир — не с собой
  function cell(K, F, e, opt = {}) {
    const i = K.L.indexOf(e),
      q = Inv.qty(e),
      s = inSlot(F, e),
      m = opt.mark || '',
      inBag = m && m !== PL_EQ && m !== PL_INV && m !== PL_AWAY,
      away = m === PL_AWAY || (inBag && !Inv.carried(K.L, e, 'equipped'));
    const A = opt.stack && opt.stack.length > 1 ? opt.stack : null,
      many = A && A.some(y => multi.has(K.L.indexOf(y))),
      // в колчане и магазине — сколько патронов (вместо количества самого колчана)
      n = ammoBox(K, e) ? ammoN(K, e) : 0,
      st = K.G.objState ? K.G.objState(e) : { k: 'ok' },
      brk = st.k !== 'ok',
      qq = qId(K, e),
      gl = qq && K.G.Grade.label ? K.G.Grade.label(K.S, e) : null,
      na = Inv.atts(K.L, e).length;
    return HTM`<span class="wv-cell${s ? ' on' : ''}${sel === i || multi.has(i) || many ? ' sel' : ''}${K.live(e) ? '' : ' off'}${away ? ' away' : ''}${
      qq ? ' wv-qf q-' + qq : ''
    }${brk ? ' brk st-' + st.k : ''}" role="button" tabindex="${opt.tab ? 0 : -1}" data-wvi="${i}" data-grec="e|${i}"${
      A ? ` data-wvstk="${A.map(y => K.L.indexOf(y)).join(',')}"` : ''
    } draggable="true" aria-label="${esc(
      K.nm(e) +
        (A ? `, одинаковых ${A.length}` : '') +
        (q !== 1 ? `, ${q} шт.` : '') +
        (n ? `, внутри ${n}` : '') +
        (gl && gl.text ? `, ${gl.text}` : '') +
        (brk ? `, ${st.txt.split(':')[0]}` : '') +
        (na ? `, обвесов ${na}` : '') +
        (s ? `, ${s.n.toLowerCase()}` : '') +
        (away ? ', не с собой' : '')
    )}" data-tip="${esc(K.nm(e))}">${pic(K, e)}${n ? `<b class="wv-q">${n}</b>` : q !== 1 ? `<b class="wv-q">${q}</b>` : ''}${
      A ? `<b class="wv-stk" aria-hidden="true">×${A.length}</b>` : ''
    }${m === PL_EQ ? '<i class="wv-eq" aria-hidden="true"></i>' : ''}${inBag ? `<i class="wv-inbag" aria-hidden="true">${icon('wv-bag')}</i>` : ''}${
      brk ? `<i class="wv-brk" aria-hidden="true">${icon('wv-crack')}</i>` : ''
    }${na ? `<i class="wv-attm" aria-hidden="true">+${na}</i>` : ''}</span>`;
  }
  // вещи: фильтры по виду, слева полка мест (плитки), справа — «Все» группами или одно место своей сеткой
  function gridHtml(K, F) {
    const { L } = K,
      V = X.invView(),
      f = FILTERS.some(([k]) => k === V.wvf) ? V.wvf : '',
      // поиск по названию и заметкам (то же поле V.q, что у прежнего списка «Снаряжение»)
      q = String(V.q || '')
        .trim()
        .toLowerCase(),
      inQ0 = e => !q || `${K.nm(e)} ${e.name || ''} ${e.notes || ''}`.toLowerCase().includes(q),
      // колчан находится и по патронам внутри
      inQ = e => inQ0(e) || (ammoBox(K, e) && Inv.kids(L, e).some(inQ0)),
      shown = e => !Inv.isAtt(L, e) && (!f || K.catOf(e) === f) && inQ(e),
      { list: PL, P } = placesOf(K, F),
      cur = PL.some(p => p.k === V.wvp) ? V.wvp : 'all',
      // свернутые группы «Все» (помнятся у персонажа); «Надето» по умолчанию свернуто — все это видно на фигуре
      fold = V.wvc && typeof V.wvc === 'object' ? V.wvc : { [PL_EQ]: 1 },
      closed = k => !q && !f && !!fold[k];
    let first = true;
    // одинаковые вещи — одним значком «×N»; раскрытые (кнопка в карточке, помнится у персонажа V.wvx) — каждая своим
    const ex = new Set(Array.isArray(V.wvx) ? V.wvx : []);
    const cells = (items, mark) => {
      const G2 = new Map();
      items.filter(shown).forEach(e => {
        const h = hashOf(sigOf(K, e)),
          k = ex.has(h) ? h + ':' + L.indexOf(e) : h;
        if (!G2.has(k)) G2.set(k, []);
        G2.get(k).push(e);
      });
      return [...G2.values()]
        .map(A => {
          const e = A.find(y => L.indexOf(y) === sel) || A[0],
            t = first && (sel < 0 || A.some(y => L.indexOf(y) === sel));
          if (t) first = false;
          return cell(K, F, e, { tab: t || A.some(y => L.indexOf(y) === sel), mark: mark ? P.get(e) : '', stack: A });
        })
        .join('');
    };
    const fill = p => (p.pct != null && !p.drop ? `<span class="wv-fill" aria-hidden="true"><i style="width:${p.pct}%"></i></span>` : '');
    const bagBtn = (p, wide) =>
      p.b
        ? p.drop
          ? `<button type="button" class="${wide ? 'btn sm wv-bagb' : 'wv-rx'}" data-wvpick="${L.indexOf(p.b)}" aria-label="${esc(`Поднять «${p.n}»`)}"${
              wide ? '' : ' data-tip="Поднять"'
            }>⤒${wide ? '<span>Поднять</span>' : ''}</button>`
          : `<button type="button" class="${wide ? 'btn sm wv-bagb bad' : 'wv-rx'}" data-wvdrop="${L.indexOf(p.b)}" aria-label="${esc(`Сбросить «${p.n}»`)}"${
              wide ? '' : ' data-tip="Сбросить"'
            }>⤓${wide ? '<span>Сбросить</span>' : ''}</button>`
        : '';
    const ico = p => (p.b ? pic(K, p.b) : icon(p.ic));
    // свое название сумки (поле ru, как «Русское имя» в окне правки): видно на плитке и в заголовке
    const renBtn = p =>
      p.b
        ? `<button type="button" class="wv-rx wv-ren" data-wvren="${L.indexOf(p.b)}" aria-label="${esc(`Переименовать «${p.n}»`)}" data-tip="Свое название">✎</button>`
        : '';
    // плитка полки: щелчок — открыть место; на плитку можно перетащить вещь (кроме «Все»)
    const tile = p =>
      HTM`<div class="wv-rt${cur === p.k ? ' on' : ''}${p.drop ? ' off' : ''}"${p.k === 'all' ? '' : ` data-wvzone="${esc(p.k)}"`}><button type="button" class="wv-rtb" data-wvp="${esc(
        p.k
      )}"${p.b ? ` data-wvi="${L.indexOf(p.b)}" data-wvfrom="tile" draggable="true"` : ''} aria-pressed="${cur === p.k}" aria-label="${esc(`${p.n}: ${p.drop ? 'сброшено, ' : ''}${p.txt}`)}"${p.n.length > 9 ? ` data-tip="${esc(p.n)}"` : ''}>${ico(p)}<b>${esc(
        p.n
      )}</b><small>${esc(p.drop ? 'сброшено' : p.short)}</small></button>${fill(p)}${bagBtn(p)}</div>`;
    const top = PL.filter(p => ['all', PL_EQ, PL_INV].includes(p.k)),
      bags = PL.filter(p => p.b),
      aw = PL.filter(p => p.k === PL_AWAY);
    const rail = HTM`<nav class="wv-rail" aria-label="Где лежат вещи"><div class="wv-rfix">${top.map(tile).join('')}</div>${
      bags.length ? `<div class="wv-rscroll">${bags.map(tile).join('')}</div><span class="wv-rmore" aria-hidden="true"></span>` : ''
    }<div class="wv-rfix">${aw.map(tile).join('')}</div></nav>`;
    const cls = p => (p.b ? ' box' + (p.drop ? ' off' : '') : p.k === PL_AWAY ? ' away' : '');
    const empty = '<p class="wv-empty">Пусто: перетащи сюда предмет</p>';
    // группа «Все»: заголовок — кнопка свернуть, у сумки — сброс
    const grp = p => {
      const vis = p.items.filter(shown);
      if ((f || q) && !vis.length) return '';
      if (p.k === PL_AWAY && !p.items.length) return '';
      const c = closed(p.k);
      return HTM`<section class="wv-blk wv-grp${cls(p)}${c ? ' closed' : ''}${p.b && cur === p.k ? ' cur' : ''}" data-wvzone="${esc(p.k)}" aria-label="${esc(
        p.n
      )}"><h4 class="wv-gh"><button type="button" class="wv-ghb" data-wvfold="${esc(p.k)}" aria-expanded="${!c}"><span class="wv-ch" aria-hidden="true">▸</span>${ico(
        p
      )}<span class="wv-gn">${esc(p.n)}</span><small>${vis.length} · ${esc(p.txt)}${p.drop ? ' · сброшено' : ''}</small>${
        p.pct != null && !p.drop ? `<span class="wv-mini" aria-hidden="true"><i style="width:${p.pct}%"></i></span>` : ''
      }</button>${renBtn(p)}${bagBtn(p)}</h4>${c ? '' : `<div class="wv-grid">${vis.length ? cells(vis, 1) : empty}</div>`}</section>`;
    };
    let body;
    if (cur === 'all')
      body = `${PL.filter(p => p.k !== 'all')
        .map(grp)
        .join(
          ''
        )}<p class="wv-leg"><span><i class="wv-eq"></i>надето</span><span>${icon('wv-bag')}в сумке</span><span><i class="wv-dd"></i>не с собой</span></p>`;
    else {
      const p = PL.find(x => x.k === cur),
        vis = p.items.filter(shown),
        free = p.b && !(f || q) ? Math.max(0, 8 - vis.length) : 0;
      body = HTM`<section class="wv-blk wv-one${cls(p)}" data-wvzone="${esc(p.k)}" aria-label="${esc(p.n)}"><h4 class="wv-ph">${ico(p)}<span class="wv-gn">${esc(
        p.n
      )}</span><small>${things(p.items.length)} · ${esc(p.txt)}${p.drop ? ' · сброшено' : ''}</small><span class="sp"></span>${renBtn(p)}${bagBtn(p, 1)}</h4>${
        p.pct != null && !p.drop ? `<span class="wv-cap" aria-hidden="true"><i style="width:${p.pct}%"></i></span>` : ''
      }<div class="wv-grid">${vis.length || free ? cells(vis) + '<span class="wv-free" aria-hidden="true"></span>'.repeat(free) : empty}</div></section>`;
    }
    // у каждой вкладки — вес и число того, что идет в нагрузку (с собой и в несомых контейнерах, с количеством; сами
    // контейнеры — в «Прочем»); у «Все» — общий вес
    const carried = L.filter(e => !Inv.isAtt(L, e) && K.live(e)),
      tw = k => carried.filter(e => !k || K.catOf(e) === k),
      wSum = A => A.reduce((n, e) => n + wOf(K, e), 0);
    const filt = HTM`<div class="wv-filt" role="toolbar" aria-label="Фильтр вещей">${FILTERS.map(([k, n, ic]) => {
      const A = tw(k),
        w = K.G.wf(K.S, K.D, wSum(A));
      return `<button type="button" class="wv-f${f === k ? ' on' : ''}" data-wvf="${k}" data-wvfw="${k}" aria-pressed="${f === k}" aria-label="${esc(
        `${n}: ${w}, предметов ${A.length}`
      )}" data-tip="${esc(`${w} · предметов ${A.length}`)}">${icon(ic)}<span>${n}</span><small class="wv-fw"><b>${esc(w)}</b><i> · ${A.length}</i></small></button>`;
    }).join('')}</div>`;
    return HTM`<section class="wv-inv" aria-label="Вещи персонажа">${filt}<div class="wv-shelf">${rail}<div class="wv-blks">${body}${
      !L.length
        ? '<p class="wv-empty">Вещей пока нет. Добавь их из компендиума (Ctrl+Q) или в лавке.</p>'
        : q && !L.some(shown)
          ? '<p class="wv-empty">Ничего не найдено.</p>'
          : ''
    }</div></div></section>`;
  }
  // рамка качества АвПП и отметка поломки для ячеек слотов
  const qCls = (K, e) => {
    const q = qId(K, e),
      st = K.G.objState ? K.G.objState(e) : { k: 'ok' };
    return (q ? ' wv-qf q-' + q : '') + (st.k !== 'ok' ? ' brk st-' + st.k : '');
  };
  // состояние части тела под слотом; у слота стороны — только части этой стороны
  function sideZone(K, s) {
    const z = Limbs.zoneState(K.D, s.sd ? s.P[0].slice(1) : s.P[0]);
    if (!s.sd) return z;
    const P = z.parts.filter(p => p.side === s.sd),
      S = P.map(p => Limbs.stateOf(K.D, p)).filter(Boolean),
      R = { '': 0, out: 1, crip: 2, lost: 3 };
    return { parts: P, st: S.reduce((a, b) => (R[b] > R[a] ? b : a), ''), n: S.length };
  }
  // слот пары по сторонам: две ячейки рядом, общая подпись («Руки»), буква стороны в углу ячейки
  const twinHtml = (K, F, r, l) =>
    HTM`<div class="wv-slot wv-twin${(F[r.k] || []).length || (F[l.k] || []).length ? ' on' : ''}" data-wvtwin="${r.tw}"><div class="wv-pair">${slotHtml(K, F, r)}${slotHtml(
      K,
      F,
      l
    )}</div><span class="wv-sl">${SLOT[r.tw].n}</span></div>`;
  function slotHtml(K, F, s) {
    const it = F[s.k] || [],
      open = popK === s.k;
    if (s.kind === 'belt' || s.kind === 'bag') {
      const n = s.kind === 'belt' ? BELT : Math.max(2, Math.min(4, it.length + 1));
      return HTM`<div class="wv-slot wide${it.length ? ' on' : ''}${open ? ' open' : ''}" data-wvslot="${s.k}"><span class="wv-sl">${s.n}</span><div class="wv-cells">${Array.from(
        { length: n },
        (_, j) =>
          it[j]
            ? `<button type="button" class="wv-cell on${qCls(K, it[j])}" data-wvopen="${s.k}" data-wvi="${K.L.indexOf(it[j])}" data-wvfrom="${s.k}" draggable="true"${s.kind === 'bag' ? ` data-wvzone="${esc(Inv.id(it[j]))}"` : ''} aria-haspopup="menu" aria-label="${esc(`${s.n}: ${K.nm(it[j])}${Inv.qty(it[j]) !== 1 ? ', ' + Inv.qty(it[j]) + ' шт.' : ''}. Выбрать`)}">${pic(K, it[j])}${Inv.qty(it[j]) !== 1 ? `<b class="wv-q">${Inv.qty(it[j])}</b>` : ''}</button>`
            : `<button type="button" class="wv-cell empty" data-wvopen="${s.k}" aria-haspopup="menu" aria-label="${esc(s.n)}: свободно. Выбрать предмет">${icon(s.ic)}</button>`
      ).join('')}${it.length > n ? `<small class="wv-more">+${it.length - n}</small>` : ''}</div>${open ? popHtml(K, F, s) : ''}</div>`;
    }
    const e = it[0],
      dr = s.kind === 'armor' ? drv(K, s.P[0]) : null,
      lz = s.kind === 'armor' ? sideZone(K, s) : null,
      lb =
        lz && lz.st
          ? `<i class="wv-lb st-${lz.st}" aria-hidden="true">${s.P[0] === 'skull' ? 'глаз ' : ''}${Limbs.stShort(lz.st)}</i>`
          : '',
      more = s.k === 'lh' && F.more.length ? F.more : [];
    return HTM`<div class="wv-slot${e ? ' on' : ''}${open ? ' open' : ''}" data-wvslot="${s.k}"><button type="button" class="wv-cell${e ? ' on' + qCls(K, e) : ' empty'}" data-wvopen="${s.k}"${
      e ? ` data-wvi="${K.L.indexOf(e)}" data-wvfrom="${s.k}" draggable="true"` : ''
    } aria-haspopup="menu" aria-expanded="${open}" aria-label="${esc(
      `${s.n}: ${e ? it.map(K.nm).join(', ') : 'пусто'}${dr != null ? ', СП ' + dr : ''}${lz && lz.st ? ', ' + limbSay(K, lz) : ''}. Выбрать`
    )}">${e ? pic(K, e) : icon(s.ic)}${e && K.G.objState && K.G.objState(e).k !== 'ok' ? `<i class="wv-brk" aria-hidden="true">${icon('wv-crack')}</i>` : ''}${lb}${it.length > 1 ? `<b class="wv-q">${it.length}</b>` : ''}${dr ? `<b class="wv-dr" data-tip="СП">${dr}</b>` : ''}${
      s.sd ? `<i class="wv-sd" aria-hidden="true">${s.sd === 'r' ? 'П' : 'Л'}</i>` : ''
    }</button>${
      s.sd
        ? ''
        : `<span class="wv-sl">${s.sl || s.n}${
            more.length
              ? ` <small class="wv-warn" data-tip="${esc('Еще в руках: ' + more.map(K.nm).join(', '))}">+${more.length}</small>`
              : ''
          }</span>`
    }${open ? popHtml(K, F, s) : ''}</div>`;
  }
  function popHtml(K, F, s) {
    const cur = F[s.k] || [],
      cand = K.L.filter(e => K.fits(s, e) && !cur.includes(e)),
      verb =
        s.kind === 'belt'
          ? 'На пояс'
          : s.kind === 'bag'
            ? 'Поднять'
            : s.kind === 'ammo'
              ? 'Под руку'
              : cur.length
                ? 'Заменить на'
                : 'Надеть',
      off = s.kind === 'belt' || s.kind === 'ammo' ? 'Убрать в сумку' : s.kind === 'bag' ? 'Сбросить' : 'Снять';
    return HTM`<div class="wv-pop" role="menu" aria-label="${esc(s.n)}">${cur
      .map(
        e =>
          `<button type="button" role="menuitem" data-wvoff="${s.k}|${K.L.indexOf(e)}">${pic(K, e)}<span>${off}: ${esc(K.nm(e))}</span></button>`
      )
      .join('')}${cand
      .map(
        e =>
          `<button type="button" role="menuitem" class="add" data-wvon="${s.k}|${K.L.indexOf(e)}">${pic(K, e)}<span>${verb}: ${esc(K.nm(e))}${
            K.live(e) ? '' : ' <small>(не с собой)</small>'
          }</span></button>`
      )
      .join(
        ''
      )}${cur.length || cand.length ? '' : '<p class="wv-empty">В инвентаре нет ничего для этого места</p>'}<button type="button" role="menuitem" class="wv-x" data-wvclose="1">Закрыть</button></div>`;
  }
  // кнопки окон персонажа в самом виде (решение автора 14.12.2026: «это в инвентаре тоже быть должно»): токен, лавка, а
  // профессии и книга заклинаний — там же, где их показывает боковая колонка листа (rail из sheet-gurps.js railX)
  // На широком окне справа видна сама боковая колонка с теми же кнопками — тогда у фигуры их не видно (sheet-witcher.css, 15.12.2026)
  function actsHtml(rail = '') {
    const U = G$.UI || {},
      cid = esc((X.C && X.C.id) || ''),
      b = (attr, ic, n) => `<button type="button" class="wv-act" ${attr}>${icon(ic)}<span>${n}</span></button>`;
    if (!cid) return '';
    return `<nav class="wv-acts" aria-label="Окна персонажа">${b('data-tokgo="1"', 'wv-token', 'Токен')}${
      U.shop ? b('data-shopgo="1"', 'wv-shop', 'Лавка') : ''
    }${/data-qol="profs"/.test(rail) ? b(`data-qol="profs" data-cid="${cid}"`, 'wv-craft', 'Профессии') : ''}${
      /data-sbook=/.test(rail) ? b(`data-sbook="${cid}"`, 'wv-book', 'Книга заклинаний') : ''
    }</nav>`;
  }
  // руки (gurps-hands.js): «Руки: 2 из 2», красным — «рук не хватает»; кто их занимает — в подсказке
  function handsHtml(K) {
    const H = G$.Hands;
    let h = null;
    try {
      h = H && H.handsOf(K.D, K.S);
    } catch (e) {
      h = null;
    }
    if (!h || !h.used.length) return '';
    const who = h.used.map(u => `${u.name} — ${u.n} ${u.n === 1 ? 'рука' : 'руки'}${u.note ? ' (' + u.note + ')' : ''}`).join('; ');
    return HTM`<small class="wv-hands${h.over ? ' bad' : ''}" data-hands="${h.over ? 'over' : 'ok'}" tabindex="0" data-tip="${esc(
      who + (h.over ? '. Сними что-то: базовые правила — две руки, сверх — только «Дополнительные руки».' : '')
    )}">${icon('wv-hands')}${h.over ? `Рук не хватает: ${h.total} из ${h.arms}` : `Руки заняты: ${h.total} из ${h.arms}`}</small>`;
  }
  function heroHtml(K, F, rail = '') {
    const C = X.C,
      own = okArt(C.fullArt),
      art = own ? C.fullArt : K.G.dollArt(C),
      g = K.G.genderOf(C),
      side = sd =>
        K.SL.filter(s => s.side === sd && s.sd !== 'l')
          .map(s => (s.sd ? twinHtml(K, F, s, SLOT[s.tw + '-l']) : slotHtml(K, F, s)))
          .join('');
    return HTM`<section class="wv-hero${K.SL.length > SLOTS.length ? ' sides' : ''}" aria-label="Надетое">\
      <div class="wv-col l">${side('l')}</div>\
      <figure class="wv-doll${own ? ' own' : ''}"><img class="wv-pic" src="${esc(art)}" data-fb="assets/doll/human-${g}.webp" alt="${esc(
        own ? 'Арт персонажа в полный рост' : `Манекен: ${g === 'f' ? 'женщина' : 'мужчина'}`
      )}" draggable="false">\
      <figcaption><b>${esc(C.name || 'Без имени')}</b>${K.D.raceName ? `<small>${esc(K.D.raceName)}</small>` : ''}${handsHtml(K)}${limbLine(K)}${
        K.G.dollFormHtml ? K.G.dollFormHtml(C) : ''
      }</figcaption>\
      ${actsHtml(rail)}<div class="wv-art"><button type="button" class="wv-ab" data-wvart="up" data-tip="Картинка персонажа в полный рост вместо манекена">${icon('u-upload')}<span>${
        own ? 'Заменить арт' : 'Загрузить арт'
      }</span></button>${own ? `<button type="button" class="wv-ab" data-wvart="off">${icon('u-close')}<span>Убрать арт</span></button>` : ''}</div></figure>\
      <div class="wv-col r">${side('r')}</div>\
      <div class="wv-bot">${side('b')}</div></section>`;
  }
  // место вещи словами: «Надето: правая рука», «В инвентаре», «В сумке: Рюкзак», «Не с собой»
  function placeName(K, F, e) {
    if (Inv.isAtt(K.L, e)) return '';
    const p = placeOf(K, F, e),
      s = inSlot(F, e);
    if (p === PL_EQ) return s ? `Надето: ${s.n.toLowerCase()}` : 'Надето: в руках';
    if (p === PL_INV) return 'В инвентаре';
    if (p === PL_AWAY) return 'Не с собой';
    const b = Inv.parent(K.L, e);
    return `В сумке: ${b ? K.nm(b) : ''}${b && !carriedBox(K, b) ? ' (сброшена)' : ''}`;
  }
  // поле «Где лежит» (карточка вещи и окно «Редактировать»): что можно выбрать этой вещи
  function whereOpts(K, F, e) {
    const cur = placeOf(K, F, e);
    return {
      cur,
      eq: cur === PL_EQ || !!slotFor(K, F, e),
      inv: !autoSlot(K, e),
      bags: bagsFor(K, e),
    };
  }
  const whereWhy = (K, e, o) =>
    !o.eq
      ? '«Надето» — только для вещей, у которых есть место на фигуре.'
      : o.inv
        ? ''
        : K.isCons(e)
          ? 'Расходник при себе висит на поясе: это «Надето».'
          : K.isBox(e)
            ? 'Сумка при себе — в слоте «Сумки»: это «Надето».'
            : 'Боеприпасы при себе — в слоте «Боеприпасы»: это «Надето».';
  const bagOpt = (K, b, curK) => {
    const cap = capOf(K, b),
      w = wIn(K, b),
      wf = v => K.G.wf(K.S, K.D, v);
    return `<option value="${esc(Inv.id(b))}"${Inv.id(b) === curK ? ' selected' : ''}>${esc(
      `${K.nm(b)} — ${cap ? (cap.lb ? `${wf(w)} / ${wf(cap.lb)}` : `${ammoN(K, b)} / ${cap.n} шт.`) : wf(w)}${carriedBox(K, b) ? '' : ' (сброшена)'}`
    )}</option>`;
  };
  function whereHtml(K, F, e) {
    if (Inv.isAtt(K.L, e)) return '';
    const i = K.L.indexOf(e),
      o = whereOpts(K, F, e),
      inBag = ![PL_EQ, PL_INV, PL_AWAY].includes(o.cur),
      b = (k, ic, n, on, dis) =>
        `<button type="button" class="${on ? 'on' : ''}" data-wvwhere="${k}|${i}" aria-pressed="${on}"${dis ? ' disabled' : ''}>${icon(ic)}<span>${n}</span></button>`,
      why = whereWhy(K, e, o);
    return HTM`<div class="wv-where" role="group" aria-label="Где лежит"><small class="wv-wh">Где лежит</small><div class="wv-seg">${b(PL_EQ, 'wv-body', 'Надето', o.cur === PL_EQ, !o.eq)}${b(
      PL_INV,
      'wv-hands',
      'В инвентаре',
      o.cur === PL_INV,
      !o.inv && o.cur !== PL_INV
    )}${b('bag', 'wv-bag', 'В сумке', inBag, !o.bags.length)}${b(PL_AWAY, 'wv-misc', 'Не с собой', o.cur === PL_AWAY)}</div>${
      inBag ? `<select class="wv-wbag" data-wvwbag="${i}" aria-label="Сумка">${o.bags.map(x => bagOpt(K, x, o.cur)).join('')}</select>` : ''
    }${why ? `<p class="wv-why">${esc(why)}</p>` : ''}</div>`;
  }
  // режимы оружия (как строки под предметом в прежнем списке и в GMentor): урон крупно, дальше — навык, досягаемость, парирование,
  // блок, точность, дальность, скорострельность, выстрелы, громоздкость, отдача, СЛ. full = false — карточка наведения: главное
  function wsHtml(K, e, full) {
    const { G, D } = K,
      WC = G.weapons(D, X.calc());
    return K.W(e)
      .map(w => {
        const m = WC.find(y => y.item === e.name && (y.usage || '') === (w.usage || '')),
          F = [
            ['навык', m && m.skill != null ? m.skill : '', 1],
            ['дос.', w.reach],
            ['пар.', m && m.parry != null ? m.parry + (m.parryTag || '') : w.parry],
            ['блок', m && m.block != null ? m.block : w.block, 1],
            ['точн.', w.accuracy],
            ['дальн.', w.range],
            ['скор.', w.rate_of_fire],
            ['выстр.', w.shots, 1],
            ['громоздк.', w.bulk, 1],
            ['отдача', w.recoil, 1],
            ['СЛ', w.strength],
          ].filter(([, v, more]) => (full || !more) && v !== undefined && v !== null && v !== '' && !/^no$/i.test(String(v)));
        return `<div class="wv-wm">${w.usage ? `<i>${esc(G.usageRu(w.usage))}</i>` : ''}<b>${esc(G.dmgRu(m ? m.damage : w.damage))}</b>${F.map(
          ([k, v]) => `<small><span>${k}</span> ${esc(v)}</small>`
        ).join('')}</div>`;
      })
      .join('');
  }
  // качество словом: АвПП — из таблицы сеттинга (Grade), GURPS — еще и через обвес «Отличное качество»
  const qualTxt = (K, e) => {
    const gl = K.G.Grade && K.G.Grade.label ? K.G.Grade.label(K.S, e) : {};
    return gl.text || qualAtt(K, e);
  };
  // прочность вещи (Basic Set, с. 483): строка, только когда вещь не цела
  const durTxt = (K, e) => {
    const st = K.G.objState ? K.G.objState(e) : { k: 'ok' };
    return st.k === 'ok' ? '' : st.k === 'off' || st.k === 'gone' ? st.txt : `ЕЖ ${st.cur}/${st.H} · ${st.txt}`;
  };
  // карточка при наведении (только чтение): название в цвете качества, вид и место, урон и СП, свойства, вес, цена, где лежит, описание
  function hovHtml(K, F, e) {
    if (!e) return '';
    const { G, S, D } = K,
      s = inSlot(F, e),
      kind = { weap: 'Оружие', armor: 'Броня', cons: 'Расходник', mat: 'Материал', misc: 'Прочее' }[K.catOf(e)],
      qq = qId(K, e),
      gk = gearOf(e, S) || {},
      mat = (MATS.find(([k]) => k === gk.mat) || [])[1],
      q = Inv.qty(e),
      dr = G.eqx(e).dr || [],
      desc = String(G.descOf(S, e) || G.codesRu(e.notes) || ''),
      IU = G$.ItemUse,
      eff = IU && IU.usable(S, e) ? IU.effText(S, e) : '',
      A = Inv.atts(K.L, e),
      fx = fxOf(e),
      row = (k, v) => (v === '' || v == null ? '' : `<div class="wv-kv"><small>${k}</small><span>${v}</span></div>`);
    const ws = wsHtml(K, e, false);
    return HTM`<b class="wv-hn${qq ? ' q-' + qq : ''}">${esc(K.nm(e))}${q !== 1 ? ` <small>× ${q}</small>` : ''}</b><small class="wv-hk">${esc(
      [kind, s ? s.n : ''].filter(Boolean).join(' · ')
    )}</small>${ws ? `<div class="wv-ws">${ws}</div>` : ''}${
      dr.length ? row('СП', esc(dr.map(z => `${[...new Set((z.loc || []).map(locRu))].join(', ')} ${z.n}`).join('; '))) : ''
    }${row('Качество', esc(qualTxt(K, e)))}${row('Прочность', esc(durTxt(K, e)))}${row('Материал', mat ? esc(mat) : '')}${row(
      'Обвесы',
      A.length ? esc(A.map(K.nm).join(', ')) : ''
    )}${row('Свойства', fx.length ? esc(fx.join(', ')) : '')}${row('Действие', eff ? esc(eff) : '')}${row(
      'Вес',
      esc(G.wf(S, D, e.weight)) + (q !== 1 ? ` × ${q}` : '')
    )}${row('Цена', esc(G.pf(S, e)))}${row('Где лежит', esc(placeName(K, F, e)))}${
      desc ? `<p class="wv-desc">${esc(desc.length > 200 ? desc.slice(0, 200) + '…' : desc)}</p>` : ''
    }`;
  }
  // подсказка предмета: название, вид, урон и СП, вес, цена, качество, материал, описание; «Надеть»/«Снять»
  function tipHtml(K, F, e) {
    if (!e) return '';
    const { G, S, D, L } = K,
      i = L.indexOf(e),
      s = inSlot(F, e),
      to = s ? null : slotFor(K, F, e),
      kind = { weap: 'Оружие', armor: 'Броня', cons: 'Расходник', mat: 'Материал', misc: 'Прочее' }[K.catOf(e)],
      gk = gearOf(e, S) || {},
      mat = (MATS.find(([k]) => k === gk.mat) || [])[1],
      q = Inv.qty(e),
      qq = qId(K, e),
      dr = G.eqx(e).dr || [],
      desc = String(G.descOf(S, e) || G.codesRu(e.notes) || ''),
      fx = fxOf(e),
      row = (k, v, cls = '') => (v === '' || v == null ? '' : `<div class="wv-kv${cls}"><small>${k}</small><span>${v}</span></div>`);
    const ws = wsHtml(K, e, true);
    const IU = G$.ItemUse,
      use = IU && IU.usable(S, e),
      coat = IU && IU.coatLine ? IU.coatLine(e) : '';
    // обвесы оружия: что прикреплено, что дает, «Снять»; «Прикрепить» — из подходящих вещей инвентаря (или перетащить на оружие)
    const A = Inv.atts(L, e),
      cand = K.W(e).length && !Inv.isAtt(L, e) ? L.filter(a => !Inv.isAtt(L, a) && attOk(K, a, e)) : [];
    const atts =
      A.length || cand.length
        ? HTM`<div class="wv-sec wv-atts"><small class="wv-wh">Обвесы</small>${A.map(
            a =>
              `<div class="wv-att">${pic(K, a)}<span><b>${esc(K.nm(a))}</b>${
                fxOf(a).length ? `<small>${esc(fxOf(a).join(', '))}</small>` : ''
              }</span><button type="button" class="btn sm ghost" data-wvdet="${L.indexOf(a)}" aria-label="${esc(`Снять с оружия: ${K.nm(a)}`)}">Снять</button></div>`
          ).join('')}${
            cand.length
              ? `<select class="wv-attsel" data-wvatt="${i}" aria-label="Прикрепить обвес"><option value="">Прикрепить…</option>${cand
                  .map(a => `<option value="${L.indexOf(a)}">${esc(K.nm(a))}</option>`)
                  .join('')}</select>`
              : ''
          }</div>`
        : '';
    // колчан и магазин: что внутри, каждое — своей карточкой
    const inside = ammoBox(K, e) ? Inv.kids(L, e).filter(k => !k.att) : [];
    const ins = inside.length
      ? HTM`<div class="wv-sec wv-ins"><small class="wv-wh">Внутри: ${ammoN(K, e)}</small>${inside
          .map(
            k =>
              `<button type="button" class="wv-insb" data-wvcard="${L.indexOf(k)}">${pic(K, k)}<span>${esc(K.nm(k))}</span><b>${Inv.qty(k)}</b></button>`
          )
          .join('')}</div>`
      : '';
    // одинаковые вещи этого места: значком «×N» или каждая своим
    const h = hashOf(sigOf(K, e)),
      pl = placeOf(K, F, e),
      same = L.filter(y => y !== e && !Inv.isAtt(L, y) && placeOf(K, F, y) === pl && hashOf(sigOf(K, y)) === h),
      exp = (X.invView().wvx || []).includes(h);
    const stk = same.length
      ? `<div class="wv-kv wv-stkr"><small>Одинаковых</small><span>${same.length + 1}<button type="button" class="btn sm ghost" data-wvexp="${h}" aria-pressed="${exp}">${
          exp ? 'Собрать в «×' + (same.length + 1) + '»' : 'Показать каждую'
        }</button></span></div>`
      : '';
    // редкое — под «Подробнее»: отметка «контейнер» у любой вещи
    const more = Inv.isAtt(L, e)
      ? ''
      : HTM`<details class="wv-more"><summary>Подробнее</summary><label class="chk small wv-boxc"><input type="checkbox" data-wvbox="${i}"${
          Inv.isBox(L, e) ? ' checked' : ''
        }${Inv.kids(L, e).some(k => !k.att) ? ' disabled' : ''}><span>Это контейнер</span></label>${
          Inv.kids(L, e).some(k => !k.att) ? '<p class="wv-why">Внутри есть вещи: сначала выложи их.</p>' : ''
        }</details>`;
    return HTM`<div class="wv-tip wv-card" id="wv-tip" data-grec="e|${i}" role="dialog" aria-label="${esc(K.nm(e))}"><button type="button" class="wv-cx" data-wvcclose="1" aria-label="Закрыть карточку">×</button><div class="wv-th">${pic(
      K,
      e
    )}<div><h3 class="nm2${qq ? ' q-' + qq : ''}"><span>${esc(K.nm(e))}</span></h3><small>${esc(
      [kind, placeName(K, F, e)].filter(Boolean).join(' · ')
    )}</small></div></div>${ws ? `<div class="wv-ws">${ws}</div>` : ''}${
      dr.length
        ? `<div class="wv-kv"><small>СП</small><span>${dr.map(z => `${esc([...new Set((z.loc || []).map(locRu))].join(', '))} ${z.n}`).join('; ')}</span></div>`
        : ''
    }${row('Вес', esc(G.wf(S, D, e.weight)) + (q !== 1 ? ` × ${q}` : ''))}${row('Цена', esc(G.pf(S, e)))}${row('Количество', q !== 1 ? q : '')}${stk}${row(
      'Качество',
      esc(qualTxt(K, e)),
      qq ? ' wv-qrow q-' + qq : ''
    )}${row('Прочность', esc(durTxt(K, e)), ' wv-dur')}${row('Материал', mat ? esc(mat) : '')}${row('Свойства', fx.length ? esc(fx.join(', ')) : '')}${
      use ? row('Действие', esc(IU.effText(S, e) || 'эффект не распознан: окно спросит, что дает предмет')) : ''
    }${coat ? `<div class="wv-kv wv-coat"><small>Нанесено</small><span>${esc(coat)}</span></div>` : ''}${atts}${ins}${
      desc ? `<p class="wv-desc">${esc(desc.length > 420 ? desc.slice(0, 420) + '…' : desc)}</p>` : ''
    }${whereHtml(K, F, e)}<div class="wv-ta">${
      s
        ? `<button type="button" class="btn sm" data-wvoff="${s.k}|${i}">${s.kind === 'belt' || s.kind === 'ammo' ? 'Убрать в сумку' : s.kind === 'bag' ? 'Сбросить' : 'Снять'}</button>`
        : to
          ? `<button type="button" class="btn sm" data-wvon="${to.k}|${i}">${to.kind === 'belt' ? 'На пояс' : to.kind === 'bag' ? 'Поднять' : 'Надеть'}: ${esc(to.n.toLowerCase())}</button>`
          : ''
    }${use ? IU.btn(S, e, i, '', '', { label: true }) : ''}${
      coat ? `<button type="button" class="btn sm ghost" data-wvwipe="${i}">Стереть</button>` : ''
    }</div><div class="wv-ta wv-ta2">${
      // действия строки прежнего списка «Снаряжение»: количество, применить, передать, продать за полцены, убрать
      K.isBox(e)
        ? ''
        : `<span class="stepper"><button type="button" data-geq="${i}|-1" aria-label="Меньше">−</button><b>${q}</b><button type="button" data-geq="${i}|1" aria-label="Больше">+</button></span>`
    }<button type="button" class="btn sm ghost gy-pen wv-edit" data-gypen="1">Редактировать</button>${G$.ItemGive ? G$.ItemGive.btn(i) : ''}<button type="button" class="ib" data-gesell="${i}" data-tip="Продать одну штуку за полцены" aria-label="Продать одну штуку за полцены">½</button><button type="button" class="ib x" data-gedel="equip|${i}" data-tip="Убрать предмет" aria-label="Убрать предмет">×</button></div>${more}</div>`;
  }
  // главные числа: ЕЖ и ЕУ (нажать — ввести), защиты, СП по частям тела, урон надетого оружия
  // части тела: что не в порядке — строкой (подпись под фигурой, подписи для чтеца)
  const limbSay = (K, z) =>
    z.parts
      .map(p => [p, Limbs.stateOf(K.D, p)])
      .filter(([, st]) => st)
      .map(([p, st]) => `${p.n.toLowerCase()} ${Limbs.stName(st)}`)
      .join(', ');
  function limbLine(K) {
    const H = Limbs.hurt(K.D);
    return H.length
      ? `<small class="wv-hurt">${H.map(p => `<span class="st-${p.st}">${esc(p.n)}: ${Limbs.stName(p.st)}</span>`).join('')}</small>`
      : '';
  }
  // последствия по Basic Set (gurps-limbs.js fx): что лист уже учел в Ходе, атаках и руках
  function limbNotes(K) {
    const N = Limbs.fx(K.D).notes;
    return `<p class="wv-lnote">${
      N.length
        ? 'Учтено в листе: ' + esc(N.join('; ')) + '.'
        : 'Выбита — отметка без правил; искалеченная и отсутствующая часть меняют Ход, атаки и руки по Basic Set.'
    }</p>`;
  }
  // броня части тела подробно (прежняя таблица «Подробно: каждая часть тела и что дает СП»): СП против видов урона и что его дает
  const GL_RU = {
      skull: 'Череп',
      eye: 'Глаза',
      face: 'Лицо',
      neck: 'Шея',
      torso: 'Торс',
      vitals: 'Органы',
      groin: 'Пах',
      arm: 'Руки',
      hand: 'Кисти',
      leg: 'Ноги',
      foot: 'Ступни',
    },
    TY = [
      ['cr', 'дроб.'],
      ['cut', 'реж.'],
      ['imp', 'прон.'],
      ['pi', 'пробив.'],
      ['burn', 'обжиг.'],
    ],
    TY_RU = { cr: 'дроб.', cut: 'реж.', imp: 'прон.', pi: 'пробив.', burn: 'обжиг.', cor: 'разъед.', tox: 'токс.', fat: 'утомл.' };
  const specTxt = sp =>
    sp
      ? ' против ' +
        (
          String(sp)
            .toLowerCase()
            .match(/burn|cor|cr|cut|imp|pi|tox|fat/g) || [sp]
        )
          .map(k => TY_RU[k] || k)
          .join(', ')
      : '';
  function drDetail(K, P) {
    const { G, D, S, L } = K,
      worn = L.filter(x => G.eqx(x).dr && Inv.carried(L, x, 'equipped') && Inv.worn(L, x));
    return P.map(gl => {
      const skull = gl === 'skull' ? 2 : 0,
        v = G.drGcs(D, gl, '') + skull,
        grp = {};
      TY.forEach(([t, nm]) => {
        const x = G.drGcs(D, gl, t) + skull;
        if (x !== v) grp[x] = [...(grp[x] || []), nm];
      });
      const vs = Object.entries(grp)
          .map(([x, A]) => `${A.join(', ')} ${x}`)
          .join('; '),
        sd = G.drSidesTxt ? G.drSidesTxt(D, gl, '') : '',
        src = [
          ...worn.flatMap(x =>
            G.eqx(x)
              .dr.filter(z => G.locAny(z.loc, gl))
              .map(z => `${K.nm(x)}${G.locSideTxt(z.loc, gl)} ${z.n}${specTxt(z.spec)}`)
          ),
          ...(D.traits || []).flatMap(t =>
            (t.features || [])
              .filter(f => f.type === 'dr_bonus' && (G.locAny(f.locations, gl) || (f.locations || []).includes('all')))
              .map(
                f => `${G.ruName(S, 't', t) || t.name} ${(Number(f.amount) || 0) * (f.per_level ? G.lv(t) : 1)}${specTxt(f.specialization)}`
              )
          ),
          ...(skull ? ['череп сам 2'] : []),
        ];
      return HTM`<div class="wv-drd"><div class="wv-drh"><span>${GL_RU[gl] || gl}</span><b>СП ${v}</b></div>${
        sd ? `<small>${esc(sd)}</small>` : ''
      }${vs ? `<small>Против видов урона: ${esc(vs)}</small>` : ''}<small class="wv-drs2">Дает: ${src.length ? esc(src.join('; ')) : 'ничего'}</small></div>`;
    }).join('');
  }
  // окно части тела: броня подробно, у конечностей — еще четыре состояния; закрепленное чертой — подписью, без кнопок
  function limbPop(K) {
    if (!limbK) return '';
    const Z = X.DOLL_ZONES.find(([P]) => P[0] === limbK);
    if (!Z) return '';
    const z = Limbs.zoneState(K.D, limbK),
      zn = Z[1];
    return HTM`<div class="wv-lpop" role="group" aria-label="${esc(zn)}"><h5>${esc(zn)}</h5>${drDetail(K, Z[0])}${
      z.parts.length
        ? `<small class="wv-wh">Состояние</small>${z.parts
            .map(p => {
              const st = Limbs.stateOf(K.D, p);
              return `<div class="wv-lrow"><span>${esc(p.n)}</span>${
                p.fixed
                  ? `<em class="st-${p.fixed}">${Limbs.stName(p.fixed)} (черта «${esc(p.why)}»)</em>`
                  : `<span class="wv-lseg" role="radiogroup" aria-label="${esc(p.n)}">${Limbs.ST.map(
                      ([k, nm]) =>
                        `<button type="button" role="radio" aria-checked="${st === k}" class="${st === k ? 'on' : ''}${k ? ' st-' + k : ''}" data-wvls="${p.key}|${k}">${nm}</button>`
                    ).join('')}</span>`
              }</div>`;
            })
            .join('')}${limbNotes(K)}`
        : ''
    }<button type="button" class="btn sm ghost" data-wvlclose="1">Закрыть</button></div>`;
  }
  function statsHtml(K) {
    const { G, D } = K,
      c = X.calc(),
      WC = G.weapons(D, c),
      best = k => WC.filter(w => w[k] != null).reduce((m, w) => Math.max(m, w[k]), -Infinity),
      num = (k, n, max) => {
        const v = max - (Number(D[k]) || 0);
        return `<div class="wv-st"><small>${n}</small><span><button type="button" class="wv-num${v <= 0 ? ' bad' : ''}" data-wvnum="${k}|${max}" aria-label="${n} сейчас ${v} из ${max}. Изменить">${v}</button><small>/ ${max}</small></span></div>`;
      },
      def = (n, v) => `<div class="wv-st"><small>${n}</small>${isFinite(v) ? X.R(n, v, 'def') : '<b class="muted">—</b>'}</div>`;
    const atk = WC.filter(w => !w.natural)
      .map(
        w =>
          `<div class="wv-atk"><span>${esc(G.ruName(K.S, 'e', { name: w.item }) || w.item)}${w.usage ? ` <small>${esc(G.usageRu(w.usage))}</small>` : ''}</span>${
            w.skill == null
              ? ''
              : X.R(
                  w.item + ': ' + (w.skillName || 'атака'),
                  w.skill,
                  w.ranged ? 'ratk' : 'atk',
                  'dx',
                  w.damage,
                  '',
                  w.ranged ? { ranged: 1, item: w.item } : null
                )
          }<button type="button" class="roll" data-gdmg="${esc(w.damage)}" data-gdt="${esc(w.item)}">${esc(G.dmgRu(w.damage))}</button></div>`
      )
      .join('');
    return HTM`<section class="wv-stats" aria-label="Главные числа"><div class="wv-sts">${num('hpLost', 'ЕЖ', c.hp)}${num('fpLost', 'ЕУ', c.fp)}${def('Уклонение', c.dodge)}${def(
      'Парирование',
      best('parry')
    )}${def('Блок', best('block'))}</div><h4>СП по частям тела</h4><div class="wv-drs">${X.DOLL_ZONES.map(([P, n]) => {
      // плитка с конечностями — кнопка: выбита, искалечена, отсутствует (gurps-limbs.js)
      const z = Limbs.zoneState(K.D, P[0]),
        cls = `${drv(K, P[0]) ? 'on' : ''}${z.st ? ' st-' + z.st : ''}`,
        // АвПП: у сторон разное СП — обе числом «правая/левая»
        sd = K.SL.length > SLOTS.length ? K.G.drSidesTxt(K.D, P[0], '') : '',
        sdv = sd ? K.G.drSides(K.D, P[0], '') : [];
      // каждая плитка — кнопка: броня подробно (против видов урона, что дает СП); у конечностей — еще состояние
      return `<button type="button" class="${cls}${limbK === P[0] ? ' open' : ''}" data-wvlimb="${P[0]}" aria-expanded="${limbK === P[0]}" aria-label="${esc(
        `${n}: СП ${drv(K, P[0])}${sd ? ' (' + sd + ')' : ''}${z.st ? ', ' + limbSay(K, z) : ''}. Подробно${z.parts.length ? ' и состояние' : ''}`
      )}"><small>${n}</small><b${sd ? ` class="wv-dsd"` : ''}>${sd ? sdv.join('/') : drv(K, P[0])}</b>${z.st ? `<i class="wv-lb st-${z.st}">${P[0] === 'skull' ? 'глаз ' : ''}${Limbs.stShort(z.st)}${z.n > 1 ? ' ×' + z.n : ''}</i>` : ''}</button>`;
    }).join('')}</div>${limbPop(K)}<h4>Оружие в руках</h4>${atk || '<p class="wv-empty">Ничего: надень оружие в слот руки</p>'}</section>`;
  }
  function topHtml(K) {
    const { G, S, D } = K,
      c = X.calc(),
      P = c.pts;
    return HTM`<div class="wv-top"><button type="button" class="wv-tb" data-wvmoney="1" aria-expanded="${moneyOpen}" data-tip="Деньги: нажми, чтобы изменить">${icon('u-coins')}<b>${esc(
      wvMoney(G, S, D)
    )}</b></button>${wvLoad(G, S, D, c)}<span class="wv-tb" data-tip="Очки персонажа: осталось потратить">${icon('u-points')}<small>очки</small><b class="${P.left < 0 ? 'bad' : ''}">${P.left}</b><small>из ${
      P.start + P.earned
    }</small></span></div>${moneyOpen ? `<div class="wv-money">${G.moneyHtml(S, D, 'Деньги')}</div>` : ''}`;
  }
  // то, что было во вкладке «Снаряжение» (в этом виде ее нет, аудит 5): своя запись, добавить или купить, поиск и порядок
  function toolsHtml(K) {
    const V = X.invView();
    return HTM`<div class="wv-tools" role="toolbar" aria-label="Вещи: добавить, найти, порядок">${
      K.G.customBtn ? K.G.customBtn('e') : ''
    }<button type="button" class="btn ghost sm" data-gadd="item">${icon('plus')}Добавить или купить предмет</button><input type="search" class="wv-find" data-gefind="1" value="${esc(
      V.q || ''
    )}" placeholder="Найти предмет" aria-label="Найти предмет">${
      K.L.length > 1
        ? `<span class="wv-sort"><small>Порядок:</small>${[
            ['name', 'А–Я'],
            ['cat', 'Категория'],
            ['price', 'Цена'],
            ['weight', 'Вес'],
          ]
            .map(([k, n]) => `<button type="button" class="btn ghost sm" data-gesort="${k}">${n}</button>`)
            .join('')}</span>`
        : ''
    }</div>`;
  }
  // ремесло АвПП — в книге профессий (клавиша K, «Профессии» справа), раздела «Ремесло» в инвентаре нет (замечание автора 15.12.2026)
  // листание разделов: «◀ прежний · текущий · следующий ▶», точки — все разделы
  function navHtml(pages, cur, extra) {
    const n = pages.length,
      k = Math.max(
        0,
        pages.findIndex(p => p.id === cur)
      ),
      prev = pages[(k - 1 + n) % n],
      next = pages[(k + 1) % n];
    // у стрелок нет всплывающей подсказки (решение автора 14.12.2026, аудит 5): только aria-label; «⋯» — в ряду точек (класс has-m)
    return HTM`<nav class="wv-nav${extra ? ' has-m' : ''}" aria-label="Разделы листа"><button type="button" class="wv-arr prev" id="wvPrev" data-ptab="${prev.id}" aria-label="Предыдущий раздел: ${esc(prev.title)}">◀</button><button type="button" class="wv-nt" id="wvPrevT" data-ptab="${prev.id}" tabindex="-1" aria-hidden="true">${esc(
      prev.title
    )}</button><h2 class="wv-cur">${esc(pages[k].title)}</h2><button type="button" class="wv-nt" id="wvNextT" data-ptab="${next.id}" tabindex="-1" aria-hidden="true">${esc(
      next.title
    )}</button><button type="button" class="wv-arr next" id="wvNext" data-ptab="${next.id}" aria-label="Следующий раздел: ${esc(
      next.title
    )}">▶</button><div class="wv-dots" role="tablist" aria-label="Все разделы">${pages
      .map(
        p =>
          `<button type="button" role="tab" class="wv-dot${p.id === pages[k].id ? ' on' : ''}" aria-selected="${p.id === pages[k].id}" data-ptab="${p.id}" data-tip="${esc(p.title)}"><span class="sr-only">${esc(p.title)}</span></button>`
      )
      .join('')}</div>${extra || ''}</nav>`;
  }

  // ---------- вывод ----------
  // t — экранный макет листа, ctx — контекст виджетов, tab — текущая вкладка; ответ — вкладка, которая показана
  // rail — кнопки окон персонажа для боковой колонки листа (Tpl.rail: «Профессии», «Книга заклинаний»)
  let lastMenu = '';
  function render(root, t, ctx, tab, Tpl, rail = '') {
    const U = G$.UI || {},
      hid = ((U.sheetTabs || {})[U.cid] || []).filter(id => t.pages.some(p => p.id === id)),
      vis = t.pages.filter(p => !hid.includes(p.id)),
      pages = [...(vis.length ? vis : t.pages)].filter(p => !gearPage(p)),
      at = (vis.length ? vis : t.pages).findIndex(gearPage);
    // «Инвентарь» — на месте вкладки «Снаряжение»: в этом виде ее нет, все ее части — в «Инвентаре» (аудит 5, решение автора
    // 14.12.2026); нет такой вкладки — «Инвентарь» вторым. Сохраненная вкладка «Снаряжение» (C.lastTab) открывает «Инвентарь»
    pages.splice(at >= 0 ? at : Math.min(1, pages.length), 0, { id: INV, title: 'Инвентарь' });
    if (tab == null || !pages.some(p => p.id === tab)) tab = INV;
    if (tab !== INV) {
      // разметка собирается целиком в стороне и пишется в лист один раз: при записи по частям (сначала вкладки макета,
      // потом замена их на стрелки и точки) полоса разделов на экране пересоздавалась при каждой смене раздела — мигала
      const tmp = document.createElement('div'),
        id = Tpl.render(tmp, t, ctx, { tab, rail }),
        sh = tmp.querySelector('.sheet');
      if (sh) {
        sh.classList.add('wv');
        const st = sh.querySelector('nav.stabs'),
          menu = st && st.querySelector('.stabs-m');
        // в «⋯» (какие разделы показывать) нет вкладки «Снаряжение»: в этом виде ее нет (аудит 5)
        if (menu)
          t.pages.filter(gearPage).forEach(g => {
            const i = menu.querySelector(`[data-ptabh="${g.id}"]`);
            if (i && i.closest('label')) i.closest('label').remove();
          });
        // «⋯» (какие разделы показывать) — тот же и на странице «Инвентарь»: полоса разделов одна на всех страницах
        lastMenu = menu ? menu.outerHTML : '';
        if (st) st.outerHTML = navHtml(pages, id, lastMenu);
        else sh.insertAdjacentHTML('afterbegin', navHtml(pages, id));
      }
      root.innerHTML = tmp.innerHTML;
      return id;
    }
    const K = kit(),
      F = K.fill();
    const cid = (X.C && X.C.id) || '';
    // перенос worn (один раз на открытие персонажа; новые вещи — при следующей отрисовке): записать явно, как показывает фигура
    const moved = normWorn(K);
    if (cid !== who) {
      who = cid;
      sel = -1;
      multi.clear();
      card = false;
      popK = '';
      limbK = '';
      if (moved) setTimeout(() => X.C && (X.C.id || '') === cid && X.save(), 0);
    }
    if (selE && !K.L.includes(selE)) {
      sel = -1;
      card = false;
    } else if (selE && K.L.length !== lastLen && K.L[sel] !== selE) sel = K.L.indexOf(selE);
    if (sel >= K.L.length) sel = -1;
    selE = sel >= 0 ? K.L[sel] : null;
    lastLen = K.L.length;
    for (const i of multi) if (i >= K.L.length) multi.delete(i);
    root.innerHTML = HTM`<div class="sheet wv wv-page">${navHtml(pages, INV, lastMenu)}${Tpl.rail ? Tpl.rail(rail) : ''}${topHtml(K)}${toolsHtml(K)}<div class="wv-main">${gridHtml(K, F)}${heroHtml(K, F, rail)}<aside class="wv-side" aria-label="Главные числа">${statsHtml(K)}</aside></div><div class="wv-cardw">${
      card && K.L[sel] ? tipHtml(K, F, K.L[sel]) : ''
    }</div><div class="wv-hov" role="tooltip" hidden></div></div>`;
    wire(root.querySelector('.wv-page'));
    // выбранная вещь в свернутой группе — с клавиатуры в сетку входит первая видимая
    if (!root.querySelector('.wv-inv .wv-cell[tabindex="0"]')) {
      const c1 = root.querySelector('.wv-inv .wv-cell');
      if (c1) c1.tabIndex = 0;
    }
    placeCard();
    return INV;
  }
  // обработчики страницы вида (страница рисуется заново при каждой перерисовке листа)
  function wire(el) {
    if (!el) return;
    const img = el.querySelector('.wv-pic');
    if (img)
      img.addEventListener('error', () => {
        const fb = img.dataset.fb;
        if (fb && !img.src.endsWith(fb)) img.src = fb;
      });
    const hoverOk = () => typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches && innerWidth > 900;
    // полная карточка у вещи (на узком экране — снизу листом)
    const openCard = (i, kb) => {
      const K = kit(),
        w = el.querySelector('.wv-cardw');
      sel = i;
      selE = K.L[i] || null;
      card = true;
      hideHov();
      if (w) w.innerHTML = tipHtml(K, K.fill(), K.L[i]);
      placeCard();
      if (kb) refocus('.wv-card button:not(.wv-cx), .wv-card .wv-cx');
    };
    // карточка наведения: с задержкой, у курсора, не за краем экрана; при открытой карточке по щелчку — нет
    const hov = el.querySelector('.wv-hov');
    let hovT = 0,
      hovC = null,
      XY = [0, 0];
    const posHov = () => {
      if (!hov || hov.hidden) return;
      const w = hov.offsetWidth,
        h = hov.offsetHeight;
      let x = XY[0] + 16,
        y = XY[1] + 16;
      if (x + w > innerWidth - 8) x = XY[0] - w - 12;
      if (y + h > innerHeight - 8) y = innerHeight - h - 8;
      hov.style.left = Math.max(8, x) + 'px';
      hov.style.top = Math.max(8, y) + 'px';
    };
    const showHov = c => {
      if (!hov || card || !c.isConnected) return;
      const K = kit(),
        x = K.L[Number(c.dataset.wvi)];
      if (!x) return;
      hov.innerHTML = hovHtml(K, K.fill(), x);
      hov.hidden = false;
      posHov();
    };
    function hideHov() {
      clearTimeout(hovT);
      hovC = null;
      if (hov) hov.hidden = true;
    }
    el.addEventListener('mouseover', e => {
      if (!hoverOk() || card) return;
      const c = e.target.closest('[data-wvi]');
      if (!c || c.closest('.wv-pop, .wv-card') || c === hovC) return;
      hideHov();
      hovC = c;
      hovT = setTimeout(() => showHov(c), 350);
    });
    el.addEventListener('mousemove', e => {
      XY = [e.clientX, e.clientY];
      posHov();
    });
    el.addEventListener('mouseout', e => {
      const c = e.target.closest && e.target.closest('[data-wvi]');
      if (c && c === hovC && !c.contains(e.relatedTarget)) hideHov();
    });
    // телефон: долгое нажатие — карточка для чтения, касание — полная карточка снизу
    let lpT = 0,
      lp = false,
      lp0 = null;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      const c = e.target.closest('[data-wvi]');
      if (!c || c.closest('.wv-pop, .wv-card')) return;
      lp = false;
      lp0 = [e.clientX, e.clientY];
      clearTimeout(lpT);
      lpT = setTimeout(() => {
        lp = true;
        XY = lp0;
        hovC = c;
        const was = card;
        card = false;
        showHov(c);
        card = was;
      }, 500);
    });
    el.addEventListener('pointermove', e => {
      if (lp0 && Math.hypot(e.clientX - lp0[0], e.clientY - lp0[1]) > 10) clearTimeout(lpT);
    });
    const lpEnd = () => {
      clearTimeout(lpT);
      lp0 = null;
      if (lp) setTimeout(hideHov, 1500);
    };
    el.addEventListener('pointerup', lpEnd);
    el.addEventListener('pointercancel', lpEnd);
    el.addEventListener('contextmenu', e => {
      if (lp) e.preventDefault();
    });
    el.addEventListener('click', e => {
      const t = e.target.closest('button,[data-wvi],[data-wvnum]');
      if (!t || !el.contains(t)) return;
      const K = kit(),
        ds = t.dataset;
      const stop = () => (e.stopPropagation(), e.preventDefault());
      // после долгого нажатия касание не открывает карточку
      if (lp && t.closest('[data-wvi]')) {
        lp = false;
        return stop();
      }
      if (ds.wvcclose) {
        stop();
        return closeCard();
      }
      // обвес: снять с оружия (остается рядом в инвентаре)
      if (ds.wvdet !== undefined) {
        stop();
        const a = K.L[Number(ds.wvdet)];
        if (!a || !Inv.isAtt(K.L, a)) return;
        const w = Inv.parent(K.L, a);
        detach(K, a);
        if (w) sel = K.L.indexOf(w);
        commit();
        return refocus('.wv-card .wv-attsel, .wv-card .wv-cx');
      }
      // патроны в колчане: открыть их карточку
      if (ds.wvcard !== undefined) {
        stop();
        return openCard(Number(ds.wvcard), e.detail === 0);
      }
      // одинаковые вещи: показать каждую или снова собрать в «×N»
      if (ds.wvexp) {
        stop();
        const V = X.invView(),
          A = Array.isArray(V.wvx) ? V.wvx : [];
        V.wvx = A.includes(ds.wvexp) ? A.filter(x => x !== ds.wvexp) : [...A, ds.wvexp];
        X.save(true);
        return refocus(`[data-wvexp="${ds.wvexp}"]`);
      }
      if (ds.wvf !== undefined) {
        stop();
        X.invView().wvf = ds.wvf;
        return X.save(true);
      }
      // плитка полки: открыть место
      if (ds.wvp !== undefined) {
        stop();
        X.invView().wvp = ds.wvp;
        X.save(true);
        return refocus(`[data-wvp="${ds.wvp}"]`);
      }
      // группа «Все»: свернуть или раскрыть (помнится)
      if (ds.wvfold !== undefined) {
        stop();
        const V = X.invView();
        if (!V.wvc || typeof V.wvc !== 'object') V.wvc = { [PL_EQ]: 1 };
        V.wvc[ds.wvfold] = V.wvc[ds.wvfold] ? 0 : 1;
        X.save(true);
        return refocus(`[data-wvfold="${ds.wvfold}"]`);
      }
      if (ds.wvren !== undefined) {
        stop();
        const b = K.L[Number(ds.wvren)];
        if (!b) return;
        const dict = K.G.ruName(K.S, 'e', { ...b, ru: '' }) || b.name;
        return askText('Название сумки', K.nm(b)).then(v => {
          if (v == null || !X.D || !(X.D.equip || []).includes(b)) return;
          v = String(v).trim();
          if (!v || v === dict) delete b.ru;
          else b.ru = v;
          toast('Название: ' + (v || dict));
          commit();
        });
      }
      if (ds.wvdrop !== undefined || ds.wvpick !== undefined) {
        stop();
        const b = K.L[Number(ds.wvdrop ?? ds.wvpick)];
        if (!b) return;
        return ds.wvpick !== undefined ? pickBag(K, b) : dropBag(K, b);
      }
      // «Где лежит»: Надето, В инвентаре, В сумке, Не с собой
      if (ds.wvwhere) {
        stop();
        const [k, i] = ds.wvwhere.split('|'),
          x = K.L[Number(i)];
        if (!x) return;
        let to = k;
        if (k === 'bag') {
          const B = bagsFor(K, x),
            b = B.find(y => carriedBox(K, y)) || B[0];
          if (!b) return;
          to = Inv.id(b);
        }
        sel = Number(i);
        if (setPlace(K, x, to)) commit();
        return refocus(`[data-wvwhere="${k}|${i}"]`);
      }
      if (ds.wvmoney) {
        stop();
        moneyOpen = !moneyOpen;
        return X.rerender();
      }
      if (ds.wvart) {
        stop();
        if (ds.wvart === 'off') {
          delete X.C.fullArt;
          toast('Арт убран: снова манекен по расе и полу');
          return X.save(true);
        }
        // ссылкой vttimg:// на файл картинок, а не мегабайтами прямо в персонаже
        return api.imgPick({ ref: true }).then(im => {
          if (!im) return;
          X.C.fullArt = im;
          X.save(true);
        });
      }
      if (ds.wvlimb) {
        stop();
        limbK = limbK === ds.wvlimb ? '' : ds.wvlimb;
        X.rerender();
        return refocus(limbK ? '.wv-lpop button.on, .wv-lpop button' : `[data-wvlimb="${ds.wvlimb}"]`);
      }
      if (ds.wvlclose) {
        stop();
        const k = limbK;
        limbK = '';
        X.rerender();
        return refocus(`[data-wvlimb="${k}"]`);
      }
      if (ds.wvls !== undefined) {
        stop();
        const [key, st] = ds.wvls.split('|'),
          part = Limbs.bodyOf(K.D).find(p => p.key === key);
        if (!part || Limbs.stateOf(K.D, part) === st) return;
        if (!Limbs.setState(K.D, key, st)) return;
        // Basic Set, с. 421: искалеченная нога или ступня — падает; кисть или рука — роняет то, что держала
        const bad = st === 'crip' || st === 'lost',
          fall = bad && (part.zone === 'leg' || part.zone === 'foot') && G$.Conds && !G$.Conds.has(K.D, 'prone'),
          drop = bad && (part.zone === 'hand' || part.zone === 'arm');
        if (fall) G$.Conds.add('gurps4', K.D, 'prone');
        const F = Limbs.fx(K.D);
        if (G$.Chat)
          G$.Chat.add({
            kind: 'sys',
            who: X.C.name || 'Персонаж',
            text: `${X.C.name || 'Персонаж'}: ${part.n.toLowerCase()} — ${st ? Limbs.stName(st) : 'снова цела'}${
              fall ? '; падает (с. 421)' : ''
            }${drop ? '; роняет то, что было в этой руке (с. 421)' : ''}${F.notes.length ? '. ' + F.notes.join('; ') : ''}`,
            vis: 'open',
          });
        commit();
        return refocus(`[data-wvls="${key}|${st}"]`);
      }
      if (ds.wvwipe) {
        stop();
        const x = K.L[Number(ds.wvwipe)];
        if (x && G$.ItemUse) G$.ItemUse.wipe(G$.state && G$.state.char, x);
        return;
      }
      if (ds.wvclose) {
        stop();
        const k = popK;
        popK = '';
        X.rerender();
        return refocus(`[data-wvslot="${k}"] [data-wvopen]`);
      }
      if (ds.wvon || ds.wvoff) {
        stop();
        const [k, i] = (ds.wvon || ds.wvoff).split('|'),
          s = SLOT[k],
          x = K.L[Number(i)];
        if (!s || !x) return;
        // сбросить сумку — с подтверждением и «Вернуть»
        if (ds.wvoff && s.kind === 'bag') {
          popK = '';
          sel = K.L.indexOf(x);
          return dropBag(K, x);
        }
        const done = ds.wvon ? equip(K, s, x) : unequip(K, s, x);
        popK = '';
        if (done) {
          sel = K.L.indexOf(x);
          commit();
        } else X.rerender();
        return refocus(`[data-wvslot="${k}"] [data-wvopen]`);
      }
      if (ds.wvopen) {
        stop();
        popK = popK === ds.wvopen ? '' : ds.wvopen;
        if (ds.wvi !== undefined) sel = Number(ds.wvi);
        card = false;
        X.rerender();
        return refocus(popK ? `[data-wvslot="${popK}"] .wv-pop button` : `[data-wvslot="${ds.wvopen}"] [data-wvopen]`);
      }
      if (ds.wvnum) {
        stop();
        return numEdit(t);
      }
      if (ds.wvi !== undefined && t.classList.contains('wv-cell')) {
        stop();
        const i = Number(ds.wvi);
        // повторное нажатие на выбранную вещь с открытой карточкой снимает выбор (ui-select.js); чуть позже — двойной щелчок надевает;
        // карточка закрыта (Esc, ×) — нажатие снова открывает ее
        if (!(e.ctrlKey || e.metaKey) && e.detail !== 0 && sel === i && card && !multi.size && t.classList.contains('sel')) {
          if (e.detail === 1) Sel.soon(unselect);
          return;
        }
        // Ctrl (Cmd) + щелчок — выбрать несколько: перетаскиваются и удаляются (Delete) вместе
        if ((e.ctrlKey || e.metaKey) && t.closest('.wv-inv')) {
          if (!multi.size && sel >= 0) multi.add(sel);
          if (multi.has(i)) multi.delete(i);
          else multi.add(i);
        } else multi.clear();
        sel = i;
        el.querySelectorAll('.wv-inv .wv-cell').forEach(c => {
          c.classList.toggle('sel', c === t || multi.has(Number(c.dataset.wvi)));
          c.tabIndex = c === t ? 0 : -1;
        });
        // Ctrl+щелчок только выбирает; обычный — открывает карточку у вещи
        if (e.ctrlKey || e.metaKey) {
          if (card) closeCard(true);
        } else openCard(i, e.detail === 0);
      }
    });
    // выбор сумки в поле «Где лежит»
    el.addEventListener('change', e => {
      // прикрепить обвес к оружию из карточки
      const ta = e.target.closest && e.target.closest('[data-wvatt]');
      if (ta) {
        const K = kit(),
          w = K.L[Number(ta.dataset.wvatt)],
          a = K.L[Number(ta.value)];
        if (!attOk(K, a, w)) return;
        attach(K, a, w);
        sel = K.L.indexOf(w);
        commit();
        return refocus('.wv-card [data-wvdet]');
      }
      // «Это контейнер»: отметка box у любой вещи (как флажок «контейнер» прежнего списка)
      const tb = e.target.closest && e.target.closest('[data-wvbox]');
      if (tb) {
        const K = kit(),
          x = K.L[Number(tb.dataset.wvbox)];
        if (!x) return;
        // снятая отметка — box: false, чтобы вещь, похожая на сумку по названию, не стала контейнером снова
        x.box = !!tb.checked;
        toast(tb.checked ? `${K.nm(x)}: контейнер — своя плитка на полке` : `${K.nm(x)}: уже не контейнер`);
        sel = K.L.indexOf(x);
        commit();
        return refocus('.wv-card [data-wvbox]');
      }
      const t = e.target.closest && e.target.closest('[data-wvwbag]');
      if (!t) return;
      const K = kit(),
        x = K.L[Number(t.dataset.wvwbag)];
      if (!x) return;
      sel = K.L.indexOf(x);
      if (setPlace(K, x, t.value)) commit();
      refocus(`[data-wvwbag="${sel}"]`);
    });
    // сумки на полке прокручиваются внутри нее: под ними — сколько еще ниже
    const rs = el.querySelector('.wv-rscroll'),
      rm = el.querySelector('.wv-rmore');
    if (rs && rm) {
      const upd = () => {
        const T = [...rs.querySelectorAll('.wv-rt')],
          b = rs.getBoundingClientRect(),
          n = T.filter(t => t.getBoundingClientRect().top >= b.bottom - 8).length;
        rm.textContent = n ? `▾ еще ${n}` : '';
      };
      rs.addEventListener('scroll', upd, { passive: true });
      requestAnimationFrame(upd);
    }
    // двойной щелчок по вещи: расходник — применить, остальное — надеть в подходящий слот или снять (переименование в этом виде —
    // через меню правой кнопки); на поясе — тоже применить
    el.addEventListener('dblclick', e => {
      const t = e.target.closest('.wv-inv [data-wvi], [data-wvslot="belt"] [data-wvi]');
      if (!t) return;
      Sel.wait();
      e.stopPropagation();
      e.preventDefault();
      toggle(Number(t.dataset.wvi));
    });
    const toggle = i => {
      const K = kit(),
        F = K.fill(),
        x = K.L[i],
        s = x && inSlot(F, x),
        to = x && !s && slotFor(K, F, x);
      if (!x) return;
      // расходник (зелье, еда, яд, масло, свиток) — применить; надеть на пояс — перетаскиванием или кнопкой «На пояс» в карточке
      if (G$.ItemUse && G$.ItemUse.usable(K.S, x)) {
        sel = i;
        return G$.ItemUse.use('', i).catch(err => toast('Применение: ' + err, 'bad'));
      }
      if (!s && !to) return toast('Этот предмет некуда надеть', 'bad');
      sel = i;
      if (s ? unequip(K, s, x) : equip(K, to, x)) commit();
      refocus(`.wv-inv [data-wvi="${i}"]`);
    };
    // клавиатура: стрелки по сетке, Enter — выбрать, повторный Enter — надеть или снять
    el.addEventListener('keydown', e => {
      const c = e.target.closest && e.target.closest('.wv-inv .wv-cell');
      if (!c) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (c.classList.contains('sel')) return toggle(Number(c.dataset.wvi));
        return c.click();
      }
      const dir = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', Home: 'h', End: 'e' }[e.key];
      if (!dir) return;
      e.preventDefault();
      const all = [...el.querySelectorAll('.wv-inv .wv-cell')],
        k = all.indexOf(c),
        r = c.getBoundingClientRect();
      let to = null;
      if (dir === 'l') to = all[k - 1];
      else if (dir === 'r') to = all[k + 1];
      else if (dir === 'h') to = all[0];
      else if (dir === 'e') to = all[all.length - 1];
      else {
        const rows = all.map(x => [x, x.getBoundingClientRect()]).filter(([, b]) => (dir === 'd' ? b.top > r.top + 4 : b.top < r.top - 4));
        if (rows.length) {
          const ty = dir === 'd' ? Math.min(...rows.map(([, b]) => b.top)) : Math.max(...rows.map(([, b]) => b.top)),
            row = rows.filter(([, b]) => Math.abs(b.top - ty) < 4);
          to = row.reduce((m, x) => (Math.abs(x[1].left - r.left) < Math.abs(m[1].left - r.left) ? x : m), row[0])[0];
        }
      }
      if (!to) return;
      all.forEach(x => (x.tabIndex = x === to ? 0 : -1));
      to.focus();
    });
    // перетаскивание: из сетки в слот — надеть; из слота в сетку — снять; в раздел-контейнер — положить внутрь
    el.addEventListener('dragstart', e => {
      const c = e.target.closest && e.target.closest('[data-wvi]');
      if (!c) return;
      const i = Number(c.dataset.wvi);
      hideHov();
      closeCard(true);
      // несколько выбранных или одинаковые вещи значком «×N» — переносятся вместе
      drag = {
        i,
        from: c.dataset.wvfrom || '',
        many:
          multi.size > 1 && multi.has(i) && !c.dataset.wvfrom
            ? [...multi]
            : c.dataset.wvstk
              ? c.dataset.wvstk.split(',').map(Number)
              : null,
      };
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', 'wv:' + drag.i);
      }
    });
    const target = e => e.target.closest && e.target.closest('[data-wvslot], [data-wvzone]');
    // вещь на оружие в сетке — прикрепить обвес (прицел, глушитель, «Отличное качество»)
    const onWeap = e => {
      const c = e.target.closest && e.target.closest('.wv-inv .wv-cell[data-wvi], .wv-slot .wv-cell[data-wvi]');
      if (!c || !drag || drag.many) return null;
      const K = kit(),
        w = K.L[Number(c.dataset.wvi)],
        a = K.L[drag.i];
      return attOk(K, a, w) ? { c, w, a, K } : null;
    };
    el.addEventListener('dragover', e => {
      if (!drag) return;
      const t = (onWeap(e) || {}).c || target(e);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      el.querySelectorAll('.dropto').forEach(x => x !== t && x.classList.remove('dropto'));
      t.classList.add('dropto');
    });
    el.addEventListener('dragend', () => {
      drag = null;
      el.querySelectorAll('.dropto').forEach(x => x.classList.remove('dropto'));
    });
    el.addEventListener('drop', e => {
      if (!drag) return;
      const aw = onWeap(e);
      if (aw) {
        e.preventDefault();
        e.stopPropagation();
        drag = null;
        attach(aw.K, aw.a, aw.w);
        sel = aw.K.L.indexOf(aw.w);
        return commit();
      }
      const t = target(e),
        d = drag;
      drag = null;
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      const K = kit(),
        x = K.L[d.i];
      if (!x) return;
      let done = false;
      // ячейка сумки в слоте «Сумки» — положить в эту сумку
      if (t.dataset.wvzone !== undefined && (!t.dataset.wvslot || t.matches('.wv-cell'))) {
        const z = t.dataset.wvzone,
          to = K.L.find(y => K.isBox(y) && Inv.id(y) === z);
        // несколько выбранных — все в это место
        if (d.many) {
          const A = d.many.map(j => K.L[j]).filter(Boolean);
          let n = 0;
          A.forEach(y => setPlace(K, y, z) && n++);
          if (!n) return;
          if (n > 1) toast(`Переложено: ${things(n)}`);
          multi.clear();
          return commit();
        }
        // сумка на сумку — переложить все ее содержимое (с вопросом)
        if (to && to !== x && K.isBox(x) && (d.from === 'tile' || d.from === 'bags' || Inv.kids(K.L, x).some(k => !k.att)))
          return moveAll(K, x, to);
        // из слота в «Инвентарь»: снять (с пояса и из «Боеприпасов» — убрать в сумку); остальное — в выбранное место
        // (плитка полки, группа «Все», ячейка сумки в слоте «Сумки»)
        if (SLOT[d.from] && d.from !== 'bags' && z === PL_INV && !t.closest('.wv-slot')) done = unequip(K, SLOT[d.from], x);
        else done = setPlace(K, x, z);
      } else {
        const s = SLOT[t.dataset.wvslot];
        if (!s) return;
        if (d.from === s.k) return;
        if (!K.fits(s, x)) return toast(`${K.nm(x)}: не подходит для места «${s.n}»`, 'bad');
        done = equip(K, s, x);
      }
      if (done) {
        sel = d.i;
        commit();
      }
    });
  }
  // число ЕЖ или ЕУ: нажать — поле ввода; Enter или уход из поля — записать, Esc — отменить
  function numEdit(b) {
    const [k, max] = b.dataset.wvnum.split('|'),
      D = X.D,
      inp = document.createElement('input');
    inp.type = 'number';
    inp.className = 'wv-numin';
    inp.value = String(Number(max) - (Number(D[k]) || 0));
    inp.setAttribute('aria-label', b.getAttribute('aria-label'));
    let done = false;
    const end = ok => {
      if (done) return;
      done = true;
      const v = Number(inp.value);
      if (ok && inp.value !== '' && Number.isFinite(v)) {
        D[k] = Number(max) - Math.round(v);
        X.save(true);
      } else X.rerender();
    };
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') (e.preventDefault(), end(true));
      if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), end(false));
    });
    inp.addEventListener('blur', () => end(true));
    b.replaceWith(inp);
    inp.focus();
    inp.select();
  }
  // карточка по щелчку — рядом с вещью (справа, иначе слева), не за краем экрана; узкий экран — снизу листом
  function placeCard() {
    const c = document.querySelector('.wv-page .wv-card');
    if (!c) return;
    const wide = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches && innerWidth > 900;
    c.classList.toggle('wv-sheetb', !wide);
    if (!wide) return ((c.style.left = ''), (c.style.top = ''));
    const a = document.querySelector(`.wv-page .wv-inv [data-wvi="${sel}"]`) || document.querySelector(`.wv-page [data-wvi="${sel}"]`),
      r = a ? a.getBoundingClientRect() : { left: innerWidth / 2, right: innerWidth / 2, top: 120 },
      w = c.offsetWidth,
      h = c.offsetHeight,
      // вещь из сетки: карточка сразу за колонкой вещей (на фигуре), сетка остается видна (поручение 15.12.2026)
      inv = a && a.closest('.wv-inv'),
      ir = inv && inv.getBoundingClientRect();
    let x = ir && ir.right + 8 + w <= innerWidth - 8 ? ir.right + 8 : r.right + 8;
    if (x + w > innerWidth - 8) x = r.left - 8 - w;
    x = Math.max(8, Math.min(x, innerWidth - w - 8));
    const y = Math.max(8, Math.min(r.top - 8, innerHeight - h - 8));
    c.style.left = x + 'px';
    c.style.top = y + 'px';
  }
  function closeCard(quiet) {
    if (!card) return;
    card = false;
    const w = document.querySelector('.wv-page .wv-cardw'),
      back = w && w.contains(document.activeElement);
    if (w) w.innerHTML = '';
    if (back && !quiet) refocus(`.wv-inv [data-wvi="${sel}"], [data-wvi="${sel}"]`);
  }
  // снять выбор: повторное нажатие, щелчок по пустому месту сетки, Esc (общее правило ui-select.js)
  function unselect() {
    if (sel < 0 && !multi.size) return;
    sel = -1;
    selE = null;
    multi.clear();
    closeCard(true);
    document.querySelectorAll('.wv-page .wv-inv .wv-cell.sel').forEach(c => c.classList.remove('sel'));
  }
  if (typeof document !== 'undefined') {
    Sel.on({
      root: () => document.querySelector('.wv-page .wv-inv'),
      item: '.wv-cell',
      has: () => sel >= 0 || multi.size > 0,
      clear: unselect,
    });
    // щелчок мимо карточки закрывает ее (по вещи — открывает карточку этой вещи)
    document.addEventListener(
      'pointerdown',
      e => {
        if (!card || !document.querySelector('.wv-page .wv-card')) return;
        const t = e.target;
        if (t && t.closest && t.closest('.wv-card, .wv-page .wv-inv [data-wvi], .mdl, .gx-ov, #toast, [role="menu"], .ctx-menu')) return;
        closeCard(true);
      },
      true
    );
    addEventListener('resize', placeCard);
    document.addEventListener('scroll', placeCard, true);
  }
  const refocus = sel0 =>
    setTimeout(() => {
      const x = document.querySelector('.wv-page ' + sel0);
      if (x) x.focus({ preventScroll: true });
    }, 30);
  // Esc закрывает карточку вещи
  escLayer(
    () => document.querySelector('.wv-page .wv-card'),
    () => closeCard()
  );
  // Esc закрывает окно состояния частей тела
  escLayer(
    () => document.querySelector('.wv-page .wv-lpop'),
    () => {
      const k = limbK;
      limbK = '';
      X.rerender();
      refocus(`[data-wvlimb="${k}"]`);
    }
  );
  // Esc закрывает окно слота; [ и ] листают разделы (раскладка не важна — по коду клавиши)
  escLayer(
    () => document.querySelector('.wv-page .wv-pop'),
    () => {
      const k = popK;
      popK = '';
      X.rerender();
      refocus(`[data-wvslot="${k}"] [data-wvopen]`);
    }
  );
  if (typeof document !== 'undefined')
    document.addEventListener('keydown', e => {
      if (e.key !== 'Delete' || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      if (!document.querySelector('.sheet.wv.wv-page') || document.querySelector('.mdl:not([hidden]), dialog[open], .gx-ov')) return;
      if (sel < 0 && !multi.size) return;
      if (delSel()) e.preventDefault();
    });
  if (typeof document !== 'undefined')
    document.addEventListener('keydown', e => {
      // [ и ], а также стрелки ← → (решение автора 14.12.2026) — там, где стрелки не нужны самому элементу
      const arrow = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      if (e.code !== 'BracketLeft' && e.code !== 'BracketRight' && !arrow) return;
      if (e.ctrlKey || e.altKey || e.metaKey || (arrow && (e.shiftKey || e.defaultPrevented))) return;
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      if (document.querySelector('.mdl:not([hidden]) , dialog[open]')) return;
      if (
        arrow &&
        ((a &&
          a.closest &&
          a.closest(
            '[role="tablist"], [role="listbox"], [role="menu"], [role="menubar"], [role="grid"], [role="slider"], [role="radiogroup"], .wv-cell, .mnu-bsecs, .mnu-bsubs, .mnu-bmore, .h-menu'
          )) ||
          (G$.MainMenu && G$.MainMenu.isOpen()) ||
          document.querySelector('.mnu-bmenu:not([hidden]), .h-menu:not([hidden]), .pop:not([hidden]), [role="menu"]:not([hidden])'))
      )
        return;
      const left = e.code === 'BracketLeft' || e.key === 'ArrowLeft';
      // в плавающем окне (книга профессий и др.) — у окна свои [ и ]
      if (a && a.closest && a.closest('.qwin')) return;
      const b = document.querySelector(`.sheet.wv .wv-nav .wv-arr.${left ? 'prev' : 'next'}`);
      if (!b) return;
      e.preventDefault();
      b.click();
      setTimeout(() => {
        const n = document.querySelector(`.sheet.wv .wv-nav .wv-arr.${left ? 'prev' : 'next'}`);
        if (n) n.focus({ preventScroll: true });
      }, 30);
    });
  // место вещи для окна «Редактировать» (gurps-edit.js): поле «Где лежит» — только у вещей персонажа, открытого в этом виде
  const has = (c, e) => on() && c === X.C && !!X.D && (X.D.equip || []).includes(e) && !Inv.isAtt(X.D.equip, e);
  reg({
    WvPlace: () => ({
      has,
      opts: e => {
        const K = kit(),
          F = K.fill(),
          o = whereOpts(K, F, e);
        return { ...o, why: whereWhy(K, e, o), bags: o.bags.map(b => ({ id: Inv.id(b), n: K.nm(b), drop: !carriedBox(K, b) })) };
      },
      set: (e, to) => setPlace(kit(), e, to),
    }),
  });
  return { on, render, INV, SLOTS, kit };
}
export { makeGInv, INV as WV_INV, wvMoney, wvLoad, locRu };
