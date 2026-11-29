// Сверка цветных значков предметов GURPS и АвПП: какие предметы библиотеки без рисунка (без g-art) и какой рисунок у остальных;
// предметы со своим рисунком (поле icon, свои предметы АвПП) пропускаются.
// Запуск (нужен сервер на 8765): node tools/icon-audit.js [файл.json для снимка] [старый снимок.json — показать, у кого рисунок сменился]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(BASE);
  await p.waitForTimeout(2500);
  const R = await p.evaluate(async () => {
    const out = {};
    for (const sys of ['gurps4', 'avpp']) {
      const S = await Sys.get(sys),
        E = Sys.eng(S),
        map = {};
      for (const x of S.lib.equipment || []) {
        if (x.icon) continue; // свой рисунок у предмета (предметы АвПП) — не сверяем
        const h = E.iconOf(S, 'e', x),
          m = /assets\/items\/([\w-]+)\.webp/.exec(h),
          mat = /mat-([\w-]+)/.exec(h);
        map[(x.id || x.name) + ''] = {
          name: x.name,
          ru: E.ruName ? E.ruName(S, 'e', x) : x.ru || '',
          grp: (x.tags || []).join(','),
          pic: m ? m[1] + (mat ? '+' + mat[1] : '') : null,
        };
      }
      out[sys] = map;
    }
    return out;
  });
  await b.close();
  for (const sys in R) {
    const L = Object.values(R[sys]);
    const no = L.filter(x => !x.pic);
    console.log(`== ${sys}: всего ${L.length}, с рисунком ${L.length - no.length}, без рисунка ${no.length}`);
    for (const x of no) console.log('  -', x.name, '|', x.ru, '|', x.grp);
  }
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(R, null, 1));
  if (process.argv[3]) {
    const O = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
    for (const sys in R)
      for (const k in R[sys]) {
        const a = (O[sys] || {})[k],
          c = R[sys][k];
        if (a && a.pic && a.pic !== c.pic) console.log('СМЕНА', sys, c.name, '|', c.ru, ':', a.pic, '→', c.pic);
        else if (a && !a.pic && c.pic) console.log('НОВОЕ', sys, c.name, '|', c.ru, '→', c.pic);
      }
  }
})();
