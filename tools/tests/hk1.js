// Метки «Класс: X» и «Раса: X» (0.042b): выгрузка в gmentor пишет их категориями, импорт сначала смотрит метки, потом названия.
// Круг «приложение → XML gmentor → приложение», метка сильнее названий, без меток — по названиям, раса из профиля `<race>`.
// Запуск (нужен сервер на 8765): node tools/tests/hk1.js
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
      Rc = X.races.find(r => r.name === 'Дворф'),
      Mg = X.classes.find(k => k.name === 'Маг');
    const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], origin: { race: Rc.id, cls: K.id } };
    GURPS4.applyOrigin(SA, d);
    // здесь проверяются метки: id профиля (vtt_race, vtt_class) убираем, их проверяет hk2
    const xml = GURPS4.toGMX(SA, { name: 'Х', data: JSON.parse(JSON.stringify(d)), facts: [] }).replace(
      /<vtt_(race|class)>[^<]*<\/vtt_(race|class)>/g,
      ''
    );
    const det = (x, nm = '') => GURPS4.avppDetect(SA, GURPS4.fromGMX(SA, x).data, nm);
    const tagged = det(xml);
    // метка сильнее названий: имена воина, метки мага
    const mage = det(xml.replace(/Класс: Воин/g, 'Класс: Маг'));
    // без меток: только названия
    const bare = det(xml.replace(/<category>(Класс|Раса): [^<]*<\/category>/g, ''));
    // круг: повторная выгрузка сохраняет метки
    const c2 = GURPS4.fromGMX(SA, xml);
    const xml2 = GURPS4.toGMX(SA, JSON.parse(JSON.stringify(c2)));
    // раса только из профиля
    const noBox = xml
      .replace(/<advantage_container type="race"[^>]*>/, '<advantage_container type="x">')
      .replace(/<category>Раса: [^<]*<\/category>/g, '');
    const raceP = GURPS4.fromGMX(SA, noBox.replace(/<race>[^<]*<\/race>/, '<race>Дворф</race>')).data.raceName;
    return {
      cat: [/<category>Класс: Воин<\/category>/.test(xml), /<category>Раса: Дворф<\/category>/.test(xml)],
      tagged: tagged && [tagged.cls === K.id, tagged.race === Rc.id, tagged.evidence.cls, tagged.evidence.race],
      mage: mage && [mage.cls === Mg.id, mage.evidence.cls],
      bare: bare && [bare.cls === K.id, bare.race === Rc.id, bare.evidence.cls],
      kept: [/<category>Класс: Воин<\/category>/.test(xml2), /<category>Раса: Дворф<\/category>/.test(xml2)],
      raceP,
      dup: (
        c2.data.traits
          .flatMap(function f(t) {
            return t.children ? t.children.flatMap(f) : [t];
          })
          .find(t => t.tpl === 'race').tags || []
      ).filter(g => g === 'Раса: Дворф').length,
    };
  });
  ok('выгрузка пишет категории «Класс: Воин» и «Раса: Дворф»', R.cat[0] && R.cat[1], R.cat);
  ok(
    'импорт по меткам: класс и раса определены',
    R.tagged && R.tagged[0] && R.tagged[1] && /метк/.test(R.tagged[2]) && /метк/.test(R.tagged[3]),
    R.tagged
  );
  ok('метка сильнее названий (черты воина, метка мага → маг)', R.mage && R.mage[0] && /метк/.test(R.mage[1]), R.mage);
  ok('без меток — по названиям, как раньше', R.bare && R.bare[0] && R.bare[1] && !/метк/.test(R.bare[2]), R.bare);
  ok('повторная выгрузка сохраняет метки', R.kept[0] && R.kept[1], R.kept);
  ok('раса из профиля gmentor, если контейнера нет', R.raceP === 'Дворф', R.raceP);
  ok('метка расы не дублируется при импорте', R.dup === 1, R.dup);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  console.log(res.every(Boolean) ? `все ${res.length} проверок прошли` : 'ЕСТЬ ОШИБКИ');
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
