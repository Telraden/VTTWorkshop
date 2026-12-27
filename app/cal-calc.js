// Расчеты календаря кампании без состояния: длина месяца, номер дня, день недели, фазы лун, события, время с минутами.
// K — календарь (месяцы [название, дней, праздник вне месяцев], неделя, високосный день, эра); t — время { y, m, d, h, min }.
// Ими пользуются лист персонажа (campaign.js), окно календаря на столе (table-cal.js) и небо сцены (table-sky.js).
// VTT Workshop © Sardor Isakhodjaev

// длина месяца m в году y: високосный день (K.leap = { m, every, d }) добавляется раз в every лет
const mdays = (K, m, y) => K.months[m][1] + (K.leap && K.leap.m === m && K.leap.every > 0 && y % K.leap.every === 0 ? K.leap.d || 1 : 0);
// дней от начала летоисчисления до года y
const daysBefore = (K, y) => {
  const base = K.months.reduce((a, m) => a + m[1], 0) * (y - 1),
    L = K.leap && K.leap.every > 0 ? Math.floor((y - 1) / K.leap.every) * (K.leap.d || 1) : 0;
  return base + L;
};
// порядковый номер дня от начала летоисчисления
function dayIndex(K, t) {
  let n = daysBefore(K, t.y);
  for (let i = 0; i < t.m; i++) n += mdays(K, i, t.y);
  return n + t.d - 1;
}
// праздничный день вне месяцев (Харптос): в счет недели не входит
const fest = (K, i) => !!(K.months[i] && K.months[i][2]);
const weekIndex = (K, t) => {
  const L = K.leap && K.leap.every > 0 && !fest(K, K.leap.m) ? Math.floor((t.y - 1) / K.leap.every) * (K.leap.d || 1) : 0;
  let n = K.months.reduce((a, m) => a + (m[2] ? 0 : m[1]), 0) * (t.y - 1) + L;
  for (let i = 0; i < t.m; i++) if (!fest(K, i)) n += mdays(K, i, t.y);
  return n + (fest(K, t.m) ? 0 : t.d - 1);
};
const wdOf = (K, t) => K.week[(((weekIndex(K, t) + (K.weekShift || 0) + (t.wshift || 0)) % K.week.length) + K.week.length) % K.week.length];
// короткие названия дней недели (замечание автора 27.12.2026: «ну пн пт чт», а не первые две буквы). Обычные дни — принятые
// сокращения; свои — начало слова из трех букв, у похожих длиннее; «Первый день», «День Луны» — по слову, которым они отличаются
const WD = { понедельник: 'Пн', вторник: 'Вт', среда: 'Ср', четверг: 'Чт', пятница: 'Пт', суббота: 'Сб', воскресенье: 'Вс' };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function wdShorts(week) {
  const W = (week || []).map(w => String(w).trim()),
    split = W.map(w => w.split(/\s+/)),
    // слово, которое есть во всех названиях («день»), дни не различает
    common = W.length > 1 ? split[0].map(x => x.toLowerCase()).filter(x => split.every(p => p.some(q => q.toLowerCase() === x))) : [],
    key = split.map(p => p.filter(x => !common.includes(x.toLowerCase())).join(' ') || p.join(' ')),
    cut = (i, n) => WD[W[i].toLowerCase()] || (key[i].length <= n + 1 ? cap(key[i]) : cap(key[i].slice(0, n).trim()));
  return W.map((_, i) => {
    let n = 3;
    while (n < 9 && key.some((k, j) => k !== key[i] && cut(j, n) === cut(i, n))) n++;
    return cut(i, n);
  });
}
const wdShort = (K, w) => wdShorts(K.week)[K.week.indexOf(w)] || w;
// сдвиг времени на часы (можно дробные: 1/6 — 10 минут); минуты хранятся в t.min, у старых записей их нет (0)
function addHours(K, t, hrs) {
  const cur = (Number(t.h) || 0) * 60 + (Number(t.min) || 0),
    tot = cur + Math.round((Number(hrs) || 0) * 60),
    days = Math.floor(tot / 1440),
    rem = ((tot % 1440) + 1440) % 1440;
  let { y, m, d } = t;
  d += days;
  while (d > mdays(K, m, y)) {
    d -= mdays(K, m, y);
    m++;
    if (m >= K.months.length) {
      m = 0;
      y++;
    }
  }
  while (d < 1) {
    m--;
    if (m < 0) {
      m = K.months.length - 1;
      y--;
    }
    d += mdays(K, m, y);
  }
  const o = { ...t, y, m, d, h: Math.floor(rem / 60) };
  if (rem % 60) o.min = rem % 60;
  else delete o.min;
  return o;
}
// «08:05»; старое время без минут — «08:00»
const hm = t => `${String(Number(t.h) || 0).padStart(2, '0')}:${String(Number(t.min) || 0).padStart(2, '0')}`;
// час с долей: для света и темноты
const hourF = t => (Number(t.h) || 0) + (Number(t.min) || 0) / 60;
// фазы лун: 8 равных частей цикла; сдвиг (дней) подгоняет фазу под календарь
const PH = [
  'Новолуние',
  'Растущий серп',
  'Первая четверть',
  'Растущая луна',
  'Полнолуние',
  'Убывающая луна',
  'Последняя четверть',
  'Убывающий серп',
];
const phaseIx = (K, t, m) => {
  const c = Math.max(1, Number(m.cycle) || 1),
    p = (((dayIndex(K, t) + (Number(m.shift) || 0)) % c) + c) % c;
  return Math.floor((p / c) * 8 + 0.5) % 8;
};
const phase = (K, t, m) => PH[phaseIx(K, t, m)];
// день события (номер дня); ежегодное — в году t
const evDay = (K, t, ev) => {
  const y = ev.y || t.y;
  let n = daysBefore(K, y);
  for (let i = 0; i < ev.m; i++) n += mdays(K, i, y);
  return n + ev.d - 1;
};
// через сколько дней событие (ежегодное уже прошедшее — в следующем году); отрицательное — прошло
const evNext = (K, t, ev) => {
  let n = evDay(K, t, ev) - dayIndex(K, t);
  if (!ev.y && n < 0) n = evDay(K, { ...t, y: t.y + 1 }, ev) - dayIndex(K, t);
  return n;
};
// события на день (y, m, d)
const evOn = (K, list, y, m, d) => (list || []).filter(ev => ev.m === m && ev.d === d && (!ev.y || ev.y === y));
// луны времени (t.moons) или, пока их не задавали на листе, луны самого календаря (K.moons, например у Тамриэля)
const moonsOf = (K, t) => ((t && Array.isArray(t.moons) ? t.moons : K && K.moons) || []).filter(m => m && m.name);
// время года: последнее, чей начальный месяц уже наступил (до первого в году действует последнее в списке);
// общее для календаря листа и главной (campaign.js) и темноты стола (table-sky.js)
const seasonNow = t => {
  const L = [...((t && t.seasons) || [])].sort((a, b) => a.from - b.from);
  if (!L.length) return null;
  return [...L].reverse().find(s => s.from <= t.m) || L[L.length - 1];
};
export {
  mdays,
  daysBefore,
  dayIndex,
  fest,
  weekIndex,
  wdOf,
  addHours,
  wdShorts,
  wdShort,
  hm,
  hourF,
  PH,
  phaseIx,
  phase,
  evDay,
  evNext,
  evOn,
  moonsOf,
  seasonNow,
};
