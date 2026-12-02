// Картограф: типы уровней подземелья. У каждого — настройки генератора (размеры комнат, формы, коридоры, двери, центральный зал, петли),
// назначение комнат по роли (зал, большая, средняя, малая, тупик), материалы пола комнат и коридоров, свет и «заброшенность».
// Чистые данные и функции без DOM: назначение комнат и места на стенах считаются здесь, расстановка предметов — в house-gen.js и mapmaker.js.
// Числа подобраны на глаз под вид карты — это не правила игры.
// VTT Workshop © Sardor Isakhodjaev
import { rnd } from './mapmaker-gen.js';

// назначение комнат (ключи TYPES в house-gen.js). роли: hub — центральный зал, large — большая, mid — средняя, small — малая,
// dead — тупик (один проход). Каждый список — варианты по весу (повтор имени = вес)
const LEVELS = {
  fortress: {
    name: 'Крепость',
    p: {
      kind: 'rooms',
      rooms: 'many',
      rsize: 'normal',
      clen: 'short',
      cw: 1,
      layout: 'branch',
      doors: 'many',
      shapes: ['square', 'square', 'square', 'hall', 'ell'],
      rough: 0,
      hub: true,
      loops: 0.35,
    },
    roles: {
      hub: ['greathall'],
      large: ['barracks', 'barracks', 'hall', 'armory'],
      mid: ['guard', 'guard', 'kitchen', 'smithy', 'armory', 'study'],
      small: ['storage', 'storage', 'prison', 'bedroom', 'privy'],
      dead: ['treasury', 'prison', 'storage'],
    },
    floor: {
      room: 'tx_gnd_slab_l',
      hall: 'tx_gnd_slab_d',
      alt: { smithy: 'tx_gnd_slab_d', kitchen: 'tx_gnd_cobble', bedroom: 'tx_gnd_planks', study: 'tx_gnd_planks', treasury: 'tx_gnd_pave' },
    },
    light: 'torch',
    ruin: 0,
  },
  cellar: {
    name: 'Подвал',
    p: {
      kind: 'rooms',
      rooms: 'many',
      rsize: 'normal',
      clen: 'short',
      cw: 1,
      layout: 'branch',
      doors: 'many',
      shapes: ['square', 'square', 'ell'],
      rough: 0,
      hub: false,
      loops: 0.25,
    },
    roles: {
      hub: ['storage'],
      large: ['storage', 'lab'],
      mid: ['storage', 'storage', 'lab', 'kitchen'],
      small: ['storage', 'storage', 'lair'],
      dead: ['treasury', 'storage'],
    },
    floor: { room: 'tx_gnd_dirt', hall: 'tx_gnd_cobble', alt: { lab: 'tx_gnd_slab_d', kitchen: 'tx_gnd_cobble' } },
    light: 'torch-few',
    ruin: 1,
  },
  crypt: {
    name: 'Склеп',
    p: {
      kind: 'rooms',
      rooms: 'many',
      rsize: 'normal',
      clen: 'short',
      cw: 1,
      layout: 'winding',
      doors: 'mid',
      shapes: ['square', 'cross', 'hall', 'square'],
      rough: 0,
      hub: true,
      loops: 0.2,
    },
    roles: {
      hub: ['crypt'],
      large: ['crypt', 'temple'],
      mid: ['crypt', 'crypt', 'ossuary', 'temple'],
      small: ['ossuary', 'crypt', 'prison'],
      dead: ['treasury', 'ossuary', 'lab'],
    },
    floor: {
      room: 'tx_gnd_slab_d',
      hall: 'tx_gnd_gravel',
      alt: { ossuary: 'tx_gnd_dirt', treasury: 'tx_gnd_slab_l', temple: 'tx_gnd_slab_l' },
    },
    light: 'brazier',
    ruin: 2,
  },
  temple: {
    name: 'Храм',
    p: {
      kind: 'rooms',
      rooms: 'mid',
      rsize: 'wide',
      clen: 'short',
      cw: 2,
      layout: 'branch',
      doors: 'mid',
      shapes: ['square', 'hall', 'cross', 'round'],
      rough: 0,
      hub: true,
      loops: 0.3,
    },
    roles: {
      hub: ['temple'],
      large: ['temple', 'library', 'hall'],
      mid: ['library', 'study', 'lab', 'bedroom'],
      small: ['bedroom', 'storage', 'study'],
      dead: ['treasury', 'library'],
    },
    floor: {
      room: 'tx_gnd_slab_l',
      hall: 'tx_gnd_pave',
      alt: { library: 'tx_gnd_planks', bedroom: 'tx_gnd_planks', study: 'tx_gnd_planks', treasury: 'tx_gnd_pave' },
    },
    light: 'brazier',
    ruin: 0,
  },
  mine: {
    name: 'Шахта',
    p: {
      kind: 'rooms',
      rooms: 'many',
      rsize: 'tight',
      clen: 'long',
      cw: 1,
      layout: 'winding',
      doors: 'none',
      shapes: ['rough', 'rough', 'square', 'round'],
      rough: 2,
      hub: false,
      loops: 0.2,
    },
    roles: {
      hub: ['mine'],
      large: ['mine', 'storage'],
      mid: ['mine', 'mine', 'storage', 'smithy'],
      small: ['mine', 'storage', 'bedroom'],
      dead: ['mine', 'treasury'],
    },
    floor: { room: 'tx_gnd_dirt', hall: 'tx_gnd_rock', alt: { smithy: 'tx_gnd_slab_d', bedroom: 'tx_gnd_planks' } },
    light: 'torch-few',
    ruin: 2,
  },
  sewer: {
    name: 'Канализация',
    p: {
      kind: 'rooms',
      rooms: 'many',
      rsize: 'normal',
      clen: 'normal',
      cw: 2,
      layout: 'straight',
      doors: 'few',
      shapes: ['square', 'round', 'hall'],
      rough: 0,
      hub: true,
      loops: 0.4,
    },
    roles: {
      hub: ['sewer'],
      large: ['sewer', 'storage'],
      mid: ['sewer', 'storage', 'lair'],
      small: ['storage', 'lair'],
      dead: ['treasury', 'lair'],
    },
    floor: { room: 'tx_gnd_cobble', hall: 'tx_gnd_swamp', alt: { lair: 'tx_gnd_dirt' } },
    light: 'none',
    ruin: 3,
  },
  house: {
    name: 'Дом или таверна',
    p: {
      kind: 'rooms',
      rooms: 'many',
      rsize: 'normal',
      clen: 'short',
      cw: 1,
      layout: 'branch',
      doors: 'many',
      shapes: ['square'],
      rough: 0,
      hub: true,
      loops: 0.3,
    },
    roles: {
      hub: ['tavern', 'hall'],
      large: ['hall', 'kitchen', 'bedroom'],
      mid: ['bedroom', 'kitchen', 'study', 'storage'],
      small: ['bedroom', 'privy', 'storage'],
      dead: ['bedroom', 'storage', 'study'],
    },
    floor: {
      room: 'tx_gnd_planks',
      hall: 'tx_gnd_planks',
      alt: { kitchen: 'tx_gnd_cobble', privy: 'tx_gnd_slab_l', storage: 'tx_gnd_dirt', study: 'tx_gnd_planks' },
    },
    light: 'torch-few',
    ruin: 0,
  },
  lair: {
    name: 'Логово',
    p: {
      kind: 'rooms',
      rooms: 'mid',
      rsize: 'wide',
      clen: 'short',
      cw: 2,
      layout: 'winding',
      doors: 'none',
      shapes: ['rough', 'round', 'rough'],
      rough: 3,
      hub: true,
      loops: 0.15,
    },
    roles: {
      hub: ['lair'],
      large: ['lair', 'mine'],
      mid: ['lair', 'storage'],
      small: ['lair', 'ossuary'],
      dead: ['treasury', 'lair'],
    },
    floor: { room: 'tx_gnd_dirt', hall: 'tx_gnd_rock', alt: { treasury: 'tx_gnd_slab_d' } },
    light: 'none',
    ruin: 3,
  },
};
const LEVEL_IDS = Object.keys(LEVELS);

