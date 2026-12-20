// net-bst: бестиарий по сети (bestiary.js, bestiary-net.js). Две копии приложения из исходников — ведущий и игрок.
// - игроку уходят только открытые записи кампании и ее мира и только отмеченные части: без скрытой записи, скрытой группы,
//   скрытой картинки и закрытого секрета (слово ТАЙНА нигде в копии игрока);
// - игрок создает свою запись (записка партии nk 'bst'): лишние поля (pub, src) ведущий не принимает, запись доходит
//   до ведущего и обратно игроку; правка с номером версии;
// - окно бестиария у игрока: открытое и записи игроков, без кнопок ведущего.
// Запуск: node tools/tests/net-bst.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30997;
(async () => {
  const dirs = ['h', 'p'].map(k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-nbst-' + k + '-'))),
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
      await new Promise(r => setTimeout(r, 200));
    }
    return false;
  };
  const apps = [];
  for (const d of dirs) apps.push(await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + d])));
  const errs = [];
  try {
    const [h, p] = await Promise.all(apps.map(a => a.firstWindow()));
    for (const w of [h, p]) {
      await w.waitForSelector('.home', { timeout: 30000 });
      w.on('pageerror', e => errs.push(e.message));
    }
    const camp = await h.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const S = L.newCampaign('Мир');
      S.kind = 'setting';
      S.cats = ['Существа'];
      const B = L.newCampaign('Охота');
      B.parent = S.id;
      B.cats.push('Существа');
      const pg = (id, title, bst, extra = {}) => ({
        id,
        title,
        cat: 'Существа',
        html: `<p>${title}.</p>`,
        tags: [],
        img: '',
        gm: true,
        bst,
        ...extra,
      });
      B.pages.push(
        pg(
          'b-ghoul',
          'Гуль',
          {
            kind: 'beast',
            grp: 'Нежить',
            pub: true,
            show: { name: true, img: false, desc: true, vuln: true },
            vuln: [{ t: 'Серебро' }],
            src: { k: 'mook', id: 'm1' },
          },
          {
            img: 'systems/avpp/art/races/r7.webp',
            html: '<p>Жрет падаль.</p><div data-secret="s1"></div><div data-secret="s2"></div>',
            secrets: { s1: { html: '<p>ТАЙНА-секрет</p>', open: false }, s2: { html: '<p>Боится света.</p>', open: true } },
          }
        ),
        pg('b-hidden', 'ТАЙНА-запись', { kind: 'beast', pub: false }),
        pg('b-wolf', 'ТАЙНА-волк', { kind: 'beast', grp: 'Скрытая группа', pub: true }),
        pg(
          'b-anon',
          'ТАЙНА-имя',
          { kind: 'npc', pub: true, show: { name: false, img: true, desc: true, vuln: true } },
          { html: '<p>Плащ с капюшоном.</p>' }
        )
      );
      B.bstG = { 'Скрытая группа': { pub: false } };
      S.pages.push(pg('w-drake', 'Дракон', { kind: 'beast', pub: true }), pg('w-secret', 'ТАЙНА-мир', { kind: 'beast', pub: false }));
      L.save();
      await L.flush();
      return B.id;
    });
    await h.evaluate(([port, c]) => api.netHostStart({ port, pw: '', name: 'Мастер', campId: c }), [PORT, camp]);
    await h.evaluate(() => VTT.go('net'));
    await p.evaluate(pt => api.netConnect({ url: '127.0.0.1:' + pt, pw: '', name: 'Вася' }), PORT);
    const pBook = () => p.evaluate(id => VTT.Lore.ensure().then(() => VTT.Lore.book(id) || null), camp);
    ok(
      'копия книги кампании с бестиарием пришла игроку',
      await wait(async () => {
        const b = await pBook();
        return b && Array.isArray(b.bst) && b.bst.length;
      })
    );
    const pb = (await pBook()) || {},
      j = JSON.stringify(pb);
    const titles = (pb.bst || []).map(e => e.title).sort();
    ok('игроку — открытые записи кампании и мира', titles.join() === 'Гуль,Дракон,Незнакомец', titles.join());
    ok('ничего скрытого в копии игрока (записи, группа, имя, секрет, мир)', !/ТАЙНА/.test(j), (j.match(/.{30}ТАЙНА.{10}/) || [''])[0]);
    const g = (pb.bst || []).find(e => e.id === 'b-ghoul') || {};
    ok(
      'скрытая часть: картинки нет, открытый секрет и уязвимость есть',
      !g.img && !j.includes('r7.webp') && /Боится света/.test(g.html) && g.vuln && g.vuln[0].t === 'Серебро',
      JSON.stringify(g)
    );
    ok('источник для стола (src) игроку не уходит', !('src' in g) && !j.includes('"m1"'));
    ok('страницы бестиария «только ведущему» не приходят страницами лора', !(pb.pages || []).some(x => x.id.startsWith('b-')));
    // запись игрока
    const mk = await p.evaluate(() =>
      api.netReq({
        op: 'note',
        act: 'new',
        nk: 'bst',
        title: 'Кикимора',
        html: '<p>У болота</p>',
        bst: { grp: 'Болото', vuln: [{ t: 'соль' }], pub: true, src: { k: 'char', id: 'x' } },
        own: { see: 'all', edit: 'own' },
      })
    );
    ok('игрок создает запись бестиария', mk && mk.ok && mk.nid, JSON.stringify(mk));
    const hp = await h.evaluate(([c, id]) => VTT.Lore.book(c).pages.find(x => x.id === id), [camp, mk.nid]);
    ok(
      'у ведущего: записка nk «bst», поля очищены',
      hp && hp.nk === 'bst' && hp.own.by === 'Вася' && hp.bst.grp === 'Болото' && !('pub' in hp.bst) && !('src' in hp.bst),
      JSON.stringify(hp && hp.bst)
    );
    await h.evaluate(() => VTT.PNotes.push());
    ok(
      'запись вернулась игроку с полями бестиария',
      await wait(async () =>
        (await p.evaluate(() => VTT.PNotes.netList())).some(n => n.id === mk.nid && n.bst && n.bst.vuln[0].t === 'соль')
      )
    );
    const rev = (await p.evaluate(id => VTT.PNotes.netList().find(n => n.id === id), mk.nid)).rev;
    const put = await p.evaluate(
      ([id, rev]) =>
        api.netReq({
          op: 'note',
          act: 'put',
          nid: id,
          base: rev,
          title: 'Кикимора болотная',
          html: '<p>У болота</p>',
          bst: { grp: 'Болото', vuln: [{ t: 'соль' }, { t: 'огонь' }] },
        }),
      [mk.nid, rev]
    );
    ok('игрок правит свою запись с номером версии', put && put.ok, JSON.stringify(put));
    const hp2 = await h.evaluate(([c, id]) => VTT.Lore.book(c).pages.find(x => x.id === id), [camp, mk.nid]);
    ok('правка легла у ведущего', hp2.title === 'Кикимора болотная' && hp2.bst.vuln.length === 2, JSON.stringify(hp2.bst));
    // ведущий видит запись игрока в бестиарии
    const gmE = await h.evaluate(
      async c => (await VTT.Bestiary.open({ camp: c }), (await VTT.Bestiary.entries()).map(e => e.title + ':' + (e.by || ''))),
      camp
    );
    ok('ведущий видит запись игрока в бестиарии', gmE.includes('Кикимора болотная:Вася'), gmE.join());
    // окно у игрока (вид игрока — по сети)
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(2500);
    await h.evaluate(() => VTT.PNotes.push());
    await p.waitForTimeout(800);
    const pv = await p.evaluate(async () => {
      await VTT.PNotes.whoAmI(true);
      await VTT.Bestiary.open({ mode: 'net' });
      await new Promise(r => setTimeout(r, 600));
      return {
        E: (await VTT.Bestiary.entries()).map(e => e.title),
        gm: !!document.querySelector('.bst-win [data-bstspawn], .bst-win [data-bstexp], .bst-win [data-bstf]'),
        add: !!document.querySelector('.bst-win [data-bstnew]'),
      };
    });
    ok(
      'окно игрока: открытое и записи игроков',
      ['Гуль', 'Дракон', 'Незнакомец', 'Кикимора болотная'].every(t => pv.E.includes(t)) && pv.E.length === 4,
      pv.E.join()
    );
    ok('окно игрока: без кнопок ведущего, со своей «Запись»', !pv.gm && pv.add);
    ok('без ошибок на страницах', !errs.length, errs.join(' | '));
  } catch (e) {
    ok('проверка дошла до конца', false, e.message);
  } finally {
    for (const a of apps) await a.close().catch(() => {});
  }
  console.log(res.every(Boolean) ? 'ALL OK' : 'FAILED ' + res.filter(x => !x).length);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
