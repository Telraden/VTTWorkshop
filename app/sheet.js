import { reg } from './reg.js';
import { $, $$, Dice, roll, rollLog, setTheme, sign, toast, uid } from './util.js';
import { Icons } from './icons.js';
import { FOM2 } from './engine-fom2.js';
import { Tpl } from './sheet-layout.js';
import { Campaign } from './campaign.js';
import { S, C, D, save, rerender, openSet, editing, ED, bind, setPool, ctx, P, B, setEditing } from './sheet-widgets.js';
import { cardsTemplate } from './sheet-cards.js';
import { SysUi } from './sys-ui.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Sheet: () => Sheet });
// FoM2: виджеты листа (целые блоки и части), игровые действия, пустой бланк
// VTT Workshop © Sardor Isakhodjaev
const Sheet = (() => {
  // ---------- игровой вид ----------
  let curTab = null;
  function render(root, sys, c, saveFn, rer) {
    bind(sys, c, saveFn, rer, false);
    Dice.ladder = sys.ladder ? Object.fromEntries(Object.entries(sys.ladder).map(([k, v]) => [Number(k), v])) : null;
    Dice.aspects = [...D.aspects.filter(a => a.name).map(a => a.name), ...S.consequences.map(q => (D.cons || {})[q.id]).filter(Boolean)];
    Dice.fate = {
      get: () => D.fate ?? FOM2.refresh(S, D),
      spend: () => {
        const f = D.fate ?? FOM2.refresh(S, D);
        if (f < 1) return false;
        D.fate = f - 1;
        save(false);
        const o = $('.fate output');
        if (o) o.textContent = D.fate;
        return true;
      },
    };
    const t = c.tpl.screen;
    if (t.theme) setTheme(t.theme);
    curTab = Tpl.render(root, t, ctx(), { tab: curTab });
    $$('details.card', root).forEach(d => {
      if (openSet.has(d.dataset.aid || d.dataset.iid)) d.open = true;
      d.addEventListener('toggle', () => {
        const k = d.dataset.aid || d.dataset.iid;
        if (k) d.open ? openSet.add(k) : openSet.delete(k);
      });
    });
    // перетаскивание порядка оружия, заклинаний и предметов
    $$('details.card[data-aid] > summary, details.card[data-iid] > summary', root).forEach(sm => {
      const d = sm.parentElement,
        key = d.dataset.aid ? 'a:' + d.dataset.aid : 'i:' + d.dataset.iid;
      sm.draggable = true;
      sm.title = 'Перетащи, чтобы поменять порядок';
      sm.ondragstart = e => {
        e.dataTransfer.setData('text/plain', key);
        d.classList.add('dragging');
      };
      sm.ondragend = () => d.classList.remove('dragging');
      d.ondragover = e => {
        e.preventDefault();
        d.classList.add('dropto');
      };
      d.ondragleave = () => d.classList.remove('dropto');
      d.ondrop = e => {
        e.preventDefault();
        d.classList.remove('dropto');
        const src = e.dataTransfer.getData('text/plain');
        if (!src || src[0] !== key[0] || src === key) return;
        const arr = key[0] === 'a' ? C.attacks : C.items,
          from = arr.findIndex(x => x.id === src.slice(2)),
          to = arr.findIndex(x => x.id === key.slice(2));
        if (from < 0 || to < 0) return;
        const [x] = arr.splice(from, 1);
        arr.splice(to, 0, x);
        save(true);
      };
    });
    root.onclick = onClick;
    root.oninput = onInput;
    root.onchange = onInput;
  }
  async function onClick(e) {
    const b = e.target.closest('button,[data-act]');
    if (!b) return;
    if (ED()) {
      const ds = b.dataset;
      if (ds.edfadd) {
        (C.facts = C.facts || []).push({ k: 'Поле', v: '' });
        return rerender();
      }
      if (ds.edfdel) {
        C.facts.splice(Number(ds.edfdel), 1);
        return rerender();
      }
      if (ds.edstadd) {
        (D.stunts = D.stunts || []).push({ name: 'Новый трюк', text: '', source: 'custom' });
        return rerender();
      }
      if (ds.edstdel) {
        D.stunts.splice(Number(ds.edstdel), 1);
        return rerender();
      }
      if (ds.icop) {
        e.preventDefault();
        const [k, id] = ds.icop.split('|');
        return Icons.pick(v => {
          if (k === 'skill') {
            C.iconMap = C.iconMap || {};
            if (v) C.iconMap['skill:' + id] = v;
            else delete C.iconMap['skill:' + id];
          }
          if (k === 'atk') {
            const a = C.attacks.find(x => x.id === id);
            a.icon = v;
          }
          if (k === 'item') {
            const it = C.items.find(x => x.id === id);
            it.icon = v;
          }
          if (k === 'stunt') D.stunts[Number(id)].icon = v;
          rerender();
        });
      }
      if (ds.edadj) {
        const [k, n] = ds.edadj.split('|');
        D.manual = D.manual || {};
        D.manual[k] = (Number(D.manual[k]) || 0) + Number(n);
        if (!D.manual[k]) delete D.manual[k];
        return rerender();
      }
    }
    if (Campaign.onClick(b, rerender)) return;
    if (b.dataset.ptab) {
      curTab = b.dataset.ptab;
      return rerender();
    }
    if (b.dataset.roll) {
      e.preventDefault();
      const v = FOM2.skills(S, D);
      return roll(b.dataset.roll, v[b.dataset.roll] || 0);
    }
    if (b.dataset.aroll) {
      e.preventDefault();
      const a = C.attacks.find(x => x.id === b.dataset.aroll),
        v = FOM2.skills(S, D),
        cost = FOM2.manaCost(S, D, a);
      if (cost > 0) {
        const R = FOM2.resources(S, D),
          used = (D.tracks.mana || []).filter(Boolean).length,
          free = R.mana.max - used;
        if (free < cost) {
          roll(a.name, 0, `Не хватает маны: нужно ${cost}, есть ${free}`);
          return;
        }
        setPool('mana', R.mana.max, free - cost);
        save(true);
      }
      return roll(
        a.name,
        (v[a.skill] || 0) + (Number(a.bonus) || 0),
        [cost ? 'Потрачено маны: ' + cost : '', a.rating ? 'Урон: сдвиги + ' + a.rating : ''].filter(Boolean).join('. ')
      );
    }
    const pl = b.closest('[data-pool]');
    if (pl) {
      const k = pl.dataset.pool,
        max = Number(pl.dataset.max),
        mana = k === 'mana';
      const used = (D.tracks[k] || []).filter(Boolean).length,
        lit = mana ? max - used : used;
      const t = b.dataset.pn ? (Number(b.dataset.pn) === lit ? lit - 1 : Number(b.dataset.pn)) : lit + Number(b.dataset.pd);
      setPool(k, max, t);
      return save(true);
    }
    if (b.dataset.fate) {
      D.fate = Math.max(0, (D.fate || 0) + Number(b.dataset.fate));
      return save(true);
    }
    if (b.dataset.acomp) {
      const a = D.aspects[b.dataset.acomp];
      D.fate = (D.fate ?? FOM2.refresh(S, D)) + 1;
      rollLog &&
        rollLog.unshift &&
        rollLog.unshift({
          t: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
          title: 'Навязывание',
          total: '+1 жетон',
          v: a.name,
        });
      toast(`Навязывание «${a.name}»: +1 жетон, теперь ${D.fate}`);
      return save(true);
    }
    if (b.dataset.ainv) {
      const a = D.aspects[b.dataset.ainv];
      if (!Dice.cur || $('#dice').hidden) return toast('Сначала сделай бросок, потом призывай аспект', 'bad');
      Dice.pickAspect = a.name;
      const x = document.querySelector('#dAct [data-dice="invoke"]');
      if (x) x.click();
      return;
    }
    if (b.dataset.healroll) {
      const q = S.consequences.find(x => x.id === b.dataset.healroll),
        sk = (D.consSkill || {})[q.id] || 'Восстановление',
        self = (D.consSelf || {})[q.id],
        dc = q.value + (self ? 2 : 0),
        v = FOM2.skills(S, D)[sk] || 0;
      const tot = roll(`Лечение: ${D.cons[q.id]}`, v, `${sk} ${sign(v)} против ${sign(dc)}${self ? ' (на себя)' : ''}`);
      if (tot >= dc) toast('Успех: последствие можно снять');
      return;
    }
    if (b.dataset.consclear) {
      D.cons[b.dataset.consclear] = '';
      (D.consHeal || {})[b.dataset.consclear] = false;
      return save(true);
    }
    if (b.dataset.fcnt) {
      C.fields = C.fields || {};
      C.fields[b.dataset.fcnt] = (Number(C.fields[b.dataset.fcnt]) || 0) + Number(b.dataset.d);
      return save(true);
    }
    if (b.dataset.act === 'rest') {
      for (const k of Object.keys(D.tracks)) D.tracks[k] = [];
      return save(true);
    }
    if (b.dataset.act === 'session') {
      D.fate = Math.max(D.fate || 0, FOM2.refresh(S, D));
      return save(true);
    }
    if (b.dataset.act === 'portrait') {
      const img = await api.imgPick();
      if (img) {
        C.portrait = img;
        save(true);
      }
      return;
    }
    if (b.dataset.add === 'item') {
      const id = uid();
      (C.items = C.items || []).push({ id, name: 'Новый предмет', cat: 'Прочее', rating: '', qty: 1 });
      openSet.add(id);
      return save(true);
    }
    if (b.dataset.add === 'weapon' || b.dataset.add === 'spell') {
      const id = uid();
      (C.attacks = C.attacks || []).push(
        b.dataset.add === 'spell'
          ? { id, name: 'Новое заклинание', skill: 'Разрушение', mana: 1, bonus: 0, rating: 0 }
          : { id, name: 'Новое оружие', skill: 'Драка', rating: 1, bonus: 0, mana: 0 }
      );
      openSet.add(id);
      return save(true);
    }
    if (b.dataset.add === 'journal') {
      (C.journal = C.journal || []).unshift({ id: uid(), title: '', date: '', text: '' });
      return save(true);
    }
    if (b.dataset.jdel) {
      C.journal = C.journal.filter(n => n.id !== b.dataset.jdel);
      return save(true);
    }
    if (b.dataset.adel) {
      C.attacks = C.attacks.filter(a => a.id !== b.dataset.adel);
      return save(true);
    }
    if (b.dataset.idel) {
      C.items = C.items.filter(a => a.id !== b.dataset.idel);
      return save(true);
    }
    if (b.dataset.iicon) {
      const img = await api.imgPick();
      if (img) {
        C.items.find(i => i.id === b.dataset.iicon).icon = img;
        save(true);
      }
    }
  }
  function onInput(e) {
    const t = e.target,
      live = e.type === 'change';
    if (ED()) {
      const ds = t.dataset;
      if (ds.ed === 'name') {
        C.name = t.value;
        return;
      }
      if (ds.edfk !== undefined) {
        C.facts[ds.edfk].k = t.value;
        return;
      }
      if (ds.edfv !== undefined) {
        C.facts[ds.edfv].v = t.value;
        return;
      }
      if (ds.edasp !== undefined) {
        D.aspects[ds.edasp].name = t.value;
        return;
      }
      if (ds.edaspn !== undefined) {
        D.aspects[ds.edaspn].note = t.value;
        return;
      }
      if (ds.edst !== undefined) {
        D.stunts[ds.edst].name = t.value;
        return;
      }
      if (ds.edstt !== undefined) {
        D.stunts[ds.edstt].text = t.value;
        return;
      }
      if (ds.edtt) {
        C.texts.find(x => x.id === ds.edtt).title = t.value;
        return;
      }
      if (ds.edtx) {
        C.texts.find(x => x.id === ds.edtx).html = t.innerHTML;
        return;
      }
    }
    if (Campaign.onInput(t, live)) return;
    if (t.dataset.armorw !== undefined && live) {
      D.armorWeight = Number(t.value);
      return save(true);
    }
    if (t.dataset.cons) {
      D.cons[t.dataset.cons] = t.value;
      return save(live);
    }
    if (t.dataset.heal && live) {
      (D.consHeal = D.consHeal || {})[t.dataset.heal] = t.checked;
      return save(false);
    }
    if (t.dataset.healsk && live) {
      (D.consSkill = D.consSkill || {})[t.dataset.healsk] = t.value;
      return save(false);
    }
    if (t.dataset.healself && live) {
      (D.consSelf = D.consSelf || {})[t.dataset.healself] = t.checked;
      return save(false);
    }
    if (t.dataset.fchk && live) {
      C.fields = C.fields || {};
      const a = C.fields[t.dataset.fchk] || [];
      a[Number(t.dataset.i)] = t.checked;
      C.fields[t.dataset.fchk] = a;
      return save(false);
    }
    if (t.dataset.fnote) {
      C.fields = C.fields || {};
      C.fields[t.dataset.fnote] = t.value;
      return save(false);
    }
    if (t.dataset.a) {
      const a = C.attacks.find(x => x.id === t.closest('[data-aid]').dataset.aid);
      a[t.dataset.a] = ['bonus', 'rating', 'mana'].includes(t.dataset.a) ? Number(t.value) || 0 : t.value;
      return save(live && t.tagName === 'SELECT');
    }
    if (t.dataset.i) {
      const i = C.items.find(x => x.id === t.closest('[data-iid]').dataset.iid);
      i[t.dataset.i] = t.dataset.i === 'qty' ? Number(t.value) || 0 : t.value;
      return save(live && t.tagName === 'SELECT');
    }
    if (t.dataset.j) {
      const n = C.journal.find(x => x.id === t.closest('[data-jid]').dataset.jid);
      n[t.dataset.j] = t.value;
      return save(false);
    }
  }
  return {
    render,
    bind,
    ctx,
    B,
    P,
    cardsTemplate,
    edit: v => {
      setEditing(!!v);
    },
    editing: () => editing,
  };
})();

SysUi.register('fate-fom2', { sheet: Sheet });
export { Sheet };
