// Перенос персонажа из gmentor/GCS и обратно: русские имена, контейнер расы, атаки черт, контейнеры и обвесы снаряжения.
// Запуск: node tools/tests/gcs2.js [файл.gcs] (нужен сервер на 8765). Без файла — встроенный пример в виде выгрузки gmentor.
const fs = require('fs');
const { chromium } = require('playwright');
const SAMPLE = {
  version: 5,
  total_points: 150,
  profile: { name: 'Проба', tech_level: '8' },
  attributes: [
    { attr_id: 'st', adj: 4 },
    { attr_id: 'dx', adj: 2 },
  ],
  traits: [
    { id: 'tA', name: 'Combat Reflexes', base_points: 15, third_party: { gmentor: { loc: 'Боевые рефлексы' } } },
    {
      id: 'TB',
      name: 'Раса',
      container_type: 'ancestry',
      children: [
        {
          id: 'tC',
          name: 'Damage Resistance',
          points_per_level: 5,
          can_level: true,
          levels: 4,
          features: [
            { type: 'dr_bonus', locations: ['all'], amount: 1, per_level: true },
            { type: 'dr_bonus', locations: ['eye'], amount: -1, per_level: true },
          ],
        },
        {
          id: 'tD',
          name: 'Клыки и когти',
          points_per_level: 8,
          can_level: true,
          levels: 2,
          modifiers: [{ name: 'Ближний бой', cost_adj: '-20%', local_notes: 'Дистанция C,1' }],
          weapons: [
            {
              id: 'Wx',
              damage: { type: 'imp', base: '2d+2' },
              defaults: [
                { type: 'skill', name: 'Brawling' },
                { type: 'dx', modifier: -4 },
              ],
            },
          ],
        },
      ],
    },
  ],
  skills: [
    { id: 'sA', name: 'Brawling', difficulty: 'dx/e', points: 4, third_party: { gmentor: { loc: 'Драка' } } },
    { id: 'sB', name: 'Guns', specialization: '@Gun class@', replacements: { 'Gun class': 'Rifle' }, difficulty: 'dx/e', points: 2 },
    { id: 'sC', name: 'Guns', specialization: '@Gun class@', replacements: { 'Gun class': 'Pistol' }, difficulty: 'dx/e', points: 1 },
    { id: 'sD', name: 'Science!', difficulty: 'iq/w', points: 12 },
    { id: 'sE', name: 'Chemistry', difficulty: 'iq/h', points: 1, defaults: [{ type: 'skill', name: 'Science!' }] },
  ],
  equipment: [
    {
      id: 'EA',
      description: 'Assault Rifle',
      base_value: '990',
      base_weight: '11 lb',
      quantity: 1,
      equipped: true,
      weapons: [
        {
          id: 'WA',
          damage: { type: 'pi', base: '7d' },
          range: '1000/4200',
          defaults: [{ type: 'skill', name: 'Guns', specialization: 'Rifle' }],
        },
      ],
      features: [{ type: 'skill_bonus', selection_type: 'this_weapon', amount: 1 }],
      children: [{ id: 'eB', description: 'Лазерный прицел', base_value: '100', base_weight: '0 lb', tags: ['Оружейные аксессуары'] }],
    },
    {
      id: 'EC',
      description: 'Web Gear',
      base_value: '55',
      base_weight: '2 lb',
      third_party: { gmentor: { loc: 'Разгрузка' } },
      children: [
        {
          id: 'EM',
          description: 'Обойма',
          base_weight: '0.6 lb',
          children: [{ id: 'eP', description: 'Патроны', quantity: 10, base_weight: '0.05 lb' }],
        },
      ],
    },
    {
      id: 'eL',
      description: 'Longbow',
      base_value: '200',
      base_weight: '3 lb',
      weapons: [
        {
          id: 'WL',
          damage: { type: 'imp', st: 'thr', base: '+2' },
          strength: '11†',
          range: 'x15/x20',
          defaults: [{ type: 'skill', name: 'Bow' }],
        },
      ],
    },
    {
      id: 'eX',
      description: 'Crossbow',
      base_value: '150',
      base_weight: '6 lb',
      third_party: { vtt: { bowST: 13 } },
      weapons: [
        {
          id: 'WX',
          damage: { type: 'imp', st: 'thr', base: '+4' },
          strength: '13†',
          range: 'x20/x25',
          defaults: [{ type: 'skill', name: 'Crossbow' }],
        },
      ],
    },
  ],
  other_equipment: [
    { id: 'EZ', description: 'Backpack', base_weight: '10 lb', children: [{ id: 'eS', description: 'Sleeping Bag', base_weight: '7 lb' }] },
  ],
};
(async () => {
  const src = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : SAMPLE;
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const res = await p.evaluate(
    async ([j, sample]) => {
      const out = [],
        eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
      const S = await Sys.get('gurps4');
      await GURPS4.lib(S);
      const c = GURPS4.fromGCS(S, j),
        d = c.data,
        C = GURPS4.calc(d);
      const count = rows => (rows || []).reduce((n, r) => n + 1 + count(r.children), 0),
        leaves = rows => (rows || []).reduce((n, r) => n + (r.children ? leaves(r.children) : 1), 0);
      eq('все черты на месте', d.traits.length, leaves(j.traits));
      eq('все предметы на месте', d.equip.length, count(j.equipment) + count(j.other_equipment));
      const W = GURPS4.weapons(d, C);
      const tw = rows => (rows || []).some(r => (r.weapons || []).length || tw(r.children));
      eq('атаки черт попали в атаки', W.filter(w => w.natural && !/Punch|Kick/.test(w.item)).length > 0, tw(j.traits));
      eq('контейнеры отмечены', d.equip.filter(e => e.box).length > 0, true);
      eq(
        'обвесы привязаны к оружию',
        d.equip.filter(e => e.att).every(e => d.equip.some(x => x.id === e.inside && (x.weapons || []).length)),
        true
      );
      const back = await GURPS4.toGCS(S, c);
      eq('выгрузка: столько же черт', leaves(back.traits), d.traits.length);
      eq('выгрузка: столько же предметов', count(back.equipment) + count(back.other_equipment), d.equip.length);
      eq(
        'выгрузка: контейнер расы',
        back.traits.some(t => t.container_type === 'ancestry'),
        d.traits.some(t => t.tpl === 'race')
      );
      if (sample) {
        eq(
          'русские имена из gmentor',
          [d.traits[0].ru, d.skills[0].ru, d.equip.find(e => e.name === 'Web Gear').ru],
          ['Боевые рефлексы', 'Драка', 'Разгрузка']
        );
        eq('СП черты: 4 на тело, 0 на глаза', [GURPS4.drGcs(d, 'torso', ''), GURPS4.drGcs(d, 'eye', '')], [4, 0]);
        const k = W.find(w => w.item === 'Клыки и когти');
        eq('Клыки и когти: ближний бой C,1 по Драке', k && [k.ranged, k.reach, k.skillName], [false, 'C,1', 'Brawling']);
        const r = W.find(w => w.item === 'Assault Rifle');
        eq('винтовка: Guns (Rifle) + бонус оружия', r && r.skill, GURPS4.skillLevel(d, d.skills[1], C).lvl + 1);
        eq('Science! покрывает Chemistry', d.skills[3].covers, ['Chemistry']);
        eq('Chemistry не ниже Science!', GURPS4.skillLevel(d, d.skills[4], C).lvl, GURPS4.skillLevel(d, d.skills[3], C).lvl);
        eq(
          'патроны в обойме, обойма в разгрузке',
          (() => {
            const P = d.equip.find(e => e.name === 'Патроны'),
              M = d.equip.find(e => e.id === P.inside),
              G = d.equip.find(e => e.id === M.inside);
            return [M.name, G.name, !!M.box, !!G.box];
          })(),
          ['Обойма', 'Web Gear', true, true]
        );
        eq('рюкзак сложен отдельно', d.equip.filter(e => e.stored).length, 2);
        eq('выгрузка: loc обратно', back.traits[0].third_party.gmentor.loc, 'Боевые рефлексы');
        eq(
          'выгрузка: прицел внутри винтовки',
          back.equipment[0].children.map(x => x.description),
          ['Лазерный прицел']
        );
        // Basic Set, с. 20: одежда и доспех по фигуре — +10% (Skinny, Fat, Dwarfism), +20% (Very Fat, Gigantism); щит — без наценки
        const fit = (t, tags) => (GURPS4.fit(S, { traits: [{ name: t }] }, { tags }) || {}).k || 1;
        eq(
          'подгонка по фигуре B20',
          [fit('Gigantism ', ['Body Armor']), fit('Skinny', ['Clothing']), fit('Gigantism', ['Shield']), fit('Overweight', ['Body Armor'])],
          [1.2, 1.1, 1, 1]
        );
        // правки в приложении доходят до выгрузки, а нетронутое остается как в файле
        const c2 = JSON.parse(JSON.stringify(c)),
          d2 = c2.data;
        d2.skills[0].points = 8;
        d2.skills[0].ru = 'Драка (правка)';
        const dr = d2.traits.find(t => t.name === 'Damage Resistance');
        dr.levels = 6;
        const kl = d2.traits.find(t => t.name === 'Клыки и когти');
        kl.mods[0].on = false;
        const gear = d2.equip.find(e => e.name === 'Web Gear'),
          sb = d2.equip.find(e => e.name === 'Sleeping Bag');
        sb.inside = gear.id;
        delete sb.stored;
        sb.equipped = true;
        d2.equip = d2.equip.filter(e => e.name !== 'Лазерный прицел');
        const bk = await GURPS4.toGCS(S, c2);
        const find = (rows, f) => {
          for (const r of rows || []) {
            if (f(r)) return r;
            const x = find(r.children, f);
            if (x) return x;
          }
        };
        eq('правка: очки и русское имя навыка', [bk.skills[0].points, bk.skills[0].third_party.gmentor.loc], [8, 'Драка (правка)']);
        eq('правка: уровень черты', find(bk.traits, t => t.name === 'Damage Resistance').levels, 6);
        eq('правка: модификатор выключен', find(bk.traits, t => t.name === 'Клыки и когти').modifiers[0].disabled, true);
        eq(
          'правка: спальник переложен в разгрузку',
          find(bk.equipment, e => e.description === 'Web Gear').children.map(x => x.description),
          ['Обойма', 'Sleeping Bag']
        );
        eq('правка: прицел снят', find(bk.equipment, e => e.description === 'Assault Rifle').children, undefined);
        eq('нетронутое: уровни черты в файле', find(back.traits, t => t.name === 'Damage Resistance').levels, 4);
        // СЛ лука и арбалета (Basic Set, с. 270): поле strength оружия GCS и third_party.vtt.bowST предмета
        const lb = d.equip.find(e => e.name === 'Longbow'),
          xb = d.equip.find(e => e.name === 'Crossbow');
        eq('СЛ лука: без отметки приложения — СЛ стрелка, с отметкой — 13', [lb.bowST, xb.bowST], [undefined, 13]);
        const lbOut = find(back.equipment, e => e.description === 'Longbow'),
          xbOut = find(back.equipment, e => e.description === 'Crossbow');
        eq('СЛ лука: нетронутый лук уходит как был', [lbOut.weapons[0].strength, lbOut.third_party], ['11†', undefined]);
        eq('СЛ лука: арбалет СЛ 13 — strength 13† и bowST 13', [xbOut.weapons[0].strength, xbOut.third_party.vtt.bowST], ['13†', 13]);
        const c3 = JSON.parse(JSON.stringify(c)),
          d3 = c3.data;
        d3.equip.find(e => e.name === 'Longbow').bowST = 12;
        delete d3.equip.find(e => e.name === 'Crossbow').bowST;
        const b3 = await GURPS4.toGCS(S, c3),
          lb3 = find(b3.equipment, e => e.description === 'Longbow'),
          xb3 = find(b3.equipment, e => e.description === 'Crossbow');
        eq('СЛ лука 12 в приложении: strength 12†, bowST 12', [lb3.weapons[0].strength, lb3.third_party.vtt.bowST], ['12†', 12]);
        eq('СЛ арбалета снята: отметки приложения нет', xb3.third_party, undefined);
        const c4 = GURPS4.fromGCS(S, JSON.parse(JSON.stringify(b3)));
        eq('СЛ лука переживает «файл → приложение»', c4.data.equip.find(e => e.name === 'Longbow').bowST, 12);
        const W4 = GURPS4.weapons(c4.data, GURPS4.calc(c4.data)).find(w => w.item === 'Longbow');
        eq('урон лука от СЛ 12, а не от СЛ стрелка 14: thr 1d−1 +2 → 1d+1', W4 && W4.damage, '1d+1 imp');
        // группа черты (аудит 4): контейнер GCS → t.group на листе → контейнер в выгрузке; прежнее t.grp переносится
        const gj = {
          version: 5,
          total_points: 100,
          profile: { name: 'Группы' },
          traits: [{ id: 'TG', name: 'Боевое', children: [{ id: 'tG', name: 'Combat Reflexes', base_points: 15 }] }],
        };
        const cg = GURPS4.fromGCS(S, gj),
          tg = cg.data.traits.find(t => t.name === 'Combat Reflexes' || t.en === 'Combat Reflexes');
        eq('группа черты из контейнера GCS — в group', [tg && tg.group, tg && 'grp' in tg], ['Боевое', false]);
        tg.group = 'Свое';
        const bg = await GURPS4.toGCS(S, cg);
        eq('группа черты с листа — контейнер в выгрузке GCS', (bg.traits.find(t => t.children) || {}).name, 'Свое');
        const og = { traits: [{ id: 'x', name: 'Fit', base_points: 5, grp: 'Старое' }], skills: [], attrs: {} };
        GURPS4.calc(Object.assign(GURPS4.blank(S), og));
        eq('прежнее t.grp у черты переходит в group', [og.traits[0].group, 'grp' in og.traits[0]], ['Старое', false]);
      }
      out.push({ name: 'атаки: ' + W.map(w => `${w.item} ${w.usage || ''} ${w.skill} ${w.damage}`).join('; '), ok: true });
      return out;
    },
    [src, !process.argv[2]]
  );
  let bad = 0;
  for (const r of res) {
    if (!r.ok) bad++;
    console.log(
      (r.ok ? 'OK   ' : 'FAIL ') +
        r.name +
        (r.ok ? '' : `\n     получено ${JSON.stringify(r.got)}\n     ожидалось ${JSON.stringify(r.want)}`)
    );
  }
  if (errs.length) console.log('Ошибки страницы:', errs);
  await b.close();
  console.log(bad || errs.length ? `ПРОВАЛ: ${bad}` : `Все ${res.length} проверок прошли`);
  process.exit(bad || errs.length ? 1 : 0);
})();
