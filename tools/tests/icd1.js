// icd1 — значки шапки без повторов и с названием в подсказке (замечания автора 15.12.2026: «3 раза один и тот же значок»,
// «при наведении спустя секунды 2 можно и название кнопки показать»).
// На каждом экране (лист и вкладки персонажа всех систем, правка листа, стол, лор, Картограф, токены, массовый бой,
// мастерская, сеть, настройки) и на 1440, 1280 и 390:
//   1) в шапке (кнопки шапки, кнопки экрана #topAct, меню «⋯», нижняя полоса на узком экране) один значок — одно действие;
//   2) у каждой кнопки-значка (подпись не видна) есть название: data-tip и aria-label;
//   3) на 1440 у кнопок экрана подсказка ui-tip всплывает после 1 с наведения и показывает название.
// Снимок шапки листа GURPS на 1440 — notes/menu-witcher/impl/icons-1440.png.
// Запуск: node tools/tests/serve.js, затем node tools/tests/icd1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const path = require('path');
let pass = 0,
  fail = 0;
const ok = (n, c, d) => {
  if (c) pass++;
  else fail++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (c || d === undefined ? '' : ' — ' + d));
};
const SYS = ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e'];
const TABS = ['sheet', 'wizard', 'texts', 'journal', 'layout', 'export'];
const VIEWS = ['table', 'lore', 'maps', 'tokens', 'mass', 'gurps', 'net', 'about'];
const list = [];

