// Обмен с gmentor в его XML («Файл ментора»): импорт → расчеты → выгрузка → повторный импорт.
// Запуск: node tools/tests/gmx1.js [файл.xml] (нужен сервер на 8765). Без файла — встроенный пример в виде XML gmentor.
// Числа в примере сверены с тем, как gmentor показывает такую запись.
const fs = require('fs');
const { chromium } = require('playwright');
const SAMPLE = `<!--?xml version="1.0" encoding="UTF8" ?-->
<character version="2">
<created_date>13.07.2026 20:10</created_date><modified_date>27.11.2026 13:30</modified_date>
<profile><name>Проба</name><tech_level>10</tech_level><age>22</age><eyes>зеленые</eyes><height>215</height><weight>135</weight><gender>М</gender><race>Зверолюд </race><sm>1</sm><notes></notes><portrait></portrait></profile>
<hp>4</hp><fp>0</fp><total_points>150</total_points><earn_points>110</earn_points>
<disadvantages_threshold>-75</disadvantages_threshold><quirks_threshold>-5</quirks_threshold>
<st>16</st><dx>12</dx><iq>11</iq><ht>14</ht><will>0</will><perception>0</perception><speed>0</speed><move>0</move>
<hp_lost total=""></hp_lost><fp_lost total=""></fp_lost><condition_list></condition_list>
<advantage_list>
<advantage version="2"><name>Combat Reflexes</name><name-loc>Боевые рефлексы</name-loc><description-loc>Описание из библиотеки.</description-loc><type>Mental</type><base_points>15</base_points><reference>B43</reference><categories><category>Advantage</category></categories>
<skill_bonus><name compare="starts with">fast-draw</name><specialization compare="is anything"></specialization><amount>1</amount></skill_bonus>
<attribute_bonus><attribute>dodge</attribute><amount>1</amount></attribute_bonus>
<prereq_list all="yes"><advantage_prereq has="no"><name compare="is">Enhanced Time Sense</name></advantage_prereq></prereq_list></advantage>
<advantage version="2"><name>Loner</name><name-loc>Одиночка</name-loc><base_points>-5</base_points><cr adj="reaction penalty">12</cr><reference>B142</reference></advantage>
<advantage version="2"><name>Appearance</name><name-loc>Внешность</name-loc>
<modifier version="1" enabled="no" radiogroup="1"><name>Средняя (Average)</name><cost type="points">0</cost><affects>total</affects></modifier>
<modifier version="1" enabled="yes" radiogroup="1"><name>Привлекательная (Attractive)</name><cost type="points">4</cost><affects>total</affects><attribute_bonus><attribute>reaction</attribute><amount>1</amount></attribute_bonus></modifier>
<reference>B21</reference></advantage>
<advantage_container type="race" open="yes"><name>Зверолюд</name>
<advantage version="2"><name>Damage Resistance</name><name-loc>Сопротивление вреду</name-loc><points_per_level>5</points_per_level><levels>4</levels>
<dr_bonus><location>full body except eyes</location><amount level_mod="yes">1</amount></dr_bonus>
<modifier version="1" enabled="yes"><name>Прочная кожа (Tough Skin)</name><cost type="percentage">-40</cost><affects>total</affects></modifier><reference>B47</reference></advantage>
<advantage version="2"><name>Клыки и когти</name><name-loc>Клыки и когти</name-loc><points_per_level>8</points_per_level><levels>2</levels>
<ranged_weapon><damage level_mod="yes">1d imp</damage><accuracy>3</accuracy><range>10/100</range><rate_of_fire>1</rate_of_fire><recoil>1</recoil>
<default><type>Skill</type><name>Brawling</name><modifier>0</modifier></default><default><type>DX</type><modifier>-4</modifier></default></ranged_weapon>
<modifier version="1" enabled="yes"><name>+2 к кубам повреждений</name><cost type="points">4.8</cost><affects>total</affects><equipment_modifier><damage type="damage value">2</damage></equipment_modifier></modifier>
<modifier version="1" enabled="yes"><name>Ближний бой</name><notes>Дистанция C,1</notes><cost type="percentage">-20</cost><affects>total</affects>
<equipment_modifier><reach type="create">C,1</reach><accuracy type="override"></accuracy><range type="override"></range><rate_of_fire type="override"></rate_of_fire><recoil type="override"></recoil></equipment_modifier></modifier>
<reference>B61</reference></advantage>
</advantage_container>
</advantage_list>
<skill_list>
<skill version="2"><name>Brawling</name><name-loc>Драка</name-loc><difficulty>DX/E</difficulty><points>20</points><reference>B182</reference></skill>
<skill version="2"><name>Guns</name><name-loc>Огнестрельное оружие/ТУ (Винтовки)</name-loc><specialization>Rifle</specialization><tech_level></tech_level><difficulty>DX/E</difficulty><points>2</points><reference>B198</reference>
<default><type>DX</type><modifier>-4</modifier></default></skill>
<skill version="2"><name>Navigation</name><name-loc>Навигация/ТУ (Land)</name-loc><specialization>Land</specialization><difficulty>IQ/A</difficulty><points>2</points><reference>B211</reference></skill>
<skill version="2"><name>Наука!</name><name-loc>Наука!</name-loc><difficulty>IQ/W</difficulty><points>12</points><categories><category>Wildcard</category></categories></skill>
</skill_list>
<spell_list></spell_list>
<equipment_list size="0">
<equipment_container version="3" open="no" state="equipped"><description>Разгрузка</description><value>55</value><weight>2</weight><reference>B289</reference>
<equipment version="3" state="equipped"><quantity>1</quantity><description>Компас</description><value>50</value><weight>0.144</weight>
<skill_bonus><name compare="starts with">navigation</name><specialization compare="is anything"></specialization><amount>1</amount></skill_bonus></equipment>
<equipment version="3" state="equipped"><quantity>1</quantity><description>Противогаз</description><value>100</value><weight>4</weight><dr_bonus><location>face</location><amount>2</amount></dr_bonus></equipment>
<equipment_container version="3" open="yes" state="equipped"><description>Обойма</description><value>0</value><weight>0.6</weight>
<equipment state="equipped"><quantity>21</quantity><equipment_modifier ammunition="yes"></equipment_modifier><description>Патроны 7.62mm</description><value>1.7</value><weight>0.054</weight></equipment></equipment_container>
</equipment_container>
<equipment_container open="no" state="undefined"><description>Автомат 7.62мм</description><value>990</value><weight>11</weight>
<ranged_weapon><damage>7d pi</damage><strength>11†</strength><accuracy>5</accuracy><range>1000/4200</range><rate_of_fire>11</rate_of_fire><shots>20+1(3)</shots><bulk>-5</bulk><recoil>3</recoil><ammo>7.62mm</ammo>
<default><type>DX</type><modifier>-4</modifier></default><default><type>Skill</type><name>Guns</name><specialization>Rifle</specialization><modifier>0</modifier></default></ranged_weapon>
<equipment version="3"><description>Лазерный прицел</description><value>100</value><weight></weight><quantity>1</quantity><equipment_modifier><skill_level type="add">+1</skill_level><desc type="create">Л. прицел</desc></equipment_modifier>
<categories><category>Модификатор оружия</category></categories></equipment></equipment_container>
<equipment version="3" state="equipped"><description>Пулезащитный бронекостюм</description><value>1100</value><weight>6</weight><quantity>1</quantity>
<dr_bonus><location>torso</location><amount>12</amount><damage-type>cr</damage-type><damage-type>imp</damage-type><damage-type>burn</damage-type></dr_bonus>
<dr_bonus><location>torso</location><amount>24</amount><damage-type>pi</damage-type><damage-type>cut</damage-type></dr_bonus></equipment>
<equipment_container version="3" open="no" state="not carried"><description>Рюкзак, Каркасный</description><value>100</value><weight>10</weight>
<equipment version="3" state="not carried"><quantity>1</quantity><description>Спальный Мешок</description><value>25</value><weight>7</weight></equipment></equipment_container>
</equipment_list>
<notes></notes>
<history><event><date>1</date><value>x</value></event></history>
</character>`;
(async () => {
  const src = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : SAMPLE;
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const res = await p.evaluate(
    async ([x, sample]) => {
      const out = [],
        eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want }),
        info = name => out.push({ name, ok: true });
      const S = await Sys.get('gurps4');
      await GURPS4.lib(S);
      const c = JSON.parse(JSON.stringify(GURPS4.fromGMX(S, x))),
        d = c.data,
        C = GURPS4.calc(d);
      const doc = new DOMParser().parseFromString(x, 'text/html');
      const n = sel => doc.querySelectorAll(sel).length;
      eq('все черты', d.traits.length, n('advantage_list advantage'));
      eq('все навыки и техники', d.skills.length, n('skill_list skill, skill_list technique'));
      eq('все предметы', d.equip.length, n('equipment_list equipment, equipment_list equipment_container'));
      const W = GURPS4.weapons(d, C);
      const lvl = nm => {
        const s = d.skills.find(s => s.name === nm || s.ru === nm);
        return s ? GURPS4.skillLevel(d, s, C).lvl : null;
      };
      // выгрузка и повторный разбор: то же самое
      const xml = GURPS4.toGMX(S, c);
      const c2 = JSON.parse(JSON.stringify(GURPS4.fromGMX(S, xml))),
        d2 = c2.data,
        C2 = GURPS4.calc(d2);
      const sig = (dd, CC) => ({
        attrs: dd.attrs,
        total: dd.total,
        pts: CC.pts.left,
        traits: dd.traits.map(t => [t.name, t.ru || '', GURPS4.traitCost(t), !!t.tpl]),
        skills: dd.skills.map(s => [s.name, s.specialization || '', s.points, GURPS4.skillLevel(dd, s, CC).lvl]),
        equip: dd.equip.map(e => [e.name, e.qty, !!e.stored, !!e.att, !!e.box, (dd.equip.find(y => y.id === e.inside) || {}).name || '']),
        weapons: GURPS4.weapons(dd, CC).map(w => [w.item, w.skill, w.damage, w.reach || '']),
        dr: ['torso', 'face', 'eye', 'skull'].map(l => GURPS4.drGcs(dd, l, '')),
      });
      eq('выгрузка → импорт: персонаж тот же', sig(d2, C2), sig(d, C));
      eq(
        'выгрузка: история правок и описания не потеряны',
        [xml.includes('<description-loc>'), /<history>/.test(xml)],
        [/description-loc/.test(x), /<history>/.test(x)]
      );
      eq('выгрузка: группы переключателей модификаторов', (xml.match(/radiogroup=/g) || []).length, (x.match(/radiogroup=/g) || []).length);
      if (sample) {
        eq('русские имена', [d.traits[0].ru, d.skills[0].ru], ['Боевые рефлексы', 'Драка']);
        eq('раса', [d.raceName, d.traits.filter(t => t.tpl === 'race').length], ['Зверолюд', 2]);
        eq('атрибуты и очки', [C.st, C.hp, d.total, C.pts.left === undefined], [16, 20, 260, false]);
        eq(
          'СП: торс 4 (против pi и cut 28), лицо 6, глаза 0',
          [GURPS4.drGcs(d, 'torso', ''), GURPS4.drGcs(d, 'torso', 'pi'), GURPS4.drGcs(d, 'face', ''), GURPS4.drGcs(d, 'eye', '')],
          [4, 28, 6, 0]
        );
        const k = W.find(w => w.item === 'Клыки и когти');
        eq('Клыки и когти: 2d+2 imp, C,1, ближний бой, по Драке', k && [k.damage, k.reach, k.ranged, k.skill], [
          '2d+2 imp',
          'C,1',
          false,
          18,
        ]);
        const r = W.find(w => w.item === 'Автомат 7.62мм');
        eq('автомат: Огнестрельное (Винтовки) 13 + прицел 1 = 14', r && r.skill, 14);
        eq('Навигация с компасом 12, Наука! 10', [lvl('Navigation'), lvl('Наука!')], [12, 10]);
        eq(
          'черты: Одиночка с самоконтролем 12 и пометкой, Внешность 4',
          [GURPS4.traitCost(d.traits[1]), d.traits[1].cr, GURPS4.traitCost(d.traits[2])],
          [-5, 12, 4]
        );
        eq(
          'снаряжение: прицел — обвес, патроны в обойме, обойма в разгрузке, рюкзак отдельно',
          [
            d.equip.find(e => e.name === 'Лазерный прицел').att,
            sig(d, C).equip.find(e => e[0] === 'Патроны 7.62mm')[5],
            sig(d, C).equip.find(e => e[0] === 'Обойма')[5],
            d.equip.find(e => /Рюкзак/.test(e.name)).stored,
          ],
          [true, 'Обойма', 'Разгрузка', true]
        );
        eq(
          'выгрузка: отметки state',
          ['state="not carried"', 'state="equipped"'].map(s => xml.includes(s)),
          [true, true]
        );
        eq(
          'выгрузка: СП «full body except eyes» за уровень',
          /full body except eyes<\/location><amount level_mod="yes">1</.test(xml),
          true
        );
        // правка в приложении доходит до XML
        d.skills[0].points = 24;
        d.traits[2].mods[0].on = true;
        d.traits[2].mods[1].on = false;
        const x3 = GURPS4.toGMX(S, c),
          d3 = GURPS4.fromGMX(S, x3).data;
        eq(
          'правка: очки навыка и выбор в группе модификаторов',
          [d3.skills[0].points, d3.traits[2].mods.map(m => m.on)],
          [24, [true, false]]
        );
        // группа черты (аудит 4): t.group уходит контейнером и возвращается в group
        d.traits[0].group = 'Боевое';
        const x4 = GURPS4.toGMX(S, c),
          d4 = GURPS4.fromGMX(S, x4).data;
        eq(
          'группа черты: выгрузка в GMentor и обратно',
          [/<advantage_container[^>]*>\s*<name>Боевое</.test(x4), (d4.traits.find(t => t.group === 'Боевое') || {}).group],
          [true, 'Боевое']
        );
      }
      info('атаки: ' + W.map(w => `${w.item} ${w.usage || ''} ${w.skill} ${w.damage} ${w.reach || ''}`).join('; '));
      info('навыки: ' + d.skills.map(s => `${s.ru || s.name} ${GURPS4.skillLevel(d, s, C).lvl}`).join(', '));
      info(
        `очки: всего ${d.total}, осталось ${C.pts.left}; СП торс ${GURPS4.drGcs(d, 'torso', '')}, руки ${GURPS4.drGcs(d, 'hand', '')}, ступни ${GURPS4.drGcs(d, 'foot', '')}`
      );
      window.__xml = xml;
      return out;
    },
    [src, !process.argv[2]]
  );
  if (process.argv[3]) fs.writeFileSync(process.argv[3], await p.evaluate(() => window.__xml));
  let bad = 0;
  for (const r of res) {
    if (!r.ok) bad++;
    console.log(
      (r.ok ? 'OK   ' : 'FAIL ') +
        r.name +
        (r.ok ? '' : `\n     получено ${JSON.stringify(r.got).slice(0, 900)}\n     ожидалось ${JSON.stringify(r.want).slice(0, 900)}`)
    );
  }
  if (errs.length) console.log('Ошибки страницы:', errs);
  await b.close();
  console.log(bad || errs.length ? `ПРОВАЛ: ${bad}` : `Все ${res.length} проверок прошли`);
  process.exit(bad || errs.length ? 1 : 0);
})();
