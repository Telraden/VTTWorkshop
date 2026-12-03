import { G$, reg } from './reg.js';
import { esc, sign, toast } from './util.js';
// Навыки влияния GURPS и АвПП: Дипломатия, Заговаривание зубов, Запугивание, Знание манер, Соблазнение, Уличное чутье.
// Basic Set, «Influence Rolls» (с. 359): быстрое состязание навыка влияния с Волей цели; к броску прибавляются ВСЕ личные
// модификаторы реакции персонажа (хотя ГМ или описание навыка вправе решить, что часть не применяется), особые модификаторы из
// описания навыка и от −1 до −10 за неподходящий навык. Запугивание (с. 202): не действует на Неустрашимых (Unfazeable) — всегда провал;
// против Неподатливых (Indomitable, с. 60) бросок проигран сам собой; групповое запугивание — до 25 человек, −1 к навыку за каждые пять
// человек или неполные пять, Воля — средняя по группе.
// Откуда берутся модификаторы реакции: черты с `features` вида reaction_bonus (Харизма, Голос, Социальное клеймо, Репутация, Чувство
// стиля…), строка «±N к реакции …» в описании черты (расовые черты АвПП), Внешность по таблице Basic Set, с. 21 (по уровню в
// названии или в модификаторе), Социальное клеймо без цифр — 1 на каждые 5 очков (с. 155), Статус (с. 28: разница статусов — только если он очевиден).
// Безусловные («от всех», «от окружающих») включены по умолчанию, ситуационные («от тех, кто знает вашу репутацию») — выключены:
// включаются флажками в окне «Модификаторы к броску» (раздел «Влияние и реакция»), выбор помнится у персонажа (`d.infl.on`).
// VTT Workshop © Sardor Isakhodjaev
const SKILL_RE =
  /^(diplomacy|fast-?talk|intimidation|savoir-?faire|sex appeal|streetwise|дипломатия|заговаривание зубов|запугивание|знание манер|соблазнение|уличное чутье|уличное чутьё)(?![а-яёa-z])/i;
const base = s =>
  String(s || '')
    .split(/[:(]/)[0]
    .trim();
const isInfluence = title => SKILL_RE.test(base(title));
const isIntim = title => /^(intimidation|запугивание)(?![а-яёa-z])/i.test(base(title));
// состояние выбора цели: групповое запугивание и особенности цели — на один бросок
const St = { group: 0, unfaz: false, indom: false };
const levelOf = t => {
  const L = G$.GURPS4 && G$.GURPS4.lv ? G$.GURPS4.lv(t) : Number(t.levels) || 1;
  return Math.max(1, Number(L) || 1);
};
// безусловная ли ситуация реакции (на кого действует)
const ON_EN =
  /^(from )?(others|everyone|everybody|all|most people|sapient being|any one|anyone)\b(?! (aware|who|if|where|that|when|sensitive|in |from|with the|learn|are))/i;
const ON_WORDS = /to influence rolls|who can hear your voice|who can see you|from sapient being/i;
function onBySituation(sit) {
  const s = String(sit || '').trim();
  if (!s) return true;
  if (ON_WORDS.test(s)) return true;
  if (ON_EN.test(s)) return true;
  // русский текст расовых черт: «окружающих», «всех», «кроме своих», «от не-дренеев», «тех, кто видит»
  if (/кроме\s+своих|от\s+не-|видит|окружающих\s*$|^окружающих\b(?!.*(когда|если|знает|замеча))|^(от\s+|у\s+)?всех\b(?!,?\s*кто)/i.test(s))
    return true;
  return false;
}
const CLEAN = s =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
// «−2 к реакции от не-дренеев» → { n: −2, sit: 'от не-дренеев' }
function parseText(txt) {
  const m = String(txt || '').match(/([+−\-–]\s?\d+)\s*(?:к|на)?\s*реакци[ияеюй]\w*\s*([^.;]*)/i);
  if (!m) return null;
  return { n: Number(m[1].replace(/\s/g, '').replace(/[−–]/g, '-')) || 0, sit: CLEAN(m[2]) };
}
// Внешность по уровню, Basic Set, с. 21: плоские значения и «ситуативная добавка для тех, кого привлекает ваш пол»
function appearance(text) {
  const s = String(text || '').toLowerCase(),
    flat = /androgynous|impressive|андрогин|внушительн/.test(s);
  const T = [
    [/horrific|жуткая|ужасающ/, -6, 0, 'Жуткая'],
    [/monstrous|чудовищн/, -5, 0, 'Чудовищная'],
    [/hideous|отталкивающ/, -4, 0, 'Отталкивающая'],
    [/\bugly|уродлив/, -2, 0, 'Уродливая'],
    [/unattractive|непривлекательн/, -1, 0, 'Непривлекательная'],
    [/transcendent|идеальн|совершенн/, flat ? 5 : 0, flat ? 0 : 8, 'Совершенная'],
    [/very (handsome|beautiful)|очень красив/, flat ? 4 : 2, flat ? 0 : 4, 'Очень красивая'],
    [/handsome|beautiful|красив|прекрасн/, flat ? 3 : 2, flat ? 0 : 2, 'Красивая'],
    [/attractive|привлекательн/, 1, 0, 'Привлекательная'],
  ];
  for (const [re, n, extra, name] of T) if (re.test(s)) return { n, extra, name };
  return null;
}
const traitName = t => String(t.ru || t.name || t.en || '').replace(/\s*\([^)]*\)\s*$/, m => m);
const nameText = t =>
  [t.name, t.en, t.ru, ...(t.modifiers || []).filter(m => !m.disabled).map(m => m.name), t.note, t.notes, t.local_notes, t.text].join(' ');