// назначение: роль по размеру и числу проходов; один и тот же вид не чаще трети комнат (кроме склада и логова)
function assignPurposes(rooms, level, seed) {
  const L = LEVELS[level];
  if (!L) return rooms.map(() => '');
  const R = rnd(seed + ':purpose'),
    used = {},
    n = rooms.length,
    cap = Math.max(2, Math.ceil(n / 3)),
    out = [];
  const area = r => r.w * r.h,
    sorted = rooms.map((r, i) => [area(r), i]).sort((a, b) => b[0] - a[0]),
    rank = new Map(sorted.map(([, i], k) => [i, k]));
  const roleOf = (r, i) =>
    r.hub
      ? 'hub'
      : r.deg === 1 && n > 4
        ? 'dead'
        : rank.get(i) < Math.max(1, Math.round(n * 0.2))
          ? 'large'
          : area(r) < 20
            ? 'small'
            : 'mid';
  rooms.forEach((r, i) => {
    const role = roleOf(r, i),
      list = L.roles[role] || L.roles.mid,
      ok = list.filter(t => (used[t] || 0) < cap || t === 'storage' || t === 'lair'),
      pool = ok.length ? ok : list,
      t = pool[Math.floor(R() * pool.length)];
    used[t] = (used[t] || 0) + 1;
    out.push(t);
  });
  // сокровищница есть, если уровень ее предполагает: в самом дальнем тупике
  const hasT = Object.values(L.roles).some(l => l.includes('treasury'));
  if (hasT && !out.includes('treasury')) {
    const dead = rooms.map((r, i) => [r, i]).filter(([r]) => r.deg === 1 && !r.hub);
    if (dead.length) out[dead[dead.length - 1][1]] = 'treasury';
  }
  return out;
}

