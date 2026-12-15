// tqa1: доступные техники GURPS и АвПП (gurps-tech-auto.js, просьба автора 14.12.2026): в блоке «Техники» сами появляются техники
// от навыков персонажа с 0 очков, уровень по умолчанию и штраф видны, в персонажа не записываются; купленная заменяет доступную;
// «Вложить очки» делает ее купленной. Окно подтверждения броска (util-dice.js rollConfirm): выбор техники к атаке и навыку,
// цель и запись в чате. Стол: техника в панели «Цель и атака» (attack-tbox.js) и навык атаки в strikeList.
// Запуск (нужен сервер на 8765): node tools/tests/tqa1.js [--shots]
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = process.argv.includes('--shots');
const OUT = path.join(__dirname, '..', '..', 'notes', 'tech-auto-shots');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ')));
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 400)));
  };
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонажи: GURPS с Каратэ, Палашом и Фотографией; АвПП с Акробатикой и Дракой
  await p.evaluate(async () => {
    const mk = async (sys, id, name, sk, eq) => {
      const S = await VTT.Sys.get(sys),
        L = await GURPS4.lib(S);
      S.lib = S.lib || L;
      const one = (n, pts) => Object.assign(JSON.parse(JSON.stringify(L.skills.find(x => x.name === n && !x.tech))), { points: pts });
      const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: sk.map(([n, pts]) => one(n, pts)), spells: [], equip: [], conds: [] };
      for (const e of eq) d.equip.push(JSON.parse(JSON.stringify(L.equipment.find(x => x.name === e))));
      await api.charSave({ id, name, system: sys, data: d, updated: Date.now() });
    };
    await mk(
      'gurps4',
      'tqa-g',
      'Техник',
      [
        ['Karate', 4],
        ['Broadsword', 4],
        ['Photography', 1],
        ['Rapier', 2],
        ['Bow', 1],
      ],
      ['Broadsword']
    );
    await mk(
      'avpp',
      'tqa-a',
      'Акробат',
      [
        ['Acrobatics', 4],
        ['Brawling', 2],
      ],
      []
    );
  });
  await p.reload();
  await W(1500);
  // ---------- расчет ----------
  const calc = await p.evaluate(async () => {
    const { TechAuto } = await import('./gurps-tech-auto.js');
    const G = await api.charLoad('tqa-g'),
      A = await api.charLoad('tqa-a'),
      SG = await VTT.Sys.get('gurps4'),
      SA = await VTT.Sys.get('avpp');
    SG.lib = SG.lib || (await GURPS4.lib(SG));
    SA.lib = SA.lib || (await GURPS4.lib(SA));
    const LG = TechAuto.list(SG, G.data),
      LA = TechAuto.list(SA, A.data),
      C = GURPS4.calc(G.data),
      kar = GURPS4.skillLevel(G.data, G.data.skills[0], C).lvl,
      bk = LG.find(x => x.lib.name === 'Back Kick'),
      mpc = LG.find(x => x.lib.name === 'Motion-Picture Camera'),
      pvk = LG.find(x => x.lib.name === 'Pole-Vault Kick'),
      // общие техники с подстановкой навыка (@Unarmed or Melee Weapon Skill@ и др.) — по меткам навыков GCS
      LW = TechAuto.list(SG, G.data, GURPS4.calc(G.data), { gen: 'with' }),
      GEN = TechAuto.general(SG, G.data),
      ph = n => LW.filter(x => x.lib.name === n).map(x => x.par && x.par.name),
      kick = LG.find(x => x.lib.name === 'Kicking' && x.attr),
      acr = LA.filter(x => x.lib.en === 'Acrobatic Stand' || x.lib.name === 'Acrobatic Stand'),
      ev = LA.filter(x => (x.lib.en || x.lib.name) === 'Evade'),
      hb = LA.filter(x => (x.lib.en || x.lib.name) === 'Head Butt'),
      fs = TechAuto.forSkill(SG, G.data, 'Broadsword');
    return {
      n: LG.length,
      nKar: LG.filter(x => x.par && x.par.name === 'Karate').length,
      anyAt: LW.some(x => /@/.test(x.rec.name + x.rec.default.name + JSON.stringify(x.rec.prereqs || ''))),
      parry: LG.some(x => ['parry', 'block'].includes((x.lib.default || {}).type)),
      kar,
      bk: bk && { lvl: bk.lvl, mod: bk.mod, limit: bk.limit, why: bk.why },
      mpc: mpc && { lvl: mpc.lvl, limit: mpc.limit },
      pvk: pvk && { miss: pvk.miss, buy: !!TechAuto.toBought(SG, G.data, pvk.key) },
      bkMiss: bk && bk.miss,
      feint: ph('Feint'),
      counter: ph('Counterattack'),
      ground: ph('Ground Fighting'),
      mounted: LW.filter(x => x.lib.name === 'Mounted Shooting').map(x => ({ p: x.par.name, miss: x.miss })),
      back: ph('Back Strike'),
      retain: ph('Retain Weapon'),
      arm: ph('Arm Lock'),
      genInList: LG.some(x => x.gen),
      genFeint: (GEN.find(g => g.lib.name === 'Feint') || { items: [] }).items.map(a => a.par.name),
      genN: GEN.length,
      genOne: GEN.filter(g => g.lib.name === 'Feint').length,
      tgtd: LW.some(x => /Targeted Attack/.test(x.lib.name)),
      featRec: (() => {
        const f = LW.find(x => x.lib.name === 'Feint' && x.par.name === 'Rapier');
        const r = f && TechAuto.toBought(SG, G.data, f.key);
        return r && { d: r.default.name, pre: JSON.stringify(r.prereqs || {}).includes('@') };
      })(),
      kick: kick && { lvl: kick.lvl, dx: C.dx, attr: kick.attr },
      acr: acr.map(x => ({ ru: x.ru, mod: x.mod, limit: x.limit })),
      ev: ev.map(x => ({ ru: x.ru, limit: x.limit, par: x.parRu })),
      hb: hb.map(x => ({ ru: x.ru, par: x.parRu, mod: x.mod })),
      fs: fs.map(x => x.ru + ':' + x.d),
      stored: G.data.skills.filter(s => s.tech).length,
      skn: GURPS4.strikeList(SG, G.data).map(x => x.skn),
    };
  });
  ok('GURPS: доступные техники есть, от Каратэ — группой', calc.n > 10 && calc.nKar > 10, `${calc.n}, от Каратэ ${calc.nKar}`);
  ok('подстановки «@…@» раскрыты в записи и требованиях, умолчаний от парирования и блока нет', !calc.anyAt && !calc.parry);
  ok(
    'Удар ногой назад (Back Kick): Каратэ −4, не выше Каратэ',
    calc.bk && calc.bk.lvl === calc.kar - 4 && calc.bk.mod === -4 && calc.bk.limit === 0,
    JSON.stringify(calc.bk) + ' Каратэ ' + calc.kar
  );
  ok(
    'техника без предела в данных (Motion-Picture Camera) — по умолчанию, без предела',
    calc.mpc && calc.mpc.limit == null,
    JSON.stringify(calc.mpc)
  );
  ok(
    'требования: Pole-Vault Kick без Прыжков — видна, купить нельзя, видно, чего не хватает',
    calc.pvk && calc.pvk.miss.length === 1 && /Прыж/.test(calc.pvk.miss[0]) && !calc.pvk.buy && calc.bkMiss.length === 0,
    JSON.stringify(calc.pvk)
  );
  ok(
    'общие: Финт от Рапиры, Каратэ и Палаша (один раз на навык), не от Фотографии и Лука',
    ['Rapier', 'Karate', 'Broadsword'].every(n => calc.feint.filter(x => x === n).length === 1) &&
      !calc.feint.includes('Photography') &&
      !calc.feint.includes('Bow'),
    calc.feint.join(', ')
  );
  ok(
    'общие: Контратака от навыков ближнего боя',
    calc.counter.includes('Rapier') && calc.counter.includes('Broadsword'),
    calc.counter.join(', ')
  );
  ok(
    'общие: Бой лежа от любого боевого навыка (и Лука)',
    calc.ground.includes('Bow') && !calc.ground.includes('Photography'),
    calc.ground.join(', ')
  );
  ok(
    'общие: Стрельба верхом от Лука — требования «или» не выполнены, видно чего нет',
    calc.mounted.length === 1 && calc.mounted[0].p === 'Bow' && calc.mounted[0].miss.length === 1 && / или /.test(calc.mounted[0].miss[0]),
    JSON.stringify(calc.mounted)
  );
  ok('в листе общие не раскрываются под каждый навык (группы «Доступно от …» — только свои записи)', !calc.genInList);
  ok(
    '«Общие приемы»: одна строка Финта, в ней только Рапира (у Каратэ и Палаша — свои записи)',
    calc.genOne === 1 && calc.genFeint.join() === 'Rapier',
    calc.genFeint.join(', ') + ' / строк ' + calc.genN
  );
  ok(
    'оружейные общие (Удар назад) — от Палаша и Рапиры, не от Каратэ («руки — не оружие»)',
    calc.back.includes('Broadsword') && calc.back.includes('Rapier') && !calc.back.includes('Karate') && !calc.back.includes('Bow'),
    calc.back.join(', ')
  );
  ok(
    'Удержание оружия: не от Каратэ; Залом руки — от оружия ближнего боя',
    !calc.retain.includes('Karate') && calc.retain.includes('Rapier') && calc.arm.includes('Broadsword') && !calc.arm.includes('Karate'),
    calc.retain.join(',') + ' / ' + calc.arm.join(',')
  );
  ok('прицельная атака «@Skill@» не раскрывается', !calc.tgtd);
  ok(
    'купленная из общей: навык и требования без подстановки',
    calc.featRec && calc.featRec.d === 'Rapier' && !calc.featRec.pre,
    JSON.stringify(calc.featRec)
  );
  ok('от атрибута (Kicking, ЛВ −2)', calc.kick && calc.kick.attr && calc.kick.lvl === calc.kick.dx - 2, JSON.stringify(calc.kick));
  ok('в персонажа не записаны', calc.stored === 0);
  ok(
    'АвПП: Акробатический подъем — Акробатика −6, не выше Акробатики',
    calc.acr.length === 1 && calc.acr[0].mod === -6 && calc.acr[0].limit === 0,
    JSON.stringify(calc.acr)
  );
  ok('АвПП: Уклонение от встречи один раз, предел +5 из текста', calc.ev.length === 1 && calc.ev[0].limit === 5, JSON.stringify(calc.ev));
  ok('АвПП: «Драка или Каратэ» — от Драки', calc.hb.length === 1 && /Драк/.test(calc.hb[0].par), JSON.stringify(calc.hb));
  ok('техники к атаке Палашом', calc.fs.length > 0, calc.fs.join(', '));
  ok('strikeList: навык атаки (skn)', calc.skn.includes('Broadsword'), calc.skn.join(', '));
  // ---------- лист ----------
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('char', { charId: 'tqa-g', tab: 'sheet' }));
  await W(1500);
  const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab).filter(Boolean));
  for (const t of tabs) {
    if (await p.$('.g-tech')) break;
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(300);
  }
  const blk = await p.evaluate(() => {
    const s = document.querySelector('.g-tech');
    return (
      s && { txt: s.textContent, grp: s.querySelectorAll('[data-gskfold^="tq:"]').length, empty: /Техник пока нет/.test(s.textContent) }
    );
  });
  ok('блок «Техники»: группы «Доступно от …», не пустой', blk && blk.grp >= 2 && !blk.empty, blk && blk.grp);
  // раскрыть группу Каратэ
  await p.click('.g-tech [data-gskfold="tq:Каратэ"]');
  await W(600);
  const rows = await p.evaluate(() => {
    const L = [...document.querySelectorAll('.g-tech tr.g-tq-r')];
    const r = L.find(x => /Back Kick/.test(x.textContent));
    return { n: L.length, bk: r && r.textContent.replace(/\s+/g, ' '), roll: !!(r && r.querySelector('[data-wroll]')) };
  });
  ok('группа раскрыта: строки с уровнем и штрафом', rows.n > 10 && rows.bk && /Каратэ −4/.test(rows.bk) && rows.roll, rows.bk);
  const pv = await p.evaluate(() => {
    const r = [...document.querySelectorAll('.g-tech tr.g-tq-r')].find(x => /Pole-Vault Kick/.test(x.textContent));
    const b = r && r.querySelector('.g-tqbuy');
    return r && { miss: (r.querySelector('.g-tq-miss') || {}).textContent, dis: b && b.disabled, lab: b && b.getAttribute('aria-label') };
  });
  ok(
    'в листе: «для очков нужно: …», кнопка выключена',
    pv && /нужно/.test(pv.miss || '') && pv.dis && /нельзя/.test(pv.lab),
    JSON.stringify(pv)
  );
  // снимок группы «Общие приемы» с заголовком блока (по рамке tbody)
  const genShot = async name => {
    const el = p.locator('.g-tq-gen:visible').first();
    if (!(await el.count())) return console.log('нет видимой группы «Общие приемы» для снимка ' + name);
    await el.scrollIntoViewIfNeeded();
    await W(300);
    await el.screenshot({ path: path.join(OUT, name) });
  };
  // «Общие приемы»: одна свернутая группа, строка на технику с уровнями от навыков
  await p.click('.g-tech [data-gskfold="tq:*общие"]');
  await W(600);
  const gen = await p.evaluate(() => {
    const r = [...document.querySelectorAll('.g-tech tr.g-tq-g')].find(x => /Feint/.test(x.textContent));
    const m = [...document.querySelectorAll('.g-tech tr.g-tq-g')].find(x => /Mounted Shooting/.test(x.textContent));
    return {
      n: document.querySelectorAll('.g-tech tr.g-tq-g').length,
      feint: r && r.textContent.replace(/\s+/g, ' '),
      chips: r ? [...r.querySelectorAll('.g-tq-one')].map(x => x.textContent.replace(/\s+/g, ' ').trim()) : [],
      roll: !!(r && r.querySelector('.g-tq-one [data-wroll]')),
      m: !!m,
    };
  });
  ok(
    'группа «Общие приемы»: Финт — «навык ближнего боя ±0», уровень от Рапиры кнопкой броска',
    gen.n > 3 && /навык ближнего боя ±0/.test(gen.feint || '') && gen.chips.length === 1 && /Рапира/.test(gen.chips[0]) && gen.roll,
    JSON.stringify(gen)
  );
  // заголовок группы: вид групп навыков (кнопка на всю строку, счетчик значком), раскрытие без перерисовки, с клавиатуры
  const hd = await p.evaluate(async () => {
    const W = ms => new Promise(r => setTimeout(r, ms));
    const b = document.querySelector('.g-tech [data-gskfold="tq:*общие"]'),
      tb = b.closest('tbody'),
      th = b.closest('th');
    tb._mark = 1;
    const n = b.querySelector('.g-grp-n'),
      cs = getComputedStyle(b);
    const r = {
      full: b.getBoundingClientRect().width >= th.getBoundingClientRect().width - 2,
      badge: !!n && getComputedStyle(n).borderTopStyle === 'solid',
      bg: cs.backgroundColor,
      open: b.getAttribute('aria-expanded'),
    };
    b.click();
    await W(200);
    const b2 = document.querySelector('.g-tech [data-gskfold="tq:*общие"]');
    r.same = b2.closest('tbody')._mark === 1;
    r.closed = b2.getAttribute('aria-expanded') === 'false' && b2.closest('tbody').classList.contains('fold');
    r.hidden = [...b2.closest('tbody').querySelectorAll('tr.g-tq-g')].every(x => !x.offsetParent);
    return r;
  });
  await p.focus('.g-tech [data-gskfold="tq:*общие"]');
  await p.keyboard.press('Enter');
  await W(300);
  const kb = await p.evaluate(() => {
    const b = document.querySelector('.g-tech [data-gskfold="tq:*общие"]');
    return b.getAttribute('aria-expanded') === 'true' && [...b.closest('tbody').querySelectorAll('tr.g-tq-g')].some(x => x.offsetParent);
  });
  ok(
    'заголовок группы: вся строка — кнопка, счетчик значком, фон не серый',
    hd.full && hd.badge && /rgba\(0, 0, 0, 0\)|transparent/.test(hd.bg),
    JSON.stringify(hd)
  );
  ok(
    'свернуть и раскрыть группу — без перерисовки листа, Enter с клавиатуры',
    hd.same && hd.closed && hd.hidden && kb,
    JSON.stringify({ ...hd, kb })
  );
  // снимки блока во всех видах оформления и обеих темах
  const lookShots = async w => {
    // все группы свернуты — на снимке заголовки групп
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Escape');
    await W(200);
    await p.evaluate(() => document.querySelectorAll('.g-tech .g-tq-t [data-gskfold][aria-expanded="true"]').forEach(b => b.click()));
    await W(300);
    for (const look of ['forged', 'quiet', 'soft'])
      for (const th of ['dark', 'light']) {
        await p.evaluate(
          ([look, th]) => {
            window.uiLook && window.uiLook.set(look);
            VTT.appTheme && VTT.appTheme(th);
          },
          [look, th]
        );
        await W(400);
        const el = p.locator('.g-tech').first();
        await el.scrollIntoViewIfNeeded();
        await el.screenshot({ path: path.join(OUT, `tqa-head-${w}-${look}-${th}.png`) });
      }
    await p.evaluate(() => {
      window.uiLook && window.uiLook.set('forged');
      VTT.appTheme && VTT.appTheme('dark');
    });
    await W(300);
  };
  if (SHOTS) {
    await genShot('tqa-general-1440.png');
    await lookShots(1440);
  }
  // «+» у Стрельбы верхом: выбор навыка, Лук — требования не выполнены
  await p.evaluate(() => {
    const m = [...document.querySelectorAll('.g-tech tr.g-tq-g')].find(x => /Mounted Shooting/.test(x.textContent));
    m.querySelector('[data-gtqgen]').click();
  });
  await W(500);
  const ms = await p.evaluate(() => {
    const b = document.querySelector('#mdl [data-gtqadd]');
    return b && { dis: b.disabled, txt: document.querySelector('#mdl').textContent.replace(/\s+/g, ' ') };
  });
  ok(
    '«+» в общей строке — выбор навыка; требования не выполнены — нельзя',
    ms && ms.dis && /нужно/.test(ms.txt) && /Лук/.test(ms.txt),
    ms && ms.txt.slice(0, 200)
  );
  await p.keyboard.press('Escape');
  await W(300);
  // «+» у Финта: от Рапиры — покупка
  await p.evaluate(() => {
    const m = [...document.querySelectorAll('.g-tech tr.g-tq-g')].find(x => /Feint/.test(x.textContent));
    m.querySelector('[data-gtqgen]').click();
  });
  await W(500);
  await p.click('#mdl [data-gtqadd]');
  await W(800);
  const fb = await p.evaluate(() => {
    const t = VTT.state.char.data.skills.filter(s => s.tech && s.name === 'Feint');
    return {
      t: t.map(s => s.default.name + ':' + s.points),
      mdl: !!document.querySelector('#mdl'),
      gone: ![...document.querySelectorAll('.g-tech tr.g-tq-g')].some(x => /Feint/.test(x.textContent)),
    };
  });
  ok(
    'Финт от Рапиры куплен (трудная — 2 очка), общая строка Финта ушла',
    fb.t.join() === 'Rapier:2' && !fb.mdl && fb.gone,
    JSON.stringify(fb)
  );
  // бросок доступной техники
  const rl = await p.evaluate(async () => {
    const r = [...document.querySelectorAll('.g-tech tr.g-tq-r')].find(x => /Back Kick/.test(x.textContent));
    const sp = JSON.parse(r.querySelector('[data-wroll]').dataset.wroll);
    return sp;
  });
  ok('бросок доступной техники — под ее уровень', rl.target === calc.bk.lvl && rl.tech, rl.target);
  if (SHOTS) {
    require('fs').mkdirSync(OUT, { recursive: true });
    const el = await p.$('.g-tech');
    await el.scrollIntoViewIfNeeded();
    await el.screenshot({ path: path.join(OUT, 'tqa-sheet-1440.png') });
  }
  // «Вложить очки»: и в игре, и в режиме правки
  const buy = await p.evaluate(() => {
    const r = [...document.querySelectorAll('.g-tech tr.g-tq-r')].find(x => /Back Kick/.test(x.textContent));
    const b = r && r.querySelector('[data-gtqbuy]');
    if (!b) return { b: false };
    const lab = b.getAttribute('aria-label');
    b.click();
    return { b: true, lab };
  });
  await W(900);
  const after = await p.evaluate(async () => {
    const c = VTT.state.char.data,
      t = c.skills.filter(s => s.tech);
    const own = [...document.querySelectorAll('.g-tech tbody:not(.g-tq) tr')].map(x => x.textContent.replace(/\s+/g, ' '));
    const auto = [...document.querySelectorAll('.g-tech tr.g-tq-r')].some(x => /Back Kick/.test(x.textContent));
    return { t: t.map(s => s.name + ':' + s.points + ':' + (s.default || {}).name), own, auto };
  });
  ok('«Вложить очки» (значок с подписью aria-label)', buy.b && /Вложить очки/.test(buy.lab || ''), JSON.stringify(buy));
  ok(
    'купленная: в персонаже 2 очка (трудная), доступной больше нет, строка вверху',
    after.t.length === 2 && after.t.some(x => /Back Kick:2:Karate/.test(x)) && !after.auto && after.own.some(x => /Back Kick/.test(x)),
    JSON.stringify(after)
  );
  const lv2 = await p.evaluate(() => {
    const c = VTT.state.char.data,
      t = c.skills.find(s => s.tech && s.name === 'Back Kick');
    return t ? GURPS4.skillLevel(c, t, GURPS4.calc(c)).lvl : null;
  });
  ok('уровень купленной — Каратэ −3 (2 очка), не выше Каратэ', lv2 === calc.kar - 3, lv2);
  // ---------- окно подтверждения броска ----------
  await p.evaluate(() => (VTT.ROLL_CONFIRM = true));
  const atkBtn = await p.$('.g-ws [data-wroll]');
  ok('кнопка атаки Палашом на листе', !!atkBtn);
  if (atkBtn) {
    await atkBtn.scrollIntoViewIfNeeded();
    await atkBtn.click();
    await W(500);
    const w = await p.evaluate(() => {
      const s = document.querySelector('#rcWin #rcTech');
      return s && { opts: [...s.options].map(o => o.textContent), tot: document.querySelector('#rcTot').textContent };
    });
    ok(
      'в окне броска — список «Техника», по умолчанию «Без техники»',
      w && w.opts[0] === 'Без техники' && w.opts.length > 1,
      w && w.opts.join(' | ')
    );
    const pick = await p.evaluate(async () => {
      const s = document.querySelector('#rcTech');
      const i = [...s.options].findIndex((o, k) => k > 0 && /\(−\d+\)/.test(o.textContent));
      s.selectedIndex = i > 0 ? i : 1;
      s.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 50));
      return { o: s.options[s.selectedIndex].textContent, tot: document.querySelector('#rcTot').textContent };
    });
    const d = Number((pick.o.match(/\(([−+]\d+|±0)\)/) || [])[1].replace('−', '-').replace('±', '')) || 0;
    ok('выбор техники меняет итог', Number(pick.tot) === Number(w.tot) + d, `${w.tot} → ${pick.tot} (${pick.o})`);
    if (SHOTS) await (await p.$('#rcWin')).screenshot({ path: path.join(OUT, 'tqa-roll-1440.png') });
    await p.click('#rcGo');
    await W(700);
    const m = await p.evaluate(async () => {
      const { Chat } = await import('./chat.js');
      const m = Chat.msgs.filter(x => x.kind === 'roll').at(-1),
        li = m && document.querySelector(`[data-chmsg="${m.id}"]`);
      return { title: m && (m.title || m.label || ''), txt: (li && li.textContent) || JSON.stringify(m).slice(0, 600) };
    });
    const tn = pick.o.split(':')[0];
    ok('в чате — название техники и поправка', m.txt.includes(tn) && /техника/.test(m.txt), m.txt.replace(/\s+/g, ' '));
  }
  // бросок навыка: техники Каратэ (навыки могут быть на другой вкладке листа)
  for (const t of tabs) {
    if (await p.$('.g-skt tr[data-grec^="s|"]')) break;
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(300);
  }
  const skBtn = await p.evaluate(() => {
    const r = [...document.querySelectorAll('tr[data-grec^="s|"]')].find(
      x => !x.closest('.g-tech') && /Karate|Каратэ/.test(x.textContent) && x.querySelector('.g-skl [data-wroll]')
    );
    if (!r) return false;
    r.querySelector('.g-skl [data-wroll]').click();
    return true;
  });
  await W(500);
  const sw = await p.evaluate(() => {
    const s = document.querySelector('#rcWin #rcTech');
    return s ? [...s.options].map(o => o.textContent) : null;
  });
  ok(
    'бросок навыка Каратэ — техники Каратэ (и купленная)',
    skBtn && sw && sw.some(x => /Back Kick|Удар ногой назад/.test(x)) && sw.length > 5,
    sw && sw.length
  );
  await p.keyboard.press('Escape');
  await W(300);
  // ---------- 390 ----------
  if (SHOTS) {
    await p.setViewportSize({ width: 390, height: 844 });
    await W(900);
    for (const t of tabs) {
      if (await p.$('.g-tech')) break;
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(300);
    }
    const el = await p.$('.g-tech');
    if (el) {
      await el.scrollIntoViewIfNeeded();
      // на узком экране блок свернут до заголовка — раскрыть
      if (await p.$('.g-tech.folded')) {
        await p.evaluate(() => document.querySelector('.g-tech.folded > h3').click());
        await W(600);
      }
      await el.screenshot({ path: path.join(OUT, 'tqa-sheet-390.png') });
      await genShot('tqa-general-390.png');
      await lookShots(390);
    }
    for (const t of tabs) {
      if (await p.$('.g-skt tr[data-grec^="s|"]')) break;
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(300);
    }
    const ab = await p.evaluateHandle(() =>
      [...document.querySelectorAll('.g-skt tr[data-grec^="s|"]')]
        .find(x => /Каратэ/.test(x.textContent))
        .querySelector('.g-skl [data-wroll]')
    );
    if (ab) {
      await ab.scrollIntoViewIfNeeded();
      await ab.click();
      await W(500);
      const wb = await p.$('#rcWin');
      const bx = wb && (await wb.boundingBox());
      ok('390: окно броска в пределах экрана', bx && bx.x >= 0 && bx.x + bx.width <= 391, JSON.stringify(bx));
      if (wb) await wb.screenshot({ path: path.join(OUT, 'tqa-roll-390.png') });
      await p.keyboard.press('Escape');
    }
    await p.setViewportSize({ width: 1440, height: 900 });
  }
  await p.evaluate(() => (VTT.ROLL_CONFIRM = false));
  // ---------- стол: панель «Цель и атака» ----------
  const tb = await p.evaluate(async () => {
    const { TechAuto } = await import('./gurps-tech-auto.js');
    const c = VTT.state.char,
      S = VTT.Sys.now(c.system),
      L = GURPS4.strikeList(S, c.data),
      T = TechAuto.forSkill(S, c.data, 'Karate');
    return { kar: T.map(x => x.key), own: T.filter(x => x.own).length, L: L.length };
  });
  ok(
    'стол: техники навыка атаки для панели (купленная первой среди своих)',
    tb.kar.length > 5 && tb.own === 1,
    JSON.stringify(tb).slice(0, 200)
  );
  ok('ошибок страницы нет', !errs.length, errs.join(' | '));
  console.log(`${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
