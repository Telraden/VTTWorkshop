// Встроенные макеты 12.12.2026: печать GURPS (страница 3 — заклинания, техники, снаряжение; тексты в заполненном листе),
// «Боевой» и «Краткий» GURPS с заклинаниями (у не-заклинателя блок не рисуется), вкладка «Бой», журнал и календарь
// в «Одной странице» GURPS и «Вкладках» D&D и PF2e, 8 частей тела куклы в защите и бланке, доставка нового вида
// нетронутым копиям макета у персонажа (prevTemplates.byId, tplRev). Маг АвПП.
// Запуск (нужен сервер на 8765): node tools/tests/lay1.js [--shots] [--print] — снимки в design/shots/layouts/; --print — только печать
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const PRINT = process.argv.includes('--print'),
  SHOTS = process.argv.includes('--shots'),
  DIR = path.join(__dirname, '../../design/shots/layouts');
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  if (SHOTS) fs.mkdirSync(DIR, { recursive: true });
  const ctx0 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx0.newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // маг АвПП: Магичность 3, Запас сил (Мана), 18 заклинаний, техники, снаряжение, тексты; воин GURPS без заклинаний.
  // У мага — копии прежних «Боевого» и печати (как у персонажа до этой версии), у воина — измененная пользователем копия
  const info = await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      G = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(A),
      cp = n => {
        const x = JSON.parse(JSON.stringify(n));
        delete x.src;
        x.points = 4;
        return x;
      },
      mg = cp(L.traits.find(t => /^Magery/.test(t.name)));
    mg.levels = 3;
    delete mg.points;
    const want = ['Fireball', 'Ice Dagger', 'Lightning', 'Minor Healing', 'Light', 'Create Fire', 'Shape Fire', 'Ignite Fire'];
    const sp = want.map(n => L.spells.find(s => s.name === n)).filter(Boolean);
    for (const s of L.spells) if (sp.length < 18 && !sp.includes(s) && !(s.prereqs || s.prereq)) sp.push(s);
    const tech = (L.skills || [])
        .filter(s => s.tech)
        .slice(0, 4)
        .map(cp),
      sk = ['Staff', 'Thaumatology', 'Alchemy', 'First Aid', 'Stealth', 'Riding']
        .map(n => (L.skills || []).find(s => s.name === n))
        .filter(Boolean)
        .map(cp),
      eq = (L.equipment || [])
        .filter(e => !e.children && e.name)
        .slice(0, 14)
        .map(e => ({ ...JSON.parse(JSON.stringify(e)), equipped: true })),
      old = (S, id) => {
        const t = JSON.parse(JSON.stringify(S.templates.find(x => x.id === id)));
        delete t.builtin;
        t.id = 'u' + Math.random().toString(36).slice(2);
        return t;
      },
      // прежний вид — по подписи в prevTemplates.byId: строится обратно из текущего макета не нужен, берется первая подпись
      prevOf = (S, id) => {
        const sig = JSON.parse(S.prevTemplates.byId[id][0]),
          t = old(S, id);
        t.pages = sig.map(([title, bg, , items], k) => ({
          id: 'pp' + k,
          title,
          ...(bg ? { bg } : {}),
          items: items.map(([type, x, y, w, h, ps], j) => ({
            id: 'i' + k + '_' + j,
            type,
            x,
            y,
            w,
            h,
            p: Object.fromEntries(
              (ps ? ps.split('&') : []).map(kv => {
                const i = kv.indexOf('=');
                return [kv.slice(0, i), JSON.parse(kv.slice(i + 1))];
              })
            ),
          })),
        }));
        return t;
      };
    const texts = VTT.DEFAULT_TEXTS().map((t, i) => ({
      ...t,
      html: `<p>${t.title}: маг вырос в Даларане, учился у Кирин-Тора, ушел странствовать после войны. Строка ${i + 1}.</p>`,
    }));
    const d = {
      total: 400,
      tl: 3,
      attrs: { iq: 5 },
      traits: [{ name: 'Запас сил 20 (Мана)', points: 60 }, mg],
      skills: [...sk, ...tech],
      spells: sp.map(cp),
      equip: eq,
      conds: [],
    };
    GURPS4.calc(d);
    await api.charSave({
      id: 'lay1-m',
      name: 'Маг Лэй',
      system: 'avpp',
      data: d,
      texts,
      tpl: { screen: prevOf(A, 'gurps-fight'), print: prevOf(A, 'gurps-print') },
      updated: new Date().toISOString(),
    });
    // воин: прежний «Краткий», но пользователь сдвинул блок — копия своя и не меняется
    const ws = prevOf(G, 'gurps-short');
    ws.pages[0].items[0].h += 1;
    const d2 = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] };
    GURPS4.calc(d2);
    await api.charSave({
      id: 'lay1-w',
      name: 'Воин Лэй',
      system: 'gurps4',
      data: d2,
      tpl: { screen: ws },
      updated: new Date().toISOString(),
    });
    return { tech: tech.length, sp: sp.length, eq: eq.length };
  });
  ok('маг: заклинания, техники и снаряжение есть', info.sp >= 10 && info.tech >= 1 && info.eq >= 5, JSON.stringify(info));
  await p.reload();
  await W(1500);
  const open = async name => {
    await p.click('#goHome').catch(() => {});
    await W(500);
    await p.click(`.copen >> text=${name}`);
    await W(1400);
    // вид листа «Новый» открывает «Инвентарь»: проверки — про первую вкладку макета
    await p.evaluate(() => {
      const c = VTT.state.char,
        pg = c && c.tpl && c.tpl.screen && c.tpl.screen.pages[0],
        b = pg && document.querySelector('[data-ptab="' + pg.id + '"]');
      if (b) b.click();
    });
    await W(500);
  };
  const tplOf = id => p.evaluate(async id => (await api.charLoad(id)).tpl, id);
  // ---------- доставка нового вида ----------
  await open('Маг Лэй');
  let st = await p.evaluate(() => {
    const c = VTT.state.char;
    return {
      title: c.tpl.screen.pages[0].title,
      types: c.tpl.screen.pages[0].items.map(i => i.type),
      pp: c.tpl.print.pages.length,
      rev: c.tplRev,
    };
  });
  ok(
    'маг: прежний «Боевой» стал новым (вкладка «Бой», техники и заклинания)',
    st.title === 'Бой' && st.types.includes('gurps.spells') && st.types.includes('gurps.techniques'),
    JSON.stringify(st)
  );
  ok('маг: прежняя печать стала новой (3 страницы)', st.pp === 3);
  ok(
    'маг: на листе блок заклинаний и плитки СП (8 частей тела куклы и ЖВО)',
    !!(await p.$('.w-gurps\\.spells .g-sk')) && (await p.$$('.g-drt-i')).length === 9
  );
  const tiles = await p.$$eval('.g-drt-i small', x => x.map(y => y.textContent));
  ok(
    'плитки СП: голова, шея, торс, ЖВО, руки, кисти, пах, ноги, ступни',
    tiles.join(',') === 'Голова,Шея,Торс,ЖВО,Руки,Кисти,Пах,Ноги,Ступни',
    tiles.join(',')
  );
  await open('Воин Лэй');
  st = await p.evaluate(() => VTT.state.char.tpl.screen.pages[0].items.map(i => i.type));
  ok('воин: своя копия «Краткого» не тронута (без заклинаний)', !st.includes('gurps.spells'), st.join(','));
  // «Боевой» и «Краткий» у не-заклинателя: блок заклинаний пуст и не рисуется
  for (const id of ['gurps-fight', 'gurps-short']) {
    await p.evaluate(async id => {
      const S = await VTT.Sys.get('gurps4'),
        c = VTT.state.char,
        t = JSON.parse(JSON.stringify(S.templates.find(x => x.id === id)));
      delete t.builtin;
      c.tpl.screen = t;
      await api.charSave(c);
    }, id);
    await open('Воин Лэй');
    // техники у воина есть всегда: доступные от навыков и «Общие приемы» (gurps-tech-auto.js, 14.12.2026)
    ok(`воин, ${id}: блока заклинаний нет на листе`, !(await p.$('.w-gurps\\.spells')));
  }
  // ---------- снимки макетов: 1440 и 390, светлая и темная ----------
  const LAY = [
    ['avpp', 'Маг Лэй', 'gurps-fight'],
    ['avpp', 'Маг Лэй', 'gurps-short'],
    ['avpp', 'Маг Лэй', 'gurps-one'],
    ['gurps4', 'Воин Лэй', 'gurps-fight'],
    ['dnd2024', null, 'dnd-tabs'],
    ['dnd2024', null, 'dnd-fight'],
    ['pf2e', null, 'pf2-tabs'],
    ['pf2e', null, 'pf2-fight'],
    ['fom2', null, 'fom2-fight'],
  ];
  // персонажи D&D, PF2e, FoM2 — пустые новые, макет ставится тот же способ
  for (const [sys] of LAY.filter(x => !x[1]))
    await p.evaluate(async sys => {
      const id = 'lay1-' + sys;
      if (await api.charLoad(id).catch(() => null)) return;
      const S = await VTT.Sys.get(sys),
        E = VTT.ENGINES ? VTT.ENGINES[S.engine] : null;
      await api.charSave({ id, name: 'Лэй ' + sys, system: sys, data: E && E.blank ? E.blank(S) : {}, updated: new Date().toISOString() });
    }, sys);
  const setTpl = (cid, sys, id) =>
    p.evaluate(
      async ([cid, sys, id]) => {
        const S = await VTT.Sys.get(sys),
          c = await api.charLoad(cid),
          t = JSON.parse(JSON.stringify(S.templates.find(x => x.id === id)));
        delete t.builtin;
        c.tpl = { ...(c.tpl || {}), screen: t };
        await api.charSave(c);
      },
      [cid, sys, id]
    );
  const cidOf = (sys, name) => (name === 'Маг Лэй' ? 'lay1-m' : name === 'Воин Лэй' ? 'lay1-w' : 'lay1-' + sys);
  const nameOf = (sys, name) => name || 'Лэй ' + sys;
  const bad = [];
  for (const vw of PRINT ? [] : [1440, 390])
    for (const th of ['light', 'dark']) {
      await p.setViewportSize({ width: vw, height: vw > 500 ? 900 : 800 });
      await p.evaluate(th => localStorage.setItem('vtt:appTheme', th), th);
      for (const [sys, nm, id] of LAY) {
        await setTpl(cidOf(sys, nm), sys, id);
        await p.reload();
        await W(1200);
        await open(nameOf(sys, nm));
        // вкладка «Журнал», если есть
        const jt = await p.$('[data-ptab="jt"]');
        if (jt) {
          await jt.click();
          await W(600);
        }
        const over = await p.evaluate(() => {
          const out = [];
          document.querySelectorAll('.tg > .w').forEach(w => {
            const r = w.getBoundingClientRect();
            w.querySelectorAll('h3, table, p, .g-drt').forEach(e => {
              const q = e.getBoundingClientRect();
              if (q.width && (q.right > r.right + 2 || q.left < r.left - 2)) out.push(w.dataset.wid + ':' + e.tagName);
            });
          });
          return out.slice(0, 5);
        });
        if (over.length) bad.push(`${vw} ${th} ${id}: ${over.join(' ')}`);
        if (SHOTS)
          await p.screenshot({
            path: path.join(DIR, `${id}${nm === 'Воин Лэй' ? '-warrior' : ''}${jt ? '-journal' : ''}-${vw}-${th}.png`),
            fullPage: true,
          });
      }
    }
  ok('макеты: ничего не вылезает за рамку блока по ширине (1440, 390, две темы)', !bad.length, bad.slice(0, 6).join(' | '));
  // ---------- печать A4: маг АвПП, заполненный лист и бланк ----------
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.evaluate(() => localStorage.setItem('vtt:appTheme', 'light'));
  await p.reload();
  await W(1200);
  await open('Маг Лэй');
  await p.emulateMedia({ media: 'print' });
  for (const blank of [false, true]) {
    await p.evaluate(blank => {
      window.__pd = null;
      api.printPdf = () => new Promise(r => (window.__pd = r));
      const c = VTT.state.char,
        S = VTT.state.sys,
        t = blank ? JSON.parse(JSON.stringify(S.templates.find(x => x.id === 'gurps-blank'))) : c.tpl.print;
      VTT.printSheet({ c, S, t, blank, name: 'x' });
    }, blank);
    await W(1500);
    const pg = await p.$$('#print .cvp');
    const ov = await p.$$eval('#print .cvp .w.over', x => x.map(w => w.className + ' ' + w.dataset.wid));
    const fit = await p.$$eval('#print .cvp .w.fit', x => x.map(w => w.dataset.wid + ' ' + (w.querySelector('.w-in').style.zoom || '')));
    ok(
      `печать ${blank ? 'бланка' : 'листа'}: ${pg.length} страницы, ничего не вылезает (${fit.length ? 'ужаты: ' + fit.join(', ') : 'без ужатия'})`,
      pg.length === 3 && !ov.length,
      ov.join(' | ')
    );
    if (!blank) {
      const has = await p.evaluate(() =>
        ['gurps.spells', 'gurps.techniques', 'gurps.equip', 'gurps.texts'].map(
          t => !!document.querySelector(`#print .w-${t.replace('.', '\\.')}`)
        )
      );
      ok('лист: заклинания, техники, снаряжение и тексты в печати', has.every(Boolean), has.join(','));
    } else {
      const n = await p.$$eval('#print .g-drt-b .g-drt-i', x => x.map(y => y.textContent.replace('СП: ', '')));
      ok('бланк: поля СП по 8 частям тела', n.join(',') === 'Голова,Шея,Торс,Руки,Кисти,Пах,Ноги,Ступни', n.join(','));
    }
    if (SHOTS)
      for (let i = 0; i < pg.length; i++)
        await pg[i].screenshot({ path: path.join(DIR, `print-${blank ? 'blank' : 'filled'}-avpp-mage-p${i + 1}.png`) });
    await p.evaluate(() => window.__pd && window.__pd(null));
    await W(500);
  }
  await p.emulateMedia({ media: 'screen' });
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
