// Импорт персонажа PF2e из Pathbuilder 2e (pf2-pathbuilder.js): распознавание файла, имя и уровень, класс, народ,
// наследие и предыстория по данным приложения, ранги навыков, черты, снаряжение, деньги; ненайденное — названием
// и в сообщении; импорт через общий путь главной (как перетаскивание файла).
// Запуск: node tools/tests/pbi1.js (нужен сервер на 8765).
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
(async () => {
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pathbuilder-sample.json'), 'utf8'));
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(2000);
  const r = await p.evaluate(async J => {
    const PB = (await window.__vttLazy.need('pathbuilder')).PF2PB, // импорт Pathbuilder грузится лениво (lazy.js)
      PF2 = VTT.PF2;
    const S = await api.sysGet('pf2e');
    await PB.load(S);
    const c = PB.toChar(J, S),
      d = c.data,
      K = PF2.calc(S, d),
      L = S.lib,
      fn = id => (L.feats.find(x => x.id === id) || {}).name;
    return {
      detect: [PB.detect(J), PB.detect({ version: 5, attributes: [] }), PB.detect({ system: 'pf2e', data: {} }), PB.detect(null)],
      system: c.system,
      name: c.name,
      level: d.level,
      cls: d.cls,
      anc: d.anc,
      her: d.her,
      bg: d.bg,
      M: K.M,
      ath: K.R.sk.athletics,
      acr: K.R.sk.acrobatics,
      inc: d.inc,
      perc: K.R.perception,
      feats: Object.values(d.feats).map(fn),
      slots: Object.keys(d.feats).filter(k => !k.startsWith('bonus-')),
      lore: d.lore,
      equip: d.equip.map(e => ({ name: e.name, id: e.id, qty: e.qty, worn: e.worn, type: e.type, potency: e.potency })),
      coins: d.coins,
      miss: c.pbMiss,
      notes: d.notes,
      texts: c.texts.map(t => t.title),
      facts: c.facts,
      token: !!c.token,
      tpl: !!(c.tpl && c.tpl.screen),
      hp: K.hpMax,
      ac: K.AC.v,
    };
  }, sample);
  ok('распознается файл Pathbuilder и только он', r.detect.join() === 'true,false,false,false', r.detect.join());
  ok('система PF2e, имя, уровень 3', r.system === 'pf2e' && r.name === 'Ирма Стальная' && r.level === 3, `${r.name} ${r.level}`);
  ok(
    'класс, народ, наследие, предыстория найдены в данных',
    r.cls === 'fighter' && r.anc === 'human' && r.her === 'versatile-human' && r.bg === 'warrior',
    [r.cls, r.anc, r.her, r.bg].join()
  );
  ok(
    'характеристики совпадают с файлом',
    r.M.str === 4 && r.M.dex === 1 && r.M.con === 3 && r.M.int === 0 && r.M.wis === 1 && r.M.cha === 0,
    JSON.stringify(r.M)
  );
  ok(
    'Атлетика: эксперт (повышение 3 уровня), Акробатика: обучен',
    r.ath === 2 && r.acr === 1 && r.inc[3] === 'athletics',
    `${r.ath} ${r.acr} ${JSON.stringify(r.inc)}`
  );
  ok('Восприятие эксперт (по классу)', r.perc === 2, r.perc);
  ok(
    'черты: Sudden Charge в ячейке класса 1, Natural Ambition — народа 1, Titan Wrestler — навыка 2, Fleet — общая 3',
    ['Sudden Charge', 'Natural Ambition', 'Titan Wrestler', 'Fleet', 'Reactive Shield', 'Toughness', 'Intimidating Strike'].every(n =>
      r.feats.includes(n)
    ) && ['class-1', 'ancestry-1', 'skill-2', 'general-3', 'class-2'].every(k => r.slots.includes(k)),
    r.feats.join(', ') + ' | ' + r.slots.join(',')
  );
  ok('черта предыстории не задвоена', !r.feats.includes('Intimidating Glare'), r.feats.join(', '));
  ok(
    'знание: Warfare Lore, обучен (2 в Pathbuilder)',
    r.lore.length === 1 && r.lore[0].name === 'Warfare Lore' && r.lore[0].rank === 1,
    JSON.stringify(r.lore)
  );
  const ls = r.equip.find(e => e.name === 'Longsword'),
    jv = r.equip.find(e => e.name === 'Javelin'),
    cm = r.equip.find(e => e.name === 'Chain Mail'),
    tor = r.equip.find(e => e.name === 'Torch'),
    loc = r.equip.find(e => e.name === 'Family Heirloom Locket');
  ok(
    'оружие из данных: длинный меч +1 в руках, 3 дротика',
    ls && ls.type === 'weapon' && ls.potency === 1 && ls.worn && jv && jv.qty === 3,
    JSON.stringify([ls, jv])
  );
  ok('доспех надет, факелов 5', cm && cm.type === 'armor' && cm.worn && tor && tor.qty === 5, JSON.stringify([cm, tor]));
  ok(
    'предмет не из данных — названием',
    loc && /^loot-/.test(loc.id) && r.miss.includes('предмет Family Heirloom Locket'),
    JSON.stringify(loc)
  );
  ok('найдено все, кроме своего предмета', r.miss.length === 1, r.miss.join(', '));
  ok('деньги', r.coins.gp === 12 && r.coins.sp === 7 && r.coins.cp === 4 && r.coins.pp === 0, JSON.stringify(r.coins));
  ok('ОЗ и КД по движку (8 + (10+3)×3 = 47; КД 10+1+5+4 = 20, как acTotal в файле)', r.hp === 47 && r.ac === 20, `${r.hp} ${r.ac}`);
  ok(
    'заметка: ненайденное и доп. ОЗ, раздел «Импорт из Pathbuilder»',
    /Не найдено в данных приложения: предмет Family Heirloom Locket/.test(r.notes) &&
      /Дополнительные ОЗ из Pathbuilder: 3/.test(r.notes) &&
      r.texts.includes('Импорт из Pathbuilder'),
    r.notes
  );
  ok('ранги совпали с файлом (нет строки «Не совпало»)', !/Не совпало/.test(r.notes), r.notes);
  ok(
    'факты: возраст, пол, языки; есть токен и шаблон листа',
    r.facts.find(f => f.k === 'Возраст').v === '27' && r.facts.some(f => f.k === 'Языки' && f.v === 'Common, Dwarven') && r.token && r.tpl,
    JSON.stringify(r.facts)
  );
  // общий путь импорта главной: перетаскивание файла на список персонажей
  await p.evaluate(async J => {
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(J)], 'irma.json', { type: 'application/json' }));
    const v = document.querySelector('.home').closest('#view, main, body') || document.body;
    const t = document.querySelector('.home');
    t.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return !!v;
  }, sample);
  await p.waitForTimeout(1200);
  const h = await p.evaluate(async () => ({
    toast: (document.querySelector('#toast') || {}).textContent || '',
    list: (await api.charList()).map(x => x.name + '|' + x.system),
  }));
  ok('перетаскивание: персонаж PF2e добавлен', h.list.includes('Ирма Стальная|pf2e'), h.list.join(', '));
  ok(
    'сообщение называет Pathbuilder и ненайденное',
    /из Pathbuilder добавлен: Ирма Стальная\. Не найдено в данных приложения: предмет Family Heirloom Locket/.test(h.toast),
    h.toast
  );
  // лист открывается без ошибок
  const id = await p.evaluate(async () => (await api.charList()).find(x => x.name === 'Ирма Стальная').id);
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet', char: null }), id);
  await p.waitForTimeout(1500);
  const sheet = await p.evaluate(() => document.querySelector('#cv') && document.querySelector('#cv').textContent.includes('Ирма'));
  ok('лист персонажа открывается', sheet);
  const yo = /ё/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'pf2-pathbuilder.js'), 'utf8'));
  ok('буква «е» вместо «ё» в модуле', !yo);
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : x.info);
  const bad = out.filter(x => !x.ok).length;
  console.log(`pbi1: ${out.length - bad} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
