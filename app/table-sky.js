import { TS } from './table-state.js';
// Стол: темнота сцены «на улице» идет за часом календаря кампании (kv `cal:<id кампании>`, его ведет календарь листа и главной).
// Календарь здесь только читается. T — доступ к состоянию и функциям стола.
function makeSky(T) {
  const draw = (...a) => T.draw(...a),
    push = (...a) => T.push(...a);
  // время года — как в календаре (campaign.js): последнее, чей начальный месяц уже наступил, до первого — последнее в списке
  const seasonNow = t => {
    const L = [...(t.seasons || [])].sort((a, b) => a.from - b.from);
    if (!L.length) return null;
    return [...L].reverse().find(s => s.from <= t.m) || L[L.length - 1];
  };
  // рассвет и сумерки: со временем года — час до и час после восхода и заката;
  // без него — по частям суток календаря: «Рассвет» 5–7, «Вечер» 17–21
  function ramps(t) {
    const s = seasonNow(t);
    if (!s) return { dawn: [5, 7], dusk: [17, 21] };
    const rise = Number(s.rise) || 0,
      set = Number(s.set) || 0;
    return { dawn: [rise - 1, rise + 1], dusk: [set - 1, set + 1] };
  }
  // сколько дневного света в этот час: 0 — ночь, 1 — день, между — плавно
  function daylight(t) {
    const h = Number(t.h) || 0,
      { dawn, dusk } = ramps(t),
      part = (v, [a, b]) => Math.max(0, Math.min(1, (v - a) / Math.max(0.01, b - a)));
    return Math.min(part(h, dawn), 1 - part(h, dusk));
  }
  // темнота, с которой работает зрение: у сцены на улице ползунок — это темнота ночи, днем она уходит
  function sceneDark(sc = TS.sc) {
    const d = Number(sc.darkness) || 0;
    return sc.outdoor && sc._sun != null ? Math.round(d * (1 - sc._sun) * 100) / 100 : d;
  }
  // перечитать час кампании; окно игроков получает уже готовую долю света вместе со сценой
  async function syncSun() {
    const sc = TS.sc;
    if (!sc || TS.player) return;
    const id = sc.camp || TS.store.camp || '',
      K = sc.outdoor && id ? await api.kvGet('cal:' + id, null) : null,
      sun = K ? daylight(K) : null,
      hour = K ? Number(K.h) || 0 : null;
    if (TS.sc !== sc || (sc._sun === sun && sc._hour === hour)) return;
    if (sun == null) {
      delete sc._sun;
      delete sc._hour;
    } else {
      sc._sun = sun;
      sc._hour = hour;
    }
    TS.dirtyVis = true;
    draw();
    push();
    T.panel();
  }
  // строка в настройках сцены: что сейчас по календарю
  function sunLine(sc = TS.sc) {
    if (!sc.outdoor) return '';
    if (sc._sun == null) return 'Нет даты кампании: темнота как на ползунке. Время ставится в календаре кампании.';
    const k = sc._sun,
      w = k >= 1 ? 'день' : k <= 0 ? 'ночь' : 'рассвет или сумерки';
    return `По календарю ${String(sc._hour).padStart(2, '0')}:00 — ${w}, темнота ${Math.round(sceneDark(sc) * 100)}%. Ползунок задает темноту ночи.`;
  }
  return { daylight, sceneDark, syncSun, sunLine };
}
export { makeSky };