const key = (src, n, sit) => `${src}|${n}|${sit}`;
// список личных модификаторов реакции персонажа
function reactionList(d) {
  const out = [],
    on = (d.infl && d.infl.on) || {};
  const push = (src, n, sit, auto, cond) => {
    if (!n) return;
    const k = key(src, n, sit);
    out.push({ k, src, n, sit: sit || '', auto, cond: !!cond, on: k in on ? !!on[k] : auto });
  };
  for (const t of d.traits || []) {
    if (t.disabled) continue;
    const src = traitName(t),
      L = levelOf(t),
      F = (t.features || []).filter(f => f.type === 'reaction_bonus');
    const txt = nameText(t);
    if (F.length) {
      const hasGeneral = F.some(f => !/influence/i.test(String(f.situation || '')));
      for (const f of F) {
        const sit = String(f.situation || '');
        // «к вашей реакции на других» и сопротивление влиянию — не наш случай
        if (/^to (?!influence)/i.test(sit) || /resist/i.test(sit)) continue;
        // отдельная прибавка «to Influence rolls» у черты, где уже есть общая реакция, — та же самая прибавка (с. 359 учитывает все личные модификаторы)
        if (/influence/i.test(sit) && hasGeneral) continue;
        const n = (Number(f.amount) || 0) * (f.per_level ? L : 1);
        push(src, n, sit, onBySituation(sit), !onBySituation(sit));
      }
      continue;
    }
    const p = parseText(txt);
    if (p) {
      const a = onBySituation(p.sit);
      push(src, p.n, p.sit, a, !a);
      continue;
    }
    if (/^(appearance|внешность)(?![а-яёa-z])/i.test(base(t.en || t.name || '')) || /^(appearance|внешность)/i.test(String(t.ru || ''))) {
      const ap = appearance(txt);
      if (ap) {
        if (ap.n) push(src, ap.n, 'от тех, кто вас видит', true, false);
        if (ap.extra) push(src, ap.extra, 'от тех, кого привлекают люди вашего пола (Basic Set, с. 21)', false, true);
      }
      continue;
    }
    if (/^(social stigma|социальн\S* (клеймо|дискриминац))/i.test(String(t.en || t.name || t.ru || ''))) {
      // 1 к реакции за каждые 5 очков клейма (Basic Set, с. 155)
      const pts = Math.abs(Number(t.base_points) || (Number(t.points_per_level) || -5) * L) || 5 * L;
      push(src, -Math.max(1, Math.round(pts / 5)), 'от тех, кому клеймо известно', false, true);
      continue;
    }
    if (/^(status|статус)(?![а-яёa-z])/i.test(String(t.en || t.name || t.ru || ''))) {
      // разница статусов: только если статус очевиден окружающим (Basic Set, с. 28)
      if (L > 0) push(src, L, 'от тех, кто ниже по статусу и видит ваш статус', false, true);
    }
  }
  return out;
}
// итог для броска навыка влияния
function compute(d, title) {
  const list = reactionList(d),
    applied = list.filter(x => x.on),
    skipped = list.filter(x => !x.on);
  const intim = isIntim(title),
    grp = intim ? Math.max(0, Math.floor(Number(St.group) || 0)) : 0,
    gpen = grp > 1 ? -Math.ceil(Math.min(grp, 25) / 5) : 0;
  const auto =
    intim && St.unfaz
      ? 'Запугивание не действует на Неустрашимых (Unfazeable): провал (Basic Set, с. 202).'
      : St.indom
        ? 'Против Неподатливых (Indomitable) влияние проиграно само (Basic Set, с. 359): нужен навык эмпатии.'
        : '';
  return { list, applied, skipped, gpen, grp, auto, sum: applied.reduce((n, x) => n + x.n, 0) + gpen };
}
// вызывается из rollAny: добавляет модификаторы реакции к броску навыка влияния
function apply(spec) {
  if (!spec || spec.kind !== 'gurps' || spec.noInfl || !isInfluence(spec.title)) return spec;
  if (!(spec.tags || []).includes('skill')) return spec;
  const B = G$.Basket,
    ch = B && B.charFor ? B.charFor(spec.cid) : null;
  if (!ch || !/^(gurps4|avpp)$/.test(ch.system || '') || !ch.data) return spec;
  const r = compute(ch.data, spec.title);
  const reset = () => {
    St.group = 0;
    St.unfaz = false;
    St.indom = false;
  };
  if (r.auto) {
    reset();
    toast(r.auto, 'bad');
    return null;
  }
  const mods = [
    ...(spec.mods || []),
    ...r.applied.map(x => ({ n: `Реакция: ${x.src}`, v: x.n })),
    ...(r.gpen ? [{ n: `Группа из ${r.grp} чел.`, v: r.gpen }] : []),
  ];
  const skipTxt = r.skipped.length
    ? `Реакция не применена (ситуация): ${r.skipped.map(x => `${x.src} ${sign(x.n)}${x.sit ? ' (' + x.sit + ')' : ''}`).join('; ')}. Включается в окне «Модификаторы к броску».`
    : '';
  reset();
  return {
    ...spec,
    mods,
    detail: [
      spec.detail,
      r.applied.length || r.gpen ? 'Влияние: личные модификаторы реакции (Basic Set, с. 359); ГМ вправе исключить часть' : '',
      skipTxt,
    ]
      .filter(Boolean)
      .join('. '),
  };
}
// раздел окна «Модификаторы к броску»
function panel(ch) {
  if (!ch || !ch.data || !/^(gurps4|avpp)$/.test(ch.system || '')) return '';
  const r = compute(ch.data, 'Запугивание'),
    rows = r.list
      .map(
        x =>
          `<label class="chk sm"><input type="checkbox" data-infl="tg" data-k="${esc(x.k)}"${x.on ? ' checked' : ''}><span>${esc(x.src)} <b>${sign(x.n)}</b>${
            x.sit ? ` <small class="muted">· ${esc(x.sit)}</small>` : ''
          }</span></label>`
      )
      .join('');
  return `<details class="bsk-sec" id="inflSec"><summary>Влияние и реакция <small class="muted">${sign(r.sum - r.gpen)}</small></summary>
    <p class="small muted">К Дипломатии, Заговариванию зубов, Запугиванию, Знанию манер, Соблазнению и Уличному чутью прибавляются личные модификаторы реакции (Basic Set, с. 359). ГМ вправе исключить часть. Ситуационные по умолчанию выключены.</p>
    ${rows || '<p class="muted small">У персонажа нет черт с модификатором реакции.</p>'}
    <div class="row gap"><label class="f sm" title="Групповое запугивание, до 25 человек: −1 за каждые пять или неполные пять (Basic Set, с. 202)">Целей<input type="number" min="0" max="25" step="1" value="${St.group || ''}" data-infl="grp" style="width:4.5em"></label>
    <label class="chk sm" title="Basic Set, с. 202: на Неустрашимых Запугивание не действует"><input type="checkbox" data-infl="unf"${St.unfaz ? ' checked' : ''}><span>Цель Неустрашима</span></label>
    <label class="chk sm" title="Basic Set, с. 359: против Неподатливых влияние проигрывается само"><input type="checkbox" data-infl="ind"${St.indom ? ' checked' : ''}><span>Цель Неподатлива</span></label></div></details>`;
}
document.addEventListener('change', e => {
  const t = e.target;
  if (!t.dataset || !t.dataset.infl) return;
  const a = t.dataset.infl;
  if (a === 'grp') St.group = Math.max(0, Math.min(25, Number(t.value) || 0));
  else if (a === 'unf') St.unfaz = t.checked;
  else if (a === 'ind') St.indom = t.checked;
  else if (a === 'tg') {
    const B = G$.Basket,
      ch = B && B.charFor ? B.charFor() : null;
    if (ch) {
      ch.data.infl = ch.data.infl || {};
      (ch.data.infl.on = ch.data.infl.on || {})[t.dataset.k] = t.checked;
      if (window.api && api.charSave) api.charSave(ch);
    }
  }
  const sec = document.getElementById('inflSec'),
    open = sec && sec.open;
  if (B_paint()) {
    const s2 = document.getElementById('inflSec');
    if (s2 && open) s2.open = true;
  }
});
function B_paint() {
  const B = G$.Basket;
  if (B && B.paint) {
    B.paint();
    return true;
  }
  return false;
}
const Influence = { isInfluence, isIntim, reactionList, compute, apply, panel, State: St, appearance, parseText, onBySituation };
reg({ Influence: () => Influence });
export { Influence };
