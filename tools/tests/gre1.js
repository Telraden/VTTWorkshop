// Полное окно правки записи GURPS, как в GMentor (gurps-edit-full.js): карандаш в строках листа, режимы «Простой» и «Текст»,
// сложность двумя списками, зависимости умения, бонусы и требования черты, атаки у черт и предметов, строка атаки открывает
// окно на «Атаках», Esc и фокус, 1440 и 390, светлая и темная тема (снимки в shots/rec-edit/).
// Запуск: node tools/tests/gre1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'shots', 'rec-edit');
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  const open = async (w, h, theme) => {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
    await p.evaluate(t => {
      localStorage.clear();
      if (t === 'light') localStorage.setItem('vtt:appTheme', 'light');
    }, theme);
    await p.reload();
    await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        L = S.lib,
        d = GURPS4.blank(S),
        c = {
          id: 'gre',
          system: 'gurps4',
          name: 'Правка как в GMentor',
          data: d,
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      GURPS4.take(S, c, { raw: L.skills.find(x => x.name === 'Wrestling'), type: 'skill' });
      GURPS4.take(S, c, { raw: L.skills.find(x => x.name === 'Guns' && x.specialization === 'Pistol'), type: 'skill' });
      GURPS4.take(S, c, { raw: L.skills.find(x => x.name === 'Broadsword'), type: 'skill' });
      GURPS4.take(S, c, { raw: L.traits.find(x => x.name.trim() === 'Acute Hearing'), type: 'trait' });
      GURPS4.take(S, c, { raw: L.equipment.find(x => x.name === 'Broadsword'), type: 'item' });
      await api.charSave(c);
    });
    await p.reload();
    await p.waitForTimeout(1200);
    if (!(await p.$('[data-open="gre"]'))) await p.click('#goHome');
    await p.waitForTimeout(500);
    await p.click('[data-open="gre"]');
    await p.waitForTimeout(900);
    return p;
  };
  const tabWith = async (p, sel) => {
    const tabs = await p.$$eval('[data-ptab]', L => L.map(x => x.dataset.ptab));
    for (const t of tabs) {
      await p.click(`[data-ptab="${t}"]`);
      await p.waitForTimeout(250);
      if (await p.$(sel)) return true;
    }
    return false;
  };
  const char = p => p.evaluate(async () => (await api.charLoad('gre')).data);
  let p = await open(1440, 900, 'dark');
  // ---------- умение: карандаш, поля, сложность списками, зависимости ----------
  await tabWith(p, '[data-grec^="s|"]');
  eq('карандаш в строках умений', (await p.$$('[data-grec^="s|"] .gy-pen')).length >= 3, true);
  const gi = await p.evaluate(() => {
    const r = [...document.querySelectorAll('[data-grec^="s|"]')].find(x => /Guns|Огнестрел/.test(x.textContent));
    return r ? r.dataset.grec : '';
  });
  await p.hover(`[data-grec="${gi}"] td`);
  await p.click(`[data-grec="${gi}"] .gy-pen`);
  await p.waitForTimeout(250);
  const s1 = await p.evaluate(() => {
    const d = document.querySelector('.gx-full .gy-dlg');
    return {
      kind: d.querySelector('.gy-kind').textContent,
      tabs: [...d.querySelectorAll('[data-gymode]')].map(x => x.textContent),
      name: d.querySelector('[data-gxx="name"]').value,
      spec: d.querySelector('[data-gxx="specialization"]').value,
      a: d.querySelector('[data-gyd="a"]').value,
      dd: d.querySelector('[data-gyd="d"]').value,
      defs: d.querySelectorAll('[data-gysec="defs"] .gy-r').length,
      secs: [...d.querySelectorAll('[data-gysec]')].map(x => x.dataset.gysec),
      inert: document.querySelector('#view') ? document.querySelector('#view').inert : null,
    };
  });
  eq('умение: окно «Умение» с двумя режимами', [s1.kind, s1.tabs], ['Навык', ['Простой режим', 'Текстовый режим']]);
  eq('умение: название, специализация, сложность DX/E', [s1.name, s1.spec, s1.a, s1.dd], ['Guns', 'Pistol', 'dx', 'e']);
  eq('умение: 10 зависимостей, как в GMentor', s1.defs, 10);
  eq('умение: разделы', s1.secs, ['main', 'defs', 'pre', 'info']);
  eq('фон за окном недоступен', s1.inert, true);
  await p.screenshot({ path: path.join(SHOTS, 'skill-1440-dark.png') });
  await p.selectOption('[data-gyd="d"]', 'a');
  await p.click('[data-gyadd="defaults|def"]');
  await p.locator('[data-gysec="defs"] .gy-r').last().locator('[data-gys$=".type"]').selectOption('skill');
  await p.locator('[data-gysec="defs"] .gy-r').last().locator('[data-gxx$=".name"]').fill('Beam Weapons');
  await p.locator('[data-gysec="defs"] .gy-r').last().locator('[data-gxx$=".specialization"]').fill('Rifle');
  await p.locator('[data-gysec="defs"] .gy-r').last().locator('[data-gxx$=".modifier"]').fill('-6');
  await p.click('[data-gydel="defaults|1"]');
  await p.click('[data-gxok]');
  await p.waitForTimeout(400);
  let D = await char(p);
  const g = D.skills.find(x => x.name === 'Guns');
  eq('умение: сложность DX/A сохранена', g.difficulty, 'dx/a');
  eq(
    'умение: зависимость добавлена, вторая убрана',
    [g.defaults.length, g.defaults[g.defaults.length - 1], g.defaults.some(x => x.specialization === 'Grenade Launcher')],
    [10, { type: 'skill', name: 'Beam Weapons', modifier: -6, specialization: 'Rifle' }, false]
  );
  eq(
    'окно закрыто, фон снова доступен',
    await p.evaluate(() => [!!document.querySelector('.gx-full'), document.querySelector('#view').inert]),
    [false, false]
  );
  // ---------- текстовый режим: правка JSON, ошибка не закрывает окно ----------
  await p.hover(`[data-grec="${gi}"] td`);
  await p.click(`[data-grec="${gi}"] .gy-pen`);
  await p.click('[data-gymode="text"]');
  const js = await p.inputValue('[data-gyjson]');
  eq('текст: вся запись как JSON', JSON.parse(js).name, 'Guns');
  await p.fill('[data-gyjson]', '{ "name": "Guns", oops }');
  await p.click('[data-gymode="simple"]');
  eq(
    'текст: ошибка видна, режим не сменился',
    await p.evaluate(() => [!!document.querySelector('.gy-err'), !!document.querySelector('[data-gyjson]')]),
    [true, true]
  );
  const o = JSON.parse(js);
  o.notes = 'из текста';
  o.points = 4;
  await p.fill('[data-gyjson]', JSON.stringify(o, null, 2));
  await p.click('[data-gymode="simple"]');
  eq(
    'текст → простой: поля обновились',
    await p.evaluate(() => [document.querySelector('[data-gxf="notes"]').value, document.querySelector('[data-gxx="points"]').value]),
    ['из текста', '4']
  );
  // правки есть — Esc спрашивает «Закрыть окно без сохранения?» (аудит 3, 12.12.2026); «Закрыть» — окно закрыто
  let asked = '';
  p.once('dialog', d => ((asked = d.message()), d.accept()));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  eq('Esc при правках спрашивает', /без сохранения/.test(asked), true);
  D = await char(p);
  eq('Esc закрывает без сохранения', [!!(await p.$('.gx-full')), D.skills.find(x => x.name === 'Guns').notes || ''], [false, '']);
  // ---------- черта: бонус, требование, атака ----------
  await tabWith(p, '[data-grec^="t|"]');
  const ti = await p.evaluate(() => document.querySelector('[data-grec^="t|"]').dataset.grec);
  await p.click(`[data-grec="${ti}"] [data-tip]`, { button: 'right' });
  await p.click('.gx-menu [data-gxa="edit"]');
  await p.waitForTimeout(250);
  const t1 = await p.evaluate(() => ({
    kind: document.querySelector('.gy-kind').textContent,
    secs: [...document.querySelectorAll('[data-gysec]')].map(x => x.dataset.gysec),
    feat: document.querySelectorAll('[data-gysec="feat"] .gy-r').length,
    attr: (document.querySelector('[data-gys="features.0.attribute"]') || {}).value,
  }));
  eq('черта: разделы как в GMentor', [t1.kind, t1.secs], ['Черта', ['main', 'mods', 'feat', 'pre', 'atk', 'info']]);
  eq('черта: бонус к Слуху из библиотеки', [t1.feat, t1.attr], [1, 'hearing']);
  await p.click('[data-gyadd="features|skill_bonus"]');
  await p.locator('[data-gysec="feat"] .gy-r').last().locator('[data-gxx$="name.qualifier"]').fill('Observation');
  await p.locator('[data-gysec="feat"] .gy-r').last().locator('[data-gxx$=".amount"]').fill('2');
  await p.locator('[data-gysec="feat"] .gy-r').last().locator('[data-gyb$=".per_level"]').click();
  await p.click('[data-gyadd="prereqs.prereqs|attribute_prereq"]');
  await p.selectOption('[data-gys="prereqs.prereqs.0.which"]', 'per');
  await p.fill('[data-gxx="prereqs.prereqs.0.qualifier.qualifier"]', '12');
  await p.click('[data-gyadd="weapons|m"]');
  await p.fill('[data-gxx="weapons.0.usage"]', 'Удар ухом');
  await p.fill('[data-gxx="weapons.0.damage"]', 'thr-1 cr');
  await p.click('[data-gxok]');
  await p.waitForTimeout(400);
  D = await char(p);
  const t = D.traits[Number(ti.split('|')[1])];
  eq('черта: бонус к умению сохранен', t.features[1], {
    type: 'skill_bonus',
    selection_type: 'skills_with_name',
    name: { compare: 'is', qualifier: 'Observation' },
    amount: 2,
    per_level: true,
  });
  eq('черта: требование ВС 12', t.prereqs, {
    type: 'prereq_list',
    all: true,
    prereqs: [{ type: 'attribute_prereq', has: true, which: 'per', qualifier: { compare: 'at_least', qualifier: 12 } }],
  });
  eq('черта: режим атаки', [t.weapons.length, t.weapons[0].usage, t.weapons[0].damage], [1, 'Удар ухом', 'thr-1 cr']);
  // ---------- строка атаки: черта и предмет ----------
  await tabWith(p, '.g-wr');
  const atk = await p.evaluate(() => [...document.querySelectorAll('.g-wr')].map(r => [r.dataset.grec || '', r.dataset.gatk || '']));
  eq('строки атак ведут к записи', atk.some(([g]) => /^t\|/.test(g)) && atk.some(([g]) => /^e\|/.test(g)), true);
  const ea = atk.find(([g]) => /^e\|/.test(g));
  await p.hover(`.g-wr[data-grec="${ea[0]}"][data-gatk="${ea[1]}"] td`);
  await p.click(`.g-wr[data-grec="${ea[0]}"][data-gatk="${ea[1]}"] .gy-pen`);
  await p.waitForTimeout(250);
  const e1 = await p.evaluate(() => {
    const s = document.querySelector('[data-gysec="atk"]'),
      b = document.querySelector('.gy-b');
    return {
      kind: document.querySelector('.gy-kind').textContent,
      modes: document.querySelectorAll('.gy-wp').length,
      seen: s.getBoundingClientRect().top - b.getBoundingClientRect().top < 40,
      skill: [...document.querySelectorAll('.gy-wp [data-gxx$=".name"]')].map(x => x.value).filter(Boolean),
    };
  });
  eq(
    'предмет: окно сразу на «Атаках», навык атаки виден',
    [e1.kind, e1.modes >= 2, e1.seen, e1.skill.includes('Broadsword')],
    ['Предмет', true, true, true]
  );
  await p.screenshot({ path: path.join(SHOTS, 'item-atk-1440-dark.png') });
  await p.keyboard.press('Escape');
  await p.close();
  // ---------- светлая тема и 390 ----------
  for (const [w, h, th] of [
    [1440, 900, 'light'],
    [390, 844, 'light'],
    [390, 844, 'dark'],
  ]) {
    p = await open(w, h, th);
    await tabWith(p, '[data-grec^="s|"]');
    const r = await p.evaluate(
      () => [...document.querySelectorAll('[data-grec^="s|"]')].find(x => /Guns|Огнестрел/.test(x.textContent)).dataset.grec
    );
    // на сенсорном экране карандаш виден всегда; в проверке — наведение и щелчок
    // на узком экране карандаша в строке нет: правка — из карточки навыка (решение автора 26.12.2026)
    if (w < 600) {
      await p.click(`[data-grec="${r}"] .nm2`);
      await p.click('.ipop [data-rcedit]');
    } else {
      await p.hover(`[data-grec="${r}"] td`);
      await p.click(`[data-grec="${r}"] .gy-pen`);
    }
    await p.waitForTimeout(250);
    const m = await p.evaluate(() => {
      const d = document.querySelector('.gy-dlg').getBoundingClientRect(),
        over = [...document.querySelectorAll('.gy-dlg input, .gy-dlg select, .gy-dlg button')].filter(x => {
          const q = x.getBoundingClientRect();
          return q.width && q.right > d.right + 1;
        }).length;
      return { fit: d.left >= 0 && d.right <= innerWidth + 1, over, theme: document.documentElement.dataset.theme || 'dark' };
    });
    eq(`${w}, ${th}: окно в экране, поля не вылезают`, [m.fit, m.over, m.theme], [true, 0, th]);
    await p.screenshot({ path: path.join(SHOTS, `skill-${w}-${th}.png`) });
    if (w === 390) {
      await p.click('[data-gymode="text"]');
      await p.screenshot({ path: path.join(SHOTS, `text-${w}-${th}.png`) });
    }
    await p.close();
  }
  eq('без ошибок страницы', errs, []);
  for (const r of out)
    console.log(
      (r.ok ? 'OK   ' : 'FAIL ') +
        r.name +
        (r.ok ? '' : `\n     получено: ${JSON.stringify(r.got)}\n     ожидалось: ${JSON.stringify(r.want)}`)
    );
  const bad = out.filter(r => !r.ok).length;
  console.log(bad ? `Не прошло: ${bad} из ${out.length}` : `Все ${out.length} проверок прошли`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
