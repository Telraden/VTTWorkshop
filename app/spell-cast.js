// Заклинания и техники в бою GURPS и АвПП: строки для листа и мини-листа (сотворение, энергия, атака, урон) и списание
// ресурса после броска. Правила Basic Set: цена по навыку (B236: с 15 — минус 1, с 20 — минус 2 и еще по 1 за каждые
// полные 5), при успехе платится цена, при обычном провале — 1 (если цена не нулевая), при критическом успехе — ничего,
// при критическом провале — полная цена; защитные заклинания (Blocking) цену не снижают. Ресурс — ЕУ или любой свой
// счетчик персонажа (`d.res`, например Мана или Ярость АвПП); выбор запоминается у заклинания: `s.spend = { res, n }`.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg, bus } from './reg.js';
import { HTM, askOk, askText, esc, rollExpr, sign, toast, uid } from './util.js';
import { spellDmg, dmgFor, costCut } from './spell-dmg.js';
import { applyHurt, hurtTargets } from './dmg-apply.js';
import { GURPS4 } from './engine-gurps.js';
import { Chars } from './data-io.js';
import { gurpsy } from './sys-ui.js';

// типы урона — общий словарь GURPS (engine-gurps.js)
const TN = Object.fromEntries(Object.entries(GURPS4.DMG_RU).map(([k, v]) => [k, v[1]]));
// число из выражения цены: «3», «2x3» (произведение); без eval — приложение запрещает его политикой безопасности
const num = e => {
  const t = String(e || '')
    .replace(/magery#?|магичность#?/gi, '')
    .replace(/[x×]/gi, '*')
    .replace(/\s+/g, '');
  return /^\d+(\*\d+)*$/.test(t) ? t.split('*').reduce((n, x) => n * Number(x), 1) : NaN;
};
// допустимая энергия: { min, max } или { fixed }
function costRange(s, mg) {
  const raw = String(s.casting_cost || '').trim();
  if (!raw || raw === '-') return null;
  const sub = x => x.replace(/magery#?|магичность#?/gi, String(mg || 0));
  let m = raw.match(/^(\d+)\s*-\s*(.+)$/);
  if (m) {
    const mx = num(sub(m[2]));
    if (Number.isFinite(mx)) return { min: Number(m[1]), max: Math.max(Number(m[1]), mx) };
  }
  m = raw.match(/^(\d+)$/);
  if (m) return { fixed: Number(m[1]) };
  m = raw.match(/^(\d+)\b/);
  return m ? { fixed: Number(m[1]), approx: 1 } : null;
}
const levelOf = (D, s, K) => {
  try {
    return G$.GURPS4.skillLevel(D, { ...s, _spell: true }, K).lvl;
  } catch (e) {
    return null;
  }
};
// навык для попадания: Природная атака нужной специализации (между собой −2), иначе ЛВ−4 (B201)
const SPEC = { missile: 'Projectile', jet: 'Beam' };
// касательное заклинание (B240): обычная атака в ближнем бою — ЛВ или навык рукопашного боя, что выше; защищаться можно любой защитой
const UNARMED = /^(Brawling|Boxing|Karate|Judo|Wrestling|Sumo Wrestling|Драка|Бокс|Карате|Каратэ|Дзюдо|Борьба|Сумо)/i;
function hitLevel(D, K, info, s) {
  if (info.k === 'melee') {
    let best = { lvl: K.dx, why: 'ЛВ (касание, B240)' };
    for (const x of D.skills || []) {
      if (!UNARMED.test(x.en || x.name || '')) continue;
      const lv = G$.GURPS4.skillLevel(D, x, K).lvl;
      if (lv != null && lv > best.lvl) best = { lvl: lv, why: `${x.name} (касание, B240)` };
    }
    return best;
  }
  const spec = /breath|дыхани|spit|изо рта/i.test(s.en || s.name)
      ? 'Breath'
      : /stare|gaze/i.test(s.en || s.name)
        ? 'Gaze'
        : SPEC[info.k] || 'Beam',
    L = (D.skills || []).filter(x => /^Innate Attack/i.test(x.en || x.name) || /Врожденная атака|Природная атака/i.test(x.name));
  const mine = L.map(x => ({ x, sp: String(x.specialization || ((x.name || '').match(/\(([^)]+)\)/) || [])[1] || '') }));
  const own = mine.find(m => new RegExp(spec, 'i').test(m.sp)),
    pick = own || mine[0];
  if (pick) {
    const lv = G$.GURPS4.skillLevel(D, pick.x, K).lvl;
    if (lv != null) return { lvl: lv - (own ? 0 : 2), why: `Природная атака (${spec})${own ? '' : ', другая специализация −2'}` };
  }
  const base = K.dx + (Number(info.hit) || -4);
  return { lvl: base, why: `ЛВ ${sign(Number(info.hit) || -4)} (нет Врожденной атаки)` };
}
// ресурс: что платить и где оно лежит
// по умолчанию заклинания платятся запасом сил (мана, Сила Света, Водоворот), если он есть: свои ЕУ на них не идут (АвПП);
// Ярость, Концентрация и Кураж — для классовых умений, не для заклинаний
const NOT_SPELL = /^(Ярость|Концентрация|Кураж)$/;
// запас, которым платятся заклинания без своего списка: выбранный при импорте или в настройках (D.spellRes), иначе первый подходящий
const spellRs = D => {
  const L = (D.res || []).filter(r => r.rsv && !NOT_SPELL.test(r.name));
  if (D.spellRes === 'fp') return undefined; // выбрано «платить ЕУ»
  return (D.spellRes && L.find(r => r.name === D.spellRes)) || L[0];
};
// Пул заклинаний (d.pools = [{ id, name, res }], у заклинания — s.pool): группа заклинаний с общим ресурсом. Порядок выбора
// ресурса: свой выбор у заклинания (s.spend) → ресурс пула → запас сил класса → ЕУ. Так базовое заклинание, выученное через
// Магичность, можно отнести в свой пул и колдовать на ЕУ или ману, а не на классовый ресурс.
const poolOf = (D, s) => (D.pools || []).find(p => p.id === s.pool) || null;
function resOf(D, s) {
  const sp = s.spend && typeof s.spend === 'object' ? s.spend : {},
    pl = poolOf(D, s),
    rs = spellRs(D);
  return {
    res: sp.res || (pl && pl.res) || (rs && !s.tech ? rs.name : 'fp'),
    n: sp.n != null && sp.n !== '' ? Math.max(0, Number(sp.n) || 0) : null,
    pool: pl,
  };
}
// техника заклинания (Plant Spells): цена родителя плюс надбавка из книги (s.extra); свое число в «ресурсе» важнее
function techCost(D, s) {
  if (s.spend && s.spend.n != null && s.spend.n !== '') return Math.max(0, Number(s.spend.n) || 0);
  if (s.extra == null) return null;
  const df = s.default || {},
    par = (D.spells || []).find(x => x.name === df.name || x.en === df.name);
  if (!par) return null;
  const rg = costRange(par, G$.GURPS4.calc(D).magery || 0);
  return (rg ? (rg.fixed != null ? rg.fixed : rg.min) : 0) + Number(s.extra);
}
const resName = (D, k) => (k === 'fp' || !k ? 'ЕУ' : k);
// сколько заплатить за бросок: energy — вложенная энергия (переменная цена) или фиксированная цена; lvl — навык
function payFor(s, info, energy, lvl, D) {
  const blocking = /block/i.test(String(s.spell_class || s.cls || '')) && !/regular/i.test(String(s.spell_class || '')),
    cut = blocking ? 0 : costCut(Number(lvl) || 0),
    o = resOf(D, s);
  if (o.n != null && !energy) return { full: o.n, cut: 0 };
  return { full: Math.max(0, Number(energy) || 0), cut };
}
// строка для листа и окна: сотворение, энергия, атака. s — заклинание, c — персонаж
function rowSpecs(S, c, s) {
  const D = c.data,
    G = G$.GURPS4,
    K = G.calc(D),
    info = spellDmg(s),
    lvl = levelOf(D, s, K);
  if (lvl == null) return null;
  const rg0 = costRange(s, K.magery || 0),
    // снаряд накачивается до 3 секунд: предел энергии — за секунду, втрое за три (B240: «for three seconds»)
    rg = info && info.k === 'missile' && rg0 && rg0.max != null ? { ...rg0, max: rg0.max * 3, sec: rg0.max } : rg0,
    m = G$.Conds ? G$.Conds.gurps(D, 'skill', 'iq') : 0,
    energy = info && info.k !== 'melee' ? (rg && rg.min) || 1 : info ? (rg && rg.min) || 1 : null,
    name = G.ruName && S ? G.ruName(S, 'p', s) : s.name,
    ro = resOf(D, s);
  const cast = {
    kind: 'gurps',
    title: name,
    target: lvl + m,
    tags: ['skill', 'iq'],
    cid: c.id,
    who: c.name,
    detail: [
      m ? 'Состояния: ' + (m > 0 ? '+' : '−') + Math.abs(m) + ' (' + G$.Conds.gurpsWhy(D, 'skill', 'iq') + ')' : '',
      // нем: слова нужны при навыке заклинания до 14, при 15–19 хватает жеста, с 20 ритуала нет (Basic Set, с. 237)
      G$.Conds && G$.Conds.has(D, 'mute')
        ? lvl <= 14
          ? 'Нем: слова нужны — прочитать нельзя (с. 237)'
          : lvl <= 19
            ? 'Нем: только жестом (с. 237)'
            : ''
        : '',
      rg ? 'цена ' + (rg.fixed != null ? rg.fixed : rg.min + '–' + rg.max) : '',
    ]
      .filter(Boolean)
      .join('; '),
    spell: 1,
    sk: s.en || s.name,
    pay: { res: ro.res, fixed: rg && rg.fixed != null ? rg.fixed : null, n: ro.n },
  };
  let atk = null;
  if (info) {
    const hl = hitLevel(D, K, info, s),
      melee = info.k === 'melee',
      at = m2 => ({
        kind: 'gurps',
        title: `${name}: атака`,
        target: hl.lvl + (G$.Conds ? G$.Conds.gurps(D, melee ? 'atk' : 'ratk', 'dx') : 0),
        tags: [melee ? 'atk' : 'ratk', 'dx'],
        cid: c.id,
        who: c.name,
        detail: hl.why,
        ...(melee ? {} : { ranged: 1 }),
        sd: s.en || s.name,
        dmg: dmgFor(info, energy) ? `${dmgFor(info, energy)} ${info.t || ''}`.trim() : '',
        item: name,
        ...(melee ? {} : { rng: 1, noParry: 1 }),
      });
    atk = at();
    cast.sd = s.en || s.name;
  }
  return { cast, atk, info, rg, lvl, energy, pay: payFor(s, info, energy, lvl, D), ro, name };
}
const jq = o => esc(JSON.stringify(o));
// html строки: [энергия] [сотворить] [атака] [⚡ ресурс]
function controls(S, c, s, idx) {
  const R = rowSpecs(S, c, s);
  if (!R) return '<span class="muted">—</span>';
  const { cast, atk, info, rg, lvl, ro } = R,
    ens =
      info && rg && rg.max != null
        ? `<input type="number" class="qw-shots sp-en" data-en="1" min="${rg.min}" max="${rg.max}" value="${R.energy}" data-tip="Энергии вложить: от ${rg.min} до ${rg.max}${rg.sec ? ` (до ${rg.sec} за секунду, 1–3 секунды)` : ''}${info.per > 1 ? '; 1 кость за каждые ' + info.per : ''}" aria-label="Энергия">`
        : '',
    note = [
      info ? `${info.d} ${TN[info.t] || ''}${info.per > 1 ? ' за ' + info.per : ''} за энергию`.replace(/\s+/g, ' ') : '',
      info && info.half ? `½D ${info.half}, макс. ${info.max}, Точ. ${info.acc}` : '',
      info ? info.note || '' : '',
    ]
      .filter(Boolean)
      .join('. '),
    cut = costCut(lvl);
  return HTM`<span class="sp-ctl" data-sprow="${idx}">${ens}<button type="button" class="roll" data-wroll='${jq(cast)}' ${cut ? ` data-tip="Цена снижена на ${cut} за высокий уровень заклинания"` : ''} aria-label="Сотворить: 3d6 под ${cast.target}">${cast.target}</button>${
    atk ? `<button type="button" class="roll sp-atk" data-wroll='${jq(atk)}' data-tip="${esc(note)}">${icon2()}${atk.target}</button>` : ''
  }<button type="button" class="ib sp-res${ro.res !== 'fp' || ro.n != null ? ' on' : ''}" data-gspend="${idx}" data-cid="${esc(c.id)}" data-tip="Ресурс: ${esc(resName(c.data, ro.res))}${ro.pool ? ' (пул «' + esc(ro.pool.name) + '»)' : ''}${ro.n != null ? ', ' + ro.n : ''}. Нажми, чтобы выбрать, что тратить" aria-label="Ресурс: ${esc(resName(c.data, ro.res))}${ro.pool ? ' (пул «' + esc(ro.pool.name) + '»)' : ''}${ro.n != null ? ', ' + ro.n : ''}. Нажми, чтобы выбрать, что тратить">⚡</button></span>`;
}
const icon2 = () => '<svg class="i" aria-hidden="true"><use href="#i-u-dice-roller"/></svg>';
// ---------- перед броском: энергия из поля, урон и цена ----------
function prep(sp, scope) {
  if (!sp || (!sp.sd && !sp.pay)) return sp;
  const box = scope && scope.querySelector ? scope : null,
    inp = box && box.querySelector('[data-en]'),
    key = sp.sd || sp.sk,
    s = lookup(sp.cid, key);
  const energy = inp ? Math.max(Number(inp.min) || 0, Math.min(Number(inp.max) || 99, Number(inp.value) || 1)) : null;
  if (sp.sd && s) {
    const info = spellDmg(s);
    if (info && energy != null) {
      const d = dmgFor(info, energy);
      if (!d) toast(`Для урона нужна энергия от ${info.per}`, 'bad');
      else sp.dmg = `${d} ${info.t || ''}`.trim();
    }
  }
  if (sp.pay) {
    // заданная вручную цена важнее вложенной энергии и цены из книги
    const full = sp.pay.n != null ? sp.pay.n : energy != null ? energy : sp.pay.fixed != null ? sp.pay.fixed : 0;
    sp.pay = { ...sp.pay, full };
  }
  return sp;
}
function lookup(cid, key) {
  const ch = chOf(cid);
  return ch && ch.data && (ch.data.spells || []).find(x => (x.en || x.name) === key || x.name === key);
}
// ---------- до броска: хватает ли ресурса ----------
// Не хватает — предупреждение с вопросом, а не молчаливый ноль: «Да» — бросок идет как обычно (ЕУ уйдут в ЕЖ по правилам, у
// счетчика остаток станет 0), «Нет» — броска нет. Нужная цена — минимум на успехе (с учетом скидки за навык); перехватывается
// нажатие до общего обработчика бросков, повторное нажатие после «Да» помечено и проходит без вопроса.
function shortOf(sp, scope) {
  const ch = chOf(sp.cid);
  if (!ch || !ch.data || !sp.pay) return null;
  const D = ch.data,
    G = G$.GURPS4,
    s = lookup(sp.cid, sp.sk || sp.sd) || {},
    inp = scope && scope.querySelector ? scope.querySelector('[data-en]') : null,
    energy = inp ? Math.max(Number(inp.min) || 0, Math.min(Number(inp.max) || 99, Number(inp.value) || 1)) : null,
    full = sp.pay.n != null ? Number(sp.pay.n) : energy != null ? energy : sp.pay.fixed != null ? Number(sp.pay.fixed) : 0,
    K = G.calc(D),
    blocking = /block/i.test(String(s.spell_class || '')) && !/regular/i.test(String(s.spell_class || '')),
    lvl = s.name ? levelOf(D, s, K) : null,
    need = Math.max(0, full - (blocking ? 0 : costCut(lvl || 0))),
    ro = resOf(D, s);
  if (!need) return null;
  let avail;
  if (ro.res === 'fp') avail = Number(K.fpCur);
  else {
    const r = (D.res || []).find(x => x.name === ro.res);
    if (!r) return null;
    avail = Number(r.v) || 0;
  }
  return avail < need ? { need, avail, res: resName(D, ro.res), fp: ro.res === 'fp' } : null;
}
document.addEventListener(
  'click',
  e => {
    const b = e.target.closest && e.target.closest('[data-wroll]');
    if (!b || b.dataset.spOk || b.closest('.editing')) return;
    let sp;
    try {
      sp = JSON.parse(b.dataset.wroll);
    } catch (err) {
      return;
    }
    if (!sp.pay || !sp.spell || e.shiftKey) return;
    const w = shortOf(sp, b.closest('[data-sprow]'));
    if (!w) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    askOk(
      `«${sp.title}»: не хватает ресурса «${w.res}» — нужно ${w.need}, есть ${w.avail}.${w.fp ? ' Недостающее уйдет в ЕЖ (Basic Set, с. 426).' : ''} Сотворить все равно?`,
      'Сотворить'
    ).then(yes => {
      if (!yes) return;
      b.dataset.spOk = '1';
      b.click();
      delete b.dataset.spOk;
    });
  },
  true
);
// ---------- после броска: списание ресурса (util-dice.js — событие roll) ----------
bus.on('roll', ({ spec, v }) => {
  after(spec, v);
});
function after(spec, verdict) {
  if (!spec || !spec.pay || !spec.spell) return;
  const v = String(verdict || ''),
    ch = chOf(spec.cid);
  if (!ch) return;
  const crit = /критическ/i.test(v),
    ok = /успех/i.test(v) && !/провал/i.test(v);
  const D = ch.data,
    s = lookup(spec.cid, spec.sk || spec.sd) || {},
    lvl = levelOf(D, s, G$.GURPS4.calc(D)),
    full = Number(spec.pay.full) || 0,
    cut = /block/i.test(String(s.spell_class || '')) && !/regular/i.test(String(s.spell_class || '')) ? 0 : costCut(lvl || 0);
  let pay = 0,
    why = '';
  if (ok && crit) why = 'критический успех — энергия не тратится';
  else if (ok) {
    pay = Math.max(0, full - cut);
    why = `цена ${full}${cut ? ' − ' + cut + ' за навык' : ''}`;
  } else if (crit) {
    pay = full;
    why = 'критический провал — полная цена';
  } else if (full - cut > 0) {
    // провал стоит 1 энергию, если успех стоил бы энергии (B236)
    pay = 1;
    why = 'провал — 1 энергия';
  }
  offerBlast(spec, s, ok);
  if (!pay) return pay === 0 && why ? note(ch, `${spec.title}: ${why}`) : undefined;
  const ro = resOf(D, s),
    S = G$.Sys.now(ch.system);
  if (ro.res === 'fp') {
    const lines = G$.GURPS4.hurt(S, D, pay, 'fp') || [];
    note(ch, [`${spec.title}: −${pay} ЕУ (${why})`, ...lines].join(String.fromCharCode(10)));
  } else {
    const r = (D.res || []).find(x => x.name === ro.res);
    if (!r) return toast(`Нет ресурса «${ro.res}»: энергия не списана`, 'bad');
    const was = Number(r.v) || 0;
    r.v = Math.max(0, was - pay);
    note(ch, `${spec.title}: −${pay} ${r.name} (${why})${was < pay ? '; не хватило ' + (pay - was) : ''}; осталось ${r.v}`);
  }
  persist(ch);
}
// взрывные заклинания бьют без отдельного броска попадания: после успешного сотворения предлагается нанести урон отмеченным целям
// (полный — для цели в центре; для остальных он делится по расстоянию, как в описании заклинания)
async function offerBlast(spec, s, ok) {
  if (!ok || !spec.sd || !spec.dmg) return;
  const info = spellDmg(s);
  if (!info || !info.boom) return;
  const m = /^([0-9dD+-]+)\s*(\S+)?/.exec(String(spec.dmg).trim());
  if (!m || !hurtTargets().length) return;
  let n = 0;
  try {
    n = rollExpr(m[1].replace(/d(?!\d)/g, 'd6')).total;
  } catch (err) {
    return;
  }
  if (!(n > 0)) return;
  if (!(await askOk(`«${spec.title}»: взрыв, урон ${m[1]} = ${n}${m[2] ? ' (' + m[2] + ')' : ''}. Нанести отмеченным целям?`, 'Нанести')))
    return;
  // как «Нанести» из чата: заклинание (СП и оглушение молнией, spell-dmg.js) и взрыв — рассеянного ранит без предела (B380)
  applyHurt(n, { g: 1, type: m[2] || '', div: 1, loc: 'torso', sd: spec.sd, ex: 1 });
}
// персонаж: открытый лист, стол или окно персонажа
const chOf = cid => (G$.Basket && G$.Basket.charFor(cid)) || (G$.Quick && G$.Quick.charOf ? G$.Quick.charOf(cid) : null);
const note = (ch, text) => G$.Chat && G$.Chat.add({ kind: 'sys', who: ch.name || 'Персонаж', text, vis: 'open' });
function persist(ch) {
  ch.updated = new Date().toISOString();
  Chars.save(ch);
  const st = G$.state;
  if (st && st.view === 'char' && st.char && st.char.id === ch.id) {
    if (typeof G$.snap === 'function') G$.snap(ch);
    G$.render();
  }
  document.dispatchEvent(new CustomEvent('vtt-char', { detail: { id: ch.id, char: ch } }));
}
// ---------- окно выбора ресурса и цены ----------
function pickSpend(c, rec, done) {
  const R = G$.Rules;
  if (!R || !R.modal) return;
  const D = c.data,
    cur = resOf(D, rec),
    pls = D.pools || [],
    opts = [['fp', 'ЕУ'], ...(D.res || []).map(r => [r.name, r.name])],
    box = R.modal(
      HTM`<h2>Что тратить</h2><p class="small muted">После успешного броска ресурс списывается сам. Для заклинаний цена считается по книге (с навыком 15 и выше — меньше), для техник и навыков — число ниже.</p>\
        ${
          rec.tech || !pls.length
            ? ''
            : `<label class="f">Пул заклинаний<select data-spp><option value="">— без пула —</option>${pls.map(p => `<option value="${esc(p.id)}"${rec.pool === p.id ? ' selected' : ''}>${esc(p.name)} (${esc(resName(D, p.res))})</option>`).join('')}</select></label>`
        }\
        <label class="f">Ресурс<select data-spr><option value="">По умолчанию (пул, запас класса, ЕУ)</option>${opts.map(([k, n]) => `<option value="${esc(k)}"${rec.spend && rec.spend.res === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>\
        <label class="f">Цена за бросок (пусто — по книге)<input type="number" min="0" data-spn value="${cur.n != null ? cur.n : ''}"></label>\
        <div class="row gap"><button type="button" class="btn" data-spok>Готово</button></div>`
    );
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-spok]')) return;
    const res = box.querySelector('[data-spr]').value,
      n = box.querySelector('[data-spn]').value,
      pl = box.querySelector('[data-spp]');
    if (pl) {
      if (pl.value) rec.pool = pl.value;
      else delete rec.pool;
    }
    if (!res && n === '') delete rec.spend;
    else rec.spend = { ...(res ? { res } : {}), ...(n !== '' ? { n: Math.max(0, Number(n) || 0) } : {}) };
    const m = box.closest('#mdl');
    if (m) m.remove();
    done();
  });
}
// окно «Пулы заклинаний»: названия и ресурсы; у каждого заклинания пул выбирается в строке или в окне ⚡
function poolsDialog(c, done) {
  const R = G$.Rules;
  if (!R || !R.modal) return;
  const D = c.data,
    list = (D.pools = D.pools || []).map(p => ({ ...p })),
    opts = k =>
      [['fp', 'ЕУ'], ...(D.res || []).map(r => [r.name, r.name])]
        .map(([v, n]) => `<option value="${esc(v)}"${v === k ? ' selected' : ''}>${esc(n)}</option>`)
        .join('');
  const rows = () =>
    list.length
      ? list
          .map(
            (p, i) =>
              `<div class="row gap sp-pool-r" data-pi="${i}"><input data-pn value="${esc(p.name)}" maxlength="40" aria-label="Название пула"><select data-pr aria-label="Ресурс пула">${opts(p.res)}</select><button type="button" class="x" data-pdel="${i}" data-tip="Убрать пул" aria-label="Убрать пул">×</button></div>`
          )
          .join('')
      : '<p class="muted small">Пулов пока нет: все заклинания платятся по умолчанию — запасом сил класса, а без него ЕУ.</p>';
  const box = R.modal(
    HTM`<h2>Пулы заклинаний</h2><p class="small muted">Пул — группа заклинаний с общим ресурсом. Например, «Классовые» — Мана, «Базовая магия» — ЕУ. Заклинание переносится в пул в своей строке или в окне ⚡. Свой выбор у отдельного заклинания важнее пула.</p>\
      <div class="sp-pools"></div><div class="row gap"><button type="button" class="btn ghost" data-padd>Добавить пул</button><button type="button" class="btn" data-pok>Готово</button></div>`
  );
  const paint = () => (box.querySelector('.sp-pools').innerHTML = rows()),
    grab = () =>
      box.querySelectorAll('.sp-pool-r').forEach(r => {
        const p = list[Number(r.dataset.pi)];
        if (p) {
          p.name = r.querySelector('[data-pn]').value.trim() || 'Пул';
          p.res = r.querySelector('[data-pr]').value;
        }
      });
  paint();
  box.addEventListener('click', e => {
    if (e.target.closest('[data-padd]')) {
      grab();
      const rs = spellRs(D);
      list.push({ id: uid(), name: 'Пул ' + (list.length + 1), res: rs ? rs.name : 'fp' });
      return paint();
    }
    const del = e.target.closest('[data-pdel]');
    if (del) {
      grab();
      list.splice(Number(del.dataset.pdel), 1);
      return paint();
    }
    if (e.target.closest('[data-pok]')) {
      grab();
      D.pools = list;
      for (const s of D.spells || []) if (s.pool && !list.some(p => p.id === s.pool)) delete s.pool;
      if (!list.length) delete D.pools;
      const m = box.closest('#mdl');
      if (m) m.remove();
      done();
    }
  });
}
// выбор пула в строке заклинания (лист и окно персонажа)
document.addEventListener(
  'change',
  async e => {
    const s = e.target.closest && e.target.closest('[data-gpool]');
    if (!s) return;
    const ch = chOf(s.dataset.cid) || (await api.charLoad(s.dataset.cid)),
      rec = ch && (ch.data.spells || [])[Number(s.dataset.gpool)];
    if (!rec) return;
    if (s.value) rec.pool = s.value;
    else delete rec.pool;
    persist(ch);
  },
  true
);
document.addEventListener(
  'click',
  async e => {
    const b = e.target.closest('[data-gpools]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const ch = chOf(b.dataset.cid) || (await api.charLoad(b.dataset.cid));
    if (ch) poolsDialog(ch, () => persist(ch));
  },
  true
);
const poolSel = (c, s, idx) =>
  (c.data.pools || []).length
    ? `<select class="sp-pool" data-gpool="${idx}" data-cid="${esc(c.id)}" data-tip="Пул заклинаний: откуда платится энергия" aria-label="Пул"><option value="">— без пула —</option>${c.data.pools.map(p => `<option value="${esc(p.id)}"${s.pool === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`
    : '';
// шапка списка заклинаний на листе: название, ресурс и его остаток, «Добавить сюда», удаление
function groupHead(c, pl, K) {
  const D = c.data,
    res = pl.id ? pl.res : spellRs(D)?.name || 'fp',
    cur =
      res === 'fp'
        ? (K ? K.fp - (Number(D.fpLost) || 0) : '') + (K ? ' / ' + K.fp : '')
        : (() => {
            const r = (D.res || []).find(x => x.name === res);
            return r ? `${Number(r.v) || 0} / ${r.max ?? '—'}` : 'нет такого счетчика';
          })(),
    opts = [['fp', 'ЕУ'], ...(D.res || []).map(r => [r.name, r.name])]
      .map(([k, n]) => `<option value="${esc(k)}"${k === res ? ' selected' : ''}>${esc(n)}</option>`)
      .join('');
  if (!pl.id) {
    const have = (D.res || []).filter(r => r.rsv && !NOT_SPELL.test(r.name));
    // у персонажа несколько запасов или запас и ЕУ: ресурс общего списка выбирается здесь (D.spellRes, запоминается)
    const pick = have.length
      ? `<label class="chk sm">платится<select data-gspres="1" data-cid="${esc(c.id)}">${[...have.map(r => r.name), 'fp']
          .map(k => `<option value="${esc(k)}"${k === res ? ' selected' : ''}>${esc(k === 'fp' ? 'ЕУ' : k)}</option>`)
          .join('')}</select></label>`
      : '';
    return `<div class="row gap sp-gh"><b>${esc(pl.name)}</b>${pick}<small class="muted">${pick ? esc(String(cur)) : 'платится: ' + esc(resName(D, res)) + ' ' + esc(String(cur)) + ' — запас класса, а без него ЕУ'}</small></div>`;
  }
  return `<div class="row gap sp-gh"><input data-gpname="${esc(pl.id)}" data-cid="${esc(c.id)}" value="${esc(pl.name)}" maxlength="40" aria-label="Название списка"><label class="chk sm">платится<select data-gpres="${esc(pl.id)}" data-cid="${esc(c.id)}" aria-label="Ресурс списка">${opts}</select></label><small class="muted">${esc(String(cur))}</small><button type="button" class="btn ghost sm" data-gpadd="${esc(pl.id)}" data-cid="${esc(c.id)}">Добавить сюда</button><button type="button" class="x" data-gpdel="${esc(pl.id)}" data-cid="${esc(c.id)}" data-tip="Убрать список: заклинания вернутся в общий" aria-label="Убрать список: заклинания вернутся в общий">×</button></div>`;
}
// новый список, смена названия и ресурса, удаление, «добавить сюда»
document.addEventListener(
  'change',
  async e => {
    const sr = e.target.closest && e.target.closest('[data-gspres]');
    if (sr) {
      const ch0 = chOf(sr.dataset.cid) || (await api.charLoad(sr.dataset.cid));
      if (ch0) {
        ch0.data.spellRes = sr.value;
        persist(ch0);
      }
      return;
    }
    const t = e.target.closest && e.target.closest('[data-gpname], [data-gpres]');
    if (!t) return;
    const ch = chOf(t.dataset.cid) || (await api.charLoad(t.dataset.cid)),
      pl = ch && (ch.data.pools || []).find(p => p.id === (t.dataset.gpname || t.dataset.gpres));
    if (!pl) return;
    if (t.dataset.gpname) pl.name = t.value.trim() || 'Список';
    else pl.res = t.value;
    persist(ch);
  },
  true
);
document.addEventListener(
  'click',
  async e => {
    const b = e.target.closest('[data-gpnew], [data-gpadd], [data-gpdel]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const ch = chOf(b.dataset.cid) || (await api.charLoad(b.dataset.cid));
    if (!ch) return;
    const D = ch.data;
    if (b.dataset.gpnew !== undefined) {
      const name = await askText('Название списка (например, «Базовая магия»)', 'Новый список');
      if (!name) return;
      const rs = spellRs(D);
      (D.pools = D.pools || []).push({ id: uid(), name: String(name).trim().slice(0, 40), res: rs ? rs.name : 'fp' });
      return persist(ch);
    }
    if (b.dataset.gpadd !== undefined) {
      const S = G$.Sys && G$.Sys.now ? G$.Sys.now(ch.system) : null;
      if (S && G$.SpellBrowse)
        G$.SpellBrowse.open({ S, c: ch, mode: 'add', pool: b.dataset.gpadd, after: () => persist(ch), close: () => persist(ch) });
      return;
    }
    if (b.dataset.gpdel !== undefined) {
      const ok = await askOk('Убрать список? Заклинания останутся и вернутся в общий список.');
      if (!ok) return;
      D.pools = (D.pools || []).filter(p => p.id !== b.dataset.gpdel);
      for (const s of D.spells || []) if (s.pool === b.dataset.gpdel) delete s.pool;
      if (!D.pools.length) delete D.pools;
      persist(ch);
    }
  },
  true
);
// мини-лист стола: заклинания и техники персонажа
function winHtml(S, c) {
  const D = c.data || {},
    G = G$.GURPS4;
  if (!G || !gurpsy(c.system)) return '';
  const sp = (D.spells || []).filter(s => s && levelOf(D, s, G.calc(D)) != null),
    tech = (D.skills || []).filter(s => s.tech);
  if (!sp.length && !tech.length) return '';
  const K = G.calc(D),
    rows = sp
      .map((s, i) => {
        const idx = D.spells.indexOf(s),
          nm = G.ruName && S ? G.ruName(S, 'p', s) : s.name;
        return `<div class="sp-row"><span class="sp-n" data-tip="${esc((s.college || []).join(', '))} · цена ${esc(s.casting_cost || '—')}">${esc(nm)}</span>${poolSel(c, s, idx)}${controls(S, c, s, idx)}</div>`;
      })
      .join(''),
    trows = tech
      .map(s => {
        const r = G.skillLevel(D, s, K);
        if (r.lvl == null) return '';
        const ro = resOf(D, s),
          m = G$.Conds ? G$.Conds.gurps(D, 'skill', 'dx') : 0,
          spec = {
            kind: 'gurps',
            title: s.name,
            target: r.lvl + m,
            tags: ['skill'],
            cid: c.id,
            who: c.name,
            spell: 1,
            sk: s.name,
            tech: 1,
            pay: { res: ro.res, fixed: null, n: ro.n != null ? ro.n : techCost(D, s), full: (ro.n != null ? ro.n : techCost(D, s)) || 0 },
          };
        return `<div class="sp-row"><span class="sp-n">${esc(s.name)}</span><span class="sp-ctl"><button type="button" class="roll" data-wroll='${jq(spec)}'>${r.lvl + m}</button><button type="button" class="ib sp-res${ro.n != null ? ' on' : ''}" data-gspend="t|${D.skills.indexOf(s)}" data-cid="${esc(c.id)}" data-tip="Ресурс: ${esc(resName(D, ro.res))}${ro.n != null ? ', ' + ro.n : ''}" aria-label="Ресурс: ${esc(resName(D, ro.res))}${ro.n != null ? ', ' + ro.n : ''}">⚡</button></span></div>`;
      })
      .join('');
  return `<details class="qw-sp" open><summary><b>Заклинания и техники</b><small class="muted"> · ${sp.length + tech.length}</small></summary><div class="row gap"><button type="button" class="btn ghost sm" data-gpools="1" data-cid="${esc(c.id)}">Пулы…</button>${sp.length ? `<button type="button" class="btn ghost sm" data-sbook="${esc(c.id)}">Книга заклинаний</button>` : ''}</div>${rows}${trows ? '<h5>Техники</h5>' + trows : ''}</details>`;
}
// кнопка «⚡»: выбор ресурса и цены (лист и мини-лист)
document.addEventListener(
  'click',
  async e => {
    const b = e.target.closest('[data-gspend]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const cid = b.dataset.cid,
      ch = chOf(cid) || (await api.charLoad(cid));
    if (!ch) return;
    const [k, i] = b.dataset.gspend.includes('|') ? b.dataset.gspend.split('|') : ['s', b.dataset.gspend],
      rec = (k === 't' ? ch.data.skills : ch.data.spells || [])[Number(i)];
    if (rec) pickSpend(ch, rec, () => persist(ch));
  },
  true
);
const SpellCast = { rowSpecs, controls, prep, after, pickSpend, winHtml, costRange, resOf, persist, poolOf, poolSel, groupHead };
reg({ SpellCast: () => SpellCast });
SpellCast.techCost = techCost;
export { SpellCast };
