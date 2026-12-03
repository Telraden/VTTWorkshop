import { GURPS4 } from './engine-gurps.js';
// Распознавание персонажа Warcraft АвПП при импорте из gmentor (.xml) и GCS (.gcs): раса и класс по чертам, навыкам и заклинаниям шаблона,
// запас сил (мана, Ярость…) отдельным счетчиком, привязка списка заклинаний к ресурсу.
// Файл из gmentor приходит как обычный GURPS без расы и класса из сеттинга: без этого класс не выбран, запас не распознан и «Общий пул» платится из ЕУ.
// VTT Workshop © Sardor Isakhodjaev

const NOT_SPELL = /^(Ярость|Концентрация|Кураж)$/;
const norm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+\d+(\s*\(|$)/g, '$1') // «Запас сил 1 (Мана)» → «запас сил (мана)»
    .replace(/\s+/g, ' ')
    .trim();
const nameKeys = t => {
  const out = new Set();
  const er = GURPS4.reservesOf ? GURPS4.reservesOf({ traits: [t] }) : [];
  // запас сил сравнивается только по названию запаса (мана, Ярость…): «Energy Reserve (Mana)» = «Запас сил 1 (Мана)»
  if (er.length) return out.add('er:' + norm(er[0].name));
  for (const x of [t.name, t.en, t.ru, ((t.third_party || {}).gmentor || {}).loc]) {
    if (!x) continue;
    out.add(norm(x));
    out.add(norm(x).replace(/\s*\(.*\)\s*$/, ''));
  }
  return out;
};
// ключи записей персонажа
const keysOf = (L, withEr = true) => {
  const set = new Set();
  for (const t of L || []) for (const k of nameKeys(t)) if (withEr || !k.startsWith('er:')) set.add(k);
  return set;
};
const skillKeys = L => {
  const set = new Set();
  for (const s of L || []) [s.name, s.en, s.ru].filter(Boolean).forEach(x => set.add(norm(x)));
  return set;
};
const spellKeys = L => {
  const set = new Set();
  for (const s of L || []) [s.name, s.en, s.ru].filter(Boolean).forEach(x => set.add(norm(x)));
  return set;
};
const flat = L => (L || []).flatMap(x => (x.children ? flat(x.children) : [x]));

// d — данные персонажа GURPS после fromGCS/fromGMX, SA — система АвПП с загруженной библиотекой, name — имя персонажа
// → { race, cls, cands, evidence } или null, если на АвПП не похоже
function detect(SA, d, name = '') {
  const X = ((SA || {}).lib || {}).setting;
  if (!X || !Array.isArray(X.classes)) return null;
  const T = keysOf(flat(d.traits)),
    Sk = skillKeys(flat(d.skills)),
    Sp = spellKeys(flat(d.spells)),
    nm = norm(name);
  // раса: контейнер «раса» в файле или совпадение черт шаблона
  let race = null,
    raceStrong = false;
  const rn = norm(d.raceName || '');
  if (rn) {
    const R = X.races.find(r => norm(r.name) === rn || norm(r.id) === rn);
    if (R) ((race = R), (raceStrong = true));
  }
  if (!race) {
    let best = [0, null];
    for (const R of X.races) {
      const names = (R.traits || []).map(t => nameKeys({ name: t.name })).filter(s => s.size);
      if (!names.length) continue;
      const hit = names.filter(s => [...s].some(k => T.has(k))).length;
      if (hit >= 3 && hit / names.length >= 0.5 && hit > best[0]) best = [hit, R];
    }
    if (best[1]) race = best[1];
    // в имени профиля «АвПП раса — Дворф»
    if (!race && /авпп раса/.test(nm)) race = X.races.find(r => nm.includes(norm(r.name))) || null;
  }
  // класс: черты шаблона, навыки, заклинания, имя профиля
  const sc = [];
  for (const K of X.classes) {
    const tk = (K.traits || []).map(t => nameKeys({ name: t.name }));
    const tHit = tk.filter(s => [...s].some(k => T.has(k))).length;
    const sHit = (K.skills || []).filter(s => [s.name, s.en].filter(Boolean).some(x => Sk.has(norm(x)))).length;
    const spNames = [...(K.spells || []).flatMap(x => [...(x.en || []), ...(x.list || []).map(l => l.en).filter(Boolean)])];
    const pHit = spNames.filter(x => Sp.has(norm(x))).length;
    const byName = nm && (nm.includes(norm('АвПП класс — ' + K.name)) || nm.includes(norm(K.name))) ? 1 : 0;
    const score = tHit * 3 + sHit + pHit * 0.5 + byName * 5;
    sc.push({ K, tHit, sHit, pHit, byName, score });
  }
  sc.sort((a, b) => b.score - a.score);
  const top = sc[0];
  const classOk = top && ((top.tHit >= 2 && top.sHit >= 2) || top.byName || (top.tHit >= 3 && top.score >= 9));
  if (!classOk && !raceStrong && !race) return null;
  // равные по очкам — на выбор
  const cands = classOk ? sc.filter(x => x.score >= top.score - 0.01 && x.score > 0).map(x => x.K) : [];
  return {
    race: race ? race.id : '',
    raceName: race ? race.name : '',
    cls: classOk && cands.length === 1 ? top.K.id : '',
    clsName: classOk && cands.length === 1 ? top.K.name : '',
    cands: cands.length > 1 ? cands.map(k => ({ id: k.id, name: k.name })) : [],
    evidence: {
      race: raceStrong ? 'контейнер расы' : race ? 'черты расы' : '',
      cls: classOk ? `черт ${top.tHit}, навыков ${top.sHit}, заклинаний ${top.pHit}` : '',
    },
  };
}

// применить результат: origin, раса, метки шаблона у совпавших черт, запасы, привязка списка заклинаний к ресурсу
// pick — выбранный класс из cands (id), spellRes — выбранный ресурс заклинаний (имя запаса) или ''
function apply(SA, d, det, pick = '') {
  const X = ((SA || {}).lib || {}).setting;
  if (!X || !det) return d;
  const cls = det.cls || pick;
  d.origin = { ...(d.origin || {}), ...(det.race ? { race: det.race } : {}), ...(cls ? { cls } : {}) };
  const R = X.races.find(r => r.id === det.race),
    K = X.classes.find(k => k.id === cls);
  if (R) d.raceName = R.name;
  // черты шаблона получают метку: при смене класса или расы они заменятся целиком, а не продублируются
  const mark = (tpl, src) => {
    const want = (src || []).map(t => nameKeys({ name: t.name }));
    for (const t of flat(d.traits)) {
      if (t.tpl) continue;
      const k = nameKeys(t);
      if (want.some(s => [...s].some(x => k.has(x)))) t.tpl = tpl;
    }
  };
  if (K) mark('class', K.traits);
  if (R) mark('race', R.traits);
  if (GURPS4.calc) GURPS4.calc(d); // создает счетчики запасов (d.res)
  return d;
}

// ресурсы, которыми можно платить за заклинания
const spellResources = d => (d.res || []).filter(r => r.rsv && !NOT_SPELL.test(r.name)).map(r => r.name);
function bindSpells(d, name) {
  if (name) d.spellRes = name;
  else delete d.spellRes;
  return d;
}

Object.assign(GURPS4, { avppDetect: detect, avppApply: apply, spellResources, bindSpells });
export const ImportAvpp = { detect, apply, spellResources, bindSpells };
