// Панель цели в меню токена и отметки целей клавишей T: список целей, поправки по дальности, размеру, укрытию, флангу,
// строки оружия и боезапаса (вынесено из attack.js без изменения поведения).
// Разметка собрана из частей: опции атаки, свет у цели, дальность, защиты цели, укрытие D&D и PF2e, особенности цели GURPS,
// кнопки атак. Каждая часть — отдельная функция, разметка та же, что у прежней единой targetBox.
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Ammo, esc, icon, numRu, sign } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { LightFx } from './light-fx.js';
import { dmgRu } from './attack-util.js';
import { D20COVER, manSel, postOn } from './combat.js';
import { chCap } from './sys-ui.js';

// h — связи с attack.js: gurpsTok, targetCalc, mapCover, mapFlank, turnLine, ammoLines, atkName, fateDef, fateSkills, T
export function makeTargetBox(h) {
  const { chars } = TS;
  const { gurpsTok, targetCalc, mapCover, mapFlank, ammoLines, T } = h,
    turnLine = (...a) => h.turnLine(...a),
    atkName = (...a) => h.atkName(...a),
    fateDef = (...a) => h.fateDef(...a),
    fateSkills = (...a) => h.fateSkills(...a);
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
  // ---------- части панели ----------
  // свет у цели и что он значит для броска (light-fx.js): строка в панели с причиной
  function lightLine(t, r, G, ch) {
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
  }
  // GURPS: обманная атака и быстрый удар
  const trickOpts = (t, G) =>
    G
      ? `<div class="row gap tb-aopt"><label class="f sm" data-tip="Basic Set, с. 369: за каждые −2 к навыку защиты цели −1; итог не ниже 10">Обманная<select data-ttdec="1">${[
          0, 1, 2, 3, 4,
        ]
          .map(n => `<option value="${n}"${(Number(t.tdec) || 0) === n ? ' selected' : ''}>${n ? '−' + n + ' к защите' : 'нет'}</option>`)
          .join(
            ''
          )}</select></label><label class="chk sm" data-tip="Basic Set, с. 370: две атаки ближнего боя, обе −6"><input type="checkbox" data-ttrapid="1"${t.trapid ? ' checked' : ''}><span>Быстрый удар</span></label></div>`
      : '';
  // GURPS: техника к атаке (купленные и доступные без очков, gurps-tech-auto.js) — по навыкам атак персонажа;
  // выбранная действует только на атаку этим навыком
  const techSel = (t, G, ch, S, L) => {
    if (!G || !G$.TechAuto || !ch) return '';
    const sk = [...new Set((L || []).map(a => a.skn).filter(Boolean))],
      grp = sk.map(n => [n, G$.TechAuto.forSkill(S, ch.data, n)]).filter(x => x[1].length);
    if (!grp.length) return '';
    const sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
    return `<label class="f">Техника<select data-tttech="1"><option value="">Без техники</option>${grp
      .map(
        ([n, T]) =>
          `<optgroup label="${esc(GURPS4.ruName(S, 's', n) || n)}">${T.map(
            x =>
              `<option value="${esc(n + '§' + x.key)}"${t.ttech === n + '§' + x.key ? ' selected' : ''}>${esc(x.ru)}: ур. ${x.lvl} (${sg(x.d)})${x.own ? '' : ', 0 оч.'}</option>`
          ).join('')}</optgroup>`
      )
      .join('')}</select></label>`;
  };
  // АвПП: школа урона атаки (по умолчанию — из описания заклинания или предмета)
  const schoolSel = (t, G, ch) =>
    G && chCap(ch, 'schools') && G$.AvSchools
      ? `<label class="f">Школа урона<select data-ttschool="1"><option value="">как у атаки</option>${G$.AvSchools.list()
          .map(s => `<option value="${s.id}"${t.tschool === s.id ? ' selected' : ''}>${esc(s.name)}</option>`)
          .join('')}</select></label>`
      : '';
  // расстояние до цели; GURPS — поправки дальности, размера и позы цели кнопками в корзину
  const rangeLine = (r, G, postM) =>
    G
      ? HTM`<p class="small">До цели ${/^ярд/i.test(TS.sc.grid.unitName || '') ? '' : `${numRu(r.dist)} ${esc(TS.sc.grid.unitName || '')} (`}${numRu(r.yd)} ярд.${/^ярд/i.test(TS.sc.grid.unitName || '') ? '' : ')'}${r.up ? `, цель ${r.up > 0 ? 'выше' : 'ниже'}: ${sign(r.up)}` : ''}: дальность <b>${sign(r.range)}</b>${r.sm ? ` · размер цели <b>${sign(r.sm)}</b>` : ''}\
        ${r.post ? ` · цель ${r.post[0]} <b>${postM ? sign(postM) : 'без поправки'}</b> (дальний бой${postM ? '' : ': не по торсу, паху и ногам'})` : ''}</p>
        \
        <div class="row gap">\
        <button type="button" class="btn ghost sm" data-ttb="r" data-tip="Дальность, размер и поза цели — к следующему броску">Дальний бой ${sign(r.range + r.sm + postM)}\
        </button>${
          r.smM
            ? HTM`<button type="button" class="btn ghost sm" data-ttb="m" data-tip="Размер цели${TS.sc.relSM ? ' минус размер атакующего' : ''}">Ближний бой ${sign(r.smM)}\
              </button>`
            : ''
        }\
        </div>`
      : `<p class="small">До цели ${numRu(r.dist)} ${esc(TS.sc.grid.unitName || '')}.</p>`;
  // защиты статиста: GURPS — уклонение, парирование, блок; FoM — навык и броня; D&D и PF2e — КД
  const tgtNums = (g, gch, G, F) =>
    gch
      ? ''
      : G
        ? [
            ['def', 'Уклонение цели'],
            ['par', 'Парирование цели'],
            ['blk', 'Блок цели'],
          ]
            .map(([k, n]) => `<label class="f">${n}<input type="number" data-ttf="${k}" value="${g[k] ?? ''}" placeholder="нет"></label>`)
            .join('')
        : F
          ? HTM`<label class="f">Защита цели (навык)<input type="number" data-ttf="fdef" value="${g.fdef ?? ''}" placeholder="0">\
            </label><label class="f">Броня цели, пунктов<input type="number" min="0" data-ttf="farm" value="${g.farm ?? ''}\
            " \
            placeholder="0"></label>`
          : `<label class="f">КД цели<input type="number" data-ttf="ac" value="${g.ac ?? ''}" placeholder="10"></label>`;
  // GURPS: какой защитой отвечает цель и куда бьет атакующий
  const defLoc = (t, G) =>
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
      : '';
  // FoM: чем защищается цель и вид вреда
  const fateOpts = (t, gch, F) =>
    F
      ? HTM`${
          gch && fateSkills(gch)
            ? HTM`<label class="f">Чем защищается цель<select data-ttfd="1">${fateSkills(gch)
                .map(([n, v]) => `<option value="${esc(n)}"${fateDef(t, gch) === n ? ' selected' : ''}>${esc(n)} ${sign(v)}</option>`)
                .join('')}\
              </select>\
              </label>`
            : ''
        }\
        <label \
        class="f">Вред<select data-ttfk="1">\
        <option value="phys"${t.tfk !== 'ment' ? ' selected' : ''}>физический</option><option value="ment"${t.tfk === 'ment' ? ' selected' : ''}>ментальный</option>\
        </select></label>`
      : '';
  // D&D и PF2e: укрытие цели (по карте или вручную); PF2e — еще фланг и отметка реакции без множественного штрафа
  function d20Cover(t, g, ch, L) {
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
    return HTM`<label class="f" data-tip="${D20COVER[K].ref}. «По карте»: ${
      K === 'pf2e'
        ? 'линия от центра к центру — преграда дает обычное укрытие, существо на линии — малое (Player Core, с. 424)'
        : 'по доле цели, закрытой стенами от атакующего; существо на линии — половинное'
    }\
      ">Укрытие \
      цели<select data-ttcov="1"><option value=""${!t.tcov ? ' selected' : ''}>по карте: ${nm(M.k || 'none')}${M.why ? ' (' + M.why + ')' : ''}</option>${D20COVER[
        K
      ].list
        .map(([k, n, v]) => `<option value="${k}"${t.tcov === k ? ' selected' : ''}>${n}${v ? ' +' + v + ' к КД' : ''}</option>`)
        .join('')}\
      </select>\
      </label>\
      ${K === 'pf2e' ? pf2Flank(t, fl) : ''}`;
  }
  const pf2Flank = (t, fl) =>
    HTM`<label class="f" data-tip="Цель во фланге «застигнута врасплох» для ближних атак фланкирующих: −2 к КД (Player Core, с. 425). «По карте»: союзник рядом \
      с целью на противоположной стороне или углу">Фланг<select data-ttflank="1">\
      ${[
        ['', `по карте: ${fl ? 'да, с «' + fl + '»' : 'нет'}`],
        ['yes', 'да (−2 КД)'],
        ['no', 'нет'],
      ]
        .map(([k, n]) => `<option value="${k}"${(t.tflank === true ? 'yes' : t.tflank || '') === k ? ' selected' : ''}>${esc(n)}</option>`)
        .join('')}\
      </select></label><label class="chk small" data-tip="Множественный штраф атаки (Player Core, с. 415): второй удар за ход −5 (ловкое −4), третий и далее −10 (−8). Реакция (удар по возможности) считается без штрафа: отметь, чтобы не копить">\
      <input type="checkbox" data-ttnomap="1"${t.tnomap ? ' checked' : ''}><span>Реакция: без штрафа и счета ударов (ударов за ход: ${
        (G$.TurnAct && Number(G$.TurnAct.ta(t).atk)) || 0
      })</span></label>`;
  // число выстрелов: есть магазины или оружие с очередью
  const shotsField = (t, ch, L) =>
    Ammo.mags(ch.data.equip).length || L.some(x => x.ranged && x.rof > 1)
      ? `<label class="f">Выстрелов<input type="number" min="1" data-ttshots="1" value="${Number(t.tshots) || 1}"></label>`
      : '';
  // GURPS: начало свернутого блока «Особенности цели»
  const rareHead = (t, g, G) =>
    G
      ? HTM`<details class="tb-rare"${rareOpen || g.flex || g.tol || Number(g.vuln || 1) > 1 || g.hard || t.tgcov ? ' open' : ''}\
        >\
        <summary>Особенности цели</summary><div class="grid2 small">`
      : '<div class="grid2 small">';
  // GURPS, статист: броня, устойчивость к ранениям и числа для финта, отбрасывания, тяжелой раны и падения
  const mookFields = (g, gch, G) =>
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
      : '';
  // GURPS: уязвимость и усиленное СП цели
  const vulnFields = (g, G) =>
    G
      ? HTM`<label class="f">Уязвимость цели к этому урону<select data-ttp="vuln">${[1, 2, 3, 4]
          .map(n => `<option value="${n}"${Number(g.vuln || 1) === n ? ' selected' : ''}>${n === 1 ? 'нет' : '×' + n}</option>`)
          .join('')}\
        </select>\
        </label><label class="f">Усиленное СП цели<input type="number" min="0" max="5" data-ttf="hard" value="${g.hard || 0}">\
        </label>`
      : '';
  // D&D и PF2: стойкость цели к урону этой атаки (как «Уязвимость» у GURPS — задается на цель)
  const d20Resist = (g, G, L) =>
    G
      ? ''
      : L.some(x => x.kind === 'pf2')
        ? `<label class="f" data-tip="Слабость прибавляется к урону, сопротивление вычитается (Player Core)">Слабость цели к этому урону<input type="number" min="0" data-ttf="pfweak" value="${g.pfweak || 0}"></label><label class="f">Сопротивление цели этому урону<input type="number" min="0" data-ttf="pfres" value="${g.pfres || 0}"></label>`
        : !L.some(x => x.kind === 'd20')
          ? ''
          : `<label class="f" data-tip="SRD 5.2: сопротивление — урон вдвое меньше (с округлением вниз), уязвимость — вдвое больше, иммунитет — урона нет">Цель к этому урону<select data-ttp="dmul">${[
              ['', 'обычно'],
              ['half', 'сопротивление (½)'],
              ['double', 'уязвимость (×2)'],
              ['immune', 'иммунитет (0)'],
            ]
              .map(([k, n]) => `<option value="${k}"${(g.dmul || '') === k ? ' selected' : ''}>${n}</option>`)
              .join('')}</select></label>`;
  // GURPS: укрытие цели, нырок задетых взрывом, СП укрытия
  const gurpsCover = (t, g, G) =>
    G
      ? HTM`<label class="f" data-tip="Basic Set, с. 407–408. Действует на дальние атаки. «По карте»: стены и токены на линии выстрела считаются сами">Укрытие цели<select data-ttgcov="1">${[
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
        </label><label class="f" data-tip="«Упасть на землю»: уклонение +3; успех — на шаг дальше от центра или в укрытие, если оно в шаге; нырнувший лежит (Basic \
        Set, с. 377)">Задетые взрывом<select data-ttexd="1">${[
          ['', 'ныряют (уклонение +3)'],
          ['cover', 'ныряют, укрытие в шаге'],
          ['stand', 'не уклоняются'],
        ]
          .map(([k, n]) => `<option value="${k}"${(t.texd || '') === k ? ' selected' : ''}>${n}</option>`)
          .join('')}\
        </select>\
        </label><label class="f" data-tip="СП преграды плюс четверть ее ЕЖ (Basic Set, с. 408, 559)">СП укрытия<input type="number" min="0" data-ttgcovdr="1" value="${esc(String(t.tgcovdr ?? ''))}\
        " \
        placeholder="0"></label>`
      : '';
  // кнопки атак персонажа
  const atkButtons = (L, S) =>
    L.map((a, i) => {
      const N = atkName(a, S);
      return HTM`<button type="button" class="btn ghost sm" data-tatk="${i}" data-tip="${esc(N.en ? N.en + ': ' : '')}${esc(a.dmg)} ${esc(dmgRu(a.type))}">${esc(N.ru)} <b>${a.kind === 'gurps' ? a.hit : sign(a.hit)}\
        </b>\
        </button>`;
    }).join('') || '<span class="muted small">Атак нет: дай персонажу оружие.</span>';
  // все про выбранную цель: расстояние, защиты, особенности, остаток хода, боезапас, кнопки атак
  function hitBlock(t, r, o) {
    const { G, F, ch, S, L } = o,
      g = r.g,
      gch = g && g.charId && chars[g.charId],
      // поза цели — стрелку только по торсу, паху и ногам (Basic Set, с. 548); по другим частям тела ее нет
      postM = r.post && postOn(t.tloc) ? r.post[1] : 0;
    return HTM`<div class="tb-atk">${atkButtons(L, S)}</div>${rangeLine(r, G, postM)}\
      <div class="grid2 small">${tgtNums(g, gch, G, F)}\
      ${defLoc(t, G)}\
      ${fateOpts(t, gch, F)}\
      ${G ? `<label class="f">Маневр цели${manSel(g, 'data-ttman="g"')}</label>` : ''}${!G && !F ? d20Cover(t, g, ch, L) : ''}\
      ${shotsField(t, ch, L)}\
      </div>${rareHead(t, g, G)}\
      ${mookFields(g, gch, G)}\
      ${vulnFields(g, G)}\
      ${d20Resist(g, G, L)}            ${G && !gch ? `<label class="f">СП цели<input type="number" min="0" data-ttf="dr" value="${g.dr || 0}"></label>` : ''}${
        G && gch ? '<p class="small muted">СП цели берется с ее листа по части тела.</p>' : ''
      }\
      ${gch || !G ? '' : `<label class="f">Размер цели<input type="number" data-ttsm="1" value="${r.sm}"></label>`}${gurpsCover(t, g, G)}\
      </div>${G ? '</details>' : ''}${turnLine(t, ch)}${ammoLines(t, ch)}
        \
      <p class="small muted">Бросок попадания, защита, урон и броня за один раз. Урон сразу снимается с цели.${
        G ? ' Для дальнего боя дальность, размер и поза считаются сами.' : ''
      }\
      </p>
        \
      <div class="row gap">\
      <button type="button" class="btn ghost sm ico-lead" data-tvs="1">${icon('u-dice-roller')}Встречный бросок</button></div>`;
  }
  // ---------- панель целиком ----------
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
    const marked = markedTargets(t);
    // маневр и цель — в одном ряду, приемы атаки свернуты: раскрыты, если что-то из них выбрано (решение автора 26.12.2026)
    const extra = `${trickOpts(t, G)}${techSel(t, G, ch, S, L)}${schoolSel(t, G, ch)}`,
      on = Number(t.tdec) || t.trapid || t.ttech || t.tschool,
      nm = `Обманная, быстрый удар${extra.includes('data-tttech') ? ', техника' : ''}${extra.includes('data-ttschool') ? ', школа урона' : ''}`;
    return HTM`<div class="tb-tgt"><div class="tb-mt">${G ? manSel(t, 'data-ttman="a" aria-label="Маневр"') : ''}<select data-tip="Цель атаки. Быстрее: наведи мышь на токен и нажми T (Shift+T — добавить еще цель)" aria-label="Цель атаки" \
      data-ttgt="1"><option value="">— цель —</option>${others
        .map(q => `<option value="${q.id}"${t.tgt === q.id ? ' selected' : ''}>${esc(q.name || 'Токен')}</option>`)
        .join('')}\
      </select></div>${
        marked.length > 1
          ? `<p class="small tb-tgts">Цели (отмечены клавишей T): <b>${marked.map(q => esc(q.name || 'Токен')).join(', ')}</b>. Атака пойдет по каждой.</p>`
          : ''
      }${lightLine(t, r, G, ch)}${r ? hitBlock(t, r, { G, F, ch, S, L }) : ''}${
        extra
          ? `<details class="tb-menu tb-fold" data-fold="atkx"${on || (TS.ui.fold || {}).atkx ? ' open' : ''}><summary>${nm}</summary><div>${extra}</div></details>`
          : ''
      }</div>`;
  }
  return { targetBox, markedTargets };
}
