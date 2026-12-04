import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, Ammo, Basket, esc, sfxShare, sign, toast, uid } from './util.js';
import { Pop } from './table-pop.js';
import { FOM2 } from './engine-fom2.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { Facing } from './table-facing.js';
import { LightFx } from './light-fx.js';
import { sideOf } from './token-side.js';
import {
  coverByShare,
  rangeModBy,
  randPart,
  PART_LOC,
  FRAG_COVER,
  flankLine,
  segCircle,
  D20COVER,
  MAN,
  NO_ATK,
  collisionDice,
  d20,
  d6,
  dF,
  fTxt,
  fragOf,
  manSel,
  rofBonus,
  xr,
} from './combat.js';
// Атака по цели на столе: поправки на цель, боезапас у стола, расчет попадания, защиты и урона по системам, отмена, пересчет FoM2.
// Вынесено из table.js. T — доступ к состоянию и функциям стола (сцена, персонажи, перерисовка, сохранение).
// время записи журнала: всегда «чч:мм» (toLocaleTimeString().slice(0, 5) у часов до 10 давал «8:30:»)
const hhmm = (d = new Date()) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
// типы урона по-русски: GURPS (подписи калькулятора урона листа) и D&D (SRD); неизвестный тип остается как есть
const DMG_RU = {
  cr: 'дробящий',
  cut: 'режущий',
  imp: 'колющий',
  'pi-': 'пробивающий малый',
  pi: 'пробивающий',
  'pi+': 'пробивающий крупный',
  'pi++': 'пробивающий огромный',
  burn: 'ожог',
  cor: 'кислота',
  tox: 'яд',
  fat: 'усталость',
  slashing: 'рубящий',
  piercing: 'колющий',
  bludgeoning: 'дробящий',
  acid: 'кислота',
  cold: 'холод',
  fire: 'огонь',
  force: 'силовое поле',
  lightning: 'электричество',
  necrotic: 'некротическая энергия',
  poison: 'яд',
  psychic: 'психическая энергия',
  radiant: 'излучение',
  thunder: 'звук',
};
const dmgRu = t => DMG_RU[String(t || '').toLowerCase()] || t || '';
// способ атаки GURPS в скобках у названия: «Broadsword (Swung)»
// номер записи журнала: uid() плюс счетчик — две атаки подряд не получат один номер даже при одинаковом случайном числе
let recN = 0;
const recId = () => uid() + (++recN).toString(36);
const USE_RU = { swung: 'замах', swing: 'замах', thrust: 'укол', thrown: 'бросок', shooting: 'выстрел', shot: 'выстрел' };
function makeAttack(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const blockers = (...a) => T.blockers(...a),
    moveBlockers = (...a) => T.moveBlockers(...a),
    eyes = (...a) => T.eyes(...a),
    cast = (...a) => T.cast(...a),
    cell = (...a) => T.cell(...a),
    cellsD = (...a) => T.cellsD(...a),
    draw = (...a) => T.draw(...a),
    panel = (...a) => T.panel(...a),
    push = (...a) => T.push(...a),
    save = (...a) => T.save(...a),
    tc = (...a) => T.tc(...a);
  // постоянные объекты стола
  const { chars } = TS;
  // GURPS, поправки «на цель»: дальность по таблице скорости и дальности (Basic Set, с. 550), модификатор размера цели,
  // поза цели для дальнего боя (с. 551). Считаются по расстоянию между токенами и состояниям цели, уходят в корзину.
  const gurpsTok = t => {
    const ch = t.charId && chars[t.charId],
      S = ch && G$.Sys.now(ch.system);
    return !!(S && S.engine === 'gurps4');
  };
  const rangeMod = yd => rangeModBy(yd, TS.sc.rangeTable || '');
  function targetCalc(t) {
    const g = TS.sc.tokens.find(q => q.id === t.tgt);
    if (!g) return null;
    const [ax, ay] = tc(t),
      [bx, by] = tc(g),
      cells = cellsD(bx - ax, by - ay),
      dist = Math.round(cells * TS.sc.grid.unit * 10) / 10,
      yd = /м/i.test(TS.sc.grid.unitName || '') ? dist * 1.094 : dist;
    const P = smPost(g),
      // размер в ближнем бою: обычно размер цели; с настройкой сцены — разница размеров цели и атакующего (как в GURPS Game Aid)
      own = TS.sc.relSM ? smPost(t).sm : 0;
    return { g, dist, yd: Math.round(yd * 10) / 10, range: rangeMod(yd), ...P, smM: P.sm - own };
  }
  // размер и поза токена как поправки стрелку (Basic Set, с. 551)
  function smPost(g) {
    const gch = g.charId && chars[g.charId],
      sm = Number(gch ? gch.data.sm || 0 : g.sm || 0) || 0,
      C = gch ? gch.data.conds || [] : g.conds || [],
      has = id => C.some(c => c.id === id);
    const post = has('prone')
      ? ['лежит', -2]
      : has('crawl')
        ? ['ползет', -2]
        : has('sit')
          ? ['сидит', -2]
          : has('kneel')
            ? ['на коленях', -2]
            : has('crouch')
              ? ['пригнулась', -2]
              : null;
    return { sm, post };
  }
  const engOf = t => {
    const ch = t.charId && chars[t.charId],
      S = ch && G$.Sys.now(ch.system, () => panel());
    return S ? G$.Sys.eng(S) : null;
  };
  // русское название атаки для стола; английское остается в подсказке. GURPS — словарь системы (names.json),
  // D&D и PF2e — пока как в данных (движки не отдают перевод оружия)
  function atkName(a, S) {
    if (a.kind === 'gurps' && S && GURPS4.ruName) {
      const base = GURPS4.ruName(S, 'e', a.item || a.name) || GURPS4.ruName(S, 's', a.item || a.name),
        use = (String(a.name).match(/\(([^)]*)\)\s*$/) || [])[1] || '',
        useRu = USE_RU[use.toLowerCase()] || use;
      if (base) return { ru: base + (useRu ? ` (${useRu})` : ''), en: a.name };
      if (use && useRu !== use) return { ru: (a.item || a.name) + ` (${useRu})`, en: a.name };
    }
    return { ru: a.name, en: '' };
  }
  // остаток хода токена в бою: движение, парирования, блок, отступление (GURPS), удары и множественный штраф (PF2e)
  function turnLine(t, ch) {
    const C = TS.sc.combat;
    if (!C || !C.on || !G$.TurnAct || !ch) return '';
    const A = G$.TurnAct.ta(t),
      L = T.moveLimit ? T.moveLimit(t) : null,
      u = String(TS.sc.grid.unitName || ''),
      P = [];
    if (L) {
      const done = Number(A.moved) || 0,
        rest = Math.round((L.lim - done) * 10) / 10;
      P.push(`движение ${done} из ${L.lim} ${u}${rest >= 0 ? `, осталось ${rest}` : `, превышено на ${-rest}`} (${L.why})`);
    }
    if (ch.system === 'gurps4' || ch.system === 'avpp') {
      if (A.parry) P.push(`парирований ${A.parry} (следующее ${G$.TurnAct.parryPen(t, ch)})`);
      if (A.block) P.push('блок использован');
      if (A.retreat) P.push('отступление использовано');
    } else if (ch.system === 'pf2e') {
      const n = Number(A.atk) || 0;
      P.push(`ударов ${n}${n ? '' : ' (первый без штрафа)'}`);
    }
    return P.length
      ? `<p class="small tb-turnrem" title="Учет хода: сбрасывается в начале хода токена"><b>Ход:</b> ${esc(P.join('; '))}.</p>`
      : '';
  }
  // цели, отмеченные клавишей T (как в Foundry): атака со стола идет по ним, без выбора в списке
  const markedTargets = t => (TS.tgts || []).map(id => TS.sc.tokens.find(q => q.id === id)).filter(q => q && q !== t);
  // редкие поля цели свернуты; состояние блока помнится, пока открыт стол
  let rareOpen = false;
  document.addEventListener(
    'toggle',
    e => {
      if (e.target.classList && e.target.classList.contains('tb-rare')) rareOpen = e.target.open;
    },
    true
  );
  // отметка «реакция: без штрафа» у PF2 (множественный штраф атаки не считается)
  document.addEventListener('change', e => {
    const c = e.target;
    if (!c.dataset || c.dataset.ttnomap === undefined || !TS.sel) return;
    if (c.checked) TS.sel.tnomap = true;
    else delete TS.sel.tnomap;
    const K = G$.Table && G$.Table.kit;
    if (K && K.save) K.save();
  });
  // боезапас у стола: что заряжено и кнопка смены магазина (берется самый полный подходящий)
  const nextMag = (eq, w) =>
    Ammo.fits(eq, w)
      .filter(m => Ammo.id(m) !== w.loaded && m.mag.cur > 0)
      .sort((p, q) => q.mag.cur - p.mag.cur)[0] || null;
  function ammoLines(t, ch) {
    const eq = ch.data.equip || [];
    return eq
      .filter(w => !w.mag && (Ammo.tracked(eq, w) || (t.reload && t.reload.wid === Ammo.id(w))))
      .map(w => {
        const m = Ammo.loaded(eq, w),
          nx = nextMag(eq, w),
          rl = t.reload && t.reload.wid === Ammo.id(w) ? t.reload : null,
          R = gurpsTok(t) ? Ammo.reload(w) : { n: 0 },
          kn = Ammo.kindName(m);
        return HTM`<p class="small tb-ammo"><b>${esc(w.name || 'Оружие')}</b>: <span class="${m && m.mag.cur && !rl ? '' : 'bad'}">${
          rl ? `перезарядка, осталось ходов: ${rl.left}` : m ? `${m.mag.cur} из ${m.mag.cap}${kn ? ', ' + esc(kn) : ''}` : 'не заряжено'
        }\
          </span> \
          ${
            rl
              ? HTM`<button type="button" class="btn ghost sm" data-tmagnow="1" title="Решение ведущего: закончить перезарядку сейчас (например, Быстрое выхватывание)">Готово \
                сейчас</button>`
              : nx
                ? HTM`<button type="button" class="btn ghost sm" data-tmag="${esc(Ammo.id(w))}" title="Зарядить: ${esc(nx.name || 'магазин')} (${nx.mag.cur} из ${nx.mag.cap}\
                  ${Ammo.kindName(nx) ? ', ' + esc(Ammo.kindName(nx)) : ''})${
                    R.n && TS.sc.combat.on ? `. В бою займет ходов: ${R.n * (R.each ? nx.mag.cur : 1)}` : ''
                  }\
                  ">${m ? 'Сменить магазин' : 'Зарядить'}</button>`
                : '<span class="muted">запасных магазинов нет</span>'
          }\
          </p>`;
      })
      .join('');
  }
  // перезарядка закончена: магазин в оружии
  async function reloadDone(t) {
    const ch = chars[t.charId],
      eq = (ch && ch.data.equip) || [],
      rl = t.reload,
      w = rl && eq.find(x => Ammo.id(x) === rl.wid),
      m = rl && eq.find(x => Ammo.id(x) === rl.mag);
    delete t.reload;
    if (!w || !m) return '';
    eq.forEach(x => {
      if (x.loaded === rl.mag) delete x.loaded;
    });
    w.loaded = rl.mag;
    Ammo.reloadSfx(w);
    await api.charSave(ch);
    return `${t.name || ch.name}: ${w.name} заряжено (${m.mag.cur} из ${m.mag.cap})`;
  }
  // смена магазина. В бою GURPS занимает столько маневров «Подготовка», сколько указано в скобках у «Выстрелов» оружия
  // (Basic Set, с. 270, 373); «i» — время на каждый выстрел. Нажатие — первый такой ход, остальные идут сами в начале раундов.
  // Быстрое выхватывание (Basic Set, с. 194): «Стрела» — для лука, арбалета и духовой трубки, «Боеприпасы» — для огнестрельного и лучевого;
  // успешный бросок сокращает перезарядку на ход
  function fastDraw(ch, w) {
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.skillLevel) return null;
    const arrow = /bow|blowpipe|лук|арбалет/i.test(w.name || ''),
      sk = (ch.data.skills || []).find(
        x =>
          /^(Fast-Draw|Быстрое выхватывание)/i.test(x.name || '') &&
          (Number(x.points) || 0) > 0 &&
          (arrow ? /arrow|стрел/i : /ammo|боеприпас/i).test(x.specialization || '')
      );
    if (!sk) return null;
    const lvl = E.skillLevel(ch.data, sk).lvl,
      roll = d6() + d6() + d6(),
      ok = roll <= 4 || (roll <= lvl && roll < 17);
    return { ok, text: `Быстрое выхватывание 3d6 = ${roll} против ${lvl} — ${ok ? 'на ход быстрее' : 'не вышло'}` };
  }
  async function swapMag(t, wid) {
    const ch = chars[t.charId],
      eq = (ch && ch.data.equip) || [],
      w = eq.find(x => Ammo.id(x) === wid),
      nx = w && nextMag(eq, w);
    if (!nx) return toast('Запасных магазинов нет', 'bad');
    const R = gurpsTok(t) && TS.sc.combat.on ? Ammo.reload(w) : { n: 0 },
      fd = R.n ? fastDraw(ch, w) : null,
      turns = Math.max(0, R.n * (R.each ? nx.mag.cur : 1) - (fd && fd.ok ? 1 : 0));
    if (R.n && turns === 0) {
      w.loaded = Ammo.id(nx);
      Ammo.reloadSfx(w);
      await api.charSave(ch);
      panel();
      return toast(`${w.name}: заряжено сразу. ${fd.text}`);
    }
    if (turns > 0) {
      delete w.loaded;
      t.reload = { wid, mag: Ammo.id(nx), left: turns - 1 };
      t.man = 'ready';
      await api.charSave(ch);
      if (t.reload.left <= 0) toast(await reloadDone(t));
      else toast(`${w.name}: перезарядка, ходов всего ${turns} — этот первый. Маневр «Подготовка»${fd ? '. ' + fd.text : ''}`);
      save();
      panel();
      return draw();
    }
    w.loaded = Ammo.id(nx);
    Ammo.reloadSfx(w);
    await api.charSave(ch);
    panel();
    toast(`${w.name}: заряжено — ${nx.name || 'магазин'} (${nx.mag.cur} из ${nx.mag.cap})`);
  }
  // укрытие по карте. PF2e (Player Core, с. 424): линия от центра к центру; преграда — обычное укрытие, существо на линии — малое.
  // D&D (SRD 5.2.1, Cover): половинное — закрыта хотя бы половина цели или мешает существо, три четверти — хотя бы три четверти, полное — вся;
  // доля считается по девяти точкам клетки цели, закрытым стенами от центра атакующего
  function mapCover(t, g, K, wallsOnly = false) {
    const [ax, ay] = tc(t),
      [bx, by] = tc(g),
      S = blockers(eyes(t)),
      blocked = (x, y) => {
        const h = cast(ax, ay, x - ax, y - ay, S);
        return !!h && Math.hypot(h[0] - ax, h[1] - ay) < Math.hypot(x - ax, y - ay) - 1;
      },
      body = wallsOnly
        ? null
        : TS.sc.tokens.find(
            q => q !== t && q !== g && !q.hidden && segCircle([ax, ay], [bx, by], tc(q), ((Number(q.size) || 1) * cell()) / 2 - 2)
          );
    if (K === 'pf2e') {
      if (blocked(bx, by)) return { k: 'std', why: 'преграда на линии' };
      if (!body) return { k: '' };
      // существо на два размера больше и атакующего, и цели дает обычное укрытие (Player Core, с. 424)
      // категории размера по клеткам токена: меньше клетки — крошечный, 1 — маленький или средний, 2 — большой, 3 — огромный, 4+ — исполинский
      const cat = q => ((Number(q.size) || 1) < 1 ? 0 : Math.min(5, Math.floor(Number(q.size) || 1) + 1)),
        big = cat(body) >= Math.max(cat(t), cat(g)) + 2;
      return { k: big ? 'std' : 'lesser', why: `на линии ${body.name || 'токен'}${big ? ' (намного крупнее)' : ''}` };
    }
    const sz = (Number(g.size) || 1) * cell(),
      P = [];
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) P.push([g.x + sz * fx, g.y + sz * fy]);
    const n = P.filter(p => blocked(p[0], p[1])).length,
      k = coverByShare(n / P.length);
    if (k) return { k, why: `закрыто ${n} из ${P.length} точек цели` };
    return body ? { k: 'half', why: 'на линии ' + (body.name || 'токен') } : { k: '' };
  }
  // фланг PF2e по карте: союзник (та же сторона: персонажи или статисты) вплотную к цели, и линия между центрами проходит через
  // противоположные стороны или углы ее клетки
  function mapFlank(t, g, reachA = false) {
    const c = cell(),
      sz = q => (Number(q.size) || 1) * c,
      // в досягаемости: вплотную, с «длинным» оружием — на клетку дальше
      adj = (q, reach) => {
        const [qx, qy] = tc(q),
          [gx, gy] = tc(g),
          lim = (sz(q) + sz(g)) / 2 + c * 0.1 + (reach ? c : 0);
        return Math.abs(qx - gx) <= lim && Math.abs(qy - gy) <= lim;
      },
      // длинное оружие союзника — по его ударам; способен действовать — не без сознания, не парализован, не окаменел, не при смерти
      reachOf = q => {
        const qc = q.charId && chars[q.charId],
          QS = qc && G$.Sys.now(qc.system),
          QE = QS && G$.Sys.eng(QS);
        try {
          return !!(QE && QE.strikeList && QE.strikeList(QS, qc.data, qc).some(x => x.reach && !x.ranged));
        } catch (e) {
          return false;
        }
      },
      acts = q => {
        const hold = q.charId && chars[q.charId] ? chars[q.charId].data : q;
        return !['unconscious', 'paralyzed', 'petrified', 'dying', 'dead'].some(k => Conds.has(hold, k));
      };
    if (!adj(t, reachA)) return null;
    const ally = TS.sc.tokens.find(
      q =>
        q !== t &&
        q !== g &&
        !q.hidden &&
        sideOf(q) === sideOf(t) &&
        acts(q) &&
        adj(q, reachOf(q)) &&
        flankLine(tc(t), tc(q), [g.x, g.y, sz(g), sz(g)])
    );
    return ally ? ally.name || 'союзник' : null;
  }
  function targetBox(t) {
    const r = targetCalc(t),
      others = TS.sc.tokens.filter(q => q !== t),
      G = gurpsTok(t),
      ch = chars[t.charId],
      S = G$.Sys.now(ch.system),
      E = G$.Sys.eng(S),
      F = !!(E && E.fate);
    let L = [];
    try {
      L = E.strikeList(S, ch.data, ch);
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    const g = r && r.g,
      gch = g && g.charId && chars[g.charId];
    const marked = markedTargets(t),
      // свет у цели и что он значит для броска (light-fx.js): строка в панели с причиной
      lkP = (() => {
        if (!r) return '';
        try {
          const look = T.lookAt(t, r.g);
          if (!look || !look.on) return '';
          const eng = ch && ch.system,
            m = G
              ? LightFx.gurps(look).note
              : eng === 'pf2e'
                ? LightFx.pf2(look).why
                : eng === 'dnd2024'
                  ? LightFx.dnd(look).why && 'помеха на атаку: ' + LightFx.dnd(look).why
                  : '';
          return `<p class="small tb-light">${esc(LightFx.line(look))}${m ? '. <b>' + esc(m) + '</b>' : ''}</p>`;
        } catch (e) {
          return '';
        }
      })();
    return HTM`<details class="tb-menu tb-fold" data-fold="atk"${(TS.ui.fold || {}).atk === false ? '' : ' open'}><summary>Цель и атака</summary><div>${
      G
        ? `<label class="f">Маневр${manSel(t, 'data-ttman="a"')}</label><div class="row gap tb-aopt"><label class="f sm" title="Basic Set, с. 369: за каждые −2 к навыку защиты цели −1; итог не ниже 10">Обманная<select data-ttdec="1">${[
            0, 1, 2, 3, 4,
          ]
            .map(n => `<option value="${n}"${(Number(t.tdec) || 0) === n ? ' selected' : ''}>${n ? '−' + n + ' к защите' : 'нет'}</option>`)
            .join(
              ''
            )}</select></label><label class="chk sm" title="Basic Set, с. 370: две атаки ближнего боя, обе −6"><input type="checkbox" data-ttrapid="1"${t.trapid ? ' checked' : ''}><span>Быстрый удар</span></label></div>`
        : ''
    }${
      // АвПП: школа урона атаки (по умолчанию — из описания заклинания или предмета)
      G && ch.system === 'avpp' && G$.AvSchools
        ? `<label class="f">Школа урона<select data-ttschool="1"><option value="">как у атаки</option>${G$.AvSchools.list()
            .map(s => `<option value="${s.id}"${t.tschool === s.id ? ' selected' : ''}>${esc(s.name)}</option>`)
            .join('')}</select></label>`
        : ''
    }${
      marked.length > 1
        ? `<p class="small tb-tgts">Цели (отмечены клавишей T): <b>${marked.map(q => esc(q.name || 'Токен')).join(', ')}</b>. Атака пойдет по каждой.</p>`
        : ''
    }${lkP}<select title="Цель атаки. Быстрее: наведи мышь на токен и нажми T (Shift+T — добавить еще цель)" \
      data-ttgt="1"><option value="">— цель —</option>${others
        .map(q => `<option value="${q.id}"${t.tgt === q.id ? ' selected' : ''}>${esc(q.name || 'Токен')}</option>`)
        .join('')}\
      </select>
      \
      ${
        r
          ? HTM`${
              G
                ? HTM`<p class="small">До цели ${r.dist} ${esc(TS.sc.grid.unitName || '')} (${r.yd} ярд.): дальность <b>${sign(r.range)}</b>${r.sm ? ` · размер цели <b>${sign(r.sm)}</b>` : ''}\
                  ${r.post ? ` · цель ${r.post[0]} <b>${sign(r.post[1])}</b> (дальний бой)` : ''}</p>
        \
                  <div class="row gap">\
                  <button type="button" class="btn ghost sm" data-ttb="r" title="Дальность, размер и поза цели — к следующему броску">Дальний бой ${sign(r.range + r.sm + (r.post ? r.post[1] : 0))}\
                  </button>${
                    r.smM
                      ? HTM`<button type="button" class="btn ghost sm" data-ttb="m" title="Размер цели${TS.sc.relSM ? ' минус размер атакующего' : ''}">Ближний бой ${sign(r.smM)}\
                        </button>`
                      : ''
                  }\
                  </div>`
                : `<p class="small">До цели ${r.dist} ${esc(TS.sc.grid.unitName || '')}.</p>`
            }\
            
        \
            <div class="grid2 small">${
              gch
                ? ''
                : G
                  ? [
                      ['def', 'Уклонение цели'],
                      ['par', 'Парирование цели'],
                      ['blk', 'Блок цели'],
                    ]
                      .map(
                        ([k, n]) =>
                          `<label class="f">${n}<input type="number" data-ttf="${k}" value="${g[k] ?? ''}" placeholder="нет"></label>`
                      )
                      .join('')
                  : F
                    ? HTM`<label class="f">Защита цели (навык)<input type="number" data-ttf="fdef" value="${g.fdef ?? ''}" placeholder="0">\
                      </label><label class="f" title="Сколько пунктов брони цель может призвать">Броня цели, пунктов<input type="number" min="0" data-ttf="farm" value="${g.farm ?? ''}\
                      " \
                      placeholder="0"></label>`
                    : `<label class="f">КД цели<input type="number" data-ttf="ac" value="${g.ac ?? ''}" placeholder="10"></label>`
            }\
            ${
              G
                ? HTM`<label class="f">Защита цели<select data-ttd="1">${[
                    ['auto', 'лучшая из доступных'],
                    ['dodge', 'уклонение'],
                    ['parry', 'парирование'],
                    ['block', 'блок'],
                    ['none', 'без защиты'],
                  ]
                    .map(([k, n]) => `<option value="${k}"${(t.tdef || 'auto') === k ? ' selected' : ''}>${n}</option>`)
                    .join('')}\
                  </select>\
                  </label><label class="f">Куда бьет<select data-ttl="1">${Object.entries(GURPS4.LOC)
                    .map(
                      ([k, v]) =>
                        `<option value="${k}"${(t.tloc || 'torso') === k ? ' selected' : ''}>${v[0]}${v[1] ? ' (' + v[1] + ')' : ''}</option>`
                    )
                    .join('')}\
                  </select>\
                  </label>`
                : ''
            }\
            ${
              F
                ? HTM`${
                    gch && fateSkills(gch)
                      ? HTM`<label class="f">Чем защищается цель<select data-ttfd="1">${fateSkills(gch)
                          .map(
                            ([n, v]) => `<option value="${esc(n)}"${fateDef(t, gch) === n ? ' selected' : ''}>${esc(n)} ${sign(v)}</option>`
                          )
                          .join('')}\
                        </select>\
                        </label>`
                      : ''
                  }\
                  <label \
                  class="f">Вред<select data-ttfk="1">\
                  <option value="phys"${t.tfk !== 'ment' ? ' selected' : ''}>физический</option><option value="ment"${t.tfk === 'ment' ? ' selected' : ''}>ментальный</option>\
                  </select></label>`
                : ''
            }\
            ${G ? `<label class="f">Маневр цели${manSel(g, 'data-ttman="g"')}</label>` : ''}${
              !G && !F
                ? (() => {
                    const K = ch.system === 'pf2e' ? 'pf2e' : 'dnd',
                      M = mapCover(t, g, K),
                      nm = k => (k === 'total' ? 'полное' : (D20COVER[K].list.find(x => x[0] === k) || [0, 'нет'])[1]),
                      fl =
                        K === 'pf2e'
                          ? mapFlank(
                              t,
                              g,
                              L.some(x => x.reach && !x.ranged)
                            )
                          : null;
                    return HTM`<label class="f" title="${D20COVER[K].ref}. «По карте»: ${
                      K === 'pf2e'
                        ? 'линия от центра к центру — преграда дает обычное укрытие, существо на линии — малое (Player Core, с. 424)'
                        : 'по доле цели, закрытой стенами от атакующего; существо на линии — половинное'
                    }\
                      ">Укрытие \
                      цели<select data-ttcov="1"><option value=""${!t.tcov ? ' selected' : ''}>по карте: ${nm(M.k || 'none')}${M.why ? ' (' + M.why + ')' : ''}</option>${D20COVER[
                        K
                      ].list
                        .map(
                          ([k, n, v]) =>
                            `<option value="${k}"${t.tcov === k ? ' selected' : ''}>${n}${v ? ' +' + v + ' к КД' : ''}</option>`
                        )
                        .join('')}\
                      </select>\
                      </label>\
                      ${
                        K === 'pf2e'
                          ? HTM`<label class="f" title="Цель во фланге «застигнута врасплох» для ближних атак фланкирующих: −2 к КД (Player Core, с. 425). «По карте»: союзник рядом \
                            с целью на противоположной стороне или углу">Фланг<select data-ttflank="1">\
                            ${[
                              ['', `по карте: ${fl ? 'да, с «' + fl + '»' : 'нет'}`],
                              ['yes', 'да (−2 КД)'],
                              ['no', 'нет'],
                            ]
                              .map(
                                ([k, n]) =>
                                  `<option value="${k}"${
                                    (t.tflank === true ? 'yes' : t.tflank || '') === k ? ' selected' : ''
                                  }>${esc(n)}</option>`
                              )
                              .join('')}\
                            </select></label><label class="chk small" title="Множественный штраф атаки (Player Core, с. 415): второй удар за ход −5 (ловкое −4), третий и далее −10 (−8). Реакция (удар по возможности) считается без штрафа: отметь, чтобы не копить">\
                            <input type="checkbox" data-ttnomap="1"${t.tnomap ? ' checked' : ''}><span>Реакция: без штрафа и счета ударов (ударов за ход: ${
                              (G$.TurnAct && Number(G$.TurnAct.ta(t).atk)) || 0
                            })</span></label>`
                          : ''
                      }`;
                  })()
                : ''
            }\
            ${
              Ammo.mags(ch.data.equip).length || L.some(x => x.ranged && x.rof > 1)
                ? `<label class="f">Выстрелов<input type="number" min="1" data-ttshots="1" value="${Number(t.tshots) || 1}"></label>`
                : ''
            }\
            </div>${
              G
                ? HTM`<details class="tb-rare"${rareOpen || g.flex || g.tol || Number(g.vuln || 1) > 1 || g.hard || t.tgcov ? ' open' : ''}\
                  >\
                  <summary>Особенности цели</summary><div class="grid2 small">`
                : '<div class="grid2 small">'
            }\
            ${
              G && !gch
                ? HTM`<label class="f">Броня цели<select data-ttp="flex"><option value="">жесткая или нет</option><option value="1"${g.flex ? ' selected' : ''}>гибкая</option>\
                  </select></label><label class="f">Устойчивость к ранениям<select data-ttp="tol">${[
                    ['', 'нет'],
                    ['unliving', 'неживой'],
                    ['homog', 'однородный'],
                    ['diffuse', 'рассеянный'],
                  ]
                    .map(([k, n]) => `<option value="${k}"${(g.tol || '') === k ? ' selected' : ''}>${n}</option>`)
                    .join('')}\
                  </select>\
                  </label><label class="f">Навык цели (для финта)<input type="number" data-ttf="fskill" value="${g.fskill ?? ''}" placeholder="10">\
                  </label><label class="f">СЛ цели (для отбрасывания)<input type="number" data-ttf="st" value="${g.st ?? ''}" placeholder="10">\
                  </label><label class="f">ЗД цели (тяжелая рана)<input type="number" data-ttf="ht" value="${g.ht ?? ''}" placeholder="10">\
                  </label><label class="f">ЛВ цели (падение)<input type="number" data-ttf="dxv" value="${g.dxv ?? ''}" placeholder="10">\
                  </label>`
                : ''
            }\
            ${
              G
                ? HTM`<label class="f">Уязвимость цели к этому урону<select data-ttp="vuln">${[1, 2, 3, 4]
                    .map(n => `<option value="${n}"${Number(g.vuln || 1) === n ? ' selected' : ''}>${n === 1 ? 'нет' : '×' + n}</option>`)
                    .join('')}\
                  </select>\
                  </label><label class="f">Усиленное СП цели<input type="number" min="0" max="5" data-ttf="hard" value="${g.hard || 0}">\
                  </label>`
                : ''
            }\
            ${
              // D&D и PF2: стойкость цели к урону этой атаки (как «Уязвимость» у GURPS — задается на цель)
              G
                ? ''
                : L.some(x => x.kind === 'pf2')
                  ? `<label class="f" title="Слабость прибавляется к урону, сопротивление вычитается (Player Core)">Слабость цели к этому урону<input type="number" min="0" data-ttf="pfweak" value="${g.pfweak || 0}"></label><label class="f">Сопротивление цели этому урону<input type="number" min="0" data-ttf="pfres" value="${g.pfres || 0}"></label>`
                  : !L.some(x => x.kind === 'd20')
                    ? ''
                    : `<label class="f" title="SRD 5.2: сопротивление — урон вдвое меньше (с округлением вниз), уязвимость — вдвое больше, иммунитет — урона нет">Цель к этому урону<select data-ttp="dmul">${[
                        ['', 'обычно'],
                        ['half', 'сопротивление (½)'],
                        ['double', 'уязвимость (×2)'],
                        ['immune', 'иммунитет (0)'],
                      ]
                        .map(([k, n]) => `<option value="${k}"${(g.dmul || '') === k ? ' selected' : ''}>${n}</option>`)
                        .join('')}</select></label>`
            }            ${G && !gch ? `<label class="f">СП цели<input type="number" min="0" data-ttf="dr" value="${g.dr || 0}"></label>` : ''}${
              G && gch ? '<p class="small muted">СП цели берется с ее листа по части тела.</p>' : ''
            }\
            ${gch || !G ? '' : `<label class="f">Размер цели<input type="number" data-ttsm="1" value="${r.sm}"></label>`}${
              G
                ? HTM`<label class="f" title="Basic Set, с. 407–408. Действует на дальние атаки. «По карте»: стены и токены на линии выстрела считаются сами">Укрытие цели<select data-ttgcov="1">${[
                    [
                      '',
                      (() => {
                        const m = mapCover(t, g, 'dnd', true);
                        return m.k ? `по карте: −2 (${m.why})` : 'по карте: нет';
                      })(),
                    ],
                    ['none', 'нет (не учитывать карту)'],
                    ['half', 'часть тела открыта наполовину (−2)'],
                    ['through', 'стреляю сквозь укрытие (−2, СП укрытия)'],
                  ]
                    .map(([k, n]) => `<option value="${k}"${(t.tgcov || '') === k ? ' selected' : ''}>${n}</option>`)
                    .join('')}\
                  </select>\
                  </label><label class="f" title="«Упасть на землю»: уклонение +3; успех — на шаг дальше от центра или в укрытие, если оно в шаге; нырнувший лежит (Basic \
                  Set, с. 377)">Задетые взрывом<select data-ttexd="1">${[
                    ['', 'ныряют (уклонение +3)'],
                    ['cover', 'ныряют, укрытие в шаге'],
                    ['stand', 'не уклоняются'],
                  ]
                    .map(([k, n]) => `<option value="${k}"${(t.texd || '') === k ? ' selected' : ''}>${n}</option>`)
                    .join('')}\
                  </select>\
                  </label><label class="f" title="СП преграды плюс четверть ее ЕЖ (Basic Set, с. 408, 559)">СП укрытия<input type="number" min="0" data-ttgcovdr="1" value="${esc(String(t.tgcovdr ?? ''))}\
                  " \
                  placeholder="0"></label>`
                : ''
            }\
            </div>${G ? '</details>' : ''}${turnLine(t, ch)}${ammoLines(t, ch)}
        \
            <p class="small muted">Бросок попадания, защита, урон и броня за один раз. Урон сразу снимается с цели.${
              G ? ' Для дальнего боя дальность, размер и поза считаются сами.' : ''
            }\
            </p>
        \
            <div class="row gap">\
            <button type="button" class="btn ghost sm" data-tvs="1">Встречный бросок</button></div>
        <div class="tb-atk">${
          L.map((a, i) => {
            const N = atkName(a, S);
            return HTM`<button type="button" class="btn ghost sm" data-tatk="${i}" title="${esc(N.en ? N.en + ': ' : '')}${esc(a.dmg)} ${esc(dmgRu(a.type))}">${esc(N.ru)} <b>${a.kind === 'gurps' ? a.hit : sign(a.hit)}\
              </b>\
              </button>`;
          }).join('') || '<span class="muted small">Атак нет: дай персонажу оружие.</span>'
        }\
            </div>`
          : '<p class="small muted">Выбери цель: атака посчитается сама, урон снимется с цели.</p>'
      }\
      </div>\
      </details>`;
  }
  // компактное окно атаки у токена (table-menus.js): цель, расстояние и кнопки атак; все поля цели — под «Подробнее»
  function attackPop(t) {
    const ch = chars[t.charId],
      S = ch && G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.strikeList) return '<p class="small muted">У этой системы нет атак по цели: бросай с листа персонажа.</p>';
    const r = targetCalc(t),
      others = TS.sc.tokens.filter(q => q !== t && !q.party),
      marked = markedTargets(t);
    let L = [];
    try {
      L = E.strikeList(S, ch.data, ch);
    } catch (e) {
      /* сбой не мешает работе: список атак остается пустым */
    }
    return HTM`<div class="tb-apop"><label class="f" title="Быстрее: наведи мышь на токен и нажми T (Shift+T — еще одна цель)">Цель<select data-ttgt="1"><option value="">— выбери цель —</option>${others
      .map(q => `<option value="${q.id}"${t.tgt === q.id ? ' selected' : ''}>${esc(q.name || 'Токен')}</option>`)
      .join('')}</select></label>${
      marked.length > 1
        ? `<p class="small tb-tgts">Цели: <b>${marked.map(q => esc(q.name || 'Токен')).join(', ')}</b>. Атака пойдет по каждой.</p>`
        : ''
    }${
      r
        ? HTM`<p class="small muted">До цели ${r.dist} ${esc(TS.sc.grid.unitName || '')}${gurpsTok(t) ? `: дальность ${sign(r.range)}${r.sm ? `, размер цели ${sign(r.sm)}` : ''}` : ''}.</p>\
          <div class="tb-atk">${
            L.map((a, i) => {
              const N = atkName(a, S);
              return `<button type="button" class="btn sm" data-tatk="${i}" title="${esc(N.en ? N.en + ': ' : '')}${esc(a.dmg)} ${esc(dmgRu(a.type))}">${esc(N.ru)} <b>${a.kind === 'gurps' ? a.hit : sign(a.hit)}</b></button>`;
            }).join('') || '<span class="muted small">Атак нет: дай персонажу оружие.</span>'
          }</div>${
            // стрельба очередью: число выстрелов прямо в окне атаки (до скорострельности оружия)
            L.some(a => a.kind === 'gurps' && a.ranged && a.rof > 1)
              ? `<label class="f sm tb-shots" title="Очередь: бонус к попаданию, попадания по запасу успеха и отдаче (Basic Set, с. 373)">Выстрелов (до ${Math.max(...L.filter(a => a.ranged).map(a => a.rof || 1))})<input type="number" min="1" data-ttshots="1" value="${Number(t.tshots) || 1}"></label>`
              : ''
          }`
        : '<p class="small muted">Выбери цель в списке или нажми T над ее токеном — появятся кнопки атак.</p>'
    }${Pop.more(targetBox(t))}</div>`;
  }
  // атака по цели: попадание → защита → урон → броня → занесение, с отменой (журнал атак хранится в сцене)
  // Fate: навыки цели для защиты (по убыванию) и выбранный навык; пока не выбран — Атлетика
  const fateSkills = gch => {
      const GS = G$.Sys.now(gch.system),
        GE = GS && G$.Sys.eng(GS);
      return GE && GE.fate && GE.skills ? Object.entries(GE.skills(GS, gch.data)).sort((a, b) => b[1] - a[1]) : null;
    },
    fateDef = (t, gch) => {
      const L = fateSkills(gch) || [];
      return L.some(x => x[0] === t.tfd) ? t.tfd : (L.find(x => x[0] === 'Атлетика') || L[0] || [''])[0];
    };
  const Sys2 = c => G$.Sys.get(c.system);
  async function attack(t, i, opt = {}) {
    const r = targetCalc(t);
    if (!r) return;
    const g = r.g,
      ch = chars[t.charId],
      S = G$.Sys.now(ch.system),
      E = G$.Sys.eng(S),
      a = E.strikeList(S, ch.data, ch)[i];
    if (!a) return;
    // атака заклинанием или врожденной атакой (не оружием из снаряжения): снаряд, луч или струя к цели
    if (G$.SpellFx && r.g) {
      const nm = String(a.item || a.name || ''),
        isEq = (ch.data.equip || []).some(e => e.name === nm || e.ru === nm),
        sp = (ch.data.spells || []).find(x => x.name === nm || x.ru === nm),
        sc = t.tschool || (G$.AvSchools ? G$.AvSchools.schoolOfText((sp || {}).local_notes || (sp || {}).notes || '') : ''),
        fx = isEq
          ? null
          : G$.SpellFx.spellFx(sp || { name: a.name, item: a.item }, { school: sc, type: a.type, force: !!sp || !!a.natural });
      if (fx && !(a.natural && !sp && !/burn|cor|tox/.test(a.type || '') && !G$.SpellFx.spellFx({ name: a.name })))
        G$.SpellFx.play(fx, t, r.g);
    }
    const gch = g.charId && chars[g.charId],
      GS = gch && (await G$.Sys.get(gch.system)),
      GE = GS && G$.Sys.eng(GS),
      def = gch && GE && GE.defOf ? GE.defOf(GS, gch.data) : {},
      bk = Basket.take(),
      fxA = Basket.fx([a.ranged ? 'ratk' : 'atk']),
      bs = bk.reduce((n, x) => n + x.v, 0) + fxA.sum,
      L = [],
      nm = g.name || 'цель',
      AN = atkName(a, S).ru;
    // состояние цели до атаки: отмена и Ctrl+Z возвращают его, если атака что-то поменяла
    const snapG = () =>
        gch ? JSON.stringify(gch.data) : JSON.stringify({ hp: g.hp ? g.hp.v : null, conds: g.conds || [], x: g.x, y: g.y, farm: g.farm }),
      g0 = snapG(),
      hp0 = g.hp ? g.hp.v : undefined,
      conds0 = JSON.stringify(g.conds || []);
    // атака не состоялась — модификаторы возвращаются в корзину
    const refuse = m => {
      // выстрелы уже потрачены (отказ после расхода, например цель за полным укрытием) — вернуть их
      if (ammoUsed) {
        if (ammoUsed.reloadTok && t.reload && t.reload.auto) delete t.reload;
        ammoBack(ammoUsed, 1);
        ammoUsed = null;
      }
      Basket.items = [...bk, ...Basket.items];
      Basket.paint();
      return toast(m, 'bad');
    };
    let exScat = null,
      fRec = null,
      ammoUsed = null,
      gInj = null,
      kbMove = null,
      kbFall = false,
      exBasic = 0,
      // критическое попадание PF2: «при смерти» от крита растет сильнее (передается в PF2.hurt)
      pfCrit = false,
      dndCrit = false;
    let dmg = 0,
      note = bk.length || fxA.list.length ? ` (модификаторы и эффекты ${sign(bs)})` : '';
    // боезапас (все системы): оружие с магазином тратит выстрелы; пусто — атаки нет
    // оглушенный может только «Ничего не делать» (Basic Set, с. 420)
    const manWarn =
      a.kind === 'gurps' && NO_ATK.includes(t.man || '') && !opt.second ? `Внимание: маневр «${MAN[t.man][0]}» не предполагает атаки.` : '';
    if (a.kind === 'gurps' && (Conds.has(ch.data, 'stun') || Conds.has(ch.data, 'mstun')))
      return refuse(`${ch.name}: оглушен — только «Ничего не делать». Сними состояние броском на листе`);
    // D&D и PF2: в этих состояниях действовать нельзя (недееспособен, парализован, окаменел, оглушен, без сознания)
    if (a.kind !== 'gurps' && !opt.second) {
      const bad = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].find(id => Conds.has(ch.data, id));
      if (bad)
        return refuse(
          `${ch.name}: «${Conds.def(Conds.eng(ch.system), bad).name}» — действовать нельзя. Сними состояние, когда оно пройдет`
        );
    }
    // очередь не длиннее скорострельности оружия
    const shots = Math.max(1, Math.min(Number(t.tshots) || 1, a.kind === 'gurps' && a.ranged ? a.rof || 1 : 999)),
      wItem = (ch.data.equip || []).find(x => x.name === (a.item || a.name)) || null;
    let ammoLine = '';
    const atkSfx = () => Ammo.attackSfx(wItem || { name: a.item || a.name, en: a.name }, shots, !!a.ex);
    if (wItem && t.reload && t.reload.wid === Ammo.id(wItem)) return refuse(`${AN}: идет перезарядка, осталось ходов: ${t.reload.left}`);
    // тип боеприпасов заряженного магазина меняет тип урона и делитель брони (Basic Set, с. 277, 279–280)
    const kf = a.kind === 'gurps' && wItem ? Ammo.kindFx(a, Ammo.loaded(ch.data.equip, wItem), Ammo.caliber(wItem.name)) : null;
    if (kf) {
      a.type = kf.type;
      a.div = kf.div;
      a.kdie = kf.perDie;
      if (a.halfD) a.halfD = Math.round(a.halfD * kf.rangeMul);
      if (a.maxR) a.maxR = Math.round(a.maxR * kf.rangeMul);
    }
    // дальше предельной дальности оружие не достает (Basic Set, с. 269)
    if (a.kind === 'gurps' && a.ranged && a.maxR && r.yd > a.maxR)
      return refuse(`${AN}: до цели ${r.yd} ярд., предельная дальность ${a.maxR}`);
    if (wItem && Ammo.tracked(ch.data.equip, wItem) && !opt.noAmmo) {
      const sp = Ammo.spend(ch.data.equip, wItem, shots);
      if (!sp.ok) return refuse(`${AN}: ${sp.why}. Смени магазин кнопкой над списком атак`);
      ammoLine = `Выстрелов: ${shots}, в магазине осталось ${sp.left}.`;
      ammoUsed = { charId: ch.id, mag: Ammo.id(sp.mag), n: shots };
      // оружие на один выстрел (лук «1(2)», арбалет): следующий снаряд готовится указанное число ходов
      const R1 = a.kind === 'gurps' && TS.sc.combat.on && Ammo.cap(wItem) === 1 ? Ammo.reload(wItem).n : 0;
      if (R1 > 0 && sp.left > 0) {
        const fd = fastDraw(ch, wItem),
          n1 = R1 - (fd && fd.ok ? 1 : 0);
        if (n1 > 0) {
          t.reload = { wid: Ammo.id(wItem), mag: Ammo.id(sp.mag), left: n1, auto: true };
          ammoUsed.reloadTok = t.id;
        }
        ammoLine += ` Следующий выстрел готовится ходов: ${n1}.${fd ? ' ' + fd.text + '.' : ''}`;
      }
      await api.charSave(ch);
    } else if (wItem && a.ranged && !opt.noAmmo) {
      // лук, арбалет, праща без «магазина»: тратятся подходящие снаряды из снаряжения (стрелы, болты, пули), по штуке на выстрел
      const sp = Ammo.spendLoose(ch.data.equip, wItem, shots);
      if (sp && !sp.ok) return refuse(`${AN}: ${sp.why}`);
      if (sp) {
        ammoLine = `Потрачено: ${sp.item.name} × ${shots}, осталось ${sp.left}.`;
        ammoUsed = { charId: ch.id, loose: Ammo.id(sp.item), n: shots };
        await api.charSave(ch);
      }
    }
    if (kf) ammoLine += `${ammoLine ? ' ' : ''}Боеприпасы: ${kf.note}.`;
    // атака состоялась (патроны потрачены): выстрел или взмах; повторный удар той же атаки не звучит
    if (!opt.second && !opt.noSfx) atkSfx();
    let track = '';
    // финт (Basic Set, с. 365): быстрое состязание боевых навыков; запас победы снижает защиту цели при следующей атаке
    if (a.kind === 'gurps' && !a.ranged && (t.man === 'feint' || t.man === 'aoa_feint') && !opt.second) {
      const foeL =
          gch && GE && GE.strikeList
            ? GE.strikeList(GS, gch.data, gch)
                .filter(x => !x.ranged)
                .map(x => x.hit)
            : [],
        foe = gch ? Math.max(GE.calc ? GE.calc(gch.data).dx : 10, ...foeL) : Number(g.fskill) || 10,
        r1 = d6() + d6() + d6(),
        r2 = d6() + d6() + d6(),
        m1 = a.hit + bs - r1,
        m2 = foe - r2,
        n = m1 < 0 ? 0 : m2 < 0 ? m1 : Math.max(0, m1 - m2);
      L.push(
        `Финт (${AN}): 3d6 = ${r1} против ${a.hit + bs}; цель: 3d6 = ${r2} против ${foe} — ${
          n ? `удался, защита цели −${n} при следующей атаке` : 'не удался'
        }.`
      );
      if (n) g.feint = { by: t.id, n };
      if (t.man === 'feint') {
        TS.sc.atkLog = [
          { id: recId(), t: hhmm(), who: t.name || ch.name, tgt: nm, lines: L, tok: g.id, dmg: 0 },
          ...(TS.sc.atkLog || []),
        ].slice(0, 12);
        save();
        panel();
        draw();
        return toast(L[0]);
      }
    }
    if (a.kind === 'fate') {
      // FoM2, с. 29–30 и 99: атака 4dF + навык против защиты 4dF + навык; урон = сдвиги + рейтинг оружия; при ничьей урона нет
      const A = dF(),
        Dd = dF(),
        sum = x => x.reduce((n, v) => n + v, 0),
        dn = gch ? fateDef(t, gch) : '',
        dv = gch ? Object.fromEntries(fateSkills(gch) || [])[dn] || 0 : Number(g.fdef) || 0,
        at = sum(A) + a.hit + bs,
        df = sum(Dd) + dv,
        sh = at - df;
      track = t.tfk === 'ment' ? 'ment' : 'phys';
      L.push(`${AN}: 4dF ${fTxt(A)} ${sign(a.hit + bs)} = ${sign(at)}${note}.`);
      L.push(`Защита цели${dn ? ' (' + dn + ')' : ''}: 4dF ${fTxt(Dd)} ${sign(dv)} = ${sign(df)}.`);
      fRec = { at, df, rating: Number(a.rating) || 0, track, aId: ch.id, inv: 0, ginv: 0, armD: 0, armR: 0, base: L.slice(0, 2) };
      if (sh < 0) L.push(`Провал атаки (${sign(sh)}): вреда нет.`);
      else if (sh === 0)
        L.push(
          `Ничья: вместо урона — усиление или минимальный урон по рейтингу оружия (${a.rating}) малой ценой. Реши сам, урон не занесен.`
        );
      else {
        dmg = sh + a.rating;
        L.push(
          HTM`${sh >= 3 ? 'Стильный успех' : 'Успех'}: сдвигов ${sh} + рейтинг оружия ${a.rating} = урон ${dmg}${sh >= 3 ? ' (можно уменьшить на 1 и взять усиление)' : ''}\
            .`
        );
        L.push('Аспекты и броня — кнопками под записью: приложение пересчитает итог.');
      }
    } else if (a.kind === 'gurps') {
      // слепой бьет наугад: часть тела случайная по таблице людей и гуманоидов (Basic Set, с. 394, 400, 552), без штрафа за часть
      const blindA = !!(ch && (Conds.has(ch.data, 'blind') || Conds.has(ch.data, 'blindness'))),
        rnd3 = d6() + d6() + d6(),
        locRnd =
          rnd3 <= 4
            ? 'skull'
            : rnd3 === 5
              ? 'face'
              : rnd3 === 11
                ? 'groin'
                : rnd3 >= 17
                  ? 'neck'
                  : rnd3 >= 15
                    ? 'ext'
                    : [9, 10].includes(rnd3)
                      ? 'torso'
                      : 'limb',
        loc = blindA ? locRnd : t.tloc || 'torso',
        lp = blindA ? 0 : GURPS4.LOC[loc][1],
        am = t.man || '',
        gm = g.man || '',
        manMod = am === 'aoa_det' ? (a.ranged ? 1 : 4) : am === 'move_attack' ? (a.ranged ? -2 : -4) : 0,
        // прицеливание: точность оружия (+1 за второй и третий ход); оценка: +1 за ход, до +3 — если цель та же
        aimB = a.ranged && t.aimAt && t.aimAt.tgt === g.id ? a.acc + (t.aimAt.n - 1) : 0,
        evalB = !a.ranged && t.evalAt && t.evalAt.tgt === g.id ? t.evalAt.n : 0,
        // дробь: для бонуса и числа попаданий считаются все дробины; ближе 10% половинной дистанции дробь не расходится —
        // множитель не идет в скорострельность, зато урон и СП цели умножаются на половину числа дробин
        close = a.pellets > 1 && a.halfD && r.yd < a.halfD * 0.1,
        pelM = close ? Math.max(1, Math.floor(a.pellets / 2)) : 1,
        effShots = a.pellets > 1 && !close ? shots * a.pellets : shots,
        rofB = a.ranged ? rofBonus(effShots) : 0,
        // состояния атакующего (лежит, ослеплен, схвачен…) — так же, как у броска из листа
        cndA = Conds.gurps(ch.data, a.ranged ? 'ratk' : 'atk', 'dx') || 0,
        // обманная атака (с. 369: −2 к навыку за −1 к защите, итог не ниже 10) и быстрый удар (с. 370: −6)
        rapidM = !a.ranged && t.trapid ? -6 : 0,
        decN = !a.ranged ? Math.max(0, Math.min(Number(t.tdec) || 0, Math.floor((a.hit + bs + cndA + rapidM - 10) / 2))) : 0,
        // темнота и свет у цели (Basic Set, с. 394; light-fx.js): штраф к попаданию, ночное зрение его снижает
        lk = LightFx.gurps(T.lookAt(t, g)),
        // слепой или в полной темноте находит врага броском Слух −2 (Basic Set, с. 394); провал — удар в случайный гекс, то есть промах
        hearT = blindA && ch ? Math.max(3, (GURPS4.calc(ch.data).per || 10) - 2) : 0,
        hearR = hearT ? d6() + d6() + d6() : 0,
        blindMiss = !!hearT && hearR > hearT,
        extra = [
          hearT && `Слух −2: ${hearR} против ${hearT} — ${blindMiss ? 'врага не нашел, бьет наугад' : 'враг найден'}`,
          lk.mod && lk.note,
          aimB && `прицеливание ${sign(aimB)}`,
          evalB && `оценка ${sign(evalB)}`,
          rofB && `очередь ${sign(rofB)}`,
          cndA && `состояния ${sign(cndA)} (${Conds.gurpsWhy(ch.data, a.ranged ? 'ratk' : 'atk', 'dx')})`,
          rapidM && `быстрый удар ${sign(rapidM)}`,
          decN && `обманная атака ${sign(-2 * decN)}, защита цели −${decN}`,
        ]
          .filter(Boolean)
          .join(', '),
        auto = (a.ranged ? r.range + r.sm + (r.post ? r.post[1] : 0) : r.smM) + lp,
        // укрытие (Basic Set, с. 407–408): наполовину открытая часть тела или стрельба сквозь укрытие — еще −2; только дальний бой
        // «по карте» (пусто): укрытие считается по стенам и токенам на линии, как у D&D (mapCover); ручной выбор — поверх, «нет» — без укрытия
        covMap = a.ranged && !t.tgcov ? mapCover(t, g, 'dnd', true) : null,
        covKind = t.tgcov === 'none' ? '' : t.tgcov || (covMap && covMap.k ? 'half' : ''),
        covM = a.ranged && covKind ? -2 : 0,
        covDR = a.ranged && covKind === 'through' ? Number(t.tgcovdr) || 0 : 0,
        // направление взгляда (table-facing.js): цель сбоку или сзади от атакующего — Wild Swing или стрельба вслепую
        [fx, fy] = tc(t),
        [gx, gy] = tc(g),
        fo = Facing.on() ? Facing.offense(t, fx, fy, gx, gy, !!a.ranged) : { mod: 0, cap: null, note: '' },
        tg0 = a.hit + bs + auto + manMod + aimB + evalB + rofB + covM + fo.mod + cndA + rapidM + lk.mod - 2 * decN,
        tg1 = am === 'move_attack' && !a.ranged ? Math.min(9, tg0) : am === 'aoa_supp' && a.ranged ? Math.min(6 + rofB, tg0) : tg0,
        tg = fo.cap != null ? Math.min(fo.cap, tg1) : tg1,
        roll = d6() + d6() + d6(),
        crit = !blindMiss && (roll <= 4 || (roll === 5 && tg >= 15) || (roll === 6 && tg >= 16)),
        hit = !blindMiss && (crit || (roll <= tg && roll < 17)),
        // критический промах (Basic Set, с. 348): 18, 17 при навыке до 15, провал на 10 и больше
        cfail = !blindMiss && !crit && (roll === 18 || (roll === 17 && tg <= 15) || roll - tg >= 10);
      // событие для ресурсов классов АвПП (avpp-res.js): бросок атаки сделан
      bus.emit('attackRoll', { att: t, tgt: g, hit, crit, gurps: true });
      if (cfail) setTimeout(() => sfxShare('fail.mp3', 0.5, 'failSnd'), 450);
      L.push(
        HTM`${AN}: 3d6 = ${roll} против ${tg}${auto ? ` (по цели ${sign(auto)})` : ''}${
          manMod ? ` (${MAN[am][0].toLowerCase()} ${sign(manMod)}${tg !== tg0 ? ', не выше 9' : ''})` : ''
        }\
          ${am === 'aoa_supp' && tg !== tg0 ? ` (огонь на подавление: не выше ${6 + rofB})` : ''}${extra ? ` (${extra})` : ''}${note} \
          — ${crit ? 'критическое попадание' : hit ? 'попадание' : cfail ? 'критический промах' : 'промах'}.`
      );
      if (fo.note) L.push(fo.note);
      if (blindA && hit) L.push(`Бьет вслепую: часть тела случайная — ${GURPS4.LOC[loc][0].toLowerCase()} (с. 400, 552).`);
      // взрывная атака при промахе падает рядом: разброс на запас провала, не больше половины дистанции (Basic Set, с. 414)
      if (!hit && a.ex) exScat = Math.max(1, roll - tg);
      // финт действует на одну следующую атаку этого атакующего по цели — и при промахе тоже
      if (!hit && g.feint && g.feint.by === t.id) delete g.feint;
      if (hit) {
        const num = v => (v === '' || v == null ? null : Number(v)),
          // без оружия в руках цель парирует рукой: против оружия −3, кроме колющей атаки (Basic Set, с. 376)
          bare = gch && def.parry == null && def.parryU != null,
          D = gch
            ? { dodge: def.dodge, parry: bare ? (a.natural || a.thrust ? def.parryU : def.parryUW) : def.parry, block: def.block }
            : (cm => ({
                dodge: num(g.def) == null ? null : (v => (Conds.has(g, 'reeling') ? Math.ceil(v / 2) : v))(num(g.def) + cm),
                parry: num(g.par) == null ? null : num(g.par) + cm,
                block: num(g.blk) == null ? null : num(g.blk) + cm,
              }))(Conds.gurps(g, 'def', '')),
          DN = { dodge: 'уклонение', parry: bare ? 'парирование без оружия' : 'парирование', block: 'блок' };
        // учет за ход цели (turn-act.js): блок — раз за ход, повторное парирование — со штрафом (с. 375–376)
        if (G$.TurnAct) {
          if (!G$.TurnAct.canBlock(g)) D.block = null;
          const pp = G$.TurnAct.parryPen(g, gch);
          if (pp && D.parry != null) D.parry += pp;
        }
        // направление цели: атака из ее бокового или заднего гекса (Basic Set, с. 390–391)
        const fd = Facing.on() ? Facing.defense(g, gx, gy, fx, fy) : null;
        if (fd && fd.note) L.push(fd.note);
        if (fd && fd.arc && fd.arc !== 'front') {
          for (const k of Object.keys(D)) if (D[k] != null) D[k] += fd.all + (k === 'parry' ? fd.parry : 0);
          if (fd.noBlock) D.block = null;
          if (fd.none) D.dodge = D.parry = D.block = null;
        }
        // метательное оружие парируется с −1 (мелкое — с −2), стрелу и пулю парировать нельзя (Basic Set, с. 376)
        const noParry = a.ranged && !a.thrown;
        if (a.ranged && a.thrown && D.parry != null) D.parry -= a.small ? 2 : 1;
        // выбор защиты: «лучшая» — с учетом +2 тотальной защиты к той защите, что выбрана маневром
        let dk = t.tdef || 'auto';
        const aodOf = k => (gm === 'aod_' + k ? 2 : 0);
        if (dk === 'auto')
          dk =
            Object.keys(D)
              .filter(k => D[k] != null && !(noParry && k === 'parry') && !(gm === 'move_attack' && k === 'parry'))
              .sort((x, y) => D[y] + aodOf(y) - (D[x] + aodOf(x)))[0] || 'none';
        // маневр цели: после тотальной атаки защит нет; тотальная защита дает +2 к выбранной защите
        // без сознания или мертвый не защищается
        const out = ['unconscious', 'dead', 'down'].some(id => Conds.has(gch ? gch.data : g, id)),
          noDef = out || /^aoa/.test(gm) || (gm === 'move_attack' && dk === 'parry') || (noParry && dk === 'parry'),
          aod = gm === 'aod_' + dk ? 2 : 0,
          fe = g.feint && g.feint.by === t.id ? g.feint.n : 0,
          dv = dk === 'none' || noDef || D[dk] == null ? null : D[dk] + aod - fe - decN;
        if (fe && !noDef) L.push(`Финт: защита цели −${fe}.`);
        if (g.feint && g.feint.by === t.id) delete g.feint;
        if (noDef && !crit)
          L.push(
            out
              ? 'Цель без сознания: защит нет.'
              : /^aoa/.test(gm)
                ? 'Цель в тотальной атаке: активных защит нет.'
                : 'Цель после движения и атаки не парирует.'
          );
        // очередь: одно попадание и еще по одному за каждую полную отдачу в запасе успеха (Basic Set, с. 373), не больше числа выстрелов
        let hits = a.ranged && effShots > 1 ? Math.min(effShots, 1 + Math.floor(Math.max(0, tg - roll) / (a.rcl || 1))) : 1;
        if (a.ranged && effShots > 1)
          L.push(
            HTM`${
              a.pellets > 1 && !close ? `Дробь: ${shots} × ${a.pellets} = ${effShots}` : `Очередь из ${shots}`
            }: попаданий ${hits} (отдача \
              ${a.rcl || 1}).`
          );
        if (pelM > 1) L.push(`Дробь в упор: урон и СП цели ×${pelM}.`);
        let dodged = false;
        if (!crit && dv != null) {
          const dr2 = d6() + d6() + d6();
          if (G$.TurnAct && (dk === 'parry' || dk === 'block')) G$.TurnAct.count(g, dk);
          dodged = dr2 <= 4 || (dr2 <= dv && dr2 < 17);
          // взрывная атака, от которой защитились, падает рядом: разброс по запасу успеха защиты (Basic Set, с. 414)
          if (dodged && a.ex && hits <= 1) exScat = Math.max(0, dv - dr2);
          // от очереди успешная защита снимает одно попадание и еще по одному за каждую единицу запаса успеха (Basic Set, с. 375)
          if (dodged && hits > 1) {
            const off = Math.min(hits, 1 + Math.max(0, dv - dr2));
            hits -= off;
            dodged = hits <= 0;
            L.push(
              `Защита цели (${DN[dk]}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — сняла попаданий: ${off}, осталось ${hits}.`
            );
          } else
            L.push(
              HTM`Защита цели (${DN[dk]}${gch && def.db ? ', с бонусом щита +' + def.db : ''}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — ${dodged ? 'защитилась' : 'не защитилась'}\
                .`
            );
        } else if (!crit && dk !== 'none' && (t.tdef || 'auto') !== 'auto') L.push(`У цели нет такой защиты (${DN[dk]}).`);
        if (!dodged) {
          // мощная тотальная атака: +2 к урону или +1 за кубик, если так больше (только ближний бой)
          const dice = Number((a.dmg.match(/^(\d+)d/) || [])[1]) || 1,
            strong = am === 'aoa_strong' && !a.ranged ? Math.max(2, dice) : 0,
            // у персонажа СП берется с листа: доспехи на выбранной части тела против этого типа урона
            drv = (gch && GE.drAt ? GE.drAt(gch.data, loc, a.type) : Number(g.dr) || 0) + covDR,
            // свойства цели: у персонажа — с листа, у статиста — из полей; дальше половинной дистанции урон вдвое меньше
            P = gch && GE.targetProps ? GE.targetProps(gch.data, loc) : { flex: !!g.flex, tol: g.tol || '' },
            half = !!(a.ranged && a.halfD && r.yd > a.halfD),
            parts = [];
          let any = null;
          // школа урона АвПП: сопротивление и слабость цели
          const SC = G$.AvSchools ? G$.AvSchools.forHit(t, g, ch, gch, a) : null;
          for (let k = 0; k < hits; k++) {
            const w = GURPS4.injury({
              ...(SC ? { sres: SC.res, svuln: SC.x, simm: SC.immune, sname: SC.sname } : {}),
              dmg: Math.max(0, Math.max(a.type === 'cr' ? 0 : 1, xr(a.dmg)) * (a.mul || 1) + strong + (a.kdie || 0) * dice) * pelM,
              type: a.type,
              dr: drv * pelM,
              div: a.div,
              hardened: g.hard,
              loc,
              hp: gch ? def.hpMax : (g.hp || {}).max,
              flex: P.flex,
              tol: g.tol || P.tol,
              vuln: g.vuln,
              half,
            });
            dmg += w.inj;
            parts.push(w);
            any = any || w;
            if (hits === 1)
              L.push(
                HTM`Урон ${a.dmg.replace('d6', 'd')} ${dmgRu(a.type)}${a.div && a.div !== 1 ? ` (${a.div})` : ''} = ${w.basic}; ${GURPS4.LOC[w.loc || loc][0].toLowerCase()}; СП ${w.dr}; \
                  ${
                    w.blunt ? 'не пробило, тупая травма' : `пробило ${w.pen}; ×${w.m}`
                  } — травма ${w.inj}${w.crip ? ' (конечность искалечена)' : ''}.`
              );
          }
          if (hits > 1)
            L.push(
              HTM`Урон ${a.dmg.replace('d6', 'd')} ${dmgRu(a.type)} × ${hits}; ${GURPS4.LOC[parts[0].loc || loc][0].toLowerCase()}; СП ${parts[0].dr}; травмы ${parts.map(w => w.inj).join(' + ')} \
                = ${dmg}.`
            );
          const notes = [...new Set(parts.flatMap(w => w.note))];
          if (covM)
            notes.push(
              covDR
                ? `укрытие: −2 к попаданию, СП укрытия ${covDR}`
                : `укрытие: −2 к попаданию${covMap && covMap.k ? ' (по карте: ' + covMap.why + ')' : ''}`
            );
          if (notes.length) L.push('Учтено: ' + notes.join('; ') + '.');
          // последствия: тяжелая рана — самая большая травма одним попаданием больше половины ЕЖ
          gInj = parts.reduce((b, w) => (w.inj > b.inj ? w : b), parts[0]);
          // отбрасывание (Basic Set, с. 378): дробящий урон всегда, режущий — если не пробил СП; ярд за каждое полное (СЛ цели − 2) базового урона
          const kbW = parts.reduce((b, w) => (w.basic > b.basic ? w : b), parts[0]);
          if (a.type === 'cr' || (a.type === 'cut' && !kbW.pen)) {
            const st = gch && def.st ? def.st : Number(g.st) || 10,
              per = st <= 3 ? 1 : st - 2,
              yds = Math.floor(kbW.basic / per);
            if (yds > 0) {
              // у персонажа — лучшее из ЛВ, Акробатики и Дзюдо (+4 за Идеальное равновесие); у статиста — поле «ЛВ цели», пусто — 10
              const dxv = gch && def.kb ? def.kb : Number(g.dxv) || 10,
                tgK = dxv - (yds - 1),
                rk = d6() + d6() + d6(),
                okK = rk <= 4 || (rk <= tgK && rk < 17),
                c = cell() / (Number(TS.sc.grid.unit) || 1),
                [ax, ay] = tc(t),
                [gx, gy] = tc(g),
                ln = Math.hypot(gx - ax, gy - ay) || 1;
              let colLine = '';
              kbMove = { x: g.x, y: g.y };
              // преграда на пути (Basic Set, с. 378, 430): цель останавливается у стены и получает урон столкновения на скорости, равной ярдам отбрасывания
              const ux = (gx - ax) / ln,
                uy = (gy - ay) / ln,
                wall = cast(gx, gy, ux, uy, moveBlockers(g)),
                wd = wall ? Math.hypot(wall[0] - gx, wall[1] - gy) : Infinity,
                stop = wd < yds * c ? Math.max(0, wd - (g.size * cell()) / 2) : yds * c;
              g.x += ux * stop;
              g.y += uy * stop;
              if (wd < yds * c) {
                const hpv = gch ? def.hpMax : (g.hp || {}).max,
                  cd = collisionDice(hpv || 10, yds);
                if (cd) {
                  const cw = GURPS4.injury({
                    dmg: Math.max(0, xr(cd.replace('d', 'd6'))),
                    type: 'cr',
                    dr: gch && GE.drAt ? GE.drAt(gch.data, 'torso', 'cr') : Number(g.dr) || 0,
                    loc: 'torso',
                    hp: hpv,
                  });
                  dmg += cw.inj;
                  colLine = `Цель врезалась в преграду: столкновение ${cd} дроб. (ЕЖ ${hpv || 10} × ${yds} ярд. / 100) = ${cw.basic}; СП ${cw.dr} — травма ${cw.inj}.`;
                }
              }
              L.push(
                HTM`Отбрасывание: ${yds} ярд. (базовый урон ${kbW.basic}, СЛ цели ${st}). Бросок ${
                  gch && def.kb > def.dx ? 'на падение (навык или равновесие)' : 'ЛВ'
                } \
                  3d6 = ${rk} против ${tgK} — ${okK ? 'устояла' : 'упала'}.`
              );
              if (colLine) L.push(colLine);
              if (!okK && gch) kbFall = true;
              else if (!okK) Conds.has(g, 'prone') || Conds.add('gurps4', g, 'prone');
            }
          }
          if (a.ex) exBasic = kbW.basic;
          if (a.type === 'fat') track = 'fp';
        }
        // бонусы прицеливания и оценки потрачены этой атакой
        delete t.aimAt;
        delete t.evalAt;
      }
    } else {
      const CK = a.kind === 'pf2' ? 'pf2e' : 'dnd',
        MC = t.tcov ? null : mapCover(t, g, CK),
        covK = t.tcov || (MC && MC.k) || 'none';
      if (covK === 'total') return refuse(`${nm}: за полным укрытием — атаковать нельзя (или выбери укрытие вручную)`);
      const cov = (D20COVER[CK].list.find(x => x[0] === covK) || [])[2] || 0,
        flBy = a.kind === 'pf2' && !a.ranged && !t.tflank ? mapFlank(t, g, !!a.reach) : null,
        // фланг дает цели «застигнут врасплох»; если это состояние уже стоит (оно в КД персонажа), второй раз не вычитается
        flank =
          a.kind === 'pf2' && !a.ranged && (t.tflank === true || t.tflank === 'yes' || flBy) && !Conds.has(gch ? gch.data : g, 'off-guard')
            ? 2
            : 0,
        ac = (gch && def.ac != null ? def.ac : Number(g.ac) || 10) + cov - flank;
      // D&D: преимущество и помеха от состояний атакующего и цели (SRD 5.2, Conditions); есть и то и другое — обычный бросок.
      // Вплотную (в пределах 1 клетки) по парализованному или бессознательному попадание — критическое
      let advNote = '',
        autoCrit = false,
        dmod = 0,
        roll = d20();
      if (a.kind === 'd20') {
        const ah = ch.data,
          th = gch ? gch.data : g,
          near = cellsD(tc(g)[0] - tc(t)[0], tc(g)[1] - tc(t)[1]) <= 1.01,
          sg = new Set(),
          why = [];
        const A = Conds.dnd(ah, 'atk');
        if (A.adv) (sg.add(A.adv), why.push(...(A.why || [])));
        // поправка к d20 от состояний атакующего (истощение) — как у броска из листа
        dmod = Number(A.mod) || 0;
        const on = id => Conds.has(th, id);
        for (const id of ['blinded', 'paralyzed', 'petrified', 'restrained', 'stunned', 'unconscious'])
          if (on(id)) (sg.add(1), why.push('цель: ' + id));
        if (on('prone')) (sg.add(near && !a.ranged ? 1 : -1), why.push('цель лежит'));
        if (on('invisible')) (sg.add(-1), why.push('цель невидима'));
        // темнота: атакующий цель не видит (SRD 5.2.1, Blinded / Heavily Obscured) — помеха
        const lkD = LightFx.dnd(T.lookAt(t, g));
        if (lkD.dis) (sg.add(-1), why.push(lkD.why));
        const adv = sg.has(1) && sg.has(-1) ? 0 : sg.has(1) ? 1 : sg.has(-1) ? -1 : 0;
        if (adv) {
          const r2 = d20();
          advNote = ` (${adv > 0 ? 'преимущество' : 'помеха'}: ${roll} и ${r2})`;
          roll = adv > 0 ? Math.max(roll, r2) : Math.min(roll, r2);
        }
        autoCrit = near && (on('paralyzed') || on('unconscious'));
      }
      // PF2e: множественный штраф атаки (Player Core, с. 415): второй удар за ход −5 (ловкое −4), третий и далее −10 (−8); счет — t.mod.turn.atk
      const nAtk = a.kind === 'pf2' && G$.TurnAct ? Number(G$.TurnAct.ta(t).atk) || 0 : 0,
        mapPen = a.kind === 'pf2' && Array.isArray(a.map) && a.map.length ? a.map[Math.min(nAtk, a.map.length - 1)] : 0;
      if (a.kind === 'pf2' && G$.TurnAct && !t.tnomap) G$.TurnAct.count(t, 'atk');
      // PF2e: цель в слабом свете («Concealed», КС 5) или в темноте («Hidden», КС 11) — сначала плоская проверка d20, иначе атака не удается
      const lkP = a.kind === 'pf2' ? LightFx.pf2(T.lookAt(t, g)) : { flat: 0 },
        flatRoll = lkP.flat ? d20() : 0,
        flatMiss = !!lkP.flat && flatRoll < lkP.flat;
      if (lkP.flat)
        L.push(
          `${lkP.why}: d20 = ${flatRoll} — ${flatMiss ? 'атака не удалась (цель не затронута)' : 'цель затронута, атака идет дальше'}.`
        );
      const tot = roll + a.hit + bs + dmod + (t.tnomap ? 0 : mapPen);
      let deg = tot >= ac ? 2 : 1;
      if (a.kind === 'pf2') {
        deg = tot >= ac + 10 ? 3 : tot >= ac ? 2 : tot <= ac - 10 ? 0 : 1;
        if (roll === 20) deg = Math.min(3, deg + 1);
        if (roll === 1) deg = Math.max(0, deg - 1);
      } else {
        if (roll === 20) deg = 3;
        if (roll === 1) deg = 0;
        if (autoCrit && deg === 2) deg = 3;
      }
      if (flatMiss) deg = Math.min(deg, 1);
      if (deg === 0) setTimeout(() => sfxShare('fail.mp3', 0.5, 'failSnd'), 450);
      L.push(
        HTM`${AN}: d20 = ${roll}${advNote} ${sign(a.hit + bs)}${dmod ? ` (состояния ${sign(dmod)})` : ''}${mapPen && !t.tnomap ? ` (множественный штраф ${sign(mapPen)}: удар ${nAtk + 1} за ход)` : ''} = ${tot} против КД ${ac}${
          cov ? ` (укрытие +${cov}${MC && MC.why ? ': ' + MC.why : ''})` : ''
        }${flank ? ` (фланг −2${flBy ? ' с «' + flBy + '»' : ''})` : ''}${note} \
          — ${['критический промах', 'промах', 'попадание', 'критическое попадание'][deg]}.`
      );
      if (deg >= 2) {
        const base = Math.max(0, xr(a.dmg));
        // PF2: готовая формула урона крита от движка (поле crit у удара, например «(1d6)*2+1d8»), иначе — удвоение
        const pfStrike = a.kind === 'pf2' && E.strikes ? (E.strikes(S, ch.data) || [])[i] : null,
          critF = (pfStrike && pfStrike.crit) || a.crit || '';
        if (deg === 3) {
          pfCrit = a.kind === 'pf2';
          dndCrit = a.kind === 'd20';
          if (a.kind === 'pf2') dmg = critF ? Math.max(0, xr(critF)) : base * 2;
          else {
            const dice = (a.dmg.match(/\d*d\d+/g) || []).join('+');
            dmg = base + (dice ? Math.max(0, xr(dice)) : 0);
          }
        } else dmg = base;
        dmg = Math.max(deg >= 2 ? 1 : 0, dmg);
        // стойкость цели: D&D — сопротивление ½ (вниз), уязвимость ×2, иммунитет 0; PF2 — + слабость, − сопротивление
        const raw0 = dmg;
        let resNote = '';
        if (a.kind === 'pf2') {
          const wk = Number(g.pfweak) || 0,
            rs = Number(g.pfres) || 0;
          if (wk || rs) {
            dmg = Math.max(0, dmg + wk - rs);
            resNote = ` (${wk ? 'слабость +' + wk : ''}${wk && rs ? ', ' : ''}${rs ? 'сопротивление −' + rs : ''}: ${raw0} → ${dmg})`;
          }
        } else if (g.dmul && a.kind === 'd20') {
          dmg = g.dmul === 'half' ? Math.floor(dmg / 2) : g.dmul === 'double' ? dmg * 2 : g.dmul === 'immune' ? 0 : dmg;
          resNote = ` (${{ half: 'сопротивление', double: 'уязвимость', immune: 'иммунитет' }[g.dmul]}: ${raw0} → ${dmg})`;
        }
        L.push(
          `Урон ${deg === 3 && a.kind === 'pf2' && critF ? critF : a.dmg}${deg === 3 ? (a.kind === 'pf2' ? (critF ? '' : ' ×2') : ' + кости еще раз') : ''} ${dmgRu(a.type)} = ${raw0}${resNote}.`
        );
      }
    }
    if (ammoLine) L.splice(1, 0, ammoLine);
    if (manWarn) L.unshift(manWarn);
    // занесение урона и запись для отмены
    const rec = {
      id: recId(),
      t: hhmm(),
      who: t.name || ch.name,
      tgt: nm,
      lines: L,
      tok: g.id,
      dmg,
      ammo: ammoUsed,
      pos: kbMove,
    };
    // FoM2: исходное состояние цели запоминается всегда — итог можно пересчитать после призыва аспектов и брони
    if (fRec) {
      rec.f = fRec;
      if (gch) rec.before = JSON.stringify(gch.data);
      else {
        if (g.hp && g.hp.max) rec.hpBefore = g.hp.v;
        fRec.farm0 = Number(g.farm) || 0;
      }
    }
    if (dmg > 0) {
      // атака прошла защиту и нанесла урон (ресурсы классов АвПП)
      bus.emit('attackLanded', { att: t, tgt: g, dmg, kind: a.kind });
      if (gch && GE && GE.hurt) {
        rec.before = JSON.stringify(gch.data);
        const left =
          a.kind === 'pf2'
            ? GE.hurt(GS, gch.data, dmg, { crit: pfCrit })
            : GS.engine === 'dnd2024'
              ? GE.hurt(GS, gch.data, dmg, { crit: dndCrit })
              : GE.hurt(GS, gch.data, dmg, track);
        if (left === 'dead') L.push('Мгновенная смерть: остаток урона после 0 хитов не меньше максимума хитов (SRD 5.2).');
        if (GE.fate && left > 0)
          L.push(`Стресса не хватило на ${left}: нужно последствие (легкое 2, среднее 4, серьезное 6) или цель выбывает.`);
        // последствия раны GURPS: пороги ЕЖ, ярость берсерка, сознание и смерть (GURPS4.hurt)
        if (Array.isArray(left)) L.push(...left);
        if (a.kind === 'gurps' && track !== 'fp') {
          const C = TS.sc.combat || {},
            acted = !!((C.list || []).find(r => r.tid === g.id) || {}).acted;
          // шок (Basic Set, с. 419): Высокий болевой порог — без шока, Низкий — вдвое; под яростью — нет
          GURPS4.shock(gch.data, dmg, (GURPS4.calc(gch.data) || {}).hp || 10, gch.data.traits, acted);
          if (kbFall) Conds.has(gch.data, 'prone') || Conds.add('gurps4', gch.data, 'prone');
          // тяжелая рана: бросок ЗД сразу; провал — оглушен и падает (под яростью оглушения нет)
          if (gInj && gInj.major && GE.majorWound && !Conds.has(gch.data, 'berserk')) {
            const mw = GE.majorWound(gch.data, gInj.kd);
            L.push(
              `Тяжелая рана${gInj.crip ? ', конечность искалечена' : ''}: бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${mw.ok ? 'устоял' : 'оглушен и падает'}.`
            );
            if (!mw.ok) {
              Conds.has(gch.data, 'stun') || Conds.add('gurps4', gch.data, 'stun');
              Conds.has(gch.data, 'prone') || Conds.add('gurps4', gch.data, 'prone');
            }
          }
        }
        await api.charSave(gch);
        const d2 = GE.defOf(GS, gch.data, track);
        L.push(GE.fate ? `${nm}: свободно ячеек стресса ${d2.hp} из ${d2.hpMax}.` : `${nm}: осталось ${d2.hp} из ${d2.hpMax}.`);
      } else if (g.hp && g.hp.max) {
        rec.hpBefore = g.hp.v;
        // состояния статиста до атаки: отмена снимает и «Оглушен», и «Лежит»
        rec.condsBefore = JSON.stringify(g.conds || []);
        // тяжелая рана статиста: бросок ЗД (поле «ЗД цели», пусто — 10); провал — оглушен и лежит
        if (gInj && gInj.major) {
          const tgH = (Number(g.ht) || 10) + gInj.kd,
            rh = d6() + d6() + d6(),
            okH = rh <= 4 || (rh <= tgH && rh < 17);
          L.push(
            `Тяжелая рана${gInj.crip ? ', конечность искалечена' : ''}: бросок ЗД 3d6 = ${rh} против ${tgH} — ${okH ? 'устоял' : 'оглушен и падает'}.`
          );
          if (!okH) {
            Conds.has(g, 'stun') || Conds.add('gurps4', g, 'stun');
            Conds.has(g, 'prone') || Conds.add('gurps4', g, 'prone');
          }
        }
        // единый путь урона (table-panels.js, injure): шок, пороги ЕЖ, «повержен», число над токеном
        {
          const C = TS.sc.combat || {};
          L.push(
            ...T.injure(g, dmg, {
              noSave: true,
              gurps: a.kind === 'gurps',
              acted: !!((C.list || []).find(r => r.tid === g.id) || {}).acted,
            })
          );
        }
        L.push(`${nm}: осталось ${g.hp.v} из ${g.hp.max}.`);
      } else L.push(`${nm}: хиты не заданы — урон ${dmg} запиши вручную.`);
    }
    // что атака поменяла у цели: только такие записи отменяются (промах без последствий отмену не держит)
    rec.fx = snapG() !== g0;
    if (gch) {
      rec.before = g0;
      rec.cid = gch.id;
      if (rec.fx) rec.after = JSON.stringify(gch.data);
    } else {
      if (hp0 !== undefined) rec.hpBefore = hp0;
      rec.condsBefore = conds0;
    }
    // бросок для общего журнала и окна игроков (chat.js): скрытый токен бросает только ведущему
    try {
      document.dispatchEvent(
        new CustomEvent('vtt-roll', {
          detail: {
            title: `${rec.who} → ${nm}: ${AN}`,
            total: dmg,
            text: L[L.length - 1],
            vis: t.hidden ? 'gm' : 'open',
            who: rec.who,
            expr: a.dmg || '',
            t: Date.now(),
            src: 'table',
          },
        })
      );
    } catch (e) {
      /* без журнала бросков атака все равно идет */
    }
    // «Повержен автоматически» (настройка сцены): хиты на нуле — без сознания; после снимка, чтобы отмена вернула и это
    if (dmg > 0 && T.multi) {
      const dn = T.multi.autoDown();
      if (dn.length) {
        L.push('Повержен: ' + dn.join('; ') + '.');
        if (gch) rec.after = JSON.stringify(gch.data);
      }
    }
    TS.beam = { a: tc(t), b: tc(g), t: Date.now(), hit: dmg > 0 };
    TS.sc.atkLog = [rec, ...(TS.sc.atkLog || [])].slice(0, 12);
    save();
    panel();
    draw();
    toast(L[L.length - 1]);
    // взрыв: каждый токен рядом с целью получает базовый урон, деленный на (3 × расстояние в ярдах); активной защиты от него нет
    const scat = exScat != null && a.kind === 'gurps' && a.ex && !opt.second;
    if (scat) exBasic = Math.max(0, xr(a.dmg) * (a.mul || 1));
    if (exBasic > 0 && !opt.second) {
      // центр взрыва — там, где цель стояла в момент попадания (до отбрасывания)
      const half = (g.size * cell()) / 2,
        c = cell() / (Number(TS.sc.grid.unit) || 1),
        EL = [],
        exUndo = [];
      let [gx, gy] = kbMove ? [kbMove.x + half, kbMove.y + half] : tc(g);
      if (scat) {
        // направление: 1d, 1 — куда смотрит стрелок (на цель), дальше по 60° по часовой стрелке
        const yds = Math.min(exScat, Math.ceil(r.yd / 2)),
          dir = d6(),
          [ax, ay] = tc(t),
          ang = Math.atan2(gy - ay, gx - ax) + ((dir - 1) * Math.PI) / 3;
        gx += Math.cos(ang) * yds * c;
        gy += Math.sin(ang) * yds * c;
        TS.beam = { a: tc(t), b: [gx, gy], t: Date.now(), hit: true };
        EL.push(`Разброс: ${yds} ярд. от цели (направление 1d = ${dir}), урон взрыва ${exBasic}`);
      }
      // «упасть на землю» (Basic Set, с. 377): задетые взрывом ныряют — уклонение +3; успех — на шаг дальше от центра (или в укрытие
      // рядом), в любом случае лежат
      const dive = t.texd || 'dive';
      // осколки (Basic Set, с. 414): радиус 5 ярдов на кубик; атака навыком 15 с поправками на дальность от центра, позу и размер;
      // лишний осколок за каждые 3 единицы запаса; часть тела случайная (с. 552); урон режущий, делитель брони оружия не действует
      const frag = fragOf(a.raw);
      for (const q of TS.sc.tokens) {
        const direct = !scat && q === g,
          [qx, qy] = direct ? [gx, gy] : tc(q),
          yd0 = Math.max(1, Math.round(Math.hypot(qx - gx, qy - gy) / c));
        if (!direct && Math.floor(exBasic / (3 * yd0)) < 1 && !(frag && yd0 <= frag.radius)) continue;
        const qch = q.charId && chars[q.charId],
          QS = qch && (await Sys2(qch)),
          QE = QS && G$.Sys.eng(QS),
          qd = qch && QE && QE.defOf ? QE.defOf(QS, qch.data) : {},
          hpq = qch ? qd.hpMax : (q.hp || {}).max,
          drq = (loc, type) => (qch && QE && QE.drAt ? QE.drAt(qch.data, loc, type) : Number(q.dr) || 0),
          out = [];
        let inj = 0,
          yd = yd0,
          safe = false;
        // состояние до взрыва — для отмены
        if (qch) exUndo.push({ charId: qch.id, before: JSON.stringify(qch.data) });
        exUndo.push({
          tok: q.id,
          hp: !qch && q.hp ? q.hp.v : undefined,
          x: q.x,
          y: q.y,
          conds: qch ? undefined : JSON.stringify(q.conds || []),
        });
        const dg = qch ? qd.dodge : q.def === '' || q.def == null ? null : Number(q.def),
          hold = qch ? qch.data : q,
          canDef = !/^aoa/.test(q.man || '') && !Conds.has(hold, 'stun') && !Conds.has(hold, 'mstun');
        if (!direct && dive !== 'stand' && dg != null && canDef) {
          const rd = d6() + d6() + d6(),
            okD = rd <= 4 || (rd <= dg + 3 && rd < 17);
          Conds.has(hold, 'prone') || Conds.add('gurps4', hold, 'prone');
          if (okD) {
            if (dive === 'cover') safe = true;
            else {
              yd = yd0 + 1;
              const ln = Math.hypot(qx - gx, qy - gy) || 1;
              q.x += ((qx - gx) / ln) * c;
              q.y += ((qy - gy) / ln) * c;
            }
          }
          out.push(`нырок 3d6 = ${rd} против ${dg + 3} — ${okD ? (safe ? 'в укрытии' : 'на шаг дальше, лежит') : 'не успел, лежит'}`);
        }
        const blast = !direct && !safe && Math.floor(exBasic / (3 * yd)) >= 1,
          inFrag = !!frag && !safe && (direct || yd <= frag.radius);
        if (blast) {
          const w = GURPS4.injury({ dmg: exBasic, type: 'cr', expl: yd, dr: drq('torso', 'cr'), loc: 'torso', hp: hpq });
          inj += w.inj;
          out.push(`взрыв: урон ${w.basic}, СП ${w.dr}, травма ${w.inj}`);
        }
        if (inFrag) {
          let n = 1,
            how = 'прямое попадание';
          if (!direct) {
            const P = smPost(q),
              tgF = 15 + rangeMod(yd) + P.sm + (P.post ? P.post[1] : 0),
              rf = d6() + d6() + d6(),
              okF = rf <= 4 || (rf <= tgF && rf < 17);
            n = okF ? 1 + Math.max(0, Math.floor((tgF - rf) / 3)) : 0;
            how = `3d6 = ${rf} против ${tgF}`;
          }
          const fl = [];
          for (let k = 0; k < n; k++) {
            const part = randPart(d6() + d6() + d6()),
              loc = PART_LOC[part] || part;
            // часть тела за укрытием токена: осколок попадает в укрытие (Basic Set, с. 414); если у укрытия задано СП,
            // оно прибавляется к СП цели, как при стрельбе сквозь укрытие (с. 408); не задано — осколок остановлен
            // за низким укрытием торс закрыт наполовину, как у стрелка за укрытием (Basic Set, с. 407): на 4–6 по 1d осколок попадает в укрытие
            const half = q.fcov === 'low' && part === 'torso' && d6() >= 4,
              behind = (FRAG_COVER[q.fcov] || []).includes(part) || half,
              cdr = behind ? Number(q.fcovdr) || 0 : 0;
            if (behind && !cdr) {
              fl.push(`${GURPS4.LOC[loc][0].toLowerCase()} — в укрытие${half ? ' (торс закрыт наполовину, 1d: 4–6)' : ''}`);
              continue;
            }
            const w = GURPS4.injury({ dmg: Math.max(0, xr(frag.expr)), type: 'cut', dr: drq(loc, 'cut') + cdr, loc, hp: hpq });
            inj += w.inj;
            fl.push(`${GURPS4.LOC[loc][0].toLowerCase()} ${w.basic} − СП ${w.dr}${cdr ? ' (с укрытием ' + cdr + ')' : ''} → ${w.inj}`);
          }
          out.push(`осколки (${how}): ${n ? fl.join(', ') : 'мимо'}`);
        }
        if (qch) {
          if (inj > 0 && QE && QE.hurt) out.push(...T.injure(q, inj, { noSave: true, gurps: true }));
          const ue = exUndo.filter(u => u.charId === qch.id).pop();
          if (ue) ue.after = JSON.stringify(qch.data);
          await api.charSave(qch);
        } else if (inj > 0 && q.hp && q.hp.max) out.push(...T.injure(q, inj, { noSave: true, gurps: true }));
        if (!out.length) continue;
        EL.push(`${q.name || 'Токен'}${direct ? '' : ` в ${yd} ярд.`} — ${out.join('; ')}`);
      }
      if (EL.length) {
        TS.sc.atkLog = [
          {
            id: recId(),
            t: hhmm(),
            who: t.name || ch.name,
            tgt: 'взрыв',
            lines: ['Взрыв: ' + EL.join('. ') + '.'],
            tok: g.id,
            dmg: 0,
            ex: exUndo,
          },
          ...(TS.sc.atkLog || []),
        ].slice(0, 12);
        save();
        panel();
        draw();
      }
    }
    // огонь на подавление: зона шириной 2 ярда — тот же бросок по каждому, кто стоит в ярде от цели (Basic Set, с. 409–410)
    if (a.kind === 'gurps' && a.ranged && t.man === 'aoa_supp' && !opt.second) {
      const [gx, gy] = tc(g),
        c = cell() / (Number(TS.sc.grid.unit) || 1),
        keep = t.tgt;
      for (const q of TS.sc.tokens.filter(x => x !== g && x !== t)) {
        const [qx, qy] = tc(q);
        if (Math.hypot(qx - gx, qy - gy) / c > 1.01) continue;
        t.tgt = q.id;
        await attack(t, i, { second: true, noAmmo: true });
      }
      t.tgt = keep;
      save();
      panel();
    }
    // двойная тотальная атака: вторая атака по той же цели сразу за первой
    if (a.kind === 'gurps' && t.man === 'aoa_double' && !a.ranged && !opt.second) await attack(t, i, { second: true });
    // быстрый удар (Basic Set, с. 370): вторая атака, обе с −6
    else if (a.kind === 'gurps' && t.trapid && !a.ranged && !opt.second && /^(attack|aoa_)/.test(t.man || 'attack'))
      await attack(t, i, { second: true });
  }
  // поменяла ли запись что-то у цели (старые записи без поля fx — по урону и отбрасыванию)
  const effOf = x => (x.fx !== undefined ? !!x.fx : x.dmg > 0 || !!x.pos);
  // что можно отменить у записи: последствия у цели, взрыв, потраченные выстрелы, пересчет FoM2
  const undoable = x => !x.undone && (effOf(x) || !!x.ammo || (x.ex || []).length > 0 || !!x.f);
  // возврат выстрелов и стрел; k = +1 вернуть, −1 потратить снова (повтор Ctrl+Y)
  async function ammoBack(am, k) {
    const c2 = am && chars[am.charId];
    if (!c2) return;
    const eq = c2.data.equip || [];
    if (am.mag) {
      const m = eq.find(x => Ammo.id(x) === am.mag);
      if (m && m.mag) m.mag.cur = Math.max(0, Math.min(m.mag.cap, m.mag.cur + k * am.n));
    }
    if (am.loose) {
      const it = eq.find(x => Ammo.id(x) === am.loose);
      if (it) it.qty = Math.max(0, (Number(it.qty) || 0) + k * am.n);
    }
    await api.charSave(c2);
  }
  async function undoAttack(id) {
    const log = TS.sc.atkLog || [],
      rec = log.find(x => x.id === id);
    if (!rec || rec.undone) return;
    // отмена возвращает снимок цели, поэтому сначала отменяются более поздние атаки, которые тоже ее поменяли;
    // промахи без последствий не мешают
    const hit = x => new Set([...(effOf(x) ? [x.tok] : []), ...(x.ex || []).map(u => u.tok || u.charId)]),
      mine = hit(rec),
      later = log.slice(0, log.indexOf(rec)).find(x => !x.undone && [...hit(x)].some(k => mine.has(k)));
    if (later) return toast(`Сначала отмени более позднюю атаку по этой цели (${later.t}, ${later.who})`, 'bad');
    const g = TS.sc.tokens.find(q => q.id === rec.tok);
    // отмена взрыва возвращает урон всем задетым
    for (const u of rec.ex || []) {
      if (u.charId && chars[u.charId]) {
        chars[u.charId].data = JSON.parse(u.before);
        await api.charSave(chars[u.charId]);
      } else {
        const q = TS.sc.tokens.find(x => x.id === u.tok);
        if (q && q.hp && u.hp !== undefined) q.hp.v = u.hp;
        if (q && u.x !== undefined) {
          q.x = u.x;
          q.y = u.y;
        }
        if (q && u.conds !== undefined) q.conds = JSON.parse(u.conds);
      }
    }
    const eff = effOf(rec);
    // отмена возвращает цель на место после отбрасывания
    if (eff && rec.pos && g) {
      g.x = rec.pos.x;
      g.y = rec.pos.y;
    }
    // отмена возвращает и потраченные выстрелы и стрелы
    if (rec.ammo) {
      await ammoBack(rec.ammo, 1);
      const rt = rec.ammo.reloadTok && TS.sc.tokens.find(x => x.id === rec.ammo.reloadTok);
      if (rt && rt.reload && rt.reload.auto) delete rt.reload;
    }
    if (eff) {
      if (rec.before && g && g.charId && chars[g.charId]) {
        chars[g.charId].data = JSON.parse(rec.before);
        await api.charSave(chars[g.charId]);
      } else if (g && !g.charId) {
        if (rec.hpBefore !== undefined && g.hp) g.hp.v = rec.hpBefore;
        if (rec.condsBefore !== undefined) g.conds = JSON.parse(rec.condsBefore);
      }
    }
    // FoM2: потраченные на пересчет жетоны атакующего и броня статиста возвращаются
    if (rec.f) {
      const A = chars[rec.f.aId];
      if (A && rec.f.inv) {
        A.data.fate = FOM2.fateLeft(await Sys2(A), A.data) + rec.f.inv;
        await api.charSave(A);
      }
      if (g && !g.charId && rec.f.farm0 !== undefined) g.farm = rec.f.farm0;
    }
    rec.undone = true;
    save();
    panel();
    draw();
    toast(eff || (rec.ex || []).length ? 'Атака отменена: урон возвращен' : 'Атака отменена');
  }
  // «Отменить последнюю атаку»: самая свежая запись, которую есть что отменять
  function undoLast() {
    const x = (TS.sc.atkLog || []).find(undoable);
    if (!x) return toast('Отменять нечего: в журнале нет атак с последствиями');
    return undoAttack(x.id);
  }
  // Ctrl+Z и Ctrl+Y по сцене: урон персонажам записан в их листы, а не в сцену. Запись журнала, которая пропала
  // (или стала отмененной) при переходе к другому шагу истории, возвращает персонажам состояние до атаки;
  // появившаяся снова — состояние после нее. prev — журнал до шага, next — после.
  async function atkHist(prev, next) {
    const live = L => new Map((L || []).filter(x => !x.undone).map(x => [x.id, x])),
      A0 = live(prev),
      A1 = live(next),
      saved = new Set();
    const put = (cid, json) => {
      if (!json || !chars[cid]) return;
      chars[cid].data = JSON.parse(json);
      saved.add(cid);
    };
    // от новых к старым: каждая отмена возвращает состояние до своей атаки
    for (const [id, x] of A0) {
      if (A1.has(id)) continue;
      for (const u of [...(x.ex || [])].reverse()) if (u.charId) put(u.charId, u.before);
      if (effOf(x) && x.cid) put(x.cid, x.before);
      if (x.ammo) await ammoBack(x.ammo, 1);
    }
    // от старых к новым: повтор ставит состояние после атаки
    for (const [id, x] of [...A1].reverse()) {
      if (A0.has(id)) continue;
      if (effOf(x) && x.cid) put(x.cid, x.after);
      for (const u of x.ex || []) if (u.charId) put(u.charId, u.after);
      if (x.ammo) await ammoBack(x.ammo, -1);
    }
    for (const cid of saved) await api.charSave(chars[cid]);
    if (saved.size) {
      push();
      panel();
      draw();
    }
    return saved.size;
  }
  // FoM2: призыв аспектов и брони после броска (книга правил FoM2: призыв аспекта — жетон и +2; «Рейтинг брони» — пункт брони дает +2 к защите или −2 урона).
  // Итог считается заново от исходных бросков, состояние цели — от запомненного до атаки.
  async function fateAdjust(id, kind) {
    const rec = (TS.sc.atkLog || []).find(x => x.id === id);
    if (!rec || rec.undone || !rec.f) return;
    const f = rec.f,
      g = TS.sc.tokens.find(q => q.id === rec.tok),
      gch = g && g.charId && chars[g.charId],
      A = chars[f.aId];
    if (!g) return;
    const next = { ...f, inv: f.inv, ginv: f.ginv, armD: f.armD, armR: f.armR };
    if (kind === 'ainv') next.inv++;
    else next[kind]++;
    // хватает ли жетонов и брони
    if (kind === 'ainv') {
      if (!A) return toast('Атакующий — не персонаж: жетоны считает ведущий', 'bad');
      if (!FOM2.spendFate(await Sys2(A), A.data, 1)) return toast(`${A.name}: жетонов судьбы нет`, 'bad');
      await api.charSave(A);
    }
    let GS = null;
    if (gch) {
      GS = await Sys2(gch);
      const d0 = JSON.parse(rec.before),
        c0 = { ...gch, data: d0 };
      if (next.ginv > FOM2.fateLeft(GS, d0)) return toast(`${gch.name}: жетонов судьбы нет`, 'bad');
      if (next.armD + next.armR > FOM2.armorPhys(GS, c0).left) return toast(`${gch.name}: свободных пунктов брони нет`, 'bad');
      FOM2.spendFate(GS, d0, next.ginv);
      FOM2.spendArmor(GS, c0, next.armD + next.armR);
      gch.data = d0;
    } else {
      if (next.armD + next.armR > (f.farm0 || 0)) return toast('У цели нет свободных пунктов брони (поле «Броня цели, пунктов»)', 'bad');
      g.farm = (f.farm0 || 0) - next.armD - next.armR;
    }
    Object.assign(f, { inv: next.inv, ginv: next.ginv, armD: next.armD, armR: next.armR });
    const at = f.at + 2 * f.inv,
      df = f.df + 2 * (f.ginv + f.armD),
      sh = at - df,
      dmg = sh > 0 ? Math.max(0, sh + f.rating - 2 * f.armR) : 0,
      L = [...f.base];
    L.push(
      HTM`Пересчет: атака ${sign(at)}${f.inv ? ` (аспектов ${f.inv})` : ''}, защита ${sign(df)}${f.ginv ? ` (аспектов ${f.ginv})` : ''}${f.armD ? ` (брони в защиту ${f.armD})` : ''}\
        .`
    );
    if (sh < 0) L.push(`Провал атаки (${sign(sh)}): вреда нет.`);
    else if (sh === 0)
      L.push(
        `Ничья: вместо урона — усиление или минимальный урон по рейтингу оружия (${f.rating}) малой ценой. Реши сам, урон не занесен.`
      );
    else
      L.push(
        `${sh >= 3 ? 'Стильный успех' : 'Успех'}: сдвигов ${sh} + рейтинг оружия ${f.rating}${f.armR ? ` − броня ${2 * f.armR}` : ''} = урон ${dmg}.`
      );
    if (gch) {
      const left = dmg > 0 ? FOM2.hurt(GS, gch.data, dmg, f.track) : 0;
      if (left > 0) L.push(`Стресса не хватило на ${left}: нужно последствие или цель выбывает.`);
      await api.charSave(gch);
      const d2 = FOM2.defOf(GS, gch.data, f.track);
      L.push(`${gch.name}: свободно ячеек стресса ${d2.hp} из ${d2.hpMax}; брони осталось ${FOM2.armorPhys(GS, gch).left}.`);
    } else if (g.hp && g.hp.max && rec.hpBefore !== undefined) {
      g.hp.v = Math.max(0, rec.hpBefore - dmg);
      L.push(`${g.name || 'Цель'}: осталось ${g.hp.v} из ${g.hp.max}; брони осталось ${g.farm}.`);
    }
    rec.lines = L;
    rec.dmg = dmg;
    rec.fx = dmg > 0 || f.ginv + f.armD + f.armR > 0;
    if (gch) {
      rec.cid = gch.id;
      rec.after = JSON.stringify(gch.data);
    }
    save();
    panel();
    draw();
    push();
  }
  const atkLogHTML = () =>
    (TS.sc.atkLog || []).length
      ? HTM`<h3>Журнал атак</h3>${(TS.sc.atkLog || []).some(undoable) ? `<button type="button" class="btn ghost sm" data-tundolast="1" title="Вернуть урон, выстрелы и место цели после самой свежей атаки (как Ctrl+Z)">Отменить последнюю атаку</button>` : ''}<ul class="tb-alog">${TS.sc.atkLog
          .slice(0, 6)
          .map(
            x =>
              HTM`<li class="${x.undone ? 'off' : ''}"><small class="muted">${x.t} · ${esc(x.who)} → ${esc(x.tgt)}</small>${x.lines.map(l => `<p>${esc(l)}</p>`).join('')}\
                ${
                  x.undone
                    ? '<small class="muted">отменено</small>'
                    : (x.f && x === TS.sc.atkLog[0]
                        ? HTM`<div class="row gap tb-fadj" title="Призыв аспекта — жетон судьбы и +2; пункт брони — +2 к защите или −2 урона. Итог пересчитается">\
                          ${[
                            ['ainv', 'Атакующий: аспект +2'],
                            ['ginv', 'Цель: аспект +2'],
                            ['armD', 'Броня: +2 к защите'],
                            ['armR', 'Броня: −2 урона'],
                          ]
                            .map(([k, n]) => `<button type="button" class="btn ghost sm" data-tfadj="${x.id}|${k}">${n}</button>`)
                            .join('')}\
                          </div>`
                        : '') + (undoable(x) ? `<button type="button" class="btn ghost sm" data-tundo="${x.id}">Отменить</button>` : '')
                }\
                </li>`
          )
          .join('')}\
        </ul>\
        <button type="button" class="btn ghost sm" data-talclr="1">Очистить журнал</button>`
      : '';
  return {
    gurpsTok,
    targetCalc,
    engOf,
    reloadDone,
    swapMag,
    targetBox,
    attackPop,
    attack,
    undoAttack,
    undoLast,
    atkHist,
    fateAdjust,
    atkLogHTML,
    atkName,
    dmgRu,
    markedTargets,
  };
}
export { makeAttack };
