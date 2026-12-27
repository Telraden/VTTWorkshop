import { Emoji } from './table-emoji.js';
import { TS, dropToken, onTokenDrop, can } from './table-state.js';
import { Facing } from './table-facing.js';
import { G$ } from './reg.js';
import { Pop } from './table-pop.js';
import { need } from './lazy.js';
import { HTM, $, clone, esc, h, icon, rollExpr, sign, toast, uid, ok3, roll3d6 } from './util.js';
import { Conds } from './conds.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
// Стол: зоны-триггеры, меню токена по правой кнопке, групповой бросок.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makeZones(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const bbox = (...a) => T.bbox(...a),
    cell = (...a) => T.cell(...a),
    draw = (...a) => T.draw(...a),
    floorNext = (...a) => T.floorNext(...a),
    floors = (...a) => T.floors(...a),
    handout = (...a) => T.handout(...a),
    panel = (...a) => T.panel(...a),
    push = (...a) => T.push(...a),
    save = (...a) => T.save(...a),
    tc = (...a) => T.tc(...a);
  // постоянные объекты стола
  const { chars } = TS;
  // зоны-триггеры: рисунок с действием срабатывает, когда токен входит в него (по мотивам Monk's Active Tile Triggers)
  // попадание в зону — по самой фигуре (многоугольник, круг, прямоугольник), как зоны Foundry; без контура — по рамке
  const inZone = (z, x, y) => {
    if (T.inShape && z.type !== 'text') return T.inShape(z, x, y);
    const b = bbox(z);
    return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  };
  function runZones(t, fx, fy) {
    const [x, y] = tc(t);
    // токен вышел из зоны «токен выходит»
    for (const z of TS.sc.drawings || []) {
      if (z.when !== 'exit' || !z.trig || z.type === 'text' || (z.tonce && z.tdone) || (z.tpc && !t.charId)) continue;
      if (inZone(z, fx, fy) && !inZone(z, x, y)) fire(z, t);
    }
    for (const z of TS.sc.drawings || []) {
      if (
        (z.when || 'enter') !== 'enter' ||
        !z.trig ||
        z.type === 'text' ||
        (z.tonce && z.tdone) ||
        (z.tpc && !t.charId) ||
        !inZone(z, x, y) ||
        inZone(z, fx, fy)
      )
        continue;
      fire(z, t);
    }
    stayZones(t, fx, fy);
  }
  // Спасбросок цели от урона зоны. Запись в поле урона: «8d6 КС 15 Лов» (d20: бросок + модификатор против КС, успех — половина урона;
  // PF2: степени успеха, успех — половина, критический успех — ничего, критический провал — вдвое) или «3d6 Здоровье −2» (GURPS: бросок
  // сопротивления, успех — урона нет). Название проверки — начало слова из листа: «Лов», «Реакция», «Воля», «Здоровье». Без записи
  // КС, у статиста без листа или при неизвестной проверке — урон целиком, как раньше.
  const ABIL = {
    str: 'сил',
    dex: 'лов',
    con: 'тел',
    int: 'инт',
    wis: 'мудр',
    cha: 'хар',
    мдр: 'мудр',
    fort: 'стойк',
    ref: 'реакц',
    will: 'воля',
  };
  function zoneSave(z, t) {
    const raw = String(z.thurt || '0'),
      m = /(?:КС|DC)\s*(\d+)\s*([^\d\s+\-−][^\s]*)?/i.exec(raw) || (z.tdc ? [null, z.tdc, z.tsave] : null),
      g = /(?:^|\s)(здоровье|зд|воля|воли|сл|лв|ин)\s*([+\-−]\s*\d+)?\s*$/i.exec(raw);
    const out = {
      dmg:
        raw
          .replace(/(?:КС|DC)\s*\d+\s*[^\d\s+\-−]*/i, '')
          .replace(g ? g[0] : '\u0000', '')
          .trim() || '0',
      mul: 1,
      note: '',
    };
    const ch = t && t.charId && chars[t.charId];
    if (!ch || !G$.Sys || !(m || g)) return out;
    const L = G$.Sys.checks(ch);
    if (!L.length) return out;
    const word = String((m ? m[2] : g[1]) || '')
        .toLowerCase()
        .replace(/ё/g, 'е'),
      key = g && !m ? { здоровье: 'зд', воли: 'воля' }[word] || word : ABIL[word] || word,
      c = L.find(x =>
        x.name
          .toLowerCase()
          .replace(/ё/g, 'е')
          .replace(/^спасбросок:\s*/, '')
          .startsWith(key)
      );
    if (!c || !key) return out;
    const d20 = () => 1 + Math.floor(Math.random() * 20);
    if (c.kind === 'gurps') {
      if (!g) return out;
      const mod = g[2] ? Number(g[2].replace(/[−\s]/g, x => (x === '−' ? '-' : ''))) : 0,
        r = roll3d6(),
        tg = c.v + mod,
        ok = ok3(r, tg);
      out.mul = ok ? 0 : 1;
      out.note = `${t.name || ch.name}: ${c.name} ${r} против ${tg} — ${ok ? 'успех, урона нет' : 'провал'}`;
      return out;
    }
    if (!m) return out;
    const dc = Number(m[1]),
      r = d20(),
      tot = r + c.v;
    if (c.kind === 'pf2') {
      let deg = tot >= dc + 10 ? 3 : tot >= dc ? 2 : tot <= dc - 10 ? 0 : 1;
      if (r === 20) deg = Math.min(3, deg + 1);
      if (r === 1) deg = Math.max(0, deg - 1);
      out.mul = [2, 1, 0.5, 0][deg];
      out.note = `${t.name || ch.name}: ${c.name} ${r} ${sign(c.v)} = ${tot} против КС ${dc} — ${['критический провал, урон вдвое', 'провал, урон целиком', 'успех, урон вдвое меньше', 'критический успех, урона нет'][deg]}`;
    } else {
      const ok = tot >= dc;
      out.mul = ok ? 0.5 : 1;
      out.note = `${t.name || ch.name}: ${c.name.replace(/^Спасбросок: /, 'Спасбросок ')} ${r} ${sign(c.v)} = ${tot} против КС ${dc} — ${ok ? 'успех, урон вдвое меньше' : 'провал, урон целиком'}`;
    }
    return out;
  }
  // действие зоны: t — токен, который ее задел (null — таймер)
  function act(z, t) {
    const nm = z.name || 'Зона',
      who = (t && t.name) || 'Токен';
    if (z.trig === 'msg') {
      toast(`${nm}: ${z.tmsg || ''}`);
      if (z.tshow) handout({ title: nm, html: `<p>${esc(z.tmsg || '')}</p>` });
    }
    if (z.trig === 'tp' && t) {
      const to = TS.sc.drawings.find(q => q.id === z.tto);
      if (to) {
        const b = bbox(to),
          c = cell();
        t.x = Math.round(((b[0] + b[2]) / 2 - (t.size * c) / 2) / c) * c;
        t.y = Math.round(((b[1] + b[3]) / 2 - (t.size * c) / 2) / c) * c;
        TS.dirtyVis = true;
        toast(`${who}: перенос в «${to.name}»`);
      }
    }
    if (z.trig === 'reveal') {
      const L = TS.sc.tokens.filter(q => q.hidden && inZone(z, ...tc(q)));
      L.forEach(q => (q.hidden = false));
      toast(`${nm}: показано токенов — ${L.length}`);
    }
    if (z.trig === 'doors') {
      const L = TS.sc.walls.filter(w => w.door && inZone(z, (w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2));
      L.forEach(w => (w.open = !w.open));
      TS.dirtyVis = true;
      toast(`${nm}: дверей переключено — ${L.length}`);
    }
    if (z.trig === 'snd' && G$.Sound) G$.Sound.play(z.tsnd);
    if (z.trig === 'hurt' && t) {
      let n = 0;
      // «2d6 КС 14 Лов»: спасбросок цели против КС зоны (в поле урона зоны; тот же текст понимают поля tdc и tsave)
      const sv = zoneSave(z, t);
      try {
        n = rollExpr(sv.dmg.replace(/\s+/g, '').replace(/d(?!\d)/g, 'd6')).total;
      } catch (e) {
        n = Number(sv.dmg) || 0;
      }
      if (sv.note) {
        n = Math.floor(n * sv.mul);
        if (G$.Chat) G$.Chat.add({ kind: 'sys', who, text: `${nm}: ${sv.note}`, vis: t.charId && !t.hidden ? 'open' : 'gm' });
      }
      // единый путь урона (персонажу — через лист, статисту — хиты; шок и пороги GURPS тоже)
      if (n > 0 && T.injure) {
        const L = T.injure(t, n, { noSave: true });
        toast(`${nm}: ${who} получает ${n} урона`);
        if (L.length && G$.Chat)
          G$.Chat.add({ kind: 'sys', who, text: L.join(String.fromCharCode(10)), vis: t.charId && !t.hidden ? 'open' : 'gm' });
      }
    }
    // бросок по случайной таблице; смена сцены
    if (z.trig === 'table' && G$.RTables && z.ttab) G$.RTables.roll(z.ttab);
    if (z.trig === 'scene') {
      const s = TS.store.scenes.find(q => q.id === z.tscn);
      if (s && s !== TS.sc && T.goScene) T.goScene(s);
    }
  }
  // сработать (с задержкой, если задана); один раз — помечается
  function fire(z, t) {
    z.tdone = true;
    const d = Number(z.tdelay) || 0;
    if (d <= 0) return act(z, t);
    const sc = TS.sc;
    setTimeout(() => {
      if (TS.sc !== sc) return;
      act(z, t);
      TS.dirtyVis = true;
      save();
      panel();
      draw();
    }, d * 1000);
  }
  // другие поводы: начало хода токена внутри, новый раунд (все токены внутри), таймер, щелчок игрока
  function zonesWhen(kind, t) {
    let n = 0;
    for (const z of TS.sc.drawings || []) {
      if (z.when !== kind || !z.trig || z.type === 'text' || (z.tonce && z.tdone)) continue;
      if (kind === 'timer') {
        const now = Date.now();
        if (now - (z.tlast || 0) < Math.max(5, Number(z.tsec) || 60) * 1000) continue;
        z.tlast = now;
        fire(z, null);
        n++;
        continue;
      }
      const L = t ? [t] : TS.sc.tokens.filter(q => !q.hidden);
      for (const q of L) {
        if ((z.tpc && !q.charId) || !inZone(z, ...tc(q))) continue;
        fire(z, q);
        n++;
        if (z.tonce) break;
      }
    }
    if (n) {
      TS.dirtyVis = true;
      save();
      panel();
      draw();
    }
    return n;
  }
  // щелчок игрока по зоне «по щелчку» (id зоны): срабатывает для его токена, если он внутри, иначе без токена
  // net — просьба игрока: зона «только ведущему» или на слое ведущего ему недоступна, без персонажа — тоже
  function zoneClick(id, charId, net) {
    const z = (TS.sc.drawings || []).find(q => q.id === id && q.when === 'click');
    if (!z || (z.tonce && z.tdone)) return false;
    if (net && (z.gm || z.layer === 'gm' || !charId)) return false;
    const t = TS.sc.tokens.find(q => q.charId && q.charId === charId && inZone(z, ...tc(q))) || null;
    fire(z, t);
    TS.dirtyVis = true;
    save();
    panel();
    draw();
    return true;
  }

  // «пока внутри»: при входе в зону токен получает состояние, при выходе оно снимается.
  // Снимается только то, что поставила сама зона (t.zstay: id зоны → id состояния)
  function stayZones(t, fx, fy) {
    const [x, y] = tc(t),
      ch = t.charId && chars[t.charId],
      eng = Conds.eng(ch ? ch.system : TS.sc.csys),
      hd = ch ? ch.data : t,
      Z = (t.zstay = t.zstay || {}),
      msg = [];
    for (const z of TS.sc.drawings || []) {
      if (!z.stay || z.type === 'text') continue;
      const now = inZone(z, x, y),
        was = inZone(z, fx, fy) || Z[z.id];
      if (now && !Z[z.id]) {
        const L = Conds.list(eng),
          d = L.find(c => c.id === z.stay) || L.find(c => c.name === z.stayName);
        if (!d || Conds.has(hd, d.id)) continue;
        Conds.add(eng, hd, d.id);
        Z[z.id] = d.id;
        msg.push(`${d.name}: поставлено (${z.name || 'зона'})`);
      } else if (!now && was && Z[z.id]) {
        Conds.remove(hd, Z[z.id]);
        msg.push(`${Conds.def(eng, Z[z.id]).name}: снято`);
        delete Z[z.id];
      }
    }
    if (!Object.keys(Z).length) delete t.zstay;
    if (!msg.length) return;
    if (ch) Chars.save(ch);
    toast(`${t.name || 'Токен'} — ${msg.join(', ')}`);
  }
  // зона удалена или у нее убрано «пока внутри»: снять состояние, которое она поставила, у всех токенов сцены
  // Состояние персонажа живет в его листе: если лист еще не загружен на стол, сначала загрузить (T.need),
  // и только потом снимать — иначе снялось бы с токена, а в листе осталось.
  async function stayOff(pairs) {
    const miss = [...new Set(pairs.map(([t]) => t.charId).filter(id => id && !TS.chars[id]))];
    if (miss.length) await T.need(miss).catch(() => 0);
    const saved = new Set();
    for (const [t, zid] of pairs) {
      const id = t.zstay && t.zstay[zid];
      if (!id) continue;
      const ch = t.charId && TS.chars[t.charId];
      if (t.charId && !ch) continue; // лист не загрузился: отметку оставляем, снимется при следующей попытке
      Conds.remove(ch ? ch.data : t, id);
      delete t.zstay[zid];
      if (!Object.keys(t.zstay).length) delete t.zstay;
      if (ch && !saved.has(ch)) {
        saved.add(ch);
        Chars.save(ch);
      }
    }
    return miss.length;
  }
  function stayDrop(z) {
    if (!z || !z.id) return;
    const pairs = (TS.sc.tokens || []).filter(t => t.zstay && t.zstay[z.id]).map(t => [t, z.id]);
    if (!pairs.length) return;
    return stayOff(pairs).then(n => {
      // лист догружался: вызвавший уже записал стол, а отметки сняты позже — записать еще раз
      if (n) save();
      draw();
    });
  }
  // токен убран со сцены (удален, ушел на другой этаж): снять с персонажа все, что поставили зоны этой сцены
  // (у статиста состояние на самом токене — снимается сразу, без ожидания)
  onTokenDrop(t => {
    if (!t.zstay) return;
    stayOff(Object.keys(t.zstay).map(zid => [t, zid])).then(n => {
      if (n) save();
      draw();
    });
  });
  // меню токена по правой кнопке (по мотивам меню токена Roll20)
  // свет от предметов своего персонажа (факел, фонарь, лампа, свеча): включен — предмет в руках (D&D, PF2e: отметка «в руках»,
  // GURPS и АвПП: не снят флажок «надето»)
  const LIGHT_SRC = /torch|факел|lantern|фонар|lamp|ламп|candle|свеч/i;
  const lightItems = ch =>
    ch && ch.data && ch.data.equip ? ch.data.equip.filter(e => LIGHT_SRC.test(`${e.en || ''} ${e.name || ''}`)) : [];
  const gurpsSys = ch => ch && gurpsy(ch.system);
  const lightOn = (ch, e) => (gurpsSys(ch) ? e.equipped !== false : !!e.equipped);
  // короткое меню своего токена у сетевого игрока: только то, что ему можно (can() в table-state.js)
  // призыв и превращение (table-summon.js, ленивый)
  const summon = (f, t) => need('summon').then(m => m.Summon[f](t));
  // бой идет, а своего токена в нем нет: игрок добавляет его сам (net-zone.js, «fight:»), как в Foundry
  const fightCan = t => TS.netp && Net.has('zone') && !!(TS.sc.combat || {}).on && !(TS.sc.combat.list || []).some(x => x.tid === t.id);
  function tokMenuPlayer(t, cx, cy) {
    const ch = t.charId && chars[t.charId],
      L = lightItems(ch),
      man = ch && gurpsSys(ch) && G$.ManPick ? G$.ManPick.html(ch.id, t.id, 'tkm-man') : '';
    const m = h(
      HTM`<div class="tkm" id="tkm" style="left:${Math.min(cx, innerWidth - 240)}px;top:${Math.min(cy, innerHeight - 320)}px">\
        <b>${esc(t.name || 'Токен')}</b>\
        <button type="button" data-k="quick">${icon('sheet')}Мини-лист: ресурсы и состояния</button>${
          man ? `<label class="tkm-f"><small>Маневр</small>${man}</label>` : ''
        }${
          can('rotate', t)
            ? `<button type="button" data-k="rotl">↶ Повернуть влево</button><button type="button" data-k="rotr">↷ Повернуть вправо</button>`
            : ''
        }${
          fightCan(t) ? `<button type="button" data-k="fight">${icon('u-to-combat')}Вступить в бой</button>` : ''
        }<button type="button" data-k="emo">${icon('u-chat')}Эмодзи над токеном</button>${(ch && (ch.petIds || []).length && `<button type="button" data-k="summon">${icon('u-summon')}Призвать спутника…</button>`) || ''}${
          t.was ? `<button type="button" data-k="morph">${icon('u-refresh')}Вернуть облик</button>` : ''
        }${L.slice(0, 4)
          .map(
            (e, i) =>
              HTM`<button type="button" data-k="light" data-i="${i}">${icon('u-light-source')}${lightOn(ch, e) ? 'Погасить' : 'Зажечь'}: ${esc(e.name || 'свет')}</button>`
          )
          .join(
            ''
          )}${can('look', t) && T.faces.list(t).length > 1 ? `<button type="button" data-k="face">${icon('u-refresh')}Сменить облик…</button>` : ''}${can('look', t) ? `<button type="button" data-k="cfg">${icon('settings')}Имя и картинка токена</button>` : ''}\
        </div>`
    );
    document.body.appendChild(m);
    const off = ev => {
      if (!m.contains(ev.target)) {
        m.remove();
        document.removeEventListener('pointerdown', off, true);
      }
    };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    m.onclick = async ev => {
      const b = ev.target.closest('button[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      m.remove();
      document.removeEventListener('pointerdown', off, true);
      if (k === 'quick') return T.mini && T.mini.open(t);
      if (k === 'emo') return Emoji.pick(t, T.menus.tokRect(t));
      if (k === 'summon') return summon('open', t);
      if (k === 'face') return T.faces.pick(t);
      if (k === 'fight') return Net.send('zone', { id: 'fight:' + t.id, sid: TS.sc.id });
      if (k === 'morph') return Net.send('zone', { id: 'sback:' + t.id, sid: TS.sc.id });
      if (k === 'cfg') return T.tokCfg.open(t);
      if (k === 'rotl' || k === 'rotr') {
        Facing.turn(t, k === 'rotr' ? 1 : -1);
        TS.dirtyVis = true;
        if (Net.has('move')) Net.send('move', { tokenId: t.id, x: t.x, y: t.y, face: t.face });
        return draw();
      }
      if (k === 'light' && ch) {
        const e = L[Number(b.dataset.i)];
        if (!e) return;
        const on = !lightOn(ch, e);
        e.equipped = on;
        await Chars.save(ch);
        TS.dirtyVis = true;
        draw();
        return toast(`${e.name || 'Свет'}: ${on ? 'горит' : 'погашен'}`);
      }
    };
  }
  function tokMenu(t, cx, cy) {
    const old = $('#tkm');
    if (old) old.remove();
    if (TS.player) return TS.netp && can('menu', t) ? tokMenuPlayer(t, cx, cy) : undefined;
    const ch = t.charId && chars[t.charId],
      m = h(
        HTM`<div class="tkm" id="tkm" style="left:${Math.min(cx, innerWidth - 220)}px;top:${Math.min(cy, innerHeight - 320)}px">\
          <b>${esc(t.name || 'Токен')}</b>
      ${
        ch ? `<button type="button" data-k="quick">${icon('sheet')}Мини-лист</button>` : ''
      }<button type="button" data-k="ping">${icon('vision')}Метка сюда и экраны игроков</button>\
          <button type="button" data-k="hide">${icon('fog')}${t.hidden ? 'Показать игрокам' : 'Скрыть от игроков'}</button>\
          ${TS.player && !TS.netp ? '' : `<button type="button" data-k="cfg">${icon('settings')}Настройки токена</button>`}\
          <button type="button" data-k="lock">${icon('shield')}${t.locked ? 'Открепить' : 'Закрепить на месте'}</button>\
          <details class="tkm-more"><summary>Еще</summary>\
          <button type="button" data-k="emo">${icon('u-chat')}Эмодзи над токеном</button>\
          <button type="button" data-k="summon">${icon('u-summon')}Призвать…</button>\
          <button type="button" data-k="morph">${icon('u-refresh')}${t.was ? 'Вернуть облик' : 'Превратить…'}</button>\
          <button type="button" data-k="party">${icon('initiative')}Собрать партию сюда</button>${
            floors().length > 1
              ? `${floorNext(1) ? '<button type="button" data-k="up">▲ На этаж выше</button>' : ''}${
                  floorNext(-1) ? '<button type="button" data-k="down">▼ На этаж ниже</button>' : ''
                }`
              : ''
          }\
          ${t.party ? '' : `<button type="button" data-k="patrol">${icon('u-party')}Патруль и «крадется»</button>`}\
          <button type="button" data-k="front">${icon('chevron')}На передний план</button><button type="button" data-k="back">${icon('chevron')}На задний план</button>\
          <button type="button" data-k="dup">${icon('copy')}Копировать</button></details>\
          <button type="button" data-k="del" class="bad">${icon('delete')}Убрать</button>\
          </div>`
      );
    document.body.appendChild(m);
    const off = ev => {
      if (!m.contains(ev.target)) {
        m.remove();
        document.removeEventListener('pointerdown', off, true);
      }
    };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    m.onclick = ev => {
      const b = ev.target.closest('[data-k]');
      if (!b) return;
      const k = b.dataset.k;
      m.remove();
      document.removeEventListener('pointerdown', off, true);
      if (k === 'quick') return T.mini ? T.mini.open(t) : G$.Quick.openFor(ch.id);
      if (k === 'cfg') return T.tokCfg.open(t);
      if (k === 'patrol') return T.tokCfg.open(t, 'patrol');
      tokAct(t, k);
    };
  }
  // действие над токеном из меню (короткого или кругового)
  function tokAct(t, k) {
    {
      if (k === 'emo') return Emoji.pick(t, T.menus.tokRect(t));
      if (k === 'summon' || k === 'morph') return summon(k === 'summon' ? 'open' : 'morph', t);
      if (k === 'ping') {
        const [x, y] = tc(t);
        TS.pingAt = { x, y, t: Date.now(), focus: true };
        TS.sc._ping = { ...TS.pingAt };
        draw();
        return push();
      }
      if (k === 'up' || k === 'down') {
        const s = floorNext(k === 'up' ? 1 : -1);
        if (!s) return;
        T.links.floor(t, s);
        return toast(`${t.name || 'Токен'}: этаж ${Number(s.floor) || 0} («${s.name}»)`);
      }
      if (k === 'party') {
        // «поставить партию» (как в Roll20): токены персонажей встают на клетки вокруг выбранного токена
        const c = cell(),
          P = TS.sc.tokens.filter(q => q !== t && (q.charId || q.pc) && !q.locked),
          ring = [];
        for (let r = 1; ring.length < P.length && r < 6; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy]);
        P.forEach((q, i) => {
          q.x = t.x + ring[i][0] * c * Math.max(1, t.size);
          q.y = t.y + ring[i][1] * c * Math.max(1, t.size);
        });
        toast(P.length ? `Партия собрана: ${P.length}` : 'Других токенов персонажей на сцене нет');
      }
      if (k === 'hide') t.hidden = !t.hidden;
      if (k === 'lock') t.locked = !t.locked;
      if (k === 'front') {
        TS.sc.tokens = [...TS.sc.tokens.filter(q => q !== t), t];
      }
      if (k === 'back') {
        TS.sc.tokens = [t, ...TS.sc.tokens.filter(q => q !== t)];
      }
      if (k === 'dup') {
        const n = { ...clone(t), id: uid(), x: t.x + cell(), y: t.y };
        if (n.charId) return toast('Персонажа копировать нельзя: поставь статиста');
        TS.sc.tokens.push(n);
        TS.sel = n;
      }
      if (k === 'del') {
        dropToken(t);
      }
      TS.dirtyVis = true;
      save();
      panel();
      draw();
    }
  }
  // групповой бросок: одна проверка всем персонажам сцены (по мотивам Monk's TokenBar).
  // Компактное окно у кнопки: проверка, сложность и «Бросить»; модификатор всем и пояснение — под «Подробнее»
  function groupRoll(anchor) {
    const PT = TS.sc.tokens
      .filter(t => t.charId && chars[t.charId])
      .map(t => ({ t, ch: chars[t.charId], L: G$.Sys.checks(chars[t.charId]) }))
      .filter(x => x.L.length);
    if (!PT.length) return toast('На сцене нет персонажей с листом (или библиотека системы еще грузится — попробуй еще раз)', 'bad');
    const names = [...new Set(PT.flatMap(x => x.L.map(c => c.name)))],
      d20 = () => 1 + Math.floor(Math.random() * 20);
    const box = Pop.open(
      anchor,
      HTM`<div class="row gap"><label class="f">Проверка<select data-gr="name">${names.map(n => `<option>${esc(n)}</option>`).join('')}</select></label>\
        <label class="f" data-tip="Класс сложности (d20) или сложность (Fate); в GURPS не нужна">КС или сложность<input type="number" data-gr="dc" placeholder="нет" style="width:5.5rem"></label>\
        <button type="button" class="btn" data-grgo="1">${icon('dice')}Бросить</button></div><div class="gr-out"></div>${Pop.more(
          HTM`<label class="f">Модификатор всем<input type="number" data-gr="mod" value="0" style="width:6rem"></label>\
            <p class="small muted">Fate: 4dF + навык против сложности. d20: бросок + модификатор против КС. GURPS: 3d6 под значение.</p>`
        )}`,
      { title: 'Групповой бросок', id: 'group', cls: 'tb-pop-wide' }
    );
    if (!box) return;
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-grgo]')) return;
      const name = $('[data-gr="name"]', box).value,
        dcv = $('[data-gr="dc"]', box).value,
        dc = dcv === '' ? null : Number(dcv),
        mod = Number($('[data-gr="mod"]', box).value) || 0;
      const rows = PT.map(x => {
        const c = x.L.find(y => y.name === name);
        if (!c) return `<tr><td>${esc(x.t.name || x.ch.name)}</td><td colspan="3" class="muted">нет такой проверки</td></tr>`;
        let roll,
          total,
          res = '';
        if (c.kind === 'gurps') {
          roll = roll3d6();
          const tg = c.v + mod;
          total = `${roll} против ${tg}`;
          const ok = ok3(roll, tg);
          res = ok ? `успех на ${Math.max(0, tg - roll)}` : `провал на ${roll - tg}`;
        } else if (c.kind === 'fate') {
          roll = [0, 0, 0, 0].map(() => Math.floor(Math.random() * 3) - 1).reduce((a, b2) => a + b2, 0);
          total = sign(roll + c.v + mod);
          if (dc !== null) {
            const m = roll + c.v + mod - dc;
            res = m >= 3 ? 'успех со стилем' : m > 0 ? 'успех' : m === 0 ? 'ничья' : 'провал';
          }
        } else {
          roll = d20();
          const tt = roll + c.v + mod;
          total = `${roll} ${sign(c.v + mod)} = ${tt}`;
          if (dc !== null) {
            if (c.kind === 'pf2') {
              let deg = tt >= dc + 10 ? 3 : tt >= dc ? 2 : tt <= dc - 10 ? 0 : 1;
              if (roll === 20) deg = Math.min(3, deg + 1);
              if (roll === 1) deg = Math.max(0, deg - 1);
              res = ['критический провал', 'провал', 'успех', 'критический успех'][deg];
            } else res = tt >= dc ? 'успех' : 'провал';
          }
        }
        return HTM`<tr><td>${esc(x.t.name || x.ch.name)}</td><td>${c.kind === 'gurps' ? c.v : sign(c.v)}</td><td><b>${total}</b>\
          </td><td class="${/провал/.test(res) ? 'bad' : ''}">${res}</td></tr>`;
      });
      $('.gr-out', box).morphHTML =
        `<table class="g-sk"><tr><th>Кто</th><th>Значение</th><th>Бросок</th><th>Итог</th></tr>${rows.join('')}</table>`;
    });
  }
  return { runZones, zonesWhen, zoneClick, inZone, stayDrop, tokMenu, tokAct, groupRoll };
}
export { makeZones };
