import { $, HTM, dmgMin, esc, gurpsHurt, icon, rollAny, rollLog, toast } from './util.js';
import { G$ } from './reg.js';
import { Books } from './books.js';
import { sysCap } from './sys-ui.js';
// Лист GURPS: окно травмы, бросок защиты, урона и техник, кнопки справа от листа
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGRolls(X) {
  function injuryDialog() {
    const c = X.calc(),
      last = (typeof rollLog !== 'undefined' && rollLog[0] && /^Урон/.test(rollLog[0].title) && Number(rollLog[0].total)) || '';
    // малое окно у кнопки: сверху — то, что нужно каждый раз (урон, тип, место, СП), редкие поправки — под «Подробнее»
    const box = G$.Rules.pop(
      HTM`<h2>Получить урон</h2><div class="pop-g"><label class="f" data-tip="Базовый урон: результат броска урона">Урон<input type="number" min="0" data-ij="dmg" value="${last}">\
        </label><label class="f">Тип урона<select data-ij="type">${Object.entries(X.DT)
          .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
          .join('')}</select>\
        </label>
      <label class="f">Куда попали<select data-ij="loc">${Object.entries(X.LOC)
        .map(([k, n]) => `<option value="${k}">${n}</option>`)
        .join('')}</select>\
        </label>
      <label class="f" data-tip="СП цели в этом месте: подставляется с листа, число можно поправить">СП в этом месте<input type="number" min="0" data-ij="dr" value="0"></label></div>
      <div class="ij-r"></div>
      <div class="row gap pop-act"><button type="button" class="btn" data-ijok="1">${icon('check')}\
        Применить</button>\
        <label class="chk"><input type="checkbox" data-ijshock checked><span>добавить шок</span></label></div>
      <details class="pop-more"><summary>Подробнее: делитель брони, уязвимость, взрыв</summary><div class="pop-g">\
        <label class="f">Делитель брони<select data-ij="div">${[1, 2, 3, 5, 10, 100]
          .map(n => `<option value="${n}">${n === 1 ? 'нет' : '(' + n + ')'}</option>`)
          .join('')}</select>\
        </label>
      <label class="f">Усиленное СП, уровень<input type="number" min="0" max="5" data-ij="hardened" value="0">\
        </label>
      <label class="f">Броня в этом месте<select data-ij="flex"><option value="0">жесткая или нет</option>\
        <option value="1">гибкая (тупая травма)</option></select></label>
      <label class="f">Уязвимость к этому урону<select data-ij="vuln">\
        <option value="1">нет</option><option value="2">×2</option><option value="3">×3</option><option value="4">×4</option>\
        </select></label>
      <label class="f">Устойчивость к ранениям<select data-ij="tol"><option value="">нет</option>\
        <option value="unliving">неживой</option><option value="homog">однородный</option><option value="diffuse">рассеянный</option>\
        </select></label>
      <label class="f">Дальше половинной дистанции<select data-ij="half"><option value="0">нет</option>\
        <option value="1">да, урон вдвое меньше</option></select></label>
      <label class="f">Взрыв: ярдов от центра (0 — не взрыв)<input type="number" min="0" \
        data-ij="expl" value="0"></label></div>
      <p class="small muted">По GURPS Basic Set: \
        множители типа урона (с. B379), части тела (B398–399), шок и тяжелая рана (B419–420). Гибкая броня, взрывы и уязвимости не учитываются.</p></details>`
    );
    const get = () => {
      const o = {};
      box.querySelectorAll('[data-ij]').forEach(i => (o[i.dataset.ij] = i.value));
      return o;
    };
    // СП подставляется с листа: надетые доспехи на выбранной части тела против этого типа урона; число можно поправить
    const fillDr = () => {
      const o = get(),
        el = box.querySelector('[data-ij="dr"]');
      if (el && X.G.DRLOC[o.loc]) el.value = X.G.drAt(X.D, o.loc, o.type);
      // гибкая броня и устойчивость к травмам тоже берутся с листа
      const P = X.G.targetProps(X.D, o.loc),
        fx = box.querySelector('[data-ij="flex"]'),
        tl = box.querySelector('[data-ij="tol"]');
      if (fx) fx.value = P.flex ? '1' : '0';
      if (tl && !tl.dataset.touched) tl.value = P.tol;
    };
    box.querySelectorAll('[data-ij="loc"], [data-ij="type"]').forEach(x => x.addEventListener('change', fillDr));
    fillDr();
    const draw = () => {
      const o = get(),
        r = X.injury(o, c.hp);
      $('.ij-r', box).innerHTML =
        HTM`<p>Пробило броню: <b>${r.pen}</b>${r.blunt ? ' · тупая травма' : ` · множитель ×${r.m}`} · травма: <b class="${r.inj ? 'bad' : ''}">${r.inj}</b> ${r.fat ? 'ЕУ' : 'ЕЖ'} \
          (останется ${r.fat ? c.fp - (X.D.fpLost || 0) - r.inj : c.hp - (X.D.hpLost || 0) - r.inj})</p>
      ${r.shock ? `<p>Шок: −${r.shock} к ЛВ и ИН на следующий ход.</p>` : ''}\
          ${
            r.kdRoll
              ? `<p class="bad">${r.crip ? 'Конечность искалечена. ' : ''}${r.major ? 'Тяжелая рана' : 'Удар с шоком в голову или жизненно важные органы'}: бросок ЗД${r.kd ? ' ' + r.kd : ''}, при провале — оглушение и падение, при провале на 5 и больше — потеря сознания.</p>`
              : ''
          }\
          ${r.note.map(n => `<p class="small muted">${n}</p>`).join('')}`;
    };
    box.oninput = box.onchange = draw;
    draw();
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-ijok]')) return;
      const o = get(),
        r = X.injury(o, c.hp);
      if (!r.inj) {
        $('#mdl').remove();
        return toast('Урон не прошел броню');
      }
      const lines = X.G.hurt(X.S, X.D, r.inj, r.fat ? 'fp' : '') || [];
      if (!r.fat && $('[data-ijshock]', box).checked) X.G.shock(X.D, r.inj, c.hp, X.D.traits, false, r.groinX ? 2 : 1);
      // бросок от падения и оглушения сразу (B420): тяжелая рана или удар с шоком в голову и жизненно важные органы; провал —
      // оглушен и падает, провал на 5 и больше или критический — без сознания (под яростью берсерка броска нет)
      if (r.kdRoll && !r.fat && X.G.majorWound && !G$.Conds.has(X.D, 'berserk')) {
        const mw = X.G.majorWound(X.D, r.kd);
        lines.unshift(`${X.G.kdWhy(r)}: бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${X.G.kdWord(mw)}`);
        X.G.kdApply(X.D, mw);
      }
      $('#mdl').remove();
      const sh = (G$.Conds.has(X.D, 'shock') || {}).n;
      toast(`Травма ${r.inj} ${r.fat ? 'ЕУ' : 'ЕЖ'}${sh && !r.fat ? ', шок −' + sh : ''}`);
      X.woundOut(lines);
      X.save(true);
    });
  }
  // «+» в строке «Общие приемы» (gurps-tech-auto.js): выбор навыка, от которого вложить очки; только подходящие навыки персонажа,
  // требования техники проверяются (не выполнены — кнопка выключена, видно чего нет)
  function techGen(id) {
    const sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0'),
      g = (G$.TechAuto ? G$.TechAuto.general(X.S, X.D, X.calc()) : []).find(x => x.id === id);
    if (!g) return toast('Техника уже недоступна', 'bad');
    const box = G$.Rules.modal(
      HTM`<h2>${esc(g.ru)}: вложить очки</h2><p class="muted small">${esc(g.phRu)} ${sg(g.mod)}${g.limit != null ? `, не выше навыка ${sg(g.limit)}` : ''}. От какого навыка покупать технику?</p><div class="g-defl">${g.items
        .map(
          a =>
            HTM`<div class="g-defr"><span><b>${esc(a.parRu)}</b> <small class="muted">ур. ${a.lvl}${a.miss.length ? ` · нужно: ${esc(a.miss.join(', '))}` : ''}</small></span><button type="button" class="btn ghost sm" data-gtqadd="${esc(a.key)}"${a.miss.length ? ' disabled' : ''}>Вложить очки</button></div>`
        )
        .join('')}</div>`
    );
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-gtqadd]');
      if (!b) return;
      const r = G$.TechAuto.toBought(X.S, X.D, b.dataset.gtqadd);
      if (!r) return toast('Вложить очки нельзя', 'bad');
      (X.D.skills = X.D.skills || []).push(r);
      G$.Rules.close();
      toast(
        `Техника «${X.G.ruName(X.S, 's', r) || r.name}» от «${X.G.ruName(X.S, 's', r.default.name) || r.default.name}»: ${r.points} оч.`
      );
      X.save(true);
    });
    const f = box.querySelector('[data-gtqadd]:not([disabled])');
    if (f) f.focus();
  }
  // бросок навыка по умолчанию (по мотивам gurps-instant-defaults): навыки библиотеки, которых нет на листе,
  // уровень — лучший из умолчаний (атрибут или навык на листе с поправкой, B173); нет умолчания — бросить нельзя
  function defRoll() {
    const c = X.calc(),
      have = new Set((X.D.skills || []).filter(s => (Number(s.points) || 0) > 0).map(s => s.name)),
      lib = ((X.S.lib || {}).skills || []).filter(x => !x.tech && !/@/.test(x.name) && !have.has(x.name)),
      rows = lib
        .map(x => {
          const r = X.G.skillLevel(X.D, { ...x, points: 0, specialization: x.specialization || '' }, c);
          return { x, r, ru: X.G.ruName(X.S, 's', x) || x.name };
        })
        .filter(o => o.r && o.r.lvl != null)
        .sort((a, b) => a.ru.localeCompare(b.ru, 'ru'));
    const box = G$.Rules.modal(
      HTM`<h2>Бросок по умолчанию</h2><p class="muted small">Навыки, которых нет на листе: уровень по умолчанию (Basic Set, с. 173). Поиск по-русски и по-английски.</p><input type="search" class="g-defq" placeholder="Начни печатать: Лазание, Climbing…" aria-label="Поиск навыка"><div class="g-defl"></div>`,
      'wide'
    );
    const L = box.querySelector('.g-defl'),
      q = box.querySelector('.g-defq');
    const draw = () => {
      const k = q.value.trim().toLowerCase(),
        F = rows.filter(o => !k || o.ru.toLowerCase().includes(k) || o.x.name.toLowerCase().includes(k)).slice(0, 60);
      L.innerHTML = F.length
        ? F.map(
            o =>
              HTM`<div class="g-defr"><span><b>${esc(o.ru)}</b>${o.ru !== o.x.name ? ` <small class="muted">${esc(o.x.name)}</small>` : ''}${
                o.x.reference ? ` <small class="muted">${Books.refHtml(o.x.reference)}</small>` : ''
              }</span>${X.R(o.ru + ' (по умолчанию)', o.r.lvl, 'skill', String(o.r.attr || '').toLowerCase())}<button type="button" class="x" data-gdefinfo="${esc(o.x.name)}" data-tip="Описание в компендиуме" aria-label="Описание в компендиуме">?</button></div>`
          ).join('')
        : '<p class="muted small">Ничего не нашлось или у навыка нет умолчания.</p>';
    };
    q.addEventListener('input', draw);
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-gdefinfo]');
      if (b) G$.Rules.compendium(b.dataset.gdefinfo, 'skill', { side: true });
    });
    draw();
    q.focus();
  }
  // урон: "2d+1 cut" → бросок
  function rollDmg(str, title) {
    const m = String(str).match(/(\d+)d([+-]\d+)?(?:x(\d+))?/);
    if (!m) return toast('Не понял урон: ' + str, 'bad');
    rollAny({
      kind: 'expr',
      title: 'Урон: ' + title,
      expr: m[3] ? `(${m[1]}d6${m[2] || ''})*${m[3]}` : `${m[1]}d6${m[2] || ''}`,
      ...dmgMin(str),
      // тип и делитель брони: «Нанести» в чате считает травму по СП цели и части тела
      hurt: gurpsHurt(str, 'torso'),
      ...(X.C && X.C.id ? { cid: X.C.id } : {}),
    });
  }
  // поиск среди заклинаний листа: строки прячутся на месте, без перерисовки (ввод не теряет фокус)
  document.addEventListener('input', e => {
    const f = e.target.closest && e.target.closest('[data-spq]');
    if (!f) return;
    (X.G.spellFilter = X.G.spellFilter || { q: '', col: '' }).q = f.value;
    const q = f.value.trim().toLowerCase(),
      blk = f.closest('.blk');
    if (blk) blk.querySelectorAll('tr[data-grec]').forEach(r => (r.hidden = !!q && !r.textContent.toLowerCase().includes(q)));
  });
  // кнопки окон персонажа в боковой колонке листа (Tpl.rail, рядом с «Токен» и «Лавка»; аудит 5, 14.12.2026), в обоих видах:
  // книга профессий — у систем с ремеслом (caps crafts, АвПП; как «Ремесло» в меню), книга заклинаний — когда у персонажа есть
  // заклинания (как кнопка data-sbook во вкладке «Магия»)
  function railX() {
    if (!X.C || !X.C.id) return '';
    const cid = esc(X.C.id);
    return (
      (sysCap(X.S, 'crafts') && G$.ProfWin
        ? `<button type="button" class="srail-shop" data-qol="profs" data-cid="${cid}">${icon('u-alchemy')}<span>Профессии</span></button>`
        : '') +
      ((X.D.spells || []).length
        ? `<button type="button" class="srail-shop" data-sbook="${cid}">${icon('u-spellbook')}<span>Книга заклинаний</span></button>`
        : '')
    );
  }
  return { injuryDialog, techGen, defRoll, rollDmg, railX };
}
export { makeGRolls };
