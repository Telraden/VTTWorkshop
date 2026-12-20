// Импорт персонажей из файлов: разбор (VTT Workshop, Pathbuilder 2e, GCS, GMentor), вопрос «стать АвПП?», замена или копия
// уже существующего, сверка «что изменится» при импорте поверх, пакетный импорт со сводкой. Ленивый модуль charImport
// (app/lazy.js): главная собирает его при первом импорте (кнопки «Импорт», «Загрузить несколько», перетаскивание файла,
// «Импорт» в мини-листе и шапке листа) и передает свои copyName, FORMATS и BATCH_MAX.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { $, HTM, askOk, cleanChar, clone, esc, icon, toast, toastUndo, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Rules } from './rules.js';
import { normQ } from './util-base.js';
import { need } from './lazy.js';
import { Chars } from './data-io.js';
import { gurpsy, capOf, sysWith } from './sys-ui.js';

export function makeImport(X) {
  const { copyName, FORMATS, BATCH_MAX } = X;
  // окно выбора из нескольких кнопок: возвращает ключ нажатой или null (Esc, щелчок мимо)
  // Импортированный GURPS-персонаж похож на АвПП (черты, навыки, заклинания шаблона класса или контейнер расы): предложить стать АвПП
  // и привязать заклинания к ресурсу. Отказ или несколько равных кандидатов класса — окна выбора, ничего не теряется.
  // система сеттинга с расами и классами (АвПП) — из признаков system.json
  const AVS = () => sysWith('classes');
  async function avppImport(c, nm, ensureTpl, more) {
    const d = c.data;
    const SA = await api.sysGet(AVS());
    await Promise.all([GURPS4.lib(SA), need('gcs')]);
    const det = GURPS4.avppDetect && GURPS4.avppDetect(SA, d, c.name);
    if (!det) return;
    const what = [det.raceName && `раса «${det.raceName}»`, det.clsName && `класс «${det.clsName}»`].filter(Boolean).join(', ');
    const how = await choose(
      `${nm}«${c.name || 'Без имени'}» похож на персонажа Warcraft АвПП`,
      `Нашел: ${what || 'признаки шаблона'}. Как АвПП запас сил (мана, Ярость…) станет отдельным счетчиком, заклинания привяжутся к ресурсу, а раса и класс откроют свои списки. Как обычный GURPS файл останется как есть.`,
      [['avpp', 'Импортировать как АвПП', true], ['gurps', 'Как обычный GURPS'], ...(more || [])]
    );
    // пакетный импорт: свои кнопки («Пропустить файл», «Пропустить все») — ответ уходит вызывающему
    if (more && more.some(m => m[0] === how)) return how;
    if (how !== 'avpp') return;
    let pick = '';
    if (!det.cls && det.cands.length > 1) {
      pick =
        (await choose('Какой класс?', 'Черты и навыки подходят нескольким классам одинаково.', [
          ...det.cands.map(k => [k.id, k.name, false]),
          ['', 'Не выбирать'],
        ])) || '';
    }
    c.system = SA.id;
    GURPS4.avppApply(SA, d, det, pick);
    ensureTpl(c, SA);
    // ресурс заклинаний: один запас — он; несколько — выбор
    const R = GURPS4.spellResources(d);
    if (R.length === 1) GURPS4.bindSpells(d, R[0]);
    else if (R.length > 1 && (d.spells || []).length) {
      const r = await choose(
        'К какому ресурсу привязать заклинания?',
        'Заклинания общего списка будут платиться этим запасом. Позже можно сменить в списке на вкладке «Магия».',
        [...R.map((n, i) => [n, n, i === 0]), ['', 'Позже']]
      );
      if (r) GURPS4.bindSpells(d, r);
    }
  }
  // похож ли GURPS-персонаж на АвПП — без вопроса (пакетный импорт откладывает вопрос до конца прохода)
  async function avppSeen(c) {
    const SA = await api.sysGet(AVS());
    await Promise.all([GURPS4.lib(SA), need('gcs')]);
    return !!(GURPS4.avppDetect && GURPS4.avppDetect(SA, c.data, c.name));
  }
  // очередь вопросов пакетного импорта: окно после ответа остается (неактивным) до следующего, иначе между вопросами
  // на кадр-другой мелькает подложка
  const Hold = { on: false, el: null };
  function dropHold() {
    if (Hold.el) Hold.el.remove();
    Hold.el = null;
  }
  function choose(title, text, buttons) {
    return new Promise(res => {
      const o = document.createElement('div');
      o.className = 'mdl ask hchoose';
      o.innerHTML = HTM`<div class="mdl-b" role="dialog"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}<div class="row gap">\
        <span class="sp"></span>${buttons
          .map(([k, n, main]) => `<button type="button" class="btn sm${main ? '' : ' ghost'}" data-ch="${esc(k)}">${esc(n)}</button>`)
          .join('')}</div></div>`;
      document.body.appendChild(o);
      dropHold();
      const key = e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          done(null);
        }
      };
      const done = v => {
        if (Hold.on) {
          o.classList.add('held');
          o.querySelectorAll('button').forEach(b => (b.disabled = true));
          Hold.el = o;
        } else o.remove();
        document.removeEventListener('keydown', key, true);
        res(v);
      };
      document.addEventListener('keydown', key, true);
      o.addEventListener('click', e => {
        const b = e.target.closest('[data-ch]');
        if (b) done(b.dataset.ch);
        else if (e.target === o) done(null);
      });
      const f = o.querySelector('.btn:not(.ghost)') || o.querySelector('.btn');
      if (f) f.focus();
    });
  }
  // ---------- импорт персонажа из файла (главная, мини-лист и лист — importChar) ----------
  // название системы для вопросов: список систем главная кладет в G$.SYSLIST
  const sysName0 = id => ((G$.SYSLIST || []).find(s => s.id === id) || {}).name || id;
  // что из файла Pathbuilder не нашлось в данных приложения (полный список — в тексте «Импорт из Pathbuilder»)
  const pbMiss = c => {
    const m = c.pbMiss || [];
    return m.length ? `. Не найдено в данных приложения: ${m.slice(0, 6).join(', ')}${m.length > 6 ? ` и еще ${m.length - 6}` : ''}` : '';
  };
  // разбор файла в персонажа: без вопросов и без записи. Ошибка — { err } (fmt — дописать в сообщение список форматов);
  // GURPS, похожий на персонажа АвПП, — avpp: true, вопрос задает вызывающий
  const parseFile = async f => {
    // обмен с GCS и GMentor — ленивый модуль (lazy.js, запись gcs): грузится при первом импорте
    await need('gcs');
    const text = String(f.text || '');
    if (!text.trim()) return { err: 'файл пустой, это не персонаж', fmt: true };
    let j;
    // «Файл ментора» (.xml gmentor) — свой разбор; остальное — JSON
    const gmx = GURPS4.isGmx && GURPS4.isGmx(text);
    try {
      j = gmx ? { gmx: true } : JSON.parse(text);
    } catch (err) {
      console.warn('импорт', f.name, err);
      return {
        err: /^\s*</.test(text) ? 'это не персонаж (XML, но не из GMentor)' : 'это не персонаж или файл поврежден (не читается как JSON)',
        fmt: true,
      };
    }
    if (j && j.kind === 'backup') return { err: 'это резервная копия, а не персонаж. Ее открывает кнопка «Восстановить из копии»' };
    let c = j,
      ext = false,
      pb = false;
    // экспорт Pathbuilder 2e ({ build: { class, ancestry, … } }) — персонаж PF2e (pf2-pathbuilder.js)
    // импорт Pathbuilder грузится, только когда файл похож на него (есть build)
    const PF2PB = !gmx && j && j.build ? (await need('pathbuilder')).PF2PB : null;
    if (PF2PB && PF2PB.detect(j)) {
      ext = pb = true;
      const S = await api.sysGet('pf2e');
      await PF2PB.load(S);
      try {
        c = PF2PB.toChar(j, S);
      } catch (err) {
        console.warn('импорт', f.name, err);
        return { err: 'файл Pathbuilder не удалось разобрать: в нем нет нужных данных персонажа' };
      }
    } else if (gmx || (j && j.version && j.attributes && (j.traits || j.skills))) {
      ext = true;
      const S = await api.sysGet('gurps4');
      await GURPS4.lib(S);
      let g;
      try {
        g = gmx ? GURPS4.fromGMX(S, text) : GURPS4.fromGCS(S, j);
      } catch (err) {
        console.warn('импорт', f.name, err);
        return {
          err: gmx
            ? 'файл GMentor не удалось разобрать: в нем нет нужных данных персонажа или он поврежден'
            : 'файл GCS не удалось разобрать: в нем нет нужных данных персонажа или он от другой версии GCS (поддерживается GCS 5)',
        };
      }
      c = {
        system: 'gurps4',
        portrait: '',
        theme: 'sea-night',
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        token: G$.blankToken(),
        ...g,
        // заметки из GCS — после обычных разделов «Биография», «История», «Близкие»
        texts: [...G$.DEFAULT_TEXTS(), ...(g.texts || [])],
      };
      G$.ensureTpl(c, S);
    }
    if (!c || typeof c !== 'object' || !c.system || !c.data) return { err: 'это не персонаж', fmt: true };
    let avpp = false;
    if (ext && !pb)
      try {
        avpp = await avppSeen(c);
      } catch (err) {
        console.warn('импорт АвПП', f.name, err);
      }
    return { c, ext, pb, gmx, avpp };
  };
  // после вопросов: чистка и предупреждение о свойствах записей, которые приложение не считает (weapon_bonus, spell_bonus…)
  const parsedWarn = P => {
    cleanChar(P.c, true);
    return P.ext && P.c.data && G$.ImportWarn ? G$.ImportWarn.text(P.c.data) : '';
  };
  // тот же персонаж уже есть: имя и система совпадают
  const sameIn = (c, have) =>
    (have || []).find(x => x.system === c.system && normQ((x.name || '').trim()) === normQ((c.name || '').trim()));
  // запись разобранного персонажа: how — new (новый), copy (копия с «(копия)» в имени) или upd (обновить same: кампания,
  // портрет и журнал остаются). Возвращает записанного персонажа
  // своя запись к записи из файла: то же имя или тот же английский ключ (en), та же специализация
  const sameRec = (a, b) =>
    !!a &&
    !!b &&
    (a.name === b.name || (!!a.en && (a.en === b.en || a.en === b.name)) || (!!b.en && b.en === a.name)) &&
    (a.specialization || '') === (b.specialization || '');
  const GURPSY = s => gurpsy(s);
  // игровое состояние, которое живет в приложении, а не в файле: состояния, эффекты, рецепты, траты ресурсов
  const PLAY = {
    gurps: ['conds', 'bfx', 'recipes', 'recStart', 'origin', 'craftOpen', 'wndOpen'],
    dnd: ['hp', 'hdUsed', 'slotsUsed', 'death', 'insp', 'conds'],
    pf2e: ['hp', 'slotsUsed', 'dying', 'wounded', 'hero', 'conds', 'shieldUp'],
  };
  const playKeys = sys => PLAY[GURPSY(sys) ? 'gurps' : sys] || ['conds', 'hp'];
  // новые данные из файла поверх прежнего персонажа old. ask — спрашивать про раны (главная); без него (импорт поверх
  // персонажа из листа и мини-листа) все свое остается: раны и усталость с тем же текущим значением, запасы сил, состояния
  async function mergeUpd(P, old, ask) {
    const { c, ext } = P;
    let n;
    if (ext || !ask) {
      // из GCS/gmentor приходят только данные листа: свое (портрет, токен, оформление, тексты) остается
      n = { ...old, ...c, id: old.id };
      for (const k of ['portrait', 'token', 'theme', 'tpl', 'fields', 'items', 'attacks'])
        if (old[k] !== undefined && (ext || k === 'token' || !c[k])) n[k] = old[k];
      const T = [...(old.texts || [])];
      for (const t of c.texts || []) {
        const i = T.findIndex(x => x && t && x.title === t.title);
        if (i < 0) T.push(t);
        else if (t.html || t.text) T[i] = { ...T[i], ...t };
      }
      n.texts = T;
    } else n = { ...c, id: old.id };
    if (old.data && n.data && (ext || !ask)) {
      const od = old.data,
        nd = n.data;
      for (const k of [...playKeys(n.system), ...(ask ? ['res'] : [])])
        if (od[k] !== undefined && (!ask || nd[k] === undefined)) nd[k] = clone(od[k]);
      if (GURPSY(n.system) && GURPSY(old.system)) {
        if (ask) {
          if ((od.hpLost || od.fpLost) && (await askOk('Оставить текущие раны и усталость (потерянные ЕЖ и ЕУ)?', 'Оставить'))) {
            nd.hpLost = od.hpLost || 0;
            nd.fpLost = od.fpLost || 0;
          }
        } else keepPools(od, nd);
        // запасы сил (счетчики d.res): потраченное остается, размер — из файла
        if (!ask && Array.isArray(od.res)) {
          const R = Array.isArray(nd.res) ? nd.res : [];
          for (const o of od.res) {
            const x = R.find(r => r.name === o.name);
            if (!x) R.push(clone(o));
            else if (x.v !== undefined || o.v !== undefined) x.v = Math.min(Number(o.v) || 0, Number(x.max ?? o.max) || 0);
          }
          nd.res = R;
        }
      }
      // свои заметки к записям остаются, если в файле их нет (по имени или английскому ключу)
      for (const k of ['traits', 'skills', 'spells', 'equip'])
        for (const x of nd[k] || []) {
          const o = (od[k] || []).find(y => sameRec(y, x));
          if (o && o.unotes && !x.unotes) x.unotes = o.unotes;
        }
    }
    // кампания, календарь и журнал остаются свои, если в файле их нет
    for (const k of ['campaign', 'campId', 'calendar', 'calShared', 'journal'])
      if (old[k] !== undefined && (n[k] === undefined || n[k] === '' || (Array.isArray(n[k]) && !n[k].length))) n[k] = old[k];
    return n;
  }
  // ЕЖ и ЕУ: текущее значение остается, меняется только максимум (текущее — не больше нового максимума)
  function keepPools(od, nd) {
    let K0, K1;
    try {
      K0 = GURPS4.calc(clone(od));
      K1 = GURPS4.calc(clone(nd));
    } catch (e) {
      console.warn('импорт: расчет ЕЖ и ЕУ', e);
    }
    for (const [p, lost] of [
      ['hp', 'hpLost'],
      ['fp', 'fpLost'],
    ]) {
      const was = Number(od[lost]) || 0;
      if (!K0 || !K1 || !Number.isFinite(K0[p]) || !Number.isFinite(K1[p])) {
        nd[lost] = was;
        continue;
      }
      const cur = Math.min(K0[p] - was, K1[p]);
      nd[lost] = Math.max(0, K1[p] - cur);
    }
  }
  const storeChar = async (P, how, same, have) => {
    const { c } = P;
    if (how === 'upd') {
      const old = (await api.charLoad(same.id)) || { id: same.id };
      const n = await mergeUpd(P, old, true);
      // история версий: состояние до обновления из файла остается снимком
      if (G$.Versions && old.data) await G$.Versions.snap(old, 'import', 'Перед обновлением из файла');
      await Chars.save(n);
      return n;
    }
    c.id = uid();
    if (how === 'copy')
      c.name = copyName(
        c.name,
        (have || []).map(x => x.name)
      );
    await Chars.save(c);
    (have || []).push({ id: c.id, name: c.name, system: c.system });
    return c;
  };
  // импорт одного файла: персонаж VTT Workshop (.json), GCS 5 (.gcs) или gmentor (.xml). Тот же персонаж (имя и система)
  // уже есть — спрашивается, обновить его или добавить копию. Возвращает true, если что-то записано.
  const importFile = async (f, have) => {
    const nm = f.name ? `«${f.name}»: ` : '';
    const P = await parseFile(f);
    if (P.err) {
      toast(nm + P.err + (P.fmt ? '. ' + FORMATS : ''), 'bad');
      return false;
    }
    const { c, ext, pb, gmx } = P;
    // файл персонажа Warcraft АвПП (gmentor, GCS): раса и класс сеттинга, запас сил отдельным счетчиком, ресурс для заклинаний
    if (P.avpp)
      try {
        await avppImport(c, nm, G$.ensureTpl);
      } catch (err) {
        console.warn('импорт АвПП', f.name, err);
      }
    const warn = parsedWarn(P);
    if (warn) toast(nm + warn);
    // тот же персонаж уже есть: обновить его (кампания, портрет и журнал остаются) или добавить копию
    const same = sameIn(c, have);
    let how = 'new';
    if (same) {
      how = await choose(
        `«${c.name || 'Без имени'}» уже есть`,
        `Персонаж с таким именем и системой «${sysName0(c.system)}» уже есть в списке. Обновить его данными из файла или добавить отдельной копией?`,
        [
          ['upd', 'Обновить существующего', true],
          ['copy', 'Добавить копию'],
          ['no', 'Отмена'],
        ]
      );
      if (!how || how === 'no') return false;
    }
    const n = await storeChar(P, how, same, have);
    if (how === 'upd') toast('Персонаж обновлен из файла: ' + (n.name || 'без имени') + pbMiss(c));
    else
      toast(
        (pb
          ? 'Персонаж PF2e из Pathbuilder добавлен: '
          : ext
            ? gmx
              ? 'Персонаж GURPS из GMentor добавлен: '
              : 'Персонаж GURPS из GCS добавлен: '
            : 'Персонаж добавлен: ') +
          (c.name || 'без имени') +
          pbMiss(c)
      );
    return true;
  };

  // ---------- импорт поверх персонажа (мини-лист, лист): importChar(file, { into }) ----------
  const LBL = {
    attrs: 'Характеристики',
    base: 'Характеристики',
    traits: 'Черты',
    feats: 'Черты',
    skills: 'Навыки',
    spells: 'Заклинания',
    equip: 'Снаряжение',
  };
  const ORDER = ['attrs', 'base', 'traits', 'feats', 'skills', 'spells', 'equip'];
  // число записи для сравнения: уровень, очки, количество
  const recNum = x =>
    ['points', 'level', 'qty', 'count', 'rank', 'lv']
      .filter(k => x[k] !== undefined)
      .map(k => `${k}:${x[k]}`)
      .join(' ');
  const recTxt = x => {
    const p = [];
    if (x.level !== undefined && x.level !== '') p.push('ур. ' + x.level);
    if (x.points !== undefined) p.push(x.points + ' оч.');
    if (x.qty !== undefined && Number(x.qty) !== 1) p.push('×' + x.qty);
    return p.join(', ');
  };
  const recName = x => (typeof x === 'string' ? x : `${x.name || x.en || x.id || '?'}${x.specialization ? ` (${x.specialization})` : ''}`);
  // что поменяется: по разделам — добавится, уберется, поменяется
  function diffChars(old, n) {
    const out = [],
      od = old.data || {},
      nd = n.data || {},
      skip = new Set([...playKeys(n.system), 'hpLost', 'fpLost', 'res']);
    if ((old.name || '') !== (n.name || '')) out.push({ sec: 'Имя', ch: [`${old.name || '—'} → ${n.name || '—'}`], add: [], del: [] });
    const keys = [...new Set([...ORDER, ...Object.keys(nd), ...Object.keys(od)])].filter(k => LBL[k] && !skip.has(k));
    for (const k of keys) {
      const a = od[k],
        b = nd[k];
      const S = { sec: LBL[k], add: [], del: [], ch: [] };
      if (Array.isArray(a) || Array.isArray(b)) {
        const A = Array.isArray(a) ? a : [],
          B = Array.isArray(b) ? b : [];
        const eq = (x, y) => (typeof x === 'string' || typeof y === 'string' ? x === y : sameRec(x, y));
        const used = new Set();
        for (const y of B) {
          const i = A.findIndex((x, j) => !used.has(j) && eq(x, y));
          if (i < 0) S.add.push(recName(y) + (typeof y === 'object' && recTxt(y) ? ` — ${recTxt(y)}` : ''));
          else {
            used.add(i);
            const x = A[i];
            if (typeof x === 'object' && recNum(x) !== recNum(y)) S.ch.push(`${recName(y)}: ${recTxt(x) || '—'} → ${recTxt(y) || '—'}`);
          }
        }
        A.forEach((x, j) => !used.has(j) && S.del.push(recName(x)));
      } else if ((a && typeof a === 'object') || (b && typeof b === 'object')) {
        const A = a || {},
          B = b || {},
          names = (GURPSY(n.system) && GURPS4.ANAME) || {},
          base = GURPSY(n.system) ? { st: 10, dx: 10, iq: 10, ht: 10 } : {};
        for (const f of [...new Set([...Object.keys(A), ...Object.keys(B)])]) {
          const x = Number(A[f]) || 0,
            y = Number(B[f]) || 0;
          if (x === y || typeof (A[f] ?? B[f]) === 'object') continue;
          const show = v => (base[f] !== undefined ? base[f] + v : (v > 0 ? '+' : '') + v);
          S.ch.push(`${names[f] || f.toUpperCase()}: ${show(x)} → ${show(y)}`);
        }
      }
      if (S.add.length || S.del.length || S.ch.length) out.push(S);
    }
    return out;
  }
  // окно «что изменится»: «Обновить» — true, «Отмена» и Esc — false
  function confirmDiff(old, n, D, fileName) {
    const li = (cls, arr, sign) => arr.map(x => `<li class="${cls}"><b>${sign}</b><span>${esc(x)}</span></li>`).join('');
    const body = D.length
      ? D.map(
          S =>
            `<section class="imo-s"><h4>${esc(S.sec)} <small class="muted">${[S.add.length && `+${S.add.length}`, S.del.length && `−${S.del.length}`, S.ch.length && `~${S.ch.length}`].filter(Boolean).join(' ')}</small></h4><ul>${li('add', S.add, '+')}${li('del', S.del, '−')}${li('ch', S.ch, '~')}</ul></section>`
        ).join('')
      : '<p class="muted">В файле те же данные: характеристики, черты, навыки, заклинания и снаряжение не меняются.</p>';
    return new Promise(res => {
      const o = document.createElement('div');
      o.className = 'mdl ask imo';
      o.innerHTML = HTM`<div class="mdl-b" role="dialog" aria-label="Обновить персонажа из файла"><h3>Обновить «${esc(old.name || 'Без имени')}» из файла</h3>\
        <p class="small muted">${esc(fileName || '')}. Остается свое: состояния, раны и потраченные ЕЖ, ЕУ и запасы сил, рецепты, заметки к записям, кампания, токен, журнал.</p>\
        <div class="imo-b">${body}</div><div class="row gap"><span class="sp"></span><button type="button" class="btn sm ghost" data-ch="no">Отмена</button><button type="button" class="btn sm" data-ch="upd">Обновить</button></div></div>`;
      document.body.appendChild(o);
      const key = e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          done(false);
        }
      };
      const done = v => {
        o.remove();
        document.removeEventListener('keydown', key, true);
        res(v);
      };
      document.addEventListener('keydown', key, true);
      o.addEventListener('click', e => {
        const b = e.target.closest('[data-ch]');
        if (b) done(b.dataset.ch === 'upd');
        else if (e.target === o) done(false);
      });
      o.querySelector('[data-ch="upd"]').focus();
    });
  }
  // АвПП-персонаж обновляется GURPS-файлом (GCS, gmentor): раса, класс и запас сил — без вопроса
  async function asAvpp(c) {
    const SA = await api.sysGet(AVS());
    await Promise.all([GURPS4.lib(SA), need('gcs')]);
    const det = GURPS4.avppDetect && GURPS4.avppDetect(SA, c.data, c.name);
    c.system = SA.id;
    if (det) GURPS4.avppApply(SA, c.data, det, '');
    G$.ensureTpl(c, SA);
    const R = GURPS4.spellResources(c.data);
    if (R.length === 1) GURPS4.bindSpells(c.data, R[0]);
  }
  // Импорт файла персонажа. Без into — как на главной (новый или тот же по имени). С into — обновить именно этого персонажа:
  // окно со списком изменений, применить по «Обновить»; свое игровое остается (mergeUpd); «Вернуть» и Ctrl+Z в сообщении
  // после импорта откатывают к снимку до импорта. after(c) — перерисовать открытое (лист, мини-лист, стол). Возвращает
  // записанного персонажа или false.
  async function importChar(f, opt = {}) {
    if (!opt.into) return importFile(f, opt.have || (await api.charList()));
    const nm = f.name ? `«${f.name}»: ` : '';
    const old = await api.charLoad(opt.into);
    if (!old) {
      toast('Персонаж не найден', 'bad');
      return false;
    }
    const P = await parseFile(f);
    if (P.err) {
      toast(nm + P.err + (P.fmt ? '. ' + FORMATS : ''), 'bad');
      return false;
    }
    const { c } = P;
    if (GURPSY(old.system) && GURPSY(c.system)) {
      if (capOf(old.system, 'classes') && !capOf(c.system, 'classes'))
        try {
          await asAvpp(c);
        } catch (err) {
          console.warn('импорт АвПП', f.name, err);
        }
    } else if (c.system !== old.system) {
      toast(
        `${nm}в файле персонаж системы «${sysName0(c.system)}», а «${old.name || 'этот'}» — «${sysName0(old.system)}». Обновить нельзя`,
        'bad'
      );
      return false;
    }
    const warn = parsedWarn(P);
    const n = await mergeUpd(P, clone(old), false);
    if (!(await confirmDiff(old, n, diffChars(old, n), f.name))) return false;
    if (G$.Versions) await G$.Versions.snap(old, 'import', 'Перед обновлением из файла');
    await Chars.save(n);
    if (opt.after) await opt.after(n);
    toastUndo(`«${n.name || 'Персонаж'}» обновлен из файла${warn ? '. ' + warn : ''}${pbMiss(c)}`, async () => {
      await Chars.save(old);
      if (opt.after) await opt.after(old);
      toast(`«${old.name || 'Персонаж'}»: импорт отменен, все как до него`);
    });
    return n;
  }
  // ---------- пакетный импорт (главная: «Загрузить несколько» и перетаскивание пачки) ----------
  // Много файлов сразу (выбор нескольких, папка, перетаскивание пачки): по ходу ничего не спрашивается, файлы с вопросом
  // (похож на АвПП, такой персонаж уже есть) ждут в очереди до конца прохода, потом — по одному окну. В конце — сводка.
  // files — [{ name, text } | { name, err }]; info — { over, other }: сколько файлов не вошло в предел и сколько прочих в папке.
  async function importBatch(H, files, info = {}) {
    const { list, render, go, ensureTpl, sysName } = H;
    const R = [],
      Q = [];
    let skipAll = false,
      saved = 0;
    const box = Rules.modal(
      HTM`<div class="hb-body"><h2>Загрузка персонажей</h2><p class="hb-prog muted" aria-live="polite">Подготовка…</p>\
        <progress class="hb-bar" max="${files.length}" value="0"></progress></div>`,
      'wide himpb'
    );
    const body = $('.hb-body', box),
      prog = $('.hb-prog', box),
      bar = $('.hb-bar', box);
    const store = async (it, how, same) => {
      const n = await storeChar(it.P, how, same, list);
      Object.assign(it, { st: how === 'new' ? 'ok' : how, id: n.id, name: n.name || 'Без имени', why: '' });
      saved++;
    };
    const mark = (it, P) => {
      const w = parsedWarn(P);
      it.note = [w, pbMiss(P.c).replace(/^\. /, '')].filter(Boolean).join('. ');
    };
    for (let i = 0; i < files.length; i++) {
      const f = files[i],
        it = { file: f.name };
      R.push(it);
      prog.textContent = `${i + 1} из ${files.length}: ${f.name}`;
      bar.value = i;
      // окно успевает показать ход, интерфейс не замирает
      await new Promise(r => setTimeout(r, 0));
      if (f.err) {
        Object.assign(it, { st: 'err', why: f.err });
        continue;
      }
      if (!/\.(json|gcs|xml)$/i.test(f.name)) {
        Object.assign(it, { st: 'err', why: 'формат не распознан' });
        continue;
      }
      let P;
      try {
        P = await parseFile(f);
      } catch (err) {
        console.warn('импорт', f.name, err);
        P = { err: 'ошибка разбора: ' + err.message };
      }
      if (P.err) {
        Object.assign(it, { st: 'err', why: P.err });
        continue;
      }
      it.P = P;
      it.name = P.c.name || 'Без имени';
      it.sys = P.c.system;
      if (P.avpp || sameIn(P.c, list)) {
        Q.push(it);
        continue;
      }
      mark(it, P);
      await store(it, 'new');
    }
    bar.value = files.length;
    // очередь вопросов: по одному окну; «Пропустить все» — остальные файлы с вопросом не загружаются
    Hold.on = true;
    try {
      await askQueue();
    } finally {
      Hold.on = false;
    }
    async function askQueue() {
      for (let k = 0; k < Q.length; k++) {
        const it = Q[k],
          nm = `«${it.file}»: `;
        if (skipAll) {
          Object.assign(it, { st: 'skip', why: 'вопросы пропущены («Пропустить все»)' });
          continue;
        }
        prog.textContent = `Вопросы: ${k + 1} из ${Q.length}`;
        const more = [
          ['skip', 'Пропустить файл'],
          ['skipall', 'Пропустить все'],
        ];
        if (it.P.avpp) {
          let a;
          try {
            a = await avppImport(it.P.c, nm, ensureTpl, more);
          } catch (err) {
            console.warn('импорт АвПП', it.file, err);
          }
          if (a === 'skipall') skipAll = true;
          if (a === 'skip' || a === 'skipall') {
            Object.assign(it, { st: 'skip', why: 'отказ пользователя' });
            continue;
          }
          it.sys = it.P.c.system;
        }
        mark(it, it.P);
        const same = sameIn(it.P.c, list);
        let how = 'new';
        if (same) {
          how = await choose(
            `«${it.name}» уже есть`,
            `${nm}персонаж с таким именем и системой «${sysName(it.P.c.system)}» уже есть в списке. Пропустить файл, заменить существующего данными из файла или добавить копию?`,
            [
              ['skip', 'Пропустить', true],
              ['upd', 'Заменить'],
              ['copy', 'Добавить копию'],
              ['skipall', 'Пропустить все'],
            ]
          );
          if (how === 'skipall') skipAll = true;
          if (!how || how === 'skip' || how === 'skipall') {
            Object.assign(it, { st: 'dup', why: 'такой персонаж уже есть', same });
            continue;
          }
        }
        await store(it, how, same);
      }
    }
    // список за окном — один раз, после всех записей
    if (saved) render();
    if (!box.isConnected) {
      dropHold();
      return R;
    }
    const row = (it, i) => {
      const meta = [it.file, it.sys && sysName(it.sys)].filter(Boolean).map(esc).join(' · ');
      if (it.id)
        return HTM`<li class="hb-ok" data-hbrow="${i}"><span class="hb-t"><b>${esc(it.name)}</b>${
          it.st === 'copy' ? ' <span class="badge">копия</span>' : it.st === 'upd' ? ' <span class="badge">заменен</span>' : ''
        } <small class="muted">${meta}</small>${it.note ? `<small class="hb-note">${esc(it.note)}</small>` : ''}</span>\
          <button type="button" class="btn sm ghost" data-hbopen="${esc(it.id)}">Открыть</button></li>`;
      if (it.st === 'dup')
        return HTM`<li class="hb-dup" data-hbrow="${i}"><span class="hb-t"><b>${esc(it.name)}</b> <small class="muted">${meta}</small>\
          <small class="hb-note">Уже есть в списке — пропущен</small></span><span class="row gap">\
          <button type="button" class="btn sm ghost" data-hbdo="upd" data-hbi="${i}">Заменить</button>\
          <button type="button" class="btn sm ghost" data-hbdo="copy" data-hbi="${i}">Добавить копию</button></span></li>`;
      return HTM`<li class="hb-bad" data-hbrow="${i}"><span class="hb-t"><b>${esc(it.file)}</b> <small class="hb-note">${esc(it.why)}</small></span></li>`;
    };
    const head = () => {
      const ok = R.filter(x => x.id),
        cp = ok.filter(x => x.st === 'copy').length,
        up = ok.filter(x => x.st === 'upd').length,
        dup = R.filter(x => x.st === 'dup').length,
        bad = R.filter(x => !x.id && x.st !== 'dup').length;
      return [
        `Загружено: ${ok.length}${cp || up ? ` (копий: ${cp}, заменено: ${up})` : ''}`,
        dup ? `Уже были в списке: ${dup}` : '',
        bad ? `Пропущено: ${bad}` : '',
        info.over ? `Сверх предела ${BATCH_MAX} файлов не загружено: ${info.over}` : '',
        info.other ? `Прочие файлы в папке (не персонажи) пропущены: ${info.other}` : '',
      ].filter(Boolean);
    };
    const report = () =>
      [
        ...head(),
        '',
        ...R.map(x =>
          x.id
            ? `+ ${x.name} — ${x.file}${x.st === 'copy' ? ' (копия)' : x.st === 'upd' ? ' (заменен)' : ''}${x.note ? ' — ' + x.note : ''}`
            : x.st === 'dup'
              ? `= ${x.name} — ${x.file}: уже есть, пропущен`
              : `- ${x.file}: ${x.why}`
        ),
      ].join('\n');
    const groups = [
      ['Загружены', R.map((x, i) => [x, i]).filter(([x]) => x.id)],
      ['Уже есть в списке', R.map((x, i) => [x, i]).filter(([x]) => !x.id && x.st === 'dup')],
      ['Пропущены', R.map((x, i) => [x, i]).filter(([x]) => !x.id && x.st !== 'dup')],
    ];
    body.innerHTML = HTM`<h2>Загрузка завершена</h2><p class="hb-sum">${head().map(esc).join('<br>')}</p>${groups
      .filter(g => g[1].length)
      .map(([t, L]) => `<h3>${t}</h3><ul class="hb-res">${L.map(([x, i]) => row(x, i)).join('')}</ul>`)
      .join(
        ''
      )}<div class="row gap hb-foot"><button type="button" class="btn ghost sm" data-hbrep="1">${icon('copy')}Скопировать отчет</button>\
      <span class="sp"></span><button type="button" class="btn sm" data-mclose="1">Готово</button></div>`;
    dropHold();
    box.addEventListener('click', async e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.hbopen) {
        Rules.close();
        try {
          return await go('char', { charId: b.dataset.hbopen, tab: 'sheet', char: null });
        } catch (err) {
          console.warn('импорт: лист не открылся', err);
          return go('home');
        }
      }
      if (b.dataset.hbrep) {
        try {
          await navigator.clipboard.writeText(report());
          toast('Отчет скопирован');
        } catch (err) {
          toast('Не удалось скопировать отчет', 'bad');
        }
        return;
      }
      if (b.dataset.hbdo) {
        const i = Number(b.dataset.hbi),
          it = R[i];
        if (!it || it.id) return;
        b.disabled = true;
        await store(it, b.dataset.hbdo, b.dataset.hbdo === 'upd' ? sameIn(it.P.c, list) || it.same : null);
        // строка и итог меняются на месте, окно не перестраивается
        const li = $(`[data-hbrow="${i}"]`, box);
        if (li) li.outerHTML = row(it, i);
        $('.hb-sum', box).innerHTML = head().map(esc).join('<br>');
        render();
      }
    });
    return R;
  }
  return { importChar, importFile, choose, importBatch };
}
