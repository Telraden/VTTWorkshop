// Проверка перекладки стилей (аудит 4, п. 5): вычисленные стили всех элементов основных экранов до и после правки CSS.
// node tools/tests/css-same.js save <папка>   — снять отпечаток (до правки), по файлу на экран
// node tools/tests/css-same.js check <папка>  — сравнить с ним (после правки): код 1 и список элементов и свойств, если что-то
// поменялось. Экраны: главная, системы, настройки, листы GURPS, АвПП (все вкладки), D&D, PF2e, FoM2, мастер создания, лавка,
// компендиумы, лор, хроника, стол, Картограф; 1440 и 390, темная и светлая тема. Переходы и анимации выключены.
// Нужен сервер на 8765.
const fs = require('fs');
const { chromium } = require('playwright');
const [mode, file] = process.argv.slice(2);
if (!['save', 'check'].includes(mode) || !file) {
  console.log('node tools/tests/css-same.js save|check <папка>');
  process.exit(2);
}
const dump = () => {
  const NOSTYLE = /^(SCRIPT|LINK|STYLE|META|TEMPLATE|NOSCRIPT)$/;
  const out = {},
    skip = /^(transition|animation|caret|will-change|cursor)/;
  const path = el => {
    const p = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      // номер среди видимых соседей: новый <script> в index.html (другой модуль) путь не сдвигает
      const i = e.parentElement ? [...e.parentElement.children].filter(x => !NOSTYLE.test(x.tagName)).indexOf(e) : 0;
      p.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ':' + i);
    }
    return p.join('>');
  };
  for (const el of document.querySelectorAll('body *')) {
    if (NOSTYLE.test(el.tagName)) continue;
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    const cs = getComputedStyle(el),
      o = [];
    for (let k = 0; k < cs.length; k++) {
      const n = cs[k];
      if (!skip.test(n)) o.push(n + ':' + cs.getPropertyValue(n));
    }
    out[path(el) + '|' + (el.className && el.className.baseVal === undefined ? el.className : '')] = o.join('\u0001');
  }
  return out;
};
(async () => {
  const b = await chromium.launch(),
    errs = [],
    diffs = [];
  let screens = 0,
    elems = 0;
  if (mode === 'save') fs.mkdirSync(file, { recursive: true });
  // экран целиком в памяти не держим: снятое сразу пишется в файл (save) или сверяется с файлом (check)
  const take = (name, cur) => {
    screens++;
    elems += Object.keys(cur).length;
    const f = require('path').join(file, name.replace(/[^\w@.-]+/g, '_') + '.json');
    if (mode === 'save') return fs.writeFileSync(f, JSON.stringify(cur));
    // снятое при сверке — рядом, в <папка>-now: его можно сравнить еще раз без браузера
    fs.mkdirSync(file + '-now', { recursive: true });
    fs.writeFileSync(require('path').join(file + '-now', require('path').basename(f)), JSON.stringify(cur));
    if (!fs.existsSync(f)) return diffs.push(`${name}: экрана не было в отпечатке`);
    const A = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const k of Object.keys(A)) {
      if (cur[k] === undefined) {
        diffs.push(`${name}: нет элемента ${k.slice(-120)}`);
        continue;
      }
      if (A[k] === cur[k]) continue;
      const a = Object.fromEntries(A[k].split('\u0001').map(x => [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)])),
        c = Object.fromEntries(cur[k].split('\u0001').map(x => [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)]));
      const d = Object.keys({ ...a, ...c }).filter(n => a[n] !== c[n]);
      // тот же набор свойств в другом порядке — не различие
      if (!d.length) continue;
      diffs.push(
        `${name}: ${k.slice(-120)} — ${d
          .slice(0, 6)
          .map(n => `${n}: ${a[n]} → ${c[n]}`)
          .join('; ')}`
      );
    }
    for (const k of Object.keys(cur)) if (A[k] === undefined) diffs.push(`${name}: новый элемент ${k.slice(-120)}`);
  };
  for (const theme of ['dark', 'light'])
    for (const vw of [1440, 390]) {
      const tag = `${vw}-${theme}`;
      const p = await (await b.newContext({ viewport: { width: vw, height: vw > 500 ? 900 : 800 } })).newPage();
      p.on('pageerror', e => errs.push(tag + ': ' + e.message));
      p.on('dialog', d => d.accept());
      const W = (ms = 500) => p.waitForTimeout(ms);
      const snap = async n => {
        await W(500);
        await p.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' }).catch(() => {});
        await W(100);
        take(`${n}@${tag}`, await p.evaluate(dump));
      };
      // одинаковые данные при каждом прогоне: случайность по зерну, время остановлено
      await p.addInitScript(() => {
        let s = 7;
        Math.random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
      });
      await p.goto('http://localhost:8765/index.html');
      await p.evaluate(t => {
        localStorage.clear();
        localStorage.setItem('vtt:appTheme', t);
      }, theme);
      await p.reload();
      await W(2000);
      await p.evaluate(async () => {
        for (const [id, sys, o] of [
          ['cs-g', 'gurps4', null],
          ['cs-a', 'avpp', { race: 'дворф', cls: 'воин' }],
        ]) {
          const S = await VTT.Sys.get(sys),
            L = await GURPS4.lib(S);
          const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] };
          if (o) {
            d.origin = o;
            GURPS4.applyOrigin(S, d);
          }
          for (const n of ['Broadsword', 'Shield', 'Brawling'])
            for (const x of L.skills.filter(s => s.name === n || s.en === n).slice(0, 1)) {
              const c = JSON.parse(JSON.stringify(x));
              delete c.src;
              c.points = 4;
              d.skills.push(c);
            }
          for (const x of L.equipment.slice(0, 6)) {
            const c = JSON.parse(JSON.stringify(x));
            delete c.src;
            d.equip.push(c);
          }
          GURPS4.calc(d);
          await api.charSave({
            id,
            name: sys === 'avpp' ? 'Дворф-воин' : 'Наемник',
            system: sys,
            data: d,
            facts: [],
            updated: '2026-12-13T00:00:00.000Z',
          });
        }
        for (const [id, sys] of [
          ['cs-d', 'dnd2024'],
          ['cs-p', 'pf2e'],
          ['cs-f', 'fom2'],
        ]) {
          const S = await VTT.Sys.get(sys),
            E = VTT.Sys.eng(S),
            d = E && E.blank ? E.blank(S) : {};
          await api.charSave({ id, name: 'Проба ' + sys, system: sys, data: d, facts: [], updated: '2026-12-13T00:00:00.000Z' });
        }
      });
      await p.reload();
      await W(1500);
      await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
      for (const v of ['home', 'systems', 'about']) {
        await p.evaluate(v => VTT.go(v), v).catch(() => {});
        await W(900);
        await snap(v);
      }
      for (const id of ['cs-g', 'cs-a', 'cs-d', 'cs-p', 'cs-f']) {
        await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet' }), id);
        await W(1500);
        const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab).filter(Boolean));
        if (!tabs.length) await snap(id);
        for (const t of tabs) {
          await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
          await snap(`${id}-${t}`);
        }
      }
      await p.evaluate(() => VTT.go('char', { charId: 'cs-g', tab: 'wizard' }));
      await W(1500);
      await snap('wizard');
      await p.evaluate(() => VTT.go('char', { charId: 'cs-a', tab: 'sheet' }));
      await W(1200);
      await p.evaluate(() => VTT.Rules.compendium('', 'item', { side: true }));
      await W(1200);
      await snap('shop');
      await p.evaluate(() => document.querySelector('#cpSide .cp-x') && document.querySelector('#cpSide .cp-x').click());
      for (const sys of ['gurps4', 'dnd2024', 'pf2e']) {
        await p.evaluate(s => VTT.Rules.compendium('', '', { sys: s }), sys).catch(() => {});
        await W(1500);
        await snap('comp-' + sys);
        await p.keyboard.press('Escape');
        await W(400);
      }
      for (const v of ['lore', 'chron', 'table', 'maps']) {
        await p.evaluate(v => VTT.go(v), v).catch(() => {});
        await W(1800);
        await snap(v);
      }
      await p.close();
    }
  await b.close();
  if (errs.length) diffs.push('ошибки страницы: ' + errs.join(' | '));
  if (mode === 'save') {
    console.log(`css-same: снято экранов ${screens}, элементов ${elems}` + (errs.length ? '; ' + diffs.join(' | ') : ''));
    return;
  }
  console.log(diffs.slice(0, 80).join('\n'));
  console.log(diffs.length ? `css-same: РАЗЛИЧИЙ ${diffs.length}` : `css-same: OK, экранов ${screens}, стили те же`);
  process.exitCode = diffs.length ? 1 : 0;
})();
