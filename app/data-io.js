// Единый путь к главному процессу для персонажей и сети (аудит 4, п. 3).
// Экраны не зовут api.charSave и api.net… сами (правило lint), а идут через Chars и Net: одно место,
// где можно добавить версию, права, отметку синхронизации или отложенное сохранение.
// Chars.save(c, why) — сохранить персонажа; why — кто сохраняет (для отладки и событий шины).
// Net.send('patch', …) — то же, что api.netPatch(…); Net.has('patch') — есть ли такой вызов (вне Electron и без сети — нет).
import { bus, G$ } from './reg.js';

const A = () => (typeof window !== 'undefined' && window.api) || null;
const fnOf = k => 'net' + k[0].toUpperCase() + k.slice(1);
// значок синхронизации — по счетчику идущих записей персонажа, откуда бы запись ни шла (отложенная запись листа,
// flushAll при потере фокуса, уход с экрана, стол): прежде значок снимала только отложенная запись листа, и уход
// из окна в первые 0,4 с оставлял «Синхронизация…» навсегда, а ошибка записи на этом пути не показывалась
// (аудит «с пристрастием» 17.12.2026, п. 1)
let busy = 0,
  lastErr = 0;
const mark = (k, t) => {
  try {
    if (G$.syncMark) G$.syncMark(k, t);
  } catch (e) {
    /* без интерфейса (проверки) */
  }
};
const settle = e => {
  busy = Math.max(0, busy - 1);
  if (e) {
    const m = 'Персонаж не сохранен: ' + ((e && e.message) || 'ошибка записи');
    mark('bad', m);
    // сообщение — не чаще раза в 10 с: ошибка диска повторяется на каждой записи
    if (Date.now() - lastErr > 10000 && G$.toast) G$.toast(m, 'err');
    lastErr = Date.now();
  } else if (!busy) mark('ok', 'Лист сохранен');
};

export const Chars = {
  // Один канал «персонаж изменился» — событие шины 'char' { id, c, why, by } (аудит 8, В9; прежде — 'charSave' и событие страницы vtt-char):
  //   by 'save' — записал хозяин (лист, стол): свой экран он перерисует сам, остальным хватит свежей копии;
  //   by 'commit' и 'change' — правка со стороны (окно персонажа, сумки, книга, сеть): все виды этого персонажа перерисовываются.
  save(c, why = '', by = 'save') {
    const a = A();
    if (!a || !a.charSave) return Promise.resolve();
    // ответ оболочки — { updated, rev } (прежде строка updated): номер версии остается в копии окна, иначе
    // следующая запись ведущего в сетевой игре считалась бы записью поверх правки игрока. stale — запись не прошла:
    // копия старше версии ведущего (у игрока), лист перечитается по событию сети
    busy++;
    mark('busy', '');
    let p0;
    // вызов оболочки — сразу, в этом же такте: при закрытии окна успевают уйти только начатые синхронно
    try {
      p0 = Promise.resolve(a.charSave(c));
    } catch (e) {
      p0 = Promise.reject(e);
    }
    const r = p0
      .then(x => {
        if (x && typeof x === 'object') {
          if (!x.stale) {
            if (x.updated) c.updated = x.updated;
            if (Number.isFinite(x.rev) && x.rev > 0) c.rev = x.rev;
          }
          return x.updated;
        }
        return x;
      })
      .then(
        v => (settle(null), v),
        e => {
          settle(e);
          throw e;
        }
      );
    if (c && c.id) bus.emit('char', { id: c.id, c, why, by });
    return r;
  },
  // персонаж изменился без записи отсюда (пришел по сети, его записал другой путь)
  changed(c, why = '') {
    if (c && c.id) bus.emit('char', { id: c.id, c, why, by: 'change' });
  },
  // правка не из листа персонажа: отметка времени, запись, открытый лист этого персонажа перерисовывается, остальные узнают по событию
  commit(c, why = '') {
    c.updated = new Date().toISOString();
    const r = Chars.save(c, why, 'commit'),
      s = G$.state;
    if (s && s.view === 'char' && s.char && s.char.id === c.id) {
      if (typeof G$.snap === 'function') G$.snap(c);
      if (typeof G$.render === 'function') G$.render();
    }
    return r;
  },
};

