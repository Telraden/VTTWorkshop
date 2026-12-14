import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, esc, icon, numRu, toast } from './util.js';
import { Campaign } from './campaign.js';
import { TRAVEL } from './travel-rules.js';
// Стол: путешествие партии по карте мира (по мотивам Pathfinder: Kingmaker и Wrath of the Righteous).
// У токена партии: состав (персонажи кампании), маршрут из точек, темп и активности по правилам системы кампании.
// «В путь» — время идет (часов игры в секунду — на выбор), токен сам идет по маршруту, календарь кампании сдвигается
// на прошедшие часы. Останавливается: по кнопке «Стоп» (вкинуть встречу), в конце маршрута, в конце дневного перехода.
// Скорости и активности — только из правил систем (travel-rules.js, со ссылками на открытые тексты); где их нет — скорость задает ведущий.
// Данные: t.tv = { members, route: [[x, y]…], pace, mph, acts: { id персонажа: активность }, rate, dayMax, dayH, on };
// масштаб сцены: sc.tvMi — сколько миль (или км, sc.tvUnit) в одной клетке.
// Транспорт на отрезке (0.047, по разбору vvd.world): точка маршрута [x, y, вид] — вид транспорта отрезка до нее
// ('' — как партия, иначе MODES); скорость и часы в день у транспорта задает ведущий (t.tv.tr = { вид: { mph, h } }):
// в правилах систем скоростей транспорта нет. План пути (plan): ночевки на маршруте, прибытие «день N, часть суток».
// VTT Workshop © Sardor Isakhodjaev.
const KM = 1.609344; // миль в километре — перевод единиц, не правило игры
// виды транспорта отрезка: id, подпись; '' — партия идет сама (скорость по правилам системы)
const MODES = [
  ['', 'Как партия'],
  ['horse', 'Верхом'],
  ['cart', 'Повозка'],
  ['ship', 'Корабль'],
  ['other', 'Другое'],
];
const modeRu = m => (MODES.find(x => x[0] === (m || '')) || MODES[0])[1];
// часть суток по часу: как в прогнозе «день 6, после полудня»
const partOf = h => (h < 5 ? 'ночью' : h < 12 ? 'утром' : h < 17 ? 'после полудня' : h < 22 ? 'вечером' : 'ночью');
function makeTravel(T) {
  const tv = t => (t.tv = t.tv || { members: [], route: [], pace: '', mph: 3, acts: {}, rate: 1, dayMax: 0, dayH: 0, on: false });
  // система путешествия: система кампании сцены, иначе первого члена партии
  const engOf = t => {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      sysId =
        (B && B.sys) ||
        (
          tv(t)
            .members.map(id => TS.chars[id])
            .find(Boolean) || {}
        ).system ||
        TS.sc.csys,
      S = sysId && G$.Sys && G$.Sys.now(sysId);
    return (S && S.engine) || sysId || '';
  };
  const rulesOf = t => TRAVEL[engOf(t)] || TRAVEL.manual;
  const dayMaxAuto = t => {
    const p = speed(t).pace;
    return p && p.day ? p.day / p.mph : rulesOf(t).hours || 8;
  };
  // часов в пути за день: свое число ведущего, иначе дневная норма темпа (миль за день / миль в час), иначе норма системы
  const dayMax = t => {
    const v = tv(t);
    return Number(v.dayMax) || dayMaxAuto(t);
  };
  // транспорт отрезка: скорость (миль в час) и часов в пути за день; '' — партия сама
  const trOf = (t, m) => (tv(t).tr || {})[m] || {};
  const legMph = (t, m) => (m ? Number(trOf(t, m).mph) || 0 : speed(t).mph);
  const legDay = (t, m) => (m && Number(trOf(t, m).h)) || dayMax(t);
  // план оставшегося пути: где ночевки, сколько часов с привалами, когда прибытие. h0 — час календаря сейчас
  // (нет календаря — 8 утра). Привал — до 7 утра, как кнопка «Привал до утра»; трудная местность не учитывается
  function plan(t, h0 = TS.tvHour ?? 8) {
    const v = tv(t),
      c = T.cell(),
      mi1 = cellMi(),
      out = { nights: [], hours: 0, move: 0, bad: '' };
    if (!v.route.length || !mi1) return out;
    let [x, y] = T.tc(t),
      dayH = Number(v.dayH) || 0,
      el = 0;
    for (const [a, b, m] of v.route) {
      const mph = legMph(t, m || ''),
        cap = legDay(t, m || '');
      if (!mph) {
        out.bad = m || 'party';
        break;
      }
      let left = (Math.hypot(a - x, b - y) / c) * mi1;
      for (let guard = 0; left > 1e-9 && guard < 400; guard++) {
        const room = cap - dayH;
        if (room <= 1e-9) {
          // круглые сутки в пути (корабль со сменой команды): без ночевки
          if (cap >= 24) {
            dayH = 0;
            continue;
          }
          const clock = (((h0 + el) % 24) + 24) % 24;
          out.nights.push([x, y]);
          el += clock < 7 ? 7 - clock : 24 - clock + 7;
          dayH = 0;
          continue;
        }
        const h = Math.min(room, left / mph),
          f = Math.min(1, (h * mph) / left);
        x += (a - x) * f;
        y += (b - y) * f;
        left -= h * mph;
        dayH += h;
        el += h;
        out.move += h;
      }
      x = a;
      y = b;
    }
    out.hours = el;
    out.day = Math.floor((h0 + el) / 24) + 1;
    out.hour = (((h0 + el) % 24) + 24) % 24;
    return out;
  }
  // предельный темп по местности (D&D: таблица Travel Terrain, хорошая дорога — на ступень выше)
  const STEP = ['slow', 'normal', 'fast'];
  function paceCap(R, v) {
    const tr = R.terrains && R.terrains.find(x => x.id === (v.terr || ''));
    if (!tr || !tr.id) return null;
    return STEP[Math.min(2, STEP.indexOf(tr.max) + (R.road && v.road ? 1 : 0))];
  }
  // скорость одного персонажа по правилам его системы (футы для PF2e, ярды/ход Move для GURPS)
  function memberSpeed(R, ch) {
    if (!ch || !R.speedOf) return null;
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    try {
      return E ? R.speedOf(E, S, ch.data) : null;
    } catch (e) {
      return null;
    }
  }
  // скорость партии в милях в час и откуда она взялась
  function speed(t) {
    const R = rulesOf(t),
      v = tv(t),
      M = v.members.map(id => TS.chars[id]).filter(Boolean);
    if (R.manual) return { mph: Number(v.mph) || 0, why: 'скорость задает ведущий' };
    if (R.paces) {
      let p = R.paces.find(x => x.id === v.pace) || R.paces.find(x => x.def) || R.paces[0];
      const cap = paceCap(R, v);
      if (cap && STEP.indexOf(p.id) > STEP.indexOf(cap)) {
        const q = R.paces.find(x => x.id === cap) || p;
        return { mph: q.mph, why: `темп «${q.ru}»: местность не дает идти быстрее (выбран «${p.ru}»)`, pace: q };
      }
      return { mph: p.mph, why: `темп «${p.ru}»`, pace: p };
    }
    // по самому медленному: партия идет вместе
    const L = M.map(ch => ({ ch, s: memberSpeed(R, ch), a: R.acts && R.acts.find(a => a.id === (v.acts || {})[ch.id]) })).filter(
      x => x.s != null
    );
    if (!L.length) return { mph: 0, why: 'нужен хотя бы один персонаж в партии' };
    const slow = L.reduce((m, x) => {
      const mph = R.toMph(x.s) * (x.a && x.a.mul != null ? x.a.mul : 1);
      return !m || mph < m.mph ? { mph, x } : m;
    }, null);
    const k = R.mulOf ? R.mulOf(v) : 1;
    return {
      mph: slow.mph * k,
      why: `по самому медленному: ${slow.x.ch.name} (${R.speedText(slow.x.s)})${slow.x.a && slow.x.a.mul != null && slow.x.a.mul !== 1 ? ', ' + slow.x.a.ru : ''}${
        k !== 1 ? `; условия пути ×${numRu(k)}` : ''
      }`,
    };
  }
  // трудная местность под токеном замедляет (множитель из правил системы)
  const roughMul = (t, R) => {
    if (!R.rough) return 1;
    const [x, y] = T.tc(t);
    const D = (TS.sc.drawings || []).filter(d => (d.rough || d.rough2) && d.type !== 'text' && T.inShape(d, x, y));
    if (!D.length) return 1;
    // очень трудная местность (если правила ее различают) берет верх над обычной трудной
    return R.rough2 && D.some(d => d.rough2) ? R.rough2 : R.rough;
  };
  const cellMi = () => {
    const v = Number(TS.sc.tvMi) || 0;
    return TS.sc.tvUnit === 'km' ? v / KM : v;
  };
  const unitRu = () => (TS.sc.tvUnit === 'km' ? 'км' : 'миль');
  const toUnit = mi => (TS.sc.tvUnit === 'km' ? mi * KM : mi);
  // длина маршрута от токена в милях
  function routeMi(t) {
    const c = T.cell(),
      v = tv(t);
    let [x, y] = T.tc(t),
      px = 0;
    for (const [a, b] of v.route) {
      px += Math.hypot(a - x, b - y);
      x = a;
      y = b;
    }
    return (px / c) * cellMi();
  }
  // ---------- календарь кампании ----------
  let calQ = Promise.resolve();
  const calK = async () => {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      S = B && B.sys ? await api.sysGet(B.sys).catch(() => null) : null;
    return Campaign.calendarOf(S, TS.store.camp);
  };
  // Ключи общего календаря: лист персонажа читает cal:<campId>, а у старых персонажей без campId — cal:<имя кампании>
  // (app.js, calKeyOf). Стол пишет в оба (как дата кампании на главной), читает самый свежий.
  const book = () => TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp);
  const calKeys = () => {
    const id = TS.store.camp,
      B = book();
    return id ? [...new Set(['cal:' + id, B && B.name ? 'cal:' + B.name : ''].filter(Boolean))] : [];
  };
  const newer = (a, b) => (!a ? b : !b ? a : (b.stamp || 0) > (a.stamp || 0) ? b : a);
  async function readCal() {
    let t = null;
    for (const k of calKeys()) t = newer(t, await api.kvGet(k, null));
    return t;
  }
  // общей записи еще нет: время берется у персонажей кампании (самый свежий календарь листа), а не с начала календаря системы —
  // иначе свежая отметка записи перекрыла бы дату, до которой персонажи уже дошли
  async function firstCal(K) {
    const id = TS.store.camp,
      B = book(),
      L = ((await api.charList().catch(() => [])) || []).filter(c => c.campId === id || (B && !c.campId && c.campaign === B.name));
    let best = null;
    for (const c of L) {
      const f = TS.chars[c.id] || (await api.charLoad(c.id).catch(() => null));
      if (f && f.calendar && f.calShared !== false && (!best || (f.calendar.stamp || 0) > (best.stamp || 0))) best = f.calendar;
    }
    return best ? JSON.parse(JSON.stringify(best)) : { ...K.start, h: (K.start && K.start.h) ?? 8, log: [] };
  }
  async function writeCal(K, t1) {
    t1.stamp = Date.now();
    for (const k of calKeys()) await api.kvSet(k, t1);
    TS.tvDate = Campaign.dateAt(K, t1);
    TS.tvHour = Number(t1.h ?? 8);
    TS.tvT0 = t1;
    TS.tvK = K;
    if (G$.Table && T.syncSun) T.syncSun();
  }
  // шаг очереди записей календаря: сбой одного шага не останавливает очередь; вызвавший получает промис своего шага
  const calStep = fn => {
    const p = calQ.then(fn);
    calQ = p.catch(e => {
      console.error(e);
      toast('Календарь не записан', 'bad');
    });
    return p;
  };
  // сдвинуть время кампании на целые часы (записи идут по очереди, чтобы не потерять ни одной)
  const addHours = hrs =>
    calStep(async () => {
      if (!TS.store.camp || !hrs) return;
      const K = await calK(),
        t0 = (await readCal()) || (await firstCal(K));
      const t1 = Campaign.plusHours(K, t0, hrs),
        nm = hrs > 0 ? Campaign.monthsBetween(K, t0, t1) : 0;
      await writeCal(K, t1);
      // начался новый месяц: стоимость жизни (gurps-living.js)
      if (nm > 0) bus.emit('monthPass', { n: nm, src: 'travel' });
    });
  // правка календаря кампании (события, луны; «Вернуть» окна календаря, table-cal.js) — в той же очереди записей
  const calEdit = fn =>
    calStep(async () => {
      if (!TS.store.camp) return;
      const K = await calK(),
        t = (await readCal()) || (await firstCal(K));
      fn(t, K);
      await writeCal(K, t);
    });
  const readDate = async () => {
    if (!TS.store.camp) return (TS.tvDate = '');
    const K = await calK(),
      t0 = await readCal();
    TS.tvDate = t0 ? Campaign.dateAt(K, t0) : '';
    TS.tvHour = t0 ? Number(t0.h ?? 8) : null;
    TS.tvT0 = t0 || null;
    TS.tvK = K;
  };
  // ---------- движение ----------
  let timer = 0,
    lastSave = 0;
  function moveBy(t, px) {
    const v = tv(t),
      c = T.cell(),
      half = ((Number(t.size) || 1) * c) / 2;
    let [x, y] = T.tc(t);
    while (px > 0 && v.route.length) {
      const [a, b] = v.route[0],
        d = Math.hypot(a - x, b - y);
      if (d <= px) {
        x = a;
        y = b;
        px -= d;
        v.route.shift();
      } else {
        x += ((a - x) / d) * px;
        y += ((b - y) / d) * px;
        px = 0;
      }
    }
    t.x = x - half;
    t.y = y - half;
  }
  function stop(t, why) {
    tv(t).on = false;
    if (!TS.sc.tokens.some(q => q.party && q.tv && q.tv.on)) {
      clearInterval(timer);
      timer = 0;
    }
    T.save(true);
    T.panel();
    T.draw();
    if (why) toast(why);
  }
  // пауза у всех партий (ушли со стола, сменили сцену): иначе флаг «в пути» остался бы, а токен стоял
  const pauseAll = () => {
    let n = 0;
    for (const s of TS.store.scenes || []) for (const t of s.tokens || []) if (t.party && t.tv && t.tv.on) ((t.tv.on = false), n++);
    return n;
  };
  function tick() {
    const here = TS.root && TS.root.isConnected && !TS.player && TS.sc;
    if (!here || !TS.sc.tokens.some(q => q.party && q.tv && q.tv.on)) {
      clearInterval(timer);
      timer = 0;
      if (TS.store && pauseAll()) {
        T.save(true);
        if (here) T.panel();
      }
      return;
    }
    for (const t of TS.sc.tokens) {
      const v = t.party && t.tv;
      if (!v || !v.on) continue;
      if (!v.route.length) return stop(t, 'Партия на месте: маршрут пройден');
      const R = rulesOf(t),
        sp = speed(t),
        md = v.route[0][2] || '',
        mph = legMph(t, md),
        left = legDay(t, md) - (Number(v.dayH) || 0);
      // круглые сутки в пути: новый счет часов без привала
      if (left <= 0 && legDay(t, md) >= 24) {
        v.dayH = 0;
        continue;
      }
      if (left <= 0) return stop(t, 'Дневной переход окончен — привал. «Привал до утра» сдвинет время до утра');
      if (!mph || !cellMi())
        return stop(
          t,
          !cellMi()
            ? 'Задай масштаб карты: сколько миль в клетке'
            : md
              ? `Задай скорость транспорта «${modeRu(md)}»`
              : 'Скорость партии не задана'
        );
      // корабль идет по воде: трудная местность суши его не замедляет
      const hrs = Math.min(left, 0.1 * (Number(v.rate) || 1)),
        mi = mph * (md === 'ship' ? 1 : roughMul(t, R)) * hrs;
      moveBy(t, (mi / cellMi()) * T.cell());
      const was = Number(v.dayH) || 0;
      v.dayH = was + hrs;
      // случайные встречи в пути (travel-supply.js): раз в N часов бросок по таблице, при встрече токен останавливается
      if (G$.TravelSupply) G$.TravelSupply.step(t, hrs, why => stop(t, why));
      // часы сверх нормы системы (если ведущий разрешил идти дольше): напоминание о последствиях по правилам
      const from = R.extraFrom ? R.extraFrom(sp.pace) : R.hours;
      if (R.extra && from && v.dayH > from) {
        const n = Math.ceil(v.dayH - from - 1e-9);
        if (n > Math.ceil(Math.max(0, was - from) - 1e-9)) toast(R.extra(n, from));
      }
      v.carry = (Number(v.carry) || 0) + hrs;
      const whole = Math.floor(v.carry + 1e-9);
      if (whole >= 1) {
        v.carry -= whole;
        addHours(whole).catch(() => {});
      }
      TS.dirtyVis = true;
      T.draw();
      T.push();
      if (Date.now() - lastSave > 1500) {
        lastSave = Date.now();
        // кадры пути не пишутся в историю отмены; панель не пересобирается (выбор в ее списках и фокус сохраняются) —
        // меняются только строки «осталось» и «время»
        T.save(false, true);
        paint(t);
      }
    }
  }
  function go(t) {
    const v = tv(t);
    if (!v.route.length) return toast('Сначала проложи маршрут: «Проложить маршрут» и щелчки по карте', 'bad');
    if (!cellMi()) return toast('Задай масштаб карты: сколько миль в одной клетке', 'bad');
    const md = v.route[0][2] || '';
    if (!legMph(t, md)) return toast(md ? `Задай скорость транспорта «${modeRu(md)}»` : 'Скорость партии не задана', 'bad');
    v.on = true;
    if (!timer) timer = setInterval(tick, 100);
    T.panel();
  }
  // привал до утра: время до 7:00 следующего утра, дневной переход начинается заново (как «До утра» в календаре)
  // Час читается внутри шага очереди (после всех еще не записанных сдвигов), остаток часов обнуляется до ожидания,
  // повторный щелчок, пока привал пишется, ничего не делает — иначе прибавилось бы два дня.
  const camping = new Set();
  async function camp(t) {
    const v = tv(t);
    if (camping.has(t.id)) return;
    camping.add(t.id);
    v.on = false;
    const carry = Math.round(v.carry || 0);
    v.carry = 0;
    try {
      let restH = 0;
      if (TS.store.camp)
        await calStep(async () => {
          const K = await calK(),
            t0 = Campaign.plusHours(K, (await readCal()) || (await firstCal(K)), carry),
            h = Number(t0.h ?? 8);
          restH = h < 7 ? 7 - h : 24 - h + 7;
          const t1 = Campaign.plusHours(K, t0, restH),
            nm = Campaign.monthsBetween(K, t0, t1);
          await writeCal(K, t1);
          if (nm > 0) bus.emit('monthPass', { n: nm, src: 'camp' });
        });
      // привал — время отдыха: предложить восстановление (rest.js)
      if (restH > 0) bus.emit('timePass', { min: restH * 60, src: 'camp' });
      v.dayH = 0;
      toast('Привал: утро, можно идти дальше');
    } catch (e) {
      // сообщение уже показала очередь календаря; дневной переход не сбрасывается
    } finally {
      camping.delete(t.id);
      T.save(true);
      T.panel();
    }
  }
  // ---------- маршрут на карте ----------
  // режим прокладки: щелчки ставят точки, Enter, Esc или правая кнопка — закончить
  function down(e, x, y) {
    const t = TS.tvRoute && TS.sc.tokens.find(q => q.id === TS.tvRoute);
    if (!t) return false;
    if (e.button === 2) {
      endRoute();
      return true;
    }
    if (e.button !== 0) return false;
    tv(t).route.push(TS.tvMode ? [x, y, TS.tvMode] : [x, y]);
    T.save();
    T.panel();
    T.draw();
    return true;
  }
  function endRoute() {
    if (!TS.tvRoute) return;
    TS.tvRoute = null;
    T.panel();
    T.draw();
  }
  function key(e) {
    if (!TS.tvRoute) return false;
    const t = TS.sc && TS.sc.tokens.find(q => q.id === TS.tvRoute);
    // токена уже нет (убран, другая сцена): режим прокладки снимается, клавиша идет дальше
    if (!t) {
      TS.tvRoute = null;
      return false;
    }
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      endRoute();
      return true;
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      tv(t).route.pop();
      T.save();
      T.panel();
      T.draw();
      return true;
    }
    return false;
  }
  // линия маршрута: пунктир от токена через точки; у ведущего — всегда, у игроков — только пока партия в пути
  function drawRoutes() {
    const g = TS.ctx;
    for (const t of TS.sc.tokens) {
      const v = t.party && t.tv;
      if (!v || !v.route.length || (TS.player && !v.on)) continue;
      const [x0, y0] = T.tc(t);
      g.save();
      g.lineWidth = 3 / TS.view.s;
      g.setLineDash([10 / TS.view.s, 7 / TS.view.s]);
      g.strokeStyle = 'rgba(95, 212, 230, .85)';
      g.beginPath();
      g.moveTo(x0, y0);
      for (const [a, b] of v.route) g.lineTo(a, b);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#5fd4e6';
      for (const [a, b] of v.route) {
        g.beginPath();
        g.arc(a, b, 5 / TS.view.s, 0, 7);
        g.fill();
      }
      // ночевки по плану: палатка и номер ночи
      const z = 1 / TS.view.s,
        P = plan(t);
      P.nights.forEach(([a, b], i) => {
        g.beginPath();
        g.moveTo(a, b - 11 * z);
        g.lineTo(a + 10 * z, b + 6 * z);
        g.lineTo(a - 10 * z, b + 6 * z);
        g.closePath();
        g.fillStyle = '#e6f3f7';
        g.strokeStyle = '#0d1a20';
        g.lineWidth = 2 * z;
        g.fill();
        g.stroke();
        g.font = `600 ${12 * z}px Roboto, "Segoe UI", sans-serif`;
        g.textAlign = 'center';
        g.lineWidth = 3 * z;
        g.strokeStyle = 'rgba(13, 26, 32, .85)';
        g.strokeText('ночь ' + (i + 1), a, b + 20 * z);
        g.fillText('ночь ' + (i + 1), a, b + 20 * z);
      });
      g.restore();
    }
  }
  // ---------- панель ----------
  const fmtH = h => (h < 1 ? Math.round(h * 60) + ' мин' : h < 48 ? numRu(h, 1) + ' ч' : Math.round(h / 24) + ' дн');
  // строки «осталось» и «время» — простым текстом: во время пути они меняются на месте (paint), без пересборки панели
  function leftText(t) {
    const v = tv(t),
      mi = routeMi(t);
    if (TS.tvRoute === t.id) return 'Щелкай по карте — точки маршрута. Backspace — убрать последнюю, Enter или правая кнопка — готово.';
    if (!v.route.length) return 'Маршрута нет.';
    const P = plan(t);
    if (P.bad)
      return `Осталось ${numRu(toUnit(mi), 1)} ${unitRu()}. ${P.bad === 'party' ? 'Скорость партии не задана' : `Задай скорость транспорта «${modeRu(P.bad)}»`}, чтобы посчитать прибытие.`;
    return `Осталось ${numRu(toUnit(mi), 1)} ${unitRu()} · в движении ${numRu(P.move, 1)} ч · ночевок: ${P.nights.length} · ${arrText(P)}`;
  }
  // прибытие: «день 3, после полудня (около 14 ч)», с датой календаря кампании, если он есть
  function arrText(P) {
    const hh = Math.floor(P.hour + 1e-6),
      cal = TS.store.camp && TS.tvT0 && TS.tvK ? Campaign.dateAt(TS.tvK, Campaign.plusHours(TS.tvK, TS.tvT0, Math.round(P.hours))) : '';
    return `прибытие: день ${P.day}, ${partOf(P.hour)} (около ${hh} ч)${cal ? ' — ' + cal : TS.store.camp ? '' : ', если выйти в 8 утра'}`;
  }
  function timeText(t) {
    const v = tv(t);
    return `${TS.store.camp ? TS.tvDate || 'Календарь кампании…' : 'Сцена без кампании: время не идет по календарю.'}${
      v.dayH ? ` · сегодня в пути ${fmtH(v.dayH)} из ${numRu(dayMax(t), 1)} ч` : ''
    }`;
  }
  function paint(t) {
    if (TS.sel !== t || !TS.root) return;
    const a = TS.root.querySelector('[data-tvleft]'),
      b = TS.root.querySelector('[data-tvtime]');
    if (a) a.textContent = leftText(t);
    if (b) b.textContent = timeText(t);
  }
  // «в пути» без идущего таймера (флаг вернулся отменой правки или загрузкой) — партия стоит
  const alive = t => {
    const v = tv(t);
    if (v.on && !timer) v.on = false;
  };
  function html(t) {
    alive(t);
    const v = tv(t),
      R = rulesOf(t),
      sp = speed(t),
      all = TS.tvList || [],
      out = all.filter(c => !v.members.includes(c.id));
    if (!TS.tvList) loadList(t);
    const actSel = id =>
      R.acts && R.acts.length
        ? HTM`<select data-tvf="act|${id}" data-tip="Активность в пути" aria-label="Активность в пути"><option value="">без активности</option>${R.acts
            .map(
              a =>
                `<option value="${a.id}"${(v.acts || {})[id] === a.id ? ' selected' : ''} data-tip="${esc(a.note || '')}">${esc(a.ru)}</option>`
            )
            .join('')}</select>`
        : '';
    // блок всегда раскрыт: панель перерисовывается во время пути, свернутый он закрывался бы сам
    return HTM`<details class="tb-menu tv" open><summary>${icon('map')}Путешествие</summary><div>\
      <h4>Состав партии</h4><ul class="tv-m">${
        v.members
          .map(id => {
            const ch = TS.chars[id] || all.find(c => c.id === id);
            return HTM`<li><span>${esc((ch && ch.name) || 'Персонаж')}</span>${actSel(id)}<button type="button" class="x" data-tv="rm|${id}" data-tip="Убрать из партии" aria-label="Убрать из партии">✕</button></li>`;
          })
          .join('') || '<li class="muted small">Пока никого. Добавь персонажей кампании.</li>'
      }</ul>${
        out.length
          ? HTM`<div class="row gap"><select data-tvadd="1" style="flex:1">${out
              .map(c => `<option value="${c.id}"${TS.tvAdd === c.id ? ' selected' : ''}>${esc(c.name || 'Без имени')}</option>`)
              .join('')}</select>\
            <button type="button" class="btn ghost sm" data-tv="add">${icon('plus')}В партию</button></div>`
          : ''
      }\
      <h4>Скорость</h4>${
        R.paces
          ? HTM`<label class="f">Темп<select data-tvf="pace">${R.paces
              .map(
                p =>
                  `<option value="${p.id}"${(v.pace || (R.paces.find(x => x.def) || R.paces[0]).id) === p.id ? ' selected' : ''}>${esc(p.ru)} — ${p.mph} миль/ч</option>`
              )
              .join('')}</select></label>${
              R.terrains
                ? HTM`<div class="grid2 small"><label class="f">Местность<select data-tvf="terr">${R.terrains
                    .map(x => `<option value="${x.id}"${(v.terr || '') === x.id ? ' selected' : ''}>${esc(x.ru)}</option>`)
                    .join('')}</select></label>${
                    R.road
                      ? `<label class="chk"><input type="checkbox" data-tvf="road"${v.road ? ' checked' : ''}><span>Хорошая дорога</span></label>`
                      : ''
                  }</div>`
                : ''
            }${sp.pace && sp.pace.note ? `<p class="muted small">${esc(sp.pace.note)}</p>` : ''}`
          : R.mods
            ? R.mods
                .map(
                  m =>
                    HTM`<label class="f">${esc(m.ru)}<select data-tvf="m|${m.id}">${m.opts
                      .map(o => `<option value="${o.id}"${(v[m.id] || '') === o.id ? ' selected' : ''}>${esc(o.ru)}</option>`)
                      .join('')}</select></label>`
                )
                .join('') +
              (R.checks || [])
                .map(
                  c =>
                    `<label class="chk"><input type="checkbox" data-tvf="c|${c.id}"${v[c.id] ? ' checked' : ''}><span>${esc(c.ru)}</span></label>`
                )
                .join('')
            : R.manual
              ? HTM`<label class="f">Миль в час<input type="number" min="0" step="0.5" data-tvf="mph" value="${v.mph}"></label>`
              : ''
      }<p class="small">${sp.mph ? `${numRu(sp.mph)} миль/ч` : '—'} · ${esc(sp.why)}</p>${
        R.note ? `<p class="muted small">${esc(R.note)}</p>` : ''
      }\
      <div class="grid2 small"><label class="f">Клетка карты =<input type="number" min="0" step="0.5" data-tvf="mi" value="${TS.sc.tvMi ?? ''}" placeholder="сколько"></label>\
      <label class="f">Единицы<select data-tvf="unit"><option value="mi">мили</option><option value="km"${TS.sc.tvUnit === 'km' ? ' selected' : ''}>километры</option></select></label></div>\
      <label class="f">Часов в пути за день<input type="number" min="1" max="24" data-tvf="day" value="${v.dayMax || ''}" placeholder="${numRu(dayMaxAuto(t), 1)}"></label>\
      <h4>Маршрут</h4><div class="row gap">${
        TS.tvRoute === t.id
          ? `<button type="button" class="btn sm" data-tv="end">${icon('check')}Готово</button>`
          : `<button type="button" class="btn ghost sm" data-tv="route">${icon('u-hex-path')}Проложить маршрут</button>`
      }${v.route.length ? `<button type="button" class="btn ghost sm" data-tv="clear">Очистить</button>` : ''}\
      <label class="f small">Новые отрезки<select data-tvf="mode">${MODES.map(
        ([k, n]) => `<option value="${k}"${(TS.tvMode || '') === k ? ' selected' : ''}>${esc(n)}</option>`
      ).join('')}</select></label></div>${legsHTML(t)}\
      <p class="muted small" data-tvleft="1">${esc(leftText(t))}</p>\
      <h4>Время</h4><div class="row gap">${
        v.on
          ? `<button type="button" class="btn sm" data-tv="stop">${icon('u-pause')}Стоп</button>`
          : `<button type="button" class="btn sm" data-tv="go">${icon('u-play')}В путь</button>`
      }<select data-tvf="rate" data-tip="Сколько часов игры проходит за секунду" aria-label="Сколько часов игры проходит за секунду">${[
        0.25, 0.5, 1, 2, 4, 8,
      ]
        .map(r => `<option value="${r}"${Number(v.rate || 1) === r ? ' selected' : ''}>${String(r).replace('.', ',')} ч/с</option>`)
        .join('')}</select><button type="button" class="btn ghost sm" data-tv="camp">Привал до утра</button></div>\
      <p class="small" data-tvtime="1">${esc(timeText(t))}</p>\
      <p class="muted small">Чтобы вкинуть встречу, нажми «Стоп»: время встанет, токен останется на месте.</p></div></details>`;
  }
  // отрезки маршрута с транспортом и скорости транспорта (их задает ведущий)
  function legsHTML(t) {
    const v = tv(t);
    if (!v.route.length) return '';
    const c = T.cell(),
      mi1 = cellMi();
    let [x, y] = T.tc(t);
    const rows = v.route.map(([a, b, m], i) => {
      const mi = (Math.hypot(a - x, b - y) / c) * mi1;
      x = a;
      y = b;
      return HTM`<li><span>${i + 1}.${mi1 ? ' ' + numRu(toUnit(mi), 1) + ' ' + unitRu() : ''}</span><select data-tvf="leg|${i}" aria-label="Транспорт на отрезке ${i + 1}">${MODES.map(
        ([k, n]) => `<option value="${k}"${(m || '') === k ? ' selected' : ''}>${esc(n)}</option>`
      ).join('')}</select></li>`;
    });
    const used = [...new Set(v.route.map(r => r[2] || '').filter(Boolean))];
    return HTM`<details class="tv-legs"${v.route.length <= 6 ? ' open' : ''}><summary class="small">Отрезки маршрута: ${v.route.length}</summary><ul class="tv-m">${rows.join('')}</ul></details>${
      used.length
        ? HTM`<div class="tv-tr small">${used
            .map(
              m =>
                HTM`<div class="grid2"><label class="f">${esc(modeRu(m))}, миль/ч<input type="number" min="0" step="0.5" data-tvf="trm|${m}" value="${trOf(t, m).mph ?? ''}" placeholder="сколько"></label>\
                  <label class="f">часов в день<input type="number" min="1" max="24" data-tvf="trh|${m}" value="${trOf(t, m).h ?? ''}" placeholder="${numRu(dayMax(t), 1)}"></label></div>`
            )
            .join(
              ''
            )}<p class="muted small">Скорость транспорта задает ведущий: в правилах системы ее нет. Корабль идет по воде, трудная местность суши его не замедляет.</p></div>`
        : ''
    }`;
  }
  // персонажи кампании для «В партию»
  async function loadList(t) {
    TS.tvList = [];
    const L = (await api.charList().catch(() => [])) || [],
      id = TS.store.camp,
      B = id && G$.Lore && G$.Lore.book(id);
    TS.tvList = L.filter(c => !id || c.campId === id || (B && c.campaign === B.name));
    await T.need(tv(t).members);
    // пакеты систем (участников и кампании) — до перерисовки: без них G$.Sys.now пуст и скорость была бы «не задана»
    const sys = new Set([...tv(t).members.map(m => TS.chars[m] && TS.chars[m].system), B && B.sys].filter(Boolean));
    if (G$.Sys && G$.Sys.get) await Promise.all([...sys].map(s => Promise.resolve(G$.Sys.get(s)).catch(() => null)));
    await readDate().catch(() => {});
    T.panel();
  }
  async function click(b) {
    const t = TS.sel;
    if (!t || !t.party) return;
    alive(t);
    const v = tv(t),
      [a, id] = b.dataset.tv.split('|');
    if (a === 'add') {
      const x = (b.parentElement.querySelector('[data-tvadd]') || {}).value;
      if (x && !v.members.includes(x)) v.members.push(x);
      TS.tvAdd = null;
      await T.need([x]);
      const ch = TS.chars[x];
      if (ch && ch.system && G$.Sys && G$.Sys.get) await Promise.resolve(G$.Sys.get(ch.system)).catch(() => null);
    }
    if (a === 'rm') v.members = v.members.filter(q => q !== id);
    if (a === 'route') TS.tvRoute = t.id;
    if (a === 'end') return endRoute();
    if (a === 'clear') v.route = [];
    if (a === 'go') return go(t);
    if (a === 'stop') return stop(t, 'Время остановлено');
    if (a === 'camp') return camp(t);
    T.save();
    T.panel();
    T.draw();
  }
  function field(el, fin) {
    const t = TS.sel;
    if (!t || !t.party) return;
    const v = tv(t),
      [k, id] = el.dataset.tvf.split('|');
    if (k === 'mi') TS.sc.tvMi = el.value === '' ? '' : Math.max(0, Number(el.value) || 0);
    if (k === 'unit') TS.sc.tvUnit = el.value;
    if (k === 'pace') v.pace = el.value;
    if (k === 'terr') v.terr = el.value;
    // условия пути из правил системы: выбор (m|id) и галочка (c|id); принимаются только известные id
    const R = rulesOf(t);
    if (k === 'm' && (R.mods || []).some(m => m.id === id && m.opts.some(o => o.id === el.value))) v[id] = el.value;
    if (k === 'c' && (R.checks || []).some(c => c.id === id)) v[id] = !!el.checked;
    if (k === 'road') v.road = !!el.checked;
    if (k === 'mph') v.mph = Math.max(0, Number(el.value) || 0);
    if (k === 'day') v.dayMax = el.value === '' ? 0 : Math.max(1, Math.min(24, Number(el.value) || 0));
    if (k === 'rate') v.rate = Number(el.value) || 1;
    if (k === 'act') (v.acts = v.acts || {})[id] = el.value;
    const okMode = x => MODES.some(m => m[0] === x);
    if (k === 'mode' && okMode(el.value)) TS.tvMode = el.value;
    if (k === 'leg' && okMode(el.value) && v.route[Number(id)]) {
      const r = v.route[Number(id)];
      v.route[Number(id)] = el.value ? [r[0], r[1], el.value] : [r[0], r[1]];
    }
    if ((k === 'trm' || k === 'trh') && MODES.some(m => m[0] === id && id)) {
      const o = ((v.tr = v.tr || {})[id] = v.tr[id] || {}),
        n = el.value === '' ? null : Math.max(0, Number(el.value) || 0);
      if (k === 'trm') n == null ? delete o.mph : (o.mph = n);
      else n == null ? delete o.h : (o.h = Math.max(1, Math.min(24, n)));
    }
    T.save();
    if (fin || el.tagName === 'SELECT') T.panel();
  }
  return { html, click, field, down, key, drawRoutes, speed, routeMi, plan, endRoute, addHours, calEdit, readCal, firstCal, calK };
}
export { makeTravel };
