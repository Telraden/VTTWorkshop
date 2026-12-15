// Вид оружия и доспеха для фильтров лавки (компендиум, тип «Предметы») в GURPS и АвПП — только по данным записи:
// класс оружия — по навыку режимов атаки (первый навык без штрафа), хват — по СЛ с † и ‡ (B270: двумя руками)
// и режимам «2-handed»; части тела доспеха — по СП (dr.loc), материал — поле mat у вещи АвПП или
// rules.gurpsEquip.mat у вещи GURPS (tools/avpp-shop-dedupe.js). Числа правил здесь не считаются.
// VTT Workshop © Sardor Isakhodjaev

// класс оружия: ключ, подпись, навыки (английские имена GURPS и свои навыки АвПП)
export const WCLS = [
  ['sword', 'Мечи', /^(Broadsword|Shortsword|Two-Handed Sword|Rapier|Saber|Smallsword|Force Sword|Рассекатель чар)/i],
  ['knife', 'Ножи и кинжалы', /^(Knife|Main-Gauche)\b/i],
  ['axe', 'Топоры', /^(Axe\/Mace|Two-Handed Axe\/Mace)$/i],
  ['mace', 'Булавы и молоты', /^(Axe\/Mace|Two-Handed Axe\/Mace)$/i],
  ['flail', 'Цепы и кистени', /^(Flail|Two-Handed Flail)$/i],
  ['pole', 'Древковое', /^Polearm$/i],
  ['spear', 'Копья', /^(Spear|Lance)$/i],
  ['staff', 'Посохи и шесты', /^Staff$/i],
  ['fist', 'Кулачное', /^(Brawling|Boxing|Karate|Garrote)$/i],
  ['whip', 'Кнуты', /^(Whip|Kusari)$/i],
  ['bow', 'Луки', /^Bow$/i],
  ['xbow', 'Арбалеты', /^Crossbow$/i],
  ['gun', 'Огнестрельное', /^(Guns|Gunner|Beam Weapons|Liquid Projector|Artillery)/i],
  ['throw', 'Метательное', /^(Thrown Weapon|Throwing|Bolas|Lasso|Net|Sling)/i],
  ['wand', 'Жезлы', /^Жезл/i],
];
// части тела — как на кукле брони (ключи СП GURPS; правая и левая сторона — в той же части)
export const PARTS = [
  ['head', 'Голова', ['skull', 'face', 'eye', 'eyes']],
  ['neck', 'Шея', ['neck']],
  ['torso', 'Торс', ['torso', 'vitals', 'chest', 'abdomen']],
  ['arm', 'Руки', ['arm', 'arms', 'rarm', 'larm']],
  ['hand', 'Кисти', ['hand', 'hands', 'rhand', 'lhand']],
  ['groin', 'Пах', ['groin']],
  ['leg', 'Ноги', ['leg', 'legs', 'rleg', 'lleg']],
  ['foot', 'Ступни', ['foot', 'feet', 'rfoot', 'lfoot']],
];
export const MATS = [
  ['cloth', 'Ткань'],
  ['leather', 'Кожа'],
  ['mail', 'Кольчуга'],
  ['plate', 'Латы'],
];
export const HANDS = [
  ['one', 'Одной рукой'],
  ['two', 'Двумя руками'],
];

// навык режима: без штрафа; если такого нет (трезубец, копье всадника, лом) — с самым малым штрафом
const skillOf = w => {
  const L = (w.defaults || []).filter(x => x && x.type === 'skill' && x.name);
  const d = L.find(x => !x.modifier) || L.sort((a, b) => Math.abs(Number(a.modifier) || 0) - Math.abs(Number(b.modifier) || 0))[0];
  return d ? String(d.name || '') : '';
};
const FIST = /^(Brawling|Boxing|Karate)$/i,
  AXE = /^(Axe\/Mace|Two-Handed Axe\/Mace)$/i;
