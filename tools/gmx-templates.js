// Шаблоны рас и классов АвПП для gmentor: по одному файлу «Файл ментора» (.xml) на расу и на класс.
// Шаблон применяется к пустому персонажу GURPS (как в «Создании»), выгружается тем же GURPS4.toGMX, что и персонаж.
// В gmentor файл загружается поверх персонажа; расы и классы — отдельными файлами, их черты, навыки и заклинания добавляются записями.
// Запуск (нужен сервер на 8765): node tools/gmx-templates.js [папка вывода]   (по умолчанию dist/gmentor-avpp)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const OUT = path.resolve(process.argv[2] || 'dist/gmentor-avpp');
const safe = s =>
  String(s)
    .replace(/[\/:*?"<>|]/g, '')
    .trim();
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(),
    p = await b.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const R = await p.evaluate(async () => {
    // обмен с GCS и GMentor (GURPS4.toGMX) — ленивый модуль gcs (lazy.js, аудит 7)
    await VTT.Lazy.need('gcs');
    const S = await VTT.Sys.get('avpp');
    S.lib = null;
    await GURPS4.lib(S);
    const X = S.lib.setting,
      out = [];
    const blank = o => ({
      id: 'tpl-' + Math.random().toString(36).slice(2),
      name: '',
      system: 'avpp',
      data: { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [], origin: o },
    });
    for (const r of X.races) {
      const c = blank({ race: r.id });
      GURPS4.applyOrigin(S, c.data);
      c.name = 'АвПП раса — ' + r.name;
      out.push({
        kind: 'race',
        name: r.name,
        file: c.name,
        xml: GURPS4.toGMX(S, c),
        n: [c.data.traits.length, c.data.skills.length, c.data.spells.length],
      });
    }
    for (const k of X.classes) {
      const c = blank({ cls: k.id });
      GURPS4.applyOrigin(S, c.data);
      c.name = 'АвПП класс — ' + k.name;
      out.push({
        kind: 'class',
        name: k.name,
        file: c.name,
        xml: GURPS4.toGMX(S, c),
        n: [c.data.traits.length, c.data.skills.length, c.data.spells.length],
      });
    }
    // союзники сеттинга (allies.json): существо-шаблон (бес) целиком, 25% очков героя
    for (const a of X.allies || []) {
      const R = GURPS4.buildAlly(S, a.id);
      if (!R) continue;
      const c = { id: 'tpl-' + Math.random().toString(36).slice(2), name: 'АвПП союзник — ' + a.name, system: 'avpp', data: R.d };
      out.push({ kind: 'ally', name: a.name, file: c.name, xml: GURPS4.toGMX(S, c), n: [R.d.traits.length, R.d.skills.length, 0] });
    }
    return out;
  });
  for (const f of R) {
    // союзники — в подпапку: проверка imp1 считает по 24 файла рас и классов в самой папке
    const dir = f.kind === 'ally' ? path.join(OUT, 'союзники') : OUT;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, safe(f.file) + '.xml'), f.xml, 'utf8');
    console.log(f.kind, f.name, 'черт/навыков/заклинаний', f.n.join('/'), Math.round(f.xml.length / 1024) + ' КБ');
  }
  console.log('файлов:', R.length, '→', OUT, errs.length ? 'ОШИБКИ: ' + errs.join('; ') : '');
  await b.close();
})();
