// Сетевая игра: НИП ведущего игрокам не видны и не берутся (замечание автора 20.12.2026: «игроки моего непися видели
// и один его даже взять смог»). Две копии приложения: ведущий и игрок «Вася». У ведущего в кампании:
//  НИП (без пометки доступа), скрытый, закрепленный за другим игроком, выданный Васе, «видят все».
// Игрок: в списке нет НИП и скрытого; чужой — только портрет; взять НИП, скрытого и чужого нельзя — отказ дает ведущий
// (сообщение pick идет прямо на сервер, мимо экрана игрока); выданного и «всем» — можно. Ведущий снимает выдачу — персонаж
// уходит от игрока. Запуск: node tools/tests/npc1.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 31007,
  CAMP = { campId: 'campN', campName: 'Кампания Н' };
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-npc1-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-npc1-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 12000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      try {
        if (await f()) return true;
      } catch (e) {
        /* еще нет */
      }
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  };
  const launch = ud => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
  const ready = async app => {
    const w = await app.firstWindow();
    await w.waitForFunction(() => typeof api !== 'undefined' && !!window.VTT, null, { timeout: 30000 });
    await w.waitForTimeout(800);
    return w;
  };
  const host = await launch(udH),
    pl = await launch(udP);
  let h, p;
  try {
    h = await ready(host);
    p = await ready(pl);
    const mk = (id, name, acc) => ({
      id,
      name,
      system: 'gurps4',
      data: { total: 100 },
      fields: {},
      ...CAMP,
      campaign: CAMP.campName,
      ...(acc ? { netAccess: acc } : {}),
    });
    for (const c of [
      mk('n-npc', 'Трактирщик'),
      mk('n-hid', 'Тайный враг', { mode: 'hidden', who: [] }),
      mk('n-oth', 'Чужой', { mode: 'owners', who: ['Петя'] }),
      mk('n-my', 'Выданный', { mode: 'owners', who: ['Вася'] }),
      mk('n-all', 'Общий', { mode: 'all', who: [] }),
    ])
      await h.evaluate(c => api.charSave(c), c);
    await h.evaluate(o => api.netHostStart(o), { port: PORT, pw: '', name: 'Мастер', ...CAMP, newRun: true });
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '', name: 'Вася' }), PORT);
    const st = () => p.evaluate(() => api.netStatus()).then(s => s.client);
    await wait(async () => (await st()).state === 'в игре' && ((await st()).chars || []).length > 0, 20000);
    const L = (await st()).chars || [],
      ids = L.map(c => c.id + (c.limited ? ':только портрет' : ''));
    ok('НИП игроку не виден', !L.some(c => c.id === 'n-npc'), JSON.stringify(ids));
    ok('скрытый игроку не виден', !L.some(c => c.id === 'n-hid'));
    ok(
      'чужой — только портрет и внешность',
      L.some(c => c.id === 'n-oth' && c.limited && !c.data)
    );
    ok('выданный и «всем» — видны целиком', L.some(c => c.id === 'n-my' && !c.limited) && L.some(c => c.id === 'n-all' && !c.limited));
    // взять в обход экрана: сообщение pick уходит ведущему как есть
    const tryPick = async id => {
      await p.evaluate(id => api.netPick(id), id);
      await new Promise(r => setTimeout(r, 900));
      return (await st()).charId === id;
    };
    ok('НИП взять нельзя (отказ ведущего)', !(await tryPick('n-npc')));
    ok('скрытого взять нельзя', !(await tryPick('n-hid')));
    ok('чужого взять нельзя', !(await tryPick('n-oth')));
    const noFile = id => !fs.existsSync(path.join(udP, 'characters', id + '.json'));
    ok('лист НИП, скрытого и чужого к игроку не пришел', noFile('n-npc') && noFile('n-hid') && noFile('n-oth'));
    ok('«всем» взять можно', await tryPick('n-all'));
    ok('выданного взять можно', await tryPick('n-my'));
    // ведущий делает выданного НИП: персонаж уходит от игрока и пропадает из списка
    await h.evaluate(async () => {
      const c = await api.charLoad('n-my');
      delete c.netAccess;
      await api.charSave(c);
      await api.netAccess();
    });
    ok(
      'снял выдачу — персонаж ушел от игрока и из списка',
      await wait(async () => {
        const s = await st();
        return s.charId !== 'n-my' && !(s.chars || []).some(c => c.id === 'n-my');
      }, 8000),
      (await st()).charId
    );
    // главная ведущего: фильтр «Персонажи игроков / НИП»
    await h.evaluate(() => api.netHostStop(true));
    await h.evaluate(() => VTT.go('home'));
    await h.waitForTimeout(1200);
    const kinds = async v =>
      h.evaluate(async v => {
        const s = document.getElementById('hkind');
        if (!s) return null;
        s.value = v;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 300));
        return [...document.querySelectorAll('#clist .copen b')].map(b => b.textContent).sort();
      }, v);
    const npc = await kinds('npc'),
      pc = await kinds('pc');
    ok(
      'главная: фильтр «НИП»',
      JSON.stringify(npc) === JSON.stringify(['Выданный', 'Тайный враг', 'Трактирщик'].sort()),
      JSON.stringify(npc)
    );
    ok('главная: фильтр «Персонажи игроков»', JSON.stringify(pc) === JSON.stringify(['Общий', 'Чужой'].sort()), JSON.stringify(pc));
    await kinds('');
    ok('главная: пометка «НИП»', await h.evaluate(() => document.querySelectorAll('#clist .cnpc').length === 3));
  } catch (e) {
    ok('без исключений', false, e.stack);
  }
  await host.close().catch(() => {});
  await pl.close().catch(() => {});
  const n = res.filter(Boolean).length;
  console.log(`npc1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
