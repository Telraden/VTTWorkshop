// Записки партии по сети (0.046, party-notes.js): три копии приложения из исходников — ведущий и игроки Вася и Петя.
// - игроку уходят только видимые ему записки (все, только ведущий и владелец, выбранные), без лишних полей;
// - игрок создает записку, меняет права (только владелец), правит с правом и номером версии;
// - чужой не правит без права и не меняет права; правка со старым номером — отказ «запись успела измениться»;
// - правка ведущего в лоре повышает номер версии и доходит до игроков;
// - записки не уходят игрокам страницами лора; без связи — копия для чтения, правка не уходит.
// Запуск: node tools/tests/pn1.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30995;
(async () => {
  const dirs = ['h', 'v', 'p'].map(k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-pn1-' + k + '-'))),
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 9000) => {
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
  const apps = [];
  // VTT_TEST_SAVE: «открыть вложение» не запускает программу Windows (main.js file:open)
  const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-pn1-save-'));
  for (const d of dirs) apps.push(await _electron.launch(elLaunch(process.argv[2], { VTT_TEST_SAVE: saveDir }, ['--user-data-dir=' + d])));
  // вложения у ведущего: A — обычная страница, B — «Только ведущему», C — записка «ведущий и владелец»,
  // D — записка «выбранные: Вася», F — записка Васе, у которой потом сузят права, E — ссылка только в закрытом секрете
  // имя файла — хеш содержимого, как дает приложение: иначе игрок отбросит файл при сверке (net-fetch.js hashOk)
  const F = {};
  for (const k of 'ABCDEF')
    F[k] = {
      n: k + '.pdf',
      ref:
        'vttfile://f/' +
        require('crypto')
          .createHash('sha1')
          .update('файл ' + k)
          .digest('hex')
          .slice(0, 20) +
        '.pdf',
      size: 1024,
    };
  const fileName = k => F[k].ref.slice('vttfile://f/'.length);
  const hasFile = (i, k) => fs.existsSync(path.join(dirs[i], 'files', fileName(k)));
  try {
    const [h, v, pe] = await Promise.all(apps.map(a => a.firstWindow()));
    for (const w of [h, v, pe]) await w.waitForSelector('.home', { timeout: 30000 });
    // ведущий: кампания с двумя записками — общей и только для себя; обычная страница лора для сравнения
    const camp = await h.evaluate(async F => {
      const L = VTT.Lore;
      await L.ensure();
      const B = L.newCampaign('Партия у костра');
      B.cats.push('Записки партии');
      const N = (id, title, own, extra = {}) => ({
        id,
        title,
        cat: 'Записки партии',
        html: `<p>${title}.</p>`,
        tags: [],
        img: '',
        gm: false,
        own,
        rev: 1,
        nk: 'note',
        ...extra,
      });
      B.pages.push(
        N('g-all', 'Слухи', { by: '', see: 'all', edit: 'own' }),
        N('g-own', 'План ведущего', { by: '', see: 'own', edit: 'own' }),
        N('g-pick', 'Письмо Васе', { by: '', see: ['Вася'], edit: 'own' }, { files: [F.D] }),
        N('g-f', 'Карта Васе', { by: '', see: ['Вася'], edit: 'own' }, { files: [F.F] }),
        {
          id: 'lp',
          title: 'Обычная страница',
          cat: B.cats[0],
          html: '<p>Лор.</p><div class="lr-sec" data-secret="s1"></div>',
          secrets: { s1: { html: `<p><a href="${F.E.ref}">карта</a></p>` } },
          tags: [],
          img: '',
          gm: false,
          files: [F.A],
        },
        { id: 'gp', title: 'Тайная страница', cat: B.cats[0], html: '<p>Тайна.</p>', tags: [], img: '', gm: true, files: [F.B] }
      );
      B.pages.find(x => x.id === 'g-own').files = [F.C];
      L.save();
      await L.flush();
      return B.id;
    }, F);
    for (const k of 'ABCDEF') fs.writeFileSync(path.join(dirs[0], 'files', fileName(k)), 'файл ' + k);
    await h.evaluate(([port, c]) => api.netHostStart({ port, pw: '', name: 'Мастер', campId: c }), [PORT, camp]);
    await h.evaluate(() => VTT.go('net'));
    await v.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Вася' }), PORT);
    await pe.evaluate(p => api.netConnect({ url: '127.0.0.1:' + p, pw: '', name: 'Петя' }), PORT);
    await h.evaluate(() => VTT.PNotes.push());
    const list = w => w.evaluate(() => VTT.PNotes.netList());
    const ids = async w =>
      (await list(w))
        .map(x => x.id)
        .sort()
        .join();
    const got = await wait(async () => (await ids(v)) === 'g-all,g-f,g-pick' && (await ids(pe)) === 'g-all');
    const L0 = (await list(v)).filter(x => x.id === 'g-all');
    ok('при подключении: каждому только видимые ему записки', got, (await ids(v)) + ' / ' + (await ids(pe)));
    ok(
      '«видят ведущий и владелец» и «выбранные» не уходят чужому',
      !(await ids(pe)).includes('g-own') && !(await ids(pe)).includes('g-pick')
    );
    ok(
      'поля записки — белый список',
      L0[0] &&
        JSON.stringify(Object.keys(L0[0]).sort()) ===
          JSON.stringify(['files', 'html', 'id', 'nk', 'own', 'parent', 'rev', 'title', 'updated']),
      Object.keys(L0[0] || {}).join()
    );
    const lore = await wait(async () =>
      (await v.evaluate(id => (VTT.Lore.book(id) || { pages: [] }).pages.map(x => x.id), camp)).includes('lp')
    );
    const vp = await v.evaluate(id => (VTT.Lore.book(id) || { pages: [] }).pages.map(x => x.id), camp);
    const pp = await pe.evaluate(id => (VTT.Lore.book(id) || { pages: [] }).pages.map(x => x.id + ':' + x.title).join(), camp);
    ok(
      'записки не приходят игроку страницами лора (и заголовком)',
      lore && !vp.some(x => x.startsWith('g-')) && !/g-|Слухи|План|Письмо/.test(pp),
      vp.join()
    );
    // вложения: список — только видимые, файл — по праву на стороне ведущего
    const pf = await pe.evaluate(
      id =>
        JSON.stringify((VTT.Lore.book(id) || { pages: [] }).pages.map(x => x.files || [])) +
        JSON.stringify(VTT.PNotes.netList().map(x => x.files || [])),
      camp
    );
    ok(
      'список вложений у Пети: только видимые (A)',
      pf.includes(F.A.ref) && !['B', 'C', 'D', 'E', 'F'].some(k => pf.includes(F[k].ref)),
      pf.slice(0, 200)
    );
    const open = (w, k) => w.evaluate(r => api.fileOpen(r), F[k].ref);
    let fo = await open(pe, 'A');
    ok('видимое вложение доходит и открывается', fo === '' && hasFile(2, 'A'), fo);
    for (const k of 'BCDEF') {
      fo = await open(pe, k);
      ok(`вложение ${k} Пете не отдается прямым запросом`, fo !== '' && !hasFile(2, k), fo);
    }
    fo = await open(v, 'D');
    ok('Васе вложение его записки «выбранные» доходит', fo === '' && hasFile(1, 'D'), fo);
    const http = require('http');
    const st = await new Promise(r =>
      http.get(`http://127.0.0.1:${PORT}/file/${fileName('A')}`, x => (x.resume(), r(x.statusCode))).on('error', () => r(0))
    );
    ok('файл без ключа соединения — отказ', st === 404, String(st));
    await h.evaluate(c => {
      VTT.Lore.book(c).pages.find(x => x.id === 'g-f').own.see = 'own';
      return VTT.PNotes.push();
    }, camp);
    await wait(async () => !(await ids(v)).includes('g-f'));
    fo = await open(v, 'F');
    ok('после смены прав вложение больше не отдается', fo !== '' && !hasFile(1, 'F'), fo);
    // Вася создает записку только для себя
    const req = (w, q) => w.evaluate(q => api.netReq({ op: 'note', ...q }), q);
    const mk = await req(v, {
      act: 'new',
      title: 'Тайник',
      html: '<p>Под мостом <img src="x" onerror="alert(1)"></p><style>.pn-win{display:none}</style><button data-pndel="1">x</button><p class="pn-win" data-pnown="1" style="color:red">!</p><ul class="rx-chk"><li data-chk="1">да</li></ul>',
      own: { see: ['Вася'], edit: 'own' },
    });
    ok('игрок создает записку', mk && mk.ok && mk.nid, JSON.stringify(mk));
    const nid = mk.nid;
    const hp = await h.evaluate(([c, id]) => VTT.Lore.book(c).pages.find(x => x.id === id), [camp, nid]);
    ok(
      'записка легла у ведущего: владелец по нику с сервера, разметка очищена',
      hp && hp.own.by === 'Вася' && hp.cat === 'Записки партии' && !/onerror/.test(hp.html),
      JSON.stringify(hp && hp.own)
    );
    ok(
      'разметка игрока: без стилей, кнопок и чужих data-/class, галочки на месте',
      hp && !/<style|<button|data-pn|pn-win|color:red/.test(hp.html) && /class="rx-chk"/.test(hp.html) && /data-chk="1"/.test(hp.html),
      hp && hp.html
    );
    await wait(async () => (await list(v)).some(x => x.id === nid));
    ok('Петя не видит записку «только Вася»', !(await list(pe)).some(x => x.id === nid));
    // Петя не может ни править, ни менять права чужой невидимой записки
    let r = await req(pe, { act: 'put', nid, base: 1, html: '<p>взлом</p>' });
    ok('чужую скрытую записку не править', r && !r.ok, r && r.text);
    // Вася открывает записку всем и дает править Пете
    r = await req(v, { act: 'own', nid, own: { see: 'all', edit: ['Петя'] } });
    ok('владелец меняет права', r && r.ok, r && r.text);
    await wait(async () => (await list(pe)).some(x => x.id === nid));
    const pn = (await list(pe)).find(x => x.id === nid);
    ok('Петя теперь видит записку', !!pn);
    r = await req(pe, { act: 'own', nid, own: { see: 'own', edit: 'own' } });
    ok('не владелец права не меняет', r && !r.ok, r && r.text);
    r = await req(pe, { act: 'put', nid, base: pn.rev, html: '<p>Под мостом. Петя: там стража</p>' });
    ok('правка с правом и верным номером принята', r && r.ok && r.rev === pn.rev + 1, JSON.stringify(r));
    // Вася правит со старым номером — отказ с кодом, свежая версия у него раньше ответа
    r = await req(v, { act: 'put', nid, base: pn.rev, html: '<p>Мой вариант</p>' });
    ok('старый номер версии — «запись успела измениться»', r && !r.ok && r.code === 'conflict', JSON.stringify(r));
    const fresh = (await list(v)).find(x => x.id === nid);
    ok('у Васи уже свежая версия', fresh && /там стража/.test(fresh.html) && fresh.rev === pn.rev + 1);
    const keep = await h.evaluate(([c, id]) => VTT.Lore.book(c).pages.find(x => x.id === id).html, [camp, nid]);
    ok('у ведущего осталась принятая правка', /там стража/.test(keep) && !/Мой вариант/.test(keep));
    // записку ведущего игрок не правит
    r = await req(pe, { act: 'put', nid: 'g-all', base: 1, html: '<p>!</p>' });
    ok('записку ведущего без права не править', r && !r.ok);
    // правка ведущего в лоре: номер версии растет сам, игрокам приходит новый текст
    const gRev0 = ((await list(pe)).find(x => x.id === 'g-all') || {}).rev;
    await h.evaluate(c => {
      const p = VTT.Lore.book(c).pages.find(x => x.id === 'g-all');
      p.html = '<p>Слухи: на севере дракон.</p>';
      VTT.Lore.persist();
      return VTT.PNotes.push();
    }, camp);
    const gUp = await wait(async () => /дракон/.test(((await list(pe)).find(x => x.id === 'g-all') || {}).html || ''));
    const gRev = ((await list(pe)).find(x => x.id === 'g-all') || {}).rev;
    ok('правка ведущего в лоре доходит до игроков с новым номером', gUp && gRev === gRev0 + 1, gRev0 + ' → ' + gRev);
    // ведущий скрыл записку — у игрока она пропала
    await h.evaluate(
      ([c, id]) => {
        VTT.Lore.book(c).pages.find(x => x.id === id).own.see = ['Вася'];
        return VTT.PNotes.push();
      },
      [camp, nid]
    );
    ok('ведущий сузил видимость — у Пети записка пропала', await wait(async () => !(await list(pe)).some(x => x.id === nid)));
    // удалить может только владелец
    r = await req(pe, { act: 'del', nid: 'g-all' });
    ok('удалить чужую записку нельзя', r && !r.ok);
    // после правки ведущего скрытые записки так и не доходят до чужого
    await h.evaluate(c => {
      const B = VTT.Lore.book(c);
      for (const id of ['g-own', 'g-pick']) B.pages.find(x => x.id === id).html = '<p>Секретная правка.</p>';
      VTT.Lore.persist();
      return VTT.PNotes.push();
    }, camp);
    await wait(async () => /Секретная/.test(((await list(v)).find(x => x.id === 'g-pick') || {}).html || ''));
    ok(
      'после правки ведущего «выбранные» — только выбранному',
      /Секретная/.test(((await list(v)).find(x => x.id === 'g-pick') || {}).html || '') && !(await ids(pe)).match(/g-own|g-pick/)
    );
    // смена ника: владелец по ключу приложения. Вася → «Василий», Петя берет ник «Вася» — права Васиной записки ему не менять
    await v.evaluate(() => api.netMe({ name: 'Василий' }));
    await new Promise(x => setTimeout(x, 400));
    await pe.evaluate(() => api.netMe({ name: 'Вася' }));
    await new Promise(x => setTimeout(x, 400));
    r = await req(pe, { act: 'own', nid, own: { see: 'all', edit: 'all' } });
    ok('чужой с ником владельца права не меняет', r && !r.ok, r && r.text);
    r = await req(v, { act: 'own', nid, own: { see: ['Вася'], edit: 'own' } });
    ok('владелец после смены ника остается владельцем', r && r.ok, r && r.text);
    await pe.evaluate(() => api.netMe({ name: 'Петя' }));
    await v.evaluate(() => api.netMe({ name: 'Вася' }));
    await new Promise(x => setTimeout(x, 400));
    // корзина: удаленная игроком записка — у ведущего в корзине со всеми правами; игрокам корзина не уходит
    const before = (await list(v)).find(x => x.id === nid);
    r = await req(v, { act: 'del', nid });
    ok('владелец удаляет свою записку', r && r.ok, r && r.text);
    const tr = await h.evaluate(
      ([c, id]) => {
        const B = VTT.Lore.book(c);
        return { inPages: B.pages.some(x => x.id === id), t: (B.notesTrash || []).find(x => x.id === id) };
      },
      [camp, nid]
    );
    ok(
      'удаленная игроком — в корзине ведущего, права и текст на месте',
      !tr.inPages && tr.t && tr.t.own.by === 'Вася' && tr.t.del.by === 'Вася' && tr.t.html === before.html,
      JSON.stringify(tr.t && tr.t.del)
    );
    ok('у игрока записки больше нет', await wait(async () => !(await list(v)).some(x => x.id === nid)));
    const leak = await Promise.all(
      [v, pe].map(w => w.evaluate(id => JSON.stringify(VTT.Lore.book(id) || {}) + JSON.stringify(VTT.PNotes.netList()), camp))
    );
    ok(
      'корзина игрокам не уходит (ни лором, ни записками)',
      leak.every(j => !/notesTrash|Тайник/.test(j))
    );
    await h.evaluate(
      ([c, id]) => {
        VTT.PNotes.restore(VTT.Lore.book(c), id);
        return VTT.PNotes.push();
      },
      [camp, nid]
    );
    const back = await wait(async () => (await list(v)).some(x => x.id === nid));
    const rn = (await list(v)).find(x => x.id === nid);
    ok(
      'возвращенная записка — снова у владельца с прежним текстом и новым номером',
      back && rn.html === before.html && rn.rev > before.rev && JSON.stringify(rn.own.see) === '["Вася"]',
      rn && rn.rev
    );
    ok('после возврата чужой ее по-прежнему не видит', !(await list(pe)).some(x => x.id === nid));
    // без связи: копия записок для чтения, правка не уходит
    await v.evaluate(() => api.netLeave());
    await new Promise(x => setTimeout(x, 500));
    const kv = await v.evaluate(() => api.kvGet('net:notes'));
    ok('без связи у игрока копия записок', kv && kv.list && kv.list.some(x => x.id === nid));
    const off = await v.evaluate(
      id =>
        api.netReq({ op: 'note', act: 'put', nid: id, base: 9, html: '<p>x</p>' }).then(
          () => 'ушло',
          e => e.message
        ),
      nid
    );
    ok('без связи правка не уходит', off !== 'ушло', off);
    fo = await open(v, 'D');
    ok('без связи скачанное вложение открывается', fo === '', fo);
    const ro = await v.evaluate(async id => {
      const P = VTT.PNotes,
        box = document.createElement('div');
      box.innerHTML = P.copyPanel();
      document.body.appendChild(box);
      await P.click({ target: box.querySelector(`[data-pnopen="${id}"]`) }, '', false);
      const w = document.querySelector('.pn-win'),
        r = {
          list: /только для чтения/.test(box.textContent),
          win: !!w,
          ed: w && w.querySelector('.pn-ed').isContentEditable,
          own: !!(w && w.querySelector('[data-pnown]')),
        };
      P.close();
      box.remove();
      return r;
    }, nid);
    ok('без связи окно записок — только чтение', ro.list && ro.win && !ro.ed && !ro.own, JSON.stringify(ro));
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 400));
  }
  const bad = res.filter(x => !x).length;
  console.log(`pn1: ${res.length - bad} из ${res.length}`);
  for (const a of apps) await a.close().catch(() => {});
  process.exit(bad ? 1 : 0);
})();
