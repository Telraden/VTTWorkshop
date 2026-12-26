// Аудит 6 (17.12.2026, notes/audit-6-2026-12-17.md): исправления по находкам.
// Время года — одна функция в cal-calc.js; бестиарий и настройки токена — на общем механизме окон (размер за края, место
// помнится); своего перетаскивания у окон нет; мини-лист, сдвинутый рукой, не прыгает к другому токену; вкладка не обрезает
// подпись при свободном месте; конец листа не прячется под рядом сумок; поиск в мастерах D&D и PF2e держит курсор; Ammo.box.
// Решения автора по аудиту 6: шапка на телефоне в один ряд и непрозрачная, «⋯»; примечания вещей GURPS по-русски; описания на «ты».
// Запуск: node tools/tests/serve.js, затем node tools/tests/au6.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
const APP = path.join(__dirname, '..', '..', 'app');
const out = [],
  errs = [];
const ok = (n, v, info = '') => out.push((v ? 'OK   ' : 'FAIL ') + n + (v || !info ? '' : ' — ' + info));
const W = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  // ---------- по коду ----------
  const src = f => fs.readFileSync(path.join(APP, f), 'utf8');
  ok(
    'seasonNow — только в cal-calc.js',
    !/const seasonNow = t =>/.test(src('campaign.js') + src('table-sky.js')) && /const seasonNow/.test(src('cal-calc.js'))
  );
  const DRAG = [
    'lore-win.js',
    'table-ref.js',
    'party-notes.js',
    'quick.js',
    'book-frame.js',
    'table-cal.js',
    'mini-sheet.js',
    'cheat.js',
    'bestiary.js',
    'token-cfg.js',
  ];
  const left = DRAG.filter(f => /addEventListener\('pointermove', mv\)/.test(src(f)));
  ok('у окон на общем механизме нет своего перетаскивания', !left.length, left.join(', '));
  ok(
    'поиск мастера — одна функция keepQ',
    /keepQ/.test(src('wizard-common.js')) && !/const back = \(\) =>/.test(src('wizard-dnd.js') + src('wizard-pf2.js'))
  );

  const b = await chromium.launch();
  const page = async (w, h) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', e => errs.push(w + ' ' + e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(6000);
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    await p.evaluate(() => {
      document.querySelector('.tour [data-tour="skip"]')?.click();
      document.querySelectorAll('#mdl,#wnCard').forEach(x => x.remove());
    });
    return p;
  };
  const drag = async (p, sel, dx, dy) => {
    const r = await p.evaluate(s => {
      const h = document.querySelector(s).getBoundingClientRect();
      return [h.left + 40, h.top + h.height / 2];
    }, sel);
    await p.mouse.move(r[0], r[1]);
    await p.mouse.down();
    await p.mouse.move(r[0] + dx / 2, r[1] + dy / 2, { steps: 4 });
    await p.mouse.move(r[0] + dx, r[1] + dy, { steps: 4 });
    await p.mouse.up();
    await W(300);
  };
  const box = (p, sel) =>
    p.evaluate(s => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    }, sel);
  try {
    const p = await page(1440, 900);
    // время года из общего модуля
    const sn = await p.evaluate(async () => {
      const C = await import('./cal-calc.js');
      const t = {
        m: 5,
        seasons: [
          { n: 'Зима', from: 11 },
          { n: 'Весна', from: 3 },
          { n: 'Лето', from: 6 },
        ],
      };
      return [C.seasonNow(t).n, C.seasonNow({ ...t, m: 1 }).n, C.seasonNow({ m: 1 }), C.seasonNow({ ...t, m: 7 }).n];
    });
    ok('seasonNow: весна в 5-м месяце, зима до первого, без списка — нет', sn.join() === 'Весна,Зима,,Лето', JSON.stringify(sn));
    // боезапас D&D и PF2e
    const am = await p.evaluate(async () => {
      const { Ammo } = await import('./util-ammo.js');
      return [Ammo.box([], () => {}), Ammo.box(null, () => {}), typeof Ammo.box];
    });
    ok('Ammo.box: без оружия дальнего боя — пусто', am[0] === '' && am[1] === '' && am[2] === 'function', JSON.stringify(am));
    // бестиарий на общем механизме окон
    await p.evaluate(() => VTT.Bestiary.open({ mode: 'copy' }));
    await W(900);
    ok('бестиарий — окно общего механизма', await p.evaluate(() => !!document.querySelector('.bst-win.wf, .bst-win')._wf));
    const b0 = await box(p, '.bst-win');
    await drag(p, '.bst-win .qw-h', -120, 60);
    const b1 = await box(p, '.bst-win');
    ok(
      'бестиарий двигается за заголовок',
      b1 && Math.abs(b1.x - b0.x + 120) <= 4 && Math.abs(b1.y - b0.y - 60) <= 4,
      JSON.stringify([b0, b1])
    );
    ok('место бестиария помнится', await p.evaluate(() => !!localStorage.getItem('vtt:wf:bestiary')));
    // левый край тянется
    const e0 = await box(p, '.bst-win');
    await p.mouse.move(e0.x + 2, e0.y + e0.h / 2);
    await p.mouse.down();
    await p.mouse.move(e0.x - 60, e0.y + e0.h / 2, { steps: 6 });
    await p.mouse.up();
    await W(300);
    const e1 = await box(p, '.bst-win');
    ok(
      'бестиарий: левый край тянется (до края экрана)',
      e1.w > e0.w && e1.x < e0.x && e1.x + e1.w === e0.x + e0.w,
      JSON.stringify([e0, e1])
    );
    await p.keyboard.press('Escape');
    await W(300);
    await p.evaluate(() => document.querySelector('.bst-win [data-bstx], .bst-win .x')?.click());
    await W(300);

    // стол: настройки токена и мини-лист
    await p.evaluate(async () => (await VTT.go('table', {}), VTT.Table.openAll && VTT.Table.openAll()));
    await W(1500);
    await p.evaluate(() => {
      const K = VTT.Table.kit;
      K.addToken({ name: 'Первый' }, [140, 140], true);
      K.addToken({ name: 'Второй' }, [700, 500], true);
      K.draw();
    });
    await W(400);
    const tk = await p.evaluate(() => {
      const K = VTT.Table.kit,
        t = VTT.Table.now().sc.tokens.find(x => x.name === 'Первый');
      return !!(K.tokCfg && K.tokCfg.open(t, 'main'));
    });
    await W(600);
    ok('настройки токена открылись', tk && !!(await p.$('.tkc')));
    ok('настройки токена — окно общего механизма', await p.evaluate(() => !!(document.querySelector('.tkc') || {})._wf));
    const t0 = await box(p, '.tkc');
    await drag(p, '.tkc-h', 90, 40);
    const t1 = await box(p, '.tkc');
    ok(
      'настройки токена двигаются за заголовок',
      t1 && Math.abs(t1.x - t0.x - 90) <= 4 && Math.abs(t1.y - t0.y - 40) <= 4,
      JSON.stringify([t0, t1])
    );
    ok(
      'место настроек токена помнится (у кампании)',
      await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('vtt:wf:token-cfg')))
    );
    await p.evaluate(() => VTT.Table.kit.tokCfg.close && VTT.Table.kit.tokCfg.close());
    await W(300);
    // мини-лист: сдвинули рукой — при другом токене остается на месте
    const mOpen = await p.evaluate(() => {
      const K = VTT.Table.kit,
        t = VTT.Table.now().sc.tokens.find(x => x.name === 'Первый');
      return !!(K.mini && K.mini.open(t));
    });
    await W(900);
    if (mOpen && (await p.$('.mns'))) {
      await drag(p, '.mns-h', 200, 120);
      const m1 = await box(p, '.mns');
      await p.evaluate(() => {
        const K = VTT.Table.kit,
          t = VTT.Table.now().sc.tokens.find(x => x.name === 'Второй');
        K.mini.open(t);
      });
      await W(900);
      const m2 = await box(p, '.mns');
      ok(
        'мини-лист, сдвинутый рукой, не прыгает к другому токену',
        m2 && Math.abs(m2.x - m1.x) <= 4 && Math.abs(m2.y - m1.y) <= 4,
        JSON.stringify([m1, m2])
      );
    } else ok('мини-лист открылся у токена без персонажа', false, 'не открылся');

    // вкладка «Массовый бой» не обрезана
    await p.evaluate(() => VTT.go('mass'));
    await W(900);
    const tab = await p.evaluate(() => {
      const a = [...document.querySelectorAll('.tabs .tab-b')].find(x => /Массов/.test(x.textContent));
      return a ? [a.scrollWidth, a.clientWidth, a.textContent.trim()] : null;
    });
    ok('1440: подпись вкладки «Массовый бой» целиком', tab && tab[0] <= tab[1] + 1, JSON.stringify(tab));
    await p.close();

    // 390: вкладка и место под сумками в конце листа
    const q = await page(390, 844);
    await q.evaluate(async () => {
      await VTT.go('home');
      document.querySelector('[data-pick="new"]')?.click();
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('[data-sysgo="gurps4"]')?.click();
    });
    await W(2200);
    await q.evaluate(() => VTT.go('char', { charId: VTT.state.char.id, tab: 'sheet' }));
    await W(1500);
    // сначала «Карточка»: в «Инвентаре» ряд сумок не показан (решение автора 26.12.2026)
    await q.evaluate(() => [...document.querySelectorAll('#view [data-ptab]')].find(x => /Карточка/.test(x.textContent)).click());
    await W(700);
    const bb = await q.evaluate(() => {
      const bar = document.getElementById('bagBar'),
        m = document.querySelector('main');
      if (!bar || bar.hidden) return { bar: false };
      return {
        bar: true,
        on: document.body.classList.contains('bb-on'),
        pad: parseFloat(getComputedStyle(m).paddingBottom),
        need: Math.round(innerHeight - bar.getBoundingClientRect().top),
      };
    });
    ok('390: конец листа выше ряда сумок', bb.bar && bb.on && bb.pad >= bb.need, JSON.stringify(bb));
    // конец листа: последний блок не под значками сумок
    const end = await q.evaluate(async () => {
      scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(r => setTimeout(r, 300));
      const m = document.querySelector('main'),
        L = [...m.querySelectorAll('section, .card, .blk')].filter(x => x.getClientRects().length),
        last = L.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0],
        bar = document.getElementById('bagBar');
      return last && bar ? [Math.round(last.getBoundingClientRect().bottom), Math.round(bar.getBoundingClientRect().top)] : null;
    });
    ok('390: после прокрутки до конца последний блок над сумками', end && end[0] <= end[1], JSON.stringify(end));
    const tab2 = await q.evaluate(() => {
      const a = document.querySelector('.tabs .tab.on .tab-b, .tabs .tab .tab-b');
      return a ? [a.scrollWidth, a.clientWidth, a.textContent.trim()] : null;
    });
    ok('390: подпись короткой вкладки целиком', tab2 && (tab2[0] <= tab2[1] + 1 || tab2[2].length > 14), JSON.stringify(tab2));
    // решения автора по аудиту 6 (17.12.2026): шапка на телефоне в один ряд, непрозрачная; лишнее — в «⋯»
    const hd = await q.evaluate(() => {
      const H = document.querySelector('header.top'),
        mb = document.getElementById('menuBtn').getBoundingClientRect(),
        row = [...document.querySelectorAll('header.top > button:not(.top-fold), header.top > .mnu-bmore, #topAct > *')].filter(
          e => e.offsetWidth > 0
        ),
        bg = getComputedStyle(H).backgroundColor,
        a = (/rgba\([^)]*,\s*([\d.]+)\)/.exec(bg) || [0, 1])[1];
      return {
        row1: document.body.classList.contains('ui-row1'),
        one: row.every(e => Math.abs(e.getBoundingClientRect().top - mb.top) < 14),
        n: row.length,
        bg,
        opaque: +a >= 0.99 && bg !== 'transparent',
        w: document.documentElement.scrollWidth <= innerWidth + 1,
      };
    });
    ok('390: кнопки шапки в один ряд, страница не шире экрана', hd.row1 && hd.one && hd.w, JSON.stringify(hd));
    ok('390: шапка непрозрачна — лист под ней не просвечивает', hd.opaque, JSON.stringify(hd));
    const mo = await q.evaluate(async () => {
      const b = document.querySelector('header.top > .mnu-bmore .mnu-bmb');
      if (!b || !b.offsetWidth) return { more: false, hid: document.querySelectorAll('.mnu-ovh').length };
      b.click();
      await new Promise(r => setTimeout(r, 200));
      const m = document.querySelector('header.top > .mnu-bmore .mnu-bmenu'),
        R = m && m.getBoundingClientRect(),
        n = m ? m.querySelectorAll('button').length : 0;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { more: true, n, hid: document.querySelectorAll('.mnu-ovh').length, inside: R && R.left >= 0 && R.right <= innerWidth + 1 };
    });
    ok('390: спрятанные кнопки — пунктами в «⋯», меню на экране', mo.more ? mo.n >= mo.hid && mo.inside : !mo.hid, JSON.stringify(mo));
    // примечания вещей GCS по-русски, английское — рядом (noteEn); описания GURPS на «ты»
    const nt = await q.evaluate(() => {
      const L = (state.sys || {}).lib || {},
        N = [...new Set((L.equipment || []).map(e => e.notes).filter(Boolean))],
        left = N.filter(n => !/[а-я]/i.test(GURPS4.codesRu(n)));
      return { all: N.length, left, en: GURPS4.noteEn('Box of 50'), ru: GURPS4.codesRu('Box of 50') };
    });
    ok(
      'примечания вещей GURPS переведены (без источника — одно, «Sticks in Shields…»)',
      nt.all >= 170 && nt.left.length <= 1,
      JSON.stringify(nt).slice(0, 300)
    );
    ok(
      'примечание: русский текст и английский рядом',
      nt.ru === 'Коробка на 50 штук.' && nt.en === 'Box of 50',
      JSON.stringify(nt).slice(0, 200)
    );
    const D = JSON.parse(src('systems/gurps4/lib/desc.json')),
      vy = Object.entries(D).filter(([, v]) => typeof v === 'string' && /(^|[^а-яё])(вы|вас|вам|вами|ваш[а-я]*)(?![а-яё])/i.test(v));
    ok(
      'описания GURPS — на «ты», без «вы»',
      !vy.length,
      vy
        .slice(0, 3)
        .map(x => x[0])
        .join(', ')
    );
    // мастер D&D: поиск держит курсор после перерисовки
    await q.evaluate(async () => {
      await VTT.go('home');
      document.querySelector('[data-pick="new"]')?.click();
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('[data-sysgo="dnd2024"]')?.click();
    });
    await W(2200);
    const hasQ = await q.evaluate(() => {
      for (const s of document.querySelectorAll('.wz-s')) if (document.querySelector('.gq')) break;
      return !!document.querySelector('.gq');
    });
    if (!hasQ) {
      // шаг с поиском (класс или снаряжение)
      for (const st of ['class', 'species', 'gear', 'equip', 'spells', 'feats']) {
        await q.evaluate(s => document.querySelector(`.wz-s[data-step="${s}"]`)?.click(), st);
        await W(700);
        if (await q.$('.gq')) break;
      }
    }
    if (await q.$('.gq')) {
      await q.click('.gq');
      await q.keyboard.type('меч', { delay: 40 });
      await W(1200);
      const f = await q.evaluate(() => {
        const a = document.activeElement;
        return [a && a.classList.contains('gq'), a && a.value];
      });
      ok('мастер D&D: после поиска курсор в поле поиска, текст на месте', f[0] && f[1] === 'меч', JSON.stringify(f));
    } else ok('мастер D&D: поле поиска найдено', false, 'нет .gq');
    await q.close();
  } catch (e) {
    ok('прогон без исключений', false, e.message.split('\n')[0]);
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log(out.join('\n'));
  const bad = out.filter(x => x.startsWith('FAIL')).length;
  console.log(`\nau6: ${out.length - bad} из ${out.length}`);
  process.exitCode = bad ? 1 : 0;
})();
