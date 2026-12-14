// au5enc: уровень нагрузки 4 называется одинаково везде — по русскому изданию «GURPS 4е» (с. 17: «Сверх-тяжелая
// нагрузка (4)», с. 355 и 356: «Сверхтяжелая»; аудит 5, п. 11, решение автора 14.12.2026 — сверить с книгой).
// Лист, вид «Инвентарь», мастер создания и окно партии на столе. Без сервера: node tools/tests/au5enc.js
const fs = require('fs');
const path = require('path');
const A = path.join(__dirname, '..', '..', 'app');
let bad = 0;
const ok = (name, v, info = '') => {
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + info));
  if (!v) bad++;
};
for (const f of ['sheet-gurps.js', 'sheet-gurps-inv.js', 'wizard-gurps.js', 'table-panels.js']) {
  const t = fs.readFileSync(path.join(A, f), 'utf8');
  ok(f + ': «сверхтяжелая»', /[Сс]верхтяжелая/.test(t));
  const old = t.match(/[Оо]ч(?:ень|\.) тяжелая/g);
  ok(f + ': нет «очень тяжелая» и «оч. тяжелая»', !old, (old || []).join(', '));
}
console.log(bad ? `au5enc: ошибок ${bad}` : 'au5enc: ALL OK');
process.exit(bad ? 1 : 0);
