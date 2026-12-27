// GURPS и АвПП: СП и карточка вещи (gurps-dr.js, замечания автора 27.12.2026): таблица «что дает» в окне части тела, СП, ТУ и вес
// в карточке и в окне покупки, версии брони по ТУ до ТУ12, прежние записи СП; личные данные в строку; одинаковые магазины «×3».
// Запуск (нужен сервер на 8765): node tools/tests/drv1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  for (const [w, sys] of [
    [1440, 'gurps4'],
    [390, 'gurps4'],
    [1440, 'avpp'],
  ]) {
    const T = `${w} ${sys}:`,
      p = await b.newPage({ viewport: { width: w, height: 1000 } }),
      W = (ms = 500) => p.waitForTimeout(ms);
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await W(1500);
    await p.evaluate(async sys => {
      const S = await VTT.Sys.get(sys);
      await VTT.GURPS4.lib(S);
      const LE = await (await fetch('systems/gurps4/lib/equipment.json')).json(),
        g = (n, tl, o) => ({ ...structuredClone(LE.find(e => e.name === n && (!tl || e.tl === tl))), qty: 1, equipped: true, ...o }),
        clip = (id, cur, inside = '') => ({
          id,
          name: 'Обойма Автомат 7.62mm',
          qty: 1,
          weight: '1 lb',
          equipped: true,
          inside,
          mag: { cap: 21, cur, wpn: 'gun' },
        });
      const d = VTT.GURPS4.blank(S);
      d.money = 5000;
      d.equip = [
        g('Ballistic Gloves', '12', { id: 'gl', worn: true }),
        g('Leather Gloves', '', { id: 'lg', worn: true }),
        // вещь, взятая из библиотеки до исправления: одно число против всего
        { id: 'old', name: 'Ballistic Vest', tl: '11', qty: 1, equipped: true, worn: true, dr: [{ loc: ['torso', 'vitals'], n: 24 }] },
        { id: 'bx', name: 'Разгрузка', box: true, qty: 1, equipped: true },
        clip('c1', 15),
        ...['c2', 'c3', 'c4'].map(x => clip(x, 21, 'bx')),
        clip('c5', 9, 'bx'),
        {
          id: 'gun',
          name: 'Автомат 7.62мм',
          qty: 1,
          weight: '9 lb',
          equipped: true,
          worn: true,
          loaded: 'c1',
          weapons: [{ ranged: true, damage: '7d pi', shots: '20+1(3)', rate_of_fire: '10', defaults: [{ type: 'dx' }] }],
        },
      ];
      const c = { id: 'drv', name: 'СП', system: sys, view: 'witcher', data: d, fields: {} };
      for (const k of ['texts', 'items', 'attacks', 'journal']) c[k] = [];
      c.facts = [
        ['Возраст', '22'],
        ['Рост', '215 см'],
        ['Вес', '135 кг'],
        ['Волосы', 'Длинные волосы и борода'],
        ['Ведущая рука', 'обе'],
      ].map(([k, v]) => ({ k, v }));
      await api.charSave(c);
      Object.assign(VTT.state, { char: c, charId: c.id, sys: S, view: 'char' });
      VTT.go('char');
    }, sys);
    await W(1500);
    const tab = async re => {
      const id = await p.$$eval('.wv-nav .wv-tab', (B, re) => B.find(x => new RegExp(re).test(x.textContent)).dataset.ptab, re);
      await p.click(`.wv-nav .wv-tab[data-ptab="${id}"]`);
      await W();
    };
    // личные данные: подпись и значение не рвутся посреди слова
    await tab('Карточка');
    const facts = await p.$$eval('.g-id .fact > b', B =>
      B.map(x => [x.textContent, x.getClientRects().length, x.scrollWidth <= x.clientWidth + 1, x.offsetHeight])
    );
    ok(`${T} личные данные: подписи одной строкой`, facts.length >= 5 && facts.every(f => f[2] && f[3] < 30), JSON.stringify(facts));
    // магазины
    await tab('^\\s*Бой');
    const opts = await p.$$eval('.am-in select option', O => O.map(o => o.textContent.trim()));
    ok(
      `${T} три одинаковых магазина — одной строкой «×3» с местом`,
      opts.filter(x => /21\/21 ×3 · Разгрузка/.test(x)).length === 1,
      opts.join(' | ')
    );
    // часть тела
    await tab('Инвентарь');
    await p.locator('[data-wvlimb]').filter({ hasText: 'Кисти' }).first().click();
    await W(400);
    const t = (await p.innerText('.wv-lpop')).replace(/\s+/g, ' ');
    ok(`${T} кисти: обычное СП 8, против реж. и пробив. 26`, /Обычное СП 8 против: реж\., пробив\. 26/.test(t), t.slice(0, 300));
    ok(`${T} кисти: таблица источников с суммой`, /Баллистические перчатки 6 24 Кожаные перчатки 2 2 Всего 8 26/.test(t), t.slice(0, 300));
    const same = await p.evaluate(() => {
      const G = VTT.GURPS4,
        D = VTT.state.char.data;
      return [G.drGcs(D, 'hand', ''), G.drGcs(D, 'hand', 'pi'), G.drGcs(D, 'torso', ''), G.drGcs(D, 'torso', 'cut')].join();
    });
    ok(`${T} числа — из расчета; прежний жилет ТУ11 считается по книге: 6, против реж. 24`, same === '8,26,6,24', same);
    const over = await p.$$eval('.wv-lpop .dr-tw', A => A.every(x => x.scrollWidth <= x.clientWidth + 1));
    ok(`${T} таблица помещается по ширине`, over);
    // окно покупки
    if (sys === 'gurps4') {
      await p.click('text=Добавить или купить предмет');
      await W(1200);
      await p.locator('input[type=search], .cp-q').locator('visible=true').last().fill('Баллистические перчатки');
      await W(900);
      const L = await p.$$eval('.cp-list li', A => A.map(x => x.innerText.replace(/\s+/g, ' ')));
      ok(`${T} в списке четыре версии с СП`, L.length === 4 && /ТУ9 · СП 8\/2/.test(L[0]) && /ТУ12 · СП 24\/6/.test(L[3]), L.join(' | '));
      ok(`${T} «есть» — только у своей версии`, !/есть/.test(L[0]) && /есть/.test(L[3]), L.join(' | '));
      await p.locator('.cp-list li').last().click();
      await W(600);
      const k = (await p.innerText('.cp-key')).replace(/\s+/g, ' ');
      ok(`${T} покупка: СП, ТУ, вес`, /Кисти 6 24/.test(k) && /ТУ 12/.test(k) && /Вес не учитывается/.test(k), k);
    } else {
      const k = await p.evaluate(() => {
        const S = VTT.state.sys,
          G = VTT.GURPS4,
          it = S.lib.equipment.find(e => e.name === 'Палаш'),
          txt = o => o.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        return [txt(G.itemKey(S, it, it)), txt(G.itemKey(S, G.Grade.make(S, it, 'blue', ''), it))];
      });
      ok(
        `${T} покупка: урон и вес палаша, качество меняет урон`,
        /замах\+1 реж/.test(k[0]) && k[0] !== k[1] && /Качество и материал/.test(k[1]),
        k.join(' || ')
      );
      ok(`${T} в особенностях нет повтора урона и веса`, !/Особенности[^|]*(Урон|Вес) /.test(k[0]), k[0]);
    }
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`drv1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