// материал доспеха GURPS по английскому названию (у вещей GCS поля материала нет; у АвПП — mat из данных)
const MAT_RE = [
  ['plate', /\bPlate\b|Breastplate|Corselet/i],
  ['mail', /\bMail\b/i],
  ['leather', /\bLeather\b|\bHide\b|Buff Coat/i],
  ['cloth', /\bCloth\b|Padded|Quilted|Gambeson/i],
];
const isArmor = r =>
  (Array.isArray(r.dr) && r.dr.length) ||
  r.kind === 'armor' ||
  (r.tags || []).some(t => /Body Armor|Limb Armor|Headgear|Gloves|Footwear/.test(t));

// r — запись библиотеки (e.raw), S — система (для rules.gurpsEquip.mat). Кэш — снаружи записи: запись копируется персонажу.
const CACHE = new WeakMap();
export const gearOf = (r, S) => {
  if (!r || typeof r !== 'object') return null;
  if (CACHE.has(r)) return CACHE.get(r);
  const tags = r.tags || [],
    W = (Array.isArray(r.weapons) ? r.weapons : []).filter(w => w && !/^Shield/i.test(skillOf(w)) && w.block === undefined),
    out = { w: [], hands: '', mat: '', parts: [] };
  const missile = r.kind === 'ranged' || tags.includes('Missile Weapon');
  if (W.length && !tags.includes('Shield') && r.kind !== 'shield') {
    const cls = new Set();
    let one = false,
      two = false;
    // удар рукоятью или кулаком у меча (Hilt Punch) класс не задает, если у вещи есть другие режимы
    const notFist = W.some(x => skillOf(x) && !FIST.test(skillOf(x)));
    // Топор/Булава — один навык: есть рубящий режим под ним — топор (метательный топорик с дробящим первым режимом тоже)
    const axeCut = W.some(x => AXE.test(skillOf(x)) && /\bcut\b/.test(String(x.damage || '')));
    // класс — по навыку первого режима (у шеста запасной режим «Двуручный меч» класс не меняет); дубинка под навыком
    // Короткий меч (B273) без рубящего и проникающего урона — к булавам; метательное — у дальнобойного с режимом броска
    let main = '';
    for (const w of W) {
      const sk = skillOf(w);
      for (const [k, , re] of WCLS) {
        if (!re.test(sk)) continue;
        // Топор/Булава — один навык: рубящий урон у вещи — топор, иначе булава или молот (клевец тоже)
        if (k === 'axe' && !axeCut) continue;
        if (k === 'mace' && axeCut) continue;
        if (k === 'fist' && notFist) continue;
        // бросок у рукопашного (булава, B271) не делает вещь метательной: только у дальнобойного оружия
        if (k === 'throw') {
          if (missile) cls.add(k);
          continue;
        }
        if (!main) main = k === 'sword' && W.every(x => !/\b(cut|imp|pi[+-]*)\b/.test(String(x.damage || ''))) ? 'mace' : k;
      }
      // огнестрел — по † и ‡ в СЛ (B270): пистолеты одной рукой, винтовки двумя; лук, арбалет и праща — двумя
      if (w.ranged && /^(Bow|Crossbow|Sling)/i.test(sk)) two = true;
      else if (/[†‡]/.test(String(w.strength || '')) || /2-handed|two-handed|двуруч/i.test(String(w.usage || '') + ' ' + sk)) two = true;
      else if (!w.ranged || /^(Thrown Weapon|Throwing|Bolas|Lasso|Net|Guns|Beam Weapons|Liquid Projector|Жезл)/i.test(sk)) one = true;
    }
    if (main) cls.add(main);
    out.w = [...cls];
    out.hands = one && two ? 'both' : two ? 'two' : one ? 'one' : '';
  }
  if (isArmor(r) && !tags.includes('Shield') && r.kind !== 'shield') {
    const locs = new Set((r.dr || []).flatMap(d => (d && d.n > 0 ? d.loc || [] : [])));
    out.parts = PARTS.filter(([, , L]) => L.some(l => locs.has(l))).map(([k]) => k);
    const GM = ((((S && S.lib && S.lib.setting) || {}).rules || {}).gurpsEquip || {}).mat || {};
    out.mat = r.mat || GM[r.id] || (MAT_RE.find(([, re]) => re.test(String(r.name || ''))) || [''])[0];
    out.armor = true;
  }
  const v = out.w.length || out.hands || out.armor ? out : null;
  CACHE.set(r, v);
  return v;
};
