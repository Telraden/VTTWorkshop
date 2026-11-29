// Игровой чат: открыть кнопкой, бросок командой /r, бросок только ведущему /gr и вслепую /br, режим по умолчанию
// переключателем, бросок с листа попадает в чат, сообщение, /me, шепот, /помощь, сохранение ленты после перезагрузки.
// Снимок chat1.png. Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/chat1.js
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const send = async t => {
    await p.fill('#chat [data-chin]', t);
    await p.press('#chat [data-chin]', 'Enter');
    await p.waitForTimeout(350);
  };
  const last = () => p.evaluate(() => VTT.Chat.msgs[VTT.Chat.msgs.length - 1]);
  try {
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(900);
    await p.click('#chatBtn');
    await p.waitForTimeout(300);
    ok('чат открывается кнопкой вверху', await p.isVisible('#chat'));
    await send('/r 2d6+1 атака');
    let m = await last();
    ok(
      `/r: бросок в ленте, открыто (${m && m.title} = ${m && m.total}, ${m && m.vis})`,
      m && m.kind === 'roll' && m.title === 'атака' && m.vis === 'open' && m.total >= 3 && m.total <= 13
    );
    await send('/gr 1d20+5 внимательность');
    m = await last();
    ok(`/gr: только ведущему (${m && m.vis}), отметка в карточке`, m && m.vis === 'gm' && (await p.$$('#chat .ch-roll.sec')).length === 1);
    await send('/br 3d6 восприятие');
    m = await last();
    ok(`/br: вслепую (${m && m.vis})`, m && m.vis === 'blind');
    await send('/g 12 Скрытность');
    m = await last();
    ok(
      `/g 12: GURPS 3d6 против 12, вердикт «${m && m.verdict}»`,
      m && /3d6 против 12/.test(m.expr) && /Успех|Провал|Критический/.test(m.verdict || '')
    );
    // режим по умолчанию — «Только ведущему»: обычный бросок с кнопки кубов тоже скрыт
    await p.click('#chat [data-chvis="gm"]');
    await p.waitForTimeout(200);
    await p.evaluate(() => VTT.rollAny({ kind: 'expr', expr: '1d6', title: 'с листа' }));
    await p.waitForTimeout(300);
    m = await last();
    ok(`бросок не из чата идет в чат с режимом чата (${m && m.title}, ${m && m.vis})`, m && m.title === 'с листа' && m.vis === 'gm');
    await p.click('#chat [data-chvis="open"]');
    await send('Всем привет');
    await send('/me осматривает дверь');
    await send('/w Ольга за дверью кто-то есть');
    const L = await p.evaluate(() => VTT.Chat.msgs.slice(-3).map(x => [x.kind, x.who, x.vis || '', x.to || ''].join('|')));
    ok(
      `сообщение, действие и шепот (${L.join('; ')})`,
      L[0] === 'text|Ведущий||' && L[1] === 'me|Ведущий||' && L[2] === 'w|Ведущий|gm|Ольга'
    );
    await send('/помощь');
    m = await last();
    ok('/помощь показывает команды', m && m.kind === 'sys' && /\/gr/.test(m.text));
    const n0 = await p.evaluate(() => VTT.Chat.msgs.length);
    await p.screenshot({ path: path.join(__dirname, 'chat1.png') });
    await p.waitForTimeout(500);
    await p.reload();
    await p.waitForTimeout(900);
    await p.click('#chatBtn');
    await p.waitForTimeout(400);
    const n1 = await p.evaluate(() => VTT.Chat.msgs.length);
    ok(`лента сохраняется после перезагрузки (${n0} → ${n1})`, n1 === n0);
    await send('/нет-такой');
    ok('неизвестная команда не отправляется', (await p.evaluate(() => VTT.Chat.msgs.length)) === n1);
    // время записи — точное по часам компьютера, у записи своя кнопка удаления
    const t0 = await p.$eval('#chat .ch-m:last-child .ch-t', x => x.textContent.trim());
    ok(`время записи точное: «${t0}»`, /^\d{2}:\d{2}:\d{2}$/.test(t0));
    await p.click('#chat .ch-m:last-child [data-chdel]');
    await p.waitForTimeout(300);
    ok('удаление одной записи', (await p.evaluate(() => VTT.Chat.msgs.length)) === n1 - 1);
    // второе окно приложения (лист в отдельном окне): запись из него появляется в первом
    const p2 = await p.context().newPage();
    await p2.goto(URL0);
    await p2.waitForTimeout(1000);
    await p2.evaluate(() => VTT.Chat.send('Из другого окна'));
    await p.waitForTimeout(500);
    ok('запись из другого окна приходит в чат стола', await p.evaluate(() => VTT.Chat.msgs.some(m => m.text === 'Из другого окна')));
    await p2.close();
  } catch (e) {
    errs.push('EX ' + e.message.split('\n')[0]);
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'ошибок страницы нет');
  const bad = out.some(x => x.startsWith('FAIL')) || errs.length;
  console.log(bad ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ OK');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
