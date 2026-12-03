import { TS } from './table-state.js';
import { hm, hourF } from './cal-calc.js';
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
  // погода по календарю (по мотивам calendaria): вид на день выбирается по времени года и климату сцены.
  // Доли — свои ориентиры для игры, не правило систем; один и тот же день сцены дает одну и ту же погоду
  const WX = {
    temperate: {
      winter: [
        ['snow', 5],
        ['clouds', 2],
        ['fog', 1],
        ['', 2],
      ],
      spring: [
        ['rain', 3.5],
        ['clouds', 2.5],
        ['fog', 1],
        ['', 3],
      ],
      summer: [
        ['', 5],
        ['rain', 1.5],
        ['storm', 1.5],
        ['clouds', 2],
      ],
      autumn: [
        ['rain', 3.5],
        ['fog', 2.5],
        ['clouds', 2],
        ['', 2],
      ],
    },
    cold: {
      winter: [
        ['snow', 6],
        ['clouds', 2],
        ['', 2],
      ],
      any: [
        ['snow', 3],
        ['clouds', 3],
        ['fog', 1.5],
        ['', 2.5],
      ],
    },
    arid: {
      any: [
        ['', 5.5],
        ['dust', 3],
        ['clouds', 1],
        ['storm', 0.5],
      ],
    },
    tropical: {
      any: [
        ['rain', 3.5],
        ['storm', 2.5],
        ['clouds', 1.5],
        ['', 2.5],
      ],
    },
  };
  const seasonKey = s => {
    const n = String((s && s.name) || '').toLowerCase();
    return /зим|winter/.test(n)
      ? 'winter'
      : /весн|spring/.test(n)
        ? 'spring'
        : /лет|summer/.test(n)
          ? 'summer'
          : /осен|autumn|fall/.test(n)
            ? 'autumn'
            : 'any';
  };
  function autoWeather(sc, K) {
    if (!sc.autoWx || !K || !WX[sc.autoWx]) return false;
    const day = [K.y, K.m, K.d].join('-');
    if (sc._wxDay === day) return false;
    sc._wxDay = day;
    const C = WX[sc.autoWx],
      L = C[seasonKey(seasonNow(K))] || C.any || Object.values(C)[0];
    // число от дня и сцены: стабильно для одного дня
    let h = 0;
    for (const ch of day + sc.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = (h % 1000) / 1000,
      sum = L.reduce((a, x) => a + x[1], 0);
    let acc = 0,
      kind = '';
    for (const [k, w] of L) {
      acc += w / sum;
      if (r < acc) {
        kind = k;
        break;
      }
    }
    if (!kind) delete sc.weather;
    else sc.weather = { ...(sc.weather || {}), kind, n: 0.4 + ((h >> 10) % 50) / 100 };
    return true;
  }
  // сколько дневного света в этот час: 0 — ночь, 1 — день, между — плавно
  function daylight(t) {
    const h = hourF(t),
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
    // окно календаря и игроки: дата и луны кампании (table-cal.js)
    if (T.cal) T.cal.sync().catch(e => console.error(e));
    const id = sc.camp || TS.store.camp || '',
      K = (sc.outdoor || sc.autoWx) && id ? await api.kvGet('cal:' + id, null) : null,
      sun = K ? daylight(K) : null,
      hour = K ? hm(K) : null;
    const wx = TS.sc === sc && autoWeather(sc, K);
    if (TS.sc !== sc || (sc._sun === sun && sc._hour === hour && !wx)) return;
    if (!sc.outdoor) {
      delete sc._sun;
      delete sc._hour;
    } else if (sun == null) {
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
    return `По календарю ${typeof sc._hour === 'number' ? String(sc._hour).padStart(2, '0') + ':00' : sc._hour} — ${w}, темнота ${Math.round(sceneDark(sc) * 100)}%. Ползунок задает темноту ночи.`;
  }
  return { daylight, sceneDark, syncSun, sunLine };
}
// время суток одним щелчком (мини-панель «Атмосфера» во вкладке «Сцены»): темнота и ее оттенок в холодных тонах;
// общий свет гаснет, когда темнота выше порога glThr
const PHASES = [
  ['dawn', 'Рассвет', { darkness: 0.35, darkHue: 200, darkSat: 0.45, globalLight: true, glThr: 0.5 }],
  ['day', 'День', { darkness: 0, darkHue: null, globalLight: true, glThr: 0.5 }],
  ['dusk', 'Закат', { darkness: 0.45, darkHue: 232, darkSat: 0.55, globalLight: true, glThr: 0.5 }],
  ['twi', 'Сумерки', { darkness: 0.6, darkHue: 220, darkSat: 0.6, globalLight: true, glThr: 0.5 }],
  ['moon', 'Лунная ночь', { darkness: 0.75, darkHue: 212, darkSat: 0.5, globalLight: true, glThr: 0.8 }],
  ['night', 'Темная ночь', { darkness: 0.9, darkHue: 225, darkSat: 0.7, globalLight: true, glThr: 0.5 }],
  ['dark', 'Полная тьма', { darkness: 1, darkHue: null, globalLight: false }],
];
export { makeSky, PHASES };
