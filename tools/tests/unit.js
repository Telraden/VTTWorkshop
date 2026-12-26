// Модульные проверки расчетов движков и общих функций. Запуск: node tools/tests/unit.js (нужен сервер на 8765, см. README).
// Ожидаемые значения взяты из книг правил, а не из кода:
//  GURPS Basic Set 4e: базовый груз и урон — с. B15–B16; базовая скорость, движение, уклонение — с. B17; цена атрибутов — с. B14–B15;
//  стартовые средства и уровни богатства — с. B25–B27; уровень умения по очкам — с. B170; множители ранения — с. B379; зоны попадания — с. B398–B399.
//  D&D SRD 5.2: модификатор характеристики и бонус мастерства. Pathfinder 2e (Player Core): КД без доспеха и обучения = 10 + Ловкость.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const res = await p.evaluate(async () => {
    const out = [],
      eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
    // ---------- GURPS ----------
    const G = await Sys.get('gurps4'),
      mk = a => {
        const d = GURPS4.blank(G);
        Object.assign(d.attrs, a);
        return GURPS4.calc(d);
      };
    let C = mk({});
    eq('GURPS СЛ 10: груз, укол, мах', [C.bl, C.thr, C.sw], [20, '1d-2', '1d']);
    eq('GURPS 10/10: скорость, движение, уклонение', [C.bs, C.move, C.dodge], [5, 5, 8]);
    C = mk({ st: 4 });
    eq('GURPS СЛ 14: груз, укол, мах', [C.bl, C.thr, C.sw], [39, '1d', '2d']);
    eq('GURPS СЛ +4 стоит 40', C.pts.attrs, 40);
    C = mk({ st: 10 });
    eq('GURPS СЛ 20: груз, укол, мах', [C.bl, C.thr, C.sw], [80, '2d-1', '3d+2']);
    C = mk({ dx: 2, ht: 1 });
    eq('GURPS ЛВ 12, ЗД 11: скорость 5,75, движение 5, уклонение 8', [C.bs, C.move, C.dodge], [5.75, 5, 8]);
    eq('GURPS ЛВ +2 и ЗД +1 стоят 50', C.pts.attrs, 50);
    C = mk({ dx: 2, ht: 2 });
    eq('GURPS ЛВ 12, ЗД 12: скорость 6, уклонение 9', [C.bs, C.move, C.dodge], [6, 6, 9]);
    C = mk({ iq: 1 });
    eq('GURPS ИН +1: воля и восприятие 11, цена 20', [C.will, C.per, C.pts.attrs], [11, 11, 20]);
    const W = (...a) => GURPS4.wound(...a).inj;
    eq('GURPS рубящий 10 по СП 2 в торс = 12', W(10, 'cut', 2, 'torso', 10), 12);
    eq('GURPS проникающий 10 в торс = 20', W(10, 'imp', 0, 'torso', 10), 20);
    eq('GURPS дробящий 10 в торс = 10', W(10, 'cr', 0, 'torso', 10), 10);
    eq('GURPS проникающий 10 в органы = 30', W(10, 'imp', 0, 'vitals', 10), 30);
    eq('GURPS дробящий 10 в череп (СП +2, ×4) = 32', W(10, 'cr', 0, 'skull', 10), 32);
    eq('GURPS урон ниже СП не ранит', W(3, 'cut', 5, 'torso', 10), 0);
    // броня торса защищает и жизненно важные органы (Basic Set, с. 282 и 399): вещь с записью СП только на torso
    {
      const d0 = { traits: [], equip: [{ name: 'Мантия', equipped: true, quantity: 1, dr: [{ loc: ['torso'], n: 1 }] }] };
      eq(
        'GURPS СП органов = СП торса, если броня записана только на торс',
        [GURPS4.drAt(d0, 'torso', ''), GURPS4.drAt(d0, 'vitals', '')],
        [1, 1]
      );
      const d1 = { traits: [], equip: [{ name: 'Кираса', equipped: true, quantity: 1, dr: [{ loc: ['torso', 'vitals'], n: 4 }] }] };
      eq('GURPS торс и органы в одной записи не складываются', GURPS4.drAt(d1, 'vitals', ''), 4);
    }
    eq('GURPS малый колющий 10 = 5', W(10, 'pi-', 0, 'torso', 10), 5);
    eq(
      'GURPS стартовые средства: ТУ 3 средний, ТУ 3 богатый, ТУ 8 средний',
      [GURPS4.startMoney(G, { tl: 3 }), GURPS4.startMoney(G, { tl: 3, wealth: 'wealthy' }), GURPS4.startMoney(G, { tl: 8 })],
      [1000, 5000, 20000]
    );
    eq(
      'GURPS богатство: цена уровней',
      GURPS4.WEALTH.map(w => w[2]),
      [-25, -15, -10, 0, 10, 20, 30, 50, 75, 100]
    );
    const sk = G.lib.skills.find(s => s.name === 'Broadsword'),
      d = GURPS4.blank(G);
    d.skills.push({ ...sk, points: 1 });
    const lv = pts => {
      d.skills[0].points = pts;
      return GURPS4.skillLevel(d, d.skills[0]).lvl;
    };
    eq('GURPS среднее умение ЛВ 10: 1, 2, 4, 8 очков', [lv(1), lv(2), lv(4), lv(8)], [9, 10, 11, 12]);
    eq(
      'GURPS штрафы зон: органы, череп, глаз, лицо, шея',
      ['vitals', 'skull', 'eye', 'face', 'neck'].map(k => GURPS4.LOC[k][1]),
      [-3, -7, -9, -5, -5]
    );
    // расчет травмы: Basic Set с. 378–380, 414
    const J = o => GURPS4.injury({ hp: 10, loc: 'torso', ...o }).inj;
    eq('GURPS делитель брони (2): колющий 10 по СП 6 = 14', J({ dmg: 10, type: 'imp', dr: 6, div: 2 }), 14);
    eq('GURPS усиленное СП 1 снимает делитель (2): колющий 10 по СП 6 = 8', J({ dmg: 10, type: 'imp', dr: 6, div: 2, hardened: 1 }), 8);
    eq('GURPS гибкая броня: дробящий 10 остановлен = 2 ЕЖ', J({ dmg: 10, type: 'cr', dr: 12, flex: true }), 2);
    eq('GURPS гибкая броня: режущий 20 остановлен = 2 ЕЖ', J({ dmg: 20, type: 'cut', dr: 25, flex: true }), 2);
    eq('GURPS жесткая броня: остановленный урон не ранит', J({ dmg: 10, type: 'cr', dr: 12 }), 0);
    eq('GURPS неживой: пробивающий 9 = 3', J({ dmg: 9, type: 'pi', tol: 'unliving' }), 3);
    eq('GURPS однородный: колющий 10 = 5', J({ dmg: 10, type: 'imp', tol: 'homog' }), 5);
    eq(
      'GURPS рассеянный: колющий 10 = 1, дробящий 10 = 2',
      [J({ dmg: 10, type: 'imp', tol: 'diffuse' }), J({ dmg: 10, type: 'cr', tol: 'diffuse' })],
      [1, 2]
    );
    eq('GURPS уязвимость ×2: режущий 4 = 12', J({ dmg: 4, type: 'cut', vuln: 2 }), 12);
    eq('GURPS половинная дистанция: дробящий 10 = 5', J({ dmg: 10, type: 'cr', half: true }), 5);
    eq('GURPS взрыв в 2 ярдах: 30 делится на 6 = 5', J({ dmg: 30, type: 'cr', expl: 2 }), 5);
    // ---------- D&D ----------
    const D = await Sys.get('dnd2024');
    eq('D&D модификаторы 1, 8, 10, 15, 20', [1, 8, 10, 15, 20].map(DND.mod), [-5, -1, 0, 2, 5]);
    eq(
      'D&D русские названия: перевод, предмет игрока с другим именем, прием оружия из перевода (lib/tr)',
      [
        DND.nm(D, 'spells', { id: 'acid-arrow', name: 'Acid Arrow' }),
        DND.nmItem(D, { id: 'bag-of-holding', name: 'Мой мешок', magic: true }),
        DND.nmItem(D, { id: 'bag-of-holding', name: 'Bag of Holding', rarity: 'Uncommon' }),
        DND.nm(D, 'mastery', { id: 'slow', name: 'Slow' }),
      ],
      [
        'Кислотная стрела (Acid Arrow)',
        'Мой мешок',
        DND.ruOf(D, 'magic', { id: 'bag-of-holding' }) + ' (Bag of Holding)',
        'Замедление (Slow)',
      ]
    );
    const K = DND.calc(D, DND.blank(D));
    eq('D&D пустой лист: бонус мастерства 2, все 8 → −1', [K.pb, K.M.str, K.M.cha], [2, -1, -1]);
    // ---------- PF2e ----------
    const P = await Sys.get('pf2e'),
      PK = PF2.calc(P, PF2.blank(P));
    eq('PF2e пустой лист: КД 10, модификаторы 0', [PK.AC.v, PK.M.dex], [10, 0]);
    // PF2e: требования черт свободным текстом. Строки требований — из feats.json; числа классов — из classes.json
    // (плут: восприятие эксперт, мастер с 7; рефлекс эксперт; волшебник: 6 ОЗ, рефлекс обучен; воин: 10 ОЗ, блок щитом с 1 уровня).
    {
      const PL = P.lib,
        fid = n => PL.feats.find(f => f.name === n).id,
        pc = (o = {}) => Object.assign(PF2.blank(P), o),
        // итог проверки: 'ok', 'bad', 'self' (проверь сам) или 'unk' (текст не разобран)
        pre = (d, txt, at) => {
          const r = PF2.preChk(PL, d, txt, at, null);
          return r.bad.length ? 'bad' : r.self.length ? 'self' : r.unk.length ? 'unk' : 'ok';
        },
        str = n => {
          const d = pc({ cls: 'fighter' });
          d.boosts.cls = 'str';
          if (n > 1) d.boosts.l1 = ['str'];
          return d;
        };
      eq('PF2e требование «Strength +2»: Сила +1 — нет, +2 — да', [pre(str(1), 'Strength +2'), pre(str(2), 'Strength +2')], ['bad', 'ok']);
      const anyOf = 'trained in Arcana, Nature, Occultism, or Religion';
      eq(
        'PF2e требование со списком навыков через «or»: хватает одного, сегмент один',
        [pre(pc({ skills: ['nature'] }), anyOf), pre(pc(), anyOf), PF2.preChk(PL, pc(), anyOf, 1, null).bad.length],
        ['ok', 'bad', 1]
      );
      eq(
        'PF2e требование с навыками через «and»: нужны оба',
        [
          pre(pc({ skills: ['society', 'thievery'] }), 'trained in Society, and Thievery'),
          pre(pc({ skills: ['society'] }), 'trained in Society, and Thievery'),
          pre(pc({ skills: ['stealth'] }), 'trained in Stealth and Survival'),
        ],
        ['ok', 'bad', 'bad']
      );
      eq(
        'PF2e требование «…depending on bloodline»: без нужного ранга — нет, с рангом — проверь сам',
        [
          pre(pc({ skills: ['arcana'] }), 'expert in Arcana, Nature, Occultism, or Religion depending on bloodline'),
          pre(pc({ skills: ['arcana'] }), 'trained in Arcana, Nature, Occultism, or Religion depending on bloodline'),
        ],
        ['bad', 'self']
      );
      eq(
        'PF2e требование «master in Perception»: плут — с 7 уровня',
        [pre(pc({ cls: 'rogue', level: 7 }), 'master in Perception', 6), pre(pc({ cls: 'rogue', level: 7 }), 'master in Perception', 7)],
        ['bad', 'ok']
      );
      eq(
        'PF2e требование «expert in Reflex saves»: плут — да, волшебник — нет; «at least one saving throw» — волшебник (воля) да',
        [
          pre(pc({ cls: 'rogue' }), 'expert in Reflex saves'),
          pre(pc({ cls: 'wizard' }), 'expert in Reflex saves'),
          pre(pc({ cls: 'wizard' }), 'expert in at least one saving throw'),
        ],
        ['ok', 'bad', 'ok']
      );
      const mw = 'trained in martial weapons and either Diplomacy or Intimidation';
      eq(
        'PF2e требование с оружием и навыком на выбор',
        [
          pre(pc({ cls: 'fighter', skills: ['intimidation'] }), mw),
          pre(pc({ cls: 'fighter' }), mw),
          pre(pc({ cls: 'wizard', skills: ['diplomacy'] }), mw),
          pre(pc({ cls: 'wizard' }), 'trained in light armor and simple weapons'),
          pre(pc({ cls: 'fighter' }), 'expert in any kind of weapon or unarmed attacks'),
        ],
        ['ok', 'bad', 'bad', 'bad', 'ok']
      );
      eq(
        'PF2e требование-знание: любое знание, знание по-русски, ранг; знания нет в листе — мягкая пометка',
        [
          pre(pc(), 'trained in Lore'),
          pre(pc({ lore: [{ name: 'Знания: военное дело', rank: 1 }] }), 'trained in Lore'),
          pre(pc({ lore: [{ name: 'Знания: военное дело', rank: 1 }] }), 'expert in Warfare Lore'),
          pre(pc({ lore: [{ name: 'Warfare Lore', rank: 2 }] }), 'expert in Warfare Lore'),
          pre(pc(), 'expert in Warfare Lore'),
        ],
        ['bad', 'ok', 'bad', 'ok', 'unk']
      );
      eq(
        'PF2e требование-черта: взята, не взята, дана классом (Shield Block у воина), два названия через «or»',
        [
          pre(pc({ level: 3, feats: { 'general-3': fid('Cat Fall') } }), 'Cat Fall'),
          pre(pc(), 'Cat Fall'),
          pre(pc({ cls: 'fighter' }), 'Shield Block'),
          pre(pc({ cls: 'wizard' }), 'Shield Block'),
          pre(pc({ level: 3, feats: { 'general-3': fid('Shield Block') } }), 'Cat Fall or Shield Block'),
          pre(pc(), 'Cat Fall or Shield Block'),
        ],
        ['ok', 'bad', 'ok', 'bad', 'ok', 'bad']
      );
      eq(
        'PF2e требование-особенность класса: Debilitating Strikes у плута с 9 уровня; у чужого класса — проверь сам',
        [
          pre(pc({ cls: 'rogue', level: 9 }), 'Debilitating Strike', 8),
          pre(pc({ cls: 'rogue', level: 9 }), 'Debilitating Strike', 9),
          pre(pc({ cls: 'fighter', level: 9 }), 'Debilitating Strike'),
        ],
        ['bad', 'ok', 'self']
      );
      eq(
        'PF2e требование-наследие: свое, чужое, «наследие или черта»',
        [
          pre(pc({ anc: 'tripkee', her: 'snaptongue-tripkee' }), 'Snaptongue Tripkee'),
          pre(pc({ anc: 'tripkee', her: 'windweb-tripkee' }), 'Snaptongue Tripkee'),
          pre(pc({ anc: 'kobold', her: 'dragonscaled-kobold' }), 'Dragonscaled Kobold heritage'),
          pre(pc({ level: 3, feats: { 'general-3': fid('Cat Fall') } }), 'Leaf Leshy heritage or Cat Fall skill feat'),
          pre(pc(), 'Leaf Leshy heritage or Cat Fall skill feat'),
        ],
        ['ok', 'bad', 'ok', 'ok', 'bad']
      );
      const hp8 = 'class granting no more hit points per level than 8 + your Constitution modifier';
      eq(
        'PF2e требование «класс с ОЗ не больше 8»: волшебник (6) — да, воин (10) — нет',
        [pre(pc({ cls: 'wizard' }), hp8), pre(pc({ cls: 'fighter' }), hp8)],
        ['ok', 'bad']
      );
      eq(
        'PF2e требования, видимые частично: зрение народа, заклинания класса, фокус — без них мягкая пометка',
        [
          pre(pc({ anc: 'kholo' }), 'low-light vision'),
          pre(pc({ anc: 'human' }), 'low-light vision'),
          pre(pc({ cls: 'wizard' }), 'able to cast spells'),
          pre(pc({ cls: 'fighter' }), 'ability to cast spells from spell slots'),
          pre(pc({ focus: { max: 1, used: 0 } }), 'focus pool'),
          pre(pc(), 'focus pool'),
        ],
        ['ok', 'self', 'ok', 'self', 'ok', 'self']
      );
      eq(
        'PF2e требования «стойка» и «черта линии»: считаются по взятым чертам',
        [
          pre(pc(), 'at least one stance feat'),
          pre(pc({ level: 4, feats: { 'class-4': fid('Cobra Stance') } }), 'at least one stance feat'),
          pre(pc({ level: 4, feats: { 'class-4': fid('Cobra Stance') } }), 'at least two stances'),
          pre(pc({ feats: { 'ancestry-1': fid('Pitborn') } }), 'any nephilim lineage feat'),
          pre(pc(), 'any nephilim lineage feat'),
        ],
        ['bad', 'ok', 'bad', 'ok', 'bad']
      );
      const fiends = 'Grimspawn, Pitborn, or Hellspawn, or another lineage feat associated with fiends or the Maelstrom';
      eq(
        'PF2e требование-список черт через «or» с открытым хвостом: есть одна — да, нет — проверь сам',
        [pre(pc({ feats: { 'ancestry-1': fid('Pitborn') } }), fiends), pre(pc(), fiends)],
        ['ok', 'self']
      );
      eq(
        'PF2e требование с уточнением в скобках: класс — да, вариант черты — проверь сам, без черты — нет',
        [
          pre(pc({ feats: { 'class-1': fid('Opening Stance') } }), 'Opening Stance (fighter)'),
          pre(pc({ feats: { 'ancestry-1': fid('Iruxi Armaments') } }), 'Iruxi Armaments (claws)'),
          pre(pc(), 'Iruxi Armaments (claws)'),
        ],
        ['ok', 'self', 'bad']
      );
      eq(
        'PF2e требования, которых в листе нет (муза, вера, спутник): «проверь сам», не ошибка',
        ['Enigma Muse', 'holy', 'follower of a specific religion', 'an animal companion', 'Leaf Order', 'you have died at least once'].map(
          t => pre(pc(), t)
        ),
        ['self', 'self', 'self', 'self', 'self', 'self']
      );
      const soft = PF2.preChk(PL, pc(), 'can juggle seven torches; Enigma Muse', 1, null);
      eq(
        'PF2e неизвестный текст требования не блокирует: bad пуст, текст в unk',
        [soft.bad, soft.unk, soft.self],
        [[], ['can juggle seven torches'], ['Enigma Muse']]
      );
      // сквозная проверка: в листе с чертой, у которой требование «проверь сам», ошибки требований нет
      const dv = pc({ cls: 'bard', feats: { 'class-1': PL.feats.find(f => f.pre === 'enigma muse').id } });
      eq(
        'PF2e проверка листа: требование «enigma muse» не дает ошибки',
        PF2.validate(P, dv, { name: 'т' }).filter(x => /не выполнено требование/.test(x.text)).length,
        0
      );
    }
    // массовый бой грузится лениво (app/lazy.js): модуль — при первом обращении
    const { Mass } = await window.__vttLazy.need('mass');
    // ---------- массовый бой: таблица превосходства в силе ----------
    eq('Массовый бой: бонус за соотношение сил 1, 1.5, 2, 3, 5', [1, 1.5, 2, 3, 5].map(Mass.relBonus), [0, 2, 4, 6, 8]);
    // GURPS Mass Combat, с. 65–66 (приложение А): СО рыцарей, сэра Ричарда, дварфов; цена БМП «Брэдли»; с. 58 — потери победителя 35% → 15%
    const mu = (ts, tl, x) => ({ ts, tl, tlNow: tl, dbl: false, qty: 1, cls: [], neu: [], raise: 0, maint: 0, ...x });
    eq(
      'Массовый бой: рыцари 3 × СО 5, Хорошие и Отличное → 37,5; Ричард 4, Элитный и Отличное → 12; минеры ТУ2 в ТУ3 с Отличным → 2',
      [
        Mass.unitTS(mu(5, 2, { qe: 'fine2', qt: 'good' })) * 3,
        Mass.unitTS(mu(4, 2, { qe: 'fine2', qt: 'elite' })),
        Mass.unitTS(mu(0.5, 2, { dbl: true, tlNow: 3, qe: 'fine2' })),
      ],
      [37.5, 12, 2]
    );
    const brad = Mass.sum(
      { units: [mu(200, 7, { dbl: true, tlNow: 8, qe: 'fine3', qt: 'good', raise: 400000, maint: 16000, f: { night: true } })] },
      null
    );
    eq(
      'Массовый бой: БМП ТУ7 в ТУ8, Превосходное, Хорошие, Ночной → СО 1200, создание $1680К, содержание $46,4К',
      [brad.ts, brad.raise, Math.round(brad.maint)],
      [1200, 1680000, 46400]
    );
    eq('Массовый бой: потери победителя после боя 35, 30, 25, 10 → 15, 15, 10, 5', [35, 30, 25, 10].map(Mass.halfWin), [15, 15, 10, 5]);
    // ---------- FoM2: счетчики (книга правил FoM2, глава о счетчиках: по 2 ячейки и значение воли, выносливости, красноречия; ячейка поглощает 1 урона) ----------
    const F = await Sys.get('fom2'),
      fd = FOM2.blank(F);
    fd.manual = { Воля: 4, Красноречие: 1 };
    const FR = FOM2.resources(F, fd);
    eq('FoM2: красноречие +1 дает 3 ментального стресса', FR.ment.max, 3);
    eq('FoM2: воля +4 дает 6 маны без происхождения', FR.mana.max, 6);
    eq('FoM2: без выносливости 2 физического стресса', FR.phys.max, 2);
    eq('FoM2: 2 урона зачеркивают 2 ячейки, остатка нет', [FOM2.hurt(F, fd, 2, 'ment'), fd.tracks.ment], [0, [1, 1, 0]]);
    eq('FoM2: урон сверх свободных ячеек возвращается остатком', FOM2.hurt(F, fd, 3, 'ment'), 2);
    // ---------- столкновение, случайная часть тела, осколки (Basic Set, с. 430, 552, 414) ----------
    const CB = await import('./combat.js');
    eq('Столкновение: ЕЖ 10, скорость 2 → 0,2 → 1d-3', CB.collisionDice(10, 2), '1d-3');
    eq('Столкновение: ЕЖ 10, скорость 5 → 0,5 → 1d-2', CB.collisionDice(10, 5), '1d-2');
    eq('Столкновение: ЕЖ 10, скорость 8 → 0,8 → 1d-1', CB.collisionDice(10, 8), '1d-1');
    eq('Столкновение: ЕЖ 15, скорость 10 → 1,5 → 2d', CB.collisionDice(15, 10), '2d');
    eq('Столкновение: ЕЖ 14, скорость 10 → 1,4 → 1d', CB.collisionDice(14, 10), '1d');
    eq(
      'Случайная часть тела со стороной: 3, 5, 7, 8, 10, 11, 14, 15, 16, 18 (1d = 1 — правая кисть и ступня)',
      [3, 5, 7, 8, 10, 11, 14, 15, 16, 18].map(r => CB.randLoc(r, 1)),
      ['skull', 'face', 'rleg', 'rarm', 'torso', 'groin', 'lleg', 'rhand', 'rfoot', 'neck']
    );
    eq(
      'Дальность: обычная таблица, 5 / 20 / 100 ярдов',
      [5, 20, 100].map(y => CB.rangeModBy(y, '')),
      [-2, -6, -10]
    );
    eq(
      'Дальность: полосы Monster Hunters 2, 5 / 20 / 100 / 500 / 600',
      [5, 20, 100, 500, 600].map(y => CB.rangeModBy(y, 'mh2')),
      [0, -3, -7, -11, -15]
    );
    eq(
      'Дальность: −1 за 10 ярдов, 10 / 11 / 20 / 35',
      [10, 11, 20, 35].map(y => CB.rangeModBy(y, 'ten')),
      [0, -1, -1, -3]
    );
    eq(
      'Часть тела с руками и ногами: 6, 8, 12, 13, 15, 16 (1d = 6 — левая кисть и ступня)',
      [6, 8, 12, 13, 15, 16].map(r => CB.randPart(r, 6)),
      ['rleg', 'rarm', 'larm', 'lleg', 'lhand', 'lfoot']
    );
    eq(
      'Низкое укрытие закрывает ноги, не торс',
      [CB.FRAG_COVER.low.includes('leg'), CB.FRAG_COVER.low.includes('torso'), CB.FRAG_COVER.high.includes('torso')],
      [true, false, true]
    );
    eq('Осколки «4d cr ex [2d cut]»: 2 кубика, радиус 10 ярдов', (x => [x.dice, x.radius])(CB.fragOf('4d cr ex [2d cut]')), [2, 10]);
    eq('Без скобок осколков нет', CB.fragOf('6d cr ex'), null);
    // ---------- фланг и укрытие по карте (Player Core, с. 424–425; SRD 5.2.1, Cover) ----------
    const R1 = [100, 100, 100, 100];
    eq('Фланг: слева и справа от цели', CB.flankLine([50, 150], [250, 150], R1), true);
    eq('Фланг: противоположные углы', CB.flankLine([50, 50], [250, 250], R1), true);
    eq('Не фланг: слева и сверху', CB.flankLine([50, 150], [150, 50], R1), false);
    eq('Не фланг: оба с одной стороны', CB.flankLine([50, 150], [50, 250], R1), false);
    eq('Существо на линии', [CB.segCircle([0, 0], [200, 0], [100, 10], 30), CB.segCircle([0, 0], [200, 0], [100, 80], 30)], [true, false]);
    eq('Доля закрытой цели → укрытие D&D', [0.3, 0.5, 0.75, 1].map(CB.coverByShare), ['', 'half', 'tq', 'total']);
    // ---------- FoM2: жетоны и броня в атаке по цели (книга правил FoM2, «Рейтинг брони») ----------
    const fc = { items: [{ cat: 'Доспехи', rating: 2 }], data: FOM2.blank(F) };
    fc.data.fate = 3;
    eq('FoM2: броня по рейтингу доспеха', FOM2.armorPhys(F, fc), { max: 2, left: 2 });
    eq('FoM2: трата пункта брони', [FOM2.spendArmor(F, fc, 1), FOM2.armorPhys(F, fc).left], [true, 1]);
    eq('FoM2: больше, чем есть, потратить нельзя', [FOM2.spendArmor(F, fc, 2), FOM2.armorPhys(F, fc).left], [false, 1]);
    eq('FoM2: трата жетонов', [FOM2.spendFate(F, fc.data, 2), fc.data.fate, FOM2.spendFate(F, fc.data, 2)], [true, 1, false]);
    // ---------- FoM2: навыки и обновление (книга правил FoM2, «Трюки и обновление»: обновление 3, три трюка бесплатно, добавочный трюк −1, не ниже 1; главные навыки +3, важные +1) ----------
    const f2 = FOM2.blank(F),
      skN = F.skills.map(x => x.name);
    f2.main = skN.slice(0, 4);
    f2.important = skN.slice(4, 8);
    const sv = FOM2.skills(F, f2);
    eq('FoM2: главный навык +3, важный +1, прочие 0', [sv[skN[0]], sv[skN[4]], sv[skN[9]]], [3, 1, 0]);
    const rf = n => {
      const x = FOM2.blank(F);
      x.stunts = Array.from({ length: n }, (_, i) => ({ name: 'Трюк ' + i, text: '' }));
      return FOM2.refresh(F, x);
    };
    eq('FoM2: обновление при 0, 3, 4, 5 и 6 трюках', [0, 3, 4, 5, 6].map(rf), [3, 3, 2, 1, 1]);
    // ---------- разметка в несколько строк: HTM и разбор управляющих последовательностей ----------
    const UT = await import('./util.js');
    const x5 = 5;
    eq(
      'HTM: перенос после «\\» и отступ не попадают в строку',
      UT.HTM`<b class="a">${x5}</b>\
        <i>t</i>`,
      '<b class="a">5</b><i>t</i>'
    );
    eq(
      'HTM: обычный перенос строки остается',
      UT.HTM`a
b`,
      'a\nb'
    );
    eq(
      'HTM: пробел перед «\\» сохраняется',
      UT.HTM`a \
      b`,
      'a b'
    );
    eq(
      'htmCook как обычная шаблонная строка',
      UT.htmCook(String.raw`\n\t\\ \` \$ \x41 \u0416 \u{1F600} \'`),
      `\n\t\\ \` \$ \x41 \u0416 \u{1F600} \'`
    );
    eq(
      'Шрифты приложения по умолчанию — Roboto',
      [UT.UI_FONT_DEF.ui, UT.UI_FONT_DEF.head, UT.UI_FONT_DEF.body].every(f => f.startsWith('"Roboto"')),
      true
    );
    // ---------- боезапас: перезарядка и типы боеприпасов (Basic Set, с. 270, 277, 279–280, 373) ----------
    const { Ammo } = await import('./util.js');
    const Wp = sh => ({ weapons: [{ shots: sh }] }),
      Mg = kind => ({ mag: { cap: 10, cur: 10, kind } });
    eq('Перезарядка «15+1(3)»: 3 хода на магазин', Ammo.reload(Wp('15+1(3)')), { n: 3, each: false });
    eq('Перезарядка «6(3i)»: по 3 хода на выстрел', Ammo.reload(Wp('6(3i)')), { n: 3, each: true });
    eq('Перезарядка «1(2)» (лук): 2 хода', [Ammo.reload(Wp('1(2)')).n, Ammo.cap(Wp('1(2)'))], [2, 1]);
    const kf = (a, k) => (x => [x.type, x.div, x.perDie])(Ammo.kindFx(a, Mg(k)));
    eq('Бронебойный наконечник: колющий → проникающий, делитель (2)', kf({ type: 'imp', div: 1 }, 'bodkin'), ['pi', 2, 0]);
    eq('Экспансивные: pi → pi+, делитель (0,5)', kf({ type: 'pi', div: 1 }, 'hp'), ['pi+', 0.5, 0]);
    eq('Бронебойные APHC: pi+ → pi, делитель (2)', kf({ type: 'pi+', div: 1 }, 'aphc'), ['pi', 2, 0]);
    eq('APHC не меняет pi-', kf({ type: 'pi-', div: 1 }, 'aphc'), ['pi-', 2, 0]);
    eq('APDS: как APHC и +1 за кубик', kf({ type: 'pi++', div: 1 }, 'apds'), ['pi+', 2, 1]);
    eq(
      'Калибр из названия: 9mm, .40, 25mm, без калибра',
      ['Auto Pistol, 9mm', 'Auto Pistol, .40', 'Integral, 25mm', 'Longbow'].map(Ammo.caliber),
      [9, 10.2, 25, 0]
    );
    eq('APHC при калибре от 20 мм тип урона не меняет', (x => [x.type, x.div])(Ammo.kindFx({ type: 'pi++', div: 1 }, Mg('aphc'), 25)), [
      'pi++',
      2,
    ]);
    eq('APDS: дальность ×1,5', Ammo.kindFx({ type: 'pi', div: 1 }, Mg('apds'), 9).rangeMul, 1.5);
    eq(
      'APHC, у магазина отметка «от 20 мм»: тип урона не меняется и без калибра в названии',
      (x => [x.type, x.div])(Ammo.kindFx({ type: 'pi++', div: 1 }, { mag: { cap: 10, cur: 10, kind: 'aphc', big: true } }, 0)),
      (x => [x.type, x.div])(Ammo.kindFx({ type: 'pi++', div: 1 }, Mg('aphc'), 25))
    );
    eq('Обычные боеприпасы ничего не меняют', Ammo.kindFx({ type: 'pi', div: 1 }, Mg('')), null);
    const ma = { mag: { cap: 10, cur: 5, kind: 'hp' } },
      mb = { mag: { cap: 10, cur: 5 } },
      mc = { mag: { cap: 10, cur: 0 } };
    eq('Разные типы не смешиваются', [Ammo.move(ma, mb, 3), ma.mag.cur, mb.mag.cur], [-1, 5, 5]);
    eq('Пустой магазин принимает тип', [Ammo.move(ma, mc, 3), mc.mag.cur, mc.mag.kind], [3, 3, 'hp']);
    // остаток магазина и патроны записью внутри — одно число (26.12.2026, «рассинхрон обойм»)
    const eqp = (q, cur, x = {}) => [
      { id: 'g', name: 'Автомат', loaded: 'm' },
      { id: 'm', name: 'Обойма', mag: { cap: 21, cur, wpn: 'g' } },
      ...(q === null ? [] : [{ id: 'k', name: 'Патроны 7.62mm', inside: 'm', qty: q, ...x }]),
    ];
    const E1 = eqp(15, 21);
    eq('Обойма: остаток — патроны внутри', Ammo.loaded(E1, E1[0]).mag.cur, 15);
    eq('Выстрел меняет оба числа', [Ammo.spend(E1, E1[0], 3).left, E1[1].mag.cur, E1[2].qty], [12, 12, 12]);
    Ammo.setLeft(E1, E1[1], 20);
    eq('Возврат выстрелов и поле «Остаток» меняют патроны', [E1[1].mag.cur, E1[2].qty], [20, 20]);
    E1.pop();
    eq('Патроны выложены: обойма пуста', Ammo.loaded(E1, E1[0]).mag.cur, 0);
    const E2 = eqp(null, 21);
    eq('Обойма без записи патронов: остаток свой', Ammo.loaded(E2, E2[0]).mag.cur, 21);
    const E3 = eqp(2, 40, { name: 'Стрелы, 20 шт' });
    Ammo.spend(E3, E3[0], 3);
    eq('Начатая пачка: остаток точный', [Ammo.loaded(E3, E3[0]).mag.cur, E3[2].qty], [37, 2]);
    const E4 = eqp(1, 18, { uid: 'u' });
    E4[1].uid = 'm';
    eq('D&D и PF2e: пачка в колчане остаток не меняет', Ammo.loaded(E4, E4[0]).mag.cur, 18);

    // ---------- общие функции ----------
    eq(
      'cleanHTML убирает скрипты и обработчики',
      cleanHTML('<b onclick="x()">a</b><script>1</script><img src=x onerror=1>'),
      '<b>a</b><img src="x">'
    );
    const calls = [],
      set0 = api.kvSet;
    api.kvSet = (k, v) => {
      calls.push(k + (v === null ? ':del' : ''));
      return set0(k, v);
    };
    // части и оглавление пишутся одним вызовом kvParts (main.js kv:parts): в списке — те же ключи
    const parts0 = api.kvParts;
    api.kvParts = (k, o = {}) => {
      for (const id of Object.keys(o.put || {})) calls.push(k + '-' + id);
      if (o.ix) calls.push(k);
      for (const id of o.del || []) calls.push(k + '-' + id + ':del');
      return parts0.call(api, k, o);
    };
    const st = {
      active: 'a',
      scenes: [
        { id: 'a', n: 1 },
        { id: 'b', n: 2 },
      ],
    };
    await Parts.save('ut', 'scenes', st);
    eq('Parts: первое сохранение пишет части и оглавление', calls.splice(0).sort(), ['ut', 'ut-a', 'ut-b']);
    await Parts.save('ut', 'scenes', st);
    eq('Parts: без изменений ничего не пишет', calls.splice(0), []);
    st.scenes[1].n = 3;
    await Parts.save('ut', 'scenes', st);
    eq('Parts: пишет только изменившуюся часть', calls.splice(0), ['ut-b']);
    st.scenes.shift();
    st.active = 'b';
    await Parts.save('ut', 'scenes', st);
    eq('Parts: удаленная часть стирается', calls.splice(0).sort(), ['ut', 'ut-a:del']);
    eq('Parts: чтение собирает обратно', await Parts.load('ut', 'scenes'), { active: 'b', scenes: [{ id: 'b', n: 3 }] });
    await set0('old', { active: 'x', scenes: [{ id: 'x' }] });
    eq('Parts: старый формат читается как есть', await Parts.load('old', 'scenes'), { active: 'x', scenes: [{ id: 'x' }] });
    // дальность оружия (Basic Set, с. 269): «100/1,900» — ярды, «×10/×15» — множители СЛ
    {
      const d = GURPS4.blank(G);
      d.attrs.st = 2;
      d.equipment = [];
      const sl = rng => {
        const save = GURPS4.weapons;
        GURPS4.weapons = () => [{ item: 'т', skill: 12, ranged: true, range: rng, damage: '1d pi', rof: '1', rcl: '1', acc: '2' }];
        const r = GURPS4.strikeList(G, d)[0];
        GURPS4.weapons = save;
        return [r.halfD, r.maxR];
      };
      eq('Дальность «500/3,500»: половина урона 500, предел 3500', sl('500/3,500'), [500, 3500]);
      eq('Дальность «x15/x20» при СЛ 12: 180 и 240', sl('x15/x20'), [180, 240]);
      eq('Дальность «2,200» без дроби: только предел', sl('2,200'), [0, 2200]);
      eq('Дальность «—»: предела нет', sl('—'), [0, 0]);
    }
    // луки и арбалеты (Basic Set, с. 270): урон и дальность по СЛ оружия; лук сильнее стрелка не годится, арбалет — дольше взвод
    {
      const bow = {
          name: 'Longbow',
          weapons: [
            {
              damage: 'thr+2 imp',
              range: 'x15/x20',
              shots: '1(2)',
              strength: '11†',
              ranged: true,
              defaults: [
                { type: 'dx', modifier: -5 },
                { type: 'skill', name: 'Bow' },
              ],
            },
          ],
        },
        xb = {
          name: 'Crossbow',
          weapons: [
            {
              damage: 'thr+4 imp',
              range: 'x20/x25',
              shots: '1(4)',
              strength: '7†',
              ranged: true,
              defaults: [
                { type: 'dx', modifier: -4 },
                { type: 'skill', name: 'Crossbow' },
              ],
            },
          ],
        },
        w = (st, it) => {
          const d = { attrs: { st: st - 10 }, skills: [], traits: [], equip: [it] };
          return GURPS4.weapons(d).find(x => x.item === it.name);
        },
        b0 = w(12, bow),
        b1 = w(12, { ...bow, bowST: 10 }),
        b2 = w(12, { ...bow, bowST: 13 }),
        x1 = w(10, { ...xb, bowST: 12 }),
        x2 = w(10, { ...xb, bowST: 14 }),
        x3 = w(10, { ...xb, bowST: 15 });
      eq('Лук без своей СЛ: по СЛ стрелка 12 — 1d+1, 180/240', [b0.damage, b0.range], ['1d+1 imp', '180/240']);
      eq('Лук СЛ 10 у стрелка СЛ 12: 1d imp, 150/200', [b1.damage, b1.range, b1.skill != null], ['1d imp', '150/200', true]);
      eq('Лук СЛ 13 у стрелка СЛ 12: стрелять нельзя', b2.skill, null);
      eq(
        'Арбалет СЛ 12 у стрелка СЛ 10: 1d+3, 240/300, перезарядка 8',
        [x1.damage, x1.range, x1.shots, x1.skill != null],
        ['1d+3 imp', '240/300', '1(8)', true]
      );
      eq('Арбалет на 4 СЛ сильнее: перезарядка 20', x2.shots, '1(20)');
      eq('Арбалет на 5 СЛ сильнее: перезарядить нельзя', /нельзя/.test(x3.note), true);
    }
    // предел недостатков: в него входят сниженные атрибуты (Basic Set, с. 11)
    {
      const d = GURPS4.blank(G);
      d.attrs.st = -2;
      d.attrs.iq = 1;
      eq('GURPS: СЛ −2 дает −20 в предел недостатков, повышение ИН в него не входит', GURPS4.calc(d).pts.disCount, -20);
    }
    // требования заклинаний (данные GCS): Explosive Fireball требует Fireball
    {
      const d = GURPS4.blank(G),
        sp = n => ({ ...G.lib.spells.find(x => x.name === n), points: 1 }),
        miss = () =>
          (GURPS4.validate(G, d, { name: 'т' }).find(x => /Заклинания без выполненных требований/.test(x.text)) || { text: '' }).text;
      d.spells = [sp('Explosive Fireball')];
      eq('GURPS: заклинание без нужного заклинания попадает в «Проверку»', /\(нужно: [^)]*(fireball|огненн)/i.test(miss()), true);
      d.spells.push(sp('Fireball'));
      eq('GURPS: с Fireball требование Explosive Fireball выполнено', /Explosive Fireball/.test(miss()), false);
    }
    // импорт .gcs: подстановки @…@, контейнер расы, стартовые и заработанные очки, скидка СЛ/ЕЖ за размер, округление цены
    {
      const j = {
        total_points: 260,
        points_record: [
          { when: '2026-01-01T00:00:00Z', points: 150, reason: 'Initial points' },
          { when: '2026-02-01T00:00:00Z', points: 110, reason: 'Заработано' },
        ],
        profile: { SM: 1 },
        attributes: [
          { attr_id: 'st', adj: 6 },
          { attr_id: 'hp', adj: 4 },
        ],
        traits: [
          { name: 'Quirk A', base_points: -1 },
          {
            name: 'Раса',
            container_type: 'ancestry',
            children: [
              { name: 'Quirk B', base_points: -1 },
              { name: 'Bad Temper', base_points: -10, modifiers: [{ name: 'CR 9', cost_adj: '+50%' }], tags: ['Disadvantage'] },
            ],
          },
        ],
        skills: [
          { name: 'Armoury', specialization: '@Armor type@', replacements: { 'Armor type': 'Small Arms' }, difficulty: 'iq/a', points: 2 },
        ],
      };
      const d = GURPS4.fromGCS(G, j).data,
        P = GURPS4.calc(d).pts;
      eq(
        'GURPS .gcs: специализация из replacements, раса из контейнера, очки 150 + 110',
        [d.skills[0].specialization, d.traits.filter(t => t.tpl === 'race').length, P.start, P.earned],
        ['Small Arms', 2, 150, 110]
      );
      eq('GURPS: СЛ и ЕЖ дешевле на 10% при размере +1 (60 → 54, 8 → 7,2 → 8: цена округляется вверх, B9)', P.view.attrs, 62);
      eq('GURPS: расовые причуды не входят в предел причуд', [P.view.quirk, P.quirkRace], [-1, -1]);
    }
    // описания и значки черт GURPS
    {
      const T = G.lib.traits,
        no = T.filter(t => !GURPS4.descOf(G, t)).map(t => t.name);
      eq('GURPS: описание есть у всех черт библиотеки', no.join(), '');
      eq('GURPS: описание находится по названию без уточнения в скобках', !!GURPS4.descOf(G, { name: 'Ally (@Who@)' }), true);
      eq(
        'GURPS: у всех фобий одно общее описание',
        GURPS4.descOf(G, { name: 'Acrophobia (Heights)' }) === GURPS4.descOf(G, { name: 'Pyrophobia (Fire)' }) &&
          /Фобия/.test(GURPS4.descOf(G, { name: 'Acrophobia (Heights)' })),
        true
      );
      eq(
        'GURPS: в описаниях нет буквы «е с точками»',
        Object.values(G.lib.desc).some(v => /[ёЁ]/.test(v)),
        false
      );
      eq(
        'GURPS: значок есть у каждой черты, навыка и заклинания библиотеки',
        [T.filter(t => !GURPS4.iconOf(G, 't', t)).length, G.lib.spells.filter(t => !GURPS4.iconOf(G, 'p', t)).length],
        [0, 0]
      );
    }
    // описания навыков GURPS: у всех навыков Basic Set, названия не путаются с чертами
    {
      const K = G.lib.skills.filter(t => t.src === 'B' && !t.tech);
      eq('GURPS: описание есть у каждого навыка Basic Set', K.filter(t => !GURPS4.descOf(G, t)).length, 0);
      eq(
        'GURPS: навык и черта с одним названием получают разные описания',
        GURPS4.descOf(G, { name: 'Flight', difficulty: 'ht/a' }) !== GURPS4.descOf(G, { name: 'Flight' }) &&
          /Полет: ты тренировал/.test(GURPS4.descOf(G, { name: 'Flight', difficulty: 'ht/a' })),
        true
      );
    }
    // русские названия GURPS: есть у всего, что лежит в библиотеке; составные названия собираются из частей
    {
      const L = G.lib,
        no = k =>
          (k === 't' ? L.traits : k === 's' ? L.skills : k === 'p' ? L.spells : L.equipment).filter(x => !GURPS4.ruName(G, k, x)).length;
      eq('GURPS: русское название есть у каждой черты, навыка, заклинания и предмета', ['t', 's', 'p', 'e'].map(no), [0, 0, 0, 0]);
      eq(
        'GURPS: составные названия',
        [
          GURPS4.ruName(G, 't', 'Acrophobia (Heights)'),
          GURPS4.ruName(G, 't', 'Language: Orcish'),
          GURPS4.ruName(G, 't', 'Military Rank'),
          GURPS4.ruName(G, 'e', '7 pt Powerstone'),
          GURPS4.ruName(G, 'e', 'Potion: Invisibility'),
        ],
        ['Акрофобия (высота)', 'Язык (Orcish)', 'Звание (Military)', 'Энергокамень, 7 ед.', 'Зелье: невидимость']
      );
      eq('GURPS: в названиях нет буквы «е с точками»', /ё/i.test(JSON.stringify(L.names) + JSON.stringify(L.desc)), false);
      eq(
        'GURPS: под русским названием стоит английское',
        GURPS4.nameHtml(G, 'p', { name: 'Fireball' }),
        '<span class="nm2"><span>Огненный шар</span><small lang="en">Fireball</small></span>'
      );
      eq(
        'GURPS: описания есть у техник Basic Set и Martial Arts (29 + 86) и заклинаний Basic Set',
        [
          /^Залом руки: /.test(GURPS4.descOf(G, { name: 'Arm Lock (Judo)', difficulty: 'tech/a', tech: true })),
          /^Огненный шар: /.test(GURPS4.descOf(G, { name: 'Fireball', college: ['Fire'], difficulty: 'iq/h' })),
          Object.keys(L.desc).filter(k => k.startsWith('q|')).length,
          Object.keys(L.desc).filter(k => k.startsWith('p|')).length,
        ],
        [true, true, 183, 867]
      );
    }
    // атаки без оружия есть всегда (Basic Set, с. 271); надбавка Каратэ — за кубик базового укола (с. 203)
    {
      const d0 = { attrs: {}, skills: [], equip: [], traits: [] },
        row = (d, n) => {
          const w = GURPS4.weapons(d).find(x => x.item === n);
          return w && [w.damage, w.skill, w.skillName];
        },
        kar = { ...d0, attrs: { st: 3 }, skills: [{ name: 'Karate', difficulty: 'dx/h', points: 8 }] };
      eq(
        'GURPS: удар рукой и ногой без навыков',
        [row(d0, 'Punch'), row(d0, 'Kick')],
        [
          ['1d-3 cr', 10, 'ЛВ'],
          ['1d-2 cr', 8, 'ЛВ'],
        ]
      );
      eq(
        'GURPS: парирование без оружия — 3 + ЛВ/2, против оружия −3; Каратэ штрафа не дает',
        [GURPS4.defOf(G, d0).parryU, GURPS4.defOf(G, d0).parryUW, GURPS4.defOf(G, kar).parryU, GURPS4.defOf(G, kar).parryUW],
        [8, 5, 8, 8]
      );
      eq(
        'GURPS: Каратэ на ЛВ+1 дает +2 за кубик',
        [row(kar, 'Punch'), row(kar, 'Kick')],
        [
          ['1d+1 cr', 11, 'Karate'],
          ['1d+2 cr', 9, 'Karate'],
        ]
      );
    }
    // рюкзак — контейнер сразу, по названию; отметку можно снять
    {
      const L = [{ name: 'Backpack, Frame' }, { name: 'Sleeping Bag' }, { name: 'Рюкзак', box: false }, { name: 'Radio, Backpack' }];
      eq(
        'Инвентарь: рюкзак считается контейнером по названию',
        L.map(e => Inv.isBox(L, e)),
        [true, false, false, false]
      );
    }
    // общие операции над списком вещей (аудит 8, В8): одна реализация для всех видов инвентаря
    {
      const mk = () => [
        { id: 'bag', name: 'Рюкзак', box: true },
        { id: 'pouch', name: 'Кошель', box: true, inside: 'bag' },
        { id: 'ring', name: 'Кольцо', worn: true },
        { id: 'gun', name: 'Винтовка' },
        { id: 'scope', name: 'Прицел', att: true, inside: 'gun' },
        { id: 'coin', name: 'Монета', inside: 'pouch' },
      ];
      let L = mk();
      const by = id => L.find(x => x.id === id);
      eq('Инвентарь: рюкзак в свой же кошель не кладется', [Inv.into(L, by('bag'), by('pouch')), by('bag').inside || ''], ['loop', '']);
      eq(
        'Инвентарь: вещь в саму себя и туда, где уже лежит',
        [Inv.into(L, by('bag'), by('bag')), Inv.into(L, by('coin'), by('pouch'))],
        ['same', 'same']
      );
      eq(
        'Инвентарь: надетое кольцо, убранное в рюкзак, снимается',
        [Inv.into(L, by('ring'), by('bag')), by('ring').inside, by('ring').worn],
        ['ok', 'bag', false]
      );
      eq('Инвентарь: вынуть из контейнера', [Inv.out(L, by('ring')), by('ring').inside, Inv.out(L, by('ring'))], [true, '', false]);
      eq(
        'Инвентарь: убрать кошель — монета остается в рюкзаке, где лежал кошель',
        [Inv.remove(L, by('pouch')).map(x => x.id), by('coin').inside, L.map(x => x.id)],
        [['pouch'], 'bag', ['bag', 'ring', 'gun', 'scope', 'coin']]
      );
      eq(
        'Инвентарь: убрать винтовку — прицел уходит с ней',
        [Inv.remove(L, by('gun')).map(x => x.id), L.map(x => x.id), Inv.remove(L, { id: 'нет' })],
        [['scope', 'gun'], ['bag', 'ring', 'coin'], []]
      );
      L = mk();
      Inv.detach(L, by('scope'));
      eq(
        'Инвентарь: снятый прицел лежит рядом с винтовкой',
        [by('scope').att, by('scope').inside, L.map(x => x.id).slice(3, 5)],
        [undefined, '', ['gun', 'scope']]
      );
      Inv.attach(L, by('scope'), by('gun'));
      eq('Инвентарь: прицел прикреплен и считается обвесом', [Inv.isAtt(L, by('scope')), Inv.atts(L, by('gun')).length], [true, 1]);
      eq(
        'Инвентарь: встать перед вещью в ее контейнере, контейнер перед своим содержимым — нельзя',
        [Inv.before(L, by('ring'), by('coin')), by('ring').inside, Inv.before(L, by('bag'), by('coin')), Inv.toBin(L, by('bag'), 'pouch')],
        ['ok', 'pouch', 'loop', 'loop']
      );
    }
    // таблица нажатий (аудит 8, В1): правила по ключам data-* кнопки вместо цепочки if
    {
      const { clickTable, NEXT } = await import('./click-table.js');
      const K = clickTable(),
        log = [],
        btn = d => {
          const b = document.createElement('button');
          Object.assign(b.dataset, d);
          return b;
        };
      K.on('ka', () => (log.push('a'), 'A'));
      K.on('kb', () => (log.push('b1'), NEXT));
      K.on(['kb', 'kc'], b => (log.push('bc'), b.dataset.kb || b.dataset.kc));
      K.on(
        'kd',
        () => (log.push('d'), 'D'),
        b => b.dataset.kd !== undefined
      );
      K.on(null, b => (b.dataset.free ? (log.push('free'), 'F') : NEXT));
      K.on('ke', async () => (await null, log.push('e'), 'E'));
      const r = [];
      for (const d of [
        { ka: '1' },
        { kb: '2' },
        { kc: '3' },
        { kd: '' },
        { ka: '' },
        { free: '1' },
        { ke: '1' },
        { zz: '1' },
        { kc: '1', ka: '1' },
      ])
        r.push(await K.click({}, btn(d)));
      eq('Таблица нажатий: правило по ключу, NEXT пропускает дальше, список ключей, свое условие, правило без ключа', r, [
        'A',
        '2',
        '3',
        'D',
        undefined,
        'F',
        'E',
        undefined,
        'A',
      ]);
      eq('Таблица нажатий: порядок срабатывания — по объявлению правил', log.join(' '), 'a b1 bc bc d free e a');
    }
    // вид вещи из одного места (аудит 8, В7): данные и метки библиотеки, название — запасной путь
    {
      const { Kind } = await import('./item-kind.js');
      const SG = await Sys.get('gurps4'),
        SA = await Sys.get('avpp'),
        g = n => SG.lib.equipment.find(e => e.name === n),
        a = n => SA.lib.equipment.find(e => e.name === n),
        X = e => GURPS4.eqx(e),
        sh = e => Kind.shield(e, X(e));
      eq(
        'Вид вещи: щит — по защите щита, метке и группе; подвеска «…Щита», зелье защиты и «Target» — не щиты',
        [
          sh(g('Medium Shield')),
          sh(a('Подвеска Агатового Щита')),
          sh(a('Зелье защиты от темной магии')),
          Kind.shield({ name: 'Target Pistol' }),
          Kind.shield({ name: 'Защитный шлем' }),
          Kind.shield({ name: 'Щит наемника' }),
          Kind.shield({ name: 'Перчатки щитоносца', dr: [{ loc: 'hand', v: 2 }] }),
        ],
        [true, false, false, false, false, true, false]
      );
      eq(
        'Вид вещи: вкладки «Снаряжения» — раздел «Оружие и доспехи» не делает точило и стрелы броней, «Снаряжение и зелья» не делает кирку зельем',
        [
          Kind.cats(a('Грубое точило')),
          Kind.cats(a('Стрелы, 20 шт')),
          Kind.cats(
            a('Кирка шахтера') ||
              a('Шахтерская кирка') || { name: 'Кирка', grp: 'Снаряжение и зелья / Снаряжение', tags: ['Снаряжение и зелья'] }
          ),
          Kind.cats(g('Potion: Healing')),
          Kind.cats({ name: 'Шлем' }),
          Kind.cats({ name: 'Бронзовый слиток' }),
        ],
        [['Прочее'], ['Боеприпасы'], ['Прочее'], ['Зелья и эликсиры'], ['Броня'], ['Прочее']]
      );
      eq(
        'Вид вещи: расходник, сырье и услуга — точило тратится, ингредиент и ночлег не применяются, пастилка — расходник',
        [
          Kind.cons(a('Грубое точило')),
          Kind.cons(a('Масло черноротика')),
          Kind.craft(a('Масло черноротика')),
          Kind.service(a('Ночлег в общем зале')),
          Kind.mat(a('Ночлег в общем зале')),
          Kind.cons(g('Pastille: Sleep')),
          Kind.food(a('Кружка эля')),
          Kind.drink(a('Кружка эля')),
        ],
        [true, false, true, true, false, true, true, true]
      );
    }
    // D&D: требования черт (D&D Free Rules 2024, глава «Feats»)
    {
      const S5 = await Sys.get('dnd2024'),
        d = DND.blank(S5),
        F = n => S5.lib.feats.find(f => f.name === n),
        ok = (n, lvl) => DND.featPre(S5, d, F(n), lvl).ok;
      eq('D&D: общая черта доступна с 4 уровня', [ok('Ability Score Improvement', 3), ok('Ability Score Improvement', 4)], [false, true]);
      d.base.str = 12;
      d.base.dex = 12;
      eq('D&D: Grappler требует Силу или Ловкость от 13', ok('Grappler', 4), false);
      d.base.dex = 13;
      eq('D&D: Grappler с Ловкостью 13 на 4 уровне доступен', ok('Grappler', 4), true);
      eq(
        'D&D: черта происхождения без требований, эпический дар с 19 уровня',
        [ok('Alert', 1), ok('Boon of Fate', 18), ok('Boon of Fate', 19)],
        [true, false, true]
      );
      eq('D&D: черта боевого стиля без особенности Fighting Style недоступна', ok('Archery', 5), false);
    }
    // ---------- экспорт листа: колонки ----------
    // экспорт и печать — ленивый модуль (app/lazy.js, exportSheet)
    const { flowCols } = await window.__vttLazy.need('exportSheet');
    const fr = document.createElement('div');
    fr.style.cssText = 'position:absolute;left:0;top:0;width:900px;visibility:hidden';
    fr.innerHTML =
      '<div class="tg">' +
      [100, 100, 100, 300, 50, 50]
        .map((hh, i) => `<div class="w" data-n="${i}" style="height:${hh}px;margin:0;padding:0;border:0;overflow:hidden"></div>`)
        .join('') +
      '</div>';
    document.body.appendChild(fr);
    flowCols(fr, 3);
    const colsOf = () => [...fr.querySelectorAll('.pf-col')].map(c => [...c.children].map(w => +w.dataset.n));
    eq('Экспорт: блоки делятся на подряд идущие группы, самая высокая колонка наименьшая', colsOf(), [[0, 1, 2], [3], [4, 5]]);
    flowCols(fr, 2);
    eq('Экспорт: пересборка на 2 колонки возвращает блоки в исходном порядке', colsOf(), [
      [0, 1, 2],
      [3, 4, 5],
    ]);
    fr.remove();
    api.kvSet = set0;
    // ---------- АвПП ↔ GURPS: вещи библиотеки GURPS в лавке АвПП без рассинхрона (задача автора 15.12.2026, колющие мечи) ----------
    {
      const GS = await Sys.get('gurps4'),
        AS = await Sys.get('avpp'),
        LG = (await GURPS4.lib(GS)).equipment,
        LA = (await GURPS4.lib(AS)).equipment,
        GE = AS.lib.setting.rules.gurpsEquip,
        { gearOf } = await import('./gurps-gear-kind.js'),
        wk = e =>
          (e.weapons || [])
            .map(w => [w.usage || '', w.damage, w.reach || '', w.parry || '', w.strength || '', w.range || '', w.acc || ''].join('/'))
            .join(' ; '),
        ru = (S, e) => GURPS4.ruName(S, 'e', e) || e.name,
        B = LA.filter(e => e.src !== 'S'),
        gOf = e => LG.find(x => x.id === e.id);
      eq(
        'АвПП: вещи GURPS в лавке — те же числа оружия и вес, что в библиотеке GURPS',
        B.filter(e => !gOf(e) || wk(e) !== wk(gOf(e)) || String(e.weight) !== String(gOf(e).weight)).map(e => e.name),
        []
      );
      eq(
        'АвПП: русские имена вещей GURPS — как в GURPS; свое имя — только из rules.gurpsEquip.ru',
        B.filter(e => gOf(e) && ru(AS, e) !== ((GE.ru || {})[e.id] || ru(GS, gOf(e)))).map(e => `${e.name}: ${ru(AS, e)}`),
        []
      );
      // колющий меч (B271): «Колющий» + имя основы в АвПП (Палаш, Клеймор, Полуторный меч); замах, вес, класс и хват — как у основы
      const TH = B.filter(e => /^Thrusting /.test(e.name)),
        baseOf = e => {
          const en = e.name.replace(/^Thrusting /, '');
          return LA.find(x => x.name === (GE.alias || {})[en]) || LA.find(x => x.src === 'S' && x.en === en) || LA.find(x => x.name === en);
        },
        low = n => n[0].toLowerCase() + n.slice(1),
        sw = e =>
          (e.weapons || [])
            .filter(w => /cut/.test(w.damage))
            .map(w => w.damage + '/' + w.strength)
            .join(','),
        gk = e => {
          const g = gearOf(e, AS) || {};
          return (g.w || []).join(',') + '/' + g.hands;
        };
      eq(
        'АвПП: колющие мечи в лавке — палаш, полуторный меч, клеймор; имя — «Колющий» + имя основы',
        TH.map(e => [ru(AS, e), baseOf(e) ? 'Колющий ' + low(ru(AS, baseOf(e))) : 'нет основы']).sort(),
        [
          ['Колющий клеймор', 'Колющий клеймор'],
          ['Колющий палаш', 'Колющий палаш'],
          ['Колющий полуторный меч', 'Колющий полуторный меч'],
        ]
      );
      eq(
        'АвПП: у колющего меча замах, вес, класс и хват — как у основы, цена — выше',
        TH.filter(e => {
          const b = baseOf(e),
            kg = x => parseFloat(String(x.weight)) * (/lb/.test(String(x.weight)) ? 0.5 : 1);
          return !b || sw(e) !== sw(b) || kg(e) !== kg(b) || gk(e) !== gk(b) || !(Number(e.value) > Number(b.value));
        }).map(e => e.name),
        []
      );
      // рецепты: у колющего — те же металлы, материалы и ступени, что у основы (tools/avpp-thrust-recipes.js)
      const CR = AS.lib.setting.crafts || [],
        rk = id => {
          const m = new Map();
          for (const c of CR.filter(c => c.item === id))
            if (!m.has(c.mat || '') || c.logic) m.set(c.mat || '', JSON.stringify([c.tier, c.ings]));
          return [...m].sort();
        };
      eq(
        'АвПП: колющий меч металлический, если основа металлическая (материал в лавке и рецептах)',
        TH.map(e => [e.name, /Металл/.test(e.notes || ''), /Металл/.test(baseOf(e).notes || '')]).filter(x => x[1] !== x[2]),
        []
      );
      eq(
        'АвПП: рецепты колющих мечей — те же металлы, материалы и ступени, что у основы',
        TH.filter(e => rk(baseOf(e).id).length).map(e => (JSON.stringify(rk(e.id)) === JSON.stringify(rk(baseOf(e).id)) ? 'ok' : e.name)),
        ['ok', 'ok']
      );
      // оружие АвПП с числами Basic Set: режимы — те же, что у вещи GURPS (копье — бросок B273, щиты — удар щитом B287;
      // tools/avpp-book-modes.js, просьба автора 15.12.2026 «оставшиеся штуки добить»)
      const AI = AS.lib.setting.items,
        BM = [
          ['avg-22', 'Spear', 'Thrown'],
          ['avg-72', 'Light Shield', 'Shield Bash'],
          ['avg-70', 'Small Shield', 'Shield Bash'],
          ['avg-75', 'Medium Shield', 'Shield Bash'],
          ['avg-73', 'Large Shield', 'Shield Bash'],
        ],
        mk = w => [w.damage, w.reach || '', w.block || '', w.strength || '', w.accuracy || '', w.range || '', w.bulk || ''].join('/');
      eq(
        'АвПП: бросок «Копья» и удар щитом — те же числа, что у вещи GURPS',
        BM.filter(([id, g, u]) => {
          const w = ((AI.find(x => x.id === id) || {}).weapons || []).find(x => x.usage === u),
            gw = ((LG.find(x => x.name === g) || {}).weapons || []).find(x => (u === 'Thrown' ? x.usage === 'Thrown' : x.block != null));
          return !w || !gw || mk(w) !== mk(gw);
        }).map(x => x[0]),
        []
      );
    }
    return out;
  });
  // сетевые списки записаны и в главном процессе, и в окне: цвета игроков, разрешения, поля правок токена со стола игрока
  {
    const fs = require('fs'),
      path = require('path'),
      R = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8'),
      lit = (src, re) => {
        const m = src.match(re);
        return m ? Function('return ' + m[1])() : null;
      },
      // пустой список — значит, объявление не нашлось (переименовано или перенесено): тоже ошибка
      eq = (name, got, want) => res.push({ name, ok: !!(got && got.length) && JSON.stringify(got) === JSON.stringify(want), got, want }),
      main = R('net-main.js'),
      net = R('app/net.js'),
      tbl = R('app/table.js'),
      srt = a => [...(a || [])].sort();
    eq(
      'Сеть: цвета игроков в net-main.js и net.js совпадают',
      lit(main, /\nconst COLORS = (\[[^\]]*\]);/),
      (lit(net, /\nconst COLORS = (\[[\s\S]*?\n\]);/) || []).map(x => x[0])
    );
    eq(
      'Сеть: разрешения в net-main.js и net.js совпадают',
      srt(Object.keys(lit(main, /\n {2}const PERMS = (\{[^}]*\});/) || {})),
      srt((lit(net, /\nconst PERMS = (\[[\s\S]*?\n\]);/) || []).map(x => x[0]))
    );
    eq(
      'Сеть: поля правок токена в table.js (NET_FIELDS) = net.js (PATCH_FIELDS) + место, имя и картинка',
      srt(lit(tbl, /\n {2}const NET_FIELDS = (\[[\s\S]*?\n {2}\]);/)),
      srt([...(lit(net, /\nconst PATCH_FIELDS = (\[[\s\S]*?\n\]);/) || []), 'x', 'y', 'name', 'img'])
    );
  }
  let bad = 0;
  for (const r of res) {
    if (!r.ok) {
      bad++;
      console.log('ОШИБКА', r.name, '| получено', JSON.stringify(r.got), '| ожидалось', JSON.stringify(r.want));
    }
  }
  errs.forEach(e => console.log('PAGEERR', e));
  console.log(`unit: ${res.length - bad} из ${res.length}` + (bad || errs.length ? ' — ЕСТЬ ОШИБКИ' : ' OK'));
  await b.close();
  process.exit(bad || errs.length ? 1 : 0);
})();
