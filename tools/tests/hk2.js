// Стабильные id расы и класса АвПП (0.042b): выгрузка пишет их в профиль gmentor (vtt_race, vtt_class) и в GCS (third_party.vtt.origin),
// импорт сверяет их первыми. Удалены все записи класса и расы, метки и названия пропали — класс и раса все равно определены.
// Запуск (нужен сервер на 8765): node tools/tests/hk2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [],
    res = [];
  const ok = (name, c, info = '') => {
    res.push(!!c);
    console.log(c ? 'OK  ' : 'FAIL', name, typeof info === 'string' ? info : JSON.stringify(info));
  };
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const R = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      SA = await Sys.get('avpp');
    await GURPS4.lib(S);
    const lib = await GURPS4.lib(SA),
      X = lib.setting,
      K = X.classes.find(k => k.name === 'Воин'),
      Rc = X.races.find(r => r.name === 'Дворф');
    const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], origin: { race: Rc.id, cls: K.id } };
    GURPS4.applyOrigin(SA, d);
    const c0 = { name: 'Х', system: 'avpp', data: JSON.parse(JSON.stringify(d)), facts: [] };
    // gmentor: профиль несет id; списки очищены целиком
    const xml = GURPS4.toGMX(SA, c0);
    const bare = xml
      .replace(/<advantage_list>[\s\S]*?<\/advantage_list>/, '<advantage_list></advantage_list>')
      .replace(/<skill_list>[\s\S]*?<\/skill_list>/, '<skill_list></skill_list>')
      .replace(/<spell_list>[\s\S]*?<\/spell_list>/, '<spell_list></spell_list>')
      .replace(/<race>[^<]*<\/race>/, '');
    const dg = GURPS4.fromGMX(SA, bare).data,
      detG = GURPS4.avppDetect(SA, dg, '');
    // id против меток и названий: метки и черты воина, id мага
    const Mg = X.classes.find(k => k.name === 'Маг');
    const conflict = GURPS4.avppDetect(
      SA,
      GURPS4.fromGMX(SA, xml.replace(/<vtt_class>[^<]*<\/vtt_class>/, `<vtt_class>${Mg.id}</vtt_class>`)).data,
      ''
    );
    // неизвестный id не ломает определение: падаем на метки
    const unk = GURPS4.avppDetect(
      SA,
      GURPS4.fromGMX(SA, xml.replace(/<vtt_class>[^<]*<\/vtt_class>/, '<vtt_class>нет-такого</vtt_class>')).data,
      ''
    );
    // без id в файле (старый файл): прежний путь
    const old = GURPS4.avppDetect(SA, GURPS4.fromGMX(SA, xml.replace(/<vtt_(race|class)>[^<]*<\/vtt_\1>/g, '')).data, '');
    // круг: id переживает импорт → выгрузка
    const c2 = GURPS4.fromGMX(SA, xml);
    GURPS4.avppApply(SA, c2.data, GURPS4.avppDetect(SA, c2.data, ''));
    const xml2 = GURPS4.toGMX(SA, JSON.parse(JSON.stringify(c2)));
    // персонаж без расы и класса: элементов нет
    const plain = GURPS4.toGMX(SA, {
      name: 'П',
      system: 'gurps4',
      data: { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
      facts: [],
    });
    // GCS
    const gj = await GURPS4.toGCS(SA, c0);
    const gj2 = JSON.parse(JSON.stringify(gj));
    gj2.traits = [];
    gj2.skills = [];
    gj2.spells = [];
    if (gj2.profile) delete gj2.profile.race;
    const dc = GURPS4.fromGCS(SA, gj2),
      detC = GURPS4.avppDetect(SA, dc.data || dc, '');
    const gplain = await GURPS4.toGCS(SA, {
      name: 'П',
      system: 'gurps4',
      data: { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
      facts: [],
    });
    return {
      xmlIds: [xml.includes(`<vtt_race>${Rc.id}</vtt_race>`), xml.includes(`<vtt_class>${K.id}</vtt_class>`)],
      noRecs: [!/Класс: /.test(bare), !/Раса: /.test(bare)],
      detG: detG && [detG.cls === K.id, detG.race === Rc.id, detG.evidence.cls, detG.evidence.race],
      conflict: conflict && [conflict.cls === Mg.id, conflict.evidence.cls],
      unk: unk && [unk.cls === K.id, unk.evidence.cls],
      old: old && [old.cls === K.id, old.race === Rc.id],
      kept: [xml2.includes(`<vtt_race>${Rc.id}</vtt_race>`), xml2.includes(`<vtt_class>${K.id}</vtt_class>`)],
      plain: [!/vtt_race/.test(plain), !/vtt_class/.test(plain)],
      gcsIds: gj.third_party && gj.third_party.vtt && gj.third_party.vtt.origin,
      detC: detC && [detC.cls === K.id, detC.race === Rc.id, detC.evidence.cls],
      gplain: !(gplain.third_party && gplain.third_party.vtt),
      ids: [K.id, Rc.id],
    };
  });
  ok('gmentor: профиль пишет vtt_race и vtt_class', R.xmlIds[0] && R.xmlIds[1], R.xmlIds);
  ok('все записи шаблона удалены: меток нет', R.noRecs[0] && R.noRecs[1], R.noRecs);
  ok(
    'gmentor: без записей и меток класс и раса по id',
    R.detG && R.detG[0] && R.detG[1] && /id/.test(R.detG[2]) && /id/.test(R.detG[3]),
    R.detG
  );
  ok('id сильнее меток и названий (id мага, метки воина → маг)', R.conflict && R.conflict[0] && /id/.test(R.conflict[1]), R.conflict);
  ok('неизвестный id: определение идет по меткам', R.unk && R.unk[0] && !/id/.test(R.unk[1]), R.unk);
  ok('старый файл без id: как раньше', R.old && R.old[0] && R.old[1], R.old);
  ok('id переживает импорт и повторную выгрузку', R.kept[0] && R.kept[1], R.kept);
  ok('персонаж без расы и класса: элементов нет', R.plain[0] && R.plain[1], R.plain);
  ok('GCS: third_party.vtt.origin с id', R.gcsIds && R.gcsIds.cls === R.ids[0] && R.gcsIds.race === R.ids[1], R.gcsIds);
  ok('GCS: без записей класс и раса по id', R.detC && R.detC[0] && R.detC[1] && /id/.test(R.detC[2]), R.detC);
  ok('GCS: без расы и класса third_party.vtt нет', R.gplain, R.gplain);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  console.log(res.every(Boolean) ? `все ${res.length} проверок прошли` : 'ЕСТЬ ОШИБКИ');
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
