// Спутники в сетевой игре (pets.js, 15.12.2026). Две копии приложения из исходников (ведущий и игрок, у каждой свои данные):
// - спутник не отдельный персонаж в списке игрока, а едет вместе с хозяином: игрок взял хозяина — лист спутника лег у игрока;
// - правка листа спутника у ведущего доходит до игрока, правка игрока — до ведущего;
// - чужой лист под видом своего спутника ведущий не принимает.
// Запуск: node tools/tests/pet2.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30997;
(async () => {
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-pet2-h-')),
    udP = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-pet2-p-')),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 8000) => {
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
  const host = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udH]));
  const pl = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + udP]));
  try {
    const h = await host.firstWindow();
    const p = await pl.firstWindow();
    await h.waitForSelector('.home', { timeout: 30000 });
    await p.waitForSelector('.home', { timeout: 30000 });
    await h.evaluate(async () => {
      const acc = { mode: 'owners', who: ['Вася'] };
      await api.charSave({
        id: 'h-own',
        name: 'Охотник',
        system: 'gurps4',
        data: { total: 150 },
        fields: {},
        petIds: ['h-pet'],
        netAccess: acc,
      });
      await api.charSave({
        id: 'h-pet',
        name: 'Серый',
        system: 'gurps4',
        data: { total: 40, note: 'волк' },
        fields: {},
        pet: { owner: 'h-own', kind: 'pet' },
      });
      await api.charSave({ id: 'h-other', name: 'Чужой', system: 'gurps4', data: { total: 150 }, fields: {}, petIds: ['x-pet'] });
      await api.charSave({
        id: 'x-pet',
        name: 'Чужой пес',
        system: 'gurps4',
        data: { total: 20, note: 'чужой' },
        fields: {},
        pet: { owner: 'h-other', kind: 'pet' },
      });
    });
    await h.evaluate(p => api.netHostStart({ port: p, pw: '', name: 'Мастер' }), PORT);
    await p.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    await wait(async () => ((await p.evaluate(() => api.netStatus())).client.chars || []).length > 0);
    const names = ((await p.evaluate(() => api.netStatus())).client.chars || []).map(c => c.name);
    ok(
      'в списке игрока спутников нет — только хозяин',
      names.includes('Охотник') && !names.includes('Серый') && !names.includes('Чужой пес'),
      JSON.stringify(names)
    );
    await p.evaluate(() => api.netPick('h-own'));
    await wait(async () => (await p.evaluate(() => api.netStatus())).client.charId === 'h-own');
    const got = await wait(async () => !!(await p.evaluate(() => api.charLoad('h-pet'))));
    const pp = await p.evaluate(() => api.charLoad('h-pet'));
    ok(
      'игрок взял хозяина — лист спутника лег у игрока',
      got && pp && pp.pet && pp.pet.owner === 'h-own' && !!pp.netHost,
      JSON.stringify(pp && { pet: pp.pet, host: !!pp.netHost })
    );
    ok('чужой спутник к игроку не пришел', !(await p.evaluate(() => api.charLoad('x-pet'))));
    const own = await p.evaluate(() => api.charLoad('h-own'));
    ok('у листа хозяина у игрока нет служебного поля _pets', own && !own._pets && (own.petIds || []).includes('h-pet'));
    // правка ведущего в листе спутника
    await h.evaluate(async () => {
      const c = await api.charLoad('h-pet');
      c.data.note = 'ранен ведущим';
      await api.charSave(c);
    });
    ok(
      'правка ведущего в листе спутника дошла до игрока',
      await wait(async () => ((await p.evaluate(() => api.charLoad('h-pet'))) || { data: {} }).data.note === 'ранен ведущим')
    );
    // правка игрока в листе спутника
    await new Promise(r => setTimeout(r, 600));
    await p.evaluate(async () => {
      const c = await api.charLoad('h-pet');
      c.data.note = 'перевязан игроком';
      await api.charSave(c);
    });
    ok(
      'правка игрока в листе спутника дошла до ведущего',
      await wait(async () => ((await h.evaluate(() => api.charLoad('h-pet'))) || { data: {} }).data.note === 'перевязан игроком', 10000)
    );
    const hp = await h.evaluate(() => api.charLoad('h-pet'));
    ok(
      'у ведущего лист спутника без меток игрока',
      hp && !hp.netHost && hp.pet.owner === 'h-own',
      JSON.stringify(hp && { host: hp.netHost, pet: hp.pet })
    );
    // подмена: игрок пишет себе чужой лист своим спутником
    await new Promise(r => setTimeout(r, 600));
    await p.evaluate(async () => {
      await api.charSave({
        id: 'x-pet',
        name: 'Чужой пес',
        system: 'gurps4',
        data: { total: 20, note: 'захвачен' },
        fields: {},
        pet: { owner: 'h-own', kind: 'pet' },
      });
      const c = await api.charLoad('h-own');
      c.petIds = [...(c.petIds || []), 'x-pet'];
      c.data.note = 'с подменой';
      await api.charSave(c);
    });
    await wait(async () => ((await h.evaluate(() => api.charLoad('h-own'))) || { data: {} }).data.note === 'с подменой', 10000);
    await new Promise(r => setTimeout(r, 800));
    const xp = await h.evaluate(() => api.charLoad('x-pet'));
    ok(
      'чужой лист под видом своего спутника ведущий не принял',
      xp && xp.data.note === 'чужой' && xp.pet.owner === 'h-other',
      JSON.stringify(xp && { note: xp.data.note, pet: xp.pet })
    );
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  const bad = res.filter(x => !x).length;
  console.log(`pet2: ${res.length - bad} из ${res.length}`);
  await host.close().catch(() => {});
  await pl.close().catch(() => {});
  process.exit(bad ? 1 : 0);
})();
