// Сверка цветных рисунков предметов во всех системах: у каких предметов библиотеки нет рисунка (g-art).
// GURPS и АвПП — значок листа (iconOf), D&D, PF2e и FoM2 — рисунок по названию (GURPS4.artOf).
// Запуск (нужен сервер на 8765): node tools/icon-audit-all.js [система] [--all — показать и тех, у кого рисунок есть]
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '',
  all = process.argv.includes('--all');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(BASE);
  await p.waitForTimeout(2500);
  const R = await p.evaluate(async only => {
    const G = VTT.GURPS4 || (window.G$ && G$.GURPS4);
    const out = {};
    for (const sys of (await api.sysList()).map(x => x.id)) {
      if (only && sys !== only) continue;
      const S = await Sys.get(sys),
        E = Sys.eng(S);
      if (E && E.lib) await E.lib(S);
      const L = S.lib || {};
      const items = [...(L.equipment || []), ...(L.magic || []), ...(L.items || []), ...(L.gear || [])];
      out[sys] = items.map(x => {
        const ru = (E && (E.ruName ? E.ruName(S, 'e', x) : E.nmItem ? E.nmItem(S, x) : '')) || x.ru || '';
        const h = x.icon ? 'own' : E && E.iconOf && /gurps|avpp/.test(sys) ? E.iconOf(S, 'e', x) : G.artOf(x, ru);
        const m = /assets\/items\/([\w-]+)\.webp|#i-(u-music)/.exec(h);
        return { name: x.name, ru, pic: h === 'own' ? 'own' : m ? m[1] || m[2] : null };
      });
    }
    return out;
  }, only);
  await b.close();
  for (const sys in R) {
    const L = R[sys],
      no = L.filter(x => !x.pic);
    console.log(`== ${sys}: всего ${L.length}, с рисунком ${L.length - no.length}, без рисунка ${no.length}`);
    for (const x of all ? L : no) console.log('  -', x.name, '|', x.ru, all ? '| ' + x.pic : '');
  }
})();
