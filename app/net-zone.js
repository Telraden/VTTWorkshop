import { G$ } from './reg.js';
import { toast } from './util.js';
import { need } from './lazy.js';
import { combatSide } from './token-side.js';
// Просьбы сетевого игрока со стола, которые выполняет компьютер ведущего: дверь, переход на другую сцену, вещь на карте,
// зона-триггер, поставить свой токен. Вынесено из net.js 26.12.2026. VTT Workshop © Sardor Isakhodjaev
// токен персонажа charId на сцене sc рядом с дверью w: от края токена до отрезка двери — меньше половины клетки
// (стоит в клетке у двери, в том числе по диагонали)
function doorNear(sc, charId, w) {
  const g = (sc && sc.grid && Number(sc.grid.size)) || 70;
  const dSeg = (px, py) => {
    const vx = w.x2 - w.x1,
      vy = w.y2 - w.y1,
      L = vx * vx + vy * vy,
      k = L ? Math.max(0, Math.min(1, ((px - w.x1) * vx + (py - w.y1) * vy) / L)) : 0;
    return Math.hypot(px - (w.x1 + k * vx), py - (w.y1 + k * vy));
  };
  return (sc.tokens || []).some(t => {
    if (!charId || t.charId !== charId || t.hidden) return false;
    const s = (Number(t.size) || 1) * g,
      x0 = Number(t.x) || 0,
      y0 = Number(t.y) || 0;
    // ближайшая к двери точка токена: проверка по краю квадрата токена с шагом в четверть клетки
    for (let i = 0; i <= 4 * (Number(t.size) || 1); i++)
      for (const [px, py] of [
        [x0 + (i * g) / 4, y0],
        [x0 + (i * g) / 4, y0 + s],
        [x0, y0 + (i * g) / 4],
        [x0 + s, y0 + (i * g) / 4],
      ])
        if (dSeg(px, py) < g / 2) return true;
    return false;
  });
}
function zoneAsk(e) {
  if (/[?&]player=/.test(location.search)) return;
  const K = G$.Table && G$.Table.kit,
    sc = G$.Table && G$.Table.now && G$.Table.now().sc;
  // двери, вещи и зоны меняет только открытый стол ведущего: иначе запись устаревшего стола затерла бы ходы, записанные
  // мимо стола. Двери и переходы работают и на сцене отделившегося игрока, остальное — там, где ведущий
  const S =
    !e.sid || (sc && e.sid === sc.id) ? sc : ((G$.Table.now && (G$.Table.now().store || {}).scenes) || []).find(s => s.id === e.sid);
  if (!G$.state || G$.state.view !== 'table' || !S || !K || (S !== sc && !/^(door|link):/.test(String(e.id || ''))))
    return toast(`${e.name || 'Игрок'} просит действие на сцене, которая у тебя не открыта`);
  if (/^link:/.test(String(e.id || ''))) return K.links.netGo(e, S);
  // ответ на головоломку (table-puz.js)
  if (/^puz:/.test(String(e.id || ''))) return K.puz.netGo(e, S, w => doorNear(S, e.charId, w));
  // игрок просит поставить токен своего персонажа (вкладка «Персонаж»): один токен на сцену, в точку его взгляда
  const pm = String(e.id || '').match(/^place:(-?\d+),(-?\d+)$/);
  if (pm) {
    if (!e.charId || !K) return;
    if (sc.tokens.some(t => t.charId === e.charId)) return toast(`${e.name || 'Игрок'}: токен уже на сцене`);
    (async () => {
      await K.need([e.charId]);
      K.multi.dropAdd(e.charId, '', Number(pm[1]), Number(pm[2]));
      toast(`${e.name || 'Игрок'} поставил токен своего персонажа`);
    })().catch(err => console.error(err));
    return;
  }
  // игрок просит поставить токен своего спутника (pets.js): рядом с токеном хозяина, иначе в середину видимой ведущему сцены
  const pp = String(e.id || '').match(/^pplace:([A-Za-z0-9_-]+)(?::(-?\d+),(-?\d+))?$/);
  if (pp) {
    if (!e.charId || !K) return;
    (async () => {
      const pc = G$.Pets ? await G$.Pets.charOf(pp[1]) : null;
      if (!pc || !pc.pet || pc.pet.owner !== e.charId) return toast(`${e.name || 'Игрок'}: это не его спутник`, 'bad');
      const at = pp[2] !== undefined;
      if (!at && sc.tokens.some(t => t.charId === pc.id)) return toast(`${e.name || 'Игрок'}: «${pc.name}» уже на сцене`);
      const g = (sc.grid && sc.grid.size) || 70,
        o = sc.tokens.find(t => t.charId === e.charId);
      await K.need([pc.id]);
      // место выбрал игрок (table-summon.js): стена между хозяином и местом не пускает — тогда рядом с хозяином
      if (at && o) {
        const { Summon } = await need('summon'),
          p = Summon.netAt(o, Number(pp[2]), Number(pp[3])) || [o.x + (o.size || 1) * g + g / 2, o.y + g / 2];
        await Summon.add(o, { k: 'c:' + pc.id, name: pc.name, size: Number((pc.token || {}).size) || 1 }, ...p, 'arcane');
        K.push();
        return toast(`${e.name || 'Игрок'} призвал спутника «${pc.name}»`);
      }
      K.multi.dropAdd(pc.id, '', o ? o.x + (o.size || 1) * g + g / 2 : g * 3, o ? o.y + g / 2 : g * 3);
      toast(`${e.name || 'Игрок'} поставил токен спутника «${pc.name}»`);
    })().catch(err => console.error(err));
    return;
  }
  if (/^lamp:/.test(String(e.id || ''))) return K.lsw.netGo(e);
  // «Вернуть облик» своему превращенному токену
  const own = c => !!c && !!e.charId && (c === e.charId || (G$.Pets && G$.Pets.mineId(c, e.charId)));
  if (/^face:/.test(String(e.id || ''))) return K.faces.netGo(e, own);
  // игрок добавляет в идущий бой своего персонажа или спутника; начать бой и добавить чужого он не может
  const fg = String(e.id || '').match(/^fight:([A-Za-z0-9_-]+)$/);
  if (fg) {
    const t = sc.tokens.find(q => q.id === fg[1]),
      C = sc.combat;
    if (!t || t.hidden || !own(t.charId) || !C || !C.on || (C.list || []).some(x => x.tid === t.id)) return;
    C.list.push({ tid: t.id, side: combatSide(t), acted: false });
    K.save();
    K.panel();
    K.push();
    return toast(`${e.name || 'Игрок'}: «${t.name || 'Токен'}» вступает в бой`);
  }
  const sb = String(e.id || '').match(/^sback:([A-Za-z0-9_-]+)$/);
  if (sb) {
    const t = sc.tokens.find(q => q.id === sb[1]);
    if (!t || !t.was || !(own(t.charId) || own(t.was.charId))) return;
    return need('summon').then(m => (m.Summon.back(t), K.push()));
  }
  // вещи на карте: взять из контейнера или с пола своему персонажу, убрать вещь с пола в контейнер
  const tm = String(e.id || '').match(/^(take|stash):([^:]+):([^:]+)(?::(.*))?$/);
  if (tm) {
    if (!G$.TableItems) return;
    if (tm[1] === 'take') return G$.TableItems.netTake(tm[2], Number(tm[3]), e.charId, e.name, tm[4]);
    // контейнер — тоже не скрытый и не на слое ведущего (аудит 5, п. 10)
    const box = sc.tokens.find(q => q.id === tm[3]);
    if (!e.charId || !box || box.hidden || box.layer === 'gm' || box.gm) return;
    return G$.TableItems.stash((t => (t && !t.hidden && t.layer !== 'gm' ? t : null))(sc.tokens.find(q => q.id === tm[2])), tm[3]);
  }
  // щелчок игрока по значку двери: незапертая и не тайная дверь открывается или закрывается (не во время паузы)
  if (/^door:/.test(String(e.id || '')) && S.paused) return;
  if (/^door:/.test(String(e.id || ''))) {
    const key = String(e.id).slice(5),
      at = key.match(/^@(-?\d+),(-?\d+)$/),
      w = (S.walls || []).find(
        q => q.door && (at ? Math.abs((q.x1 + q.x2) / 2 - at[1]) <= 1 && Math.abs((q.y1 + q.y2) / 2 - at[2]) <= 1 : q.id === key)
      );
    if (!w || w.secret) return;
    // дверь — только рядом: токен персонажа игрока касается двери или стоит в соседней клетке (решение автора
    // 14.12.2026, аудит 5, п. 10: «только в 1 клетке»)
    if (!doorNear(S, e.charId, w)) return toast(`${e.name || 'Игрок'} тянется к двери издалека: нужно подойти к ней вплотную`);
    if (w.locked) return toast(`${e.name || 'Игрок'} дергает запертую дверь`);
    w.open = !w.open;
    if (K && K.save) {
      const D = G$.Table.now();
      if (D.ts) D.ts.dirtyVis = true;
      K.save();
      K.push();
      K.draw();
    }
    return;
  }
  if (K.zoneClick) K.zoneClick(e.id, e.charId, true);
  return;
}
export { zoneAsk };
