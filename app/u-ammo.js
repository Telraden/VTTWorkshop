import { HTM, esc, toast, uid } from './u-base.js';
// Боезапас: магазины, зарядка, расход выстрелов, типы боеприпасов
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// ---------- боезапас ----------
// Любой предмет снаряжения можно сделать «магазином» (обойма, колчан, пояс с патронами): у него вместимость и остаток.
// Магазин привязывается к оружию; в оружие заряжен один магазин, выстрелы тратят его остаток.
// Данные лежат в самих предметах: у магазина mag = { cap, cur, wpn }, у оружия loaded = id магазина.
const Ammo = {
  ctx: null, // { eq, save, rerender } — ставит лист при отрисовке
  id: x => x.uid || x.id,
  mags: eq => (eq || []).filter(x => x.mag),
  loaded: (eq, w) => (w && w.loaded ? (eq || []).find(x => x.mag && Ammo.id(x) === w.loaded) : null) || null,
  fits: (eq, w) => (eq || []).filter(x => x.mag && (!x.mag.wpn || x.mag.wpn === Ammo.id(w))),
  tracked: (eq, w) => !!(w && (w.loaded || Ammo.fits(eq, w).some(m => m.mag.wpn === Ammo.id(w)))),
  // вместимость по характеристике оружия «Выстрелы» (например, «15+1(3)» → 15); нет числа — 0
  cap: w => Number((String(((w.weapons || []).find(x => x.shots) || {}).shots || '').match(/^\d+/) || [])[0]) || 0,
  // характеристика «Выстрелы» оружия GURPS и время перезарядки из нее (Basic Set, с. 270, 373):
  // «30+1(3)» — 3 маневра «Подготовка» на смену магазина; «6(3i)» — по 3 на каждый выстрел; «1(2)» — 2 на каждую стрелу
  shotsStr: w => String(((w && w.weapons) || []).find(x => x.shots)?.shots || ''),
  reload(w) {
    const m = Ammo.shotsStr(w).match(/\((\d+)(i)?\)/);
    return m ? { n: Number(m[1]), each: !!m[2] } : { n: 0, each: false };
  },
  // типы боеприпасов GURPS (Basic Set, с. 277, 279–280): [название, новый тип урона по старому, делитель брони, +урон за кубик, пояснение]
  KINDS: {
    '': ['обычные', null, 0, 0, ''],
    bodkin: [
      'бронебойный наконечник',
      { imp: 'pi' },
      2,
      0,
      'стрелы и болты, ТУ3+: проникающий вместо колющего, делитель брони (2) — Basic Set, с. 277',
    ],
    hp: [
      'экспансивные (HP)',
      { 'pi-': 'pi', pi: 'pi+', 'pi+': 'pi++' },
      0.5,
      0,
      'тип урона на ступень выше, делитель брони (0,5) — Basic Set, с. 279',
    ],
    aphc: [
      'бронебойные (APHC)',
      { 'pi++': 'pi+', 'pi+': 'pi', pi: 'pi-' },
      2,
      0,
      'делитель брони (2), тип урона на ступень ниже (калибр меньше 20 мм) — Basic Set, с. 279',
    ],
    apds: [
      'подкалиберные (APDS)',
      { 'pi++': 'pi+', 'pi+': 'pi', pi: 'pi-' },
      2,
      1,
      'как APHC, +1 к урону за кубик и дальность +50% — Basic Set, с. 280',
    ],
  },
  kindName: m => (m && m.mag && m.mag.kind ? (Ammo.KINDS[m.mag.kind] ? Ammo.KINDS[m.mag.kind][0] : m.mag.kind) : ''),
  // как тип боеприпаса меняет удар: { type, div, perDie, note }; свой делитель оружия не трогаем
  // калибр из названия оружия в миллиметрах: «9mm», «25mm», «.40», «.357M»; нет — 0
  caliber(name) {
    const s = String(name || ''),
      mm = s.match(/(\d+(?:\.\d+)?)\s*mm/i),
      inch = s.match(/(?:^|[\s,])\.(\d{2,3})/);
    return mm ? Number(mm[1]) : inch ? Math.round(Number('0.' + inch[1]) * 25.4 * 10) / 10 : 0;
  },
  kindFx(a, m, cal = 0) {
    if (m && m.mag && m.mag.big) cal = Math.max(cal, 20); // калибр задан у магазина: в названии оружия его может не быть
    const K = m && m.mag && Ammo.KINDS[m.mag.kind];
    if (!K || !m.mag.kind) return null;
    const own = Number(a.div) > 1,
      // у APHC и APDS тип урона падает только при калибре меньше 20 мм (Basic Set, с. 279)
      keep = ['aphc', 'apds'].includes(m.mag.kind) && cal >= 20;
    return {
      rangeMul: m.mag.kind === 'apds' ? 1.5 : 1,
      type: keep ? a.type : (K[1] && K[1][a.type]) || a.type,
      div: own ? a.div : K[2] || a.div,
      perDie: K[3],
      note: K[0] + (own && K[2] ? ' (делитель брони оружия оставлен)' : ''),
    };
  },
  // расход n выстрелов из заряженного магазина
  spend(eq, w, n) {
    n = Math.max(1, Number(n) || 1);
    const m = Ammo.loaded(eq, w);
    if (!m) return { ok: false, why: 'оружие не заряжено' };
    if (m.mag.cur < n) return { ok: false, why: `в магазине осталось ${m.mag.cur}` };
    m.mag.cur -= n;
    let rest = n;
    for (const k of (eq || []).filter(x => x !== m && x.inside === Ammo.id(m) && !x.att && !x.mag)) {
      if (!rest) break;
      const q = k.qty === 0 ? 0 : Number(k.qty) || 1,
        t = Math.min(q, rest);
      k.qty = q - t;
      rest -= t;
    }
    return { ok: true, left: m.mag.cur, mag: m };
  },
  // снаряды россыпью для оружия без магазина: стрелы к луку, болты к арбалету, пули к праще (по названию предмета)
  looseRe(w) {
    const n = String((w && w.name) || '');
    if (/crossbow|арбалет/i.test(n)) return /\b(bolts?|quarrels?)\b|болт/i;
    if (/\bbow\b|longbow|shortbow|bow\b|лук/i.test(n)) return /\barrows?\b|стрел/i;
    if (/sling|праща/i.test(n)) return /sling bullets?|\bbullets?\b|пул[ия]/i;
    return null;
  },
  loose(eq, w) {
    const re = Ammo.looseRe(w);
    if (!re) return null;
    const L = (eq || []).filter(x => x !== w && !x.mag && re.test(x.name || ''));
    // сначала то, что еще есть
    return L.find(x => (Number(x.qty) || 0) > 0) || L[0] || null;
  },
  // расход n снарядов россыпью; null — у оружия такого расхода нет или снарядов в снаряжении нет вовсе
  spendLoose(eq, w, n) {
    n = Math.max(1, Number(n) || 1);
    const it = Ammo.loose(eq, w);
    if (!it) return null;
    const q = Number(it.qty) || 0;
    if (q < n) return { ok: false, why: q ? `${it.name}: осталось ${q}` : `${it.name}: не осталось ни одного`, item: it };
    it.qty = q - n;
    return { ok: true, left: it.qty, item: it };
  },
  // переложить n штук из одного магазина в другой (не больше, чем есть и чем влезет)
  move(from, to, n) {
    // разные типы боеприпасов не смешиваются; пустой магазин принимает тип того, что в него кладут
    if ((from.mag.kind || '') !== (to.mag.kind || '')) {
      if (to.mag.cur > 0) return -1;
      if (from.mag.kind) to.mag.kind = from.mag.kind;
      else delete to.mag.kind;
    }
    n = Math.max(0, Math.min(Number(n) || 0, from.mag.cur, to.mag.cap - to.mag.cur));
    from.mag.cur -= n;
    to.mag.cur += n;
    return n;
  },
  // одна строка боезапаса под атакой оружием: остаток, выстрел, перезарядка, новый магазин
  inline(eq, w) {
    const m = Ammo.loaded(eq, w),
      F = Ammo.fits(eq, w).filter(x => x !== m),
      nm = x => esc(x.name || 'Предмет'),
      rl = Ammo.reload(w);
    return HTM`<div class="am-in"><span class="am-c${m && !m.mag.cur ? ' bad' : ''}" title="${m ? esc(nm(m)) : 'Оружие не заряжено'}">${
      m ? `<b>${m.mag.cur}</b>/${m.mag.cap}${Ammo.kindName(m) ? ' · ' + esc(Ammo.kindName(m)) : ''}` : 'не заряжено'
    }</span>${
      m
        ? HTM`<input type="number" min="1" value="1" data-am-n="${Ammo.id(w)}" title="Сколько выстрелов">\
          <button type="button" class="ib" data-am="shot|${Ammo.id(w)}" title="Выстрел: тратит из магазина">Выстрел</button>\
          <button type="button" class="ib" data-am="unload|${Ammo.id(w)}" title="Вынуть магазин">Вынуть</button>`
        : ''
    }${
      F.length
        ? HTM`<select data-am-sel="${Ammo.id(w)}" title="Магазин">${F.map(x => `<option value="${Ammo.id(x)}">${nm(x)} — ${x.mag.cur}/${x.mag.cap}</option>`).join('')}</select>\
          <button type="button" class="ib" data-am="load|${Ammo.id(w)}">${m ? 'Сменить' : 'Зарядить'}</button>`
        : ''
    }<button type="button" class="ib" data-am="newmag|${Ammo.id(w)}" title="Новый полный магазин к этому оружию; вместимость — из характеристики «Выстрелы»">+ магазин${
      Ammo.cap(w) > 1 ? ' на ' + Ammo.cap(w) : ''
    }</button>${rl.n ? `<small class="muted">перезарядка ${rl.n} ход.${rl.each ? ' на выстрел' : ''}</small>` : ''}</div>`;
  },
  panel(eq, weaponItems, opt = {}) {
    const M = Ammo.mags(eq),
      W = weaponItems || [],
      nm = x => esc(x.name || 'Предмет'),
      others = (eq || []).filter(x => !x.mag);
    return HTM`<details class="pickbox am-box"${Ammo.open ? ' open' : ''} data-am-box="1"><summary>${opt.noWeapons ? 'Магазины' : 'Боезапас'}${M.length ? ` (магазинов: ${M.length})` : ''}</summary>\
      ${(opt.noWeapons ? [] : W)
        .map(w => {
          const m = Ammo.loaded(eq, w),
            F = Ammo.fits(eq, w).filter(x => x !== m);
          return HTM`<div class="am-w"><b>${nm(w)}</b> <span class="${m && !m.mag.cur ? 'bad' : 'muted'}">${
            m ? `заряжено: ${nm(m)} — ${m.mag.cur} из ${m.mag.cap}${Ammo.kindName(m) ? ', ' + esc(Ammo.kindName(m)) : ''}` : 'не заряжено'
          }\
            ${Ammo.reload(w).n ? ` · перезарядка ${Ammo.reload(w).n} ход.${Ammo.reload(w).each ? ' на выстрел' : ''}` : ''}</span>\
            <div class="row gap">${
              m
                ? HTM`<input type="number" min="1" value="1" data-am-n="${Ammo.id(w)}" style="width:4.5rem" title="Сколько выстрелов (стрел, пуль)">\
                  <button type="button" class="btn ghost sm" data-am="shot|${Ammo.id(w)}">Выстрел</button><button type="button" class="btn ghost sm" data-am="unload|${Ammo.id(w)}\
                  " \
                  title="Вынуть магазин из оружия">Вынуть</button>`
                : ''
            }\
            ${
              F.length
                ? HTM`<select data-am-sel="${Ammo.id(w)}">${F.map(
                    x => `<option value="${Ammo.id(x)}">${nm(x)} — ${x.mag.cur}/${x.mag.cap}</option>`
                  ).join('')}</select>\
                  <button type="button" class="btn ghost sm" data-am="load|${Ammo.id(w)}">${m ? 'Сменить магазин' : 'Зарядить'}</button>`
                : m
                  ? ''
                  : '<span class="muted small">нет подходящих магазинов</span>'
            }\
            <button \
            type="button" class="btn ghost sm" data-am="newmag|${Ammo.id(w)}" title="Новый полный магазин к этому оружию; вместимость берется из его характеристики \
            «Выстрелы»">+ магазин${Ammo.cap(w) > 1 ? ' на ' + Ammo.cap(w) : ''}</button>${''}</div></div>`;
        })
        .join('')}\
      ${
        M.length
          ? HTM`<table class="g-sk am-t"><tr><th>Магазин</th><th>Остаток</th><th>Вместимость</th><th>Тип</th><th>Для оружия</th>\
            <th></th></tr>${M.map(
              m =>
                HTM`<tr><td>${nm(m)}</td><td><input type="number" min="0" max="${m.mag.cap}" value="${m.mag.cur}" data-am-f="${Ammo.id(m)}|cur" style="width:4.5rem">\
                  </td>\
                  <td><input type="number" min="1" value="${m.mag.cap}" data-am-f="${Ammo.id(m)}|cap" style="width:4.5rem"></td>\
                  <td>${
                    opt.gurps
                      ? HTM`<select data-am-f="${Ammo.id(m)}|kind">${Object.entries(Ammo.KINDS)
                          .map(
                            ([k, v]) =>
                              `<option value="${k}"${(m.mag.kind || '') === k ? ' selected' : ''} title="${esc(v[4])}">${v[0]}</option>`
                          )
                          .join('')}\
                        </select>${
                          ['aphc', 'apds'].includes(m.mag.kind)
                            ? `<label class="chk small" title="У бронебойных тип урона падает только при калибре меньше 20 мм (Basic Set, с. 279). Отметь, если калибр оружия 20 мм или больше, а в названии его нет"><input type="checkbox" data-am-f="${Ammo.id(m)}|big"${m.mag.big ? ' checked' : ''}><span>от 20 мм</span></label>`
                            : ''
                        }`
                      : `<input data-am-f="${Ammo.id(m)}|kind" value="${esc(m.mag.kind || '')}" placeholder="обычные" style="width:7rem">`
                  }\
                  </td>\
                  <td><select data-am-f="${Ammo.id(m)}|wpn"><option value="">любое</option>${W.map(
                    w => `<option value="${Ammo.id(w)}"${m.mag.wpn === Ammo.id(w) ? ' selected' : ''}>${nm(w)}</option>`
                  ).join('')}\
                  </select>\
                  </td>\
                  <td><button type="button" class="x" data-am="unmag|${Ammo.id(m)}" title="Больше не магазин">×</button></td></tr>`
            ).join('')}\
            </table>`
          : ''
      }\
      ${
        M.length > 1
          ? HTM`<div class="row gap"><span class="small">Переложить</span><input type="number" min="1" value="1" id="amMvN" style="width:4.5rem">\
            <span class="small">из</span><select id="amMvA">${M.map(
              m => `<option value="${Ammo.id(m)}">${nm(m)} (${m.mag.cur})</option>`
            ).join('')}</select>\
            <span class="small">в</span><select id="amMvB">${M.map(
              (m, i) => `<option value="${Ammo.id(m)}"${i === 1 ? ' selected' : ''}>${nm(m)} (${m.mag.cur}/${m.mag.cap})</option>`
            ).join('')}\
            </select>\
            <button type="button" class="btn ghost sm" data-am="move|">Переложить</button></div>`
          : ''
      }\
      ${
        others.length
          ? HTM`<div class="row gap"><span class="small">Сделать магазином</span><select id="amNewI">${others
              .map(x => `<option value="${Ammo.id(x)}">${nm(x)}</option>`)
              .join('')}</select>\
            <input type="number" min="1" value="30" id="amNewC" style="width:4.5rem" title="Вместимость"><button type="button" class="btn ghost sm" data-am="mk|">Сделать</button>\
            </div>`
          : ''
      }\
      <p class="small muted">Магазином может быть обойма, колчан или пояс с патронами. Выстрел тратит заряженный магазин; атака дальним оружием на столе тратит \
      его сама.</p></details>`;
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-am]');
  if (!b || !Ammo.ctx) return;
  const { eq, save } = Ammo.ctx,
    [act, id] = b.dataset.am.split('|'),
    by = v => eq.find(x => Ammo.id(x) === v),
    q = s => document.querySelector(s);
  Ammo.open = true;
  if (act === 'shot') {
    const w = by(id),
      n = Number((q(`[data-am-n="${id}"]`) || {}).value) || 1,
      r = w ? Ammo.spend(eq, w, n) : null;
    if (!r) return;
    toast(r.ok ? `${w.name}: выстрелов ${n}, осталось ${r.left}` : `${w.name}: ${r.why}`, r.ok ? '' : 'bad');
    if (!r.ok) return;
  }
  if (act === 'unload' && by(id)) delete by(id).loaded;
  if (act === 'load') {
    const w = by(id),
      v = (q(`[data-am-sel="${id}"]`) || {}).value;
    if (!v) return;
    // магазин не может быть заряжен в два оружия сразу
    eq.forEach(x => {
      if (x.loaded === v) delete x.loaded;
    });
    w.loaded = v;
  }
  if (act === 'unmag') {
    eq.forEach(x => {
      if (x.loaded === id) delete x.loaded;
    });
    delete by(id).mag;
  }
  if (act === 'move') {
    const a = by((q('#amMvA') || {}).value),
      c = by((q('#amMvB') || {}).value);
    if (!a || !c || a === c) return toast('Выбери два разных магазина', 'bad');
    const n = Ammo.move(a, c, Number((q('#amMvN') || {}).value) || 0);
    toast(
      n > 0 ? `Переложено: ${n}` : n < 0 ? 'Типы боеприпасов разные — не смешиваются' : 'Нечего перекладывать или некуда',
      n > 0 ? '' : 'bad'
    );
  }
  if (act === 'newmag') {
    const w = by(id),
      cap = Ammo.cap(w) > 1 ? Ammo.cap(w) : 20, // у оружия без характеристики «Выстрелы» (луки, оружие D&D и PF2e) — колчан на 20, вместимость правится
      m = {
        id: uid(),
        name: 'Магазин: ' + (w.name || 'оружие'),
        qty: 1,
        weight: '0 lb',
        value: 0,
        equipped: true,
        mag: { cap, cur: cap, wpn: id },
      };
    eq.push(m);
    if (!Ammo.loaded(eq, w)) w.loaded = m.id;
  }
  if (act === 'mk') {
    const x = by((q('#amNewI') || {}).value),
      cap = Math.max(1, Number((q('#amNewC') || {}).value) || 1);
    if (x) x.mag = { cap, cur: cap, wpn: '' };
  }
  save();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (!t.dataset || !t.dataset.amF || !Ammo.ctx) return;
  const [id, k] = t.dataset.amF.split('|'),
    m = Ammo.ctx.eq.find(x => Ammo.id(x) === id);
  if (!m || !m.mag) return;
  Ammo.open = true;
  if (k === 'big') {
    if (t.checked) m.mag.big = true;
    else delete m.mag.big;
  } else if (k === 'kind') {
    if (t.value.trim()) m.mag.kind = t.value.trim();
    else delete m.mag.kind;
  } else if (k === 'wpn') m.mag.wpn = t.value;
  else m.mag[k] = Math.max(k === 'cap' ? 1 : 0, Number(t.value) || 0);
  m.mag.cur = Math.min(m.mag.cur, m.mag.cap);
  Ammo.ctx.save();
});
export { Ammo };
