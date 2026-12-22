// Экраны вне стола 0.043 (аудит интерфейса): «Создание» (итог без «готово» при пустом, переход к шагу из итога, шаги,
// на которых не были, не зеленые, «Не указано имя»), АвПП без пустого шага «Шаблоны», описание систем в окне выбора, кнопка «i»
// в библиотеке черт, пустой черновик не остается на главной, меню «⋯» и «Новый персонаж» на узком экране, вкладки листа
// и кампаний с ролями, шапка листа ниже, конструктор врагов («Поставить на стол», крестик окна, урон по-русски),
// компендиум строкой фильтров, «Что нового» без наложения, ползунки настроек без чужих делений, подписи лора и текстов.
// Запуск: node tools/tests/scr2.js (нужен сервер на 8765).
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v, info = '') => out.push((v ? 'OK   ' : 'FAIL ') + n + (v || !info ? '' : ' — ' + info));
  const page = async w => {
    const p = await (await b.newContext({ viewport: { width: w, height: w > 500 ? 900 : 844 } })).newPage();
    p.on('pageerror', e => errs.push(w + ' PE ' + e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(6000);
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(() => {
      const t = document.querySelector('.tour [data-tour="skip"]');
      if (t) t.click();
      document.querySelectorAll('#mdl,#wnCard').forEach(x => x.remove());
    });
    return p;
  };
  const W = (p, ms) => p.waitForTimeout(ms);
  const home = async p => {
    await p.click('#goHome').catch(() => {});
    await W(p, 700);
  };
  const newChar = async (p, sys) => {
    await home(p);
    await p.click('[data-pick="new"]');
    await W(p, 400);
    await p.click(`[data-sysgo="${sys}"]`);
    await W(p, 1600);
  };
  try {
    const p = await page(1440);
    // ---------- выбор системы ----------
    await home(p);
    await p.click('[data-pick="new"]');
    await W(p, 500);
    const sp = await p.evaluate(() => {
      const a = document.querySelector('[data-sysgo="avpp"]');
      return { d: a && (a.querySelector('.sys-d') || {}).textContent, dash: a && getComputedStyle(a).borderTopStyle };
    });
    ok('выбор системы: у АвПП есть описание и рамка без пунктира', /Warcraft/.test(sp.d || '') && sp.dash !== 'dashed', JSON.stringify(sp));
    await p.keyboard.press('Escape');
    await W(p, 300);
    // ---------- «Создание» GURPS ----------
    await newChar(p, 'gurps4');
    const st0 = await p.$$eval('.wz-s', x => x.map(y => y.dataset.step + (y.classList.contains('ok') ? '+' : '')));
    ok('шаги, на которых не были, не отмечены зеленым', !st0.some(s => /^(attrs|traits|skills)\+/.test(s)), st0.join());
    await p.click('.wz-s[data-step="done"]');
    await W(p, 600);
    const sum = await p.evaluate(() => ({
      t: document.querySelector('.wz-list').textContent,
      todo: document.querySelectorAll('.wz-list li.todo').length,
      fix: document.querySelectorAll('.wz-list .wz-fix').length,
      fin: (document.querySelector('[data-wzfinish]') || {}).textContent,
    }));
    ok(
      'итог: «Не указано имя» вместо «У персонажа есть имя»',
      /Не указано имя|Нет имени/.test(sum.t) && !/У персонажа есть имя/.test(sum.t),
      sum.t.slice(0, 120)
    );
    ok('итог: «потрачено 0 из 150» — «еще не распределены», не галочка', sum.todo >= 1 && /еще не распределены/.test(sum.t));
    ok('итог: одно название действия — «Начать игру»', /Начать игру/.test(sum.fin || ''), sum.fin);
    await p.click('.wz-list .wz-fix >> nth=0');
    await W(p, 500);
    ok('итог: красный пункт ведет к шагу', (await p.$eval('.wz-s.on', x => x.dataset.step)) === 'name');
    await p.click('.wz-s[data-step="attrs"]');
    await W(p, 400);
    ok('«ход 5 ярд.» без двух точек', !(await p.evaluate(() => /ярд\.\./.test(document.querySelector('.wz-body').textContent))));
    await p.click('.wz-s[data-step="traits"]');
    await W(p, 600);
    const lib = await p.evaluate(() => ({
      ph: document.querySelector('.gq').placeholder,
      info: document.querySelectorAll('.g-lib .g-info').length,
      dup: [...document.querySelectorAll('.g-lib .nm2')].some(n => {
        const r = n.querySelector('span').textContent,
          e = n.querySelector('small').textContent;
        return e && r.includes('(' + e + ')');
      }),
    }));
    ok('черты: подсказка поиска про русское и английское название', /русское или английское/.test(lib.ph), lib.ph);
    ok('черты: кнопка «i» в строках библиотеки', lib.info > 10, String(lib.info));
    ok('черты: английское имя не повторяется дважды', !lib.dup);
    await p.click('.g-lib .g-info >> nth=0');
    await W(p, 300);
    ok('«i» показывает описание', !!(await p.$('.ipop')));
    await p.mouse.click(5, 300);
    // ---------- пустой черновик ----------
    await home(p);
    const names = await p.$$eval('.clist .citem b', x => x.map(y => y.textContent));
    ok('главная: «Создание» без правок не оставляет «Без имени»', !names.includes('Без имени'), names.join());
    const h = await p.evaluate(() => ({
      h1: !!document.querySelector('.home h1'),
      tl: (document.querySelector('#ctabs') || {}).getAttribute && document.querySelector('#ctabs').getAttribute('role'),
      tab: (document.querySelector('#ctabs .ctab') || { getAttribute: () => '' }).getAttribute('aria-selected'),
      hs: document.querySelector('#hsort').getAttribute('aria-label'),
      hq: document.querySelector('#hq').getAttribute('aria-label'),
      // главная с 0.047c (общее меню): «Новый персонаж» — одна кнопка в строке поиска, плитки нет; прежде строка
      // ([data-newh]) пряталась на 1440, чтобы не дублировать плитку. Считаются видимые кнопки «Новый персонаж»
      newh: [...document.querySelectorAll('.home button, .home a')].filter(x => /Новый персонаж/.test(x.textContent) && x.offsetParent)
        .length,
    }));
    ok(
      'главная: заголовок h1, вкладки кампаний с ролями, подписи поиска и порядка',
      h.h1 && h.tl === 'tablist' && h.tab === 'true' && h.hs && h.hq,
      JSON.stringify(h)
    );
    ok('главная 1440: «Новый персонаж» — одна кнопка, без дубля', h.newh === 1, String(h.newh));
    // ---------- лист ----------
    await newChar(p, 'gurps4');
    await p.fill('[data-c="name"]', 'Проверка');
    await p.dispatchEvent('[data-c="name"]', 'change');
    await W(p, 300);
    await p.click('[data-tab="sheet"]');
    await W(p, 900);
    // вид листа «Новый» открывает «Инвентарь»: вкладки — .wv-tabs; атрибуты — на первой вкладке макета
    const tl0 = await p.evaluate(() => ({
      role: !!document.querySelector('#view [role="tablist"]'),
      sel: !!document.querySelector('#view [role="tablist"] [role="tab"][aria-selected="true"]'),
    }));
    await p.evaluate(() => {
      const pg = VTT.state.char.tpl && VTT.state.char.tpl.screen && VTT.state.char.tpl.screen.pages[0],
        b = pg && document.querySelector('[data-ptab="' + pg.id + '"]');
      if (b) b.click();
    });
    await W(p, 600);
    const sh = await p.evaluate(() => {
      const hero = document.querySelector('.blk.hero'),
        tabs = document.querySelector('#view [role="tablist"]');
      return {
        hh: hero ? Math.round(hero.getBoundingClientRect().height) : 0,
        ph: hero ? Math.round(hero.querySelector('.portrait').getBoundingClientRect().height) : 0,
        role: tabs && tabs.getAttribute('role'),
        sel: !!document.querySelector('#view [role="tablist"] [role="tab"][aria-selected="true"]'),
        rail: document.querySelectorAll('.srail [data-ptab]').length,
        aria: [...document.querySelectorAll('.g-attrs .roll')].map(x => x.getAttribute('aria-label')).join('|'),
      };
    });
    ok('шапка листа: портрет 96 и блок ниже 150px', sh.ph <= 100 && sh.hh < 150, JSON.stringify(sh));
    ok('вкладки листа: tablist и aria-selected (вид «Новый» и вкладка макета)', tl0.role && tl0.sel && sh.role === 'tablist' && sh.sel);
    ok('навигация листа не задублирована колонкой значков', sh.rail === 0);
    ok('броски атрибутов подписаны: «Бросок: Сила 10»', /Бросок: Сила 10/.test(sh.aria), sh.aria);
    // ---------- тексты ----------
    await p.click('[data-tab="texts"]');
    await W(p, 700);
    const tx = await p.evaluate(() => ({
      v: (document.querySelector('[data-act="hist"]') || {}).textContent || '',
      // подсказка — data-tip (ui-tip.js) или прежний title
      c: (b => (b ? b.dataset.tip || b.title || '' : ''))(document.querySelector('[data-act="check"]')),
    }));
    ok('«Тексты»: «Версии» и подсказка у «Проверить»', /^Версии/.test(tx.v.trim()) && tx.c.length > 10, JSON.stringify(tx));
    // ---------- конструктор врагов ----------
    await home(p);
    await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-foe]'));
    await W(p, 900);
    await p.click('[data-fmgo="char"]');
    await W(p, 900);
    const fm = await p.evaluate(() => ({
      x: !!document.querySelector('#mdl .mdl-x'),
      place: !!document.querySelector('[data-fmgo="place"]'),
      dmg: [...document.querySelectorAll('.fm-w li')].map(x => x.textContent).join(' | '),
    }));
    ok('конструктор врагов: крестик окна на месте после перерисовки', fm.x);
    ok('конструктор врагов: «Поставить на стол» у созданного врага', fm.place);
    ok('конструктор врагов: урон по-русски', fm.dmg && !/\d (cut|cr|imp|pi)\b/.test(fm.dmg), fm.dmg.slice(0, 100));
    await p.click('[data-fmgo="place"]');
    await W(p, 700);
    const onT = await p.evaluate(async () => {
      const st = await api.kvGet('table', null).catch(() => null);
      return JSON.stringify(st || '').length;
    });
    ok('«Поставить на стол» без ошибок', !errs.length, errs.join(' | ') + ' ' + onT);
    await p.keyboard.press('Escape');
    // ---------- компендиум ----------
    await p.keyboard.press('Control+q');
    await W(p, 1200);
    const cp = await p.evaluate(() => {
      const t = document.querySelector('.cp-tabs'),
        bt = t && t.querySelector('button');
      return { chips: t && t.classList.contains('cp-chips'), h: bt ? Math.round(bt.getBoundingClientRect().height) : 0 };
    });
    ok('компендиум: разделы строкой кнопок-фильтров высотой около 32px', cp.chips && cp.h <= 36, JSON.stringify(cp));
    await p.keyboard.press('Escape');
    await W(p, 300);
    // ---------- «Что нового» ----------
    await p.evaluate(async () => (await import('./welcome.js')).Welcome.whatsNew());
    await W(p, 600);
    const wn = await p.evaluate(() => {
      const a = document.querySelector('.wn-tog').getBoundingClientRect(),
        x = document.querySelector('#mdl .mdl-x').getBoundingClientRect();
      return !(a.right > x.left && a.left < x.right && a.bottom > x.top && a.top < x.bottom);
    });
    ok('«Что нового»: «Все версии» не под крестиком', wn);
    await p.keyboard.press('Escape');
    // ---------- настройки: ползунки ----------
    await p.evaluate(() => VTT.go('about'));
    await W(p, 900);
    const rg = await p.evaluate(() =>
      [...document.querySelectorAll('input[data-qset="scale"], input[data-qset="sheetText"]')].map(r => {
        const w = r.closest('.rng');
        return w ? [...w.querySelectorAll('.rng-t i')].map(i => i.textContent).join(',') : '';
      })
    );
    // 14.12.2026: ползунок как на столе, деления — настоящие значения 80…140, а не общая подпись 0–100
    ok(
      'настройки: у масштаба и размера текста деления 80…140, не 0–100',
      rg.length === 2 && rg.every(x => x === '80,95,110,125,140'),
      JSON.stringify(rg)
    );
    // ---------- лор ----------
    await p.evaluate(() => VTT.go('lore'));
    await W(p, 900);
    const lr = await p.evaluate(() => document.querySelector('#view').textContent);
    ok('лор: «Мир» вместо «Сеттинг» в подписях', /Мир/.test(lr) && !/Сеттинг/.test(lr));
    await p.close();

    // ---------- узкий экран ----------
    const q = await page(390);
    await home(q);
    const m = await q.evaluate(() => ({
      imp: getComputedStyle(document.querySelector('#imp')).display,
      more: getComputedStyle(document.querySelector('[data-hmore]')).display,
      // главная с 0.047c (общее меню): «Новый персонаж» — одна кнопка в строке поиска, плитки нет; прежде строка
      // ([data-newh]) пряталась на 1440, чтобы не дублировать плитку. Считаются видимые кнопки «Новый персонаж»
      newh: [...document.querySelectorAll('.home button, .home a')].filter(x => /Новый персонаж/.test(x.textContent) && x.offsetParent)
        .length,
    }));
    ok(
      'главная 390: импорт и копии — в меню «⋯», «Новый персонаж» в строке',
      m.imp === 'none' && m.more !== 'none' && m.newh === 1,
      JSON.stringify(m)
    );
    await q.click('[data-hmore]');
    await W(q, 200);
    ok('меню «⋯» открывается', (await q.$$('.h-menu:not([hidden]) [data-hproxy]')).length === 4);
    await q.keyboard.press('Escape');
    await q.click('.home [data-pick="new"]');
    await W(q, 500);
    ok('«Новый персонаж» в строке открывает выбор системы', !!(await q.$('[data-sysgo]')));
    await q.click('[data-sysgo="avpp"]');
    await W(q, 1800);
    ok('АвПП без своих шаблонов: шага «Шаблоны» нет', !(await q.$('.wz-s[data-step="tpl"]')));
    await q.keyboard.press('Control+q');
    await W(q, 1200);
    const cq = await q.evaluate(() => {
      const r = document.querySelector('.cp-r'),
        t = document.querySelector('.cp-tabs');
      const a = r.getBoundingClientRect(),
        c = t.getBoundingClientRect();
      return { over: a.top < c.bottom && a.bottom > c.top && r.textContent.trim().length > 0, txt: r.textContent.slice(0, 40) };
    });
    ok('компендиум 390: подсказка не поверх разделов и без «слева»', !cq.over && !/слева/.test(cq.txt), JSON.stringify(cq));
    const ov = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok('390: без прокрутки вбок', ov <= 1, String(ov));
    await q.close();
  } catch (e) {
    ok(
      'прогон без исключений',
      false,
      e.message.split('\n')[0] +
        ' @ ' +
        String(e.stack)
          .split('\n')
          .filter(l => /scr2\.js/.test(l))
          .join(' ')
    );
  }
  await b.close();
  console.log(out.join('\n'));
  if (errs.length) console.log('Ошибки страницы:\n' + errs.join('\n'));
  const bad = out.filter(x => x.startsWith('FAIL')).length;
  console.log(`\nscr2: ${out.length - bad}/${out.length}`);
  process.exit(bad || errs.length ? 1 : 0);
})();