// Игроки и НИП на главной (замечание автора 20.12.2026 «фильтрация нпц и персов игроков»): персонаж игрока — принесен
// игроком (netBy), выдан игрокам (netAccess кроме «скрыт») или своя копия из сетевой игры; остальное — НИП ведущего,
// игрокам сетевой игры он не виден (accOk в net-main.js). Фильтр и пометка — только когда есть персонажи игроков.
let kindOn = false;
export const CharKind = {
  of: c => (c.netBy || c.net || c.netMine || (c.netAccess && c.netAccess.mode && c.netAccess.mode !== 'hidden') ? 'pc' : 'npc'),
  sel(st, list) {
    kindOn = list.some(c => CharKind.of(c) === 'pc');
    if (!kindOn) return ((st.kind = ''), '');
    const o = (v, t) => `<option value="${v}"${(st.kind || '') === v ? ' selected' : ''}>${t}</option>`;
    return `<select id="hkind" aria-label="Игроки или НИП">${o('', 'Все')}${o('pc', 'Персонажи игроков')}${o('npc', 'НИП')}</select>`;
  },
  ok: (st, c) => !kindOn || !st.kind || CharKind.of(c) === st.kind,
  tag: c =>
    kindOn && CharKind.of(c) === 'npc' ? '<i class="cdraft cnpc" data-tip="НИП ведущего: игроки сетевой игры его не видят">НИП</i> · ' : '',
};

export const Net = {
  has: k => !!(A() && A()[fnOf(k)]),
  send(k, ...args) {
    const a = A(),
      f = a && a[fnOf(k)];
    return f ? f.apply(a, args) : undefined;
  },
};

// Лента (чат) из памяти окна при записи сливается с лентой на диске: записи другого окна, которых здесь нет, остаются
// (кроме удаленных здесь — F.gone — и записей до очистки ленты здесь — F.cleared). Прежде лента писалась целиком
// из памяти окна и стирала сообщения другого окна (аудит «с пристрастием», п. 8).
// F.get/F.set — лента окна (читается после чтения диска: записи, добавленные за это время, не теряются)
export async function feedWrite(key, F, max) {
  const disk = await api.kvGet(key, []),
    mem = F.get() || [],
    have = new Set(mem.map(m => m && m.id)),
    add = (Array.isArray(disk) ? disk : []).filter(
      m => m && m.id && !have.has(m.id) && !F.gone.has(m.id) && (Number(m.t) || 0) > F.cleared
    );
  const L = (add.length ? [...mem, ...add].sort((a, b) => (Number(a.t) || 0) - (Number(b.t) || 0)) : mem).slice(-max);
  if (add.length || L.length !== mem.length) F.set(L);
  const out = L.filter(m => m.vis !== 'self');
  return api.kvSet(key, out);
}

// корзина главной: удаленные персонажи целиком (kv home:trash), не больше MAX и не дольше DAYS дней. Последняя пачка
// удаления (batch) остается целиком, даже больше MAX: вернуть можно всех (аудит «с пристрастием», п. 12)
export const Trash = {
  MAX: 40,
  DAYS: 30,
  async get() {
    const l = (await api.kvGet('home:trash', null)) || [];
    const min = Date.now() - Trash.DAYS * 864e5;
    return (Array.isArray(l) ? l : []).filter(x => x && x.c && (x.at || 0) >= min);
  },
  // персонаж целиком — в корзину, потом стирается; back — вернуть по id (кнопка «Вернуть»), ответ — сколько вернулось
  async drop(id, batch) {
    const c = await api.charLoad(id);
    if (!c) return;
    const l = await Trash.get();
    l.unshift({ at: Date.now(), c, batch });
    await Trash.put(l);
    await api.charDelete(id);
  },
  async back(ids) {
    const l = await Trash.get();
    let n = 0;
    for (const id of ids) {
      const i = l.findIndex(x => x.c && x.c.id === id);
      if (i < 0) continue;
      await Chars.save(l[i].c);
      l.splice(i, 1);
      n++;
    }
    await Trash.put(l);
    return n;
  },
  put: async l => api.kvSet('home:trash', l.length ? l.filter((x, i) => i < Trash.MAX || (!!x.batch && x.batch === l[0].batch)) : null),
};
