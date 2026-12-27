import { GURPS4 } from './engine-gurps.js';
import { HTM, clone, esc } from './util.js';
// Качество и материал снаряжения GURPS при покупке: цена, вес, урон, точность, поправка к навыку.
// Обычная GURPS — Basic Set: качество оружия ближнего боя и метательного (с. 274), луков, арбалетов и духовых трубок (с. 277),
// огнестрельного (с. 280), серебряное оружие (с. 275), качество снаряжения для навыков (с. 345). Наценки складываются как
// «коэффициенты цены» (с. 345): цена = список × (1 + сумма надбавок); «отличное», «превосходное» и цельное серебро не сочетаются.
// Сеттинг (АвПП) — свои таблицы из rules.grades: цена = список × множитель материала × множитель качества.
// VTT Workshop © Sardor Isakhodjaev
const SEL = { q: '', m: '' };
const BASE = {
  src: 'Basic Set, с. 274–280, 345',
  quality: [
    { id: 'cheap', name: 'Дешевое', full: 'Дешевое (cheap)', for: 'оружие ближнего боя и метательное (с. 274)' },
    { id: '', name: 'Обычное', full: 'Обычное: цена из списка' },
    { id: 'good', name: 'Хорошее', full: 'Хорошее снаряжение (good)', for: 'снаряжение для навыков, кроме оружия и брони (с. 345)' },
    {
      id: 'fine',
      name: 'Отличное',
      full: 'Отличное (fine)',
      for: 'оружие ближнего боя и метательное (с. 274), луки и арбалеты (с. 277), огнестрельное (с. 280), снаряжение для навыков (с. 345)',
    },
    {
      id: 'vfine',
      name: 'Превосходное',
      full: 'Превосходное (very fine)',
      for: 'мечи и фехтовальное оружие (с. 274), огнестрельное (с. 280)',
    },
  ],
  materials: [
    { id: '', name: 'Обычный' },
    { id: 'silver', name: 'Серебро', for: 'оружие ближнего боя (с. 275)' },
    { id: 'coat', name: 'Посеребренное', for: 'оружие ближнего боя (с. 275)' },
  ],
};
const SWORD = ['Broadsword', 'Shortsword', 'Two-Handed Sword', 'Rapier', 'Saber', 'Smallsword', 'Main-Gauche'],
  NOQ = /Potion|Ointment|Powder|Pastille|Powerstone|Ammunition|Money|Clothing|Armor|Headgear|Gloves|Footwear|Shield|Suits/i;
// навыки оружия без штрафа: основной навык, а не замены со штрафом
const skillsOf = it => (it.weapons || []).flatMap(w => (w.defaults || []).filter(x => x.type === 'skill' && !x.modifier).map(x => x.name)),
  dtype = w => (String(w.damage || '').match(/\b(cut|imp|cr|pi\+\+|pi\+|pi-|pi|burn|tox|cor|fat)\b/) || [])[1] || '',
  tagsOf = it => (it.tags || []).join(' ');
