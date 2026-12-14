import { HTM, esc } from './util.js';
import { MOVE, ROADS } from './mass-data.js';
import { M, save, fmt, rollVs, d6 } from './mass-calc.js';
// Массовый бой (GURPS Mass Combat): передвижение армий — скорость по мобильности и ТУ, дороги, ночь, гражданские,
// «нет безопасности», разведка, плохая погода в море, марш-бросок с бросками Администрации и потерями (с. 39–40, 69).
// VTT Workshop © Sardor Isakhodjaev

// скорость одного вида мобильности, миль в день; road: good | dirt | off
export function mobSpeed(tok, tl, road) {
  const m = MOVE[tok];
  if (!m) return null;
  const up = m.tl != null ? Math.max(0, (Number(tl) || 0) - m.tl) : 0;
  if (m.water != null) return { water: m.water + up * 40, coast: !!m.coast };
  const i = road === 'good' ? 0 : road === 'dirt' ? 1 : 2,
    base = m.land[i];
  // +25% за каждый ТУ сверх ТУ6 у механизированных и моторизованных (с. 39); у МВ — радиус боя ×2 за ТУ сверх ТУ6 (с. 40)
  return {
    land: m.radius ? base : base * (1 + 0.25 * up),
    radius: m.radius ? m.radius * Math.pow(2, Math.max(0, (Number(tl) || 0) - 6)) : 0,
  };
}
export const blankMove = () => ({
  road: 'good',
  night: false,
  nosec: false,
  unmapped: false,
  civ: false,
  fm: false,
  wx: false,
  wxLoss: 0,
  day: 0,
  loss: 0,
  log: [],
});
// скорость армии (с. 39–40): по самому медленному элементу; скоростные воздушные (СВ) в расчет не идут — они поддерживают
// армию в любом месте театра; элементы без хода (0) должны перевозиться. Наземные и водные считаются отдельно
export function armySpeed(A, mv) {
  const v = { ...blankMove(), ...(mv || {}) },
    land = [],
    water = [],
    carried = [],
    sv = [];
  let radius = 0;
  const hasRecon = (A.units || []).some(u => (Number(u.qty) || 0) > 0 && (u.cls || []).includes('Разв'));
  (A.units || []).forEach(u => {
    if (!((Number(u.qty) || 0) > 0)) return;
    const f = u.f || {},
      tl = Number(u.tlNow) || u.tl,
      toks = String(u.mob || '')
        .split(/[,/]/)
        .map(x => x.trim())
        .filter(Boolean);
    if (!toks.length || toks.every(t => t === '0')) return carried.push(u.n);
    if (toks.every(t => t === 'СВ' || t === '0')) return sv.push(u.n);
    let best = 0,
      bestW = null;
    toks.forEach(t => {
      const s = mobSpeed(t, tl, v.road);
      if (!s) return;
      if (s.water != null) {
        let w = s.water;
        // плохая погода в море: прибрежные не ходят, морские теряют 5d × 10 миль (не меньше 0); всепогодным не мешает (с. 40)
        if (v.wx && !f.allw) w = s.coast ? 0 : Math.max(0, w - (Number(v.wxLoss) || 0));
        bestW = Math.max(bestW || 0, w);
        return;
      }
      let l = s.land;
      // ночь на суше: по бездорожью вдвое медленнее без особенности «Ночной»; ночные существа — так же днем (с. 40)
      const dark = f.nightc ? !v.night : v.night;
      if (v.road === 'off' && dark && !f.night) l /= 2;
      if (s.radius) radius = Math.max(radius, s.radius);
      best = Math.max(best, l);
    });
    if (best) land.push({ n: u.n, s: best });
    else if (bestW != null) water.push({ n: u.n, s: bestW });
  });
  const slow = L => L.reduce((a, x) => (!a || x.s < a.s ? x : a), null);
  let l = slow(land),
    w = slow(water);
  const mul = { land: 1, water: 1 },
    why = [];
  if (l) {
    if (v.fm) {
      mul.land *= 1.5;
      why.push('марш-бросок ×1,5');
    }
    if (v.nosec) {
      mul.land *= 2;
      why.push('нет безопасности ×2 (−5 к разведке)');
    }
    if (v.unmapped && !hasRecon) {
      mul.land *= 0.5;
      why.push('нет разведки на плохо изученной местности ×0,5');
    }
  }
  if (v.civ) {
    mul.land *= 0.5;
    mul.water *= 0.5;
    why.push('гражданские ×0,5');
  }
  return {
    land: l ? l.s * mul.land : 0,
    landBy: l ? l.n : '',
    water: w ? w.s * mul.water : 0,
    waterBy: w ? w.n : '',
    radius,
    carried,
    sv,
    hasRecon,
    why,
  };
}
// день марш-броска (с. 40): бросок Администрации интенданта, в первый день +3, дальше на 1 меньше за каждый день;
// провал — 5% потерь, критический провал — 10%, у сопровождаемых гражданских — вдвое больше
export function marchDay(A, adm) {
  const v = (A.move = { ...blankMove(), ...(A.move || {}) });
  v.day = (Number(v.day) || 0) + 1;
  const mod = 3 - (v.day - 1),
    R = rollVs((Number(adm) || 0) + mod),
    lost = R.cf ? 10 : R.ok ? 0 : 5;
  v.loss = Math.min(100, (Number(v.loss) || 0) + lost);
  const line = `День ${v.day}: Администрация ${R.sk} (${mod >= 0 ? '+' : ''}${mod}), бросок ${R.r} — ${
    R.ok ? 'успех, потерь нет' : (R.cf ? 'критический провал' : 'провал') + `: потери ${lost}%${v.civ ? `, гражданские ${lost * 2}%` : ''}`
  }.`;
  v.log = [line, ...(v.log || [])].slice(0, 8);
  return { R, lost, line };
}
export function moveHTML(A, adm) {
  const v = { ...blankMove(), ...(A.move || {}) },
    s = armySpeed(A, v),
    ck = (k, t, title = '') =>
      `<label class="chk small"${title ? ` data-tip="${esc(title)}"` : ''}><input type="checkbox" data-mvc="${A.id}|${k}"${v[k] ? ' checked' : ''}><span>${t}</span></label>`;
  const sumTxt =
    [s.land ? `по суше ${fmt(s.land)} миль в день` : '', s.water ? `по воде ${fmt(s.water)}` : ''].filter(Boolean).join(', ') ||
    'скорость не задана';
  return HTM`<details class="ms-logi ms-move"${A.moveOpen ? ' open' : ''} data-mvopen="${A.id}"><summary>Передвижение · ${sumTxt}${v.day ? ` · марш-бросок, день ${v.day}` : ''}</summary>
    <div class="row gap ms-f"><label class="f">Путь<select data-mv="${A.id}|road">${Object.entries(ROADS)
      .map(([k, n]) => `<option value="${k}"${v.road === k ? ' selected' : ''}>${n}</option>`)
      .join('')}</select></label>\
    ${ck('fm', 'Марш-бросок (×1,5)')}${ck('night', 'Ночь')}${ck('nosec', 'Нет безопасности (×2)', 'Колонна без разведчиков и лагерей: скорость ×2, но −5 в состязании разведки при встрече с врагом (с. 40)')}\
    ${ck('unmapped', 'Плохо изученная местность', 'Армия без элементов разведки идет по такой местности вдвое медленнее (с. 40)')}${ck('civ', 'С гражданскими (×0,5)')}\
    ${ck('wx', 'Плохая погода в море')}${
      v.wx
        ? HTM`<label class="f">−миль у морских (5d×10)<input type="number" min="0" data-mv="${A.id}|wxLoss" value="${v.wxLoss || 0}" style="width:5rem">\
          </label><button type="button" class="btn ghost sm" data-mvwx="${A.id}">Бросить 5d×10</button>`
        : ''
    }</div>
    <p class="small">${s.land ? HTM`По суше: <b>${fmt(s.land)} миль в день</b> (самый медленный — ${esc(s.landBy)})` : 'Наземных элементов с ходом нет'}${
      s.water ? HTM` · по воде: <b>${fmt(s.water)} миль в день</b> (${esc(s.waterBy)})` : ''
    }${s.why.length ? ` · ${s.why.join(', ')}` : ''}.${s.radius ? ` Медленные воздушные вступают в бой в радиусе ${fmt(s.radius)} миль.` : ''}${
      s.sv.length ? ` Скоростные воздушные (${esc(s.sv.join(', '))}) поддерживают армию в любом месте театра.` : ''
    }${s.carried.length ? ` Без своего хода, их нужно везти: ${esc(s.carried.join(', '))}.` : ''}</p>
    <div class="row gap ms-f"><button type="button" class="btn ghost sm" data-mvday="${A.id}" data-tip="Бросок Администрации интенданта (${adm}): в первый день +3, потом на 1 меньше за каждый день">День марш-броска</button>\
    <button type="button" class="btn ghost sm" data-mvstop="${A.id}" data-tip="Обычная скорость или стоянка снимают накопленный штраф">Обычный ход или стоянка</button>${
      v.loss ? HTM`<button type="button" class="btn ghost sm" data-mvloss="${A.id}">Применить потери марша (${v.loss}%)</button>` : ''
    }</div>${(v.log || []).length ? `<p class="small muted">${v.log.map(esc).join('<br>')}</p>` : ''}
    <p class="small muted">Скорости — с. 39–40 и таблица с. 69: пешие 20 миль в день по дорогам и 10 без дорог, ездовые 30 и 15, механизированные 80 и 60, \
    моторизованные 120 по хорошей дороге, 60 по грунтовой и 20 без дорог (у этих двух +25% за каждый ТУ сверх ТУ6), морские и прибрежные 160 (+40 за ТУ сверх ТУ3). \
    Перевозимые элементы идут со скоростью транспорта. Ландшафт, погоду и дороги из Basic Set (с. B351) учитывай выбором пути.</p></details>`;
}
// обработчики раздела (true — событие обработано)
export function moveClick(ds, A, adm) {
  if (ds.mvday) {
    const r = marchDay(A, adm);
    A.moveOpen = true;
    save();
    M.draw();
    return r;
  }
  if (ds.mvstop) {
    A.move = { ...blankMove(), ...(A.move || {}), day: 0, fm: false };
    save();
    M.draw();
    return true;
  }
  if (ds.mvwx) {
    let s = 0;
    for (let i = 0; i < 5; i++) s += d6();
    A.move = { ...blankMove(), ...(A.move || {}), wxLoss: s * 10 };
    A.moveOpen = true;
    save();
    M.draw();
    return true;
  }
  return false;
}
export function moveChange(t, ds, A) {
  const v = (A.move = { ...blankMove(), ...(A.move || {}) });
  if (ds.mv) {
    const k = ds.mv.split('|')[1];
    v[k] = k === 'road' ? t.value : Number(t.value) || 0;
  } else if (ds.mvc) v[ds.mvc.split('|')[1]] = t.checked;
  else return false;
  A.moveOpen = true;
  save();
  M.draw();
  return true;
}
