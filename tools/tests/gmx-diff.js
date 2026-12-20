// Сверка переноса XML gmentor → приложение → XML: по каждой записи (черта, навык, предмет) сравниваются имя, русское имя,
// очки, уровни, самоконтроль, количество, цена, вес, отметка state, включенные модификаторы, вложенность и оружие.
// Запуск: node tools/tests/gmx-diff.js файл.xml (нужен сервер на 8765).
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const x = fs.readFileSync(process.argv[2], 'utf8');
  const b = await chromium.launch(),
    p = await b.newPage();
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const r = await p.evaluate(async x => {
    const S = await Sys.get('gurps4');
    await GURPS4.lib(S);
    const back = GURPS4.toGMX(S, JSON.parse(JSON.stringify(GURPS4.fromGMX(S, x))));
    const sig = text => {
      const D = new DOMParser().parseFromString(text, 'text/html');
      const T = (el, t) => {
        const k = [...el.children].find(c => c.tagName.toLowerCase() === t);
        return k ? k.textContent.trim() : '';
      };
      const out = [];
      const walk = (el, path) =>
        [...el.children].forEach(c => {
          const t = c.tagName.toLowerCase();
          if (!/^(advantage|advantage_container|skill|technique|spell|equipment|equipment_container)$/.test(t)) return;
          const nm = T(c, 'name') || T(c, 'description');
          const mods = [...c.children]
            .filter(m => m.tagName.toLowerCase() === 'modifier')
            .map(m => (m.getAttribute('enabled') === 'no' ? '-' : '+') + T(m, 'name'));
          const wp = [...c.children]
            .filter(m => /_weapon$/.test(m.tagName.toLowerCase()))
            .map(w => [
              w.tagName.toLowerCase()[0],
              T(w, 'damage'),
              T(w, 'usage'),
              [...w.children].filter(d => d.tagName.toLowerCase() === 'default').length,
            ]);
          out.push(
            JSON.stringify({
              path: path + '/' + t,
              nm,
              loc: T(c, 'name-loc'),
              pts: T(c, 'points') || T(c, 'base_points'),
              lv: T(c, 'levels'),
              ppl: T(c, 'points_per_level'),
              cr: T(c, 'cr'),
              spec: T(c, 'specialization'),
              q: T(c, 'quantity') || (/^equip/.test(t) ? '1' : ''),
              v: T(c, 'value') ? String(Number(T(c, 'value'))) : '',
              w: T(c, 'weight') ? String(Number(T(c, 'weight').split('/')[0])) : '',
              st: c.getAttribute('state') || '',
              mods,
              wp,
              notes: T(c, 'notes').replace(/\s+/g, ' '),
            })
          );
          walk(c, path + '/' + nm);
        });
      ['advantage_list', 'skill_list', 'spell_list', 'equipment_list'].forEach(l => {
        const L = D.querySelector('character > ' + l) || D.querySelector(l);
        if (L) walk(L, l);
      });
      return out;
    };
    const a = sig(x),
      z = sig(back);
    const diff = [];
    const n = Math.max(a.length, z.length);
    for (let i = 0; i < n; i++) if (a[i] !== z[i]) diff.push(`было: ${(a[i] || '—').slice(0, 400)}\nстало: ${(z[i] || '—').slice(0, 400)}`);
    return { a: a.length, z: z.length, diff };
  }, x);
  await b.close();
  console.log(`записей в файле ${r.a}, в выгрузке ${r.z}, расхождений ${r.diff.length}`);
  console.log(r.diff.slice(0, Number(process.argv[3]) || 15).join('\n\n'));
})();
