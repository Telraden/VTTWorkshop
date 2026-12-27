import { HTM, esc } from './util.js';
import { G$ } from './reg.js';
// Лист GURPS и АвПП, блок «Защита»: защиты, СП по частям тела, кукла брони
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGDefense(X) {
  const blkDefense = () => {
    if (X.blank)
      return HTM`<section class="blk"><h3>Защита и атаки</h3><div class="row gap"><span>Уклонение</span>${X.line('dodge', 'num')}<span>Парирование</span>${X.line('parry', 'num')}\
        <span>Блок</span>${X.line('block', 'num')}</div>${Array.from(
          { length: 5 },
          (_, i) => `<div class="row gap">${X.line('w_' + i)}${X.line('wd_' + i, 'num')}${X.line('ws_' + i, 'num')}</div>`
        ).join('')}<div class="g-drt g-drt-b" data-tip="СП по частям тела — как на кукле брони">${X.DOLL_ZONES.map(
          ([P, n]) => `<div class="g-drt-i"><small>СП: ${n}</small>${X.line('dr_' + P[0], 'num')}</div>`
        ).join('')}</div>\
        </section>`;
    const c = X.calc(),
      W = X.G.weapons(X.D, c);
    // буквы при парировании (Basic Set, с. 269): U — неуравновешенное, F — фехтовальное
    const parryTagTip = t =>
      [
        /U/i.test(t || '') ? 'U — неуравновешенное оружие: если в этот ход им уже атаковали, парировать им нельзя (и наоборот)' : '',
        /F/i.test(t || '')
          ? 'F — фехтовальное оружие: лучше отступ при парировании и меньше штраф за повторное парирование (Basic Set, с. 208 и 376)'
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    const best = k => W.filter(w => w[k] != null).reduce((m, w) => Math.max(m, w[k]), -Infinity);
    // расклад защит: уклонение — от базовой скорости, нагрузки и черт; парирование — лучшее оружие и его расклад
    const why = k => ((c.B && c.B.why && c.B.why[k]) || []).map(([n, v]) => `${n} ${v > 0 ? '+' : ''}${v}`),
      dodgeWhy = [
        `базовая скорость ${Math.floor(c.bs)} + 3`,
        c.enc ? `нагрузка −${c.enc}` : '',
        ...why('dodge'),
        c.db ? `щит +${c.db}` : '',
      ]
        .filter(Boolean)
        .join('; '),
      bp = W.filter(w => w.parry != null).sort((p, q) => q.parry - p.parry)[0],
      parryWhy = bp ? `${X.G.ruName(X.S, 'e', { name: bp.item }) || bp.item}: ${bp.parryWhy || ''}` : '';
    const mp = X.C && X.C.id ? (G$.ManPick ? G$.ManPick.html : () => '')(X.C.id) : '';
    return HTM`<section class="blk"><h3>Защита и атаки</h3>${mp ? `<label class="f man-row"><small>Текущий маневр</small>${mp}</label>` : ''}<div class="g-def"><div><small>Уклонение</small>${X.R('Уклонение', c.dodge, 'def', '', '', dodgeWhy)}</div>${
      isFinite(best('parry'))
        ? `<div><small>Парирование</small>${X.R('Парирование', best('parry'), 'def', '', '', parryWhy)}</div>`
        : `<div data-tip="Без оружия: против оружия −3, кроме колющих атак и парирования Дзюдо или Каратэ (Basic Set, с. 376)"><small>Парирование без оружия</small>${X.R('Парирование без оружия', X.G.defOf(X.S, X.D).parryU, 'def')}</div>`
    }\
      ${isFinite(best('block')) ? `<div><small>Блок</small>${X.R('Блок', best('block'), 'def')}</div>` : ''}</div>
      \
      ${
        W.length
          ? HTM`<table class="g-sk g-wp"><tr><th>Оружие</th><th>Режим</th><th>Урон</th><th>${''}Досяг./дальн., ${X.G.lName(X.S, X.D)}</th><th>Парир.</th>\
            <th>Навык</th></tr>${W.map(
              w =>
                HTM`<tr class="g-wr"${
                  X.blank
                    ? ''
                    : w.eqi >= 0
                      ? ` data-grec="e|${w.eqi}" data-gatk="${w.wi}"`
                      : w.ti >= 0
                        ? ` data-grec="t|${w.ti}" data-gatk="${w.wi}"`
                        : ''
                }><td class="g-wn">${X.G.iconOf(X.S, 'e', (X.D.equip || [])[w.eqi] || { name: w.item, weapons: [w] })}<span class="g-wnt">${X.G.nameHtml(X.S, 'e', w.item)}${
                  w.bow
                    ? w.bow.own && X.ED()
                      ? ` <label class="small" data-tip="СЛ лука или арбалета задается при покупке; по ней считаются урон и дальность (Basic Set, с. 270)">СЛ ${
                          w.bow.kind === 'bow' ? 'лука' : 'арбалета'
                        } <input type="number" class="g-bst" min="1" max="40" data-gbst="${w.bow.eq}" value="${w.bow.st}" style="width:4em"></label>`
                      : ` <small class="muted" data-tip="Урон и дальность — по СЛ оружия (Basic Set, с. 270)">СЛ ${w.bow.st}</small>`
                    : ''
                }${w.hand ? ' <small class="g-inh" data-tip="Оружие последней атаки">в руках</small>' : ''}${w.note ? `<br><small class="muted">${esc(w.note)}</small>` : ''}</span></td><td class="muted g-wm"${w.usage && X.G.usageRu(w.usage, X.S) !== w.usage ? ` data-tip="${esc(w.usage)}"` : ''}>${esc(X.G.usageRu(w.usage, X.S, X.G.ruName(X.S, 'e', { name: w.item }) || w.item))}</td><td class="g-wd">${
                  X.blank
                    ? ''
                    : `<button type="button" class="roll" data-gdmg="${esc(w.damage)}" data-gdt="${esc(w.item)}">${esc(X.G.dmgRu(w.damage))}</button>`
                }\
                  </td>\
                  <td class="muted g-wg" data-l="${w.ranged ? 'Дальн.' : 'Досяг.'}">${esc(
                    X.G.rangeF(X.S, X.D, w.ranged ? w.range : w.reach, w.ranged)
                      .replace(/^x(?=\d)|(\/)x(?=\d)/g, '$1×')
                      .replace(/(\d)\.(\d)/g, '$1,$2')
                  )}</td><td class="g-wpa${w.parryWhy ? ' g-why' : ''}" data-l="Парир."${
                    w.parryWhy || parryTagTip(w.parryTag)
                      ? ` data-tip="${esc([w.parryWhy ? 'Парирование ' + w.parry + ': ' + w.parryWhy : '', parryTagTip(w.parryTag)].filter(Boolean).join('\n'))}"`
                      : ''
                  }>${w.parry ?? ''}${esc(w.parryTag || '')}</td><td class="g-ws">${
                    w.skill == null
                      ? '—'
                      : (X.rofOf(w) > 1
                          ? `<input type="number" class="qw-shots" data-shots="1" min="1" max="${X.rofOf(w)}" value="1" data-tip="Выстрелов (скорострельность ${X.rofOf(w)})" aria-label="Выстрелов">`
                          : '') +
                        X.R(
                          w.item + ': ' + (w.skillName || 'атака'),
                          w.skill,
                          w.ranged ? 'ratk' : 'atk',
                          'dx',
                          w.damage,
                          '',
                          // стрельба: скорострельность, отдача, оружие — для очереди и расхода патронов
                          w.ranged
                            ? {
                                ranged: 1,
                                rof: X.rofOf(w),
                                rcl: Number(String(w.rcl || w.recoil || 1).match(/\d+/)) || 1,
                                item: w.item,
                                wpn: w.item,
                                ...(w.gunSk ? { gun: 1 } : {}),
                              }
                            : { wpn: w.item }
                        )
                  }\
                  </td>\
                  </tr>` + X.ammoRow(w)
            ).join('')}\
            </table>`
          : ''
      }\
      ${X.drTiles()}\
      ${X.ammoBox()}</section>`;
  };
  return { blkDefense };
}
export { makeGDefense };
