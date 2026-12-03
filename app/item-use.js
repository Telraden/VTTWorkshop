import { G$, reg } from './reg.js';
import { HTM, Inv, esc, rollExpr, toast } from './util.js';
import { TS } from './table-state.js';
import { hurtTargets } from './dmg-apply.js';
// Использование расходников (зелья, эликсиры, настои, бинты, мази, порошки, масла, свитки): кнопка «Использовать» в инвентаре листов
// GURPS, АвПП, D&D, PF2e, в мини-листе и в панели токена на столе. Эффект берется из ДАННЫХ предмета (поля notes, desc, description,
// local_notes, effect и запись библиотеки с тем же названием): числа и кубы — только из текста. Распознается:
//   лечение ЕЖ/ОЗ («Лечит 3к ЕЖ», «+2, лечит +1 ЕЖ», «regains 2d4 + 2 Hit Points»);
//   восстановление ЕУ («восстанавливает 2 ЕУ») и запаса сил («Восстанавливает 2 единицы маны или другого ресурса класса, кроме …»);
//   снятие яда («Снимает слабый яд», «neutralizes poison»); невидимость.
// Прочее (бонус на время, свойства) пишется в чат и тратит предмет. Если в тексте эффекта нет — окно «Что дает предмет?» с ручным
// вводом; выбор запоминается на предмете (e.use). Предмет тратится на 1 (количество 0 остается в списке, как у остальных стопок);
// последнее применение можно отменить («Отменить» в плашке).
// VTT Workshop © Sardor Isakhodjaev
const CONSUMABLE =
  /potion|elixir|antidote|bandage|ointment|salve|balm|tincture|draught|philter|scroll|oil of|healing|зель|эликсир|настой|настойк|бинт|мазь|порошок|противояд|масло|свиток|снадоб|отвар/i;
