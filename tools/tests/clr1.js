// Цветные исходы бросков (roll-fx.js): исход по вердикту всех систем (GURPS, D&D, PF2e, Fate), записи чата, окно кубов,
// плашки названия, бонусов и штрафов, светлая тема, итог цветом над токеном на столе, выключатель «Цветные броски»; 1440 и 390.
// Снимок: clr1.png. Запуск (нужен сервер на 8765): node tools/tests/clr1.js
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const w of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 } })).newPage();
    p.on('pageerror', e => errs.push(`[${w}] ` + e.message));
    p.setDefaultTimeout(6000);
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    // 1) исход по вердикту, все системы
    const O = await p.evaluate(() => {
      const f = VTT.RollFx.outcome;
      const T = {
        g_ok: ['Успех на 3', ''],
        g_bad: ['Провал на 2', ''],
        g_crit: ['Критический успех', ''],
        g_cfail: ['Критический провал', ''],
        g_17: ['Провал: 17 — всегда провал', ''],
        d_ok: ['Успех (КС 12)', ''],
        d_bad: ['Провал (КС 12)', ''],
        p_crit: ['Критический успех (КС 15)', ''],
        p_ok: ['Успех (КС 15)', ''],
        p_bad: ['Провал (КС 15)', ''],
        p_cfail: ['Критический провал (КС 15)', ''],
        n20: ['', 'n20'],
        n1: ['', 'n1'],
        fate: ['', ''],
        dmg: ['', ''],
      };
      return Object.fromEntries(Object.entries(T).map(([k, [v, c]]) => [k, f(v, c).k]));
    });
    const want = {
      g_ok: 'ok',
      g_bad: 'bad',
      g_crit: 'crit',
      g_cfail: 'cfail',
      g_17: 'bad',
      d_ok: 'ok',
      d_bad: 'bad',
      p_crit: 'crit',
      p_ok: 'ok',
      p_bad: 'bad',
      p_cfail: 'cfail',
      n20: 'crit',
      n1: 'cfail',
      fate: '',
      dmg: '',
    };
    ok(
      `[${w}] исход по вердикту: GURPS, D&D, PF2e (4 степени), натуральные 20 и 1, Fate без исхода`,
      JSON.stringify(O) === JSON.stringify(want),
      JSON.stringify(O)
    );
    // 2) записи чата
    await p.click('#chatBtn');
    await p.waitForTimeout(300);
    await p.evaluate(async () => {
      const add = m => VTT.Chat.add({ kind: 'roll', who: 'Виктор', vis: 'open', expr: '3d6 против 12', ...m });
      await add({
        title: 'M: Большой нож (Swung)',
        total: '9/12',
        verdict: 'Успех на 3',
        mods: [
          { n: 'Лежа', v: -4 },
          { n: 'Прицел', v: 2 },
        ],
        base: 12,
        dmg: '1d+1 cut',
      });
      await add({ title: 'Скрытность', total: '15/12', verdict: 'Провал на 3' });
      await add({ title: 'Удар', total: '4/12', verdict: 'Критический успех' });
      await add({ title: 'Бросок', total: '18/12', verdict: 'Критический провал' });
      await add({ title: 'D: Большой нож (Swung)', total: '5', verdict: '', hurt: { type: 'cut', div: 1 } });
      await add({ title: 'Атака D&D', total: '21', verdict: '', expr: 'd20', crit: 'n20' });
      await add({ title: 'Спасбросок PF2', total: '9', verdict: 'Провал (КС 15)', expr: 'd20' });
      await add({ title: 'Fate', total: '+2', verdict: '', expr: '4dF' });
    });
    await p.waitForTimeout(400);
    const C = await p.evaluate(() => {
      const rows = [...document.querySelectorAll('#chat .ch-roll')].slice(-8);
      const col = (el, sel) => (el && el.querySelector(sel) ? getComputedStyle(el.querySelector(sel)).color : '');
      return rows.map(r => ({
        cls: [...r.classList].filter(c => /^ch-(o|k)-/.test(c)).join(' '),
        ver: (r.querySelector('.ch-ver') || {}).className || '',
        verTxt: ((r.querySelector('.ch-ver') || {}).textContent || '').trim(),
        verCol: col(r, '.ch-ver'),
        titleCol: col(r, '.ch-title'),
        modPos: col(r, '.ch-mod.pos'),
        modNeg: col(r, '.ch-mod.neg'),
        total: col(r, '.ch-total'),
      }));
    });
    ok(
      `[${w}] успех: класс ch-o-ok, зеленая плашка со значком ✔ и «Успех на 3»`,
      /ch-o-ok/.test(C[0].cls) && /ok/.test(C[0].ver) && /✔/.test(C[0].verTxt) && /Успех на 3/.test(C[0].verTxt),
      JSON.stringify(C[0])
    );
    ok(
      `[${w}] провал: ch-o-bad, красный, ✖`,
      /ch-o-bad/.test(C[1].cls) && /bad/.test(C[1].ver) && /✖/.test(C[1].verTxt),
      JSON.stringify(C[1])
    );
    ok(`[${w}] критический успех: ch-o-crit, золотой, ★`, /ch-o-crit/.test(C[2].cls) && /crit/.test(C[2].ver) && /★/.test(C[2].verTxt));
    ok(
      `[${w}] критический провал: ch-o-cfail, малиновый, ☠`,
      /ch-o-cfail/.test(C[3].cls) && /cfail/.test(C[3].ver) && /☠/.test(C[3].verTxt)
    );
    const rgb = s => (/rgb\((\d+), (\d+), (\d+)/.exec(s) || []).slice(1).map(Number);
    const dist = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
    const cs = [C[0].verCol, C[1].verCol, C[2].verCol, C[3].verCol];
    let minD = 1e9;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) minD = Math.min(minD, dist(cs[i], cs[j]));
    ok(`[${w}] четыре исхода различаются цветом`, minD > 60, `мин. расстояние ${Math.round(minD)}`);
    ok(
      `[${w}] зеленый — это зеленый, красный — красный`,
      rgb(cs[0])[1] > rgb(cs[0])[0] && rgb(cs[1])[0] > rgb(cs[1])[1] + 40,
      cs.join(' | ')
    );
    ok(`[${w}] урон: своя оранжевая плашка, без вердикта`, /ch-k-dmg/.test(C[4].cls) && C[4].ver === '', JSON.stringify(C[4]));
    ok(
      `[${w}] натуральная 20 без КС: золотая строка «Натуральная 20»`,
      /ch-o-crit/.test(C[5].cls) && /Натуральная 20/.test(C[5].verTxt),
      JSON.stringify(C[5])
    );
    ok(`[${w}] PF2e: провал красным`, /ch-o-bad/.test(C[6].cls));
    ok(`[${w}] Fate: без цвета исхода (нейтрально)`, !/ch-o-/.test(C[7].cls) && C[7].ver === '');
    ok(
      `[${w}] название атаки — янтарная плашка, бонус зеленый, штраф коричнево-красный`,
      C[0].titleCol !== C[0].total && rgb(C[0].modPos)[1] > rgb(C[0].modPos)[0] && rgb(C[0].modNeg)[0] > rgb(C[0].modNeg)[2],
      `${C[0].titleCol} ${C[0].modPos} ${C[0].modNeg}`
    );
    await p.screenshot({ path: `tools/tests/clr1${w === 1440 ? '' : '-390'}.png` });
    // 3) светлая тема: токены темнее (читаются на светлом фоне)
    const T = await p.evaluate(() => {
      // относительная яркость WCAG и контраст с фоном светлой темы
      const lum = h => {
        const c = h.trim().replace('#', '');
        const v = [0, 2, 4].map(i => {
          const x = parseInt(c.slice(i, i + 2), 16) / 255;
          return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      const contrast = h => 1.05 / (lum(h) + 0.05);
      const get = () =>
        ['ok', 'bad', 'crit', 'cfail'].map(k =>
          getComputedStyle(document.documentElement)
            .getPropertyValue('--roll-' + k)
            .trim()
        );
      const dark = get();
      const prev = document.documentElement.dataset.theme;
      document.documentElement.dataset.theme = 'light';
      const light = get();
      document.documentElement.dataset.theme = prev || 'dark';
      return { dark, light, ok: light.every((c, i) => /^#/.test(c) && /^#/.test(dark[i]) && lum(c) < lum(dark[i]) && contrast(c) >= 4.5) };
    });
    ok(`[${w}] светлая тема: свои токены исходов темнее и с контрастом не ниже 4,5 к светлому фону`, T.ok, JSON.stringify(T));
    // 4) окно кубов: вердикт с классом и значком
    const D = await p.evaluate(async () => {
      await rollAny({ kind: 'gurps', title: 'Тест', target: 18, who: 'Тест' });
      await new Promise(r => setTimeout(r, 900));
      const v = document.querySelector('#dTotal .verdict');
      return v ? { cls: v.className, txt: v.textContent } : null;
    });
    ok(`[${w}] окно броска: вердикт со значком`, D && /(ok|bad)/.test(D.cls) && /[✔✖★☠]/.test(D.txt), JSON.stringify(D));
    // 5) стол: итог над токеном цветом исхода; скрытый бросок не выводится; выключатель
    if (w === 1440) {
      await p.evaluate(() => VTT.go('table'));
      await p.waitForTimeout(1600);
      await p.evaluate(async () => {
        const { TS } = await import('./table-state.js');
        TS.sc.tokens.push({ id: 'clr-t', name: 'Виктор', x: 300, y: 300, size: 1, color: '#4da3ff', hp: 10, maxhp: 10 });
        TS.sel = null;
        document.dispatchEvent(
          new CustomEvent('vtt-roll', {
            detail: { who: 'Виктор', title: 'Т', total: '9/12', verdict: 'Успех на 3', vis: 'open', parts: [], t: Date.now() },
          })
        );
      });
      await p.waitForTimeout(250);
      const F = () => p.$$eval('.tb-float', x => x.map(e => ({ t: e.textContent, c: getComputedStyle(e).color })));
      const f1 = await F();
      ok(
        'на столе над токеном всплыл зеленый итог «✔ 9/12»',
        f1.length === 1 && /✔ 9\/12/.test(f1[0].t) && /rgb\(76, 214, 138\)/.test(f1[0].c),
        JSON.stringify(f1)
      );
      await p.waitForTimeout(1800);
      await p.evaluate(async () => {
        await new Promise(r => setTimeout(r, 450));
        document.dispatchEvent(
          new CustomEvent('vtt-roll', {
            detail: { who: 'Виктор', title: 'Т', total: '17/12', verdict: 'Критический провал', vis: 'gm', parts: [], t: Date.now() },
          })
        );
      });
      await p.waitForTimeout(250);
      ok('скрытый бросок над токеном не показывается (игроки увидели бы его со сценой)', (await F()).length === 0);
      await p.evaluate(async () => {
        await new Promise(r => setTimeout(r, 450));
        document.dispatchEvent(
          new CustomEvent('vtt-roll', {
            detail: { who: 'Виктор', title: 'Т', total: '18/12', verdict: 'Критический провал', vis: 'open', parts: [], t: Date.now() },
          })
        );
      });
      await p.waitForTimeout(250);
      const f3 = await F();
      ok(
        'критический провал над токеном — малиновый ☠',
        f3.length === 1 && /☠/.test(f3[0].t) && /rgb\(226, 63, 214\)/.test(f3[0].c),
        JSON.stringify(f3)
      );
      await p.waitForTimeout(1800);
      await p.evaluate(() => VTT.Qol.set('rollColors', false));
      await p.evaluate(async () => {
        await new Promise(r => setTimeout(r, 450));
        document.dispatchEvent(
          new CustomEvent('vtt-roll', {
            detail: { who: 'Виктор', title: 'Т', total: '9/12', verdict: 'Успех на 3', vis: 'open', parts: [], t: Date.now() },
          })
        );
      });
      await p.waitForTimeout(250);
      ok(
        '«Цветные броски» выключены: итога над токеном нет, на теле класс no-rollfx',
        (await F()).length === 0 && (await p.evaluate(() => document.body.classList.contains('no-rollfx')))
      );
      const off = await p.evaluate(() => {
        const v = document.querySelector('#chat .ch-ver');
        return v ? getComputedStyle(v).borderTopWidth + '|' + getComputedStyle(v).display : '';
      });
      ok('выключено: плашка вердикта не цветная (прежний вид)', !/flex/.test(off.split('|')[1] || ''), off);
      await p.evaluate(() => VTT.Qol.set('rollColors', true));
      const hasSet = await p.evaluate(() => /Цветные броски/.test(VTT.Qol.settingsHtml()));
      ok('в настройках есть «Цветные броски»', hasSet);
    }
    await p.context().close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`clr1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
