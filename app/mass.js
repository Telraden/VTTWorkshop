import { reg } from './reg.js';
import { clone, toast, uid, askOk } from './util.js';
import { CL, ADM } from './mass-data.js';
import {
  M,
  save,
  army,
  sum,
  unitTS,
  relBonus,
  lossRow,
  halfWin,
  stratErr,
  basics,
  share,
  revoltTarget,
  costMul,
  rollVs,
} from './mass-calc.js';
import { round, recon, pursuit, wmd, revolt, prisoners } from './mass-battle.js';
import { armySpeed, mobSpeed, marchDay, moveClick, moveChange } from './mass-move.js';
import { draw, detachDialog, disbandDialog, disbandPay, logi } from './mass-view.js';
import { MassCmd } from './mass-cmd.js';
import { MassCamp } from './mass-camp.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Mass: () => Mass });
// Массовый бой по GURPS Mass Combat: армии из элементов, сила отряда (СО), превосходство классов,
// раунды боя (стратегия, бросок, потери, бонус позиции), превратности войны, итог; передвижение армий.
// Модули: mass-data (таблицы), mass-calc (состояние и расчеты), mass-battle (раунд, разведка, мятеж, преследование, ОМП),
// mass-move (передвижение и марш-бросок), mass-view (разметка), mass.js — загрузка и обработчики экрана.
// Таблицы и правила: GURPS Mass Combat — гл. 1–3 (элементы, качество), гл. 4 (бой), приложение Б (таблицы).
// Страницы в комментариях («с. N») — по копии книги пользователя (перевод AntiFriz); сверено 27.11.2026 и 29.11.2026.
// VTT Workshop © Sardor Isakhodjaev
const Mass = (() => {
  const blankArmy = n => ({ id: uid(), name: n, skill: 12, units: [] });
  const blankBattle = () => ({
    a: '',
    b: '',
    terrain: 'Равнинный',
    night: false,
    weather: false,
    meet: false,
    eng: false,
    naval: false,
    river: false,
    surp: '',
    surp0: '',
    ambush: '',
    round: 0,
    cas: { a: 0, b: 0 },
    pb: 0,
    pbSide: '',
    indirect: { a: 0, b: 0 },
    lastInd: { a: false, b: false },
    over: '',
    side: {
      a: { st: 'atk', risk: 0, hero: 0, db: 0, spec: 0, desp: false },
      b: { st: 'def', risk: 0, hero: 0, db: 0, spec: 0, desp: false },
    },
    log: [],
  });
  async function load() {
    M.db = (await api.kvGet('mass', null)) || { armies: [], battle: blankBattle() };
    M.db.battle = M.db.battle || blankBattle();
    try {
      M.EL = await api.assetJson('data/masscombat.json');
    } catch (e) {
      M.EL = [];
    }
  }
  M.draw = () => draw();
  function bind() {
    const root = M.root;
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const ds = b.dataset,
        db = M.db;
      if (ds.madet) return detachDialog(army(ds.madet));
      if (ds.mcamp) return ds.mcamp === 'chron' ? MassCamp.toChron() : MassCamp.lootToCash();
      if (ds.maherodel) {
        const [a, h] = ds.maherodel.split('|');
        MassCmd.delHero(army(a), h);
        save();
        return draw();
      }
      if (ds.mudis) {
        const [a, i] = ds.mudis.split('|');
        return disbandDialog(army(a), Number(i));
      }
      if (ds.mvday || ds.mvstop || ds.mvwx) {
        const A = army(ds.mvday || ds.mvstop || ds.mvwx);
        return moveClick(ds, A, logi(A).L.sk);
      }
      if (ds.mvloss) {
        const A = army(ds.mvloss),
          p = Number((A.move || {}).loss) || 0;
        if (!(await askOk(`Вычесть ${p}% элементов (потери марш-броска)?`))) return;
        A.units.forEach(u => (u.qty = Math.max(0, (Number(u.qty) || 0) - Math.ceil(((Number(u.qty) || 0) * p) / 100))));
        A.move.loss = 0;
        save();
        return draw();
      }
      if (ds.mrevolt) return revolt();
      if (ds.mwmd) {
        const [kind, k] = ds.mwmd.split('|');
        if (
          !(await askOk(
            kind === 'nuke'
              ? 'Ядерный удар: уничтожить 90% войск стороны (40% герметичных)?'
              : 'Химическая атака: вычесть потери из армий стороны?'
          ))
        )
          return;
        return wmd(kind, k, Number((root.querySelector('#mwTl') || {}).value) || 0);
      }
      if (ds.mwundo && db.undoWmd) {
        db.armies = JSON.parse(db.undoWmd);
        db.undoWmd = '';
        db.battle.chem = null;
        save();
        toast('Удар отменен');
        return draw();
      }
      if (ds.mwclr) {
        db.battle.chem = null;
        save();
        return draw();
      }
      if (ds.mladm) {
        const A = army(ds.mladm),
          L = logi(A).L,
          R = rollVs(Number(L.sk) || 0);
        L.adm = R.crit ? 'cs' : R.cf ? 'cf' : !R.ok ? 'f' : R.by >= 5 ? 's5' : 's0';
        save();
        toast(`Администрация: 3d6 = ${R.r} против ${R.sk} — ${ADM.find(x => x[0] === L.adm)[1].toLowerCase()}`);
        return draw();
      }
      if (ds.mlloss) {
        const A = army(ds.mlloss);
        if (!(await askOk('Вычесть 5% элементов (аварии и дезертирство без снабжения)?'))) return;
        A.units.forEach(u => (u.qty = Math.max(0, (Number(u.qty) || 0) - Math.ceil(((Number(u.qty) || 0) * 5) / 100))));
        save();
        return draw();
      }
      if (ds.manew) {
        const nA = blankArmy('Армия ' + (db.armies.length + 1));
        db.armies.push(nA);
        // новая армия сразу встает на свободную сторону боя (А, затем Б) — не нужно выбирать ее в списке
        const live = k => db.battle[k] && db.armies.some(x => x.id === db.battle[k]);
        if (!live('a')) db.battle.a = nA.id;
        else if (!live('b')) db.battle.b = nA.id;
        save();
        return draw();
      }
      if (ds.madel) {
        const A = army(ds.madel);
        if (!(await askOk(`Удалить армию «${A.name}»?`))) return;
        db.armies = db.armies.filter(a => a !== A);
        save();
        return draw();
      }
      if (ds.madup) {
        const A = clone(army(ds.madup));
        A.id = uid();
        A.name += ' (копия)';
        db.armies.push(A);
        save();
        return draw();
      }
      if (ds.maown) {
        army(ds.maown).units.push({
          n: 'Свой элемент',
          ts: 1,
          sup: false,
          cls: [],
          neu: [],
          tr: 0,
          wt: '1',
          mob: 'Пешком',
          raise: 0,
          maint: 0,
          tl: 0,
          dbl: false,
          qty: 1,
          own: true,
        });
        save();
        return draw();
      }
      if (ds.mudel) {
        const [a, i] = ds.mudel.split('|');
        army(a).units.splice(Number(i), 1);
        save();
        return draw();
      }
      if (ds.mround) return round();
      if (ds.mrecon) return recon();
      if (ds.mpurs !== undefined) return pursuit(Number(ds.mpurs) || 0);
      if (ds.mreset) {
        const B = db.battle,
          n = blankBattle();
        ['a', 'b', 'terrain', 'night', 'weather', 'meet', 'eng', 'naval', 'river', 'kind', 'besieged'].forEach(k => (n[k] = B[k]));
        db.battle = n;
        save();
        return draw();
      }
      if (ds.mapply) {
        const B = db.battle;
        if (!(await askOk('Уменьшить количество элементов в обеих армиях на итоговые потери?'))) return;
        ['a', 'b'].forEach(k => {
          const p = (B.after || {})[k] || 0;
          [army(B[k]), army(B[k + '2'])].forEach(A => {
            if (A) A.units.forEach(u => (u.qty = Math.max(0, (Number(u.qty) || 0) - Math.ceil(((Number(u.qty) || 0) * p) / 100))));
          });
        });
        B.after = null;
        save();
        toast('Потери применены к армиям');
        return draw();
      }
    };
    root.onchange = e => {
      const t = e.target,
        ds = t.dataset,
        db = M.db,
        B = db.battle;
      if (ds.mv || ds.mvc) return moveChange(t, ds, army((ds.mv || ds.mvc).split('|')[0]));
      if (ds.ml) {
        const [a, k] = ds.ml.split('|'),
          A = army(a);
        logi(A).L[k] = ['line', 'adm'].includes(k) ? t.value : Number(t.value) || 0;
        A.logiOpen = true;
        save();
        return draw();
      }
      if (ds.mlc) {
        const [a, k] = ds.mlc.split('|'),
          A = army(a);
        logi(A).L[k] = t.checked;
        A.logiOpen = true;
        save();
        return draw();
      }
      if (ds.macmd !== undefined) {
        MassCmd.setCmd(army(ds.macmd), t.value).then(() => {
          save();
          draw();
        });
        return;
      }
      if (ds.mahero !== undefined) {
        MassCmd.addHero(army(ds.mahero), t.value).then(() => {
          save();
          draw();
        });
        return;
      }
      if (ds.ma) {
        const [a, k] = ds.ma.split('|');
        if (k === 'ready') army(a).logiOpen = true;
        if (k === 'lead') {
          if (t.value === '') delete army(a).lead;
          else army(a).lead = Number(t.value) || 0;
        } else army(a)[k] = k === 'skill' ? Number(t.value) || 0 : t.value;
        save();
        return draw();
      }
      if (ds.maadd && t.value !== '') {
        const el = clone(M.EL[Number(t.value)]);
        el.qty = 1;
        el.tlNow = el.tl;
        army(ds.maadd).units.push(el);
        save();
        return draw();
      }
      if (ds.mu) {
        const [a, i, k] = ds.mu.split('|'),
          u = army(a).units[i];
        if (k === 'clsTxt')
          u.cls = t.value
            .split(',')
            .map(x => x.trim())
            .filter(x => CL[x]);
        else u[k] = ['qe', 'qt', 'n'].includes(k) ? t.value : k === 'tsOwn' ? t.value : Number(t.value) || 0;
        save();
        return draw();
      }
      if (ds.mf) {
        const [a, i, k] = ds.mf.split('|'),
          A = army(a),
          u = A.units[i];
        if (k === 'supf') u.sup = t.checked;
        else if (k === 'late5') u.late5 = t.checked;
        else {
          (u.f = u.f || {})[k] = t.checked;
          // флагман у войска только один (с. 11)
          if (k === 'flag' && t.checked) A.units.forEach(x => x !== u && x.f && delete x.f.flag);
        }
        save();
        return draw();
      }
      if (ds.mfs) {
        const [a, i, k] = ds.mfs.split('|'),
          u = army(a).units[i];
        u.f = u.f || {};
        if (t.value) u.f[k] = t.value;
        else delete u.f[k];
        // ополченец, оставшийся служить за плату, становится наемником (с. 12): оба сразу не бывают
        if (t.value) delete u.f[k === 'mil' ? 'merc' : 'mil'];
        save();
        return draw();
      }
      if (ds.mft) {
        const [a, i] = ds.mft.split('|'),
          u = army(a).units[i];
        (u.f = u.f || {}).terr = t.value;
        save();
        return draw();
      }
      if (ds.mpr) {
        B.pris = { ...(B.pris || { n: 0, men: 10 }), [ds.mpr]: Math.max(0, Number(t.value) || 0), open: true };
        save();
        return draw();
      }
      if (ds.mrc) {
        const [k, f] = ds.mrc.split('|');
        B.recon = B.recon || { a: { sk: 12, mod: 0 }, b: { sk: 12, mod: 0 } };
        B.recon[k][f] = Number(t.value) || 0;
        return save();
      }
      if (ds.mb) {
        B[ds.mb] = t.value;
        // кто застигнут врасплох до первого раунда, тому и потом недоступны взвешенные стратегии (с. 51–52)
        if (ds.mb === 'surp' && !B.round) B.surp0 = t.value;
        save();
        return draw();
      }
      if (ds.mbc) {
        B[ds.mbc] = t.checked;
        save();
        return draw();
      }
      if (ds.ms) {
        const [k, f] = ds.ms.split('|');
        B.side[k][f] = f === 'st' ? t.value : Number(t.value) || 0;
        save();
        return draw();
      }
      if (ds.msd) {
        B.side[ds.msd].desp = t.checked;
        save();
        return draw();
      }
      if (ds.msr) {
        B.side[ds.msr].rear = t.checked;
        save();
        return draw();
      }
    };
    // раскрытые разделы армии (тыл, передвижение) запоминаются
    root.addEventListener(
      'toggle',
      e => {
        const d = e.target;
        if (!d || !d.dataset) return;
        if (d.dataset.mvopen) {
          const A = army(d.dataset.mvopen);
          if (A && !!A.moveOpen !== d.open) {
            A.moveOpen = d.open;
            save();
          }
        }
        if (d.dataset.mpopen && M.db.battle.pris) M.db.battle.pris.open = d.open;
      },
      true
    );
  }
  async function open(el) {
    M.root = el;
    await load();
    await MassCmd.loadChars();
    bind();
    draw();
  }
  return {
    open,
    basics,
    sum,
    unitTS,
    relBonus,
    lossRow,
    halfWin,
    stratErr,
    share,
    revoltTarget,
    costMul,
    armySpeed,
    mobSpeed,
    marchDay,
    prisoners,
    disbandPay,
    _db: () => M.db,
    // проверки подставляют свои кости: функция без аргументов → число [0, 1)
    _rand: f => (M.rand = f || (() => Math.random())),
  };
})();

export { Mass };
