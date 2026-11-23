// Быстрый прогон сценариев без утверждений: печатает только ошибки (STEP, PE, CE, Error). Замена runc.sh для Windows и Linux.
// Запуск: node tools/tests/runc.js [сценарий …]
const { spawnSync } = require('child_process');
const path = require('path');
const ALL =
  'gr1 fa1 cv1 qol2 qol1 cp3 cp2 cp1 rv1 am5 am4 am3 am2 am1 tg1 tx2 at1 ft1 pr1 tx1 mc1 mc2 sh1 se1 av2 av3 n1 tb1 inv1 hm1 b5 b7 b8 c1 a2 dg1 gw1 rc1 q1 sec1'.split(
    ' '
  );
for (const t of process.argv.length > 2 ? process.argv.slice(2) : ALL) {
  console.log('== ' + t);
  const r = spawnSync(process.execPath, ['-r', path.join(__dirname, 'nodbg.js'), t + '.js'], {
    cwd: __dirname,
    encoding: 'utf8',
    timeout: 240000,
  });
  if (r.error) console.log('Error ' + r.error.message);
  const out = ((r.stdout || '') + (r.stderr || '')).split(/\r?\n/).filter(l => /STEP|PE |Error|CE /.test(l));
  out.slice(0, 3).forEach(l => console.log(l));
}
console.log('ALLDONE');