const setting = S => ((((S || {}).lib || {}).setting || {}).rules || {}).grades || null;
const tables = S => setting(S) || BASE;
// вид предмета обычной GURPS для правил качества
function kindOf(it) {
  const sk = skillsOf(it),
    W = it.weapons || [],
    tg = tagsOf(it);
  if (sk.some(n => /^(Guns|Gunner)/.test(n))) return 'gun';
  if (sk.some(n => /^(Bow|Crossbow|Blowpipe)$/.test(n))) return 'bow';
  if (W.length || /AmmoType:(Arrow|Bolt)/.test(tg)) return 'melee';
  if (NOQ.test(tg)) return '';
  // качество снаряжения (с. 345) — только у того, чем пользуются для бросков навыков
  return /basic equipment|skill/i.test(it.notes || '') ? 'gear' : '';
}
// обычная GURPS: надбавки к цене и эффекты выбранного качества и материала для предмета
function baseEffect(it, q, m) {
  const k = kindOf(it),
    tl = Number(it.tl) || 0,
    hi = tl >= 7,
    sk = skillsOf(it),
    W = it.weapons || [],
    sword = sk.some(n => SWORD.includes(n)),
    blade = sword || sk.includes('Knife'),
    cuts = W.some(w => dtype(w) === 'cut'),
    r = { cf: 0, notes: [], dmg: {}, acc: 0, rng: 1, q: '', m: '' };
  const Q = (id, cf, note, extra = {}) => {
    r.q = id;
    r.cf += cf;
    if (note) r.notes.push(note);
    Object.assign(r, extra);
  };
  if (m && k === 'melee') {
    r.m = m;
    if (m === 'silver') {
      r.cf += 19;
      r.notes.push('серебро: поломка как у дешевого оружия (B275)');
    } else {
      r.cf += 2;
      r.notes.push('посеребренное: по уязвимым к серебру множитель ран ниже — ×2 → ×1,5, ×3 → ×2, ×4 → ×3 (B275)');
    }
  }
  const solid = r.m === 'silver';
  if (k === 'melee') {
    if (q === 'cheap') Q(q, hi ? -0.8 : -0.6, 'дешевое: +2 к шансу поломки; при метании −1 к точности (B274)');
    if (q === 'fine' && !solid && !hi)
      Q(q, blade ? 3 : cuts ? 9 : 2, 'отличное: −1 к шансу поломки; +1 к режущему и проникающему урону (B274)', {
        dmg: { cut: 1, imp: 1 },
      });
    if (q === 'vfine' && !solid && sword)
      Q(q, hi ? 3 : 19, 'превосходное: −2 к шансу поломки; +2 к режущему и проникающему урону (B274)', { dmg: { cut: 2, imp: 2 } });
  }
  if (k === 'bow' && q === 'fine') Q(q, 3, 'отличное: половинная и предельная дальность +20% (B277)', { rng: 1.2 });
  if (k === 'gun') {
    if (q === 'fine') Q(q, 1, 'отличное: +1 к точности, +1 к порогу осечки (B280)', { acc: 1 });
    if (q === 'vfine') Q(q, 4, 'превосходное: +2 к точности, +1 к порогу осечки (B280)', { acc: 2 });
  }
  if (k === 'gear') {
    if (q === 'good') Q(q, 4, 'хорошее снаряжение: +1 к навыку (B345)');
    if (q === 'fine') Q(q, 19, 'отличное снаряжение: +2 к навыку (B345)');
  }
  return { mult: Math.max(0, 1 + r.cf), notes: r.notes, dmg: r.dmg, adr: {}, acc: r.acc, rng: r.rng, wsk: 0, wt: 1, q: r.q, m: r.m };
}
// сеттинг: множители и эффекты из таблиц rules.grades
function setEffect(T, it, q, m) {
  const food = /Еда и жилье|Ездовые животные/.test(tagsOf(it)),
    isW = (it.weapons || []).length > 0,
    isA = it.kind === 'armor',
    isS = it.kind === 'shield',
    // fixM — металл уже в самой записи (ружья инженеров по рецептам: цена, урон и вес с ним): другой материал не выбирается
    metal = !it.fixM && /Металл/.test(it.notes || '') && (isW || isA || isS),
    r = { mult: 1, notes: [], dmg: {}, adr: {}, acc: 0, rng: 1, wsk: 0, wt: 1, q: '', m: '' };
  const add = o => Object.keys(o || {}).forEach(k => (r.dmg[k] = (r.dmg[k] || 0) + o[k]));
  // качество меняет цену и свойства только у оружия, доспехов и щитов (путеводитель АвПП 11.2, как gradable в avpp-craft.js):
  // у кирки, колчана, стрел и прочих вещей цена и вес обычные (решение автора 09.12.2026)
  const Qr = !food && (isW || isA || isS) && T.quality.find(x => x.id && x.id === q),
    // щит с ударом щитом (weapons) — все равно щит: материал правит его СП, а не урон удара, «только для оружия» ему не подходит
    asW = isW && !isS,
    Mr = metal && T.materials.find(x => x.id && x.id === m && !(x.weaponOnly && !asW));
  if (Qr) {
    r.q = Qr.id;
    // легендарное (АвПП): не продается — цены нет, множитель не применяется
    if (Qr.mult != null) r.mult *= Qr.mult;
    if (isA || isS) Object.keys(Qr.adr || {}).forEach(k => (r.adr[k] = (r.adr[k] || 0) + Qr.adr[k]));
    // вес по качеству (АвПП): чем лучше сделано, тем легче; у серого тяжелее (решение автора 06.12.2026)
    if (Qr.wt && (isA || isS || isW)) r.wt *= Qr.wt;
    if (isW) {
      r.wsk += Qr.wsk || 0;
      add(Qr.dmg);
      // дальность дальнобойного оружия (АвПП): серое ×0,9, зеленое ×1,1, синее ×1,2, фиолетовое ×1,3; у остальных качеств ×1
      if (Qr.range && (it.weapons || []).some(w => /\d/.test(w.range || ''))) {
        r.rng = Qr.range;
        r.notes.push('дальность ×' + String(Qr.range).replace('.', ','));
      }
    }
    const n = (isW && Qr.wnote) || Qr.note || (!isW && Qr.name.toLowerCase() + ' качество');
    if (n) r.notes.push(n);
  }
  if (Mr) {
    r.m = Mr.id;
    r.mult *= Mr.mult;
    r.wt *= Mr.wt || 1;
    if (asW) add(Mr.dmg);
    else if (isA || isS) Object.keys(Mr.adr || {}).forEach(k => (r.adr[k] = (r.adr[k] || 0) + Mr.adr[k]));
    const n = asW ? Mr.wnote : Mr.anote;
    if (n) r.notes.push(n);
  }
  return r;
}
// fixQ — предмет всегда с этим качеством (каменный молот АвПП — серое): выбор качества на него не действует
const effect = (S, it, q = SEL.q, m = SEL.m) => (setting(S) ? setEffect(setting(S), it, it.fixQ || q, m) : baseEffect(it, q, m));
// «sw+3 cr» → «sw+4 cr»: поправка к урону по типу урона
const bump = (dmg, by) => {
  const t = String(dmg || ''),
    ty = (t.match(/\b(cut|imp|cr|pi\+\+|pi\+|pi-|pi|burn|tox|cor|fat)\b/) || [])[1] || '',
    n = (by.all || 0) + (by[ty] || 0),
    m = t.match(/^\s*((?:sw|thr|\d+d(?:\d+)?))\s*([+-]\s*\d+)?(.*)$/i);
  if (!n || !m) return t;
  const v = Number((m[2] || '0').replace(/\s/g, '')) + n;
  return (m[1] + (v ? (v > 0 ? '+' : '') + v : '') + ' ' + m[3].trim()).trim();
};
// дальность «x15/x20» или «100/600» с множителем (числа в обоих видах)
// «100/1,500» (GCS): запятая перед тремя цифрами — разряды тысяч, а не дробь
const scaleRange = (s, k) =>
  String(s || '')
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
    .replace(/\d+(?:[.,]\d+)?/g, a => String(Math.round(parseFloat(a.replace(',', '.')) * k * 100) / 100));
