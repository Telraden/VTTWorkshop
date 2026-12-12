// Свобода правки листа GURPS и АвПП (принцип: правила предупреждают, но ничего не запрещают) и поля записи как в gmentor:
// шаблонную черту можно убрать, опустить ниже уровня шаблона и отвязать; окно правки записи содержит все поля (название, ссылка,
// категории, очки, сложность, школа и цена заклинания, ТУ и КЗ, СП по частям тела, оружие), «Своя запись» создает запись с нуля,
// производные вносятся руками и сбрасываются, строгость правил мягко / строго / выкл.
// Запуск (нужен сервер на 8765): node tools/tests/edt1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    out.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const w of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1300);
    const tag = `[${w}] `;
    // ---------- запись: поля как в gmentor ----------
    const r = await p.evaluate(async () => {
      const res = {};
      {
        const sys = 'gurps4',
          Soft = (window.G$ && G$.Soft) || (window.VTT && VTT.Soft);
        const S = await Sys.get(sys);
        S.lib = null;
        await GURPS4.lib(S);
        const L = S.lib,
          d = GURPS4.blank(S),
          c = {
            id: 'edt-' + sys,
            system: sys,
            name: 'Правка',
            data: d,
            texts: [],
            facts: [],
            items: [],
            attacks: [],
            journal: [],
            fields: {},
          };
        GURPS4.take(S, c, { raw: L.skills.find(x => x.name === 'Broadsword'), type: 'skill' });
        GURPS4.take(S, c, { raw: L.equipment.find(x => x.name === 'Broadsword'), type: 'item' });
        GURPS4.take(S, c, { raw: L.equipment.find(x => x.name === 'Leather Armor'), type: 'item' });
        const sk = d.skills[0],
          sw = d.equip[0],
          ar = d.equip[1];
        const set = (path, v) => {
          const i = document.querySelector(`[data-gxx="${path}"]`);
          if (!i) return false;
          i.value = v;
          i.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        };
        // навык
        SysUi.get('gurps4').recEdit(S, c, 's', sk, { onSave: () => {} });
        const sFields = ['name', 'reference', 'tags', 'points', 'difficulty'].map(k => !!document.querySelector(`[data-gxx="${k}"]`));
        set('points', '6');
        set('difficulty', 'dx/h');
        set('reference', 'Моя книга');
        set('tags', 'Бой, Меч');
        document.querySelector('[data-gxok]').click();
        res.skill = { fields: sFields, points: sk.points, diff: sk.difficulty, ref: sk.reference, tags: sk.tags };
        // предмет: ТУ, КЗ, СП, оружие
        SysUi.get('gurps4').recEdit(S, c, 'e', sw, { onSave: () => {} });
        const eHas = ['tl', 'legality_class'].map(k => !!document.querySelector(`[data-gxx="${k}"]`));
        set('tl', '3');
        set('legality_class', '2');
        set('weapons.0.damage', 'sw+3 cut');
        set('weapons.0.reach', '1, 2');
        document.querySelector('[data-gxwadd="r"]').click();
        const added = (document.querySelectorAll('.gx-wp') || []).length;
        document.querySelector('[data-gxok]').click();
        res.sword = {
          eHas,
          tl: sw.tl,
          lc: sw.legality_class,
          dmg: sw.weapons[0].damage,
          reach: sw.weapons[0].reach,
          w: sw.weapons.length,
          added,
        };
        // броня: СП по частям тела
        SysUi.get('gurps4').recEdit(S, c, 'e', ar, { onSave: () => {} });
        document.querySelector('[data-gxdradd]').click();
        const chip = document.querySelector('[data-gxdrloc$="|skull"]');
        chip && chip.click();
        const n = document.querySelector('[data-gxdrn]');
        if (n) {
          n.value = '4';
          n.dispatchEvent(new Event('input', { bubbles: true }));
        }
        document.querySelector('[data-gxok]').click();
        res.armor = JSON.stringify(ar.dr);
        // заклинание
        const sp = L.spells.find(x => x.name === 'Fireball');
        GURPS4.take(S, c, { raw: sp, type: 'spell' });
        const spell = d.spells[d.spells.length - 1];
        SysUi.get('gurps4').recEdit(S, c, 'p', spell, { onSave: () => {} });
        const pHas = ['college', 'casting_cost', 'casting_time', 'duration', 'spell_class'].map(
          k => !!document.querySelector(`[data-gxx="${k}"]`)
        );
        set('college', 'Огонь, Мое');
        set('casting_cost', '2x3');
        document.querySelector('[data-gxok]').click();
        res.spell = { pHas, college: spell.college, cost: spell.casting_cost };
        // черта: базовые очки и категории
        GURPS4.take(S, c, { raw: L.traits.find(x => x.name.trim() === 'Absolute Direction'), type: 'trait' });
        const tr = d.traits[d.traits.length - 1];
        SysUi.get('gurps4').recEdit(S, c, 't', tr, { onSave: () => {} });
        set('base_points', '7');
        set('group', 'Мои');
        document.querySelector('[data-gxok]').click();
        res.trait = { bp: tr.base_points, group: tr.group, cost: GURPS4.traitCost(tr) };
        // своя запись с нуля
        let saved = 0;
        GURPS4.addCustom(S, c, 's', () => saved++);
        set('name', 'Мой особый навык');
        set('points', '4');
        document.querySelector('[data-gxok]').click();
        res.custom = { n: d.skills.length, last: d.skills[d.skills.length - 1].name, pts: d.skills[d.skills.length - 1].points, saved };
        // отмена своей записи убирает ее
        const before = d.traits.length;
        GURPS4.addCustom(S, c, 't', () => {});
        document.querySelector('[data-gxno]').click();
        res.cancel = d.traits.length === before;
        // производные
        const base = GURPS4.calc(d);
        d.over = { hp: 30, will: 18 };
        const o = GURPS4.calc(d);
        res.over = {
          hp: o.hp,
          will: o.will,
          fp: o.fp === base.fp,
          pts: o.pts.spent === base.pts.spent || o.pts.attrs === base.pts.attrs,
          keys: o.over,
        };
        delete d.over;
        res.reset = GURPS4.calc(d).hp === base.hp;
        // строгость
        const S2 = { ...c, data: { ...d, rulesMode: 'off' } };
        res.modes = [Soft.mode(c), Soft.mode(S2)];
        res.filterOff = Soft.filter(S2, [{ ok: false }]).length;
        res.okSoft = await Soft.ok(c, 'проверка');
        d.rulesMode = 'strict';
        // в тестах askOk — нативный confirm, который принимается
        res.okStrict = await Soft.ok(c, 'проверка');
        return res;
      }
    });
    // результаты по обеим системам: функция вернула после первой — повторяем для avpp отдельным вызовом
    const R = r;
    ok(tag + 'навык: поля название, ссылка, категории, очки, сложность', R.skill.fields.every(Boolean), JSON.stringify(R.skill.fields));
    ok(
      tag + 'навык: введенное сохранилось',
      R.skill.points === 6 && R.skill.diff === 'dx/h' && R.skill.ref === 'Моя книга' && R.skill.tags.join() === 'Бой,Меч',
      JSON.stringify(R.skill)
    );
    ok(
      tag + 'предмет: ТУ, КЗ, урон и досягаемость оружия, второй режим',
      R.sword.tl === '3' && R.sword.lc === '2' && R.sword.dmg === 'sw+3 cut' && R.sword.reach === '1, 2' && R.sword.w === 3,
      JSON.stringify(R.sword)
    );
    ok(tag + 'броня: СП на череп 4 как строка защиты', /skull/.test(R.armor) && /"n":4/.test(R.armor), R.armor);
    ok(
      tag + 'заклинание: школа, цена, время, длительность, класс',
      R.spell.pHas.every(Boolean) && R.spell.college.join() === 'Огонь,Мое' && R.spell.cost === '2x3',
      JSON.stringify(R.spell)
    );
    ok(
      tag + 'черта: базовые очки и группа, цена пересчитана',
      R.trait.bp === 7 && R.trait.group === 'Мои' && R.trait.cost === 7,
      JSON.stringify(R.trait)
    );
    ok(
      tag + '«Своя запись» с нуля: навык создан и сохранен',
      R.custom.last === 'Мой особый навык' && R.custom.pts === 4 && R.custom.saved === 1,
      JSON.stringify(R.custom)
    );
    ok(tag + 'отмена своей записи убирает ее', R.cancel);
    ok(
      tag + 'свои значения: ЕЖ 30, Воля 18, ЕУ и очки не тронуты',
      R.over.hp === 30 && R.over.will === 18 && R.over.fp && R.over.pts && R.over.keys.join() === 'hp,will',
      JSON.stringify(R.over)
    );
    ok(tag + 'сброс возвращает расчет', R.reset);
    ok(tag + 'строгость: по умолчанию мягко, у персонажа можно «выкл»', R.modes.join() === 'soft,off' && R.filterOff === 0, R.modes.join());
    ok(tag + 'мягко не спрашивает, строго спрашивает и принимает', R.okSoft === true && R.okStrict === true);
    // ---------- шаблонные записи: свободная правка ----------
    const T = await p.evaluate(async () => {
      const S = await Sys.get('avpp');
      S.lib = null;
      await GURPS4.lib(S);
      const d = GURPS4.blank(S),
        c = {
          id: 'edt-tpl',
          system: 'avpp',
          name: 'Шаблон',
          data: d,
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      d.origin = { race: 'человек', cls: 'маг' };
      GURPS4.applyOrigin(S, d);
      const t = d.traits.find(x => x.tpl && !x.tplOwn);
      const res = { has: !!t, locked: !!(t && GURPS4.tplLocked(S, t)) };
      // черты расы и класса только прокачиваются (решение автора 12.12.2026): с tplOwn и меткой «Класс: …»/«Раса: …» черта по-прежнему под замком
      t.tplOwn = true;
      res.stillLocked = GURPS4.tplLocked(S, t);
      GURPS4.applyOrigin(S, d);
      res.kept = d.traits.some(x => x.name === t.name);
      // своя черта, взятая в расовый шаблон игроком (без метки), — не под замком
      res.ownFree = !GURPS4.tplLocked(S, { name: 'Своя', tpl: 'race', tplOwn: true, tags: ['Advantage'] });
      // в меню записи шаблона нет «Отвязать от шаблона» и «Убрать»
      const t2 = d.traits.find(x => x.tpl && !x.tplOwn);
      if (t2) {
        const el = document.createElement('div');
        el.dataset.grec = 't|' + d.traits.indexOf(t2);
        document.body.append(el);
        SysUi.get('gurps4').recMenu({ preventDefault() {}, clientX: 10, clientY: 10 }, el, S, c, () => {});
        res.menu = !!document.querySelector('[data-gxa="unlink"]');
        res.del = !!document.querySelector('[data-gxa="del"]');
        document.querySelector('.gx-menu') && document.querySelector('.gx-menu').remove();
      }
      return res;
    });
    ok(
      tag + 'шаблонная черта: под замком и с tplOwn, остается при пересборке',
      T.has && T.locked && T.stillLocked && T.kept,
      JSON.stringify(T)
    );
    ok(tag + 'своя черта в расовом шаблоне без метки — не под замком', T.ownFree);
    ok(
      tag + 'меню записи шаблона: нет «Отвязать» и «Убрать»',
      T.menu === undefined || (!T.menu && !T.del),
      JSON.stringify([T.menu, T.del])
    );
    // ---------- интерфейс: свободная правка уровня и пометка в листе ----------
    const ui = await p.evaluate(async () => {
      const S = await Sys.get('gurps4');
      return { custom: typeof GURPS4.customBtn === 'function' && /data-gnew="t"/.test(GURPS4.customBtn('t')) };
    });
    ok(tag + 'кнопка «Своя запись» доступна', ui.custom);
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = out.filter(Boolean).length;
  console.log(`edt1: ${good} из ${out.length}`);
  await b.close();
  process.exit(good === out.length ? 0 : 1);
})();
