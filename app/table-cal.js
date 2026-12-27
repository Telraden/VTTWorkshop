import { TS } from './table-state.js';
import { bus, reg } from './reg.js';
import { HTM, esc, icon, toast, escLayer } from './util.js';
import { wdShorts, mdays, dayIndex, fest, weekIndex, wdOf, hm, PH, phaseIx, evOn, evNext, moonsOf } from './cal-calc.js';
import { makeTableClock } from './table-clock.js';
// Стол: окно «Календарь» (кнопка на полосе инструментов, рядом с «Музыкой»). Плавающее, двигается за шапку и тянется за угол,
// место помнится. Показывает календарь кампании стола: название и эру, сетку месяца (сегодня и дни событий), фазы лун,
// ближайшие события, часы и дату. Ведущий пропускает время (через путешествие стола: календарь, «timePass», свет сцены),
// добавляет, правит и убирает события щелчком по дню, отменяет свою правку (Ctrl+Z в окне или «Вернуть»).
// Игроки получают то же без скрытых событий вместе со сценой (push в table.js, поле cal) и видят окно только для чтения.
// T — доступ к состоянию и функциям стола. VTT Workshop © Sardor Isakhodjaev
const KEY = 'vtt:tcalWin';
// пропуск времени (решение автора 20.12.2026: минута, 10 мин, час, 8 ч, 12 ч, сутки; рядом столбец «к времени суток»)
const SKIPS = [
  [1 / 60, '+1 мин'],
  [1 / 6, '+10 мин'],
  [1, '+1 ч'],
  [8, '+8 ч'],
  [12, '+12 ч'],
  [24, '+1 сутки'],
];
// к ближайшему такому часу вперед (сейчас ровно он — к нему же через сутки)
const TO = [
  [7, 'Утро', 'до утра'],
  [12, 'Полдень', 'до полудня'],
  [17, 'Вечер', 'до вечера'],
  [0, 'Полночь', 'до полуночи'],
];
// единицы поля «на сколько»: месяцы и годы — по календарю кампании
const UNITS = [
  ['min', 'мин'],
  ['h', 'ч'],
  ['d', 'дн.'],
  ['mo', 'мес.'],
  ['y', 'г.'],
];
const PARTS = [
  [0, 'ночь'],
  [5, 'рассвет'],
  [7, 'утро'],
  [12, 'день'],
  [17, 'вечер'],
  [21, 'ночь'],
];
const partOf = h => {
  let p = PARTS[0][1];
  for (const [from, n] of PARTS) if (h >= from) p = n;
  return p;
};
// значок фазы луны: светлая часть круга (0 — новолуние, 4 — полнолуние; 1–3 растет справа, 5–7 убывает слева)
function moonSvg(ix, size = 18) {
  const r = 7,
    c = 9,
    dark = `<circle cx="${c}" cy="${c}" r="${r}" class="tcal-mdk"/>`;
  let lit = '';
  if (ix === 4) lit = `<circle cx="${c}" cy="${c}" r="${r}" class="tcal-mlt"/>`;
  else if (ix !== 0) {
    const right = ix < 4,
      outer = right ? 1 : 0,
      crescent = ix === 1 || ix === 7,
      inner = crescent ? 1 - outer : outer,
      rx = Math.abs(r * Math.cos((ix / 8) * 2 * Math.PI)).toFixed(2);
    lit = `<path class="tcal-mlt" d="M${c} ${c - r}A${r} ${r} 0 0 ${outer} ${c} ${c + r}A${rx} ${r} 0 0 ${inner} ${c} ${c - r}Z"/>`;
  }
  return `<svg class="tcal-moon" viewBox="0 0 18 18" width="${size}" height="${size}" aria-hidden="true">${dark}${lit}</svg>`;
}
function makeTableCal(T) {
  let W = null, // { el, vy, vm, day } — окно, показанный месяц, выбранный день
    data = null, // { K, t } — календарь и время кампании (у игрока — присланное ведущим)
    undo = []; // прежние записи календаря для «Вернуть» (только свои правки в этом окне)
  const GM = () => !TS.player;
  const mem = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  };
  const remember = () => {
    if (!W) return;
    const r = W.el.getBoundingClientRect(),
      // маленькое окно без кампании не меняет запомненную высоту
      h = W.el.classList.contains('tcal-none') ? mem().h : Math.round(r.height);
    try {
      localStorage.setItem(KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h }));
    } catch (e) {
      /* без памяти */
    }
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  // что уходит игрокам: календарь без лишнего и время без журнала и скрытых событий
  function pubOf(K, t) {
    if (!K || !t) return null;
    return {
      K: {
        name: K.name || '',
        era: K.era || '',
        months: K.months,
        week: K.week,
        leap: K.leap || null,
        weekShift: K.weekShift || 0,
        moons: K.moons || null,
      },
      t: {
        y: t.y,
        m: t.m,
        d: t.d,
        h: t.h,
        ...(t.min ? { min: t.min } : {}),
        ...(t.wshift ? { wshift: t.wshift } : {}),
        ...(Array.isArray(t.moons) ? { moons: t.moons.map(m => ({ name: m.name, cycle: m.cycle, shift: m.shift || 0 })) } : {}),
        events: (t.events || []).filter(ev => !ev.hid).map(ev => ({ d: ev.d, m: ev.m, ...(ev.y ? { y: ev.y } : {}), text: ev.text })),
      },
    };
  }
  // перечитать календарь кампании (ведущий) и отдать игрокам
  async function sync() {
    if (TS.player) return;
    const tr = T.travel;
    if (!TS.store || !TS.store.camp || !tr || !tr.readCal) {
      data = null;
      TS.calPub = null;
    } else {
      const K = await tr.calK(),
        t = (await tr.readCal()) || (await tr.firstCal(K));
      data = { K, t };
      const pub = pubOf(K, t),
        was = JSON.stringify(TS.calPub || null);
      TS.calPub = pub;
      if (JSON.stringify(pub) !== was && T.push) T.push();
    }
    render();
    clock.draw();
  }
  // игрок: календарь пришел со сценой
  function recv(pub) {
    if (!TS.player) return;
    const was = JSON.stringify(data ? pubOf(data.K, data.t) : null);
    data = pub && pub.K && pub.t ? { K: pub.K, t: pub.t } : null;
    if (W && JSON.stringify(pub || null) !== was) render();
    clock.draw();
  }
  // ---------- правки ведущего ----------
  // запомнить прежнее для «Вернуть», поменять и записать (очередь записей путешествия стола)
  async function edit(fn, note) {
    const tr = T.travel;
    if (!GM() || !tr || !tr.calEdit) return;
    await tr.calEdit(t => {
      undo.push({ t: clone(t), note });
      if (undo.length > 20) undo.shift();
      fn(t);
    });
    await sync();
  }
  // пропуск времени: как кнопки «Время кампании» стола — календарь для всех, сроки состояний, свет и погода сцены
  async function skip(h, why) {
    const tr = T.travel;
    if (!GM() || !tr || !tr.addHours || !data || !h || !isFinite(h)) return;
    const { K } = data,
      t0 = clone(data.t);
    undo.push({ t: t0, note: why, min: Math.round(h * 60) });
    if (undo.length > 20) undo.shift();
    await tr.addHours(h);
    // назад время не «проходит»: сроки состояний и наступившие события — только вперед
    if (h > 0) bus.emit('timePass', { min: Math.round(h * 60), src: 'skip' });
    if (T.syncSun) await T.syncSun();
    await sync();
    // наступившие события (включая ежегодные)
    const d0 = dayIndex(K, t0),
      d1 = dayIndex(K, data.t),
      hit = (data.t.events || []).filter(ev => {
        const n = evNext(K, t0, ev);
        return n > 0 && d0 + n <= d1;
      });
    if (h < 0) return toast(`Время назад: ${why}`);
    toast(`Прошло: ${why}${hit.length ? '. Наступило: ' + hit.map(ev => ev.text).join('; ') : ''}`);
  }
  async function back() {
    const tr = T.travel;
    const u = undo.pop();
    if (!u || !GM() || !tr || !tr.calEdit) return toast('Отменять в календаре нечего');
    await tr.calEdit(t => {
      for (const k of Object.keys(t)) if (!(k in u.t)) delete t[k];
      Object.assign(t, u.t);
    });
    if (T.syncSun) await T.syncSun();
    await sync();
    toast(`Отменено: ${u.note}${u.min ? '. Снятые по времени состояния не вернулись' : ''}`);
  }
  // часов до ближайшего часа h вперед
  function toHour(h) {
    const t = data.t,
      now = (Number(t.h) || 0) * 60 + (Number(t.min) || 0),
      need = (((h * 60 - now) % 1440) + 1440) % 1440 || 1440;
    return need / 60;
  }
  // сдвиг на n единиц (n может быть меньше нуля); месяцы и годы — та же дата в другом месяце или году
  // (день — не больше длины того месяца), разница в часах идет через общий пропуск времени
  function hoursOf(n, u) {
    if (u === 'min') return n / 60;
    if (u === 'h') return n;
    if (u === 'd') return n * 24;
    const { K, t } = data,
      L = K.months.length;
    let y = t.y,
      m = t.m;
    if (u === 'y') y += n;
    else {
      const k = t.m + n;
      y += Math.floor(k / L);
      m = ((k % L) + L) % L;
    }
    const d = Math.min(t.d, mdays(K, m, y));
    return (dayIndex(K, { y, m, d }) - dayIndex(K, t)) * 24;
  }
  const unitName = u => (UNITS.find(x => x[0] === u) || UNITS[1])[1];
  function shiftBy(n, u = 'h') {
    n = Math.trunc(Number(n) * 1000) / 1000;
    if (!data || !n || !isFinite(n)) return;
    if ((u === 'mo' || u === 'y') && n !== Math.trunc(n)) return toast('Месяцы и годы — целым числом');
    return skip(hoursOf(n, u), `${n > 0 ? '' : '−'}${Math.abs(n)} ${unitName(u)}`);
  }
  const toPart = h => {
    const x = TO.find(p => p[0] === h);
    return data && x ? skip(toHour(h), x[2]) : undefined;
  };
  // ---------- содержимое ----------
  function grid(K, t) {
    const vy = W.vy,
      vm = W.vm,
      L = K.week.length,
      n = mdays(K, vm, vy),
      first = fest(K, vm) ? 0 : (((weekIndex(K, { ...t, y: vy, m: vm, d: 1 }) + (K.weekShift || 0) + (t.wshift || 0)) % L) + L) % L,
      M = moonsOf(K, t),
      evs = t.events || [];
    const head = fest(K, vm)
      ? ''
      : wdShorts(K.week)
          .map((s, i) => `<span class="tcal-wd" data-tip="${esc(K.week[i])}">${esc(s)}</span>`)
          .join('');
    let cells = '';
    for (let i = 0; i < (fest(K, vm) ? 0 : first); i++) cells += '<span class="tcal-c tcal-e"></span>';
    for (let d = 1; d <= n; d++) {
      const at = { ...t, y: vy, m: vm, d },
        today = vy === t.y && vm === t.m && d === t.d,
        E = evOn(K, evs, vy, vm, d),
        full = M.filter(m => phaseIx(K, at, m) === 4).map(m => m.name),
        nw = M.filter(m => phaseIx(K, at, m) === 0).map(m => m.name),
        sel = W.day === d,
        tip = [
          `${d} ${K.months[vm][0]}`,
          ...E.map(ev => '• ' + ev.text + (ev.hid ? ' (скрыто от игроков)' : '')),
          full.length ? 'Полнолуние: ' + full.join(', ') : '',
          nw.length ? 'Новолуние: ' + nw.join(', ') : '',
        ].filter(Boolean);
      cells += `<button type="button" class="tcal-c${today ? ' now' : ''}${E.length ? ' ev' : ''}${sel ? ' sel' : ''}" data-tcalday="${d}" data-tip="${esc(tip.join('\n'))}"${GM() ? '' : ' tabindex="-1"'}><b>${d}</b>${
        full.length ? moonSvg(4, 10) : nw.length ? moonSvg(0, 10) : ''
      }${E.length ? '<i class="tcal-dot"></i>' : ''}</button>`;
    }
    return `<div class="tcal-nav"><button type="button" class="x" data-tcalm="-1" data-tip="Предыдущий месяц" aria-label="Предыдущий месяц">${icon('u-chevron-left')}</button><b>${esc(K.months[vm][0])} · ${K.era ? esc(K.era) + ' ' : ''}${vy}</b><button type="button" class="x" data-tcalm="1" data-tip="Следующий месяц" aria-label="Следующий месяц">${icon('u-chevron-right')}</button>${
      vy !== t.y || vm !== t.m ? '<button type="button" class="btn ghost sm" data-tcalm="0">Сегодня</button>' : ''
    }</div><div class="tcal-g" style="--n:${fest(K, vm) ? 1 : L}">${head}${cells}</div>`;
  }
  // события выбранного дня: правка у ведущего
  function dayBox(K, t) {
    if (!GM() || !W.day) return '';
    const d = W.day,
      vm = W.vm,
      vy = W.vy,
      L = (t.events || []).map((ev, i) => ({ ev, i })).filter(x => evOn(K, [x.ev], vy, vm, d).length);
    return HTM`<div class="tcal-day"><h4>${d} ${esc(K.months[vm][0])} ${vy}</h4>${L.map(
      ({ ev, i }) =>
        HTM`<div class="tcal-evr"><input data-tcalevt="${i}" value="${esc(ev.text)}" aria-label="Событие"><label class="chk small"><input type="checkbox" data-tcalevy="${i}"${ev.y ? '' : ' checked'}><span>Каждый год</span></label><label class="chk small"><input type="checkbox" data-tcalevh="${i}"${ev.hid ? ' checked' : ''}><span>Скрыто от игроков</span></label><button type="button" class="x" data-tcalevdel="${i}" data-tip="Убрать событие" aria-label="Убрать событие">${icon('delete')}</button></div>`
    ).join(
      ''
    )}<div class="tcal-evr"><input data-tcalnew="1" placeholder="Новое событие в этот день" aria-label="Новое событие"><label class="chk small"><input type="checkbox" data-tcalnewy="1"><span>Каждый год</span></label><label class="chk small"><input type="checkbox" data-tcalnewh="1"><span>Скрыто от игроков</span></label><button type="button" class="btn ghost sm" data-tcalevadd="1">Добавить</button></div></div>`;
  }
  function body() {
    if (!data)
      return TS.player
        ? '<p class="muted">Ведущий еще не открыл календарь кампании.</p>'
        : '<p class="muted">У стола нет кампании. Выбери кампанию во вкладке «Сцены» справа — тогда здесь будут ее дата, луны и события.</p>';
    const { K, t } = data,
      M = moonsOf(K, t),
      E = (t.events || [])
        .map(ev => ({ ev, n: evNext(K, t, ev) }))
        .filter(x => x.n >= 0)
        .sort((a, b) => a.n - b.n)
        .slice(0, 6);
    if (W.vy == null) {
      W.vy = t.y;
      W.vm = t.m;
    }
    const date = `${fest(K, t.m) ? '' : esc(wdOf(K, t)) + ', '}${fest(K, t.m) && mdays(K, t.m, t.y) <= 1 ? '' : t.d + ' '}${esc(K.months[t.m][0])}${K.era ? ' ' + esc(K.era) : ''} ${t.y}`;
    return HTM`<div class="tcal-now"><span class="tcal-clock">${hm(t)}</span><span><b>${date}</b><br><small class="muted">${partOf(Number(t.h) || 0)}</small></span></div>${
      M.length
        ? `<div class="tcal-moons">${M.map(m => {
            const ix = phaseIx(K, t, m);
            return `<span class="tcal-mn" data-tip="${esc(m.name)}: ${PH[ix]} (цикл ${m.cycle} дн.)">${moonSvg(ix)}<b>${esc(m.name)}</b> ${PH[ix]}</span>`;
          }).join('')}</div>`
        : ''
    }${
      GM()
        ? `<div class="tcal-skip"><div class="tcal-sk">${SKIPS.map(([h, n]) => `<button type="button" class="btn ghost sm" data-tcalskip="${h}">${n}</button>`).join('')}</div><div class="tcal-to" role="group" aria-label="К времени суток">${TO.map(([h, n]) => `<button type="button" class="btn ghost sm" data-tcalto="${h}" data-tip="К ближайшему ${String(h).padStart(2, '0')}:00">${n}</button>`).join('')}</div></div><div class="tcal-cus"><input data-tcaln="1" type="text" inputmode="decimal" placeholder="±число" aria-label="На сколько сдвинуть время (минус — назад)"><select data-tcalu="1" aria-label="Единица времени">${UNITS.map(([u, n]) => `<option value="${u}"${u === (W.unit || 'h') ? ' selected' : ''}>${n}</option>`).join('')}</select><button type="button" class="btn ghost sm" data-tcalgo="1" data-tip="Минус — назад. Enter в поле — то же">Сдвинуть</button></div>`
        : ''
    }${grid(K, t)}${dayBox(K, t)}<h4>Ближайшие события</h4>${
      E.length
        ? `<ul class="tcal-up">${E.map(
            ({ ev, n }) =>
              `<li><b>${esc(ev.text)}</b> <small class="muted">${ev.d} ${esc(K.months[ev.m][0])}${ev.y ? ' ' + ev.y : ''} · ${n ? 'через ' + n + ' дн.' : 'сегодня'}${ev.hid ? ' · скрыто от игроков' : ''}</small></li>`
          ).join('')}</ul>`
        : '<p class="small muted">Событий впереди нет.</p>'
    }`;
  }
  function render() {
    if (!W) return;
    const b = W.el.querySelector('.tcal-b'),
      top = b.scrollTop,
      K = data && data.K;
    W.el.querySelector('.tcal-nm').textContent = K ? K.name || 'Календарь кампании' : 'Календарь';
    // поле в фокусе не перерисовывается под рукой: правка дойдет по change
    const f = document.activeElement;
    if (f && b.contains(f) && f.tagName === 'INPUT' && f.type !== 'checkbox') return;
    b.morphHTML = body();
    b.scrollTop = top;
    // без кампании — маленькое окно с одной подсказкой (без пустой сетки и нижней строки)
    W.el.classList.toggle('tcal-none', !data);
    W.el.querySelector('.tcal-f').morphHTML = !data
      ? ''
      : GM()
        ? `<button type="button" class="btn ghost sm" data-tcalundo="1"${undo.length ? '' : ' disabled'}>Вернуть</button><span class="sp"></span><small class="muted">Щелчок по дню — события этого дня</small>`
        : '<small class="muted">Календарь ведет ведущий</small>';
  }
  // ---------- события окна ----------
  async function click(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.tcalx) return close();
    if (d.tcalm !== undefined) {
      const K = data && data.K;
      if (!K) return;
      const s = Number(d.tcalm);
      if (!s) {
        W.vy = data.t.y;
        W.vm = data.t.m;
      } else {
        W.vm += s;
        if (W.vm < 0) {
          W.vm = K.months.length - 1;
          W.vy--;
        } else if (W.vm >= K.months.length) {
          W.vm = 0;
          W.vy++;
        }
      }
      W.day = 0;
      return render();
    }
    if (!GM() || !data) return;
    if (d.tcalday) {
      W.day = W.day === Number(d.tcalday) ? 0 : Number(d.tcalday);
      render();
      const inp = W.day && W.el.querySelector('[data-tcalnew]');
      if (inp) inp.focus();
      return;
    }
    if (d.tcalskip) {
      const h = Number(d.tcalskip);
      return skip(h, SKIPS.find(x => String(x[0]) === d.tcalskip)[1].replace('+', ''));
    }
    if (d.tcalto !== undefined) return toPart(Number(d.tcalto));
    if (d.tcalgo) {
      const i = W.el.querySelector('[data-tcaln]'),
        n = Number(
          String((i && i.value) || '')
            .trim()
            .replace(/[−–]/g, '-')
            .replace(',', '.')
        );
      if (!n || !isFinite(n)) return toast('Впиши число: 3 — вперед, −3 — назад');
      i.value = '';
      i.blur();
      return shiftBy(n, W.el.querySelector('[data-tcalu]').value);
    }
    if (d.tcalundo) return back();
    if (d.tcalevadd) {
      const i = W.el.querySelector('[data-tcalnew]'),
        text = String((i && i.value) || '')
          .trim()
          .slice(0, 120);
      if (!text) return toast('Напиши, что произойдет');
      const yr = W.el.querySelector('[data-tcalnewy]').checked,
        hid = W.el.querySelector('[data-tcalnewh]').checked,
        ev = { d: W.day, m: W.vm, text, ...(yr ? {} : { y: W.vy }), ...(hid ? { hid: 1 } : {}) };
      i.value = '';
      i.blur();
      return edit(t => (t.events = t.events || []).push(ev), 'новое событие');
    }
    if (d.tcalevdel !== undefined) {
      const ix = Number(d.tcalevdel);
      return edit(t => (t.events || []).splice(ix, 1), 'событие убрано');
    }
  }
  function change(e) {
    const el = e.target,
      d = el.dataset;
    if (d.tcalu) W.unit = el.value;
    if (!GM() || !data) return;
    const ix = Number(d.tcalevt ?? d.tcalevy ?? d.tcalevh);
    if (!Number.isInteger(ix)) return;
    const vy = W.vy;
    if (d.tcalevt !== undefined) {
      const text = String(el.value || '')
        .trim()
        .slice(0, 120);
      el.blur();
      if (!text) return render();
      return edit(t => t.events[ix] && (t.events[ix].text = text), 'правка события');
    }
    if (d.tcalevy !== undefined)
      return edit(t => {
        const ev = t.events[ix];
        if (!ev) return;
        if (el.checked) delete ev.y;
        else ev.y = vy;
      }, 'правка события');
    if (d.tcalevh !== undefined)
      return edit(t => {
        const ev = t.events[ix];
        if (!ev) return;
        if (el.checked) ev.hid = 1;
        else delete ev.hid;
      }, 'правка события');
  }
  function wire(el) {
    el.addEventListener('click', e => click(e).catch(err => console.error(err)));
    el.addEventListener('change', change);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.dataset.tcalnew) {
        e.preventDefault();
        el.querySelector('[data-tcalevadd]').click();
      }
      if (e.key === 'Enter' && e.target.dataset.tcaln) {
        e.preventDefault();
        el.querySelector('[data-tcalgo]').click();
      }
      // Ctrl+Z в окне — отменить правку календаря (а не правку сцены)
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !(e.target.tagName === 'INPUT' && e.target.type !== 'checkbox')) {
        e.preventDefault();
        e.stopPropagation();
        back();
      }
      if (e.key === 'Escape' && !(e.target.tagName === 'INPUT' && e.target.type !== 'checkbox')) close();
    });
    // перетаскивание за заголовок — общий механизм окон (win-float.js, win-float-adapters.js)
    if (typeof ResizeObserver !== 'undefined') {
      let rt = 0;
      new ResizeObserver(() => {
        clearTimeout(rt);
        rt = setTimeout(remember, 300);
      }).observe(el);
    }
  }
  function open() {
    if (!W) {
      const M = mem(),
        el = document.createElement('section');
      el.className = 'tcal';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Календарь');
      const w = Math.min(innerWidth - 16, Math.max(300, M.w || 380)),
        h = Math.min(innerHeight - 16, Math.max(260, M.h || 680));
      el.style.width = w + 'px';
      el.style.height = h + 'px';
      el.style.left = Math.max(8, Math.min(innerWidth - w - 8, M.x ?? 96)) + 'px';
      el.style.top = Math.max(8, Math.min(innerHeight - h - 8, M.y ?? 90)) + 'px';
      el.innerHTML = HTM`<header class="tcal-h">${icon('u-calendar')}<b class="tcal-nm">Календарь</b><span class="sp"></span>\
        <button type="button" class="x" data-tcalx="1" data-tip="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>\
        <div class="tcal-b"></div><footer class="tcal-f row gap"></footer>`;
      document.body.appendChild(el);
      W = { el, vy: null, vm: null, day: 0 };
      wire(el);
    }
    W.el.style.zIndex = '56';
    render();
    if (!TS.player) sync();
    mark();
    return W.el;
  }
  function close() {
    if (!W) return;
    remember();
    W.el.remove();
    W = null;
    mark();
  }
  // Esc закрывает окно и когда фокус не в нем (после щелчка по кнопке на полосе инструментов), если поверх нет другого окна
  escLayer(
    () => W && W.el,
    e => {
      // внутри окна Esc разбирает само окно
      if (W.el.contains(e.target)) return false;
      const a = document.activeElement;
      if (a && a !== document.body && !(TS.root && TS.root.contains(a)) && !a.closest('[data-tcalopen]')) return false;
      close();
    },
    { out: () => close() }
  );
  const mark = () => document.querySelectorAll('[data-tcalopen]').forEach(b => b.classList.toggle('on', !!W));
  const toggle = () => (W ? close() : open());
  // кнопка на полосе инструментов: у игрока стол разбирает щелчки по-своему, поэтому окно открывается отсюда
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-tcalopen]');
    if (b && TS.root && TS.root.contains(b)) toggle();
  });
  const Cal = {
    open,
    close,
    toggle,
    sync,
    recv,
    get isOpen() {
      return !!W;
    },
    get data() {
      return data;
    },
    moonSvg,
    partOf,
    skip,
    shiftBy,
    toPart,
    TO,
    // часы внизу карты (table-clock.js): найти место в собранном столе и нарисовать
    mount: () => clock.mount(),
  };
  const clock = makeTableClock(T, Cal);
  reg({ TableCal: () => Cal });
  return Cal;
}
export { makeTableCal, moonSvg };
