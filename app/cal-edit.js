import { G$ } from './reg.js';
import { HTM, esc, toast } from './util.js';
import { Campaign } from './campaign.js';
// Конструктор календаря кампании: месяцы и их длина, праздничные дни вне месяцев, дни недели, високосный день, эра.
// Календарь хранится в книге кампании (B.cal) и главнее календаря системы: его видят лист, главная и стол.
// Готовые календари: григорианский; Тамриэль — из данных FoM2; Харптос и Абсаломский счет — по справочникам лора проекта
// (lore/dnd.json «Календарь Харптоса», lore/pf.json «Время и календарь»).
// Луны календаря (K.moons: название, цикл в днях, сдвиг в днях) видны на листе и в окне календаря стола, пока на листе
// не задали свои. У Тамриэля — Массер и Секунда: цикл 24 дня (8 фаз по 3 дня); полнолуние Массера начинается 17 Последнего
// зерна 201 года 4Э, у Секунды на день раньше (Skyrim Lunar Calendar by LeftoverPat, по игре Skyrim). Сдвиги подобраны под
// счет дней календаря FoM2 (cal-calc.js, phase): 17 Последнего зерна 201 — первый день полной фазы Массера.
// VTT Workshop © Sardor Isakhodjaev
const TES_MOONS = [
  { name: 'Массер', cycle: 24, shift: 7 },
  { name: 'Секунда', cycle: 24, shift: 8 },
];
const HARPTOS = {
  name: 'Календарь Харптоса (Фаэрун)',
  era: 'DR',
  months: [
    ['Хаммер', 30],
    ['Середина зимы', 1, 1],
    ['Альтуриак', 30],
    ['Чес', 30],
    ['Тарсак', 30],
    ['Зеленая трава', 1, 1],
    ['Миртул', 30],
    ['Киторн', 30],
    ['Флеймрул', 30],
    ['Середина лета', 1, 1],
    ['Встреча щитов', 0, 1],
    ['Элеазиас', 30],
    ['Элейнт', 30],
    ['Праздник урожая', 1, 1],
    ['Марпенот', 30],
    ['Уктар', 30],
    ['Праздник Луны', 1, 1],
    ['Найтал', 30],
  ],
  // декада: дни по номеру
  week: [
    '1-й день декады',
    '2-й день декады',
    '3-й день декады',
    '4-й день декады',
    '5-й день декады',
    '6-й день декады',
    '7-й день декады',
    '8-й день декады',
    '9-й день декады',
    '10-й день декады',
  ],
  leap: { m: 10, every: 4, d: 1 },
  start: { y: 1, m: 0, d: 1, h: 8 },
};
const GOLARION = {
  name: 'Абсаломский счет (Голарион)',
  era: 'AR',
  // длины месяцев — как у григорианского (в справочнике: 12 месяцев, 365 дней, лишний день в високосный год — в калистриле)
  months: [
    ['абадиуса', 31],
    ['калистрила', 28],
    ['фараста', 31],
    ['гозрана', 30],
    ['деснуса', 31],
    ['саренита', 30],
    ['эрастуса', 31],
    ['ародуса', 31],
    ['ровы', 30],
    ['ламашана', 31],
    ['нета', 30],
    ['кутоны', 31],
  ],
  week: ['Moonday', 'Toilday', 'Wealday', 'Oathday', 'Fireday', 'Starday', 'Sunday'],
  leap: { m: 1, every: 4, d: 1 },
  start: { y: 4725, m: 0, d: 1, h: 8 },
};
async function presets() {
  const L = [['greg', 'Григорианский', { ...Campaign.GREG, name: 'Григорианский' }]];
  try {
    const S = await api.sysGet('fom2');
    if (S && S.calendar) L.push(['tes', 'Тамриэль (FoM2)', { ...S.calendar, name: 'Тамриэль', moons: TES_MOONS }]);
  } catch {
    /* системы FoM2 нет — без Тамриэля */
  }
  L.push(['harptos', HARPTOS.name, HARPTOS], ['golarion', GOLARION.name, GOLARION]);
  return L;
}
const monthsText = K => K.months.map(m => `${m[2] ? '* ' : ''}${m[0]} | ${m[1]}`).join('\n');
const moonsText = K => (K.moons || []).map(m => `${m.name} | ${m.cycle} | ${m.shift || 0}`).join('\n');
function parse(box) {
  const v = k => box.querySelector(`[data-ce="${k}"]`).value,
    months = v('months')
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(l => {
        const fest = /^\*/.test(l),
          [n, d] = l.replace(/^\*\s*/, '').split('|');
        const r = [
          String(n || '')
            .trim()
            .slice(0, 40) || 'Месяц',
          Math.max(0, Math.min(400, Math.round(Number(d) || 0))),
        ];
        if (fest) r.push(1);
        return r;
      }),
    week = v('week')
      .split('\n')
      .map(l => l.trim().slice(0, 40))
      .filter(Boolean),
    moons = v('moons')
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(l => {
        const [n, c, sh] = l.split('|');
        return {
          name: String(n || '')
            .trim()
            .slice(0, 40),
          cycle: Math.max(1, Math.min(1000, Math.round(Number(c) || 0))),
          shift: Math.round(Number(sh) || 0),
        };
      })
      .filter(m => m.name && m.cycle > 1),
    lm = Number(v('leapm')),
    ev = Math.round(Number(v('leape')) || 0);
  if (!months.length || !months.some(m => m[1] > 0)) return { err: 'Нужен хотя бы один месяц с днями' };
  if (!week.length) return { err: 'Нужен хотя бы один день недели' };
  const K = {
    name: v('name').trim().slice(0, 60),
    era: v('era').trim().slice(0, 12),
    months,
    week,
    weekShift: 0,
    start: { y: Math.round(Number(v('y')) || 1), m: 0, d: 1, h: 8 },
  };
  if (moons.length) K.moons = moons;
  if (lm >= 0 && ev > 0 && months[lm]) K.leap = { m: lm, every: ev, d: Math.max(1, Math.round(Number(v('leapd')) || 1)) };
  return { K };
}
function form(K, P) {
  return HTM`<h2>Календарь кампании</h2>
    <div class="row gap wrap"><label class="f">Взять за основу<select data-ce="pre"><option value="">—</option>${P.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label></div>
    <div class="grid2"><label class="f">Название<input data-ce="name" value="${esc(K.name || '')}" placeholder="например, Календарь Харптоса"></label><label class="f" title="Пишется после числа года: «1491 DR»">Эра<input data-ce="era" value="${esc(K.era || '')}" placeholder="DR, AR, 3Э…"></label></div>
    <div class="grid2"><label class="f">Месяцы: «название | дней», по строке<textarea data-ce="months" rows="10">${esc(monthsText(K))}</textarea><small class="muted">Звездочка в начале — праздник вне месяцев (пишется без числа).</small></label>
    <label class="f">Дни недели, по строке<textarea data-ce="week" rows="10">${esc(K.week.join('\n'))}</textarea></label></div>
    <div class="row gap wrap"><label class="f">Високосный день в<select data-ce="leapm"><option value="-1">нет</option>${K.months
      .map((m, i) => `<option value="${i}"${K.leap && K.leap.m === i ? ' selected' : ''}>${esc(m[0])}</option>`)
      .join(
        ''
      )}</select></label><label class="f">каждые, лет<input type="number" min="0" data-ce="leape" value="${K.leap ? K.leap.every : ''}" style="width:5rem"></label><label class="f">дней<input type="number" min="1" data-ce="leapd" value="${K.leap ? K.leap.d || 1 : 1}" style="width:4rem"></label><label class="f">Год начала<input type="number" data-ce="y" value="${(K.start || {}).y || 1}" style="width:6rem"></label></div>
    <label class="f">Луны: «название | цикл, дней | сдвиг, дней», по строке<textarea data-ce="moons" rows="3" placeholder="Массер | 24 | 7">${esc(moonsText(K))}</textarea><small class="muted">Сдвиг подгоняет фазу под счет дней календаря. Луны, заданные на листе персонажа, главнее.</small></label>
    <p class="small muted" data-ce-sum></p>
    <div class="row gap"><button type="button" class="btn" data-ce-save="1">Сохранить</button><button type="button" class="btn ghost" data-ce-reset="1" title="Вернуть календарь системы кампании">Календарь системы</button></div>`;
}
async function open(campId) {
  const B = campId && G$.Lore && G$.Lore.book(campId);
  if (!B) return toast('Сначала выбери кампанию', 'bad');
  const S = B.sys ? await api.sysGet(B.sys).catch(() => null) : null,
    K0 = Campaign.calendarOf(S, campId),
    P = await presets();
  const box = G$.Rules.modal(form(K0, P), 'wide cal-ed');
  const sum = () => {
    const r = parse(box),
      el = box.querySelector('[data-ce-sum]');
    if (r.err) return (el.textContent = r.err);
    const days = r.K.months.reduce((a, m) => a + m[1], 0);
    el.textContent = `В году ${days} дней${r.K.leap ? `, в високосный — ${days + r.K.leap.d}` : ''}; месяцев ${r.K.months.filter(m => !m[2]).length}, праздников вне месяцев ${r.K.months.filter(m => m[2]).length}; в неделе ${r.K.week.length} дней${r.K.moons ? `; лун ${r.K.moons.length}` : ''}.`;
  };
  sum();
  box.addEventListener('input', sum);
  box.addEventListener('change', e => {
    if (e.target.dataset.ce !== 'pre' || !e.target.value) return;
    const p = P.find(x => x[0] === e.target.value);
    if (!p) return;
    box.innerHTML = form(p[2], P);
    sum();
  });
  box.addEventListener('click', e => {
    if (e.target.closest('[data-ce-save]')) {
      const r = parse(box);
      if (r.err) return toast(r.err, 'bad');
      B.cal = r.K;
      G$.Lore.persist();
      toast('Календарь кампании сохранен. Открытые листы покажут его после перезагрузки листа');
      return G$.Rules.close();
    }
    if (e.target.closest('[data-ce-reset]')) {
      delete B.cal;
      G$.Lore.persist();
      toast('Кампания снова считает дни по календарю системы');
      return G$.Rules.close();
    }
  });
}
const CalEdit = { open, presets, HARPTOS, GOLARION };
export { CalEdit };
