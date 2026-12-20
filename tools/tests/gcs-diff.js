// Сверка переноса: файл GCS/gmentor → персонаж приложения → выгрузка .gcs. Печатает, какие поля записей пропали или изменились.
// Запуск: node tools/tests/gcs-diff.js файл.gcs (нужен сервер на 8765). Расчетные поля (calc) и id не сравниваются.
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const back = await p.evaluate(async j => {
    const S = await Sys.get('gurps4');
    await GURPS4.lib(S);
    // как при импорте с главной: через JSON, чтобы данные были как у сохраненного персонажа
    const c = JSON.parse(JSON.stringify(GURPS4.fromGCS(S, j)));
    return GURPS4.toGCS(S, c);
  }, j);
  await b.close();
  const SKIP = new Set(['id', 'calc', 'third_party_calc']);
  const out = [];
  const norm = v => (typeof v === 'number' ? String(v) : v);
  const cmp = (a, z, path) => {
    if (a === z) return;
    if (Array.isArray(a)) {
      if (!Array.isArray(z)) return out.push(`${path}: пропало (массив из ${a.length})`);
      if (a.length !== z.length) out.push(`${path}: было ${a.length}, стало ${z.length}`);
      a.forEach((x, i) => cmp(x, z[i], `${path}[${i}]`));
      return;
    }
    if (a && typeof a === 'object') {
      if (!z || typeof z !== 'object') return out.push(`${path}: пропало`);
      for (const k of Object.keys(a)) if (!SKIP.has(k)) cmp(a[k], z[k], `${path}.${k}`);
      return;
    }
    if (z === undefined) {
      if (a === '' || a === false || a === 0) return;
      return out.push(`${path}: пропало (${JSON.stringify(a).slice(0, 60)})`);
    }
    if (norm(a) !== norm(z)) out.push(`${path}: ${JSON.stringify(a).slice(0, 60)} → ${JSON.stringify(z).slice(0, 60)}`);
  };
  const name = r => (r && (r.name || r.description)) || '?';
  for (const k of ['profile', 'attributes', 'total_points', 'points_record']) cmp(j[k], back[k], k);
  const rows = (A, Z, path) =>
    (A || []).forEach((r, i) => {
      const z = (Z || [])[i];
      cmp(r, z, `${path}[${i}] ${name(r)}`);
    });
  for (const k of ['traits', 'skills', 'spells', 'equipment', 'other_equipment', 'notes']) rows(j[k], back[k], k);
  // сводка по видам полей
  const kinds = {};
  out.forEach(l => {
    const m = l.match(/\.([a-z_]+)(\[\d+\])?:/);
    const k = m ? m[1] : l.split(':')[0];
    kinds[k] = (kinds[k] || 0) + 1;
  });
  console.log('По полям:', JSON.stringify(kinds));
  console.log(out.slice(0, Number(process.argv[3]) || 80).join('\n'));
  console.log(`Всего расхождений: ${out.length}`);
  if (errs.length) console.log('Ошибки страницы:', errs);
})();
