import { HTM, $, esc, toast } from './util.js';
import { DND } from './engine-dnd.js';
import { Modal } from './modal.js';
import { SysUi } from './sys-ui.js';
// Окно «Уровень» D&D: класс (мультикласс с проверкой требований), хиты, повышение характеристик или черта, подкласс.
// До 22.12.2026 жило в движке engine-dnd.js: движок окон не открывает (аудит 8, С3). Ленивый модуль: SysUi.of(S).levelUp.
// VTT Workshop © Sardor Isakhodjaev
const { AB, ABN, ABR, calc, cls, featPre, featRu, isAsi, isSub, levels, lib, mcCheck, nm, ru, subRu } = DND;
async function levelUp(c, S, save) {
  const L = await lib(S),
    d = c.data,
    st = { cls: (d.hist[0] || {}).cls || '', hp: '', mode: 'asi', a1: 'str', a2: 'dex', feat: '' };
  const box = Modal.open('<h2>Уровень</h2><div class="dlv"></div>', 'wide');
  const draw = () => {
    const C = calc(S, d),
      lv = levels(d),
      k = cls(L, st.cls),
      nl = (lv[st.cls] || 0) + 1,
      newMc = st.cls && !lv[st.cls] && d.hist.length;
    const mcList = newMc && k ? [st.cls, ...Object.keys(lv)].map(id => [id, mcCheck(L, id, C.sc)]) : [],
      mcOk = mcList.every(([, r]) => r.ok);
    // что дает новый уровень по магии: ячейки, заговоры, подготовленные; заклинания нового круга на выбор
    const C2 = k && C.total < 20 ? calc(S, { ...d, hist: [...d.hist, { cls: st.cls }] }) : null,
      top = X => Math.max(0, ...X.slots.map((n, i) => (n ? i + 1 : 0)), ...(X.pact || []).map((n, i) => (n ? i + 1 : 0))),
      cOf = (X, key) => X.cast.reduce((n, x) => n + x[key], 0);
    const mg = C2
      ? {
          slots: C2.slots.map((n, i) => [i + 1, C.slots[i] || 0, n]).filter(([, a, b]) => b !== a),
          pact: JSON.stringify(C2.pact || []) !== JSON.stringify(C.pact || []) ? C2.pact : null,
          c0: cOf(C, 'cantrips'),
          c1: cOf(C2, 'cantrips'),
          p0: cOf(C, 'prepared'),
          p1: cOf(C2, 'prepared'),
          top0: top(C),
          top1: top(C2),
        }
      : null;
    const pickPool =
      mg && k.cast && (mg.top1 > mg.top0 || mg.c1 > mg.c0 || mg.p1 > mg.p0)
        ? (L.spells || []).filter(
            s =>
              s.classes.includes(k.id) &&
              !(d.spells || []).includes(s.id) &&
              (s.level ? s.level === mg.top1 && mg.p1 > mg.p0 : mg.c1 > mg.c0)
          )
        : [];
    st.pick = (st.pick || []).filter(id => pickPool.some(s => s.id === id));
    $('.dlv', box).morphHTML = HTM`<p>Сейчас: ${
      Object.entries(lv)
        .map(
          ([id, l]) =>
            HTM`${ru(id)} ${l}${(d.subs || {})[id] ? ' (' + esc(subRu(cls(L, id).subs.find(s => s.id === d.subs[id]))) + ')' : ''}`
        )
        .join(' / ') || '—'
    } \
      · всего ${C.total}</p>
      ${
        C.total >= 20
          ? '<p class="muted">Достигнут 20 уровень.</p>'
          : HTM`<h3>Новый уровень ${C.total + 1}</h3><label class="f">Класс<select data-lc="cls">${L.classes
              .map(
                x =>
                  HTM`<option value="${x.id}"${x.id === st.cls ? ' selected' : ''}>${ru(x.id, x.name)}${
                    lv[x.id] ? ' — ' + lv[x.id] + ' → ' + (lv[x.id] + 1) : d.hist.length ? ' — мультикласс' : ''
                  }\
                    </option>`
              )
              .join('')}\
            </select>\
            </label>
      ${
        newMc && k
          ? `<p class="${mcOk ? 'muted' : 'bad'} dlv-mc">Требования мультикласса: ${mcList
              .map(([id, r]) => `${ru(id)} — ${esc(r.txt)}${r.ok ? ' (выполнено)' : ' (не хватает)'}`)
              .join('; ')}.</p>`
          : ''
      }
      \
            ${
              k
                ? HTM`<p class="muted dlv-ft">${
                    k.levels[nl - 1].f
                      .map(f => L.features[f])
                      .filter(Boolean)
                      .map(f => `<span data-tip="${esc(f.name)}">${esc(featRu(f.name))}</span>`)
                      .join(', ') || 'Новых особенностей нет'
                  }</p>
      ${
        mg && (mg.slots.length || mg.pact || mg.c1 !== mg.c0 || mg.p1 !== mg.p0)
          ? `<p class="dlv-mg">Магия: ${[
              ...mg.slots.map(([l, a, b]) => `ячейки ${l} круга ${a} → ${b}${a ? '' : ' (новый круг)'}`),
              mg.pact ? `магия договора: ${mg.pact.filter(Boolean).join(', ')} яч.` : '',
              mg.c1 !== mg.c0 ? `заговоров ${mg.c0} → ${mg.c1}` : '',
              mg.p1 !== mg.p0 ? `подготовленных ${mg.p0} → ${mg.p1}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}</p>`
          : ''
      }
      ${
        pickPool.length
          ? HTM`<details class="pickbox dlv-pick" open><summary>Взять заклинания (${[mg.p1 > mg.p0 ? mg.top1 + ' круг' : '', mg.c1 > mg.c0 ? 'заговоры' : ''].filter(Boolean).join(', ')}): выбрано ${st.pick.length}</summary>\
            <div class="dlv-pl">${pickPool
              .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
              .map(
                s =>
                  `<label class="chk small"><input type="checkbox" data-lsp="${s.id}"${st.pick.includes(s.id) ? ' checked' : ''}><span>${esc(nm(S, 'spells', s))} · ${s.level ? s.level + ' круг' : 'заговор'}</span></label>`
              )
              .join('')}</div></details>`
          : ''
      }
      \
                  <label class="f">Хиты за уровень (пусто — среднее ${k.hd / 2 + 1})<input type="number" min="1" max="${k.hd}" data-lc="hp" value="${st.hp}">\
                  </label>
      ${
        isSub(k, nl) && k.subs.length
          ? HTM`<label class="f">Подкласс<select data-lc="sub">${k.subs
              .map(
                s =>
                  `<option value="${s.id}"${st.sub === s.id ? ' selected' : ''} data-tip="${esc(s.name + ' — ' + s.summary)}">${esc(s.ruName || s.name)} — ${esc(s.ruSummary || s.summary)}</option>`
              )
              .join('')}\
            </select>\
            </label>`
          : ''
      }\
                  
      \
                  ${
                    isAsi(k, nl)
                      ? HTM`<h4>Увеличение характеристик или черта</h4><div class="row gap">${[
                          ['asi', '+2 к одной'],
                          ['asi11', '+1 к двум'],
                          ['feat', 'Черта'],
                        ]
                          .map(([m, n]) => `<button type="button" class="pal-i${st.mode === m ? ' on' : ''}" data-lm="${m}">${n}</button>`)
                          .join('')}\
                        </div>
        \
                        ${
                          st.mode === 'feat'
                            ? HTM`<select data-lc="feat"><option value="">— черта —</option>${L.feats
                                .map(f => [f, featPre(S, d, f, (d.hist || []).length + 1)])
                                .map(
                                  ([f, r]) =>
                                    `<option value="${f.id}"${st.feat === f.id ? ' selected' : ''}${r.ok ? '' : ' disabled'}>${esc(nm(S, 'feats', f))} (${f.type})${
                                      r.txt ? ' — нужно: ' + esc(r.txt) + (r.ok ? '' : ', не выполнено') : ''
                                    }</option>`
                                )
                                .join('')}\
                              </select>`
                            : HTM`<div class="row gap"><select data-lc="a1">${AB.map(
                                a => `<option value="${a}"${st.a1 === a ? ' selected' : ''}>${ABN[a]} ${C.sc[a]}</option>`
                              ).join('')}\
                              </select>${
                                st.mode === 'asi11'
                                  ? HTM`<select data-lc="a2">${AB.map(
                                      a => `<option value="${a}"${st.a2 === a ? ' selected' : ''}>${ABN[a]} ${C.sc[a]}</option>`
                                    ).join('')}\
                                    </select>`
                                  : ''
                              }\
                              </div>`
                        }`
                      : ''
                  }\
                  
      \
                  <div class="row gap">\
                  <button type="button" class="btn" data-lup="1"${newMc && !mcOk ? ' disabled' : ''}>Повысить до ${C.total + 1}</button>\
                  </div>`
                : ''
            }`
      }\
      
      \
      ${
        d.hist.length > 1
          ? `<h3>Отмена</h3><button type="button" class="btn ghost sm" data-lundo="1">Отменить последний уровень (${ru(d.hist[d.hist.length - 1].cls)})</button>`
          : ''
      }\
      
      \
      <h3>История уровней</h3>\
      <ol class="grw-l">${d.hist
        .map(
          (h, i) =>
            `<li>${ru(h.cls)}${h.hp ? ` · хиты ${h.hp}` : ''}${
              h.asi
                ? ' · ' +
                  Object.entries(h.asi)
                    .map(([a, n]) => ABR[a] + ' +' + n)
                    .join(', ')
                : ''
            }${
              h.feat
                ? ' · черта ' +
                  esc(
                    nm(
                      S,
                      'feats',
                      L.feats.find(f => f.id === h.feat)
                    ) || h.feat
                  )
                : ''
            }${h.sub ? ' · подкласс' : ''}</li>`
        )
        .join('')}</ol>`;
  };
  box.onchange = e => {
    const t = e.target;
    if (t.dataset.lsp) {
      st.pick = t.checked ? [...new Set([...(st.pick || []), t.dataset.lsp])] : (st.pick || []).filter(x => x !== t.dataset.lsp);
      return draw();
    }
    if (t.dataset.lc) {
      st[t.dataset.lc] = t.value;
      if (t.dataset.lc === 'cls') {
        st.sub = '';
      }
      draw();
    }
  };
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lm) {
      st.mode = b.dataset.lm;
      return draw();
    }
    if (b.dataset.lundo) {
      const h = d.hist.pop();
      if (h && h.sub) delete d.subs[h.cls];
      save();
      toast('Уровень отменен');
      return draw();
    }
    if (b.dataset.lup) {
      const k = cls(L, st.cls),
        nl = (levels(d)[st.cls] || 0) + 1,
        h = { cls: st.cls };
      if (st.hp) h.hp = Math.max(1, Math.min(k.hd, Number(st.hp)));
      if (isSub(k, nl) && k.subs.length) {
        d.subs = d.subs || {};
        d.subs[st.cls] = st.sub || k.subs[0].id;
        h.sub = true;
      }
      if (isAsi(k, nl)) {
        if (st.mode === 'feat') {
          if (!st.feat) return toast('Выбери черту', 'bad');
          h.feat = st.feat;
        } else if (st.mode === 'asi11') {
          if (st.a1 === st.a2) return toast('Выбери две разные характеристики', 'bad');
          h.asi = { [st.a1]: 1, [st.a2]: 1 };
        } else h.asi = { [st.a1]: 2 };
      }
      d.hist.push(h);
      if ((st.pick || []).length) d.spells = [...new Set([...(d.spells || []), ...st.pick])];
      st.pick = [];
      st.hp = '';
      save();
      toast(`Уровень ${d.hist.length}: ${ru(st.cls)} ${nl}`);
      return draw();
    }
  };
  draw();
}
SysUi.register('dnd2024', { levelUp });
export { levelUp };
