// Скрытые броски в сетевой игре (замечание автора 27.12.2026: «игрок видит броски мастеру и вслепую»).
// Три копии приложения из исходников: ведущий и два игрока. Порт 8765 не нужен.
// - «вслепую» игрока бросает приложение ведущего: чисел нет ни у бросившего, ни у другого (чат, событие броска, лента на диске);
// - «только ведущему»: бросивший видит, другому игроку числа не приходят; скрытые броски ведущего — тоже;
// - журнал чата после переподключения скрытого не содержит; «Открыть всем» у ведущего показывает результат всем;
// - пометки «по сети» у бросков нет.
// Запуск: node tools/tests/net13.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30994;
(async () => {
  const ud = k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net13-' + k)),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const nap = ms => new Promise(r => setTimeout(r, ms));
  const apps = await Promise.all(
    ['h-', 'a-', 'b-'].map(k => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud(k)])))
  );
  try {
    const [h, a, b] = await Promise.all(apps.map(x => x.firstWindow()));
    for (const [w, k] of [[h, 'ведущий'], [a, 'Аня'], [b, 'Боря']]) w.on('pageerror', e => errs.push(k + ': ' + e.message)); // prettier-ignore
    await Promise.all([h, a, b].map(w => w.waitForSelector('.home', { timeout: 30000 })));
    await h.evaluate(port => api.netHostStart({ port, pw: '1', name: 'Мастер' }), PORT);
    for (const [w, name] of [
      [a, 'Аня'],
      [b, 'Боря'],
    ]) {
      // prettier-ignore
      // все, что пришло в окно из сети, и все броски этого окна
      await w.evaluate(() => {
        window.__in = [];
        window.__rolls = [];
        api.onNet(e => window.__in.push(JSON.stringify(e)));
        document.addEventListener('vtt-roll', e => window.__rolls.push(JSON.stringify(e.detail)));
      });
      await w.evaluate(o => api.netConnect({ url: '127.0.0.1:' + o.port, pw: '1', name: o.name }), { port: PORT, name });
    }
    await nap(2500);
    const see = (w, t) =>
      w.evaluate(async t => {
        const L = VTT.Chat.msgs,
          disk = JSON.stringify(await api.kvGet('chat-log', [])),
          has = s => s.includes(t);
        return {
          mine: L.filter(m => m.kind === 'roll' && m.title === t).map(m => ({ total: m.total, vis: m.vis, net: m.net || '' })),
          stubs: L.filter(m => m.hidden).length,
          leak: [
            window.__in && window.__in.some(has) && 'сеть',
            window.__rolls && window.__rolls.some(has) && 'событие броска',
            has(disk) && 'диск',
          ].filter(Boolean),
        };
      }, t);
    const roll = (w, spec) => w.evaluate(s => VTT.rollAny(s), spec);
    // ---------- вслепую ----------
    const kinds = [
      { kind: 'gurps', target: 13, mods: [{ n: 'темно', v: -3 }] },
      { kind: 'd20', mod: 5, dc: 15 },
      { kind: 'fate', mod: 2 },
      { kind: 'expr', expr: '2d6+1' },
    ];
    for (const [i, s] of kinds.entries()) {
      const t = 'Слепой ' + s.kind,
        r = await roll(a, { ...s, title: t, vis: 'blind' });
      await nap(900);
      const [H, A, B] = await Promise.all([see(h, t), see(a, t), see(b, t)]);
      ok(`вслепую, ${s.kind}: у ведущего есть результат`, H.mine.length === 1 && H.mine[0].total !== undefined && H.mine[0].vis === 'blind', JSON.stringify(H)); // prettier-ignore
      ok(`вслепую, ${s.kind}: у бросившего чисел нет нигде`, r === null && !A.mine.length && !A.leak.length && A.stubs === i + 1, JSON.stringify([r, A])); // prettier-ignore
      ok(`вслепую, ${s.kind}: у другого игрока чисел нет`, !B.mine.length && !B.leak.length && B.stubs === i + 1, JSON.stringify(B));
    }
    const g = await h.evaluate(() => VTT.Chat.msgs.find(m => m.title === 'Слепой gurps'));
    ok('вслепую: поправка учтена один раз — цель 10', /против 10$/.test(g.expr), g.expr);
    // режим чата «Вслепую», а не отдельный бросок
    await a.evaluate(() => VTT.Dice && (VTT.Dice.vis = 'blind'));
    const viaMode = await a.evaluate(async () => {
      const { Dice } = await import('./util.js');
      Dice.vis = 'blind';
      const r = VTT.rollAny({ kind: 'gurps', target: 9, title: 'Режим чата' });
      Dice.vis = 'open';
      return r;
    });
    await nap(900);
    ok('режим чата «Вслепую»: у бросившего чисел нет', viaMode === null && !(await see(a, 'Режим чата')).leak.length);
    ok('режим чата «Вслепую»: у ведущего есть', (await see(h, 'Режим чата')).mine.length === 1);
    // ---------- только ведущему ----------
    await roll(a, { kind: 'gurps', target: 12, title: 'Тайный Ани', vis: 'gm' });
    await nap(900);
    let [H, A, B] = await Promise.all([see(h, 'Тайный Ани'), see(a, 'Тайный Ани'), see(b, 'Тайный Ани')]);
    ok('только ведущему: видят ведущий и бросивший', H.mine.length === 1 && A.mine.length === 1, JSON.stringify([H, A]));
    ok('только ведущему: другому игроку числа не пришли', !B.mine.length && !B.leak.length, JSON.stringify(B));
    // ---------- скрытые броски ведущего ----------
    for (const vis of ['gm', 'blind', 'self']) {
      const t = 'Мастер ' + vis;
      await roll(h, { kind: 'gurps', target: 11, title: t, vis });
      await nap(700);
      const L = await Promise.all([see(a, t), see(b, t)]);
      ok(
        `бросок ведущего «${vis}» игрокам не пришел`,
        L.every(x => !x.mine.length && !x.leak.length),
        JSON.stringify(L)
      );
    }
    // ---------- открытый ----------
    await roll(a, { kind: 'gurps', target: 12, title: 'Открытый Ани', vis: 'open' });
    await nap(700);
    ok(
      'открытый бросок видят все',
      (await Promise.all([h, a, b].map(w => see(w, 'Открытый Ани')))).every(x => x.mine.length === 1)
    );
    // ---------- переподключение ----------
    await b.evaluate(() => api.netDisconnect && api.netDisconnect());
    await nap(500);
    await b.evaluate(() => (window.__in = []));
    await b.evaluate(o => api.netConnect({ url: '127.0.0.1:' + o.port, pw: '1', name: 'Боря' }), { port: PORT });
    await nap(2000);
    const inn = await b.evaluate(() => window.__in.join('\n'));
    ok('журнал чата после переподключения: открытое есть, скрытого нет', /Открытый Ани/.test(inn) && !/Слепой|Тайный Ани|Мастер (gm|blind|self)/.test(inn)); // prettier-ignore
    // ---------- «Открыть всем» и пометка ----------
    await h.evaluate(async () => {
      if (!document.querySelector('#chat')) await VTT.Chat.toggle();
      await new Promise(r => setTimeout(r, 500));
      const id = VTT.Chat.msgs.find(m => m.title === 'Слепой d20').id;
      document.querySelector(`[data-chopen="${id}"]`).click();
    });
    await nap(900);
    ok('«Открыть всем»: результат увидели оба игрока', (await Promise.all([a, b].map(w => see(w, 'Слепой d20')))).every(x => x.mine.length === 1)); // prettier-ignore
    // страница загружена заново посреди игры: игрок по-прежнему игрок (проверка 27.12.2026)
    await b.evaluate(() => location.reload());
    await nap(6000);
    const again = await roll(b, { kind: 'expr', expr: '2d6', title: 'После перезагрузки', vis: 'blind' });
    await nap(900);
    const [H2, B2] = await Promise.all([see(h, 'После перезагрузки'), see(b, 'После перезагрузки')]);
    ok('после перезагрузки страницы «вслепую» — без чисел у бросившего', again === null && !B2.mine.length && !B2.leak.length && H2.mine.length === 1, JSON.stringify([again, H2, B2])); // prettier-ignore
    ok('пометки «по сети» у бросков нет', !/по\s+сети/.test(await h.evaluate(() => document.querySelector('#chat').textContent)));
    await a.evaluate(async () => {
      if (!document.querySelector('#chat')) await VTT.Chat.toggle();
    });
    await nap(500);
    await a.screenshot({ path: path.join(__dirname, 'out', 'net13-player.png') });
    await h.screenshot({ path: path.join(__dirname, 'out', 'net13-host.png') });
    ok('без ошибок страницы', !errs.length, errs.join(' | '));
  } catch (e) {
    ok('проверка дошла до конца', false, e.stack);
  } finally {
    await Promise.all(apps.map(x => x.close().catch(() => {})));
  }
  const bad = res.filter(x => !x).length;
  console.log(`net13: ${res.length - bad} из ${res.length}`);
  process.exitCode = bad ? 1 : 0;
})();
