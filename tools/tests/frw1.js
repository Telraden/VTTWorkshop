// Ряды фильтров (решение автора 14.12.2026): общий класс .frow (css/ux-frow.css) и проверка наслоений.
// Экраны: главная, библиотека лора, лавка, книга заклинаний, профессии, бестиарий, настройки, мастерская (редактор записей).
// На 1920, 1440, 1280 и 390: у ряда есть класс .frow; поля, списки и кнопки ряда не налезают друг на друга,
// не выходят за ряд и окно, не сжаты меньше 24 px; ряд не прокручивается вбок.
// Запуск: node tools/tests/frw1.js (нужен сервер на 8765). Снимки — tools/tests/frw1/ (не в git).
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const SHOTS = path.join(__dirname, 'frw1');
fs.mkdirSync(SHOTS, { recursive: true });
const out = [],
  errs = [];
const ok = (n, c, d) => out.push((c ? 'OK   ' : 'FAIL ') + n + (d !== undefined && !c ? ' ' + d : ''));
// экран: как открыть и какие ряды фильтров на нем
const SCREENS = [
  { k: 'home', n: 'Главная', open: p => p.evaluate(() => VTT.go('home')), rows: ['.hfilter'] },
  { k: 'lore', n: 'Библиотека', open: p => p.evaluate(() => VTT.go('lore')), rows: ['.lr-empty .frow, .lr-home .frow'] },
  {
    k: 'lorebook',
    n: 'Книга лора',
    open: async p => {
      await p.evaluate(() => VTT.go('lore'));
      await p.waitForTimeout(700);
      await p.click('[data-lnb="campaign"]');
    },
    rows: ['.lr-top'],
  },
  {
    k: 'shop',
    n: 'Лавка',
    open: async p => {
      await p.evaluate(() => VTT.go('char', { charId: 'frw1', tab: 'sheet' }));
      await p.waitForTimeout(1200);
      await p.evaluate(() => VTT.Rules.compendium('', 'item', { side: true }));
    },
    rows: ['#cpSide .cp-f', '#cpSide .cp-gear'],
  },
  {
    k: 'sbook',
    n: 'Книга заклинаний',
    open: async p => {
      await p.evaluate(() => VTT.go('char', { charId: 'frw1', tab: 'sheet' }));
      await p.waitForTimeout(1200);
      await p.evaluate(() => VTT.SpellBook.open('frw1'));
    },
    rows: ['.bf-win .sb-bar'],
  },
  {
    k: 'prof',
    n: 'Профессии',
    open: async p => {
      await p.evaluate(() => VTT.go('char', { charId: 'frw1', tab: 'sheet' }));
      await p.waitForTimeout(1200);
      await p.evaluate(() => VTT.ProfWin.open({ dataset: { cid: 'frw1' } }));
      await p.waitForTimeout(700);
      await p.click('[data-pwprof]');
    },
    rows: ['.pw-flt'],
  },
  { k: 'beast', n: 'Бестиарий', open: p => p.evaluate(() => VTT.Bestiary.open({ mode: 'net' })), rows: ['.bst-tool'] },
  { k: 'set', n: 'Настройки', open: p => p.evaluate(() => VTT.go('about')), rows: ['.set-q'] },
  { k: 'gurps', n: 'Мастерская', open: p => p.evaluate(() => VTT.go('gurps')), rows: ['.gu-l .frow'] },
];
// проверка одного ряда в странице: наслоения, выход за ряд и окно, сжатие, прокрутка вбок
function probe(sel) {
  const rows = [...document.querySelectorAll(sel)].filter(r => r.getClientRects().length);
  if (!rows.length) return { none: true };
  const bad = [];
  for (const r of rows) {
    if (!r.classList.contains('frow')) bad.push('нет класса frow');
    const R = r.getBoundingClientRect();
    if (r.scrollWidth > r.clientWidth + 1) bad.push(`прокрутка вбок ${r.scrollWidth}>${r.clientWidth}`);
    const L = [...r.querySelectorAll('input, select, button, .cs-chip, label')].filter(
      e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]')
    );
    // «листья»: элемент, внутри которого нет другого из списка (подпись с полем внутри — одно целое)
    const leaves = L.filter(e => !L.some(o => o !== e && e.contains(o)) || e.tagName === 'LABEL');
    const box = e => e.getBoundingClientRect();
    const nm = e => (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.tagName).trim().slice(0, 24);
    for (const e of leaves) {
      const b = box(e);
      if (b.right > Math.min(R.right, innerWidth) + 1.5 || b.left < Math.max(R.left, 0) - 1.5)
        bad.push(`за рядом: ${nm(e)} [${Math.round(b.left)}–${Math.round(b.right)}] ряд [${Math.round(R.left)}–${Math.round(R.right)}]`);
      if (b.width < 24 && e.tagName !== 'LABEL') bad.push(`сжато: ${nm(e)} ${Math.round(b.width)}px`);
    }
    for (let i = 0; i < leaves.length; i++)
      for (let j = i + 1; j < leaves.length; j++) {
        const a = leaves[i],
          c = leaves[j];
        if (a.contains(c) || c.contains(a)) continue;
        const A = box(a),
          C = box(c),
          w = Math.min(A.right, C.right) - Math.max(A.left, C.left),
          h = Math.min(A.bottom, C.bottom) - Math.max(A.top, C.top);
        if (w > 1.5 && h > 1.5) bad.push(`наслоение: ${nm(a)} / ${nm(c)}`);
      }
  }
  return { n: rows.length, bad: [...new Set(bad)] };
}
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [390, 844],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(w + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(async () => {
      const w = document.querySelector('#wnCard');
      if (w) w.remove();
      const S = await VTT.Sys.get('avpp'),
        L = await GURPS4.lib(S),
        d = GURPS4.blank(S),
        c = {
          id: 'frw1',
          system: 'avpp',
          name: 'Ряды фильтров',
          data: d,
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      const sk = L.skills.find(x => x.name === 'Алхимия' || x.en === 'Alchemy');
      if (sk) GURPS4.take(S, c, { raw: sk, type: 'skill' });
      for (const sp of L.spells.slice(0, 3)) GURPS4.take(S, c, { raw: sp, type: 'spell' });
      await api.charSave(c);
    });
    for (const S of SCREENS) {
      await p.evaluate(() => {
        document.querySelectorAll('.qwin, .bf-win, #cpSide').forEach(x => x.remove());
        document.body.classList.remove('has-cpside');
      });
      try {
        await S.open(p);
      } catch (e) {
        ok(`${w} ${S.n}: открылся`, false, e.message.split('\n')[0]);
        continue;
      }
      await p.waitForTimeout(900);
      for (const sel of S.rows) {
        const r = await p.evaluate(probe, sel);
        if (r.none) ok(`${w} ${S.n}: ряд ${sel} на экране`, false, 'не найден');
        else ok(`${w} ${S.n}: ${sel} — без наслоений и выхода за край`, !r.bad.length, r.bad.slice(0, 4).join(' | '));
      }
      await p.screenshot({ path: path.join(SHOTS, `${S.k}-${w}.png`) });
    }
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  const f = out.filter(x => x.startsWith('FAIL')).length;
  console.log(`frw1: ${out.length - f} из ${out.length}`);
  await b.close();
  process.exit(f ? 1 : 0);
})();
