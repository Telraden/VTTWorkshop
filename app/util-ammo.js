import { HTM, esc, sfxShare as sfx, toast, uid } from './util-base.js';
import { isThrowBomb } from './gurps-throw.js';
import { Kind } from './item-kind.js';
import { Inv } from './util-inv.js';
// Боезапас: магазины, зарядка, расход выстрелов, типы боеприпасов
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// ---------- боезапас ----------
// Любой предмет снаряжения можно сделать «магазином» (обойма, колчан, пояс с патронами): у него вместимость и остаток.
// Магазин привязывается к оружию; в оружие заряжен один магазин, выстрелы тратят его остаток.
// Данные лежат в самих предметах: у магазина mag = { cap, cur, wpn }, у оружия loaded = id магазина.
// GURPS и АвПП: патроны могут лежать в магазине отдельной записью («Патроны 7.62mm», 21 шт.). Тогда остаток — это они, а
// mag.cur — его копия: сверяется при каждом обращении (sync), меняется вместе с ними (setLeft). Прежде это были два счетчика,
// и правка патронов в «Инвентаре» не доходила до «Атак» (замечание автора 26.12.2026 «рассинхрон обойм»).
// mag.box — патроны в магазине были записью: выложили последние — магазин пуст. Без записей внутри остаток — сам mag.cur.
const Ammo = {
  ctx: null, // { eq, save, rerender } — ставит лист при отрисовке
  id: x => x.uid || x.id,
  mags: eq => (eq || []).filter(x => x.mag).map(m => Ammo.sync(eq, m)),
  loaded: (eq, w) => (w && w.loaded ? Ammo.mags(eq).find(x => Ammo.id(x) === w.loaded) : null) || null,
  fits: (eq, w) => Ammo.mags(eq).filter(x => !x.mag.wpn || x.mag.wpn === Ammo.id(w)),
  // патроны, лежащие в магазине записями; у D&D и PF2e (вещи с uid) «Arrows» — пачка, ее количество остатком не считается
  rounds(eq, m) {
    if (m.uid) return [];
    const K = (eq || []).filter(x => x !== m && x.inside === Ammo.id(m) && !x.att && !x.mag),
      A = K.filter(Kind.ammo);
    return A.length ? A : K;
  },
  qty: k => (k.qty === 0 || k.qty === '0' ? 0 : Math.max(0, Number(k.qty) || 1)),
  // штук в одной записи: «Стрелы, 20 шт» — 20
  per: k => Number((/(\d+)\s*шт/.exec(`${k.name || ''} ${k.ru || ''}`) || [])[1]) || 1,
  sync(eq, m) {
    const K = Ammo.rounds(eq, m),
      g = m.mag;
    if (K.length) {
      const sum = K.reduce((n, k) => n + Ammo.qty(k) * Ammo.per(k), 0),
        // начатая пачка: в записи целые пачки, точный остаток — в cur
        open = Math.max(...K.map(Ammo.per)) - 1;
      if (!(g.cur <= sum && g.cur >= sum - open)) g.cur = sum;
      g.box = 1;
    } else if (g.box) {
      g.cur = 0;
    }
    return m;
  },
  // магазин, в котором запись e лежит патронами; нет — null
  magOf: (eq, e) => Ammo.mags(eq).find(m => e.inside === Ammo.id(m) && Ammo.rounds(eq, m).includes(e)) || null,
  // оружие, в которое ставится магазин m: сначала prefer (оружие из слота), потом то, к которому магазин привязан
  gunFor(eq, m, prefer) {
    const ok = w => !!w && !w.mag && Ammo.fits(eq, w).includes(m);
    if (!m.mag) return null;
    return (m.mag.wpn || Ammo.shotsStr(prefer)) && ok(prefer)
      ? prefer
      : (m.mag.wpn && (eq || []).find(w => Ammo.id(w) === m.mag.wpn)) || null;
  },
  // Поставить магазин в оружие — один путь для «Атак», стола и слота «Боеприпасы» (замечание автора 26.12.2026: снял или
  // сменил обойму в одном месте — видно в обоих). GURPS и АвПП: магазин из сумки оказывается при себе, прежний (old) уходит
  // на его место. Магазин не бывает в двух оружиях сразу.
  load(eq, w, m, old = Ammo.loaded(eq, w)) {
    Ammo.unload(eq, m);
    if (!m.uid && !w.inside) {
      if (m.inside && old && old !== m && !old.inside) old.inside = m.inside;
      m.inside = '';
      m.equipped = true;
      delete m.stored;
    }
    w.loaded = Ammo.id(m);
    Ammo.reloadSfx(w);
  },
  // вынуть магазин из оружия, где бы он ни стоял
  unload(eq, m) {
    for (const x of eq || []) if (x.loaded === Ammo.id(m)) delete x.loaded;
  },
  // новый остаток магазина: и число, и патроны внутри (первая запись тратится первой)
  setLeft(eq, m, n) {
    const K = Ammo.rounds(eq, m);
    let rest = (m.mag.cur = Math.max(0, Number(n) || 0));
    if (!K.length) delete m.mag.box;
    for (let i = K.length - 1; i >= 0; i--) {
      const p = Ammo.per(K[i]),
        need = Math.ceil(rest / p),
        q = i ? Math.min(Ammo.qty(K[i]), need) : need;
      K[i].qty = q;
      rest = Math.max(0, rest - q * p);
    }
  },
  tracked: (eq, w) => !!(w && (w.loaded || Ammo.fits(eq, w).some(m => m.mag.wpn === Ammo.id(w)))),
  // вместимость по характеристике оружия «Выстрелы» (например, «15+1(3)» → 15); нет числа — 0
  cap: w => Number((String(((w.weapons || []).find(x => x.shots) || {}).shots || '').match(/^\d+/) || [])[0]) || 0,
  // характеристика «Выстрелы» оружия GURPS и время перезарядки из нее (Basic Set, с. 270, 373):
  // «30+1(3)» — 3 маневра «Подготовка» на смену магазина; «6(3i)» — по 3 на каждый выстрел; «1(2)» — 2 на каждую стрелу
  shotsStr: w => String(((w && w.weapons) || []).find(x => x.shots)?.shots || ''),
  // вид оружия по названию (русскому и английскому) — для звуков: огнестрел, луки и арбалеты, клинки, топоры и палицы
  gunKind(w) {
    const n = `${(w && w.name) || ''} ${(w && w.en) || ''}`.toLowerCase();
    if (/grenade|граната|dynamite|динамит|explosive|взрывчат|\bc-?4\b|tnt|тротил|мина\b|\bmine\b/.test(n)) return 'explosive';
    if (/revolver|револьвер/.test(n)) return 'revolver';
    if (/shotgun|дробовик|ружь/.test(n)) return 'shotgun';
    if (/smg|submachine|пистолет-пулемет|machine ?gun|пулемет|автомат|assault/.test(n)) return 'auto';
    if (/rifle|винтовк|carbine|карабин|musket|мушкет/.test(n)) return 'rifle';
    if (/pistol|пистолет/.test(n)) return 'pistol';
    if (/crossbow|арбалет/.test(n)) return 'crossbow';
    if (/\bbow\b|longbow|shortbow|\bлук\b|длинный лук|короткий лук/.test(n)) return 'bow';
    if (/\baxe\b|hatchet|mace|club|maul|hammer|flail|morningstar|топор|секир|булав|палиц|молот|дубин|кистен|цеп/.test(n)) return 'axe';
    if (/knife|dagger|stiletto|нож|кинжал|стилет/.test(n)) return 'knife';
    if (/sword|sabre|saber|blade|rapier|scimitar|katana|меч|сабл|клинок|шпаг|рапир|катан|ятаган/.test(n)) return 'sword';
    const sp = Ammo.spellOf(n);
    if (sp) return sp[0];
    return '';
  },
  // заклинания и атаки стихий — по названию (русскому и английскому): [вид, образец, звук]
  SPELLS: [
    [
      'fire',
      /fire ?ball|fire ?bolt|flame|burning hands|scorching|ignite|inferno|огненн|пламен|пламя|огнешар|испепел|поджиг|воспламен/,
      'spell-fire.mp3',
    ],
    ['bolt', /lightning|shocking|thunder|electr|молни|гром|электр|разряд/, 'spell-lightning.mp3'],
    [
      'ice',
      /frost|\bice\b|cold|freez|blizzard|ray of frost|cone of cold|ледян|(^|[^а-я])лед|мороз|иней|холод|стуж|замороз|вьюг|метел/,
      'spell-ice.mp3',
    ],
    ['water', /water|\bwaves?\b|\btide|aqua|водян|воды|вода|волна|прилив/, 'spell-water.mp3'],
    ['earth', /earth|stone|\brocks?\b|quake|boulder|земл|камен|камн|скал|валун|трясени/, 'spell-earth.mp3'],
    ['air', /wind|\bair\b|gust|storm|tornado|whirlwind|cyclone|ветер|ветр|воздух|вихр|смерч|ураган|буря|бури/, 'spell-air.mp3'],
    [
      'arcane',
      /arcane|\bforce\b|magic missile|eldritch|mystic|\bmana\b|disintegrat|аркан|магическ|чародейск|волшебн|мистическ|стрела силы|силов/,
      'spell-arcane.mp3',
    ],
    [
      'holy',
      /holy|divine|sacred|smite|radian|bless|heal|\bcure|sanctuar|turn undead|guiding bolt|свят|божеств|священ|благослов|исцел|лечен|небесн|изгнание нежити/,
      'spell-holy.mp3',
    ],
    [
      'dark',
      /dark|shadow|\bvoid|abyss|necro|curse|\bhex(es)?\b|death|\bdrain|umbra|темн|(^|[^а-я])тен[ьиея]|бездн|некро|прокля|порч|смерт|иссуш|мрак|мрач|скверн/,
      'spell-dark.mp3',
    ],
  ],
  spellOf: n => Ammo.SPELLS.find(x => x[1].test(String(n || '').toLowerCase())),
  // бросок заклинания со стихией в названии — свой звук
  spellSfx(title) {
    const x = Ammo.spellOf(title);
    if (x) sfx(x[2], 0.55, 'spellSnd');
  },
  // звуки по виду оружия (assets/sfx); вида нет в таблице — без звука
  SFX_RELOAD: {
    revolver: 'reload-revolver.mp3',
    shotgun: 'reload-shotgun.mp3',
    auto: 'reload-rifle.mp3',
    rifle: 'reload-rifle.mp3',
    pistol: 'reload-pistol.mp3',
  },
  SFX_SHOT: {
    explosive: 'explosion.mp3',
    revolver: 'shot-revolver.mp3',
    shotgun: 'shot-shotgun.mp3',
    pistol: 'shot-pistol.mp3',
    rifle: 'shot-rifle.mp3',
    auto: 'shot-burst.mp3',
    bow: 'shot-bow.mp3',
    crossbow: 'shot-crossbow.mp3',
    fire: 'spell-fire.mp3',
    bolt: 'spell-lightning.mp3',
    water: 'spell-water.mp3',
    earth: 'spell-earth.mp3',
    air: 'spell-air.mp3',
    arcane: 'spell-arcane.mp3',
    ice: 'spell-ice.mp3',
    holy: 'spell-holy.mp3',
    dark: 'spell-dark.mp3',
  },
  SFX_SWING: { sword: 'swing-sword.mp3', knife: 'swing-knife.mp3', axe: 'swing-axe.mp3' },
  reloadSfx(w) {
    const f = Ammo.SFX_RELOAD[Ammo.gunKind(w)];
    if (f) sfx(f, 0.55, 'reloadSnd');
  },
  // атака оружием: выстрел (очередь из автомата — один звук очереди, остальное — по выстрелу, не больше пяти) или взмах
  attackSfx(w, n = 1, ex = false) {
    // ex — взрывная атака (граната, взрывной урон): звук взрыва
    const k = ex ? 'explosive' : Ammo.gunKind(w),
      shot = Ammo.SFX_SHOT[k],
      swing = Ammo.SFX_SWING[k];
    if (swing) return sfx(swing, 0.55, 'shotSnd');
    if (!shot) return;
    if (Ammo.SPELLS.some(x => x[0] === k)) return sfx(shot, 0.55, 'spellSnd');
    if (k === 'auto' || k === 'explosive') return sfx(shot, 0.5, 'shotSnd');
    for (let i = 0; i < Math.min(5, Math.max(1, n)); i++) setTimeout(() => sfx(shot, 0.5, 'shotSnd'), i * 140);
  },
  reload(w) {
    const m = Ammo.shotsStr(w).match(/\((\d+)(i)?\)/);
    return m ? { n: Number(m[1]), each: !!m[2] } : { n: 0, each: false };
  },
  // типы боеприпасов GURPS (Basic Set, с. 277, 279–280): [название, новый тип урона по старому, делитель брони, +урон за кубик, пояснение]
  KINDS: {
    '': ['обычные', null, 0, 0, ''],
    bodkin: [
      'бронебойный наконечник',
      { imp: 'pi' },
      2,
      0,
      'стрелы и болты, ТУ3+: пробивающий вместо проникающего, делитель брони (2) — Basic Set, с. 277',
    ],
    hp: [
      'экспансивные (HP)',
      { 'pi-': 'pi', pi: 'pi+', 'pi+': 'pi++' },
      0.5,
      0,
      'тип урона на ступень выше, делитель брони (0,5) — Basic Set, с. 279',
    ],
    aphc: [
      'бронебойные (APHC)',
      { 'pi++': 'pi+', 'pi+': 'pi', pi: 'pi-' },
      2,
      0,
      'делитель брони (2), тип урона на ступень ниже (калибр меньше 20 мм) — Basic Set, с. 279',
    ],
    apds: [
      'подкалиберные (APDS)',
      { 'pi++': 'pi+', 'pi+': 'pi', pi: 'pi-' },
      2,
      1,
      'как APHC, +1 к урону за кубик и дальность +50% — Basic Set, с. 280',
    ],
  },
  kindName: m => (m && m.mag && m.mag.kind ? (Ammo.KINDS[m.mag.kind] ? Ammo.KINDS[m.mag.kind][0] : m.mag.kind) : ''),
  // как тип боеприпаса меняет удар: { type, div, perDie, note }; свой делитель оружия не трогаем
  // калибр из названия оружия в миллиметрах: «9mm», «25mm», «.40», «.357M»; нет — 0
  caliber(name) {
    const s = String(name || ''),
      mm = s.match(/(\d+(?:\.\d+)?)\s*mm/i),
      inch = s.match(/(?:^|[\s,])\.(\d{2,3})/);
    return mm ? Number(mm[1]) : inch ? Math.round(Number('0.' + inch[1]) * 25.4 * 10) / 10 : 0;
  },
  kindFx(a, m, cal = 0) {
    if (m && m.mag && m.mag.big) cal = Math.max(cal, 20); // калибр задан у магазина: в названии оружия его может не быть
    const K = m && m.mag && Ammo.KINDS[m.mag.kind];
    if (!K || !m.mag.kind) return null;
    const own = Number(a.div) > 1,
      // у APHC и APDS тип урона падает только при калибре меньше 20 мм (Basic Set, с. 279)
      keep = ['aphc', 'apds'].includes(m.mag.kind) && cal >= 20;
    return {
      rangeMul: m.mag.kind === 'apds' ? 1.5 : 1,
      type: keep ? a.type : (K[1] && K[1][a.type]) || a.type,
      div: own ? a.div : K[2] || a.div,
      perDie: K[3],
      note: K[0] + (own && K[2] ? ' (делитель брони оружия оставлен)' : ''),
    };
  },
  // расход n выстрелов из заряженного магазина
  spend(eq, w, n) {
    n = Math.max(1, Number(n) || 1);
    const m = Ammo.loaded(eq, w);
    if (!m) return { ok: false, why: 'оружие не заряжено' };
    if (m.mag.cur < n) return { ok: false, why: `в магазине осталось ${m.mag.cur}` };
    Ammo.setLeft(eq, m, m.mag.cur - n);
    return { ok: true, left: m.mag.cur, mag: m };
  },
  // снаряды россыпью для оружия без магазина: стрелы к луку, болты к арбалету, пули к праще (по названию предмета)
  looseRe(w) {
    const n = String((w && w.name) || '');
    if (/crossbow|арбалет/i.test(n)) return /\b(bolts?|quarrels?)\b|болт/i;
    if (/\bbow\b|longbow|shortbow|bow\b|лук/i.test(n)) return /\barrows?\b|стрел/i;
    if (/sling|праща/i.test(n)) return /sling bullets?|\bbullets?\b|пул[ия]/i;
    return null;
  },
  // у лука и арбалета запас — колчан, у остального — магазин
  boxName: w => (/болт|стрел/.test(String(Ammo.looseRe(w) || '')) ? 'колчан' : 'магазин'),
  loose(eq, w) {
    // граната, бомба, динамит АвПП (gurps-throw.js): снаряд — сама вещь
    if (isThrowBomb(w)) return w;
    const re = Ammo.looseRe(w);
    if (!re) return null;
    const L = (eq || []).filter(x => x !== w && !x.mag && re.test(x.name || ''));
    // сначала то, что еще есть
    return L.find(x => (Number(x.qty) || 0) > 0) || L[0] || null;
  },
  // расход n снарядов россыпью; null — у оружия такого расхода нет или снарядов в снаряжении нет вовсе
  spendLoose(eq, w, n) {
    n = Math.max(1, Number(n) || 1);
    const it = Ammo.loose(eq, w);
    if (!it) return null;
    // у вещи без поля «количество» — одна штука
    const q = it === w && (it.qty === undefined || it.qty === null || it.qty === '') ? 1 : Number(it.qty) || 0;
    if (q < n) return { ok: false, why: q ? `${it.name}: осталось ${q}` : `${it.name}: не осталось ни одного`, item: it };
    it.qty = q - n;
    return { ok: true, left: it.qty, item: it };
  },
  // переложить n штук из одного магазина в другой (не больше, чем есть и чем влезет)
  move(from, to, n, eq = []) {
    // разные типы боеприпасов не смешиваются; пустой магазин принимает тип того, что в него кладут
    if ((from.mag.kind || '') !== (to.mag.kind || '')) {
      if (to.mag.cur > 0) return -1;
      if (from.mag.kind) to.mag.kind = from.mag.kind;
      else delete to.mag.kind;
    }
    n = Math.max(0, Math.min(Number(n) || 0, from.mag.cur, to.mag.cap - to.mag.cur));
    if (n) {
      Ammo.setLeft(eq, from, from.mag.cur - n);
      Ammo.setLeft(eq, to, to.mag.cur + n);
    }
    return n;
  },
  // название на экране: русское, если лист его знает (ctx.nm), «7.62mm» в русском названии — «7.62мм»
  // (английское название целиком остается как есть)
  mm: s => (/[а-я]/i.test(s) ? String(s).replace(/(\d\s?)mm(?![a-z])/gi, '$1мм') : s),
  nm: x => Ammo.mm((Ammo.ctx && Ammo.ctx.nm && Ammo.ctx.nm(x)) || x.name || 'Предмет'),
  // другие магазины к оружию для списка выбора: одинаковые (название, остаток, тип, место) — одной строкой «×3», полные
  // первыми, те, что не с собой, — последними (замечание автора 27.12.2026: три одинаковые строки не различить).
  // [{ x — первый из одинаковых, n, txt }]; nm и left — название и остаток от вызывающего
  choices(eq, w, nm = Ammo.nm, left = x => x.mag.cur) {
    const m = Ammo.loaded(eq, w),
      R = new Map();
    for (const x of Ammo.fits(eq, w)) {
      if (x === m) continue;
      const b = Inv.parent(eq, x),
        on = Inv.carried(eq, x, x.uid ? 'dropped' : 'equipped') && !x.stored,
        kind = Ammo.kindName(x),
        at = (b ? nm(b) : on ? 'при себе' : '') + (on ? '' : b ? ', не с собой' : 'не с собой'),
        head = `${nm(x)} — ${left(x)}/${x.mag.cap}${kind ? ', ' + kind : ''}`,
        k = head + '|' + at,
        r = R.get(k);
      if (r) r.n++;
      else R.set(k, { x, n: 1, head, at, on });
    }
    return [...R.values()]
      .sort((a, b) => b.on - a.on || left(b.x) - left(a.x))
      .map(r => ({ x: r.x, n: r.n, txt: `${r.head}${r.n > 1 ? ` ×${r.n}` : ''} · ${r.at}` }));
  },
  // вместимость нового магазина: как у тех, что уже есть к этому оружию, иначе по «Выстрелам»; нет ни того, ни другого —
  // 20 (луки, оружие D&D и PF2e), вместимость правится
  newCap(eq, w) {
    const m = Ammo.loaded(eq, w) || Ammo.fits(eq, w).find(x => x.mag.wpn === Ammo.id(w)),
      c = m ? m.mag.cap : Ammo.cap(w);
    return c > 1 ? c : 20;
  },
  // одна строка боезапаса под атакой оружием: остаток, выстрел, перезарядка, новый магазин
  inline(eq, w) {
    const m = Ammo.loaded(eq, w),
      F = Ammo.choices(eq, w),
      nm = x => esc(Ammo.nm(x)),
      rl = Ammo.reload(w);
    return HTM`<div class="am-in"><span class="am-c${m && !m.mag.cur ? ' bad' : ''}" data-tip="${m ? nm(m) : 'Оружие не заряжено'}">${
      m ? `<b>${m.mag.cur}</b>/${m.mag.cap}${Ammo.kindName(m) ? ' · ' + esc(Ammo.kindName(m)) : ''}` : 'не заряжено'
    }</span>${
      m
        ? HTM`<input type="number" min="1" value="1" data-am-n="${Ammo.id(w)}" data-tip="Сколько выстрелов" aria-label="Сколько выстрелов">\
          <button type="button" class="ib" data-am="shot|${Ammo.id(w)}">Выстрел</button>\
          <button type="button" class="ib" data-am="unload|${Ammo.id(w)}">Вынуть</button>`
        : ''
    }${
      F.length
        ? HTM`<select data-am-sel="${Ammo.id(w)}" data-tip="Магазин" aria-label="Магазин">${F.map(r => `<option value="${Ammo.id(r.x)}">${esc(r.txt)}</option>`).join('')}</select>\
          <button type="button" class="ib" data-am="load|${Ammo.id(w)}">${m ? 'Сменить' : 'Зарядить'}</button>`
        : ''
    }<button type="button" class="ib" data-am="newmag|${Ammo.id(w)}">+ ${Ammo.boxName(w)} на ${Ammo.newCap(eq, w)}</button>${rl.n ? `<small class="muted">перезарядка ${rl.n} ход.${rl.each ? ' на выстрел' : ''}</small>` : ''}</div>`;
  },
  // блок боезапаса листа D&D и PF2e: оружие дальнего боя из снаряжения и магазины к нему; нет ни того, ни другого — пусто
  box(eq, onSave) {
    eq = eq || [];
    const W = eq.filter(x => !x.mag && (x.type === 'weapon' || x.dmg) && x.range);
    if (!W.length && !this.mags(eq).length) return '';
    this.ctx = { eq, save: onSave };
    return this.panel(eq, W);
  },
  panel(eq, weaponItems, opt = {}) {
    const M = Ammo.mags(eq),
      W = weaponItems || [],
      nm = x => esc(Ammo.nm(x)),
      others = (eq || []).filter(x => !x.mag);
    return HTM`<details class="pickbox am-box"${Ammo.open ? ' open' : ''} data-am-box="1"><summary>${opt.noWeapons ? 'Магазины' : 'Боезапас'}${M.length ? ` (магазинов: ${M.length})` : ''}</summary>\
      ${(opt.noWeapons ? [] : W)
        .map(w => {
          const m = Ammo.loaded(eq, w),
            F = Ammo.choices(eq, w);
          return HTM`<div class="am-w"><b>${nm(w)}</b> <span class="${m && !m.mag.cur ? 'bad' : 'muted'}">${
            m ? `заряжено: ${nm(m)} — ${m.mag.cur} из ${m.mag.cap}${Ammo.kindName(m) ? ', ' + esc(Ammo.kindName(m)) : ''}` : 'не заряжено'
          }\
            ${Ammo.reload(w).n ? ` · перезарядка ${Ammo.reload(w).n} ход.${Ammo.reload(w).each ? ' на выстрел' : ''}` : ''}</span>\
            <div class="row gap">${
              m
                ? HTM`<input type="number" min="1" value="1" data-am-n="${Ammo.id(w)}" style="width:4.5rem" data-tip="Сколько выстрелов (стрел, пуль)" aria-label="Сколько выстрелов (стрел, пуль)">\
                  <button type="button" class="btn ghost sm" data-am="shot|${Ammo.id(w)}">Выстрел</button><button type="button" class="btn ghost sm" data-am="unload|${Ammo.id(w)}\
                  " \
                  >Вынуть</button>`
                : ''
            }\
            ${
              F.length
                ? HTM`<select data-am-sel="${Ammo.id(w)}">${F.map(r => `<option value="${Ammo.id(r.x)}">${esc(r.txt)}</option>`).join('')}</select>\
                  <button type="button" class="btn ghost sm" data-am="load|${Ammo.id(w)}">${m ? 'Сменить магазин' : 'Зарядить'}</button>`
                : m
                  ? ''
                  : '<span class="muted small">нет подходящих магазинов</span>'
            }\
            <button \
            type="button" class="btn ghost sm" data-am="newmag|${Ammo.id(w)}">+ ${Ammo.boxName(w)} на ${Ammo.newCap(eq, w)}</button></div></div>`;
        })
        .join('')}\
      ${
        M.length
          ? HTM`<table class="g-sk am-t"><tr><th>Магазин</th><th>Остаток</th><th>Вместимость</th><th>Тип</th><th>Для оружия</th>\
            <th></th></tr>${M.map(
              m =>
                HTM`<tr><td>${nm(m)}</td><td><input type="number" min="0" max="${m.mag.cap}" value="${m.mag.cur}" data-am-f="${Ammo.id(m)}|cur" style="width:4.5rem">\
                  </td>\
                  <td><input type="number" min="1" value="${m.mag.cap}" data-am-f="${Ammo.id(m)}|cap" style="width:4.5rem"></td>\
                  <td>${
                    opt.gurps
                      ? HTM`<select data-am-f="${Ammo.id(m)}|kind">${Object.entries(Ammo.KINDS)
                          .map(
                            ([k, v]) =>
                              `<option value="${k}"${(m.mag.kind || '') === k ? ' selected' : ''} data-tip="${esc(v[4])}">${v[0]}</option>`
                          )
                          .join('')}\
                        </select>${
                          ['aphc', 'apds'].includes(m.mag.kind)
                            ? `<label class="chk small" data-tip="Калибр 20 мм и больше: у бронебойных тип урона не снижается (Basic Set, с. 279)"><input type="checkbox" data-am-f="${Ammo.id(m)}|big"${m.mag.big ? ' checked' : ''}><span>от 20 мм</span></label>`
                            : ''
                        }`
                      : `<input data-am-f="${Ammo.id(m)}|kind" value="${esc(m.mag.kind || '')}" placeholder="обычные" style="width:7rem">`
                  }\
                  </td>\
                  <td><select data-am-f="${Ammo.id(m)}|wpn"><option value="">любое</option>${W.map(
                    w => `<option value="${Ammo.id(w)}"${m.mag.wpn === Ammo.id(w) ? ' selected' : ''}>${nm(w)}</option>`
                  ).join('')}\
                  </select>\
                  </td>\
                  <td><button type="button" class="x" data-am="unmag|${Ammo.id(m)}" data-tip="Больше не магазин" aria-label="Больше не магазин">×</button></td></tr>`
            ).join('')}\
            </table>`
          : ''
      }\
      ${
        M.length > 1
          ? HTM`<div class="row gap"><span class="small">Переложить</span><input type="number" min="1" value="1" id="amMvN" style="width:4.5rem">\
            <span class="small">из</span><select id="amMvA">${M.map(
              m => `<option value="${Ammo.id(m)}">${nm(m)} (${m.mag.cur})</option>`
            ).join('')}</select>\
            <span class="small">в</span><select id="amMvB">${M.map(
              (m, i) => `<option value="${Ammo.id(m)}"${i === 1 ? ' selected' : ''}>${nm(m)} (${m.mag.cur}/${m.mag.cap})</option>`
            ).join('')}\
            </select>\
            <button type="button" class="btn ghost sm" data-am="move|">Переложить</button></div>`
          : ''
      }\
      ${
        others.length
          ? HTM`<div class="row gap"><span class="small">Сделать магазином</span><select id="amNewI">${others
              .map(x => `<option value="${Ammo.id(x)}">${nm(x)}</option>`)
              .join('')}</select>\
            <input type="number" min="1" value="30" id="amNewC" style="width:4.5rem" data-tip="Вместимость" aria-label="Вместимость"><button type="button" class="btn ghost sm" data-am="mk|">Сделать</button>\
            </div>`
          : ''
      }\
      <p class="small muted">Магазин — это обойма, колчан или лента. Выстрел тратит заряженный магазин.</p></details>`;
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-am]');
  if (!b || !Ammo.ctx) return;
  const { eq, save } = Ammo.ctx,
    [act, id] = b.dataset.am.split('|'),
    by = v => eq.find(x => Ammo.id(x) === v),
    q = s => document.querySelector(s);
  Ammo.open = true;
  if (act === 'shot') {
    const w = by(id),
      n = Number((q(`[data-am-n="${id}"]`) || {}).value) || 1,
      r = w ? Ammo.spend(eq, w, n) : null;
    if (r && r.ok) Ammo.attackSfx(w, n);
    if (!r) return;
    toast(r.ok ? `${w.name}: выстрелов ${n}, осталось ${r.left}` : `${w.name}: ${r.why}`, r.ok ? '' : 'bad');
    if (!r.ok) return;
  }
  if (act === 'unload' && by(id)) delete by(id).loaded;
  if (act === 'load') {
    const w = by(id),
      v = (q(`[data-am-sel="${id}"]`) || {}).value;
    if (!v) return;
    if (!w || !by(v)) return;
    Ammo.load(eq, w, by(v));
  }
  if (act === 'unmag') {
    eq.forEach(x => {
      if (x.loaded === id) delete x.loaded;
    });
    delete by(id).mag;
  }
  if (act === 'move') {
    const a = by((q('#amMvA') || {}).value),
      c = by((q('#amMvB') || {}).value);
    if (!a || !c || a === c) return toast('Выбери два разных магазина', 'bad');
    const n = Ammo.move(a, c, Number((q('#amMvN') || {}).value) || 0, eq);
    toast(
      n > 0 ? `Переложено: ${n}` : n < 0 ? 'Типы боеприпасов разные — не смешиваются' : 'Нечего перекладывать или некуда',
      n > 0 ? '' : 'bad'
    );
  }
  if (act === 'newmag') {
    const w = by(id),
      cap = Ammo.newCap(eq, w),
      m = {
        id: uid(),
        name: `${Ammo.boxName(w) === 'колчан' ? 'Колчан' : 'Магазин'}: ` + (w.name || 'оружие'),
        qty: 1,
        weight: '0 lb',
        value: 0,
        equipped: true,
        mag: { cap, cur: cap, wpn: id },
      };
    eq.push(m);
    if (!Ammo.loaded(eq, w)) {
      w.loaded = m.id;
      Ammo.reloadSfx(w);
    }
  }
  if (act === 'mk') {
    const x = by((q('#amNewI') || {}).value),
      cap = Math.max(1, Number((q('#amNewC') || {}).value) || 1);
    if (x) x.mag = { cap, cur: cap, wpn: '' };
  }
  save();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (!t.dataset || !t.dataset.amF || !Ammo.ctx) return;
  const [id, k] = t.dataset.amF.split('|'),
    m = Ammo.ctx.eq.find(x => Ammo.id(x) === id);
  if (!m || !m.mag) return;
  Ammo.open = true;
  if (k === 'big') {
    if (t.checked) m.mag.big = true;
    else delete m.mag.big;
  } else if (k === 'kind') {
    if (t.value.trim()) m.mag.kind = t.value.trim();
    else delete m.mag.kind;
  } else if (k === 'wpn') m.mag.wpn = t.value;
  else if (k === 'cap') m.mag.cap = Math.max(1, Number(t.value) || 1);
  else if (k === 'cur') m.mag.cur = Math.max(0, Number(t.value) || 0);
  if (k === 'cur' || k === 'cap') Ammo.setLeft(Ammo.ctx.eq, m, Math.min(m.mag.cur, m.mag.cap));
  Ammo.ctx.save();
});
export { Ammo };
