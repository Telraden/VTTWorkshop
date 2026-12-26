// YouTube-проигрыватель (app/yt.js): окно, скрытие с оставшимся звуком, список, громкость, ошибки, видео ведущего у игрока.
// Настоящий YouTube не вызывается: кадр плеера подменен страницей с тем же обменом сообщениями.
// Запуск: node tools/tests/yt1.js [--shots <папка>]
const { chromium } = require('playwright');
const path = require('path');
const URL = 'http://localhost:8765/index.html';
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const FAKE = `<body style="margin:0;background:#234"><script>
  const q = new URLSearchParams(location.search);
  let id = location.pathname.split('/').pop(), s = 1, t = Number(q.get('start')) || 0, v = 100;
  window.LOG = [];
  const out = (event, info) => parent.postMessage(JSON.stringify({ event, info, channel: 'widget' }), '*');
  const full = () => ({ playerState: s, currentTime: t, duration: 100, volume: v, videoData: { video_id: id, title: 'Видео ' + id } });
  setInterval(() => { if (s === 1) { t += 0.25; out('infoDelivery', { currentTime: t }); } }, 250);
  addEventListener('message', e => {
    const d = JSON.parse(e.data); LOG.push(d);
    if (d.event === 'listening') { out('initialDelivery', full()); out('onReady'); if (id === 'errerrerr_1') out('onError', 150); return; }
    const a = d.args || [];
    if (d.func === 'pauseVideo') s = 2;
    if (d.func === 'playVideo') s = 1;
    if (d.func === 'seekTo') t = a[0];
    if (d.func === 'setVolume') v = a[0];
    if (d.func === 'loadVideoById') { id = a[0]; t = a[1] || 0; s = 1; }
    if (d.func === '_end') s = 0;
    out('infoDelivery', full());
  });
</script>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(5000);
  let n = 0,
    good = 0;
  const errs = [];
  const ok = (t, c, x = '') => {
    n++;
    if (c) good++;
    console.log((c ? 'OK   ' : 'FAIL ') + t + (c ? '' : ' ' + JSON.stringify(x)));
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const seen = [];
  await p.route('https://www.youtube-nocookie.com/**', r => {
    seen.push(r.request().url());
    return r.fulfill({ contentType: 'text/html; charset=utf-8', body: FAKE });
  });
  await p.goto(URL);
  await p.waitForFunction(() => window.VTT && VTT.Lazy && VTT.Act);
  await p.waitForTimeout(600);
  const ev = (f, a) => p.evaluate(f, a);
  const st = () => ev(async () => (await VTT.Lazy.need('yt')).Yt.state());
  const fr = () => p.frames().find(f => f.url().startsWith('https://www.youtube-nocookie.com'));
  const vols = () => fr().evaluate(() => v);
  // разбор ссылок
  const L = await ev(async () => {
    const { Yt } = await VTT.Lazy.need('yt');
    return [
      'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=1m30s',
      'youtu.be/aqz-KE-bpKQ?t=45',
      'https://music.youtube.com/watch?v=aqz-KE-bpKQ',
      'https://youtube.com/shorts/aqz-KE-bpKQ',
      'aqz-KE-bpKQ',
      'https://example.com/watch?v=aqz-KE-bpKQ',
      'https://youtube.com.evil.ru/watch?v=aqz-KE-bpKQ',
      'просто текст',
      '',
    ].map(x => Yt.parse(x));
  });
  ok(
    'ссылки: пять видов читаются',
    L.slice(0, 5).every(x => x && x.id === 'aqz-KE-bpKQ'),
    L
  );
  ok('ссылки: место в видео', L[0].t === 90 && L[1].t === 45 && L[2].t === 0, L);
  ok(
    'ссылки: чужие сайты и текст отклонены',
    L.slice(5).every(x => x === null),
    L
  );
  // кнопка у звука и действие палитры
  await ev(() => VTT.Sound.panel());
  ok('кнопка «YouTube…» в окне звука', await p.locator('#mdl [data-qol="yt"]').first().isVisible());
  await ev(() => VTT.Modal.close());
  await ev(() => VTT.Act.run('yt'));
  await p.waitForSelector('#ytw:not([hidden])');
  ok('окно открыто, на YouTube ничего не ушло', !seen.length, seen);
  if (SH) await p.screenshot({ path: path.join(SH, 'yt-idle.png') });
  await p.fill('#ytw [name="u"]', 'ерунда');
  await p.press('#ytw [name="u"]', 'Enter');
  ok('не ссылка — видео не включается', !(await st()).cur);
  await p.fill('#ytw [name="u"]', 'https://youtu.be/aaaaaaaaaa1?t=10');
  await p.press('#ytw [name="u"]', 'Enter');
  await p.waitForFunction(() => /Видео a/.test(document.querySelector('.ytw-h b').textContent));
  let s = await st();
  ok('видео играет с указанного места', s.P.s === 1 && s.P.t >= 10 && /start=10/.test(seen[0]), s.P);
  await p.waitForTimeout(300);
  const v0 = await vols();
  ok('громкость: своя × общая × «Музыка»', v0 > 0 && v0 < 70, v0);
  await ev(() => (VTT.Sound.data.mute = true));
  await p.waitForTimeout(1300);
  ok('«Выключить звук» глушит видео', (await vols()) === 0);
  await ev(() => (VTT.Sound.data.mute = false));
  await p.click('#ytw [data-yt="add"]');
  if (SH) await p.screenshot({ path: path.join(SH, 'yt-win.png') });
  // скрыть окно: кадр тот же, видео идет
  await ev(() => (window.FR = document.querySelector('#ytw iframe')));
  const t1 = (await st()).P.t;
  await p.click('#ytw [data-yt="hide"]');
  await p.waitForTimeout(900);
  s = await st();
  ok('окно скрыто, видео продолжает играть', s.hidden && s.P.s === 1 && s.P.t > t1, s);
  ok('кадр не пересоздан', await ev(() => FR === document.querySelector('#ytw iframe') && FR.isConnected));
  ok('плашка вместо окна', (await p.locator('#ytChip').isVisible()) && !(await p.locator('#ytw').isVisible()));
  await p.waitForTimeout(300);
  ok('ручки размера скрытого окна нет', await ev(() => [...document.querySelectorAll('.wf-grip')].every(g => g.hidden)));
  if (SH) await p.screenshot({ path: path.join(SH, 'yt-chip.png') });
  await p.click('#ytChip [data-yt="pp"]');
  await p.waitForTimeout(300);
  ok('пауза с плашки', (await st()).P.s === 2);
  await p.click('#ytChip [data-yt="pp"]');
  await ev(() => VTT.go('home'));
  await p.waitForTimeout(400);
  ok('смена экрана не прерывает', (await st()).P.s === 1 && (await ev(() => FR.isConnected)));
  await p.click('#ytChip [data-yt="show"]');
  ok('окно возвращается', (await p.locator('#ytw').isVisible()) && !(await p.locator('#ytChip').isVisible()));
  // список и «следующее»
  await p.fill('#ytw [name="u"]', 'bbbbbbbbbb2');
  await p.press('#ytw [name="u"]', 'Enter');
  await p.waitForFunction(() => /Видео b/.test(document.querySelector('.ytw-h b').textContent));
  await p.click('#ytw [data-yt="add"]');
  await p.selectOption('#ytw [data-ytv="after"]', 'list');
  await fr().evaluate(() => window.postMessage(JSON.stringify({ func: '_end' }), '*'));
  await p.waitForFunction(() => /Видео a/.test(document.querySelector('.ytw-h b').textContent));
  s = await st();
  ok('в конце — следующее из списка', s.cur.id === 'aaaaaaaaaa1' && s.S.list.length === 2, s);
  await p.waitForTimeout(600);
  ok('список записан', (await ev(async () => (await api.kvGet('yt', {})).list.map(x => x.id).join())) === 'aaaaaaaaaa1,bbbbbbbbbb2');
  await p.click('#ytw [data-yt="close"]');
  ok(
    '«Закрыть» останавливает и убирает кадр',
    await ev(() => !document.querySelector('#ytw iframe') && document.querySelector('#ytChip').hidden)
  );
  // запрет показа
  await ev(() => VTT.Act.run('yt'));
  await p.fill('#ytw [name="u"]', 'errerrerr_1');
  await p.press('#ytw [name="u"]', 'Enter');
  await p.waitForSelector('#ytw .yt-bad');
  ok(
    'запрет автора — причина и ссылка',
    /запретил/.test(await p.textContent('#ytw .yt-bad')) && (await p.getAttribute('#ytw .yt-bad a', 'href')).endsWith('errerrerr_1')
  );
  await p.click('#ytw [data-yt="close"]');
  // игрок: видео ведущего
  const net = v => ev(async v => (await VTT.Lazy.need('yt')).Yt.netApply(v), v);
  const k = seen.length;
  await net({ id: 'cccccccccc3', n: 'Бой', t: 20, play: true });
  ok('игрок: сначала вопрос, запроса к YouTube нет', (await p.locator('#ytChip [data-yt="yes"]').isVisible()) && seen.length === k);
  if (SH) await p.screenshot({ path: path.join(SH, 'yt-ask.png') });
  await p.click('#ytChip [data-yt="no"]');
  await net({ id: 'cccccccccc3', n: 'Бой', t: 25, play: true });
  ok('отказ помнится для этого видео', !(await st()).ask && seen.length === k);
  await net({ id: 'dddddddddd4', n: 'Таверна', t: 20, play: true });
  await p.click('#ytChip [data-yt="yes"]');
  await p.waitForTimeout(1600);
  s = await st();
  ok('согласие: играет с места ведущего, окно скрыто', s.cur.id === 'dddddddddd4' && s.P.t >= 20 && s.hidden, s);
  await net({ id: 'dddddddddd4', n: 'Таверна', t: 60, play: true });
  await p.waitForTimeout(400);
  ok('перемотка ведущего', (await st()).P.t >= 60);
  await net({ id: 'dddddddddd4', n: 'Таверна', t: 61, play: false });
  await p.waitForTimeout(400);
  ok('пауза ведущего', (await st()).P.s === 2);
  await net({ id: 'eeeeeeeeee5', n: 'Лес', t: 0, play: true });
  await p.waitForTimeout(500);
  ok('другое видео — уже без вопроса', (await st()).cur.id === 'eeeeeeeeee5');
  await p.click('#ytChip [data-yt="show"]');
  ok('у игрока нет поля ссылки и списка', !(await p.locator('#ytw [data-ytform]').count()) && !(await p.locator('#ytw .yt-l').count()));
  await net(null);
  ok('ведущий остановил — умолкло', !(await st()).cur && !(await ev(() => document.querySelector('#ytw iframe'))));
  await net({ id: '<img src=x>', t: 0, play: true });
  ok('плохая запись отклонена', !(await st()).cur && !(await st()).ask);
  ok('ошибок на странице нет', !errs.length, errs);
  console.log(`${good} из ${n}`);
  await b.close();
  process.exit(good === n ? 0 : 1);
})();