// кнопки шапки с их значком и названием; «⋯» открывается, чтобы в счет вошли и спрятанные туда действия
async function probe(p) {
  await p.evaluate(() => {
    const b = document.querySelector('.mnu-bmore:not([hidden]) .mnu-bmb');
    if (b && b.getAttribute('aria-expanded') !== 'true') b.click();
  });
  const r = await p.evaluate(() => {
    const vis = x => x.offsetWidth > 0 && x.offsetHeight > 0;
    const L = [
      ...document.querySelectorAll(
        'header.top button, #topAct button, .mnu-bact button, .mnu-bmenu button, #mnuBnav button, .mnu-bnav button'
      ),
    ].filter(vis);
    const iconOf = x => {
      const u = [...x.querySelectorAll('use')].map(u => u.getAttribute('href')).join('+');
      if (u) return u;
      const s = x.querySelector('svg');
      return s ? 'svg:' + s.innerHTML.replace(/\s+/g, ' ').length : '';
    };
    // видимая подпись: текст, который на экране шире 2 px (у значков в шапке подпись спрятана)
    const shownText = x => {
      let w = 0;
      const tw = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement;
        if (el.closest('.sr-only, .badge, .bsk-n, kbd')) continue;
        const rg = document.createRange();
        rg.selectNodeContents(n);
        const R = rg.getBoundingClientRect();
        if (R.width > 2 && getComputedStyle(el).visibility !== 'hidden') w += R.width;
      }
      return w > 2;
    };
    const name = x => {
      // пункт меню «⋯» — копия кнопки экрана: имя — его подпись
      if (x.closest('.mnu-bmenu')) return x.textContent.trim();
      return (x.getAttribute('aria-label') || x.textContent || '').trim().replace(/\s+/g, ' ');
    };
    // одно действие — одно имя; пункт «⋯» и его кнопка — одно и то же, «Закрыть» у вкладок — тоже одно
    const act = x => name(x).replace(/\s*\(.*\)\s*$/, '');
    const out = L.map(x => ({
      ic: iconOf(x),
      act: act(x),
      txt: shownText(x),
      tip: x.dataset.tip || '',
      al: x.getAttribute('aria-label') || '',
      id: x.id || x.className.split(' ')[0],
      ovh: x.classList.contains('mnu-ovh'),
    }));
    return out;
  });
  await p.evaluate(() => {
    const b = document.querySelector('.mnu-bmore .mnu-bmb[aria-expanded="true"]');
    if (b) b.click();
  });
  return r;
}
function check(lab, R) {
  const by = {};
  for (const x of R) if (x.ic && x.act) (by[x.ic] = by[x.ic] || new Set()).add(x.act);
  const dup = Object.entries(by).filter(([, v]) => v.size > 1);
  ok(`${lab}: один значок — одно действие`, !dup.length, dup.map(([k, v]) => k + ' ← ' + [...v].join(' / ')).join('; '));
  // кнопка-значок: подпись не видна (пункты «⋯» подписаны текстом — их не считаем)
  const bare = R.filter(x => x.ic && !x.txt && !x.id.startsWith('mnu-bm') && !(x.tip && x.al));
  ok(
    `${lab}: у кнопок-значков есть название (data-tip и aria-label)`,
    !bare.length,
    bare.map(x => x.id + ':' + (x.al || x.tip || '?')).join(', ')
  );
  for (const x of R) if (x.ic && !x.txt) list.push([lab.split(' ')[0], x.al || x.act, x.ic.replace('#i-', ''), x.tip]);
}
async function hoverTips(p, lab) {
  const n = await p.$$eval('#topAct > button', L => L.filter(x => x.offsetWidth > 0 && x.dataset.tip).length);
  const bad = [];
  for (let i = 0; i < n; i++) {
    const b = (await p.$$('#topAct > button')).filter(Boolean)[i];
    const want = await b.evaluate(x => (x.offsetWidth > 0 ? x.dataset.tip : ''));
    if (!want) continue;
    await p.mouse.move(5, 300);
    await b.hover();
    await p.waitForTimeout(600);
    const early = await p.evaluate(() => !!document.querySelector('.ui-tip'));
    await p.waitForTimeout(1700);
    const got = await p.evaluate(() => (document.querySelector('.ui-tip') || {}).textContent || '');
    if (early || got !== want) bad.push(`${want}: ${early ? 'раньше 1 с' : got ? '«' + got + '»' : 'нет'}`);
  }
  await p.mouse.move(5, 300);
  const dbg = n
    ? ''
    : await p.evaluate(() =>
        [
          VTT.state.view,
          VTT.state.tab,
          document.querySelector('#topAct').children.length,
          document.querySelector('#topAct').innerHTML.slice(0, 200),
        ].join(' | ')
      );
  ok(`${lab}: подсказка кнопок экрана через 1 с с названием (${n})`, n > 0 && !bad.length, bad.join('; ') + dbg);
}
(async () => {
  const b = await chromium.launch();
  for (const W of process.argv[2] ? [+process.argv[2]] : [1440, 1280, 390]) {
    const p = await b.newPage({ viewport: { width: W, height: W < 500 ? 820 : 900 } });
    p.on('pageerror', e => ok(`${W}: без ошибок страницы`, false, e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.waitForTimeout(1500);
    await p.evaluate(() => document.querySelector('#wnCard')?.remove());
    // по персонажу каждой системы: новый персонаж с именем и записанный (как в shd1), иначе пустой черновик пропадает;
    // GURPS остается на этапе «создание», АвПП — на этапе «игра»: в шапке оба значка этапа
    const ids = {};
    for (const sys of SYS) {
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(700);
      await p.click('[data-pick="new"]').catch(() => {});
      await p.click(`[data-sysgo="${sys}"]`).catch(() => {});
      await p.waitForTimeout(2200);
      ids[sys] = await p.evaluate(async sys => {
        const c = VTT.state.char;
        if (!c) return '';
        c.name = 'Значков ' + sys;
        if (/gurps4|avpp/.test(sys) && c.data) c.data.phase = sys === 'avpp' ? 'play' : 'create';
        delete c.wiz;
        await window.api.charSave(c);
        return c.id;
      }, sys);
    }
    for (const sys of SYS) {
      if (!ids[sys]) {
        ok(`${W} ${sys}: персонаж создан`, false);
        continue;
      }
      for (const tab of W === 1440 ? TABS : ['sheet', 'wizard']) {
        await p.evaluate(([id, tab]) => VTT.go('char', { charId: id, tab }), [ids[sys], tab]);
        await p.waitForTimeout(900);
        check(`${W} ${sys} ${tab}`, await probe(p));
        if (W === 1440 && tab === 'sheet' && sys === 'gurps4') {
          await hoverTips(p, `${W} ${sys} ${tab}`);
          const top = await p.$('header.top');
          await top.screenshot({ path: path.join(__dirname, '..', '..', 'notes', 'menu-witcher', 'impl', 'icons-1440.png') });
        }
      }
      // правка листа: «Сохранить» и «Отмена» рядом со значками экрана
      if (['fom2', 'gurps4'].includes(sys)) {
        await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), ids[sys]);
        await p.waitForTimeout(700);
        await p.click('[data-act="edit"]').catch(() => {});
        await p.waitForTimeout(700);
        check(`${W} ${sys} правка`, await probe(p));
        await p.click('[data-act="editcancel"]').catch(() => {});
        await p.waitForTimeout(400);
      }
    }
    for (const v of ['home', ...VIEWS]) {
      await p.evaluate(v => VTT.go(v), v);
      await p.waitForTimeout(1300);
      check(`${W} ${v}`, await probe(p));
    }
    await p.close();
  }
  await b.close();
  // список «где — действие — значок — подсказка» без повторов
  const seen = new Set();
  const out = list.filter(x => {
    const k = x.join('|');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  require('fs').writeFileSync(
    path.join(__dirname, '..', '..', 'notes', 'menu-witcher', 'impl', 'icons-list.txt'),
    out.map(x => x.join(' — ')).join('\n') + '\n'
  );
  console.log(`icd1: ${pass} из ${pass + fail}`);
  process.exit(fail ? 1 : 0);
})();
