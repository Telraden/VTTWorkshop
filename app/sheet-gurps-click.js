import { Campaign } from './campaign.js';
import { G$ } from './reg.js';
import { $, HTM, Inv, askForm, askOk, esc, icon, ok3, rollAny, toast, toastUndo } from './util.js';
import { Wear } from './gurps-wear.js';
import { PtsGrant } from './pts-grant.js';
// Лист GURPS: ветки обработчика нажатий в листе (части onRootClick_N из render в sheet-gurps.js)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeGClick(X) {
  // часть обработчика onRootClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onRootClick_1(e, b) {
    if (!b) return;
    if (Campaign.onClick(b, X.rerender)) return;
    if (G$.Conds.click(b, 'gurps4', X.D, () => X.save(true))) return;
    if (b.dataset.ptab) {
      X.curTab = b.dataset.ptab;
      X.C.lastTab = X.curTab;
      X.save(false);
      return X.rerender();
    }
    if (b.dataset.act === 'portrait') {
      api.imgPick().then(img => {
        if (img) {
          X.C.portrait = img;
          X.save(true);
        }
      });
      return;
    }
    if (b.dataset.gres) {
      // Shift+щелчок — шаг 5
      const [i, n0] = b.dataset.gres.split('|').map(Number),
        n = n0 * (e.shiftKey ? 5 : 1),
        r = X.D.res[i];
      r.v = Math.max(r.min ?? -Infinity, Math.min(r.max === '' || r.max == null ? Infinity : Number(r.max), (Number(r.v) || 0) + n));
      return X.save(true);
    }
    if (b.dataset.gresdel) {
      X.D.res.splice(Number(b.dataset.gresdel), 1);
      return X.save(true);
    }
    if (b.dataset.gresadd) {
      // поля — в окне, на листе только кнопка (решение автора 14.12.2026)
      askForm(
        'Новый ресурс',
        [
          { k: 'name', label: 'Название', ph: 'Например, Мана', req: true, maxlength: 30, reqMsg: 'Впиши название ресурса.' },
          {
            k: 'max',
            label: 'Максимум',
            type: 'number',
            ph: '20',
            min: 0,
            int: true,
            hint: 'Ресурс начнется полным. Пусто — без предела, начнется с 0.',
          },
          {
            k: 'th',
            label: 'Пороги',
            ph: '0: нет сил; 3: мало',
            hint: 'Подпись рядом со счетчиком: число и слово через двоеточие, пороги через точку с запятой.',
          },
        ],
        {
          check: v => {
            const bad = {};
            if ((X.D.res || []).some(r => String(r.name).trim().toLowerCase() === v.name.toLowerCase()))
              bad.name = 'Ресурс с таким названием уже есть.';
            if (v.th && v.th.split(';').some(p => p.trim() && !/^-?\d+(?:\.\d+)?\s*:\s*\S/.test(p.trim())))
              bad.th = 'Каждый порог пиши так: число, двоеточие, подпись. Например: 0: нет сил; 3: мало.';
            return bad;
          },
        }
      ).then(v => {
        if (!v) return;
        (X.D.res = X.D.res || []).push({ name: v.name, v: v.max ?? 0, max: v.max, min: 0, th: v.th });
        X.save(true);
      });
      return;
    }
    if (b.dataset.glost) {
      const [k, n] = b.dataset.glost.split('|');
      // через общий расчет раны: пороги ЕЖ и ЕУ, состояния, ярость берсерка, броски сознания и жизни; Shift+щелчок — шаг 5
      X.woundOut(X.G.hurt(X.S, X.D, Number(n) * (e.shiftKey ? 5 : 1), k === 'fpLost' ? 'fp' : ''));
      return X.save(true);
    }
    if (b.dataset.gdmg) return X.rollDmg(b.dataset.gdmg, b.dataset.gdt);
    if (b.dataset.ginj) return X.injuryDialog();
    if (b.dataset.spc !== undefined) {
      (X.G.spellFilter = X.G.spellFilter || { q: '', col: '' }).col = b.dataset.spc;
      return X.rerender();
    }
    if (b.dataset.gfright) return G$.Fright && X.C && G$.Fright.open([X.C]);
    if (b.dataset.gdrop !== undefined) {
      const it = X.D.equip[b.dataset.gdrop];
      it.equipped = it.equipped === false;
      toast(it.equipped ? `Поднят: ${it.name}` : `Сброшен: ${it.name} — вес не идет в нагрузку`);
      return X.save(true);
    }
    if (b.dataset.gtl) {
      const [i, n] = b.dataset.gtl.split('|'),
        t = X.D.traits[i];
      // шаблонная уровневая черта (Магичность, Запас сил…) повышается, но ниже уровня из шаблона расы или класса (lv0) не опускается
      // (решение автора 12.12.2026: черты расы и класса только прокачиваются)
      if (!t) return;
      let nx = Math.max(1, X.G.lv(t) + Number(n));
      if (X.tplFixed(t)) {
        if (t.lv0 === undefined) t.lv0 = X.G.lv(t);
        if (nx < X.tplFloor(t)) return toast('Ниже уровня, выданного расой или классом, нельзя');
        nx = Math.max(nx, X.tplFloor(t));
      }
      t.levels = nx;
      return X.save(true);
    }
    if (b.dataset.gtmv) {
      const [i, n] = b.dataset.gtmv.split('|').map(Number),
        k = i + n;
      if (k < 0 || k >= X.D.traits.length) return;
      [X.D.traits[i], X.D.traits[k]] = [X.D.traits[k], X.D.traits[i]];
      return X.save(true);
    }
    if (b.dataset.govreset) {
      delete X.D.over;
      return X.save(true);
    }
    // «Своя запись»: пустая заготовка нужного вида и окно правки со всеми полями (как в gmentor)
    if (b.dataset.gnew) return X.G.addCustom(X.S, X.C, b.dataset.gnew, () => X.save(true));
    // заклинания GURPS и АвПП — окно подбора (вкладки школ, фильтры, доступность); остальное — компендиум сбоку
    if (b.dataset.gadd === 'spell' && G$.SpellBrowse)
      return G$.SpellBrowse.open({ S: X.S, c: X.c, mode: 'add', after: () => X.save(true), close: () => X.save(true) });
    if (b.dataset.gadd) return G$.Rules.compendium('', b.dataset.gadd, { side: true });
    if (b.dataset.gdefroll) return X.defRoll();
    if (b.dataset.gdefinfo) return G$.Rules.compendium(b.dataset.gdefinfo, 'skill', { side: true });
    if (b.dataset.gesort) {
      // порядок предметов: по названию (как показано), категории, цене или весу; повторное нажатие ничего не ломает
      const k = b.dataset.gesort,
        nm = x => X.G.ruName(X.S, 'e', x) || x.name || '',
        num = t => Number(String(t ?? '').replace(/[^\d.]/g, '')) || 0,
        key = {
          name: nm,
          // по разделу вещи (АвПП — grp) или первой значимой метке по-русски; «АвПП» и служебные метки не в счет (аудит 4)
          cat: x => {
            const t0 = (x.tags || []).find(t => t !== 'АвПП' && !/^(UsesAmmoType|Money):/.test(t)) || '',
              ru = G$.Rules && G$.Rules.catRu ? G$.Rules.catRu(t0) : t0;
            return (x.grp || ru || '') + ' ' + nm(x);
          },
          price: x => -num(x.value),
          weight: x => -X.G.lbs(x.weight),
        }[k];
      X.D.equip.sort((x, y) => (typeof key(x) === 'number' ? key(x) - key(y) : String(key(x)).localeCompare(String(key(y)), 'ru')));
      return X.save(true);
    }
    if (b.dataset.gend) {
      const [id, v, n] = b.dataset.gend.split('|'),
        r = String(rollAny({ kind: 'gurps', target: Number(v), title: n + ': прийти в себя', noBasket: true })),
        raw = Number(r.split('/')[0]);
      // 3–4 — всегда успех, 17–18 — всегда провал (Basic Set, с. 348)
      if (ok3(raw, Number(v))) {
        G$.Conds.remove(X.D, id);
        toast(n + ' снято');
        return X.save(true);
      }
      return toast('Не удалось: состояние остается');
    }
    // правка на месте (режим «Редактировать»)
    if (b.dataset.gea) {
      const [k, n] = b.dataset.gea.split('|');
      X.D.attrs[k] = (Number(X.D.attrs[k]) || 0) + Number(n);
      return X.save(true);
    }
    // общая техника (Финт от любого навыка ближнего боя): выбор навыка для очков
    if (b.dataset.gtqgen) return X.techGen(b.dataset.gtqgen);
    // доступная техника (gurps-tech-auto.js) → купленная: запись в навыки персонажа с первым шагом очков
    if (b.dataset.gtqbuy) {
      const r = G$.TechAuto && G$.TechAuto.toBought(X.S, X.D, b.dataset.gtqbuy);
      if (!r) {
        const a = G$.TechAuto && G$.TechAuto.list(X.S, X.D).find(x => x.key === b.dataset.gtqbuy);
        return toast(a && a.miss.length ? `Вложить очки нельзя: нужно ${a.miss.join(', ')}` : 'Техника уже недоступна', 'bad');
      }
      (X.D.skills = X.D.skills || []).push(r);
      toast(`Техника «${X.G.ruName(X.S, 's', r) || r.name}»: ${r.points} оч.`);
      return X.save(true);
    }
    if (b.dataset.ges) {
      const [i, n] = b.dataset.ges.split('|'),
        sk = X.D.skills[i],
        p = Number(sk.points) || 0;
      // техника: вложить очки можно, только если выполнены ее требования из данных (решение автора 14.12.2026)
      const miss = sk.tech && Number(n) > 0 && G$.TechAuto ? G$.TechAuto.prereqMiss(X.S, X.D, sk.prereqs) : [];
      if (miss.length) return toast(`Вложить очки нельзя: нужно ${miss.join(', ')}`, 'bad');
      sk.points = sk.tech ? Math.max(0, p + Number(n)) : X.G.skillStep(sk, Number(n) > 0);
      return X.save(true);
    }
    if (b.dataset.gps) {
      const [i, n] = b.dataset.gps.split('|'),
        sp = X.D.spells[i],
        p = Number(sp.points) || 0;
      sp.points = sp.tech ? Math.max(0, p + Number(n)) : X.G.skillStep(sp, Number(n) > 0);
      return X.save(true);
    }
    if (b.dataset.geq) {
      const [i, n] = b.dataset.geq.split('|');
      X.D.equip[i].qty = Math.max(1, (Number(X.D.equip[i].qty) || 1) + Number(n));
      return X.save(true);
    }
    if (b.dataset.gedel) {
      const [k, i] = b.dataset.gedel.split('|');
      const x = X.D[k][i];
      if (!x) return;
      // черта шаблона расы или класса не убирается (решение автора 12.12.2026): меняется только вместе с расой или классом
      if (k === 'traits' && X.tplFixed(x)) return toast('Черту расы или класса убрать нельзя: она меняется вместе с расой или классом');
      // без вопроса: убирается сразу, вернуть — кнопкой в сообщении или Ctrl+Z (история листа)
      const nm = (k === 'equip' && X.G.ruName(X.S, 'e', x)) || x.name;
      if (k === 'equip') X.dropItem(x);
      else X.D[k].splice(Number(i), 1);
      X.save(true);
      toastUndo(`Убрано: «${nm}».`, () => G$.undoChar && G$.undoChar(-1));
      return;
    }
    return X.NEXT;
  }
  // часть обработчика onRootClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onRootClick_2(e, b) {
    // продажа за полцены: одна штука; последняя — вместе с обвесами, содержимое контейнера остается у персонажа
    if (b.dataset.gesell !== undefined)
      return (async () => {
        const x = X.D.equip[Number(b.dataset.gesell)];
        if (!x) return;
        const last = (Number(x.qty) || 1) <= 1,
          A = last ? Inv.atts(X.D.equip, x) : [],
          half = [x, ...A].reduce((n, y) => n + X.G.priceOf(X.S, { ...y, qty: 1 }) * (y === x ? 1 : Number(y.qty) || 1), 0) * 0.5,
          // монеты: полцены округляется вниз до медяка (вещь за 1м продается за бесценок, за 3м — за 1м)
          sum = X.G.mrule(X.S) ? Math.floor(half * 100 + 1e-6) / 100 : half,
          nm = X.G.ruName(X.S, 'e', x) || x.name,
          fmt = v => (X.G.mrule(X.S) ? X.G.coins(v) : '$' + Math.round(v * 100) / 100);
        // предмет без цены продавать не за что — спрашивается, убрать ли его
        if (
          !(await askOk(
            sum > 0
              ? `Продать «${nm}»${A.length ? ' с обвесами' : ''} за ${fmt(sum)}?`
              : half > 0
                ? `Отдать «${nm}»${A.length ? ' с обвесами' : ''} за бесценок? Полцены меньше 1м, денег не прибавится.`
                : `Убрать «${nm}»${A.length ? ' с обвесами' : ''}? Цены у предмета нет, денег не прибавится.`
          ))
        )
          return;
        X.D.money = Math.round(((Number(X.D.money) || 0) + sum) * 100) / 100;
        if (last) X.dropItem(x);
        else x.qty = (Number(x.qty) || 1) - 1;
        toast(`Продано: ${nm}, +${fmt(sum)}`);
        return X.save(true);
      })();
    // вкладки инвентаря, размер надписей, столбцы
    if (b.dataset.getabadd) {
      return (async () => {
        const n = String((await G$.askText('Название вкладки', 'Оружие')) || '').trim();
        if (!n) return;
        X.D.invTabs = [...new Set([...(X.D.invTabs || []), n])];
        X.invView().tab = n;
        X.save(true);
      })();
    }
    if (b.dataset.getabdel !== undefined || (e.target.dataset && e.target.dataset.getabdel !== undefined))
      return (async () => {
        const n = (e.target.dataset.getabdel ?? b.dataset.getabdel) || '';
        if (!(await askOk(`Убрать вкладку «${n}»? Предметы останутся во вкладке «Все».`))) return;
        X.D.invTabs = (X.D.invTabs || []).filter(t => t !== n);
        (X.D.equip || []).forEach(x => {
          if (x.tab === n) delete x.tab;
          if (x.tabs) x.tabs = x.tabs.filter(t => t !== n);
          if (x.tabs && !x.tabs.length) delete x.tabs;
        });
        X.invView().tab = '';
        return X.save(true);
      })();
    if (b.dataset.getab !== undefined) {
      X.invView().tab = b.dataset.getab;
      return X.save(true);
    }
    if (b.dataset.geuntab !== undefined) {
      const x = X.D.equip[Number(b.dataset.geuntab)],
        n = X.invView().tab;
      if (x) {
        x.tabs = (x.tabs || (x.tab ? [x.tab] : [])).filter(t => t !== n);
        delete x.tab;
        if (!x.tabs.length) delete x.tabs;
      }
      return X.save(true);
    }
    if (b.dataset.gskfold !== undefined) {
      const F = X.skFold(),
        g = b.dataset.gskfold;
      F.has(g) ? F.delete(g) : F.add(g);
      // группы «Техник» (tq:…, в наборе — раскрытые): строки уже на месте, меняется только класс — без перерисовки листа
      if (g.startsWith('tq:')) {
        const on = F.has(g),
          tb = b.closest('tbody');
        if (tb) tb.classList.toggle('fold', !on);
        b.setAttribute('aria-expanded', String(on));
        try {
          localStorage.setItem('vtt:skfold', JSON.stringify([...F]));
        } catch (e) {
          /* без запоминания */
        }
        return;
      }
      try {
        localStorage.setItem('vtt:skfold', JSON.stringify([...F]));
      } catch (e) {
        /* без запоминания */
      }
      return X.save(true);
    }
    if (b.dataset.gskv) {
      X.D.skView = b.dataset.gskv;
      return X.save(true);
    }
    if (b.dataset.arslot !== undefined) {
      if (e.target.closest('[data-aroff],[data-aron]')) return;
      const V = X.invView(),
        k = Number(b.dataset.arslot);
      V.slot = V.slot === k ? null : k;
      return X.save(true);
    }
    if (b.dataset.aroff !== undefined) {
      X.D.equip[Number(b.dataset.aroff)].worn = false;
      return X.save(true);
    }
    if (b.dataset.aron) {
      const L = X.D.equip,
        [i] = b.dataset.aron.split('|').map(Number),
        x = L[i];
      if (!x) return;
      // снимается то, что закрывает только места нового предмета (gurps-wear.js, общее с видом «Инвентарь»)
      Wear.wear(X.G, L, x);
      X.invView().slot = null;
      toast('Надето: ' + (X.G.ruName(X.S, 'e', x) || x.name));
      return X.save(true);
    }
    if (b.dataset.gedet !== undefined) {
      const L = X.D.equip,
        a = L[Number(b.dataset.gedet)],
        p = a && Inv.parent(L, a);
      if (!a) return;
      delete a.att;
      a.inside = p ? p.inside || '' : '';
      if (p) {
        L.splice(L.indexOf(a), 1);
        L.splice(L.indexOf(p) + 1, 0, a);
      }
      toast('Снято: ' + (X.G.ruName(X.S, 'e', a) || a.name) + '. Надеть обратно — перетащить на оружие');
      return X.save(true);
    }
    if (X.G.Purse && X.G.Purse.click(b, X.S, X.C, X.save)) return;
    if (b.dataset.gegrp) {
      const V = X.invView(),
        k = b.dataset.gegrp;
      V.exp = (V.exp || []).includes(k) ? V.exp.filter(x => x !== k) : [...(V.exp || []), k];
      return X.save(true);
    }
    if (b.dataset.gefs) {
      X.invView().fs = b.dataset.gefs;
      return X.save(true);
    }
    if (b.dataset.gecols) {
      X.invView().cols = Number(b.dataset.gecols);
      return X.save(true);
    }
    if (b.dataset.gcov !== undefined) {
      const s = X.D.skills[Number(b.dataset.gcov)];
      if (!s) return;
      return (async () => {
        const v = await G$.askText(
          'Какие навыки заполняет (через запятую, английские названия как в требованиях: Naturalist, Biology…)',
          (s.covers || []).join(', ')
        );
        if (v == null) return;
        s.covers = v
          .split(/[,;]/)
          .map(x => x.trim())
          .filter(Boolean);
        X.save(true);
      })();
    }
    if (b.dataset.gneed)
      return (async () => {
        const n = Number(b.dataset.gneed) || 0;
        if (!n || !(await askOk(`Не хватает ${n} оч. Добавить их в «Заработано»?`, 'Добавить'))) return;
        X.G.grantPts(X.D, n, 'Прокачка: не хватало очков');
        toast(`В «Заработано» добавлено ${n} оч.`);
        return X.save(true);
      })();
    if (b.dataset.gpts) {
      // малое окно у кнопки: число и причина в одном месте; журнал выдач — под «Подробнее»
      const log = Array.isArray(X.D.ptsLog) ? X.D.ptsLog : [],
        box = G$.Rules.pop(
          HTM`<h2>Выдать очки</h2><div class="pop-g"><label class="f">Сколько<input type="number" step="1" data-gpn value="" placeholder="впиши число"></label>              <label class="f">За что<input data-gpw value="Заработано" maxlength="80"></label></div>
          <div class="row gap pop-act"><button type="button" class="btn" data-gpok="1">${icon('check')}Выдать</button><span class="small muted">сейчас осталось ${X.calc().pts.left}</span></div>${G$.Improve ? G$.Improve.html(X.D, (X.C && X.C.name) || '') : ''}${
            log.length
              ? `<details class="pop-more"><summary>Подробнее: журнал выдач (${log.length})</summary><ul class="pop-log">${log
                  .slice()
                  .reverse()
                  .map(
                    x =>
                      `<li><b>${x.pts > 0 ? '+' : ''}${esc(String(x.pts))}</b> ${esc(x.why || '')}<small>${esc(String(x.when || '').slice(0, 10))}</small></li>`
                  )
                  .join('')}</ul></details>`
              : ''
          }`
        );
      // число не вписано заранее: пустое поле — ничего не выдается; до записи — подтверждение «кому и сколько»
      box.addEventListener('click', async ev => {
        if (!ev.target.closest('[data-gpok]')) return;
        const n = PtsGrant.num($('[data-gpn]', box).value),
          why = $('[data-gpw]', box).value.trim() || 'Заработано';
        if (!n) return toast('Впиши, сколько очков выдать (не ноль)', 'bad');
        const who = { name: (X.C && X.C.name) || 'Персонаж', system: (X.C && X.C.system) || 'gurps4', data: X.D };
        if (!(await askOk(PtsGrant.confirmText([who], n, why), 'Выдать'))) return;
        G$.Rules.close();
        X.G.grantPts(X.D, n, why);
        toast(`Очки: ${n > 0 ? '+' : ''}${n} — ${why}`);
        if (G$.CampLog) G$.CampLog.add('xp', `${why}: ${n > 0 ? '+' : ''}${n} — ${who.name}`, { each: n, who: [who.name] });
        X.save(true);
      });
      return;
    }
    if (b.dataset.gfadd) {
      (X.C.facts = X.C.facts || []).push({ k: '', v: '' });
      return X.save(true);
    }
    if (b.dataset.gfdel !== undefined) {
      X.C.facts.splice(Number(b.dataset.gfdel), 1);
      return X.save(true);
    }
    return X.NEXT;
  }
  return { onRootClick_1, onRootClick_2 };
}
export { makeGClick };
