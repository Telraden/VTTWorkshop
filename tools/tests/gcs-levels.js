// Сверка расчетов после импорта .gcs с числами, которые записал GCS/gmentor (calc): уровни навыков, очки черт,
// уровень и урон оружия, СП по частям тела. Запуск: node tools/tests/gcs-levels.js файл.gcs (нужен сервер на 8765).
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const j = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const b = await chromium.launch(),
    p = await b.newPage();
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const r = await p.evaluate(async j => {
    const S = await Sys.get('gurps4');
    await GURPS4.lib(S);
    const c = GURPS4.fromGCS(S, j),
      d = c.data,
      C = GURPS4.calc(d),
      out = [];
    const flat = (rows, o = []) => ((rows || []).forEach(x => (x.children ? flat(x.children, o) : o.push(x))), o);
    flat(j.skills).forEach((s, i) => {
      const want = (s.calc || {}).level,
        got = GURPS4.skillLevel(d, d.skills[i], C).lvl;
      if (want != null && want !== got) out.push(`навык ${s.name} ${s.specialization || ''}: ментор ${want}, у нас ${got}`);
    });
    flat(j.traits).forEach((t, i) => {
      const want = (t.calc || {}).points,
        got = GURPS4.traitCost(d.traits[i]);
      if (want != null && want !== got) out.push(`черта ${t.name}: ментор ${want} оч., у нас ${got}`);
    });
    const W = GURPS4.weapons(d, C);
    const wl = (rows, trait) =>
      flat(rows).forEach(x =>
        (x.weapons || []).forEach(w => {
          const nm = trait
            ? (d.traits.find(t => t.gcs && t.gcs.id === x.id) || {}).ru || x.name
            : (d.equip.find(e => e.gcs && e.gcs.id === x.id) || {}).name || x.description;
          const m = W.find(y => (y.item === nm || y.item === x.description || y.item === x.name) && (y.usage || '') === (w.usage || ''));
          const cw = w.calc || {};
          if (!m) return out.push(`атака ${nm} ${w.usage || ''}: нет в атаках`);
          if (cw.level != null && cw.level !== m.skill)
            out.push(`атака ${nm} ${w.usage || ''}: умение ментор ${cw.level}, у нас ${m.skill}`);
          if (cw.damage && cw.damage !== m.damage) out.push(`атака ${nm} ${w.usage || ''}: урон ментор ${cw.damage}, у нас ${m.damage}`);
          if (cw.parry && m.parry != null && String(m.parry) + (m.parryTag || '') !== cw.parry)
            out.push(`атака ${nm} ${w.usage || ''}: парирование ментор ${cw.parry}, у нас ${m.parry}${m.parryTag || ''}`);
        })
      );
    wl(j.equipment);
    wl(j.traits, true);
    ((j.settings || {}).body_type || {}).locations?.forEach(l => {
      const want = ((l.calc || {}).dr || {}).all,
        got = GURPS4.drGcs(d, l.id, '') + (l.dr_bonus || 0);
      // жизненно важные органы: GCS не относит к ним СП «на все тело», у нас она их защищает (B399: удар по органам идет сквозь СП торса)
      if (l.id === 'vitals') return;
      if (want != null && want >= 0 && want !== got) out.push(`СП ${l.table_name}: ментор ${want}, у нас ${got}`);
    });
    const P = C.pts;
    out.push(`очки: всего ${P.total ?? d.total}, потрачено ${P.spent ?? '?'}, осталось ${P.left}; уклонение ${C.dodge}, ход ${C.move}`);
    return out;
  }, j);
  await b.close();
  console.log(r.join('\n'));
})();