const fmtN = x => String(Math.round(x * 100) / 100).replace('.', ',');
// в «notes» записи стоят «Вес N кг», «СП N/M», «Урон …», «Дальность …» — после качества и материала пересчитываются, чтобы карточка совпадала с итогом
const notesFix = (it, o, f) => {
  let n = String(o.notes || '');
  const wm = String(o.weight || '').match(/^([\d.,]+)\s*(kg|кг)/i);
  if (f.wt !== 1 && wm) n = n.replace(/Вес\s*[\d.,]+\s*кг/, 'Вес ' + fmtN(parseFloat(wm[1].replace(',', '.'))) + ' кг');
  if (it.kind === 'armor' && o.dr && Object.keys(f.adr || {}).length) {
    const a1 = torsoSP(o);
    n = n.replace(/СП (\d+)(?:\/(\d+))?/, (s, a, b) => 'СП ' + a1 + (b != null ? '/' + Math.max(0, a1 + Number(b) - Number(a)) : ''));
  }
  const disp = s =>
    String(s || '')
      .replace(/(\d)d\b/, '$1к')
      .replace(/-/g, '−');
  const pairs = [];
  (it.weapons || []).forEach((w, i) => {
    const d1 = ((o.weapons || [])[i] || {}).damage;
    if (d1 && d1 !== w.damage) pairs.push([disp(w.damage), disp(d1)]);
  });
  if (pairs.length)
    n = n.replace(/Урон [^;]+/, seg => {
      const keys = [...new Set(pairs.map(x => x[0]))].sort((x, y) => y.length - x.length),
        map = Object.fromEntries(pairs);
      return seg.replace(new RegExp(keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g'), k => map[k]);
    });
  if (f.rng && f.rng !== 1) n = n.replace(/Дальность\s*([^;]+)/, (s, r) => 'Дальность ' + scaleRange(r, f.rng).replace(/\./g, ','));
  return n;
};
// СП доспеха с поправками материала (adr: all — ко всей СП, остальные ключи — СП только против этого вида урона): в расчет куклы идет через dr
const armorDr = (dr, adr) => {
  const out = dr.map(z => ({ ...z, loc: [...(z.loc || [])] }));
  for (const z of dr) {
    if (!(Number(z.n) > 0) || z.spec) continue;
    const i = dr.indexOf(z);
    if (adr.all) out[i].n = Math.max(1, z.n + adr.all); // поправка не опускает СП ниже 1
    for (const k of Object.keys(adr)) if (k !== 'all') out.push({ loc: [...(z.loc || [])], n: adr[k], spec: k });
  }
  return out;
};
// СП торса из записи dr (только обычная, без видов урона): для подписи у доспеха
const torsoSP = it =>
  ((it && it.dr) || []).filter(z => !z.spec && (z.loc || []).includes('torso')).reduce((n, z) => n + (Number(z.n) || 0), 0);
// стартовое снаряжение АвПП: оружие, доспехи и щиты — серое качество; металлическое — еще и медь (сама запись библиотеки не меняется)
const startGrade = (S, it) => {
  const T = setting(S);
  if (!T || !(T.quality || []).some(x => x.id === 'gray')) return it;
  if (!((it.weapons || []).length || it.kind === 'armor' || it.kind === 'shield')) return it;
  return GR.make(S, it, 'gray', 'copper');
};
const GR = {
  SEL,
  start: (S, it) => startGrade(S, it),
  sp: torsoSP,
  tables,
  effect,
  // запись таблицы по id: для подписи на листе
  label(S, it) {
    const T = tables(S),
      g = it.grade || {},
      Q = T.quality.find(x => x.id && x.id === g.q),
      M = T.materials.find(x => x.id && x.id === g.m);
    const t = [Q && Q.name.toLowerCase(), M && M.name.toLowerCase()].filter(Boolean).join(', ');
    // у доспеха с качеством или материалом — итоговая СП торса
    return { text: t && it.kind === 'armor' && torsoSP(it) ? t + ' · СП ' + torsoSP(it) : t, color: Q ? Q.color : '' };
  },
  // выбран материал, а предмету он не подходит (сеттинг: только металлическое оружие, доспехи и щиты; GURPS: только оружие ближнего боя) — пометка
  miss(S, it) {
    if (it.fixQ && SEL.q !== it.fixQ) {
      const Q = tables(S).quality.find(x => x.id === it.fixQ);
      return `<small class="gr-tag gr-no">всегда ${esc(((Q && Q.name) || '').toLowerCase())}</small>`;
    }
    if (!SEL.m) return '';
    if (it.fixM && setting(S) && SEL.m !== it.fixM) {
      const M0 = tables(S).materials.find(x => x.id === it.fixM);
      return `<small class="gr-tag gr-no">всегда ${esc(((M0 && M0.name) || '').toLowerCase())}</small>`;
    }
    const f = effect(S, it);
    if (f.m) return '';
    const M = tables(S).materials.find(x => x.id && x.id === SEL.m);
    if (!M) return '';
    const why = setting(S)
      ? M.weaponOnly
        ? 'только для металлического оружия'
        : 'только для металлического оружия, доспехов и щитов'
      : 'только для оружия ближнего боя';
    return ` <small class="gr-tag gr-no" data-tip="Материал меняет цену и свойства ${esc(why)} — у этого предмета цена обычная">${esc(M.name.toLowerCase())} не подходит</small>`;
  },
  tag(S, it) {
    const l = GR.label(S, it);
    return l.text ? ` <small class="gr-tag"${l.color ? ` style="color:${l.color}"` : ''}>${esc(l.text)}</small>` : '';
  },
  // предмет персонажа из записи библиотеки с выбранным качеством и материалом; сама запись не меняется
  make(S, it, q = SEL.q, m = SEL.m) {
    const f = effect(S, it, q, m);
    if (!f.q && !f.m) return it;
    const o = clone(it),
      n = Number(String(o.value ?? '').replace(/[^\d.]/g, '')) || 0,
      v = Math.round(n * f.mult * 100) / 100;
    o.value = typeof it.value === 'number' ? v : String(v);
    if (f.wt !== 1) {
      const w = String(o.weight || '').match(/^([\d.,]+)\s*(.*)$/);
      if (w) o.weight = `${Math.round(parseFloat(w[1].replace(',', '.')) * f.wt * 100) / 100} ${w[2] || 'lb'}`.trim();
    }
    for (const w of o.weapons || []) {
      w.damage = bump(w.damage, f.dmg);
      // дальность запекается в запись (как урон); rangeK — признак, что поправка уже внесена
      if (f.rng && f.rng !== 1 && /\d/.test(w.range || '')) {
        w.range = scaleRange(w.range, f.rng);
        w.rangeK = f.rng;
      }
      if (f.acc && w.accuracy) w.accuracy = String(w.accuracy).replace(/^\d+/, a => Number(a) + f.acc);
    }
    if (f.wsk) o.wsk = f.wsk;
    if (o.dr && Object.keys(f.adr || {}).length) o.dr = armorDr(o.dr, f.adr);
    o.grade = { q: f.q, m: f.m };
    // щит: СП щита стоит в тексте записи («СП / ЕЖ щита 5/20») — поправка материала ко всей СП правит число
    if (it.kind === 'shield' && f.adr && f.adr.all)
      o.notes = String(o.notes || '').replace(
        /(СП \/ ЕЖ щита\s*)(\d+)/,
        (m, a, n) => a + Math.max(Number(n) > 0 ? 1 : 0, Number(n) + f.adr.all)
      );
    o.notes = notesFix(it, o, f);
    if (f.notes.length) o.notes = [o.notes, f.notes.join('; ')].filter(Boolean).join('; ');
    return o;
  },
  // меняет ли вещь хоть какое-нибудь качество или материал (доспеху по Basic Set — нет): иначе панель в карточке не нужна
  fits: (S, it) =>
    [
      ['quality', 'q'],
      ['materials', 'm'],
    ].some(([k, a]) => tables(S)[k].some(x => x.id && effect(S, it, a === 'q' ? x.id : '', a === 'm' ? x.id : '')[a])),
  // панель выбора над списком лавки
  // it — вещь карточки: панели нет, если ни одно качество и материал ее не меняет
  bar(S, it) {
    if (it && !GR.fits(S, it)) return '';
    const T = tables(S);
    return HTM`<div class="gr-bar" data-tip="${esc(T.src || '')}"><span class="gr-l">Качество</span><span class="gr-q">${T.quality
      .filter(x => !x.nosale)
      .map(
        x =>
          `<button type="button" class="gr-c${SEL.q === x.id ? ' on' : ''}" data-grq="${x.id}" ${x.color ? ` style="--gr:${x.color}"` : ''} data-tip="${esc(
            (x.full || x.name) + (x.for ? ' — ' + x.for : '') + (x.mult ? ' · цена ×' + String(x.mult).replace('.', ',') : '')
          )}">${esc(x.name)}</button>`
      )
      .join(
        ''
      )}</span><label class="gr-m"><span class="gr-l">Материал</span>${(M0 => (M0 && M0.icon ? `<img class="g-ic g-art" src="${esc(M0.icon)}" alt="">` : ''))(T.materials.find(x => x.id === SEL.m))}<select data-grm="1">${T.materials
      .map(
        x =>
          `<option value="${x.id}"${SEL.m === x.id ? ' selected' : ''}>${esc(x.name)}${x.mult && x.mult !== 1 ? ' ×' + String(x.mult).replace('.', ',') : ''}</option>`
      )
      .join('')}</select></label></div>${
      SEL.q || SEL.m
        ? `<p class="small muted gr-h">${[T.quality.find(x => x.id === SEL.q), T.materials.find(x => x.id === SEL.m)]
            .filter(x => x && x.id && x.for)
            .map(x => esc(x.name) + ' — ' + esc(x.for) + '. ')
            .join('')}Цены в списке пересчитаны. Если качество или материал предмету не подходят, цена остается обычной.</p>`
        : ''
    }`;
  },
  // обработка нажатий панели: true, если выбор изменился и список надо перерисовать
  pick(t) {
    const b = t.closest && t.closest('[data-grq]');
    if (b) {
      SEL.q = b.dataset.grq;
      return true;
    }
    if (t.matches && t.matches('[data-grm]')) {
      SEL.m = t.value;
      return true;
    }
    return false;
  },
};
GURPS4.Grade = GR;
