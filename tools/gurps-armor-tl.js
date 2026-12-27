// Броня GURPS с двойной СП и рядами по ТУ — по таблицам Basic Set (с. 284–285, примечания [1], [3], [6]).
// В библиотеке GCS у нее одно, большее число: «8/2» было просто 8, и СП 8 действовала против любого удара. Скрипт записывает
// обе СП (меньшая — против всего, прибавка — против пробивающих и режущих), добавляет ступени до ТУ12 и сверяет все ряды:
// ТУ появления ×1, +1 — ×1,5, +2 — ×2, +3 — ×3, дальше — ×4 (дробь вниз). Повторный запуск ничего не меняет.
// Прежняя запись СП остается в dr0: вещь персонажа, скопированная из библиотеки раньше, считается по новой (gurps-lib.js eqx).
// Запуск: node tools/gurps-armor-tl.js [--check]
const fs = require('fs'),
  path = require('path'),
  F = path.join(__dirname, '..', 'app', 'systems', 'gurps4', 'lib', 'equipment.json'),
  src = fs.readFileSync(F, 'utf8'),
  E = JSON.parse(src);
const ALL = ['arm', 'foot', 'groin', 'hand', 'leg', 'neck', 'torso', 'vitals'],
  LIMB = ['arm', 'foot', 'groin', 'hand', 'leg', 'neck'],
  T = ['torso', 'vitals'];
// название: [ТУ появления, растет ли с ТУ, [[части тела, СП против пробивающих и режущих (или единая), меньшая СП]]]
const BOOK = {
  'Frag Vest': [7, 0, [[['groin', ...T], 5, 2]]],
  'Ballistic Vest': [8, 1, [[T, 8, 2]]],
  'Tactical Vest': [8, 1, [[['groin', ...T], 12, 5]]],
  'Ballistic Suit': [9, 1, [[['arm', 'groin', 'leg', 'neck', ...T], 12, 4]]], // body, limbs
  'Tactical Suit': [9, 1, [[ALL, 20, 10]]], // full suit — все, кроме головы
  'Ballistic Gloves': [9, 1, [[['hand'], 8, 2]]],
  // примечание [6]: большая СП обуви — только у подошвы
  'Reinforced Boots': [7, 0, [[['foot'], 5, 2, 'underside']]],
  'Assault Boots': [9, 1, [[['foot'], 12, 6, 'underside']]],
  'Ballistic Helmet': [8, 1, [[['skull'], 12]]],
  'Ballistic Helmet Visor': [8, 1, [[['eye', 'face'], 10]]],
  'Battle Suit': [
    9,
    1,
    [
      [LIMB, 50],
      [T, 70],
    ],
  ],
  'Battle Suit Helmet': [
    9,
    1,
    [
      [['eye', 'face'], 50],
      [['skull'], 70],
    ],
  ],
  'Combat Hardsuit': [
    9,
    1,
    [
      [LIMB, 30],
      [T, 50],
    ],
  ],
  'Combat Hardsuit Helmet': [
    9,
    1,
    [
      [['eye', 'face'], 12],
      [['skull'], 18],
    ],
  ],
  'Space Armor': [
    9,
    1,
    [
      [LIMB, 30],
      [T, 50],
    ],
  ],
  'Space Armor Helmet': [
    9,
    1,
    [
      [['eye', 'face'], 30],
      [['skull'], 40],
    ],
  ],
  'Vacc Suit': [9, 1, [[ALL, 6]]],
  'Vacc Suit Helmet': [9, 1, [[['eye', 'face', 'skull'], 6]]],
};
const K = d => [1, 1.5, 2, 3][d] || 4,
  drOf = (rows, k) =>
    rows.flatMap(([loc, hi, lo, spec = 'picut']) => {
      const h = Math.floor(hi * k),
        l = lo == null ? h : Math.floor(lo * k);
      return [{ loc, n: l }, ...(h > l ? [{ loc, n: h - l, spec }] : [])];
    });
// ступень черты в заметке: телескопическое зрение и сверхпрыжок — ТУ − 8 (примечания [11] и [12])
const noteTl = (n, tl) => n && n.replace(/(Telescopic Vision|Super Jump) \d+/g, (m, a) => `${a} ${tl - 8}`);
const log = [];
for (const [name, [intro, grows, rows]] of Object.entries(BOOK)) {
  const L = E.filter(e => e.name === name);
  if (!L.length) throw new Error('нет в библиотеке: ' + name);
  const set = e => {
    const want = drOf(rows, K(Number(e.tl) - intro));
    if (JSON.stringify(e.dr) !== JSON.stringify(want)) {
      log.push(`${name} ТУ${e.tl}: ${JSON.stringify(e.dr)} → ${JSON.stringify(want)}`);
      if (e.dr && !e.dr0) e.dr0 = e.dr;
      e.dr = want;
    }
    if (Number(e.tl) >= 9 && e.notes) e.notes = noteTl(e.notes, Number(e.tl));
  };
  L.forEach(set);
  if (!grows) continue;
  for (let tl = intro; tl <= 12; tl++) {
    if (L.some(e => Number(e.tl) === tl)) continue;
    const prev = L.filter(e => Number(e.tl) < tl).pop(),
      { dr0, ...base } = prev,
      e = { ...base, id: `eB-${name.toLowerCase().replace(/ /g, '-')}-tl${tl}`, tl: String(tl) };
    void dr0;
    delete e.dr;
    e.dr = drOf(rows, K(tl - intro));
    if (e.notes) e.notes = noteTl(e.notes, tl);
    E.splice(E.indexOf(prev) + 1, 0, e);
    L.push(e);
    log.push(`${name} ТУ${tl}: добавлено, ${JSON.stringify(e.dr)}`);
  }
}
// «full suit» — костюм без головы (с. 282): у костюма химзащиты череп закрывает маска или шлем
for (const e of E.filter(x => x.name === 'NBC Suit'))
  for (const z of e.dr)
    if (z.loc.includes('skull')) {
      z.loc = z.loc.filter(l => l !== 'skull');
      log.push(`NBC Suit ТУ${e.tl}: череп убран`);
    }
const out = JSON.stringify(E);
console.log(log.join('\n') || 'расхождений с книгой нет');
if (process.argv.includes('--check')) process.exit(out === src ? 0 : 1);
if (out !== src) fs.writeFileSync(F, out);