// материал пола комнаты по назначению (нет у уровня — общий)
const floorOf = (level, purpose) => {
  const L = LEVELS[level];
  return L ? (L.floor.alt && L.floor.alt[purpose]) || L.floor.room : 'tile';
};

// места на стенах комнаты для светильников: клетки у стен с шагом step, не у проходов и не в срезах формы
// floor — Set ключей «i,j» клеток (целых) пола; doors — точки дверей в клетках [x, y] (середины ребер)
function wallSpots(room, floor, doors, step, R) {
  const out = [],
    near = (i, j) => doors.some(([dx, dy]) => Math.hypot(dx - (i + 0.5), dy - (j + 0.5)) < 2),
    has = (i, j) => floor.has(i + ',' + j),
    inRoom = (i, j) => i >= room.x && i < room.x + room.w && j >= room.y && j < room.y + room.h && has(i, j);
  const sides = [
    ['top', 0, -1, 0],
    ['right', 1, 0, 90],
    ['bottom', 0, 1, 180],
    ['left', -1, 0, 270],
  ];
  const cand = [];
  for (let j = room.y; j < room.y + room.h; j++)
    for (let i = room.x; i < room.x + room.w; i++) {
      if (!inRoom(i, j)) continue;
      for (const [side, dx, dy, face] of sides) if (!has(i + dx, j + dy) && !near(i, j)) cand.push({ i, j, side, face });
    }
  // выбор с шагом вдоль стен: ближе step клеток друг к другу не ставятся
  cand.sort(() => R() - 0.5);
  for (const c of cand) if (!out.some(o => Math.hypot(o.i - c.i, o.j - c.j) < step)) out.push(c);
  return out;
}

export { LEVELS, LEVEL_IDS, assignPurposes, floorOf, wallSpots };
