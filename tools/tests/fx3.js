// 0.038h: новое на столе и в интерфейсе — полоса босса, здоровье делениями, подсказка у токена, метка начала хода,
// пятна под ранеными, привязка к токену, выбор по тегу, зоны по поводам (ход, раунд, таймер, щелчок) и действия,
// окно «После боя», погода по календарю, новые частицы, «Что нового» со списком версий, ползунки громкости с процентами,
// бросок навыка GURPS по умолчанию, картинка в чате.
// Запуск (нужен сервер на 8765): node tools/tests/fx3.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1400);
    // сцена с боссом, героем и статистом
    await p.evaluate(() => {
      const T = VTT.Table._dbg(),
        sc = T.sc,
        g = sc.grid.size;
      sc.tokens = [
        { id: 'fb', name: 'Огр', x: g * 2, y: g * 2, size: 1, hp: { v: 30, max: 30 }, boss: true, tags: 'стража, двор' },
        { id: 'fh', name: 'Герой', x: g * 5, y: g * 2, size: 1, hp: { v: 10, max: 10 }, pc: true },
        { id: 'fm', name: 'Гоблин', x: g * 8, y: g * 2, size: 1, hp: { v: 7, max: 7 }, tags: 'стража' },
      ];
      sc.lights = [{ id: 'fl', x: g * 2.5, y: g * 2.5, bright: 2, dim: 4 }];
      sc.combat = { on: true, list: [{ tid: 'fb' }, { tid: 'fh' }, { tid: 'fm' }], active: 'fb', round: 1, mode: 'pass' };
      sc.splat = 'on';
      VTT.Table.kit.save();
      VTT.Table.kit.draw();
    });
    await p.waitForTimeout(300);
    ok('полоса босса над картой', (await p.textContent('.tb-boss').catch(() => '')).includes('Огр'));
    // урон по боссу: полоса и пятно
    await p.evaluate(() => {
      const t = VTT.Table._dbg().sc.tokens.find(x => x.id === 'fb');
      t.hp.v = 12;
      VTT.Table.kit.draw();
    });
    await p.waitForTimeout(300);
    const boss = await p.evaluate(() => ({
      txt: document.querySelector('.tb-boss').textContent,
      w: document.querySelector('.tb-boss-b i').style.width,
      sp: (VTT.Table._dbg().sc.splats || []).length,
    }));
    ok('полоса босса: 12 / 30, 40%', /12 \/ 30/.test(boss.txt) && parseFloat(boss.w) === 40, JSON.stringify(boss));
    ok('пятно под раненым', boss.sp === 1, String(boss.sp));
    // метка начала хода: запомнено место ходящего
    await p.evaluate(() => {
      const T = VTT.Table._dbg();
      T.sc.tokens.find(x => x.id === 'fb').x += T.sc.grid.size * 2;
      VTT.Table.kit.draw();
    });
    ok(
      'метка начала хода: место до движения',
      await p.evaluate(() => {
        const T = VTT.Table._dbg();
        return !!T.ts.turnStart && T.ts.turnStart.id === 'fb' && T.ts.turnStart.x === T.sc.grid.size * 2;
      })
    );
    // привязка: свет рядом едет с токеном
    await p.evaluate(() => {
      const T = VTT.Table._dbg(),
        t = T.sc.tokens.find(x => x.id === 'fb');
      t.x -= T.sc.grid.size * 2;
      VTT.Table.kit.draw();
      T.ts.sel = t;
      // привязка живет в окне «Настройки токена», вкладка «Вид» (0.042a)
      VTT.Table.kit.panel();
    });
    await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelector('[data-tcfg]') && document.querySelector('[data-tcfg]').click());
    await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('[data-tkctab="look"]') && document.querySelector('[data-tkctab="look"]').click());
    await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('[data-tatt="add"]') && document.querySelector('[data-tatt="add"]').click());
    await p.waitForTimeout(200);
    const att = await p.evaluate(async () => {
      const T = VTT.Table._dbg(),
        t = T.sc.tokens.find(x => x.id === 'fb'),
        l0 = T.sc.lights[0].x;
      t.x += T.sc.grid.size;
      VTT.Table.kit.draw();
      await new Promise(r => setTimeout(r, 200));
      return { n: (t.att || []).length, d: T.sc.lights[0].x - l0, g: T.sc.grid.size };
    });
    ok('привязка: свет едет за токеном', att.n >= 1 && att.d === att.g, JSON.stringify(att));
    // выбор по тегу
    const tag = await p.evaluate(async () => {
      const inp = document.querySelector('[data-tseltagq]');
      if (!inp) return 'нет поля';
      inp.value = 'стража';
      document.querySelector('[data-tseltag]').click();
      await new Promise(r => setTimeout(r, 200));
      return VTT.Table._dbg()
        .ts.multi.map(t => t.id)
        .sort()
        .join(',');
    });
    ok('выбор по тегу «стража»', tag === 'fb,fm', tag);
    // здоровье делениями у игрока: деления по доле хитов
    const seg = await p.evaluate(() => {
      const T = VTT.Table._dbg(),
        K = VTT.Table.kit;
      T.sc.hpWords = 'seg';
      T.ts.player = true;
      const r = K.hpSeg(T.sc.tokens.find(x => x.id === 'fb'));
      T.ts.player = false;
      delete T.sc.hpWords;
      return r;
    });
    ok('здоровье делениями: 12 из 30 — 2 деления из 4', seg === 2, String(seg));
    // подсказка у токена при наведении
    const [hx, hy] = await p.evaluate(() => {
      const d = VTT.Table._dbg(),
        t = d.sc.tokens.find(x => x.id === 'fm'),
        r = document.querySelector('.tb-cv').getBoundingClientRect(),
        c = VTT.Table.kit.tc(t);
      return [r.left + d.view.x + c[0] * d.view.s, r.top + d.view.y + c[1] * d.view.s];
    });
    await p.mouse.move(hx, hy);
    await p.mouse.move(hx + 2, hy + 1);
    await p.waitForTimeout(700);
    ok(
      'подсказка у токена: имя и хиты',
      /Гоблин/.test(await p.textContent('.tb-tip').catch(() => '')) && /7 \/ 7/.test(await p.textContent('.tb-tip').catch(() => ''))
    );
    await p.mouse.move(5, 5);
    // зоны: «в начале хода» и «по щелчку» с сообщением; «по таймеру» с броском — без ошибок
    const z = await p.evaluate(() => {
      const T = VTT.Table._dbg(),
        K = VTT.Table.kit,
        g = T.sc.grid.size,
        mk = (id, when, x) => ({
          id,
          type: 'rect',
          name: 'Зона ' + id,
          pts: [
            [x, 0],
            [x + g * 3, g * 5],
          ],
          color: '#34d6c8',
          width: 2,
          when,
          trig: 'msg',
          tmsg: 'сработало ' + id,
        });
      T.sc.drawings = [mk('zt', 'turn', g * 4), mk('zc', 'click', g * 7)];
      const a = K.zonesWhen(
          'turn',
          T.sc.tokens.find(x => x.id === 'fh')
        ),
        b2 = K.zoneClick('zc', ''),
        c = K.zonesWhen('round');
      return { a, b: b2, c, done: T.sc.drawings.map(d => !!d.tdone).join(',') };
    });
    ok('зоны: «в начале хода» и «по щелчку» срабатывают', z.a === 1 && z.b === true && z.done === 'true,true', JSON.stringify(z));
    // окно «После боя» (под автопроверкой — только со значением force)
    await p.evaluate(() => VTT.Qol.set('afterBattle', 'force'));
    await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('combat'));
    await p.waitForTimeout(250);
    await p.evaluate(() => document.querySelector('[data-tcend]').click());
    await p.waitForTimeout(400);
    ok(
      'окно «После боя» с участниками',
      /После боя/.test(await p.textContent('#mdl').catch(() => '')) && /Герой/.test(await p.textContent('#mdl').catch(() => ''))
    );
    await p.keyboard.press('Escape');
    await p.evaluate(() => VTT.Qol.set('afterBattle', true));
    // новые виды погоды рисуются
    for (const k of ['storm', 'dust', 'sparks', 'flies', 'ghosts', 'flock']) {
      const n = await p.evaluate(async k => {
        const T = VTT.Table._dbg();
        T.sc.weather = { kind: k, n: 1 };
        VTT.Table.kit.draw();
        await new Promise(r => setTimeout(r, 150));
        return VTT.Table.kit.fx.particles();
      }, k);
      ok('погода «' + k + '»: частицы есть', n > 0, String(n));
    }
    await p.evaluate(() => {
      delete VTT.Table._dbg().sc.weather;
      VTT.Table.kit.draw();
    });
    // «Что нового»: список версий сбоку
    await p.evaluate(() => VTT.Qol.run('whatsnew'));
    await p.waitForTimeout(400);
    const wn = await p.evaluate(() => ({
      n: document.querySelectorAll('#mdl [data-wnv]').length,
      on: (document.querySelector('#mdl .wn-v.on') || {}).textContent || '',
    }));
    ok('«Что нового»: версии сбоку, текущая выбрана', wn.n >= 10 && /текущая/.test(wn.on), JSON.stringify(wn));
    await p.click('#mdl [data-wnv="0.038g"]');
    ok('«Что нового»: переключение на 0.038g', /0\.038g/.test(await p.textContent('#mdl .wn-body')));
    await p.click('#mdl [data-wnt]');
    ok(
      '«Что нового»: список версий сворачивается',
      await p.evaluate(() => document.querySelector('#mdl .wn-m').classList.contains('wn-hide'))
    );
    await p.click('#mdl [data-wnt]');
    await p.keyboard.press('Escape');
    // ползунки громкости: каждый на своей строке, одной ширины, с процентом
    await p.evaluate(() => VTT.Table.kit.side && VTT.Table.kit.side.show('music'));
    await p.waitForTimeout(400);
    const sl = await p.evaluate(() => {
      const R = [...document.querySelectorAll('.snd-ch .snd-line')]
        .filter(l => l.getBoundingClientRect().width > 0)
        .map(l => {
          const r = l.querySelector('input[type=range]').getBoundingClientRect();
          return { w: Math.round(r.width), top: Math.round(r.top), pc: (l.querySelector('.snd-pc') || {}).textContent };
        });
      return {
        n: R.length,
        widths: [...new Set(R.map(x => x.w))].length,
        rows: new Set(R.map(x => x.top)).size,
        pc: R.every(x => /%$/.test(x.pc || '')),
      };
    });
    ok('ползунки громкости: 4 строки, одна ширина, проценты', sl.n === 4 && sl.widths === 1 && sl.rows === 4 && sl.pc, JSON.stringify(sl));
    // картинка в чате: запись с уменьшенной картинкой
    const ci = await p.evaluate(async () => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 40;
      const url = cv.toDataURL('image/png');
      await VTT.Chat.add({ kind: 'img', who: 'Ведущий', img: url, vis: 'open' });
      return VTT.Chat.msgs.some(m => m.kind === 'img' && m.img === url);
    });
    ok('картинка в чате сохраняется записью', ci);
    // GURPS: бросок по умолчанию — окно со списком навыков и уровнями
    await p.evaluate(async () => {
      const S = await VTT.Sys.get('gurps4'),
        E = VTT.Sys.eng(S);
      await api.charSave({ id: 'fxg', name: 'Гурпс FX', system: 'gurps4', data: E.blank ? E.blank(S) : {} });
    });
    await p.evaluate(() => VTT.go('char', { charId: 'fxg', tab: 'sheet', char: null }));
    await p.waitForTimeout(1500);
    // навыки — на своей вкладке листа
    await p.evaluate(() => {
      const tb = [...document.querySelectorAll('button')].find(x => /^\s*Навыки\s*$/.test(x.textContent));
      if (tb) tb.click();
    });
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      const b2 = document.querySelector('[data-gdefroll]');
      if (b2) b2.click();
    });
    await p.waitForTimeout(500);
    await p.fill('#mdl .g-defq', 'Climbing');
    await p.waitForTimeout(200);
    const dr = await p.evaluate(() => {
      const r = document.querySelector('#mdl .g-defr');
      return r ? { t: r.textContent, roll: !!r.querySelector('[data-wroll]') } : null;
    });
    ok('бросок по умолчанию: «Лазание» с броском', dr && /Climbing|Лазан/.test(dr.t) && dr.roll, JSON.stringify(dr));
    await p.keyboard.press('Escape');
  } catch (e) {
    errs.push('THROW ' + e.message.split('\n').slice(0, 3).join(' '));
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
