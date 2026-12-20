import { HTM, esc, icon, sign, toast } from './util.js';
import { Rules } from './rules.js';
import { CL, CLN, QE, QT, TERR, ADT, ST, ADM, LINES } from './mass-data.js';
import {
  M,
  save,
  fmt,
  money,
  bArmy,
  sum,
  share,
  revoltTarget,
  basics,
  stratMod,
  costMul,
  raiseMul,
  upkeepMul,
  canHover,
  isWaterU,
  unitTS,
  bArmy0,
} from './mass-calc.js';
import { detach, prisoners } from './mass-battle.js';
import { moveHTML } from './mass-move.js';
import { MassCmd } from './mass-cmd.js';
// Массовый бой (GURPS Mass Combat): разметка экрана — армии, элементы и особенности, тыл и содержание, передвижение,
// стороны боя, оружие массового поражения, пленные. Страницы («с. N») — по копии книги пользователя (перевод AntiFriz).
// VTT Workshop © Sardor Isakhodjaev

const chk = (A, i, u, k, t, title = '') =>
  `<label class="chk small"${title ? ` data-tip="${esc(title)}"` : ''}><input type="checkbox" data-mf="${A.id}|${i}|${k}"${(u.f || {})[k] ? ' checked' : ''}><span>${t}</span></label>`;
