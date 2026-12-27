// Что из стола ведущего уходит игрокам: общая часть (forPlayers) и своя копия каждому (playerView) — без тайного, без чужих
// листов и без тех, кого персонажи не видят. Чистые функции, без состояния сети. Вынесено из net-main.js 26.12.2026.
// VTT Workshop © Sardor Isakhodjaev
// стол для игроков по сети: без скрытых токенов, заметок «только ведущему», заготовленных встреч, тайных дверей
// (для игроков это стены) и листов персонажей под скрытыми токенами. Окно игроков у ведущего получает полный стол
// (оно на его экране), по сети уходит только это
// поля зоны-ловушки, которые игроку не нужны: текст, урон, куда переносит, таблица, звук, сцена
// переход: игроку — место, вид, подпись и замок, без того, куда он ведет
const LINK_KEYS = ['id', 'x', 'y', 'k', 'name', 'locked', 'flat', 'r'];
const TRAP_KEYS = ['tmsg', 'thurt', 'tdc', 'tsave', 'tscn', 'tto', 'ttab', 'tsnd', 'tsec', 'tshow', 'tdelay', 'tlast'];
// головоломка-замок (app/table-puz.js): ответ и настройки — ведущему; пока не решена, закрытое содержимое не уходит
function puzOut(o, keys) {
  if (!o || !o.puz) return o;
  const r = { ...o, puz: { ...o.puz } };
  delete r.puz.ans;
  delete r.puz.o;
  if (!r.puz.done) for (const k of keys) delete r[k];
  return r;
}
function forPlayers(d) {
  const o = { ...d };
  delete o.big;
  // календарь кампании: скрытые от игроков события не уходят (их убирает и стол ведущего, table-cal.js)
  if (o.cal && o.cal.t && Array.isArray(o.cal.t.events))
    o.cal = { ...o.cal, t: { ...o.cal.t, events: o.cal.t.events.filter(e => e && !e.hid) } };
  if (o.scene && typeof o.scene === 'object') {
    const s = { ...o.scene };
    // игрокам не уходят: скрытые токены и слой ведущего, рисунки и зоны «только ведущему», ауры для ведущего;
    // у тайных и безымянных токенов имя подменяется и в листе
    const secret = new Map(),
      gone = new Set((s.tokens || []).filter(t => t && (t.hidden || t.layer === 'gm' || t.gm)).map(t => t.id));
    s.tokens = (s.tokens || [])
      .filter(t => t && !t.hidden && t.layer !== 'gm' && !t.gm)
      .map(t => {
        if (t.side === 'secret' || t.anon) {
          if (t.charId) secret.set(t.charId, '?');
          t = { ...t, name: '?' };
        }
        // маршрут патруля и отметка «Крадется» — дело ведущего (app/table-patrol.js)
        if (t.mod && (t.mod.patrol || t.mod.sneak || t.mod.unseen)) {
          t = { ...t, mod: { ...t.mod } };
          for (const k of ['patrol', 'sneak', 'unseen']) delete t.mod[k];
        }
        // прежний облик превращенного — тайна ведущего: игроку только признак, что он есть
        if (t.was) t = { ...t, was: 1 };
        // облики токена «только ведущему» (app/table-faces.js)
        t = puzOut(t, ['items', 'loot']);
        if (Array.isArray(t.faces)) t = { ...t, faces: t.faces.filter(f => f && !f.gm) };
        return Array.isArray(t.auras) ? { ...t, auras: t.auras.filter(a => a && a.who !== 'gm') } : t;
      });
    // зоны-ловушки: игроку — только что зона срабатывает (щелчок, вход), без того, что она сделает (аудит 5, п. 10)
    if (Array.isArray(s.drawings))
      s.drawings = s.drawings
        .filter(d => d && !d.gm && d.layer !== 'gm')
        .map(d => {
          if (!d.trig) return d;
          const z = { ...d };
          for (const k of TRAP_KEYS) delete z[k];
          return z;
        });
    // бой: скрытые токены не видны ни в порядке ходов, ни как текущий ход
    if (s.combat && typeof s.combat === 'object' && gone.size) {
      const C = { ...s.combat };
      if (Array.isArray(C.list)) C.list = C.list.filter(x => !(x && gone.has(x.tid)));
      if (gone.has(C.active)) C.active = '';
      s.combat = C;
    }
    // «Скрыть врагов до первого хода» (решение автора 26.12.2026): кто еще не ходил, в очереди у игроков не виден
    if (s.hideFoe && s.combat && Array.isArray(s.combat.list)) {
      const pcs = new Set((s.tokens || []).filter(t => t.pc || t.party).map(t => t.id));
      const C = { ...s.combat };
      C.list = C.list.filter(x => x && (x.side === 'Игроки' || x.had || x.tid === C.active || pcs.has(x.tid)));
      s.combat = C;
    }
    if (Array.isArray(s.links))
      s.links = s.links
        .filter(l => l && !l.hidden && l.to)
        .map(l => Object.fromEntries(LINK_KEYS.filter(k => l[k] !== undefined).map(k => [k, l[k]])));
    if (Array.isArray(s.notes)) s.notes = s.notes.filter(n => n && !n.gm).map(n => puzOut(n, ['text', 'lore']));
    // тайная дверь — стена того же вида, что соседние: без материала, толщины и высоты ее выдавал бы разрыв в стене
    if (Array.isArray(s.walls))
      s.walls = s.walls.map(w =>
        w && w.secret
          ? Object.fromEntries(['x1', 'y1', 'x2', 'y2', 'mat', 'thick', 'b', 't'].filter(k => w[k] !== undefined).map(k => [k, w[k]]))
          : puzOut(w, [])
      );
    delete s.encs;
    // заготовленные виды пролета камеры и подписи к ним: игрокам уходит только начатый показ (_fly)
    delete s.fly;
    o.scene = s;
    if (o.chars && typeof o.chars === 'object') {
      const keep = new Set(s.tokens.map(t => t.charId).filter(Boolean));
      o.chars = Object.fromEntries(
        Object.entries(o.chars)
          .filter(([k]) => keep.has(k))
          .map(([k, v]) => [k, secret.has(k) && v && typeof v === 'object' ? { ...v, name: '?', portrait: '' } : v])
      );
    }
  }
  // сцены отделившихся игроков — по тем же правилам
  if (o.sub && typeof o.sub === 'object') o.sub = Object.fromEntries(Object.entries(o.sub).map(([k, v]) => [k, forPlayers(v)]));
  return o;
}
// стол этого игрока: общий или своей сцены, если партия разделилась (app/table-links.js)
function sideOf(o, charId) {
  const S = charId && o && o.at && o.sub && o.sub[o.at[charId]];
  return S ? { ...o, ...S } : o;
}
// Аудит 5, п. 2 (решение автора 14.12.2026: «по дефолту всем игрокам виден только арт врага»): стол каждому игроку
// своей копией. Свой токен и свой персонаж — целиком. Токены других игроков (персонаж взят кем-то из игроков, отметка
// «Персонаж игрока» или токен партии) — без листа: картинка, зрение и свет готовыми числами (pub от окна стола,
// app/table-pub.js). Остальные токены — только то, что нужно нарисовать; здоровье — только если ведущий сам его открыл:
// «Здоровье противников» (словами, делениями, полосками) и «Босс» — долей без чисел, «Числа видят все» — числами
const FOE_KEEP = [
  'id',
  'x',
  'y',
  'size',
  'w',
  'h',
  'name',
  'anon',
  'img',
  'fig',
  'pm',
  'blood',
  'bk',
  'face',
  'elev',
  'layer',
  'side',
  'color',
  'ground',
  'prop',
  'nop',
  'tunnel',
  'pv',
  'auras',
  'light',
  'cont',
  'loot',
  'items',
  'free',
  'locked',
  'zstay',
  'att',
  'attXY',
  'boss',
  'barNums',
  'barOff',
  'sm',
  'fcov',
  'fcovdr',
  'spin',
  'puz',
];
// доля здоровья шагом 1/20 без чисел: те же слова и деления, что у настоящей (границы ¼, ½, ¾ и «цел» не сдвигаются)
const HPQ = 20;
const hpQ = (v, max) => {
  const k = (Number(v) || 0) / (Number(max) || 1);
  return { v: k <= 0 ? 0 : k >= 1 ? HPQ : Math.min(HPQ - 1, Math.max(1, Math.ceil(k * HPQ))), max: HPQ };
};
const pubOk = P => (P && typeof P === 'object' ? P : null);
const barsOk = b => (Array.isArray(b) ? b.filter(x => x && typeof x === 'object').slice(0, 6) : null);
// размер (SM) и поза цели нужны броску атаки игрока, а листа врага и списка его состояний у игрока нет (замечание автора 27.12.2026
// «размер 3 врага не учло»): размер — из листа, поза — одним словом, остальные состояния не уходят
const POSES = ['prone', 'crawl', 'sit', 'kneel', 'crouch'];
function aimAt(o, t, P) {
  const sm = P && t.charId ? Number(P.sm) || 0 : Number(t.sm) || 0,
    pose = P && t.charId ? P.pose : POSES.find(k => Array.isArray(t.conds) && t.conds.some(c => c && c.id === k));
  if (sm) o.sm = sm;
  else delete o.sm;
  if (POSES.includes(pose)) o.pose = pose;
}
// полоски, которые ведущий убрал с токена («Настройки токена»), не уходят
const barsOn = (t, L) => (L && Array.isArray(t.barOff) ? L.filter((b, i) => !t.barOff.includes(String(b.k || b.n || i))) : L);
function foeTok(t, sc, P) {
  const o = { _pv: 1 };
  for (const k of FOE_KEEP) if (t[k] !== undefined) o[k] = t[k];
  aimAt(o, t, P);
  // подпись маневра — по настройке сцены «Маневр видят» (как и раньше)
  if (sc.manVis !== 'gm') for (const k of ['man', 'reload']) if (t[k] !== undefined) o[k] = t[k];
  if (P) {
    if (!o.img && P.img && typeof P.img === 'string') o.img = P.img;
    if (!o.fig && P.fig && typeof P.fig === 'string') o.fig = P.fig.slice(0, 20);
    if (P.light && typeof P.light === 'object') o.light = P.light;
  }
  const bars = P ? barsOk(P.bars) : null,
    hp = bars ? bars[0] : t.hp;
  if (t.barNums === 'all') {
    // ведущий открыл числа всем
    if (bars) o.pbars = barsOn(t, bars);
    else for (const k of ['hp', 'b2', 'b3']) if (t[k] !== undefined) o[k] = t[k];
    return o;
  }
  const m = sc.hpWords || '',
    on = !!(sc.combat && sc.combat.on),
    show = !!t.boss || m === 'on' || m === 'seg' || m === 'bars' || ((m === 'combat' || m === 'segc') && on);
  if (show && hp && Number(hp.max) > 0) o.hp = hpQ(hp.v, hp.max);
  return o;
}
// Чужой персонаж партии: полоски (ЕЖ, ЕУ, мана, хиты) по умолчанию видит только его игрок (решение автора 27.12.2026). Ведущий
// открывает их сценой («Полоски персонажей»: bars — долей без чисел, num — с числами) или токену («Числа видят все»)
function partyTok(t, P, sc) {
  const o = { ...t, _pv: 1 },
    m = sc.allyBars || '',
    nums = t.barNums === 'all' || (m === 'num' && !t.barNums),
    show = nums || m === 'bars' || m === 'num',
    share = b => (nums ? b : { ...b, ...hpQ(b.v, b.max) });
  delete o.pbars;
  for (const k of ['hp', 'b2', 'b3']) {
    if (o[k] === undefined) continue;
    if (show && !t.charId && Number(o[k] && o[k].max) > 0 && !(t.barOff || []).includes(k)) o[k] = share(o[k]);
    else delete o[k];
  }
  aimAt(o, t, P);
  if (P) {
    if (!o.img && P.img && typeof P.img === 'string') o.img = P.img;
    if (!o.fig && P.fig && typeof P.fig === 'string') o.fig = P.fig.slice(0, 20);
    if (P.vision && typeof P.vision === 'object') o.vision = P.vision;
    if (P.light && typeof P.light === 'object') o.light = P.light;
    const b = show && barsOn(t, barsOk(P.bars));
    if (b) o.pbars = b.map(share);
  }
  return o;
}
// туман решает компьютер ведущего (решение автора 26.12.2026): чужой токен уходит игроку, только если его видит кто-то
// из «своих» для этого игрока. sees — ответ окна стола (app/table-pub.js seesOf): { ид: [кто видит], '*': открыто вручную }.
// Свет невидимого остается светом без хозяина: иначе у игрока погасла бы комната, которую освещает факел за углом
function fogCut(s, all, sees, ours) {
  const eyes = new Set(all.filter(t => t && ours.has(t.id) && (t.charId || t.pc)).map(t => t.id)),
    man = new Set(sees['*'] || []),
    gone = new Set(),
    lamps = [],
    g = (s.grid && Number(s.grid.size)) || 70,
    D = s.defLight && s.defLight.who === 'all' ? s.defLight : null;
  s.tokens = s.tokens.filter((t, i) => {
    if (!t || ours.has(t.id) || t.prop || (t.layer && t.layer !== 'tok') || man.has(t.id)) return true;
    if ((sees[t.id] || []).some(id => eyes.has(id))) return true;
    gone.add(t.id);
    const own = t.light || {},
      L = Number(own.bright) || Number(own.dim) || own.gp != null ? own : D,
      q = ((Number(t.size) || 1) * g) / 2;
    if (L && (Number(L.bright) || Number(L.dim) || L.gp != null)) {
      const { bright, dim, color, gp, flk } = L;
      lamps.push({
        id: 'far' + i,
        x: t.x + q,
        y: t.y + q,
        bright,
        dim,
        color,
        gp,
        flk,
        elev: (Number(t.elev) || 0) + (Number(t.h) || Number(t.size) || 1),
      });
    }
    return false;
  });
  if (!gone.size) return;
  if (lamps.length) s.lights = [...(s.lights || []), ...lamps];
  // бой: как со скрытыми токенами — ни в порядке ходов, ни текущим ходом
  if (s.combat && typeof s.combat === 'object') {
    const C = { ...s.combat };
    if (Array.isArray(C.list)) C.list = C.list.filter(x => !(x && gone.has(x.tid)));
    if (gone.has(C.active)) C.active = '';
    s.combat = C;
  }
}
// me: { charId — свой персонаж, party — разрешение «Токен партии», pcs — персонажи, взятые игроками }
function playerView(o0, me) {
  const o = sideOf(o0, me.charId);
  const x = { ...o };
  for (const k of ['pub', 'sees', 'at', 'sub']) delete x[k];
  const sc = o && o.scene;
  if (!sc || typeof sc !== 'object' || !Array.isArray(sc.tokens)) {
    if (x.chars) x.chars = {};
    return x;
  }
  const pub = o.pub && typeof o.pub === 'object' ? o.pub : {},
    // свой персонаж или его спутник (у листа спутника на столе pet.owner — хозяин, pets.js)
    myPet = id => !!me.charId && !!(o.chars && o.chars[id] && o.chars[id].pet && o.chars[id].pet.owner === me.charId),
    mine = t => (t.charId && (t.charId === me.charId || myPet(t.charId))) || (t.party && me.party),
    party = t => t.pc || t.party || (t.charId && me.pcs.has(t.charId));
  const ours = new Set();
  const tokens = sc.tokens.map(t => {
    if (!t || typeof t !== 'object') return t;
    if (mine(t)) return (ours.add(t.id), t);
    const P = pubOk(pub[t.id]);
    if (!party(t)) return foeTok(t, sc, P);
    ours.add(t.id);
    return partyTok(t, P, sc);
  });
  const s = { ...sc, tokens };
  // журнал атак: только записи по своим и партии, без снимков для отмены (в них лист цели)
  if (Array.isArray(sc.atkLog)) {
    s.atkLog = sc.atkLog
      .filter(r => r && ours.has(r.tok))
      .map(r => {
        const { before: _b, hpBefore: _h, condsBefore: _c, f: _f, ...y } = r;
        return y;
      });
  }
  if (o.sees && typeof o.sees === 'object') fogCut(s, sc.tokens, o.sees, ours);
  x.scene = s;
  x.chars = {};
  if (me.charId && o.chars && o.chars[me.charId] && tokens.some(t => t && t.charId === me.charId)) x.chars[me.charId] = o.chars[me.charId];
  for (const t of tokens) if (t && t.charId && myPet(t.charId)) x.chars[t.charId] = o.chars[t.charId];
  return x;
}
module.exports = { forPlayers, playerView };