const WEAPONISH = /weapon|armor|shield|оружие|доспех|щит/i;
// какие поля предмета читаются как описание
const TEXT_KEYS = ['notes', 'desc', 'description', 'local_notes', 'effect', 'text'];
const textOf = e => {
  const parts = [];
  for (const k of TEXT_KEYS) if (e && e[k]) parts.push(String(e[k]));
  if (e && e.gcs && e.gcs.notes) parts.push(String(e.gcs.notes));
  return parts.join('\n');
};
// запись библиотеки с тем же названием: у предмета на листе описание могло не скопироваться
const libText = (S, e) => {
  const L = (S && S.lib) || {},
    all = [...(L.equipment || []), ...(L.magic || []), ...(L.items || []), ...(L.gear || [])],
    nm = String((e && e.name) || '').toLowerCase(),
    x = all.find(q => (e.id && q.id === e.id) || String(q.name || '').toLowerCase() === nm || String(q.ru || '').toLowerCase() === nm);
  return x ? textOf(x) : '';
};
const fullText = (S, e) => {
  const t = textOf(e);
  return t.length > 24 ? t : [t, libText(S, e)].filter(Boolean).join('\n');
};
// «1к» → 1d6, «2к+2» → 2d6+2, «2d4 + 2» → 2d4+2, «+2» → 2
const diceOf = s => {
  let t = String(s || '')
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/к/gi, 'd')
    .replace(/^\+/, '');
  t = t.replace(/(\d+)d(?!\d)/gi, '$1d6');
  return /^\d+(d\d+)?([+-]\d+)?$/i.test(t) ? t : '';
};
const NUM = '(\\d+\\s*[кd]\\s*\\d*(?:\\s*[+\\-]\\s*\\d+)?|\\+?\\s*\\d+)';
const RE = {
  hpRu: new RegExp(
    `(?:лечит|вылечивает|исцеляет|восстанавливает|восполняет)\\s+${NUM}\\s*(?:ЕЖ|хит[\\wа-яё]*|очк[\\wа-яё]*\\s+здоровья|здоровья)`,
    'i'
  ),
  hpEn: new RegExp(`(?:regains?|restores?|recovers?|heals?)\\s+(?:you\\s+)?(?:for\\s+)?${NUM}\\s*(?:Hit Points|HP|hit points|ОЗ)`, 'i'),
  fpRu: new RegExp(`(?:восстанавливает|лечит|восполняет)\\s+${NUM}\\s*ЕУ`, 'i'),
  fpEn: new RegExp(`(?:regains?|restores?|recovers?)\\s+${NUM}\\s*(?:fatigue|FP)\\b`, 'i'),
  resRu: new RegExp(
    `восстанавлива[\\wа-яё]*\\s+${NUM}\\s*(?:единиц[\\wа-яё]*\\s+|очк[\\wа-яё]*\\s+)?(ман[\\wа-яё]*|ресурс[\\wа-яё]*|ярост[\\wа-яё]*|концентраци[\\wа-яё]*|водоворот[\\wа-яё]*|осколк[\\wа-яё]*|кураж[\\wа-яё]*)`,
    'i'
  ),
  cure: /(?:снима[\wа-яё]*|излечива[\wа-яё]*|нейтрализу[\wа-яё]*|лечит)\s+(?:слаб[\wа-яё]+\s+|сильн[\wа-яё]+\s+)?(яд[\wа-яё]*|отравлени[\wа-яё]*)|(?:neutraliz[\wа-яё]+|cures?|removes?|ends?)\s+(?:the\s+)?(poison|poisoned)\b/i,
  invis: /невидимост|(?:become|becomes|gain[\wа-яё]*)\s+(?:the\s+)?invisible|\binvisibility\b/i,
  buff: /([+\-−]\s*\d+)\s*(СЛ|ЛВ|ИН|ЗД|ЕЖ|ЕУ|Воля|Восприятие|Движение|Скорость)\s+на\s+(\d+\s*[а-яё]+)/i,
  dur: /на\s+(\d+)\s*(сек[\wа-яё]*|мин[\wа-яё]*|час[\wа-яё]*|ч\b)|for\s+(\d+)\s*(round|minute|hour|day)s?/i,
};
// распознанные эффекты: [{ k: 'hp'|'fp'|'res'|'cure'|'cond'|'text', ... }]
function parse(text, name = '') {
  const t = String(text || ''),
    all = `${name}\n${t}`,
    out = [];
  const r1 = RE.resRu.exec(t);
  if (r1) {
    const ex = (/кроме\s+([^.]+)/i.exec(t) || [])[1] || '';
    out.push({
      k: 'res',
      expr: diceOf(r1[1]),
      name: /ман/i.test(r1[2]) ? 'Мана' : /ресурс/i.test(r1[2]) ? '' : r1[2],
      any: /или другого ресурса/i.test(t) || /ресурс/i.test(r1[2]),
      except: ex
        ? ex
            .split(/,|\sи\s/)
            .map(x =>
              x
                .trim()
                .replace(/[ыиа]$/, '')
                .toLowerCase()
            )
            .filter(Boolean)
        : [],
    });
  }
  const f1 = RE.fpRu.exec(t) || RE.fpEn.exec(t);
  if (f1) out.push({ k: 'fp', expr: diceOf(f1[1]) });
  const h1 = RE.hpRu.exec(t) || RE.hpEn.exec(t);
  if (h1) out.push({ k: 'hp', expr: diceOf(h1[1]) });
  if (RE.cure.test(all)) out.push({ k: 'cure', cond: 'poisoned' });
  if (RE.invis.test(all) && !/снима|neutraliz/i.test(all)) out.push({ k: 'cond', cond: 'invisible' });
  const b = RE.buff.exec(t);
  if (b) out.push({ k: 'text', text: `${b[1].replace('−', '-')} ${b[2]} на ${b[3]}` });
  const d = RE.dur.exec(t);
  const dur = d ? (d[1] ? `${d[1]} ${d[2]}` : `${d[3]} ${d[4]}`) : '';
  return out.filter(x => (x.k !== 'hp' && x.k !== 'fp' && x.k !== 'res' ? true : !!x.expr)).map(x => ({ ...x, dur }));
}
// какие эффекты у предмета: сохраненный выбор игрока, иначе по тексту
const effectsOf = (S, e) => {
  if (e && e.use && e.use.list) return e.use.list;
  return parse(fullText(S, e), e && e.name);
};
// предмет — расходник: по названию, группе, виду или по тому, что в тексте нашелся эффект
function usable(S, e) {
  if (!e || (e.weapons || []).length || e.mag) return false;
  const kind = [e.name, e.ru, e.grp, e.cat, e.type, ...(e.tags || [])].filter(Boolean).join(' ');
  if (WEAPONISH.test(String(e.type || '')) && !/potion|зель/i.test(kind)) return false;
  return !!(e.use || CONSUMABLE.test(kind) || effectsOf(S, e).some(x => x.k !== 'text'));
}
const chOf = async cid => {
  if (cid) return (G$.Basket && G$.Basket.charFor(cid)) || (G$.Quick && G$.Quick.charOf && G$.Quick.charOf(cid)) || api.charLoad(cid);
  const st = G$.state;
  return st && st.char;
};
const say = (ch, text) => G$.Chat && G$.Chat.add({ kind: 'sys', who: (ch && ch.name) || 'Предмет', text, vis: 'open' });
const roll = expr => {
  if (!expr) return { n: 0, txt: '' };
  if (/^\d+$/.test(expr)) return { n: Number(expr), txt: expr };
  const r = rollExpr(expr),
    dice = r.parts
      .filter(p => p.r)
      .map(p => `[${p.r.join('+')}]`)
      .join(' ');
  return { n: Math.max(0, r.total), txt: `${expr}${dice ? ' ' + dice : ''} = ${r.total}` };
};
// ---------- окна ----------
const ask = (html, wide) =>
  new Promise(res => {
    const R = G$.Rules;
    if (!R || !R.modal) return res(null);
    const box = R.modal(html, wide ? 'wide' : '');
    let done = false;
    const fin = v => {
      if (done) return;
      done = true;
      const m = box.closest('#mdl');
      if (m) m.remove();
      res(v);
    };
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-uv]');
      if (b) fin(b.dataset.uv);
      if (e.target.closest('[data-uok]')) fin({ box });
      if (e.target.closest('[data-ucancel]')) fin(null);
    });
    const obs = new MutationObserver(() => {
      if (!document.contains(box)) {
        obs.disconnect();
        fin(null);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });
// какой запас пополнить: запасы персонажа без исключенных, при единственном — без вопроса
async function pickRes(ch, ef) {
  const D = ch.data,
    ban = (ef.except || []).map(x => x.toLowerCase()),
    R = (D.res || []).filter(r => r.rsv && !ban.some(b => String(r.name).toLowerCase().startsWith(b))),
    want = ef.name && !ef.any ? R.filter(r => String(r.name).toLowerCase().startsWith(ef.name.toLowerCase())) : [],
    cands = want.length
      ? want
      : ef.any || !ef.name
        ? R
        : R.filter(r => String(r.name).toLowerCase().startsWith(String(ef.name).toLowerCase()));
  if (cands.length === 1) return cands[0].name;
  if (!cands.length) {
    const v = await ask(
      HTM`<h2>Нет подходящего запаса</h2><p class="small muted">У персонажа нет запаса «${esc(ef.name || 'маны')}». Восстановить ЕУ вместо этого?</p>\
        <div class="row gap"><button type="button" class="btn" data-uv="fp">Восстановить ЕУ</button><button type="button" class="btn ghost" data-ucancel="1">Отмена</button></div>`
    );
    return v;
  }
  return ask(
    HTM`<h2>Какой ресурс восстановить?</h2><p class="small muted">Предмет подходит нескольким запасам персонажа.</p><div class="row gap wrap">${cands
      .map(
        r =>
          HTM`<button type="button" class="btn" data-uv="${esc(r.name)}">${esc(r.name)} <small>${Number(r.v) || 0}/${r.max}</small></button>`
      )
      .join('')}${''}<button type="button" class="btn ghost" data-ucancel="1">Отмена</button></div>`
  );
}
// «Что дает предмет?»: ручной ввод, запоминается на предмете
async function manual(ch, e, text) {
  const D = ch.data,
    res = (D.res || []).filter(r => r.rsv);
  const v = await ask(
    HTM`<h2>Что дает предмет?</h2><p class="small muted">${esc(e.name || 'Предмет')}: в описании нет эффекта, который приложение может посчитать само. Укажи, что должно произойти; выбор запомнится на этом предмете.</p>${
      text ? `<p class="small muted">${esc(text.slice(0, 260))}</p>` : ''
    }\
      <label class="f">Эффект<select data-uk><option value="hp">Лечение (ЕЖ / ОЗ)</option><option value="fp">Восстановить ЕУ</option>${res.length ? '<option value="res">Восстановить запас сил</option>' : ''}<option value="cure">Снять яд</option><option value="invis">Невидимость</option><option value="none">Только потратить (эффект применю сам)</option></select></label>\
      <label class="f">Сколько (число или кубы: 5, 2d6+1, 2к)<input data-ue value="1"></label>\
      ${res.length ? `<label class="f">Запас<select data-ur>${res.map(r => `<option>${esc(r.name)}</option>`).join('')}</select></label>` : ''}\
      <div class="row gap"><button type="button" class="btn" data-uok="1">Применить</button><button type="button" class="btn ghost" data-ucancel="1">Отмена</button></div>`
  );
  if (!v || !v.box) return null;
  const k = v.box.querySelector('[data-uk]').value,
    expr = diceOf(v.box.querySelector('[data-ue]').value),
    rn = v.box.querySelector('[data-ur]');
  const list =
    k === 'hp' || k === 'fp'
      ? expr
        ? [{ k, expr }]
        : []
      : k === 'res'
        ? [{ k: 'res', expr: expr || '1', name: rn ? rn.value : '', any: false, except: [] }]
        : k === 'cure'
          ? [{ k: 'cure', cond: 'poisoned' }]
          : k === 'invis'
            ? [{ k: 'cond', cond: 'invisible' }]
            : [{ k: 'text', text: 'эффект применяется вручную' }];
  if (!list.length) {
    toast('Впиши число или кубы', 'bad');
    return null;
  }
  e.use = { list };
  return list;
}
// на кого: если на столе отмечена другая цель
async function pickTarget(ch, tid) {
  const T = (typeof hurtTargets === 'function' && hurtTargets()) || [],
    me = TS.sc && (TS.sc.tokens || []).find(t => (tid && t.id === tid) || (t.charId && t.charId === ch.id)),
    other = T.filter(t => t !== me);
  if (!other.length) return { self: true, tok: me || null };
  const v = await ask(
    HTM`<h2>На кого применить?</h2><div class="row gap wrap"><button type="button" class="btn" data-uv="self">На себя (${esc((me && me.name) || ch.name)})</button>${other
      .map(t => HTM`<button type="button" class="btn ghost" data-uv="${esc(t.id)}">${esc(t.name || 'Цель')}</button>`)
      .join('')}<button type="button" class="btn ghost" data-ucancel="1">Отмена</button></div>`
  );
  if (!v) return null;
  if (v === 'self') return { self: true, tok: me || null };
  return { self: false, tok: other.find(t => t.id === v) };
}
// ---------- применение ----------
const gname = (S, d) => (S && S.engine === 'gurps4' ? 'gurps' : '');
const tokenOfChar = ch => TS.sc && (TS.sc.tokens || []).find(t => t.charId === ch.id);
// лечение: на столе у токена — единым путем стола (всплывающее число, шкалы), иначе движком системы
function healHp(S, ch, n, tok) {
  const t = tok || tokenOfChar(ch);
  if (t && G$.Table && G$.Table.kit && G$.Table.kit.hpTok && TS.sc && !TS.player) {
    G$.Table.kit.hpTok(t, n, true);
    return;
  }
  const E = G$.Sys.eng(S);
  if (E && E.hurt) E.hurt(S, ch.data, -n);
}
function condEng(S) {
  return S.engine === 'gurps4'
    ? 'gurps4'
    : S.engine === 'dnd5' || S.id === 'dnd2024'
      ? 'dnd2024'
      : S.id === 'pf2e'
        ? 'pf2e'
        : S.engine || 'gurps4';
}
async function applyOn(S, ch, tok, ef, it) {
  const lines = [],
    D = ch ? ch.data : null,
    cond = G$.Conds;
  for (const x of ef) {
    if (x.k === 'hp') {
      const r = roll(x.expr);
      if (tok && !ch) {
        if (G$.Table && G$.Table.kit && G$.Table.kit.hpTok) G$.Table.kit.hpTok(tok, r.n, true);
      } else healHp(S, ch, r.n, tok);
      lines.push(`лечение ${r.n} (${r.txt})`);
    } else if (x.k === 'fp') {
      const r = roll(x.expr);
      if (D && G$.GURPS4 && S.engine === 'gurps4') {
        const was = G$.GURPS4.calc(D).fp - (Number(D.fpLost) || 0);
        G$.GURPS4.hurt(S, D, -r.n, 'fp');
        const now = G$.GURPS4.calc(D).fp - (Number(D.fpLost) || 0);
        lines.push(`ЕУ +${Math.max(0, now - was)} (${r.txt})${now - was < r.n ? ', лишнее пропало' : ''}`);
      } else lines.push('ЕУ у этой системы нет');
    } else if (x.k === 'res' && D) {
      const r = roll(x.expr);
      let name = await pickRes(ch, x);
      if (name === null || name === undefined) return null;
      if (name === 'fp') {
        if (G$.GURPS4 && S.engine === 'gurps4') {
          const was = G$.GURPS4.calc(D).fp - (Number(D.fpLost) || 0);
          G$.GURPS4.hurt(S, D, -r.n, 'fp');
          lines.push(`ЕУ +${G$.GURPS4.calc(D).fp - (Number(D.fpLost) || 0) - was} (${r.txt})`);
        }
        continue;
      }
      const q = (D.res || []).find(z => z.name === name);
      if (q) {
        const was = Number(q.v) || 0,
          max = q.max !== '' && q.max != null ? Number(q.max) : Infinity;
        q.v = Math.min(max, was + r.n);
        lines.push(`${q.name} +${q.v - was} (${r.txt}), ${q.v}/${q.max}${q.v - was < r.n ? ', лишнее пропало' : ''}`);
      }
    } else if (x.k === 'cure' && cond) {
      const h = D || tok;
      if (h && cond.has(h, x.cond)) {
        cond.remove(h, x.cond);
        lines.push('яд снят');
      } else lines.push('яда не было');
    } else if (x.k === 'cond' && cond) {
      const h = D || tok;
      if (h) {
        cond.has(h, x.cond) || cond.add(condEng(S), h, x.cond);
        lines.push(`${x.cond === 'invisible' ? 'невидимость' : x.cond}${x.dur ? ' на ' + x.dur + ' (срок отслеживай сам)' : ''}`);
      }
    } else if (x.k === 'text') lines.push(x.text);
  }
  void it;
  return lines;
}
// перерисовать стол после правки токена или персонажа
const refresh = () => {
  const K = G$.Table && G$.Table.kit;
  if (K && TS.sc && TS.root && TS.root.isConnected) {
    if (K.panel) K.panel();
    if (K.draw) K.draw();
  }
};
let last = null; // { ch, snap, tok, tsnap, name } — последнее применение, для отмены
async function use(cid, i, tid) {
  const ch = await chOf(cid);
  if (!ch) return toast('Персонаж не найден', 'bad');
  const S = G$.Sys.now(ch.system) || (await G$.Sys.get(ch.system)),
    e = (ch.data.equip || [])[Number(i)];
  if (!e) return;
  if (Inv.qty(e) < 1) return toast('Предмет закончился', 'bad');
  let ef = effectsOf(S, e);
  if (!ef.length) {
    ef = await manual(ch, e, fullText(S, e));
    if (!ef) return;
  }
  const tg = await pickTarget(ch, tid);
  if (!tg) return;
  const tch = tg.self ? ch : tg.tok && tg.tok.charId ? (await chOf(tg.tok.charId)) || null : null,
    // снимок для отмены: данные персонажа (и цели), хиты и состояния токенов-статистов
    snap = {
      ch,
      data: JSON.parse(JSON.stringify(ch.data)),
      tch: tch && tch !== ch ? tch : null,
      tdata: tch && tch !== ch ? JSON.parse(JSON.stringify(tch.data)) : null,
      tok: tg.tok && !tg.tok.charId ? tg.tok : null,
      tsnap: tg.tok && !tg.tok.charId ? JSON.parse(JSON.stringify({ hp: tg.tok.hp, conds: tg.tok.conds || [] })) : null,
    };
  const lines = await applyOn(tch ? G$.Sys.now(tch.system) || S : S, tch, tg.tok, ef, e);
  if (!lines) {
    // отказ в выборе ресурса: вернуть как было
    ch.data = snap.data;
    return;
  }
  const k = e.qty != null || e.quantity == null ? 'qty' : 'quantity';
  e[k] = Math.max(0, Inv.qty(e) - 1);
  const target = tg.self ? '' : ` → ${(tg.tok && tg.tok.name) || (tch && tch.name) || 'цель'}`;
  say(ch, `${ch.name} использует «${e.name}»${target}: ${lines.join('; ') || 'эффект в описании предмета'}`);
  last = { ...snap, name: e.name };
  if (G$.SpellCast) G$.SpellCast.persist(ch);
  if (tch && tch !== ch && G$.SpellCast) G$.SpellCast.persist(tch);
  refresh();
  bar(`Использовано: ${e.name}`);
}
function undo() {
  if (!last) return;
  const L = last;
  last = null;
  L.ch.data = L.data;
  if (L.tch) L.tch.data = L.tdata;
  if (L.tok && L.tsnap) {
    L.tok.hp = L.tsnap.hp;
    L.tok.conds = L.tsnap.conds;
  }
  if (G$.SpellCast) {
    G$.SpellCast.persist(L.ch);
    if (L.tch) G$.SpellCast.persist(L.tch);
  }
  refresh();
  say(L.ch, `Отменено использование «${L.name}»`);
  toast('Использование отменено');
}
// плашка «Использовано … Отменить» на несколько секунд
let barT = 0;
function bar(text) {
  document.getElementById('useBar')?.remove();
  const b = document.createElement('div');
  b.id = 'useBar';
  b.className = 'use-bar';
  b.innerHTML = `<span>${esc(text)}</span><button type="button" data-uundo="1">Отменить</button>`;
  document.body.append(b);
  clearTimeout(barT);
  barT = setTimeout(() => b.remove(), 12000);
}
// ---------- кнопка ----------
// html кнопки для строки инвентаря; cid — id персонажа (пусто: открытый лист), tid — токен на столе
function btn(S, e, i, cid = '', tid = '') {
  if (!usable(S, e)) return '';
  const ef = effectsOf(S, e),
    tip = ef.length
      ? ef
          .map(x =>
            x.k === 'hp'
              ? `лечит ${x.expr}`
              : x.k === 'fp'
                ? `ЕУ ${x.expr}`
                : x.k === 'res'
                  ? `${x.name || 'ресурс'} ${x.expr}`
                  : x.k === 'cure'
                    ? 'снимает яд'
                    : x.k === 'cond'
                      ? 'невидимость'
                      : x.text
          )
          .join('; ')
      : 'эффект не распознан: окно спросит, что дает предмет';
  const no = Inv.qty(e) < 1;
  return `<button type="button" class="ib use-b" data-use="${i}" data-ucid="${esc(cid)}" data-utid="${esc(tid)}"${no ? ' disabled' : ''} title="Использовать: ${esc(tip)}">⚗</button>`;
}
document.addEventListener(
  'click',
  e => {
    const u = e.target.closest && e.target.closest('[data-uundo]');
    if (u) {
      e.preventDefault();
      u.closest('#useBar')?.remove();
      return undo();
    }
    const b = e.target.closest && e.target.closest('[data-use]');
    if (!b || b.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    use(b.dataset.ucid, b.dataset.use, b.dataset.utid).catch(err => toast('Использование: ' + err, 'bad'));
  },
  true
);
// список расходников персонажа токена для панели токена на столе: имя, количество и кнопка «Использовать»
function tokenList(t, ch) {
  if (!ch || !ch.data) return '';
  const S = G$.Sys.now(ch.system);
  if (!S) return '';
  const rows = (ch.data.equip || [])
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => usable(S, e))
    .slice(0, 12)
    .map(
      ({ e, i }) =>
        `<div class="tb-use-r"><span>${esc(e.name)} <small class="muted">×${Inv.qty(e)}</small></span>${btn(S, e, i, ch.id, t.id)}</div>`
    );
  return rows.length
    ? `<details class="tb-use"><summary>Расходники <small class="muted">· ${rows.length}</small></summary>${rows.join('')}</details>`
    : '';
}
const ItemUse = { tokenList, btn, usable, parse, effectsOf, use, undo, diceOf, fullText };
void gname;
reg({ ItemUse: () => ItemUse });
export { ItemUse };
