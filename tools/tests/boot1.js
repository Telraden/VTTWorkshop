// Замер запуска: время до главной, сколько модулей и байт JS загружено при запуске, какие модули нужны позже (ленивые).
// Запуск (нужен сервер на 8765): node tools/tests/boot1.js [число прогонов, по умолчанию 5] [--cov] [--json файл]
// --slow — процессор в 4 раза медленнее (слабый ноутбук). --cov — доля исполненного кода каждого модуля при запуске (кандидаты в ленивую подгрузку).
const { chromium } = require('playwright');
const fs = require('fs');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
const args = process.argv.slice(2),
  N = +args.find(a => /^\d+$/.test(a)) || 5,
  COV = args.includes('--cov'),
  SLOW = args.includes('--slow'),
  JI = args.indexOf('--json'),
  JSON_OUT = JI >= 0 ? args[JI + 1] : null;
const med = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
(async () => {
  const b = await chromium.launch();
  const runs = [];
  let mods = [],
    cov = null,
    errs = [];
  for (let i = 0; i < N; i++) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
      p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    if (SLOW) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.addInitScript(() => performance.setResourceTimingBufferSize(5000));
    if (COV && i === 0) await p.coverage.startJSCoverage({ resetOnNavigation: false });
    const t0 = Date.now();
    await p.goto(URL);
    await p.waitForSelector('[data-pick="new"]', { timeout: 30000 });
    const ms = Date.now() - t0;
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const res = performance.getEntriesByType('resource').filter(e => /\.m?js(\?|$)/.test(e.name));
      const nav = performance.getEntriesByType('navigation')[0];
      return {
        js: res.map(e => ({
          f: e.name.replace(/^.*?\/(app\/)?/, '').replace(/^https?:\/\/[^/]+\//, ''),
          kb: Math.round((e.decodedBodySize || 0) / 1024),
        })),
        dcl: Math.round(nav.domContentLoadedEventEnd),
        lazy: (window.__vttLazy && window.__vttLazy.loaded && window.__vttLazy.loaded()) || [],
      };
    });
    runs.push({ ms, dcl: r.dcl, n: r.js.length, kb: r.js.reduce((s, e) => s + e.kb, 0) });
    if (i === 0) mods = r.js;
    if (COV && i === 0) {
      const c = await p.coverage.stopJSCoverage();
      cov = c
        .filter(e => /\/[^/]+\.js$/.test(e.url) && !/vendor/.test(e.url))
        .map(e => {
          const len = (e.source || '').length || 1;
          let used = 0;
          for (const f of e.functions) for (const rg of f.ranges) if (rg.count > 0 && f.functionName) used += rg.endOffset - rg.startOffset;
          return { f: e.url.replace(/^.*\//, ''), kb: Math.round(len / 1024), fnUsed: Math.min(100, Math.round((used / len) * 100)) };
        })
        .sort((x, y) => y.kb - x.kb);
    }
    await ctx.close();
  }
  await b.close();
  const out = {
    runs: N,
    homeMs: med(runs.map(r => r.ms)),
    dclMs: med(runs.map(r => r.dcl)),
    modules: runs[0].n,
    jsKb: runs[0].kb,
    all: runs,
    errors: [...new Set(errs)],
  };
  console.log(
    `запуск до главной (медиана ${N}): ${out.homeMs} мс; DOMContentLoaded ${out.dclMs} мс; модулей JS ${out.modules}, ${out.jsKb} КБ`
  );
  if (cov) {
    console.log('крупные модули при запуске (КБ, % кода в вызванных функциях):');
    for (const c of cov.slice(0, 60)) console.log(`  ${c.f.padEnd(28)} ${String(c.kb).padStart(5)} КБ  ${String(c.fnUsed).padStart(3)}%`);
    out.cov = cov;
  }
  if (out.errors.length) console.log('ошибки страницы:', out.errors.slice(0, 5));
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ ...out, mods }, null, 1));
  process.exit(out.errors.length ? 1 : 0);
})();
