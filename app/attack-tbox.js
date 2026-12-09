// Панель цели в меню токена и отметки целей клавишей T: список целей, поправки по дальности, размеру, укрытию, флангу,
// строки оружия и боезапаса (вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Ammo, esc, sign } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { LightFx } from './light-fx.js';
import { dmgRu } from './attack-util.js';
import { D20COVER, manSel, postOn } from './combat.js';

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
      gch = g && g.charId && chars[g.charId],
      // поза цели — стрелку только по торсу, паху и ногам (Basic Set, с. 548); по другим частям тела ее нет
      postM = r && r.post && postOn(t.tloc) ? r.post[1] : 0;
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
                  ${r.post ? ` · цель ${r.post[0]} <b>${postM ? sign(postM) : 'без поправки'}</b> (дальний бой${postM ? '' : ': не по торсу, паху и ногам'})` : ''}</p>
        \
                  <div class="row gap">\
                  <button type="button" class="btn ghost sm" data-ttb="r" title="Дальность, размер и поза цели — к следующему броску">Дальний бой ${sign(r.range + r.sm + postM)}\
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
  return { targetBox, markedTargets };
}
