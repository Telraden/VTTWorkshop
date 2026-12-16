// История версий: окно держит список снимков в памяти (versions.js lists) и при следующем снимке пишет его целиком.
// Снимок, добавленный мимо окна (net-main.js histAdd: «Правка игрока до записи ведущего», «Моя версия, сделанная вне игры»,
// или другим окном), при этом стирается. Отдельный профиль Playwright, данные приложения не трогаются.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto('http://localhost:8765/index.html?dbg=1');
  await p.waitForFunction(() => window.VTT && window.VTT.Versions, null, { timeout: 30000 });
  const r = await p.evaluate(async () => {
    const V = VTT.Versions,
      c = { id: 'audit-hist', name: 'Проверка', system: 'fom2', data: { a: 1 } };
    await V.snap(c, 'manual', 'первый снимок'); // окно прочитало и запомнило список
    // запись «мимо окна» — так пишет главный процесс в сетевой игре (histAdd) или другое окно
    const L = (await api.histGet(c.id)) || [];
    L.push({ id: 'net1', t: Date.now(), kind: 'manual', note: 'Правка игрока до записи ведущего', name: c.name, j: JSON.stringify({ ...c, data: { a: 2 } }) });
    await api.histSet(c.id, L);
    const mid = ((await api.histGet(c.id)) || []).map(x => x.note);
    c.data.a = 3;
    await V.snap(c, 'manual', 'второй снимок из окна');
    const end = ((await api.histGet(c.id)) || []).map(x => x.note);
    return { 'после записи мимо окна': mid, 'после следующего снимка окна': end };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})().catch(e => (console.error(e), process.exit(1)));
