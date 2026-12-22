// Обход экранов: «не прыгает и ничего не закрывает и не открывает само».
// На каждом экране открываются все блоки <details> и прокручиваются все прокручиваемые области, затем делается 8–14 мелких действий
// (± у счетчиков, флажки, кнопки списков, поля поиска); после каждого сравниваются: раскрытые блоки, прокрутка, фокус, горизонтальные прыжки
// видимых заголовков и кнопок. Переходы (вкладки, шаги, окна) не считаются нарушением.
// Запуск (нужен сервер на 8765): node tools/tests/jmp1.js [1440|390] [--off — без ui-keep.js, для сравнения]
const { chromium } = require('playwright');
const W = Number(process.argv.find(a => /^(1440|390)$/.test(a))) || 1440,
  OFF = process.argv.includes('--off');
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: W, height: W === 390 ? 800 : 900 } }),
    p = await ctx.newPage(),
    errs = [],
    bad = [];
  if (OFF) await p.route('**/ui-keep.js', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const T = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await T(1500);
  await p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov').forEach(x => x.remove()));
  // состояние страницы: блоки, прокрутка, фокус, положение видимых заголовков
  const snap = () =>
    p.evaluate(() => {
      const key = el => (window.__uiKeep ? window.__uiKeep.keyOf(el) : el.className + '|' + el.tagName);
      const d = {};
      document.querySelectorAll('details').forEach(x => {
        const s = x.querySelector(':scope > summary');
        d[key(x) + '|' + (s ? s.textContent.trim().slice(0, 30) : '')] = x.open;
      });
      const sc = {};
      document.querySelectorAll('*').forEach(x => {
        if (x.scrollTop > 0 && x.scrollHeight > x.clientHeight + 4) sc[key(x)] = x.scrollTop;
      });
      const a = document.activeElement;
      const f = a && a !== document.body && /INPUT|TEXTAREA|SELECT/.test(a.tagName) ? { key: key(a), tag: a.tagName } : null;
      const pos = {};
      document.querySelectorAll('summary, h2, h3, .stab, .btn').forEach((x, i) => {
        if (i > 60) return;
        const r = x.getBoundingClientRect();
        if (r.width && r.height && r.top >= 0 && r.top < innerHeight)
          pos[key(x) + '|' + (x.textContent || '').trim().slice(0, 20)] = [Math.round(r.left), Math.round(r.width)];
      });
      return { d, sc, f, pos, w: document.documentElement.clientWidth, y: scrollY };
    });
  const NAVSEL =
    '[data-tab],[data-ptab],[data-step],[data-go],[data-go2],[data-wotab],[data-ttab],[data-tui],[data-pick],[data-sysgo],.tab,.stab,.wz-s,[data-sbt],[data-cptab],[data-tsub]';
  // «⋯» у вкладок листа — всплывающее меню: щелчок вне его закрывает его намеренно (ui-common.js); из-за него же прокручивается строка вкладок
  const popup = k => /stabs-m|nav\.stabs/.test(k);
  const compare = (name, b0, b1, nav) => {
    for (const k of Object.keys(b0.d))
      if (!popup(k) && k in b1.d && b0.d[k] !== b1.d[k])
        bad.push(`${name}: блок «${k.split('|').pop()}» ${b0.d[k] ? 'закрылся' : 'открылся'} сам`);
    if (!nav) {
      for (const k of Object.keys(b0.sc)) if (!popup(k) && !(k in b1.sc)) bad.push(`${name}: прокрутка сброшена (${k.slice(0, 50)})`);
      if (b0.f && !b1.f) bad.push(`${name}: фокус потерян (${b0.f.tag})`);
      for (const k of Object.keys(b0.pos)) {
        const q = b1.pos[k];
        if (q && (Math.abs(q[0] - b0.pos[k][0]) >= 3 || Math.abs(q[1] - b0.pos[k][1]) >= 3) && b0.w === b1.w)
          bad.push(`${name}: «${k.split('|').pop()}» сдвинулся ${b0.pos[k].join(',')}→${q.join(',')}`);
      }
      if (b0.w !== b1.w) bad.push(`${name}: ширина окна изменилась ${b0.w}→${b1.w}`);
    }
  };
  // подготовка экрана: открыть все блоки, прокрутить все прокручиваемые области
  const prep = () =>
    p.evaluate(() => {
      // блоки открывает «пользователь»: щелчок по заголовку (программное открытие ui-keep за выбор пользователя не считает)
      document.querySelectorAll('#view details, #mdl details').forEach((d, i) => {
        const sm = d.querySelector(':scope > summary');
        if (i < 30 && !d.open && sm) sm.click();
      });
      document.querySelectorAll('#view *, #mdl *').forEach(x => {
        if (x.scrollHeight > x.clientHeight + 40 && ['auto', 'scroll'].includes(getComputedStyle(x).overflowY))
          x.scrollTop = Math.min(120, x.scrollHeight);
      });
    });
  const SAFE = /^(\+|−|-|[+−]\s*\d*|Добавить|Показать еще|Еще|Все|Поиск)$/i,
    SKIP = /удал|закры|сброс|очист|стереть|импорт|экспорт|печать|pdf|выйти|купить|создать|сохранить|новый/i;
  // действия экрана: ± у счетчиков, флажки, кнопки списка (без разрушительных)
  const actions = async (name, max = 10) => {
    await prep();
    await T(250);
    const cands = await p.evaluate(sel => {
      const out = [];
      const vis = x => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const pick = (x, tag) => {
        if (!vis(x) || x.closest('nav, .stabs, #topAct, .tabs, summary')) return;
        const t = (x.textContent || x.title || x.getAttribute('aria-label') || '').trim();
        out.push({ tag, t: t.slice(0, 24), path: [...document.querySelectorAll(tag)].indexOf(x) });
      };
      document.querySelectorAll('.stepper button').forEach(x => pick(x, 'button'));
      document.querySelectorAll('input[type=checkbox]').forEach(x => pick(x, 'input'));
      document.querySelectorAll('#view button:not(.stepper button)').forEach(x => !x.matches(sel) && pick(x, 'button'));
      return out;
    }, NAVSEL);
    let n = 0;
    const seen = new Set();
    for (const c of cands) {
      if (n >= max) break;
      if (SKIP.test(c.t) || seen.has(c.tag + c.t)) continue;
      seen.add(c.tag + c.t);
      const b0 = await snap();
      const opened = await p.evaluate(({ tag, path }) => {
        const x = document.querySelectorAll(tag)[path];
        if (!x) return null;
        x.click();
        return true;
      }, c);
      if (!opened) continue;
      await T(350);
      if (await p.$('#mdl')) {
        await p.keyboard.press('Escape');
        await T(200);
        await p.evaluate(() => document.querySelector('#mdl') && document.querySelector('#mdl').remove());
        continue;
      }
      const b1 = await snap();
      compare(`${name} · «${c.t || c.tag}»`, b0, b1, false);
      n++;
    }
    return n;
  };
  const report = [];
  const screen = async (name, fn) => {
    const before = bad.length;
    try {
      const n = await fn();
      report.push(`${bad.length === before ? 'OK  ' : 'FAIL'} ${name}${n != null ? ' (действий ' + n + ')' : ''}`);
    } catch (e) {
      report.push(`ERR  ${name}: ${String(e.message).split('\n')[0].slice(0, 120)}`);
    }
  };
  // окна, открытые кнопками на прошлом экране («Своя черта», «Свой навык» — формы добавления), закрыть по Esc
  const closeDlgs = async () => {
    for (let i = 0; i < 8 && (await p.$('.mdl.ask:not([hidden])')); i++) {
      await p.keyboard.press('Escape');
      await T(150);
    }
  };
  const newChar = async sys => {
    await closeDlgs();
    await p.evaluate(() => VTT.go('home'));
    await T(500);
    await p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov').forEach(x => x.remove()));
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await T(2200);
  };
  const finish = async () => {
    await p.evaluate(async () => {
      delete VTT.state.char.wiz;
      await api.charSave(VTT.state.char);
    });
  };
  // JMP_SYS=pf2e,fom2 — только эти системы (для разбора одного нарушения)
  const ONLY = (process.env.JMP_SYS || '').split(',').filter(Boolean);
  for (const sys of ['gurps4', 'avpp', 'dnd2024', 'pf2e', 'fom2'].filter(x => !ONLY.length || ONLY.includes(x))) {
    await newChar(sys);
    await screen(`${sys}: мастер`, async () => {
      let n = 0;
      const steps = await p.$$eval('.wz-s[data-step]', x => x.map(y => y.dataset.step));
      for (const st of steps.slice(0, 7)) {
        await p.evaluate(s => document.querySelector(`.wz-s[data-step="${s}"]`).click(), st);
        await T(500);
        n += await actions(`${sys}: мастер/${st}`, 4);
      }
      return n;
    });
    await finish();
    await p.click('[data-tab="sheet"]').catch(() => {});
    // лист грузится лениво: ждать вкладок, а не время
    await p.waitForSelector('#view [data-ptab]', { timeout: 8000 }).catch(() => {});
    await T(1200);
    await screen(`${sys}: лист`, async () => {
      let n = 0;
      // вкладки листа: .stabs у прежнего вида, .wv-nav у вида «Новый» (GURPS и АвПП)
      const tabs = await p.$$eval('#view [data-ptab]', x => [...new Set(x.map(y => y.dataset.ptab))]);
      for (const t of tabs.slice(0, 9)) {
        await p.evaluate(s => document.querySelector(`#view [data-ptab="${s}"]`).click(), t);
        await T(500);
        n += await actions(`${sys}: лист/${t}`, 5);
      }
      return n;
    });
  }
  // стол
  await p.evaluate(() => VTT.go('table'));
  await T(1800);
  await screen('стол', async () => {
    let n = 0;
    for (const sel of ['[data-tui="right"]', '[data-tui="right"]', '[data-tui="left"]', '[data-tui="left"]']) {
      const b0 = await snap();
      await p.evaluate(s => document.querySelector(s) && document.querySelector(s).click(), sel);
      await T(500);
      const b1 = await snap();
      compare(`стол · ${sel}`, b0, b1, true);
      n++;
    }
    return n;
  });
  // компендиум: ввод в поиск не теряет фокус
  await screen('компендиум: поиск', async () => {
    await p.evaluate(() => document.querySelector('#compBtn') && document.querySelector('#compBtn').click());
    await T(900);
    const q = await p.$('.cp-q, #cpQ, .cp-side input[type="search"], .cp-side input');
    if (!q) return 0;
    await q.click();
    await p.keyboard.type('меч', { delay: 80 });
    await T(500);
    const focused = await p.evaluate(() => document.activeElement && /INPUT/.test(document.activeElement.tagName));
    if (!focused) bad.push('компендиум: поле поиска потеряло фокус при вводе');
    const v = await p.evaluate(() => (document.activeElement.value || '').length);
    if (v !== 3) bad.push(`компендиум: введено 3 знака, в поле ${v}`);
    return 3;
  });
  console.log(report.join('\n'));
  const uniq = [...new Set(bad)];
  console.log(uniq.length ? 'НАРУШЕНИЙ ' + uniq.length + ':\n  ' + uniq.slice(0, 60).join('\n  ') : 'НАРУШЕНИЙ 0');
  console.log(errs.length ? 'ОШИБКИ СТРАНИЦЫ: ' + errs.slice(0, 5).join('; ') : 'без ошибок страницы');
  await b.close();
  process.exit(uniq.length || errs.length ? 1 : 0);
})();