// редкие особенности (с. 10–14, 34): под «Еще»
function moreFx(A, u, i) {
  const f = u.f || {},
    sel = (k, t, opts, title) =>
      HTM`<label class="f small" data-tip="${esc(title)}">${t}<select data-mfs="${A.id}|${i}|${k}"><option value="">нет</option>${opts
        .map(([v, n]) => `<option value="${v}"${f[k] === v ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></label>`,
    on = ['imp', 'fan', 'disl', 'hover', 'flag', 'mil', 'merc'].filter(k => f[k]).length + (u.late5 ? 1 : 0);
  return HTM`<details class="ms-fx"><summary>Еще${on ? ' · ' + on : ''}</summary>\
    ${chk(A, i, u, 'imp', 'несдержанные', 'При 10% и больше: +1 в первом раунде к Атаке, Тотальной атаке и Рейду; при другой стратегии бросок Лидерства −1 за каждые 10%, провал −2 (с. 12)')}\
    ${chk(A, i, u, 'fan', 'фанатики', 'Считаются несдержанными; при 10% и больше Полное отступление и Переговоры — после броска Лидерства −1 за каждые 10%. Надбавка за Хороших и Элитных солдат к созданию вдвое меньше (с. 11, 16)')}\
    ${chk(A, i, u, 'disl', 'нелояльные', 'Больше 10% СО войска — перед боем проверка мятежа: 3d против (процент СО / 10) + 2 (с. 10–11). Цену назначает ведущий')}\
    ${canHover(u) ? chk(A, i, u, 'hover', 'ховеркрафт', 'ТУ7+, прибрежная или моторизованная мобильность: ходит как тот и другой, болото и пустыня для него как равнина; цена +80% (с. 12)') : ''}\
    ${isWaterU(u) ? chk(A, i, u, 'flag', 'флагман', 'Корабль командующего: элемент УВ в водном бою и при десанте; один на войско (с. 11)') : ''}\
    ${u.t5 ? `<label class="chk small" data-tip="Вариант конца ТУ5: половина СО (с. 34)"><input type="checkbox" data-mf="${A.id}|${i}|late5"${u.late5 ? ' checked' : ''}><span>конец ТУ5 (СО ½)</span></label>` : ''}\
    ${sel(
      'mil',
      'Ополчение',
      [
        ['near', 'у дома: содержание 0'],
        ['far', 'дальше 2 дней пути: ½'],
      ],
      'Создание — как у обычного элемента (ведущий может простить). Бесплатно до двух месяцев в году в двух днях пути от дома, дальше — половина содержания; потом уходят домой или становятся наемниками (с. 12)'
    )}\
    ${sel(
      'merc',
      'Наемники',
      [
        ['short', 'плата ×1,5'],
        ['long', 'контракт на год: ×1,25'],
      ],
      'Создание оплачено не тобой — $0; плата — 1,5 содержания такого же элемента, при контракте на год и дольше — 1,25 (с. 13)'
    )}\
    </details>`;
}
const unitRow = (A, u, i) =>
  HTM`<tr><td>${
    u.own
      ? HTM`<input data-mu="${A.id}|${i}|n" value="${esc(u.n)}" data-tip="Название" aria-label="Название"><input data-mu="${A.id}|${i}|ts" type="number" step="0.5" value="${u.ts}" style="width:5rem" \
        data-tip="СО одного элемента" aria-label="СО одного элемента">\
        <input data-mu="${A.id}|${i}|clsTxt" value="${esc((u.cls || []).join(', '))}" placeholder="Классы: Кав, Стр…" data-tip="Воз, Брн, Арт, УВ, Кав, Стр, Инж, \
        Вод, Разв" aria-label="Воз, Брн, Арт, УВ, Кав, Стр, Инж, \
        Вод, Разв">\
        <label class="chk small"><input type="checkbox" data-mf="${A.id}|${i}|supf"${u.sup ? ' checked' : ''}><span>поддержка (СО в скобках)</span>\
        </label>`
      : `<b>${esc(u.n)}</b>`
  }\
    <br>\
    <small class="muted">${[
      ...(u.cls || []).map(c => CLN[c] || c),
      ...(u.neu || []).map(c => 'против: ' + (CLN[c] || c)),
      u.tr ? 'транспорт ' + u.tr : '',
      u.sup ? 'поддержка' : '',
      u.mob === '0' ? 'перевозится' : u.mob,
    ]
      .filter(Boolean)
      .join(' · ')}</small>\
    </td>
  <td><input type="number" min="0" data-mu="${A.id}|${i}|qty" value="${u.qty}" style="width:4.5rem"></td>
  <td>\
    <input type="number" min="0" max="12" data-mu="${A.id}|${i}|tlNow" value="${u.tlNow ?? u.tl}" style="width:4rem" data-tip="ТУ войска. У отмеченных элементов \
    СО удваивается за каждый ТУ после появления (ТУ ${u.tl})" aria-label="ТУ войска. У отмеченных элементов \
    СО удваивается за каждый ТУ после появления (ТУ ${u.tl})"${u.dbl ? '' : ' disabled'}>\
    </td>
  <td><select data-mu="${A.id}|${i}|qe">${Object.entries(QE)
    .map(([k, v]) => `<option value="${k}"${(u.qe || 'basic') === k ? ' selected' : ''}>${v[0]}</option>`)
    .join('')}</select>\
    </td>
  <td><select data-mu="${A.id}|${i}|qt">${Object.entries(QT)
    .map(([k, v]) => `<option value="${k}"${(u.qt || 'avg') === k ? ' selected' : ''}>${v[0]}</option>`)
    .join('')}</select>\
    </td>
  <td>${chk(A, i, u, 'night', 'ночные')}${chk(A, i, u, 'amph', 'десант', 'Водный или воздушный десант')}\
    ${chk(A, i, u, 'herm', 'герметичный', 'Герметичный: защищен от химического оружия, при ядерном ударе теряет 40%')}${chk(A, i, u, 'allw', 'всепогодные')}\
    ${chk(A, i, u, 'nightc', 'ночные существа', 'Ночные существа: ночь для них как день, а день как ночь; вместе с «ночными» — без штрафа в любое время (с. 14)')}\
    ${chk(A, i, u, 'super', 'суперсолдаты', 'Суперсолдаты: базовая СО ×2, цена +200% (с. 14)')}<select data-mft="${A.id}|${i}" data-tip="Приспособлены к ландшафту: СО ×2 в нем, создание +20%, содержание без надбавки (с. 14)" aria-label="Приспособлены к ландшафту: СО ×2 в нем, создание +20%, содержание без надбавки (с. 14)">\
    <option value="">ландшафт —</option>${ADT.map(t => `<option${(u.f || {}).terr === t ? ' selected' : ''}>${t}</option>`).join('')}</select>${moreFx(A, u, i)}\
    </td>
  <td><input type="number" step="0.5" data-mu="${A.id}|${i}|tsOwn" value="${u.tsOwn ?? ''}" placeholder="${fmt(unitTS(u, null))}" style="width:5rem" \
    data-tip="Своя СО одного элемента вместо расчетной" aria-label="Своя СО одного элемента вместо расчетной">\
    </td>
  <td><b>${fmt(unitTS(u, null) * (Number(u.qty) || 0))}</b></td><td><button type="button" class="x" data-mudis="${A.id}|${i}" data-tip="Распустить (с. 20)" aria-label="Распустить (с. 20)">${icon('minus')}</button>\
    <button type="button" class="x" data-mudel="${A.id}|${i}" data-tip="Убрать" aria-label="Убрать">×</button>\
    </td></tr>`;
export function armyHTML(A) {
  const s = sum(A, null),
    groups = [...new Set(M.EL.map(e => e.g))];
  return HTM`<section class="blk"><div class="row gap between"><input class="ms-n" data-ma="${A.id}|name" value="${esc(A.name)}">\
    <span class="row gap"><label class="f">Стратегия командира<input type="number" data-ma="${A.id}|skill" value="${A.skill}" style="width:5rem">\
    </label><label class="f" data-tip="Лидерство командира: броски за несдержанных и фанатиков (с. 11–12). Без числа — как Стратегия">Лидерство<input type="number" data-ma="${A.id}|lead" \
    value="${A.lead ?? ''}" placeholder="${A.skill}" style="width:5rem"></label><button type="button" class="btn ghost sm" data-madup="${A.id}">Копировать</button><button \
    type="button" class="btn danger sm" data-madel="${A.id}">Удалить</button>\
    </span></div>
    ${MassCmd.html(A, esc)}
    ${
      A.units.length
        ? HTM`<div class="ms-tw"><table class="g-sk ms-t"><tr><th>Элемент</th><th data-tip="Количество" aria-label="Количество">Кол.</th><th data-tip="Технологический уровень" aria-label="Технологический уровень">ТУ</th><th>Снаряжение</th><th>Солдаты</th>\
          <th data-tip="Десант, всепогодные, ночные, герметичные, приспособленные: +20% к цене; суперсолдаты +200%, ховеркрафт +80% (с. 69)">Особенности</th><th>Своя СО</th><th data-tip="Сила отряда (Troop Strength)" aria-label="Сила отряда (Troop Strength)">СО</th><th></th></tr>${A.units.map((u, i) => unitRow(A, u, i)).join('')}</table>\
          </div>`
        : '<p class="muted">Элементов нет. Добавь из списка ниже.</p>'
    }\
    <div class="row gap">\
    <select data-maadd="${A.id}"><option value="">+ элемент из книги…</option>${groups
      .map(
        g =>
          HTM`<optgroup label="${esc(g)}">${M.EL.filter(e => e.g === g)
            .map(e => `<option value="${M.EL.indexOf(e)}">${esc(e.n)} — СО ${e.sup ? '(' + e.ts + ')' : e.ts}, ТУ${e.tl}</option>`)
            .join('')}\
            </optgroup>`
      )
      .join('')}\
    </select>\
    <button type="button" class="btn ghost sm" data-maown="${A.id}">+ свой элемент</button></div>
    <p><b>Элементов: ${s.n} · СО ${fmt(s.ts)}</b> <span class="muted">· ${
      Object.entries(s.cls)
        .map(([c, v]) => `${CLN[c] || c} ${fmt(v)}`)
        .join(' · ') || 'без особых классов'
    }${
      Object.keys(s.neu).length
        ? ' · нейтрализует: ' +
          Object.entries(s.neu)
            .map(([c, v]) => `${CLN[c] || c} ${fmt(v)}`)
            .join(', ')
        : ''
    }</span>\
    <br><small class="muted">Создание $${money(s.raise)}${
      s.days ? ` (не меньше ${fmt(Math.ceil(s.days))} дн.; за двойную цену — 75% срока, за четверную — 50%)` : ''
    } · содержание $${money(s.maint)} в месяц${A.disb ? ` · компенсация за роспуск $${money(A.disb)}` : ''}</small></p>
    ${
      A.units.length
        ? `<div class="row gap"><button type="button" class="btn ghost sm" data-madet="${A.id}">Выделить отряд</button></div>${logiHTML(A)}${moveHTML(A, logi(A).L.sk)}`
        : ''
    }\
    </section>`;
}
function sideHTML(k, A, bs, B) {
  const s = B.side[k],
    sm = stratMod(k, s.st, bs[k].sup, B),
    S = bs['s' + k],
    imp = share(S, 'imp'),
    fan = share(S, 'fan');
  return HTM`<section class="blk ms-side"><h3>${esc(A ? A.name : '—')}</h3>
    <p class="small">Базовый модификатор: <b>${sign(bs[k].total)}</b> <span class="muted">(относительная \
    СО ${sign(bs[k].rel)}${Object.entries(bs[k].sup)
      .map(([c, v]) => `, превосходство ${CL[c]} ${sign(v)}${c === 'Разв' ? ' (только рейд и разведка)' : ''}`)
      .join('')})</span> \
    · потери ${B.cas[k]}% (${sign(-Math.floor(B.cas[k] / 5))})${B.pbSide === k && B.pb ? ` · БП ${sign(B.pb)}` : ''}${
      (B.surp || '').includes(k) ? ' · <b class="bad">застигнута врасплох</b>' : ''
    }${B.ambush === k && !B.round ? ' · устроила засаду' : ''}${(B.revolt || {})[k] ? ' · <b class="bad">мятеж нелояльных: бонуса защиты нет</b>' : ''}</p>
    ${
      imp >= 10 || fan >= 10
        ? `<p class="small muted">${imp >= 10 ? `Несдержанных ${Math.round(imp)}%: +1 в первом раунде к Атаке, Тотальной атаке или Рейду, иначе бросок Лидерства −${Math.floor(imp / 10 + 1e-9)}. ` : ''}${
            fan >= 10
              ? `Фанатиков ${Math.round(fan)}%: Полное отступление и Переговоры — после броска Лидерства −${Math.floor(fan / 10 + 1e-9)}.`
              : ''
          }</p>`
        : ''
    }\
    <label class="f">Стратегия<select \
    data-ms="${k}|st">${Object.entries({
      attack: 'Атака',
      defense: 'Защита',
      retreat: 'Отступление',
      raid: 'Рейды и перестрелки',
    })
      .map(
        ([c, n]) =>
          HTM`<optgroup label="${n}">${Object.entries(ST)
            .filter(([, v]) => v[1] === c)
            .map(([id, v]) => `<option value="${id}"${s.st === id ? ' selected' : ''}>${v[0]} (${sign(v[2])})</option>`)
            .join('')}\
            </optgroup>`
      )
      .join('')}\
    </select>\
    </label>
    <p class="small muted">${ST[s.st][3]}. Модификатор сейчас: ${sign(sm)}.</p>
    <div class="row gap ms-f">\
    <label class="f">Риск −3…+3<input type="number" min="-3" max="3" data-ms="${k}|risk" value="${s.risk}"></label>\
    <label class="f">Действия героев<input type="number" data-ms="${k}|hero" value="${s.hero}" data-tip="Бросок Героизма 3d против 5 + риск героя, +1 за навык 15+ или полезную способность, \
    +1 если командует элементом, +1 с Фанатичным или Несдержанным элементом, −1 с элементом поддержки или в тылу (с. 49). Успех +1 (+2 при критическом), \
    критический провал −1" aria-label="Бросок Героизма 3d против 5 + риск героя, +1 за навык 15+ или полезную способность, \
    +1 если командует элементом, +1 с Фанатичным или Несдержанным элементом, −1 с элементом поддержки или в тылу (с. 49). Успех +1 (+2 при критическом), \
    критический провал −1">\
    </label><label class="f">Бонус защиты<input type="number" min="0" data-ms="${k}|db" value="${s.db}" data-tip="Действует только при защитной стратегии. В \
    спланированном бою — у стороны с инициативой, во встречном — только у укрепленного лагеря. Обычно +1 на равнине или 1d/2 (вверх) в другой местности; еще +1 \
    в холмах, +2 в горах и застроенных районах (с. 48)" aria-label="Действует только при защитной стратегии. В \
    спланированном бою — у стороны с инициативой, во встречном — только у укрепленного лагеря. Обычно +1 на равнине или 1d/2 (вверх) в другой местности; еще +1 \
    в холмах, +2 в горах и застроенных районах (с. 48)">\
    </label><label class="f">Особое −3…+3<input type="number" min="-3" max="3" data-ms="${k}|spec" value="${s.spec}">\
    </label></div>
    ${
      s.st === 'raid'
        ? HTM`<label class="chk small"><input type="checkbox" data-msr="${k}"${s.rear ? ' checked' : ''}><span>Рейд по тылам: при победе потери идут тылу врага</span>\
          </label>`
        : ''
    }\
    ${(B.rear || {})[k] ? `<p class="small bad">Потери тыла: ${B.rear[k]}%</p>` : ''}
    <label class="f">Раздел командования (три враждебные стороны), штраф 0…4<input type="number" min="0" max="4" data-ms="${k}|split" value="${Math.abs(Number(s.split) || 0)}" \
    data-tip="Командир, ведущий два сражения сразу, делит штраф −4 между ними: 0 и −4, −1 и −3 или −2 и −2" aria-label="Командир, ведущий два сражения сразу, делит штраф −4 между ними: 0 и −4, −1 и −3 или −2 и −2">\
    </label>${B.chem && B.chem[k] ? '<p class="small bad">Войска в защитных костюмах: −2 к Стратегии.</p>' : ''}${
      A && A.allied
        ? HTM`<p class="small muted">Союзники как одна армия: Стратегия ${A.skill} (среднее, вниз, −1). При разных стратегиях действует стратегия большей армии — «${esc(A.big)}\
          ».</p>`
        : ''
    }\
    <label class="chk small">\
    <input type="checkbox" data-msd="${k}"${s.desp ? ' checked' : ''}><span>Отчаянная стратегия (+4, свои потери +10%; доступна при потерях на 25% больше, \
    чем у врага; не с Взвешенными стратегиями и Перестрелкой)</span>\
    </label></section>`;
}
export function detachDialog(A) {
  const box = Rules.modal(
    HTM`<h2>Выделить отряд из «${esc(A.name)}»</h2>
    <p class="small muted">Отряд станет отдельной армией: так силы делят между двумя сражениями или выделяют команду персонажа.</p>
      <div class="row gap">\
      <label class="f">Доля от каждого элемента, %<input type="number" min="1" max="99" id="mdPct" value="50"></label>\
      <button type="button" class="btn" id="mdGoP">Выделить долю</button></div>
    <h3>Или поштучно</h3><table class="g-sk">${A.units
      .map(
        (u, i) =>
          HTM`<tr><td>${esc(u.n)}</td><td class="muted">из ${u.qty}</td><td><input type="number" min="0" max="${u.qty}" data-mdq="${i}" value="0" style="width:5rem">\
            </td></tr>`
      )
      .join('')}\
      </table>
      <div class="row gap">\
      <button type="button" class="btn" id="mdGoQ">Выделить выбранное</button></div>`
  );
  const fin = N => {
    if (!N) return toast('Нечего выделять', 'bad');
    const all = sum(A, null).n + sum(N, null).n;
    (box.closest('#mdl') || box).remove();
    save();
    M.draw();
    toast(`Создана армия «${N.name}»: ${sum(N, null).n} из ${all} элементов (${all ? Math.round((sum(N, null).n / all) * 100) : 0}%)`);
  };
  box.querySelector('#mdGoP').onclick = () => fin(detach(A, Math.max(1, Math.min(99, Number(box.querySelector('#mdPct').value) || 0))));
  box.querySelector('#mdGoQ').onclick = () =>
    fin(
      detach(
        A,
        0,
        [...box.querySelectorAll('[data-mdq]')].map(x => x.value)
      )
    );
}
// роспуск элемента (с. 20): организованно на своей территории, после двух месяцев демобилизации — компенсация 20% цены
// создания (ее же можно зачесть скидкой 20% на новый элемент взамен); во время кампании на чужой или спорной земле — ничего
export const disbandPay = (u, n, home) => (home ? 0.2 * (u.raise || 0) * costMul(u, 2) * raiseMul(u) * n : 0);
export function disbandDialog(A, i) {
  const u = A.units[i],
    q = Math.max(0, Number(u.qty) || 0);
  const box = Rules.modal(
    HTM`<h2>Распустить «${esc(u.n)}»</h2>
    <p class="small muted">По книге (с. 20): если элемент организованно распускают на своей территории и он два месяца и больше \
      демобилизуется там, где снаряжение и людей можно продать или пристроить, владелец возвращает 20% цены создания. Ту же скидку 20% можно взять на новый \
      элемент взамен («преобразование»). Распущенный во время кампании на чужой или спорной земле ничего не возвращает: снаряжение брошено, люди разбежались.</p>
    <div class="row gap ms-f"><label class="f">Сколько распустить<input type="number" min="1" max="${q}" id="mdsN" value="${q}" style="width:5rem"></label>\
      <label class="f">Где<select id="mdsW"><option value="home">на своей территории, 2+ месяца: компенсация 20%</option>\
      <option value="away">в кампании на чужой или спорной земле: без компенсации</option></select></label></div>
    <p class="small" id="mdsOut"></p><div class="row gap"><button type="button" class="btn" id="mdsGo">Распустить</button></div>`
  );
  const n = () => Math.max(0, Math.min(q, Math.floor(Number(box.querySelector('#mdsN').value) || 0))),
    home = () => box.querySelector('#mdsW').value === 'home',
    out = () => (box.querySelector('#mdsOut').textContent = `Компенсация: $${money(disbandPay(u, n(), home()))}.`);
  box.querySelector('#mdsN').oninput = out;
  box.querySelector('#mdsW').onchange = out;
  out();
  box.querySelector('#mdsGo').onclick = () => {
    const k = n();
    if (!k) return toast('Нечего распускать', 'bad');
    const pay = disbandPay(u, k, home());
    u.qty = q - k;
    if (!u.qty) A.units.splice(i, 1);
    A.disb = (Number(A.disb) || 0) + pay;
    (box.closest('#mdl') || box).remove();
    save();
    M.draw();
    toast(`Распущено «${u.n}»: ${k}. Компенсация $${money(pay)}`);
  };
}
// ---------- тыл и содержание (с. 17–20) ----------
export function logi(A) {
  const L = (A.logi = A.logi || { line: 'land', terr: 1, adapted: false, season: false, adm: 's0', sk: 12, repl: 0 }),
    s = sum({ ...A, ready: 'full' }, null),
    old = A.units.length > 0 && A.units.every(u => (Number(u.tlNow) || u.tl) <= 5),
    // плохая местность (с. 19): ×2, леса ×1,5 — только для наземных элементов; приспособленные −0,5
    tm = Math.max(1, (Number(L.terr) || 1) - (L.adapted ? 0.5 : 0)),
    rd = A.ready === 'low' || A.ready === 'none' ? (A.ready === 'none' ? 0 : 0.5) : 1,
    isAir = u => /МВ|СВ/.test(u.mob || ''),
    isWater = u => /Море|Побережье/.test(u.mob || '') && !/Пешком|Кон|Мех|Мотор/.test(u.mob || ''),
    // сезон кампаний (с. 20): наземным и воздушным элементам ТУ0–5 и их тылу содержание вдвое дешевле; водным — нет
    need = A.units.reduce((n, u) => {
      const q = Math.max(0, Number(u.qty) || 0),
        m = (u.maint || 0) * costMul(u, 3) * upkeepMul(u) * q,
        ground = !isAir(u) && !isWater(u),
        ss = L.season && (Number(u.tlNow) || u.tl) <= 5 && !isWater(u) ? 0.5 : 1;
      return n + m * (ground ? tm : 1) * ss;
    }, 0),
    lsf = need / 1000,
    // СТО: создание $5К × СТО, водные ×2, воздушные ×4; содержание — 10% от создания (с. 18)
    mult = { land: [1, 0, 0], water: [0, 2, 0], landwater: [1, 2, 0], air: [0, 0, 4] }[L.line] || [1, 0, 0],
    lsRaise = 5000 * lsf * (mult[0] + mult[1] + mult[2]),
    sl = L.season && old ? 0.5 : 1,
    lsMaint = 0.1 * 5000 * lsf * (mult[0] * sl + mult[1] + mult[2] * sl),
    adm = (ADM.find(x => x[0] === L.adm) || ADM[2])[2],
    troops = need * rd,
    repl = (s.raise * (Number(L.repl) || 0)) / 100,
    // суперлечение (с. 20): бесплатный бюджет только на восстановление потерь, сверх содержания
    heal = Math.min(repl, Math.max(0, Number(L.heal) || 0)),
    total = (lsMaint + troops) * (1 + adm / 100);
  return { L, s, need, lsf, lsRaise, lsMaint, adm, troops, repl, heal, total, old, tm };
}
function logiHTML(A) {
  const g = logi(A),
    L = g.L;
  return HTM`<details class="ms-logi"${A.logiOpen ? ' open' : ''} data-mlopen="${A.id}"><summary>Тыл и содержание · в месяц $${money(g.total)}${
    A.ready && A.ready !== 'full' ? ' · боеготовность снижена, СО вдвое меньше' : ''
  }\
    </summary>
    <div class="row gap ms-f">\
    <label class="f">Линия снабжения<select data-ml="${A.id}|line">${Object.entries(LINES)
      .map(([k, n]) => `<option value="${k}"${L.line === k ? ' selected' : ''}>${n}</option>`)
      .join('')}</select>\
    </label>
    <label class="f">Местность месяца<select data-ml="${A.id}|terr"><option value="1"${Number(L.terr) === 1 ? ' selected' : ''}>обычная ×1</option>\
    <option value="1.5"${Number(L.terr) === 1.5 ? ' selected' : ''}>леса ×1,5</option><option value="2"${Number(L.terr) === 2 ? ' selected' : ''}>арктика, \
    пустыня, джунгли, горы, болота ×2</option>\
    </select></label>
    <label class="chk small"><input type="checkbox" data-mlc="${A.id}|adapted"${L.adapted ? ' checked' : ''}>\
    <span>Приспособленные (множитель −0,5)</span></label>
    <label class="chk small"><input type="checkbox" data-mlc="${A.id}|season"${L.season ? ' checked' : ''}\
    >\
    <span>Сезон кампаний (ТУ0–5: содержание вдвое меньше)</span></label></div>
    <div class="row gap ms-f"><label class="f">Боеготовность<select data-ma="${A.id}|ready">\
    <option value="full"${!A.ready || A.ready === 'full' ? ' selected' : ''}>полная</option><option value="low"${A.ready === 'low' ? ' selected' : ''}>низкая: \
    половина содержания, СО вдвое меньше</option>\
    <option value="none"${A.ready === 'none' ? ' selected' : ''}>нулевая: без снабжения, СО вдвое меньше и 5% потерь</option>\
    <option value="rec"${A.ready === 'rec' ? ' selected' : ''}>восстановление: месяц после полного снабжения СО вдвое меньше</option>\
    </select></label>
    <label class="f">Администрация квартирмейстера<input type="number" data-ml="${A.id}|sk" value="${L.sk}" style="width:5rem">\
    </label><button type="button" class="btn ghost sm" data-mladm="${A.id}">Бросок</button>
    <label class="f">Итог броска<select data-ml="${A.id}|adm">${ADM.map(
      x => `<option value="${x[0]}"${L.adm === x[0] ? ' selected' : ''}>${x[1]} (${x[2] > 0 ? '+' : ''}${x[2]}%)</option>`
    ).join('')}\
    </select>\
    </label>
    <label class="f">Пополнение, % войска<input type="number" min="0" max="100" data-ml="${A.id}|repl" value="${L.repl || 0}" style="width:5rem">\
    </label><label class="f" data-tip="Магия, суперетехнологии, нанотехнологии: бесплатный бюджет только на восстановление потерь. Пример книги: \
    клирик-целитель — $10К в день, $300К в месяц (с. 20)">Суперлечение, $ в месяц<input type="number" min="0" step="1000" data-ml="${A.id}|heal" value="${L.heal || 0}" \
    style="width:7rem"></label>${A.ready === 'none' ? `<button type="button" class="btn ghost sm" data-mlloss="${A.id}">Применить 5% потерь</button>` : ''}</div>
    <table class="g-sk">\
    <tr><td>Содержание боевых сил${g.tm !== 1 ? ` (местность ×${fmt(g.tm)})` : ''}${L.season && g.old ? ' (сезон ×0,5)' : ''}</td>\
    <td>$${money(g.need)}</td></tr>
    <tr><td>Нужна сила тылового обеспечения (СТО)</td><td>${fmt(g.lsf)}${L.line === 'landwater' ? ' наземная и столько же водная' : ''}</td>\
    </tr>
    <tr><td>Создание сил тылового обеспечения ($5К × СТО; вода ×2, воздух ×4)</td><td>$${money(g.lsRaise)}</td>\
    </tr>
    <tr><td>Содержание тыла (10% от создания)</td><td>$${money(g.lsMaint)}</td></tr>
    <tr><td>Выплата боевым силам при выбранной боеготовности</td>\
    <td>$${money(g.troops)}</td></tr>
    <tr><td>Поправка Администрации</td><td>${g.adm > 0 ? '+' : ''}${g.adm}%</td>\
    </tr>
    <tr><td><b>Итого в месяц</b></td><td><b>$${money(g.total)}</b></td></tr>
    ${
      g.repl
        ? HTM`<tr><td>Пополнение ${L.repl}% (доля от цены создания; время — та же доля от времени создания)</td><td>$${money(g.repl)}</td>\
          </tr>${g.heal ? `<tr><td>Из них покрывает суперлечение / доплатить</td><td>$${money(g.heal)} / $${money(g.repl - g.heal)}</td></tr>` : ''}`
        : ''
    }\
    </table>
    <p class="small muted">Сначала оплачивается тыл, остаток идет боевым силам. Сезон кампаний не действует в пустошах. Наемники: плата 1,5 содержания (1,25 \
    при контракте на год); ополчение у дома — бесплатно до двух месяцев в году (с. 12–13).</p>\
    </details>`;
}
function wmdHTML(B, A, E) {
  return HTM`<details class="ms-logi"><summary>Оружие массового поражения</summary><p class="small muted">Применяется вне раунда: потери сразу вычитаются из армий.</p>
    <div class="row gap ms-f">\
    <label class="f">ТУ атакующего<input type="number" id="mwTl" value="7" min="0" max="12" style="width:5rem"></label>
    <button type="button" class="btn \
    ghost sm" data-mwmd="chem|a">Химическая атака по «${esc(A.name)}»</button>\
    <button type="button" class="btn ghost sm" data-mwmd="chem|b">Химическая атака по «${esc(E.name)}»</button>
    <button type="button" class="btn ghost \
    sm" data-mwmd="nuke|a">Ядерный удар по «${esc(A.name)}»</button>\
    <button type="button" class="btn ghost sm" data-mwmd="nuke|b">Ядерный удар по «${esc(E.name)}»</button>
    ${M.db.undoWmd ? '<button type="button" class="btn ghost sm" data-mwundo="1">Отменить последний удар</button>' : ''}\
    ${B.chem ? '<button type="button" class="btn ghost sm" data-mwclr="1">Снять штраф костюмов</button>' : ''}</div>
    <p class="small muted">Отметка «герметичный» ставится у элемента в армии. Боевые наноустройства: как химическое оружие ТУ10+ или как ядерное — на выбор \
    ведущего.</p>\
    </details>`;
}
// пленные и выкуп после боя (с. 59)
function prisHTML(B, bs, nm) {
  const win = /Победа: (.+?) —/.exec(B.over || '');
  if (!win || !B.after) return '';
  const wk = win[1] === nm.a ? 'a' : 'b',
    lk = wk === 'a' ? 'b' : 'a',
    P = (B.pris = B.pris || { n: 0, men: 10 }),
    r = prisoners(B, bs, lk, P.n, P.men);
  return HTM`<details class="ms-logi"${P.open ? ' open' : ''} data-mpopen="1"><summary>Пленные и выкуп${r.men ? ` · ${fmt(r.men)} чел.` : ''}</summary>
    <div class="row gap ms-f"><label class="f">Сдалось элементов (${esc(nm[lk])})<input type="number" min="0" data-mpr="n" value="${P.n}" style="width:5rem"></label>\
    <label class="f">Людей в элементе<input type="number" min="1" data-mpr="men" value="${P.men}" style="width:5rem"></label></div>
    <p class="small">Пленных: <b>${fmt(r.men)}</b> (сдавшиеся × людей в элементе за вычетом потерь ${r.cas}%). Добыча с их снаряжения: еще около $${money(r.loot)} \
    (сдавшийся элемент для добычи считается потерянным целиком).</p>
    <p class="small muted">По книге (с. 59): доход от выкупа и продажи пленных не зависит от цены элемента. Выкуп — сотни или тысячи за рыцаря или дворянина; \
    цены рабов — Basic Set, с. B518. Брошенных на поле раненых находят мародеры: бросок реакции — убить, пройти мимо или выходить.</p></details>`;
}
export function draw() {
  const db = M.db,
    root = M.root,
    B = db.battle,
    A = bArmy(B, 'a'),
    E = bArmy(B, 'b'),
    bs = basics(B),
    opt = sel =>
      `<option value="">— армия —</option>${db.armies.map(a => `<option value="${a.id}"${sel === a.id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}`;
  const dislA = ['a', 'b'].some(k => {
    const X = bArmy0(B, k);
    return X && revoltTarget(sum(X, B, k)) > 0;
  });
  root.classList.add('ms-page');
  root.innerHTML = HTM`<h1>Массовый бой</h1><p class="muted">Бой армий по GURPS Mass Combat. Собери армии, выбери условия и стратегии и бросай раунды: сила, превосходство и потери считаются сами.</p>
    <h2>Армии</h2>${db.armies.map(armyHTML).join('') || '<p class="muted">Армий нет.</p>'}<div class="row gap">\
    <button type="button" class="btn" data-manew="1">${icon('plus')}Новая армия</button></div>
    <h2>Бой</h2><section class="blk">\
    <div class="row gap ms-f"><label class="f">Сторона А<select data-mb="a">${opt(B.a)}</select></label><label class="f">Сторона Б<select data-mb="b">${opt(B.b)}\
    </select>\
    </label><label class="f">Союзник А<select data-mb="a2">${opt(B.a2)}</select></label><label class="f">Союзник Б<select data-mb="b2">${opt(B.b2)}</select>\
    </label><label class="f">Вид боя<select data-mb="kind">${[
      ['field', 'Полевое сражение'],
      ['siege', 'Осада'],
      ['amph', 'Водный десант'],
      ['coast', 'Водный бой у берега'],
      ['ocean', 'Водный бой в океане'],
    ]
      .map(([k, n]) => `<option value="${k}"${(B.kind || 'field') === k ? ' selected' : ''}>${n}</option>`)
      .join('')}</select>\
    </label>${
      ['siege', 'amph'].includes(B.kind)
        ? HTM`<label class="f">${B.kind === 'siege' ? 'В крепости' : 'Обороняет берег'}<select data-mb="besieged"><option value="b"${(B.besieged || 'b') === 'b' ? ' selected' : ''}\
          >сторона \
          Б</option>\
          <option value="a"${B.besieged === 'a' ? ' selected' : ''}>сторона А</option></select></label>`
        : ''
    }\
    <label \
    class="f">Ландшафт<select data-mb="terrain">${TERR.map(t => `<option${B.terrain === t ? ' selected' : ''}>${t}</option>`).join('')}\
    </select>\
    </label></div>
      <div class="row gap ms-f">${[
        ['night', 'Ночь (СО вдвое меньше без «ночных»)'],
        ['weather', 'Плохая погода (воздух и вода вдвое слабее)'],
        ['meet', 'Встречный бой'],
        ['eng', 'Считать инженерное превосходство (лагерь, город, осада)'],
        ['naval', 'Считать превосходство на воде'],
        ['river', 'Переправа через реку, брод или мост (у атакующих наземных без инженеров и десанта СО вдвое меньше)'],
      ]
        .map(
          ([k, n]) => `<label class="chk small"><input type="checkbox" data-mbc="${k}"${B[k] ? ' checked' : ''}><span>${n}</span></label>`
        )
        .join('')}\
    ${[
      [
        'surp',
        'Застигнута врасплох',
        [
          ['a', 'сторона А'],
          ['b', 'сторона Б'],
          ['ab', 'обе'],
        ],
      ],
      [
        'ambush',
        'Засаду устроила',
        [
          ['a', 'сторона А'],
          ['b', 'сторона Б'],
        ],
      ],
    ]
      .map(
        ([f, n, v]) =>
          HTM`<label class="f">${n}<select data-mb="${f}"><option value="">нет</option>${v
            .map(([x, t]) => `<option value="${x}"${(B[f] || '') === x ? ' selected' : ''}>${t}</option>`)
            .join('')}</select></label>`
      )
      .join('')}</div>
      ${
        B.river
          ? `<p class="small muted">Переправа (с. 46): правило действует, когда одна сторона защищается, а другая атакует. Атакующий проводит без штрафа ` +
            `столько элементов, сколько составляет 5 × СО его инженеров — приложение выбирает самые сильные${['a', 'b'].map(k => (bs['s' + k].riverFree ? ` (без штрафа: ${bs['s' + k].riverFree} эл.)` : '')).join('')}. Брод или мост не удержать защитнику, застигнутому врасплох.</p>`
          : ''
      }\
    ${
      B.meet
        ? '<p class="small muted">Встречный бой (с. 50): Взвешенные стратегии недоступны; мобильные силы в первом раунде не выбирают отступление и защиту, ' +
          'кроме Мобильной защиты. Бонус защиты — только у укрепленного лагеря.</p>'
        : ''
    }\
    ${
      B.kind === 'siege'
        ? '<p class="small muted">Осада: бонус защиты крепости впиши у осажденных. Импровизированные укрепления +4 (до +5 с каменными постройками и туннелями); ' +
          'постоянные — ТУ постройки + 4; +1 за холм или остров, +2 за вершину горы; −1, если крепость переполнена. Артиллерия поддержки идет в СО полностью, кавалерийское ' +
          'превосходство не считается, инженерное считается.</p>'
        : ''
    }\
    ${
      B.kind === 'amph'
        ? '<p class="small muted">Десант: бонус защиты обороняющегося обычно +3 для небольшой реки, +4 для крупной реки или пляжа, +5 для скалистого берега; +1 ' +
          'за импровизированную оборону, +2 за постоянные опорные пункты. У высаживающегося СО наземных элементов без отметки «десант» вдвое меньше, а его ' +
          'кавалерия дает превосходство только с отметкой «десант» (с. 61). Флагман считается элементом управления войсками.</p>'
        : ''
    }\
    ${
      ['coast', 'ocean'].includes(B.kind)
        ? '<p class="small muted">Водный бой: считаются элементы с водной или воздушной мобильностью (в океане — только «Море» и скоростные воздушные); наземные ' +
          'с отметкой «десант» — с половиной СО. Превосходство: только воздух, артиллерия, вода и управление войсками (флагман — тоже).</p>'
        : ''
    }\
    ${
      A && E
        ? HTM`<div class="row gap ms-f">${['a', 'b']
            .map(k => {
              const rc = (B.recon || {})[k] || { sk: 12, mod: 0 };
              return HTM`<label class="f">Разведка, ${esc((k === 'a' ? A : E).name)}<input type="number" data-mrc="${k}|sk" value="${rc.sk}" data-tip="Среднее из Анализа разведданных \
                главы разведки и Стратегии командира, округление вниз" aria-label="Среднее из Анализа разведданных \
                главы разведки и Стратегии командира, округление вниз">\
                </label><label class="f">модификаторы<input type="number" data-mrc="${k}|mod" value="${rc.mod}" data-tip="Сумма модификаторов из книги (с. 41–42, 70): \
                полет −1; провал марш-броска −1 или −2; нет безопасности −5; нет разведки −1, вся армия — разведка +2; местные жители ±1 (в лагере ±2); дороги −1 или −3; \
                быстрее врага в 1,5 раза +1; приспособленные к ландшафту +1 (все +4); укрепленный лагерь +3, но победа считается ничьей. Превосходство разведки и в \
                воздухе приложение добавит само" aria-label="Сумма модификаторов из книги (с. 41–42, 70): \
                полет −1; провал марш-броска −1 или −2; нет безопасности −5; нет разведки −1, вся армия — разведка +2; местные жители ±1 (в лагере ±2); дороги −1 или −3; \
                быстрее врага в 1,5 раза +1; приспособленные к ландшафту +1 (все +4); укрепленный лагерь +3, но победа считается ничьей. Превосходство разведки и в \
                воздухе приложение добавит само">\
                </label>`;
            })
            .join('')}\
          <button \
          type="button" class="btn ghost sm" data-mrecon="1">Состязание разведки</button>${
            dislA && !B.round
              ? HTM`<button type="button" class="btn ghost sm" data-mrevolt="1" data-tip="Нелояльных больше 10% СО: перед боем 3d против (процент СО / 10) + 2 (с. 11)">\
                Проверка мятежа${B.revoltDone ? ' (еще раз)' : ''}</button>`
              : ''
          }\
          </div>`
        : ''
    }\
    ${
      A && E
        ? HTM`<p>СО: <b>${esc(A.name)} ${fmt(bs.sa.ts)}</b> против <b>${esc(E.name)} ${fmt(bs.sb.ts)}</b>${
            bs.ratio && isFinite(bs.ratio) ? ` · соотношение ${fmt(bs.ratio)}:1` : ''
          } \
          · раунд ${B.round + 1} · длина раунда: ${(n =>
            n >= 10000 ? '4 часа' : n >= 1000 ? '2 часа' : n >= 100 ? '1 час' : n >= 10 ? '30 минут' : '15 минут')(
            Math.min(bs.sa.n, bs.sb.n)
          )}\
          </p>`
        : '<p class="muted">Выбери две армии.</p>'
    }\
    </section>
    ${
      A && E
        ? HTM`<div class="grid2 ms-sides">${sideHTML('a', A, bs, B)}${sideHTML('b', E, bs, B)}</div>${wmdHTML(B, A, E)}
      <div class="row gap">${B.over ? `<b>${esc(B.over)}</b>` : `<button type="button" class="btn" data-mround="1">${icon('dice')}Бросить раунд</button>`}\
          <button \
          type="button" class="btn ghost" data-mreset="1">Новый бой</button>${
            B.after && !B.pursued && /Победа/.test(B.over || '')
              ? HTM`<button type="button" class="btn ghost" data-mpurs="0">Преследование: бросок 1d</button>\
                <button type="button" class="btn ghost" data-mpurs="1">Преследовать</button><button type="button" class="btn ghost" data-mpurs="4">Остаться на поле</button>`
              : ''
          }\
          ${
            B.over
              ? HTM`<button type="button" class="btn ghost" data-mcamp="chron">В хронику</button><button type="button" class="btn ghost" data-mcamp="loot" data-tip="Добыча победителя ($, Mass Combat с. 59) уходит в казну партии кампании">Трофеи в казну</button>`
              : ''
          }\
          ${B.after ? HTM`<button type="button" class="btn ghost" data-mapply="1">Применить потери к армиям</button>` : ''}\
          </div>${prisHTML(B, bs, { a: A.name, b: E.name })}
          <h3>Журнал боя</h3>${
            B.log.length
              ? B.log
                  .map(
                    x =>
                      `<div class="ms-log"><b>${x.r ? 'Раунд ' + x.r : 'Перед боем'}</b>${x.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`
                  )
                  .join('')
              : '<p class="muted">Раундов еще не было.</p>'
          }`
        : ''
    }\
    <p class="small muted">Источник правил и таблиц: GURPS Mass Combat — гл. 1 (сила отряда, классы, особенности, качество, тыл, роспуск, суперлечение; с. 4–20), \
    гл. 2–3 (элементы; с. 21–36), гл. 4 (передвижение, разведка, бой, трофеи и пленные; с. 37–64), приложение Б (таблицы; с. 69–73). Осада, водный десант и водный \
    бой считаются по особым правилам (с. 60–62); у тыла ведется только процент потерь. Трехсторонние битвы, цепочка командования и оружие массового поражения — на \
    усмотрение ведущего (с. 62–63). Командир войска из 1–4 элементов может бросать Тактику вместо Стратегии (с. 54).</p>`;
}
