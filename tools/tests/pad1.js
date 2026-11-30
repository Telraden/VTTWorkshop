// Отступы и границы по всем экранам: текст, прилипший к рамке своего блока (ближе 3 px), текст и блоки, вылезающие
// за рамку родителя, горизонтальная прокрутка страницы. Ширины 1440 и 390. Запуск: node tools/tests/pad1.js [--all]
// (нужен сервер на 8765). --all — печатать все находки, а не только первые 15 на экран.
const { chromium } = require('playwright');
const ALL = process.argv.includes('--all');
const SYS = ['gurps4', 'dnd2024', 'pf2e', 'fom2', 'avpp'];
const VIEWS = ['home', 'systems', 'about', 'lore', 'chron', 'net', 'mass', 'tokens', 'maps', 'gurps', 'table'];

function audit() {
  const out = [];
  const name = e => {
    const parts = [];
    for (let x = e, i = 0; x && x !== document.body && i < 4; x = x.parentElement, i++) {
      let s = x.tagName.toLowerCase();
      if (x.id) s += '#' + x.id;
      const c = [...x.classList].filter(k => !/^(on|sel|open|act|active|hov)$/.test(k)).slice(0, 2);
      if (c.length) s += '.' + c.join('.');
      parts.unshift(s);
      if (x.id) break;
    }
    return parts.join(' > ');
  };
  const vis = e => {
    const r = e.getBoundingClientRect(),
      s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const inView = r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const boxOf = e => {
    const s = getComputedStyle(e),
      bw = ['Left', 'Right', 'Top', 'Bottom'].map(k => parseFloat(s['border' + k + 'Width']) || 0),
      bg = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent';
    return { s, bw, border: bw[0] > 0 || bw[1] > 0, box: bw.some(x => x > 0) || bg || s.backgroundImage !== 'none' };
  };
  const clips = s => /(hidden|auto|scroll|clip)/.test(s.overflowX + ' ' + s.overflow);
  const skip = el =>
    el.closest('input,textarea,select,option,svg,canvas,[hidden],[aria-hidden="true"],.sr-only,#toast,.tb-cv,script,style,code,pre');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (!n.textContent.trim()) continue;
    const p = n.parentElement;
    if (!p || skip(p) || !vis(p)) continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    const tr = rg.getBoundingClientRect();
    if (!tr.width || !inView(tr)) continue;
    // ближайший видимый блок (рамка или фон) и есть ли по дороге прокрутка или обрезка
    let a = p,
      clipped = false;
    while (a && a !== document.body) {
      const b = boxOf(a);
      if (b.box && a.getBoundingClientRect().width > 0) break;
      if (clips(b.s)) clipped = true;
      a = a.parentElement;
    }
    if (!a || a === document.body) continue;
    const ar = a.getBoundingClientRect(),
      b = boxOf(a);
    if (clipped || clips(b.s)) continue;
    const dl = tr.left - ar.left - b.bw[0],
      dr = ar.right - b.bw[1] - tr.right;
    const txt = n.textContent.trim().slice(0, 40);
    if (dl < -1 || dr < -1) out.push(['вылезает', name(a), txt, Math.round(Math.min(dl, dr))]);
    else if (b.border && (dl < 3 || dr < 3) && ar.width > 40 && !/^(td|th)$/i.test(a.tagName))
      out.push(['у рамки', name(a), txt, Math.round(Math.min(dl, dr))]);
  }
  // блоки, вылезающие за видимый блок-родитель (без обрезки)
  for (const e of document.querySelectorAll('body *')) {
    if (skip(e) || !vis(e)) continue;
    const r = e.getBoundingClientRect();
    if (!inView(r) || r.width < 8) continue;
    const ps = getComputedStyle(e).position;
    if (ps === 'fixed' || ps === 'absolute') continue;
    let a = e.parentElement,
      clipped = false;
    while (a && a !== document.body) {
      const b = boxOf(a);
      if (b.border) break;
      if (clips(b.s)) clipped = true;
      a = a.parentElement;
    }
    if (!a || a === document.body || clipped || clips(getComputedStyle(a))) continue;
    const ar = a.getBoundingClientRect();
    const d = Math.min(r.left - ar.left, ar.right - r.right);
    if (d < -2) out.push(['блок за рамкой', name(e) + '  в  ' + name(a), '', Math.round(d)]);
  }
  if (document.documentElement.scrollWidth > innerWidth + 1)
    out.push(['прокрутка вбок', 'страница', '', document.documentElement.scrollWidth - innerWidth]);
  const seen = new Set();
  return out.filter(x => {
    const k = x[0] + x[1];
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

(async () => {
  const b = await chromium.launch();
  const total = {};
  for (const W of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: W, height: W > 500 ? 900 : 844 } })).newPage();
    p.on('dialog', d => d.accept());
    await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1800);
    await p.evaluate(() => document.querySelectorAll('.wn-pop,.tour,.whatsnew,[data-wnclose]').forEach(x => x.remove()));
    const shot = async key => {
      await p.waitForTimeout(500);
      const r = await p.evaluate(audit);
      total[W + ' ' + key] = r;
    };
    await p.evaluate(() => VTT.go('home'));
    await shot('home (пусто)');
    // кампания без персонажей — как на снимке пользователя
    await p.evaluate(async () => {
      if (VTT.Lore && VTT.Lore.newCampaign) await VTT.Lore.newCampaign('Проверка отступов');
    });
    for (const s of SYS) {
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(400);
      try {
        await p.click('[data-pick="new"]', { timeout: 3000 });
        await p.click(`[data-sysgo="${s}"]`, { timeout: 3000 });
        await p.waitForTimeout(2000);
        await shot('мастер ' + s);
        await p.evaluate(async () => {
          delete state.char.wiz;
          state.char.name = 'Тест ' + state.char.system;
          await api.charSave(state.char);
        });
        await p.click('[data-tab="sheet"]', { timeout: 3000 });
        await p.waitForTimeout(1200);
        await shot('лист ' + s);
      } catch (e) {
        total[W + ' ' + s] = [['ошибка', e.message.split('\n')[0], '', 0]];
      }
    }
    for (const v of VIEWS) {
      try {
        await p.evaluate(v => VTT.go(v), v);
      } catch (e) {
        total[W + ' ' + v] = [['ошибка открытия', String(e.message).slice(0, 120), '', 0]];
        continue;
      }
      await p.waitForTimeout(1200);
      await shot(v);
    }
    await p.evaluate(() => VTT.go('home'));
    await shot('home (персонажи)');
    await p.close();
  }
  await b.close();
  let cnt = 0;
  for (const [k, list] of Object.entries(total)) {
    if (!list.length) continue;
    cnt += list.length;
    console.log('\n== ' + k + ': ' + list.length);
    for (const x of ALL ? list : list.slice(0, 15)) console.log('  ' + x[0] + ' [' + x[3] + '] ' + x[1] + (x[2] ? '  «' + x[2] + '»' : ''));
  }
  console.log(`\npad1: находок ${cnt}`);
})();
