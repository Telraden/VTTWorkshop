// Прогон всех сценариев с утверждениями. Каждый сценарий печатает ход работы; здесь его вывод сверяется с ожиданиями (expect.json):
//  — нет ошибок страницы, сорванных шагов и сообщения «Ошибка в приложении»;
//  — expect: строки, которые обязаны появиться (regexp);
//  — exact: точные строки. Случайные числа в проверках идут с постоянным зерном (nodbg.js), поэтому вывод повторяется дословно;
//    время и даты заменены метками.
// Запуск (нужен сервер на 8765, см. README):
//   npm run scenarios                — все
//   npm run scenarios -- am1 gr1     — выбранные
//   npm run scenarios -- --update    — после намеренной смены поведения или текста: расхождения в точных строках не считаются
//                                      ошибкой, а записываются как новые ожидания. Сценарий при этом запускается второй раз,
//                                      в ожидания идут только строки, совпавшие в обоих прогонах.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, 'expect.json');
const EXP = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const BAD = [/(^|\n)PE /, /(^|\n)STEP /, /Ошибка в приложении|Что-то пошло не так/, /TypeError|ReferenceError|SyntaxError/, /page\.\w+: /];
const UPDATE = process.argv.includes('--update');
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const norm = l =>
  l
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '<t>')
    .replace(/\b\d{2}\.\d{2}\.\d{4}\b/g, '<d>')
    // запись журнала начинается со времени, а сценарии режут строку по счету знаков: остаток времени зависит от часа запуска
    .replace(/<t>:?(\s*·)?\s*/g, '<t> ')
    .trimEnd();
const stable = l => l.trim().length > 3 && !/^(CE|PE|STEP) |^\s+at |node:internal|Node\.js v/.test(l);
const runOnce = name => {
  const r = spawnSync(process.execPath, ['-r', path.join(__dirname, 'nodbg.js'), path.join(__dirname, name + '.js')], {
    encoding: 'utf8',
    timeout: 240000,
    env: { ...process.env, VTT_SCN_OLDVIEW: '1' }, // сценарии — в прежнем виде листа (nodbg.js)
  });
  return { out: (r.stdout || '') + (r.stderr || ''), error: r.error };
};
// самая похожая строка вывода — чтобы было видно, что именно изменилось
const closest = (e, lines) => {
  let best = '',
    bs = 0;
  for (const l of lines) {
    let k = 0;
    while (k < l.length && k < e.length && l[k] === e[k]) k++;
    if (k > bs) {
      bs = k;
      best = l;
    }
  }
  return bs > 8 ? best : '';
};
let asserts = 0,
  failed = 0,
  ran = 0,
  updated = 0;
for (const [name, spec] of Object.entries(EXP)) {
  if (only.length && !only.includes(name)) continue;
  ran++;
  const r = runOnce(name),
    out = r.out,
    errs = [];
  for (const b of BAD) {
    asserts++;
    if (b.test(out))
      errs.push('запрещено: ' + b + ' — ' + (out.match(new RegExp('.*(?:' + b.source + ').*')) || [''])[0].trim().slice(0, 160));
  }
  const lines = new Set(out.split('\n').map(norm));
  const miss = (spec.exact || []).filter(e => !lines.has(norm(e)));
  asserts += (spec.exact || []).length;
  if (miss.length && UPDATE) {
    const second = new Set(runOnce(name).out.split('\n').map(norm));
    spec.exact = [...new Set([...lines].filter(l => stable(l) && second.has(l)))];
    fs.writeFileSync(FILE, JSON.stringify(EXP, null, 1));
    updated += miss.length;
    console.log(`   обновлено точных строк: ${miss.length} (${name})`);
  } else
    for (const e of miss) {
      const c = closest(e, lines);
      errs.push('нет точной строки:\n      ждали: ' + e.slice(0, 200) + (c ? '\n      стало: ' + c.slice(0, 200) : ''));
    }
  for (const e of spec.expect) {
    asserts++;
    if (!new RegExp(e).test(out)) errs.push('нет строки: ' + e);
  }
  if (r.error) errs.push('не завершился: ' + r.error.message);
  failed += errs.length;
  console.log((errs.length ? 'ОШИБКА ' : 'ok     ') + name + (errs.length ? '\n   ' + errs.join('\n   ') : ''));
}
console.log(
  `scenarios: сценариев ${ran}, утверждений ${asserts - failed} из ${asserts}` +
    (updated ? `, обновлено точных строк ${updated}` : '') +
    (failed ? ' — ЕСТЬ ОШИБКИ (если поведение менялось намеренно: npm run scenarios -- --update)' : ' OK')
);
process.exit(failed ? 1 : 0);
