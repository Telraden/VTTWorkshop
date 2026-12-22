import { HTM, $, Basket, esc, icon, rollAny } from './util.js';
import { PF2 } from './engine-pf2.js';
import { Modal } from './modal.js';
import { SysUi } from './sys-ui.js';
// Окно броска PF2e: модификаторы с переключателями, свой модификатор с типом, удача и неудача, СЛ; кнопка «Урон крита» в итоге удара.
// До 22.12.2026 жило в движке engine-pf2.js: движок окон не открывает (аудит 8, С3). Ленивый модуль: SysUi.get('pf2e').rollDialog.
// VTT Workshop © Sardor Isakhodjaev
const { sg, total } = PF2;
// ---------- окно броска: модификаторы с переключателями, свой модификатор с типом, удача/неудача, КС ----------
function rollDialog(title, mods, opt = {}) {
  // постоянные эффекты по тегам (корзина модификаторов): подходящие к броску входят в окно как модификаторы без типа
  const fx = opt.tags ? Basket.fx(opt.tags).list.map(x => ({ label: 'Эффект: ' + x.name, type: 'untyped', v: Number(x.v) || 0 })) : [];
  const st = {
    mods: [...mods, ...fx].map(m => ({ ...m, on: m.on !== false })),
    adv: 0,
    dc: opt.dc ?? '',
    ex: { v: '', type: 'circumstance' },
  };
  const box = Modal.open(`<h2>${esc(title)}</h2><div class="pr-d"></div>`);
  const draw = () => {
    const t = total(st.mods);
    $('.pr-d', box).innerHTML = HTM`<table class="g-sk pr-m"><tr><th>Модификатор</th><th>Тип</th><th></th><th></th></tr>${st.mods
      .map(
        (m, i) =>
          HTM`<tr class="${m.applied ? '' : 'off'}"><td>${esc(m.label)}</td><td class="muted">${
            {
              attribute: 'характеристика',
              proficiency: 'мастерство',
              item: 'предмет',
              status: 'статус',
              circumstance: 'обстоятельство',
              untyped: 'без типа',
            }[m.type] || m.type
          }</td>\
            <td>${sg(m.v)}</td><td><label class="chk"><input type="checkbox" data-prm="${i}"${m.on ? ' checked' : ''}><span>\
            </span></label></td></tr>`
      )
      .join('')}\
      </table>
    \
      <p class="muted small">Бонусы и штрафы одного типа не складываются: берется лучший бонус и худший штраф. Неучтенные показаны бледнее.</p>
    <div class="row gap">\
      <input type="number" data-prx="v" placeholder="±" style="width:5rem" value="${st.ex.v}"><select data-prx="type">${[
        'circumstance',
        'status',
        'item',
        'untyped',
      ]
        .map(
          k =>
            `<option value="${k}"${st.ex.type === k ? ' selected' : ''}>${
              { circumstance: 'обстоятельство', status: 'статус', item: 'предмет', untyped: 'без типа' }[k]
            }</option>`
        )
        .join('')}\
      </select>\
      <button type="button" class="btn ghost sm" data-pradd="1">${icon('plus')}Добавить</button></div>
    <div class="row gap">${[
      [1, 'Удача (лучший из двух)'],
      [0, 'Обычный'],
      [-1, 'Неудача (худший из двух)'],
    ]
      .map(
        ([k, n]) =>
          HTM`<label class="chk"><input type="radio" name="pradv" data-pradv="${k}"${st.adv === k ? ' checked' : ''}><span>${n}</span>\
            </label>`
      )
      .join('')}\
      </div>
    \
      <div class="row gap">\
      <label class="f">КС (необязательно)<input type="number" data-prdc="1" value="${st.dc}" style="width:6rem"></label>\
      <span class="sp"></span><button type="button" class="btn" data-prgo="1">${icon('dice')}Бросить d20 ${sg(t)}</button>\
      </div>`;
  };
  box.onchange = e => {
    const t = e.target;
    if (t.dataset.prm) {
      st.mods[t.dataset.prm].on = t.checked;
      return draw();
    }
    if (t.dataset.pradv) {
      st.adv = Number(t.dataset.pradv);
      return draw();
    }
    if (t.dataset.prdc) st.dc = t.value;
    if (t.dataset.prx) st.ex[t.dataset.prx] = t.value;
  };
  box.oninput = e => {
    const t = e.target;
    if (t.dataset.prdc) st.dc = t.value;
    if (t.dataset.prx) st.ex[t.dataset.prx] = t.value;
  };
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pradd) {
      const v = Number(st.ex.v);
      if (v) st.mods.push({ label: 'Свой', type: st.ex.type, v, on: true });
      st.ex.v = '';
      return draw();
    }
    if (b.dataset.prgo) {
      const t = total(st.mods);
      Modal.close();
      rollAny({
        kind: 'd20',
        title,
        mod: t,
        adv: st.adv,
        dc: st.dc === '' ? undefined : Number(st.dc),
        system: 'pf2',
        ...(opt.dmg ? { dmg: opt.dmg, dmgTitle: opt.dmgTitle } : {}),
        detail: st.mods
          .filter(m => m.applied && m.v)
          .map(m => `${m.label} ${sg(m.v)}`)
          .join(', '),
      });
      if (opt.crit) critBtn(opt);
    }
  };
  draw();
}
// кнопка «Урон крита» в итоге удара: при «Критическом успехе» вместо обычного урона; без КС — рядом с обычным
function critBtn(opt) {
  const box = $('#dTotal');
  if (!box) return;
  const v = ($('.verdict', box) || {}).textContent || '',
    crit = /^[^А-Яа-яЁё]*Критический успех/.test(v),
    fail = /провал/i.test(v);
  if (fail || (v && !crit)) return;
  if (crit) box.querySelectorAll('[data-rolldmg]').forEach(x => x.remove());
  box.insertAdjacentHTML(
    'beforeend',
    HTM`<button type="button" class="btn ghost sm" data-p2dmg="${esc(opt.crit)}" data-p2dmgt="${esc('Критический урон: ' + (opt.dmgTitle || ''))}" \
      data-tip="${esc(opt.critNote || '')}">${icon('dice')}Урон крита ${esc(opt.crit)}</button>`
  );
}
SysUi.register('pf2e', { rollDialog });
export { rollDialog };
