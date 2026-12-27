// Малые дополнения стола (решения автора 26.12.2026 по модулям Foundry): враги в очереди с первого хода, недавние действия,
// таймеры ведущего, эмодзи над токеном, поиск по чату, связанные потолки, эффекты под туманом.
// Запуск: сервер на 8765, node tools/tests/ext1.js [--shots <папка>]. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const { forPlayers } = require('../../net-view.js');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (c || info === undefined ? '' : ' ' + JSON.stringify(info).slice(0, 400)));
};
// ---------- что уходит игрокам ----------
{
  const tok = (id, o) => ({ id, name: id, x: 0, y: 0, ...o }),
    sc = hideFoe => ({
      id: 's',
      hideFoe,
      tokens: [tok('pc', { pc: 1 }), tok('a'), tok('b'), tok('c')],
      combat: {
        on: true,
        active: 'a',
        list: [
          { tid: 'pc', side: 'Противники' },
          { tid: 'a', side: 'Противники' },
          { tid: 'b', side: 'Противники', had: 1 },
          { tid: 'c', side: 'Противники' },
        ],
      },
    }),
    ids = v =>
      forPlayers({ scene: sc(v), chars: {} })
        .scene.combat.list.map(x => x.tid)
        .join();
  ok('сеть: без настройки видны все', ids(false) === 'pc,a,b,c', ids(false));
  ok('сеть: враг, который еще не ходил, в очереди не уходит', ids(true) === 'pc,a,b', ids(true));
}
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a),
    shot = async (k, o = {}) => SH && (await p.screenshot({ path: `${SH}/ext-${k}.png`, ...o }));
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    const S = await VTT.Sys.get('gurps4'),
      E = VTT.Sys.eng(S),
      c = { id: 'ex-h', name: 'Бруно', system: 'gurps4', data: E.blank(S) };
    E.take(S, c, { raw: S.lib.skills.find(e => e.name === 'Knife'), type: 'skill' });
    c.data.skills.at(-1).points = 24;
    E.take(S, c, { raw: S.lib.equipment.find(e => e.name === 'Large Knife'), type: 'item' });
    await api.charSave(c);
    await go('table');
    await Z(1200);
    await VTT.Table.addExternal({ charId: 'ex-h', name: 'Бруно' });
    for (const n of ['Орк', 'Гоблин']) await VTT.Table.addExternal({ name: n });
    await Z(500);
    window.TS = (await import('./table-state.js')).TS;
    window.T = VTT.Table.kit;
    const g = TS.sc.grid.size;
    TS.sc.tokens.forEach((t, i) => ((t.x = g * (4 + i * 3)), (t.y = g * 5)));
    [window.A, window.B, window.C] = TS.sc.tokens;
    B.side = C.side = 'enemy';
  });
  // ---------- очередь ----------
  let r = await ev(async () => {
    TS.sc.hideFoe = true;
    document.querySelector('[data-ttab="combat"]').click();
    await Z(300);
    document.querySelector('[data-tcstart]').click();
    await Z(400);
    TS.sc.combat.mode = 'init';
    const O = [A, B, C].map(t => TS.sc.combat.list.find(x => x.tid === t.id));
    O.forEach((x, i) => ((x.init = 20 - i), delete x.had, (x.acted = false)));
    TS.sc.combat.active = A.id;
    O[0].had = 1;
    TS.plEl = TS.plEl || null;
    const names = () => {
        const d = document.createElement('div');
        const was = TS.sc.fog;
        T.ribbon(d);
        TS.sc.fog = was;
        return [...d.querySelectorAll('small')].map(x => x.textContent);
      },
      out = [names()];

    const nx = document.querySelector('[data-tcnext]');
    nx.click();
    await Z(600);
    out.push(names());
    return { out, had: TS.sc.combat.list.map(x => x.had || 0) };
  });
  ok('лента: врагов до первого хода нет, походивший появился', r.out[0].join() === 'Бруно' && r.out[1].join() === 'Бруно,Орк', r);
  // ---------- недавние ----------
  r = await ev(async () => {
    TS.sel = A;
    TS.tgts = [B.id];
    const { bus } = await import('./reg.js');
    const { rollAny } = await import('./util.js');
    T.argon.setShow('on');
    await Z(500);
    const none = !!document.querySelector('.tb-arg [data-argopen="rec"]');
    const w = document.querySelector('.tb-arg .arg-a button.roll') || document.querySelector('.tb-arg button.roll');
    w.click();
    await Z(300);
    const go = document.querySelector('#rcGo');
    if (go) go.click();
    await Z(500);
    rollAny({ kind: 'gurps', target: 11, title: 'Проверка удачи', cid: 'ex-h' });
    rollAny({ kind: 'expr', expr: '1d6', title: 'Урон: нож', cid: 'ex-h' });
    void bus;
    await Z(500);
    document.querySelector('.tb-arg [data-argopen="rec"]').click();
    await Z(600);
    const L = [...document.querySelectorAll('.arg-pop .arg-rb')];
    return { none, L: L.map(x => [x.textContent, !!x.dataset.wroll, x.dataset.argrec]) };
  });
  ok('недавние: до бросков группы нет', !r.none, r);
  ok(
    'недавние: атака живой кнопкой, свой бросок — прежним, урона нет',
    r.L.length === 2 && !r.L[0][1] && r.L[0][2] === '0' && r.L[1][1],
    r
  );
  await shot('recent');
  r = await ev(async () => {
    const k0 = VTT.Chat.msgs.length;
    document.querySelector('.arg-pop [data-argrec]').click();
    await Z(300);
    const go = document.querySelector('#rcGo');
    if (go) go.click();
    await Z(400);
    return { d: VTT.Chat.msgs.length - k0, t: VTT.Chat.msgs.at(-1).title };
  });
  ok('недавние: нажатие повторяет бросок', r.d === 1 && /удачи/.test(r.t), r);
  await ev(() => T.argon.setShow('off'));
  // ---------- таймеры ----------
  await p.click('[data-ttimers]');
  await p.fill('.tmr-f [name=name]', 'Ритуал');
  await p.fill('.tmr-f [name=min]', '2');
  await p.click('.tmr-f .btn:not(.ghost)');
  await p.waitForTimeout(400);
  r = await ev(() => ({ s: document.querySelector('.tb-tmrs').textContent, pop: document.querySelectorAll('.tmr-p li').length }));
  ok('таймер: плашка на карте и строка в окне', /Ритуал\s*(2:00|1:59)/.test(r.s) && r.pop === 1, r);
  await shot('timers');
  r = await ev(async () => {
    const t = TS.store.timers[0];
    TS.sc.paused = true;
    await Z(350);
    const held = [t.run, t.held],
      l = t.left;
    await Z(400);
    const same = T.timers.left(t) === l;
    delete TS.sc.paused;
    await Z(350);
    const back = !!t.run && !t.held;
    T.timers.act(t.id, 'pause');
    const st = t.run;
    T.timers.act(t.id, 'more');
    const more = T.timers.left(t) > l + 50000;
    T.timers.act(t.id, 'pause');
    t.left = 300;
    t.run = Date.now();
    await Z(900);
    const over = t.over === 1 && VTT.Chat.msgs.at(-1).text;
    T.timers.add('Засада', 1, true);
    const pub = T.timers.pub().map(x => x.name);
    for (const x of [...TS.store.timers]) T.timers.act(x.id, 'del');
    return { held, same, back, st, more, over, pub, gone: !document.querySelector('.tb-tmrs') };
  });
  ok('таймер: пауза игры держит, продолжение отпускает', r.held[0] === 0 && r.held[1] === 1 && r.same && r.back, r);
  ok('таймер: стоп, плюс минута, время вышло — запись в чате', r.st === 0 && r.more && /время вышло/.test(r.over), r);
  ok('таймер: «только мне» игрокам не уходит, убранные плашки пропали', r.pub.join() === 'Ритуал' && r.gone, r);
  // секунды (замечание автора 27.12.2026): поле, быстрые кнопки, пустое время
  await p.fill('.tmr-f [name=min]', '1');
  await p.fill('.tmr-f [name=sec]', '30');
  await p.click('.tmr-f .btn:not(.ghost)');
  await p.click('.tmr-q [data-tmrq=":10"]');
  await shot('timers-sec');
  r = await ev(() => [...document.querySelectorAll('.tmr-f .tmr-m input')].map(x => x.value).join('|'));
  ok('таймер: кнопка «10 с» ставит секунды и убирает минуты', r === '|10', r);
  await p.click('.tmr-f .btn:not(.ghost)');
  await p.waitForTimeout(150);
  r = await ev(() => {
    const L = TS.store.timers.map(t => t.dur),
      t = TS.store.timers[1],
      l = T.timers.left(t);
    T.timers.act(t.id, 'more');
    const plus = Math.round((T.timers.left(t) - l) / 1000),
      n = TS.store.timers.length;
    T.timers.add('Пусто', '', false, '');
    const none = TS.store.timers.length === n;
    for (const x of [...TS.store.timers]) T.timers.act(x.id, 'del');
    return { L, plus, none };
  });
  ok(
    'таймер: 1 мин 30 с и 10 с, короткому прибавляют 10 с, пустой не запускается',
    r.L.join() === '90000,10000' && r.plus === 10 && r.none,
    r
  );
  // ---------- эмодзи ----------
  await p.keyboard.press('Escape');
  r = await ev(async () => {
    const { Emoji } = await import('./table-emoji.js'),
      { Vfx } = await import('./table-vfx.js');
    window.Emoji = Emoji;
    TS.sc._fx = [];
    Emoji.pick(A, T.menus.tokRect(A));
    await Z(100);
    const nB = document.querySelectorAll('.emo-b').length;
    document.querySelector('.emo-b[data-emo="1"]').click();
    const e = TS.sc._fx.at(-1);
    B.hidden = true;
    Emoji.show(B, 2);
    const hid = TS.sc._fx.length;
    B.hidden = false;
    VTT.Table.mark({ x: 1, y: 1, fx: { k: 'emo', n: 999, x: 1, y: 1 } });
    await Z(500);
    return { nB, k: e && e.k, n: e && e.n, hid, busy: Vfx.busy(), last: JSON.parse(localStorage.getItem('vtt:emoji')) };
  });
  ok(
    'эмодзи: выбор, уходит игрокам, у скрытого токена — только у себя',
    r.nB === 32 && r.k === 'emo' && r.n === 1 && r.hid === 1 && r.busy,
    r
  );
  await shot('emoji');
  // ---------- поиск по чату ----------
  r = await ev(async () => {
    const { ChatFind } = await import('./chat-find.js');
    VTT.Chat.add({ kind: 'msg', who: 'Мастер', text: 'Трактирщик говорит о старой мельнице', vis: 'open' });
    VTT.Chat.add({ kind: 'msg', who: 'Мастер', text: 'Дождь усилился', vis: 'open' });
    await VTT.Chat.toggle();
    await Z(400);
    document.querySelector('#chat [data-chact="find"]').click();
    const i = document.querySelector('[data-chfind]');
    i.value = 'мельница';
    i.dispatchEvent(new Event('input', { bubbles: true }));
    await Z(100);
    const L = [...document.querySelectorAll('#chat .ch-m')].map(x => x.textContent);
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const all = document.querySelectorAll('#chat .ch-m').length;
    const h = { kind: 'roll', hidden: 1, who: 'Аня', title: 'Обман', total: 17 };
    return {
      L,
      foc: document.querySelectorAll('[data-chfind]').length,
      all,
      leak: ChatFind.hit(h, 'обман') || ChatFind.hit(h, '17'),
      own: ChatFind.hit(h, 'скрытый'),
    };
  });
  ok(
    'чат: находит слово с другим окончанием, Esc закрывает поиск',
    r.L.length === 1 && /мельнице/.test(r.L[0]) && r.foc === 0 && r.all > 2,
    r
  );
  ok('чат: чужой скрытый бросок поиск не выдает', !r.leak && r.own, r);
  await p.keyboard.press('Control+k');
  await p.waitForTimeout(900);
  await p.keyboard.type('трактирщик');
  await p.waitForTimeout(500);
  r = await ev(() => [...document.querySelectorAll('.jp-l li')].map(x => x.textContent.replace(/\s+/g, ' ')));
  ok(
    'Ctrl+K находит запись чата',
    r.some(x => /Трактирщик/.test(x) && /Чат/.test(x)),
    r
  );
  await p.keyboard.press('Escape');
  // ---------- потолки ----------
  // последний кадр: открытый потолок у ведущего полупрозрачный (0,45)
  const near = (a, q) => a.slice(-2).every((v, i) => Math.abs(v - q[i]) < 0.01);
  r = await ev(async () => {
    const g = TS.sc.grid.size,
      box = (id, x) => ({ id, type: 'rect', pts: [[g * x, g * 9], [g * (x + 2), g * 11]], roof: true, roofG: 'Замок', fill: '#ff0000', fillA: 1, color: '#ff0000' }); // prettier-ignore
    TS.sc.drawings = [box('r1', 4), box('r2', 9)];
    TS.preview = true;
    A.pc = 1;
    const al = async () => {
      T.drawNow ? T.drawNow() : T.draw();
      await Z(150);
      const q = [];
      const G0 = CanvasRenderingContext2D.prototype.fill;
      CanvasRenderingContext2D.prototype.fill = function (...a) {
        if (this.canvas === TS.cv) q.push([this.fillStyle, this.globalAlpha]);
        return G0.apply(this, a);
      };
      T.draw();
      await Z(150);
      CanvasRenderingContext2D.prototype.fill = G0;
      return q.filter(x => /ff0000|255, 0, 0/.test(x[0])).map(x => x[1]);
    };
    A.x = g * 1;
    A.y = g * 1;
    const out = await al();
    A.x = g * 4.5;
    A.y = g * 9.5;
    const both = await al();
    TS.sc.drawings[1].roofG = '';
    const one = await al();
    TS.preview = false;
    return { out, both, one };
  });
  ok(
    'потолки: вошел под один — открылись оба связанных',
    near(r.out, [0.35, 0.35]) && near(r.both, [0.1575, 0.1575]) && near(r.one, [0.1575, 0.35]),
    r
  );
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
