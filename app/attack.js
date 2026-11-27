import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Ammo, Basket, esc, sign, toast, uid } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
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
  // редкие поля цели свернуты; состояние блока помнится, пока открыт стол
  let rareOpen = false;
  document.addEventListener(
    'toggle',
    e => {
      if (e.target.classList && e.target.classList.contains('tb-rare')) rareOpen = e.target.open;
    },
    true
  );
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
    await api.charSave(ch);
    panel();
    toast(`${w.name}: заряжено — ${nx.name || 'магазин'} (${nx.mag.cur} из ${nx.mag.cap})`);
  }
  // укрытие по карте. PF2e (Player Core, с. 424): линия от центра к центру; преграда — обычное укрытие, существо на линии — малое.
  // D&D (SRD 5.2.1, Cover): половинное — закрыта хотя бы половина цели или мешает существо, три четверти — хотя бы три четверти, полное — вся;
  // доля считается по девяти точкам клетки цели, закрытым стенами от центра атакующего
  function mapCover(t, g, K) {
    const [ax, ay] = tc(t),
      [bx, by] = tc(g),
      S = blockers(eyes(t)),
      blocked = (x, y) => {
        const h = cast(ax, ay, x - ax, y - ay, S);
        return !!h && Math.hypot(h[0] - ax, h[1] - ay) < Math.hypot(x - ax, y - ay) - 1;
      },
      body = TS.sc.tokens.find(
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
        !!q.charId === !!t.charId &&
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
    return HTM`<details class="tb-menu" open><summary>Цель и атака</summary><div>${
      G ? `<label class="f">Маневр${manSel(t, 'data-ttman="a"')}</label>` : ''
    }<select \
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
                            </select></label>`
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
                  </select></label><label class="f">Устойчивость к травмам<select data-ttp="tol">${[
                    ['', 'нет'],
                    ['unliving', 'неживой'],
                    ['homog', 'однородный'],
                    ['diffuse', 'рассеянный'],
                  ]
                    .map(([k, n]) => `<option value="${k}"${(g.tol || '') === k ? ' selected' : ''}>${n}</option>`)
                    .join('')}\
                  </select>\
                  </label><label class="f">Умение цели (для финта)<input type="number" data-ttf="fskill" value="${g.fskill ?? ''}" placeholder="10">\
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
            ${G && !gch ? `<label class="f">СП цели<input type="number" min="0" data-ttf="dr" value="${g.dr || 0}"></label>` : ''}${
              G && gch ? '<p class="small muted">СП цели берется с ее листа по части тела.</p>' : ''
            }\
            ${gch || !G ? '' : `<label class="f">Размер цели<input type="number" data-ttsm="1" value="${r.sm}"></label>`}${
              G
                ? HTM`<label class="f" title="Basic Set, с. 407–408. Действует на дальние атаки">Укрытие цели<select data-ttgcov="1">${[
                    ['', 'нет'],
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
                  </label><label class="f" title="СП преграды плюс четверть ее ЕЖ (Basic Set, с. 408, 559)">СП укрытия<input type="number" min="0" data-ttgcovdr="1" value="${t.tgcovdr ?? ''}\
                  " \
                  placeholder="0"></label>`
                : ''
            }\
            </div>${G ? '</details>' : ''}${ammoLines(t, ch)}
        \
            <p class="small muted">Атака по цели: бросок попадания, защита, урон, броня — и урон сразу снимается с цели. Модификаторы к броску тоже учитываются.${
              G ? ' Для дальнего боя дальность, размер и поза считаются сами.' : ''
            }\
            </p>
        \
            <div class="row gap">\
            <button type="button" class="btn ghost sm" data-tvs="1">Встречный бросок</button></div>
        <div class="tb-atk">${
          L.map(
            (a, i) =>
              HTM`<button type="button" class="btn ghost sm" data-tatk="${i}" title="${esc(a.dmg)} ${esc(a.type || '')}">${esc(a.name)} <b>${a.kind === 'gurps' ? a.hit : sign(a.hit)}\
                </b>\
                </button>`
          ).join('') || '<span class="muted small">Атак нет: дай персонажу оружие.</span>'
        }\
            </div>`
          : '<p class="small muted">Выбери цель: атака посчитается сама, урон снимется с цели.</p>'
      }\
      </div>\
      </details>`;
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
    const gch = g.charId && chars[g.charId],
      GS = gch && (await G$.Sys.get(gch.system)),
      GE = GS && G$.Sys.eng(GS),
      def = gch && GE && GE.defOf ? GE.defOf(GS, gch.data) : {},
      bk = Basket.take(),
      fxA = Basket.fx([a.ranged ? 'ratk' : 'atk']),
      bs = bk.reduce((n, x) => n + x.v, 0) + fxA.sum,
      L = [],
      nm = g.name || 'цель';
    // атака не состоялась — модификаторы возвращаются в корзину
    const refuse = m => {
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
      exBasic = 0;
    let dmg = 0,
      note = bk.length || fxA.list.length ? ` (модификаторы и эффекты ${sign(bs)})` : '';
    // боезапас (все системы): оружие с магазином тратит выстрелы; пусто — атаки нет
    // оглушенный может только «Ничего не делать» (Basic Set, с. 420)
    const manWarn =
      a.kind === 'gurps' && NO_ATK.includes(t.man || '') && !opt.second ? `Внимание: маневр «${MAN[t.man][0]}» не предполагает атаки.` : '';
    if (a.kind === 'gurps' && (Conds.has(ch.data, 'stun') || Conds.has(ch.data, 'mstun')))
      return refuse(`${ch.name}: оглушен — только «Ничего не делать». Сними состояние броском на листе`);
    // очередь не длиннее скорострельности оружия
    const shots = Math.max(1, Math.min(Number(t.tshots) || 1, a.kind === 'gurps' && a.ranged ? a.rof || 1 : 999)),
      wItem = (ch.data.equip || []).find(x => x.name === (a.item || a.name)) || null;
    let ammoLine = '';
    if (wItem && t.reload && t.reload.wid === Ammo.id(wItem))
      return refuse(`${a.item || a.name}: идет перезарядка, осталось ходов: ${t.reload.left}`);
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
      return refuse(`${a.item || a.name}: до цели ${r.yd} ярд., предельная дальность ${a.maxR}`);
    if (wItem && Ammo.tracked(ch.data.equip, wItem) && !opt.noAmmo) {
      const sp = Ammo.spend(ch.data.equip, wItem, shots);
      if (!sp.ok) return refuse(`${a.item}: ${sp.why}. Смени магазин кнопкой над списком атак`);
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
    }
    if (kf) ammoLine += `${ammoLine ? ' ' : ''}Боеприпасы: ${kf.note}.`;
    let track = '';
    // финт (Basic Set, с. 365): быстрое состязание боевых умений; запас победы снижает защиту цели при следующей атаке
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
        `Финт (${a.name}): 3d6 = ${r1} против ${a.hit + bs}; цель: 3d6 = ${r2} против ${foe} — ${
          n ? `удался, защита цели −${n} при следующей атаке` : 'не удался'
        }.`
      );
      if (n) g.feint = { by: t.id, n };
      if (t.man === 'feint') {
        TS.sc.atkLog = [
          { id: uid(), t: new Date().toLocaleTimeString().slice(0, 5), who: t.name || ch.name, tgt: nm, lines: L, tok: g.id, dmg: 0 },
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
      L.push(`${a.name}: 4dF ${fTxt(A)} ${sign(a.hit + bs)} = ${sign(at)}${note}.`);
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
      const loc = t.tloc || 'torso',
        lp = GURPS4.LOC[loc][1],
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
        extra = [aimB && `прицеливание ${sign(aimB)}`, evalB && `оценка ${sign(evalB)}`, rofB && `очередь ${sign(rofB)}`]
          .filter(Boolean)
          .join(', '),
        auto = (a.ranged ? r.range + r.sm + (r.post ? r.post[1] : 0) : r.smM) + lp,
        // укрытие (Basic Set, с. 407–408): наполовину открытая часть тела или стрельба сквозь укрытие — еще −2; только дальний бой
        covM = a.ranged && t.tgcov ? -2 : 0,
        covDR = a.ranged && t.tgcov === 'through' ? Number(t.tgcovdr) || 0 : 0,
        tg0 = a.hit + bs + auto + manMod + aimB + evalB + rofB + covM,
        tg = am === 'move_attack' && !a.ranged ? Math.min(9, tg0) : am === 'aoa_supp' && a.ranged ? Math.min(6 + rofB, tg0) : tg0,
        roll = d6() + d6() + d6(),
        crit = roll <= 4 || (roll === 5 && tg >= 15) || (roll === 6 && tg >= 16),
        hit = crit || (roll <= tg && roll < 17);
      L.push(
        HTM`${a.name}: 3d6 = ${roll} против ${tg}${auto ? ` (по цели ${sign(auto)})` : ''}${
          manMod ? ` (${MAN[am][0].toLowerCase()} ${sign(manMod)}${tg !== tg0 ? ', не выше 9' : ''})` : ''
        }\
          ${am === 'aoa_supp' && tg !== tg0 ? ` (огонь на подавление: не выше ${6 + rofB})` : ''}${extra ? ` (${extra})` : ''}${note} \
          — ${crit ? 'критическое попадание' : hit ? 'попадание' : 'промах'}.`
      );
      // взрывная атака при промахе падает рядом: разброс на запас провала, не больше половины дистанции (Basic Set, с. 414)
      if (!hit && a.ex) exScat = Math.max(1, roll - tg);
      if (hit) {
        const num = v => (v === '' || v == null ? null : Number(v)),
          // без оружия в руках цель парирует рукой: против оружия −3, кроме колющей атаки (Basic Set, с. 376)
          bare = gch && def.parry == null && def.parryU != null,
          D = gch
            ? { dodge: def.dodge, parry: bare ? (a.natural || a.thrust ? def.parryU : def.parryUW) : def.parry, block: def.block }
            : { dodge: num(g.def), parry: num(g.par), block: num(g.blk) },
          DN = { dodge: 'уклонение', parry: bare ? 'парирование без оружия' : 'парирование', block: 'блок' };
        // выбор защиты: стрелу и пулю парировать нельзя, поэтому в дальнем бою «лучшая» выбирает из уклонения и блока
        let dk = t.tdef || 'auto';
        if (dk === 'auto')
          dk =
            Object.keys(D)
              .filter(k => D[k] != null && !(a.ranged && k === 'parry') && !(gm === 'move_attack' && k === 'parry'))
              .sort((x, y) => D[y] - D[x])[0] || 'none';
        // маневр цели: после тотальной атаки защит нет; тотальная защита дает +2 к выбранной защите
        const noDef = /^aoa/.test(gm) || (gm === 'move_attack' && dk === 'parry'),
          aod = gm === 'aod_' + dk ? 2 : 0,
          fe = g.feint && g.feint.by === t.id ? g.feint.n : 0,
          dv = dk === 'none' || noDef || D[dk] == null ? null : D[dk] + aod - fe;
        if (fe && !noDef) L.push(`Финт: защита цели −${fe}.`);
        if (g.feint && g.feint.by === t.id) delete g.feint;
        if (noDef && !crit)
          L.push(/^aoa/.test(gm) ? 'Цель в тотальной атаке: активных защит нет.' : 'Цель после движения и атаки не парирует.');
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
          for (let k = 0; k < hits; k++) {
            const w = GURPS4.injury({
              dmg: Math.max(0, xr(a.dmg) * (a.mul || 1) + strong + (a.kdie || 0) * dice) * pelM,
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
                HTM`Урон ${a.dmg.replace('d6', 'd')} ${a.type}${a.div && a.div !== 1 ? ` (${a.div})` : ''} = ${w.basic}; ${GURPS4.LOC[loc][0].toLowerCase()}; СП ${w.dr}; \
                  ${
                    w.blunt ? 'не пробило, тупая травма' : `пробило ${w.pen}; ×${w.m}`
                  } — травма ${w.inj}${w.crip ? ' (конечность искалечена)' : ''}.`
              );
          }
          if (hits > 1)
            L.push(
              HTM`Урон ${a.dmg.replace('d6', 'd')} ${a.type} × ${hits}; ${GURPS4.LOC[loc][0].toLowerCase()}; СП ${parts[0].dr}; травмы ${parts.map(w => w.inj).join(' + ')} \
                = ${dmg}.`
            );
          const notes = [...new Set(parts.flatMap(w => w.note))];
          if (covM) notes.push(covDR ? `укрытие: −2 к попаданию, СП укрытия ${covDR}` : 'укрытие: −2 к попаданию');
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
                  colLine = `Цель врезалась в преграду: столкновение ${cd} cr (ЕЖ ${hpv || 10} × ${yds} ярд. / 100) = ${cw.basic}; СП ${cw.dr} — травма ${cw.inj}.`;
                }
              }
              L.push(
                HTM`Отбрасывание: ${yds} ярд. (базовый урон ${kbW.basic}, СЛ цели ${st}). Бросок ${
                  gch && def.kb > def.dx ? 'на падение (умение или равновесие)' : 'ЛВ'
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
        flank = a.kind === 'pf2' && !a.ranged && (t.tflank === true || t.tflank === 'yes' || flBy) ? 2 : 0,
        ac = (gch && def.ac != null ? def.ac : Number(g.ac) || 10) + cov - flank,
        roll = d20(),
        tot = roll + a.hit + bs;
      let deg = tot >= ac ? 2 : 1;
      if (a.kind === 'pf2') {
        deg = tot >= ac + 10 ? 3 : tot >= ac ? 2 : tot <= ac - 10 ? 0 : 1;
        if (roll === 20) deg = Math.min(3, deg + 1);
        if (roll === 1) deg = Math.max(0, deg - 1);
      } else {
        if (roll === 20) deg = 3;
        if (roll === 1) deg = 0;
      }
      L.push(
        HTM`${a.name}: d20 = ${roll} ${sign(a.hit + bs)} = ${tot} против КД ${ac}${
          cov ? ` (укрытие +${cov}${MC && MC.why ? ': ' + MC.why : ''})` : ''
        }${flank ? ` (фланг −2${flBy ? ' с «' + flBy + '»' : ''})` : ''}${note} \
          — ${['критический промах', 'промах', 'попадание', 'критическое попадание'][deg]}.`
      );
      if (deg >= 2) {
        const base = Math.max(0, xr(a.dmg));
        if (deg === 3) {
          if (a.kind === 'pf2') dmg = base * 2;
          else {
            const dice = (a.dmg.match(/\d*d\d+/g) || []).join('+');
            dmg = base + (dice ? Math.max(0, xr(dice)) : 0);
          }
        } else dmg = base;
        dmg = Math.max(deg >= 2 ? 1 : 0, dmg);
        L.push(`Урон ${a.dmg}${deg === 3 ? (a.kind === 'pf2' ? ' ×2' : ' + кости еще раз') : ''} ${a.type || ''} = ${dmg}.`);
      }
    }
    if (ammoLine) L.splice(1, 0, ammoLine);
    if (manWarn) L.unshift(manWarn);
    // занесение урона и запись для отмены
    const rec = {
      id: uid(),
      t: new Date().toLocaleTimeString().slice(0, 5),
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
      if (gch && GE && GE.hurt) {
        rec.before = JSON.stringify(gch.data);
        const left = GE.hurt(GS, gch.data, dmg, track);
        if (GE.fate && left > 0)
          L.push(`Стресса не хватило на ${left}: нужно последствие (легкое 2, среднее 4, серьезное 6) или цель выбывает.`);
        if (a.kind === 'gurps' && track !== 'fp') {
          Conds.remove(gch.data, 'shock');
          const x = Conds.add('gurps4', gch.data, 'shock');
          x.n = Math.min(4, dmg);
          x.rounds = 1;
          if (kbFall) Conds.has(gch.data, 'prone') || Conds.add('gurps4', gch.data, 'prone');
          // тяжелая рана: бросок ЗД сразу; провал — оглушен и падает
          if (gInj && gInj.major && GE.majorWound) {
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
        g.hp.v = Math.max(0, (Number(g.hp.v) || 0) - dmg);
        L.push(`${nm}: осталось ${g.hp.v} из ${g.hp.max}.`);
      } else L.push(`${nm}: хиты не заданы — урон ${dmg} запиши вручную.`);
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
      // осколки (Basic Set, с. 414): радиус 5 ярдов на кубик; атака умением 15 с поправками на дальность от центра, позу и размер;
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
          if (inj > 0 && QE && QE.hurt) QE.hurt(QS, qch.data, inj);
          await api.charSave(qch);
        } else if (inj > 0 && q.hp && q.hp.max) q.hp.v = Math.max(0, (Number(q.hp.v) || 0) - inj);
        if (!out.length) continue;
        EL.push(`${q.name || 'Токен'}${direct ? '' : ` в ${yd} ярд.`} — ${out.join('; ')}`);
      }
      if (EL.length) {
        TS.sc.atkLog = [
          {
            id: uid(),
            t: new Date().toLocaleTimeString().slice(0, 5),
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
  }
  async function undoAttack(id) {
    const log = TS.sc.atkLog || [],
      rec = log.find(x => x.id === id);
    if (!rec || rec.undone) return;
    // отмена возвращает снимок цели, поэтому сначала отменяются более поздние атаки по тем же целям
    const hit = x => new Set([x.tok, ...(x.ex || []).map(u => u.tok || u.charId)]),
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
    // отмена возвращает цель на место после отбрасывания
    if (rec.pos && g) {
      g.x = rec.pos.x;
      g.y = rec.pos.y;
    }
    // отмена возвращает и потраченные выстрелы
    if (rec.ammo && chars[rec.ammo.charId]) {
      const c2 = chars[rec.ammo.charId],
        m = (c2.data.equip || []).find(x => Ammo.id(x) === rec.ammo.mag);
      if (m && m.mag) {
        m.mag.cur = Math.min(m.mag.cap, m.mag.cur + rec.ammo.n);
        await api.charSave(c2);
      }
      const rt = rec.ammo.reloadTok && TS.sc.tokens.find(x => x.id === rec.ammo.reloadTok);
      if (rt && rt.reload && rt.reload.auto) delete rt.reload;
    }
    if (rec.before && g && g.charId && chars[g.charId]) {
      chars[g.charId].data = JSON.parse(rec.before);
      await api.charSave(chars[g.charId]);
    } else if (rec.hpBefore !== undefined && g && g.hp) {
      g.hp.v = rec.hpBefore;
      if (rec.condsBefore !== undefined) g.conds = JSON.parse(rec.condsBefore);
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
    toast('Атака отменена: урон возвращен');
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
    save();
    panel();
    draw();
    push();
  }
  const atkLogHTML = () =>
    (TS.sc.atkLog || []).length
      ? HTM`<h3>Журнал атак</h3><ul class="tb-alog">${TS.sc.atkLog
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
                        : '') +
                      (x.dmg > 0 || x.ammo || x.pos || (x.ex || []).length || x.f
                        ? `<button type="button" class="btn ghost sm" data-tundo="${x.id}">Отменить</button>`
                        : '')
                }\
                </li>`
          )
          .join('')}\
        </ul>\
        <button type="button" class="btn ghost sm" data-talclr="1">Очистить журнал</button>`
      : '';
  return { gurpsTok, targetCalc, engOf, reloadDone, swapMag, targetBox, attack, undoAttack, fateAdjust, atkLogHTML };
}
export { makeAttack };
