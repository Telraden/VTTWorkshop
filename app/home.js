import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { $, $$, HTM, askOk, askText, cleanChar, clone, esc, icon, setTheme, smartHit, toast, toastUndo, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Campaign } from './campaign.js';
import { Lore } from './lore.js';
import { Rules } from './rules.js';
import { Fresh, normQ } from './util-base.js';
import { need } from './lazy.js';
import { Chars, Trash, Kind } from './data-io.js';
import { gurpsy, capOf, sysWith } from './sys-ui.js';
import { Sel } from './ui-select.js';
// Главная: список персонажей, кампании, импорт и резервные копии, плитки инструментов
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js.
// что поддерживает импорт — одной строкой для подсказок и ошибок
const FORMATS = 'Поддерживаются .json VTT Workshop и Pathbuilder 2e, .gcs (GCS 5) и .xml GMentor';
// окно «Новый персонаж: система»: импорт сразу при создании — кнопки главной «Импорт» и «Загрузить несколько»
const SYS_IMP = () =>
  HTM`<div class="row gap sys-imp"><span class="muted">Персонаж уже есть в файле (GCS, GMentor, Pathbuilder, VTT Workshop)?</span>                <button type="button" class="btn ghost sm" data-sysimp="imp">${icon('import')}Импорт из файла</button>                <button type="button" class="btn ghost sm" data-sysimp="impMany">${icon('import')}Загрузить несколько</button></div>`;
// пакетный импорт: не больше стольких файлов за раз
const BATCH_MAX = 200;
// Пустой черновик «Создания»: отпечаток нового персонажа хранится вне его данных (Fresh в util-base.js, localStorage по id),
// в файл, экспорт, копии и сеть не попадает. Если из «Создания» ушли без единой правки, на главной черновик удаляется
// без вопроса (а не остается «Без имени»). Не трогается, пока открыт в другой вкладке.
const markFresh = c => Fresh.mark(c);
async function dropFresh(list) {
  Fresh.keep(list.map(x => x.id));
  const cand = list.filter(x => x.wiz && !String(x.name || '').trim());
  if (!cand.length) return list;
  const open = new Set(
    ((G$.Tabs && G$.Tabs.list && G$.Tabs.list()) || [])
      .filter(t => t.snap && t.snap.view === 'char' && !(G$.Tabs.active && G$.Tabs.active() === t.id))
      .map(t => t.snap.charId)
  );
  const gone = new Set();
  for (const x of cand) {
    if (open.has(x.id)) continue;
    const mark = Fresh.get(x.id);
    const c = await api.charLoad(x.id).catch(() => null);
    if (!c) continue;
    // без отметки в localStorage — отметка прежних версий (поле freshSig в файле)
    const same = mark ? Fresh.hash(c) === mark : c.freshSig && Fresh.sigOf(c) === c.freshSig;
    if (same) {
      await api.charDelete(x.id);
      Fresh.drop(x.id);
      gone.add(x.id);
    } else {
      if (mark) Fresh.drop(x.id);
      // персонаж изменен: старая отметка из файла убирается
      if (c.freshSig) {
        delete c.freshSig;
        await Chars.save(c);
      }
    }
  }
  return gone.size ? list.filter(x => !gone.has(x.id)) : list;
}
// короткое описание системы в окне выбора (что за система и что в ней создается)
const SYS_ABOUT = {
  fom2: 'Fate в мире Морровинда: аспекты, знак рождения, народ, навыки, трюки',
  gurps4: 'Универсальная система на очках: атрибуты, черты, навыки, заклинания',
  avpp: 'Warcraft на правилах GURPS 4e: расы и классы Азерота, школы магии, ремесло',
  dnd2024: 'Открытый контент SRD 5.2: класс, вид, предыстория, характеристики, заклинания',
  pf2e: 'Открытый контент ORC: класс, народ, наследие, предыстория, черты',
};
// корзина удаленных персонажей — data-io.js Trash
const { MAX: TRASH_MAX, DAYS: TRASH_DAYS, get: trashGet, put: trashPut } = Trash;
// поиск, порядок и вкладка кампании помнятся между запусками (kv home:ui)
let uiLoaded = false,
  hMenuBound = false,
  // снятие выбора карточек (ui-select.js) — одно подключение на открытую главную
  homeSelOff = null;
const saveHomeUi = hs => api.kvSet('home:ui', { q: hs.q || '', sort: hs.sort || 'date', camp: hs.camp || '' });
// имя копии: «Имя (копия)», дальше «Имя (копия 2)», «Имя (копия 3)»; хвосты «(копия) (копия)» снимаются
function copyName(name, names) {
  const base = String(name || '')
    .replace(/(\s*\(копия(?: \d+)?\))+\s*$/, '')
    .trim();
  const have = new Set(names.map(n => String(n || '').trim()));
  if (!have.has(base + ' (копия)')) return base + ' (копия)';
  let k = 2;
  while (have.has(`${base} (копия ${k})`)) k++;
  return `${base} (копия ${k})`;
}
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
const sameIn = (c, have) => (have || []).find(x => x.system === c.system && normQ((x.name || '').trim()) === normQ((c.name || '').trim()));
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
// выбор файла и импорт поверх персонажа: кнопки «Импорт» в мини-листе и в шапке листа
async function importOver(charId, after) {
  const f = await api.openText(['json', 'gcs', 'xml']);
  if (!f) return false;
  return importChar(f, { into: charId, after });
}
reg({ importChar: () => importChar, importOver: () => importOver });
async function home(v) {
  // имена приложения приходят через реестр: модуль подключен раньше app.js
  const { ENGINES, crumbs, ensureTpl, go, homeState, newChar, openBuilder, render, state, topAct } = G$;
  if (!uiLoaded) {
    uiLoaded = true;
    const u = await api.kvGet('home:ui', null);
    if (u && typeof u === 'object') {
      if (typeof u.q === 'string') homeState.q = u.q;
      if (['date', 'name', 'sys'].includes(u.sort)) homeState.sort = u.sort;
      if (typeof u.camp === 'string') homeState.camp = u.camp;
    }
  }
  setTheme(null);
  crumbs(['Home']);
  // сообщение, отложенное до перезагрузки (восстановление из копии)
  try {
    const m = sessionStorage.getItem('vtt:afterReload');
    if (m) {
      sessionStorage.removeItem('vtt:afterReload');
      setTimeout(() => toast(m), 300);
    }
  } catch (e) {
    /* хранилище сессии недоступно: сообщение не покажется, данные уже восстановлены */
  }
  // «Системы и пакеты» — в настройках, «Настройки» — шестерня в шапке (решения автора 14.12.2026): в старом интерфейсе кнопки прежние
  topAct(
    G$.Qol && G$.Qol.get('oldUi')
      ? HTM`<button type="button" class="btn ghost" data-go="systems">${icon('package')}Системы и пакеты</button><button type="button" class="btn ghost" data-go="about">${icon('settings')}\
        Настройки</button>`
      : ''
  );
  if (G$.Qol && G$.Qol.ready) await G$.Qol.ready;
  const oldUi = !!(G$.Qol && G$.Qol.get('oldUi'));
  const [list0, sys, trash] = await Promise.all([api.charList(), api.sysList(), trashGet()]);
  const listAll = await dropFresh(list0);
  // спутники (pets.js) — не отдельной строкой, а под хозяином; спутник без хозяина в списке — обычной строкой
  const petsBy = new Map();
  for (const c of listAll) if (c.petOf && listAll.some(o => o.id === c.petOf)) petsBy.set(c.petOf, [...(petsBy.get(c.petOf) || []), c]);
  const list = listAll.filter(c => !(c.petOf && petsBy.has(c.petOf)));
  // выбранные карточки для действий сразу над несколькими персонажами; щелчок по пустому месту списка и Esc снимают выбор
  // (ui-select.js, решение автора 15.12.2026; повторное нажатие — тот же флажок)
  const sel = new Set();
  if (homeSelOff) homeSelOff();
  homeSelOff = Sel.on({
    root: () => document.getElementById('clist'),
    item: '.citem',
    has: () => sel.size > 0,
    clear: () => {
      sel.clear();
      draw();
    },
  });
  G$.SYSLIST = sys;
  await Lore.ensure();
  const cbooks = Lore.books().filter(b => b.kind === 'campaign'),
    camps = [...new Set([...cbooks.map(b => b.name), ...list.map(c => c.campaign)].filter(Boolean))].sort();
  // дата в игре у кампаний: общий календарь (kv cal:<id кампании>) и календарь системы кампании
  const CAMP_CAL = {},
    SYS_CAL = {};
  await Promise.all(
    cbooks.map(async b => {
      CAMP_CAL[b.id] = await api.kvGet('cal:' + b.id, null);
      if (b.sys && !SYS_CAL[b.sys]) SYS_CAL[b.sys] = Campaign.calendarOf(await api.sysGet(b.sys));
    })
  );
  // свой календарь кампании главнее календаря системы
  const calK = B =>
    Campaign.calendarOf(null, B.id) !== Campaign.GREG
      ? Campaign.calendarOf(null, B.id)
      : (B.sys && SYS_CAL[B.sys]) || Campaign.calendarOf(null);
  // задать дату кампании: она ложится в общий календарь и в календарь каждого персонажа кампании
  const setCampDate = async (B, t) => {
    for (const key of new Set(['cal:' + B.id, 'cal:' + B.name])) await api.kvSet(key, t);
    CAMP_CAL[B.id] = t;
    for (const x of list.filter(c => c.campId === B.id || c.campaign === B.name)) {
      const c = await api.charLoad(x.id);
      if (!c) continue;
      const old = c.calendar || {};
      c.calShared = true;
      c.calendar = { ...old, y: t.y, m: t.m, d: t.d, h: t.h, stamp: t.stamp, log: old.log || [] };
      if (t.min) c.calendar.min = t.min;
      else delete c.calendar.min;
      delete c.calendar.wshift;
      await Chars.save(c);
    }
  };
  const dateDlg = async B => {
    const S = B.sys ? await api.sysGet(B.sys) : null,
      K = Campaign.calendarOf(S, B.id),
      t0 = CAMP_CAL[B.id] || { ...K.start, h: K.start.h ?? 8 };
    const box = Rules.modal(
      HTM`<h2>Дата в игре</h2><p><b>${esc(B.name)}</b></p><p class="muted">Общая дата для всех персонажей кампании. Время, прошедшее у одного, идет у всех.</p>
        <div class="row gap"><label class="f">День<input type="number" min="1" data-cd="d" value="${t0.d}" style="width:5rem"></label>\
        <label class="f">Месяц<select data-cd="m" style="min-width:9rem">${K.months
          .map((m, i) => `<option value="${i}"${i === t0.m ? ' selected' : ''}>${esc(m[0])}</option>`)
          .join('')}</select></label>\
        <label class="f">Год${K.era ? ' (' + esc(K.era) + ')' : ''}<input type="number" data-cd="y" value="${t0.y}" style="width:7rem"></label>\
        <label class="f">Час<input type="number" min="0" max="23" data-cd="h" value="${t0.h}" style="width:5rem"></label></div>
        ${B.sys ? '' : '<p class="muted small">У кампании не задана система, поэтому календарь обычный.</p>'}
        <div class="row gap"><button type="button" class="btn" data-cdok="1">Сохранить дату</button></div>`
    );
    box.onclick = async ev => {
      if (!ev.target.closest('[data-cdok]')) return;
      const g = k => Number($(`[data-cd="${k}"]`, box).value),
        m = Math.max(0, Math.min(K.months.length - 1, g('m') || 0)),
        t = {
          y: g('y') || 1,
          m,
          d: Math.max(1, Math.min(K.months[m][1], g('d') || 1)),
          h: Math.max(0, Math.min(23, g('h') || 0)),
          log: (CAMP_CAL[B.id] || {}).log || [],
          stamp: Date.now(),
        };
      await setCampDate(B, t);
      $('#mdl').remove();
      toast(`Дата кампании «${B.name}»: ${Campaign.dateText(K, t)}`);
      render();
    };
  };
  // сетевая игра по этой кампании идет: сколько игроков подключено
  const netLine = B => {
    const N = B && G$.Net && G$.Net.status(),
      H = N && N.host;
    if (!H || !H.on || (H.campId || '') !== B.id) return '';
    const n = (H.players || []).length;
    return HTM`<p class="small net-live">Сетевая игра идет · игроков: ${n}${n ? ' (' + esc(H.players.map(p => p.name).join(', ')) + ')' : ''}</p>`;
  };
  // вкладка кампании: свой стол, сеть, хроника и лор; система и дата; редкое (переименовать, удалить) — в «⋯».
  // Имя кампании и число персонажей — на вкладке над блоком, «Новый персонаж» — в строке «Персонажи» (берет кампанию вкладки):
  // здесь не повторяются (замечание автора 20.12.2026 «эта менюшка вся ну очень перегружена»)
  const hub = () => {
    const k = homeState.camp;
    if (!k || k === '-') return '';
    const b = Lore.byName(k),
      B = b && Lore.book(b.id);
    if (!B)
      return HTM`<div class="camp-hub"><div class="row gap"><button type="button" class="btn sm" data-hmk="${esc(k)}">${icon('plus')}Завести книгу кампании</button><span class="muted small">Книга дает кампании \
        систему, свой стол, хронику и лор.</span></div></div>`;
    return HTM`<div class="camp-hub">${netLine(B)}<div class="row gap camp-acts">${
      // в «Старом интерфейсе» у строки «Персонажи» на широком экране нет «Нового персонажа» — кнопка остается здесь
      G$.Qol && G$.Qol.get('oldUi')
        ? HTM`<button type="button" class="btn sm" data-hnew="${B.id}">${icon('plus')}Новый персонаж</button>`
        : ''
    }<button type="button" class="btn ghost sm" data-htable="${B.id}">${icon('map')}Стол кампании</button>\
      <button type="button" class="btn ghost sm" data-hnet="${B.id}" data-tip="Игроки подключаются из своего приложения">${icon('u-party')}Провести по сети</button>\
      <button type="button" class="btn ghost sm" data-hchron="${B.id}">${icon('journal')}Хроника</button><button type="button" class="btn ghost sm" data-hlore="${B.id}">${icon('spellbook')}Лор</button>\
      <span class="sp"></span><select data-hsys="${B.id}" aria-label="Система кампании"><option value="">Система не задана</option>${sys
        .map(x => `<option value="${x.id}"${B.sys === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
        .join('')}</select>\
      <button type="button" class="btn ghost sm" data-hdate="${B.id}" data-tip="Общая дата для всех персонажей кампании">Дата в игре: ${
        CAMP_CAL[B.id] ? esc(Campaign.dateText(calK(B), CAMP_CAL[B.id])) : 'не задана'
      }</button>\
      <span class="h-morew"><button type="button" class="btn ghost sm h-moreb" data-hmore="1" aria-haspopup="menu" aria-expanded="false" aria-label="Еще: кампания">⋯</button><span class="h-menu" role="menu" hidden>\
      <button type="button" role="menuitem" data-hren="${B.id}">${icon('wizard')}Переименовать кампанию</button>\
      <button type="button" role="menuitem" class="danger-t" data-hdel="${B.id}" data-tip="Книга лора и хроника; персонажи останутся без кампании">${icon('delete')}Удалить кампанию</button></span></span></div></div>`;
  };
  const sysName = id => (sys.find(s => s.id === id) || {}).name || id;
  const ini = n =>
    esc(
      (n || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    );
  const draw = () => {
    const q = normQ(homeState.q.trim());
    let l = list.filter(
      c =>
        (!homeState.camp || (homeState.camp === '-' ? !c.campaign : c.campaign === homeState.camp)) &&
        (!q || smartHit([c.name, c.concept, c.campaign, sysName(c.system)].join(' '), q)) &&
        Kind.ok(homeState, c)
    );
    for (const id of [...sel]) if (!list.some(c => c.id === id)) sel.delete(id);
    l.sort(
      homeState.sort === 'name'
        ? (a, b) => (a.name || '').localeCompare(b.name || '')
        : homeState.sort === 'sys'
          ? (a, b) => sysName(a.system).localeCompare(sysName(b.system))
          : (a, b) => (b.updated || '').localeCompare(a.updated || '')
    );
    // уровень и классы (D&D, PF2e), очки (GURPS), народ — коротко под именем
    const brief = c => {
      const p = c.peek || {},
        S = sys.find(x => x.id === c.system) || {},
        E = ENGINES[S.engine] || {},
        ru = id => (E.ru ? E.ru(id, id) : id);
      const parts = [];
      if (p.lvl && p.cls && p.cls.length) parts.push('ур. ' + p.lvl + ' · ' + p.cls.map(ru).join(' / '));
      else if (p.pts) parts.push(p.pts + ' оч.');
      // народ: переведенный движком (D&D, PF2e) или уже русский; внутренний id (dunmer) не показывается
      const rc = p.race ? ru(p.race) : '';
      if (rc && (E.ru || /[а-яё]/i.test(rc))) parts.push(rc);
      return parts.join(' · ');
    };
    const card = c =>
      HTM`<article class="citem${sel.has(c.id) ? ' sel' : ''}" draggable="true" data-cdrag="${c.id}" data-tip="Перетащи на вкладку кампании, чтобы привязать">\
        <label class="csel" data-tip="Выбрать для действий над несколькими"><input type="checkbox" data-csel="${c.id}"${sel.has(c.id) ? ' checked' : ''} \
        aria-label="Выбрать ${esc(c.name || 'Без имени')}"></label><span class="ava">${c.name ? ini(c.name) : icon('character')}</span><button type="button" class="copen" data-open="${c.id}"><b>${esc(c.name || 'Без имени')}</b>\
        <small>${GURPS4.avClassIco(c)}${Kind.tag(c)}${c.wiz ? '<i class="cdraft">создание не закончено</i> · ' : ''}${c.net ? '<i class="cdraft" data-tip="Персонаж хранится у ведущего. Твои правки уйдут ему при следующем подключении.">копия из сетевой игры</i> · ' : ''}${esc(sysName(c.system))}${brief(c) ? ' · ' + esc(brief(c)) : ''}${c.concept ? ' · ' + esc(c.concept) : ''}${
          c.updated ? ' · изменен ' + new Date(c.updated).toLocaleDateString('ru-RU') : ''
        }</small>\
        </button>
      <details class="camp-m${c.campaign ? '' : ' empty'}"><summary${c.campaign && c.campaign.length > 18 ? ` data-tip="${esc(c.campaign)}"` : ''}>${icon('u-campaign')}<span>${esc(c.campaign || 'Кампания')}</span></summary>\
        <select class="camp" data-camp="${c.id}" data-tip="Кампания персонажа" aria-label="Кампания персонажа">${campOpts(c)}</select></details>\
        <span class="row"><button type="button" class="x" data-dup="${c.id}" data-tip="Сделать копию персонажа" aria-label="Сделать копию персонажа">${icon('copy')}</button><button type="button" class="x" data-del="${c.id}\
        " \
        data-tip="Удалить (можно вернуть из корзины)" aria-label="Удалить (можно вернуть из корзины)">${icon('delete')}</button>\
        </span>${
          petsBy.has(c.id)
            ? `<span class="cpets"><small>Спутники:</small>${petsBy
                .get(c.id)
                .map(x => `<button type="button" class="chip" data-open="${x.id}">${esc(x.name || 'Без имени')}</button>`)
                .join('')}</span>`
            : ''
        }</article>`;
    // создание не закончено — отдельной группой сверху, чтобы черновики не терялись среди готовых персонажей
    const drafts = l.filter(c => c.wiz),
      done = l.filter(c => !c.wiz);
    const groups = [
      ...(drafts.length ? [['Не доделаны', drafts]] : []),
      // группа «Без кампании» — только когда есть и привязанные персонажи: иначе она повторяет «Все»
      ...(homeState.camp || !camps.length || !done.some(c => c.campaign)
        ? [[drafts.length ? 'Персонажи' : null, done]]
        : [...camps.map(k => [k, done.filter(c => c.campaign === k)]), ['Без кампании', done.filter(c => !c.campaign)]]),
    ].filter(([, x]) => x.length);
    Morph.html(
      $('#ctabs'),
      [
        ['', 'Все'],
        ...camps.map(k => [k, k]),
        // «Без кампании» — когда есть кампании: и фильтр, и место, куда перетащить персонажа, чтобы отвязать
        // (в том числе когда привязаны все); вкладки не пропадают и не появляются при перетаскивании
        ...(camps.length ? [['-', 'Без кампании']] : []),
      ]
        .map(
          ([k, n]) =>
            `<button type="button" role="tab" aria-selected="${homeState.camp === k}" class="ctab${homeState.camp === k ? ' on' : ''}" data-ctab="${esc(k)}">${esc(n)}${
              k && k !== '-' ? ` <small>${list.filter(c => c.campaign === k).length}</small>` : ''
            }</button>`
        )
        .join('') +
        `<button type="button" class="ctab add" data-cnew="1" data-tip="Новая кампания" aria-label="Новая кампания">${icon('plus')}</button>` +
        (trash.length && !oldUi
          ? `<button type="button" class="ctab ctrash" id="hTrash">${icon('delete')}Корзина <small>${trash.length}</small></button>`
          : '')
    );
    Morph.html($('#chub'), hub());
    Morph.html(
      $('#cbatch'),
      sel.size
        ? HTM`<div class="hbatch row gap"><b>Выбрано: ${sel.size}</b><select data-bcamp="1" data-tip="Привязать выбранных к кампании" aria-label="Привязать выбранных к кампании">\
          <option value="">В кампанию…</option>${camps
            .map(k => `<option value="${esc(k)}">${esc(k)}</option>`)
            .join('')}<option value="-">Убрать из кампании</option><option value="__new">+ Новая кампания…</option></select>\
          <button type="button" class="btn ghost sm" data-bexp="1">${icon('export')}Сохранить в файлы</button>\
          <button type="button" class="btn ghost sm" data-bdel="1">${icon('delete')}Удалить</button>\
          <button type="button" class="btn ghost sm" data-ball="1">Выбрать всех в списке</button>\
          <button type="button" class="btn ghost sm" data-bclr="1">Снять выбор</button></div>`
        : ''
    );
    shown = l.map(c => c.id);
    Morph.html(
      $('#clist'),
      groups
        .map(([k, x]) => (k ? `<h3 class="lvl">${esc(k)} <span class="badge">${x.length}</span></h3>` : '') + x.map(card).join(''))
        .join('') ||
        `<p class="muted">${
          list.length
            ? homeState.camp && homeState.camp !== '-' && !homeState.q.trim()
              ? 'В этой кампании пока никого. Создай персонажа или перетащи готового на вкладку кампании.'
              : 'Никого не нашлось.'
            : 'Пока никого. Создай персонажа или перетащи сюда файл .json, .gcs или .xml.'
        }</p>`
    );
  };
  let shown = [];
  // список кампаний у карточки: только существующие; кампания другой системы недоступна; в конце — новая
  const campSys = k => {
    const cb = Lore.byName(k),
      B = cb && Lore.book(cb.id);
    return (B && B.sys) || '';
  };
  const campOpts = c =>
    [
      `<option value=""${c.campaign ? '' : ' selected'}>Без кампании</option>`,
      ...camps.map(k => {
        const s2 = campSys(k),
          bad = s2 && s2 !== c.system;
        return `<option value="${esc(k)}"${c.campaign === k ? ' selected' : ''}${bad ? ' disabled' : ''}>${esc(k)}${
          bad ? ' (другая система: ' + esc(sysName(s2)) + ')' : ''
        }</option>`;
      }),
      '<option value="__new">+ Новая кампания…</option>',
    ].join('');
  // новая кампания по имени: если такая уже есть (без учета регистра и «ё») — берется она; система — от персонажа
  const newCamp = async sysId => {
    const n = (await askText('Название новой кампании')) || '';
    if (!n.trim()) return null;
    const ex = camps.find(k => normQ(k) === normQ(n.trim()));
    if (ex) return ex;
    Lore.newCampaign(n.trim(), sysId || undefined);
    await Lore.flush();
    return n.trim();
  };
  // «Старый интерфейс» (Удобства, решение автора 13.12.2026): прежняя главная с блоками «Главное» и «Инструменты»
  if (oldUi) {
    // «Инструменты» сворачиваются; свернутое состояние запоминается
    let toolsOpen = true;
    try {
      toolsOpen = localStorage.getItem('vtt:homeTools') !== '0';
    } catch (e) {
      /* без запоминания */
    }
    Morph.html(
      v,
      HTM`<div class="home">
      <h1 class="sr-only">VTT Workshop: главная</h1>
      <section class="blk"><div class="row between gap h-head"><h2>Персонажи <span class="badge">${list.length}</span>\
        </h2><span class="row gap h-acts"><button type="button" class="btn h-newb" data-pick="new">${icon('plus')}Новый персонаж</button><button type="button" class="btn ghost" id="imp" data-tip="Открыть файл персонажа. ${FORMATS}. Файл можно и перетащить на \
        этот экран">${icon('import')}Импорт</button><button type="button" class="btn ghost" id="impMany" data-tip="Загрузить сразу \
        много персонажей: несколько файлов или папку. ${FORMATS}. Пачку файлов или папку можно и перетащить на этот экран">${icon('import')}Загрузить несколько</button><button type="button" class="btn ghost" id="bkMake">${icon('export')}Резервная копия</button>\
        <button type="button" class="btn ghost" id="bkLoad">${icon('update')}Восстановить из копии</button>${
          trash.length
            ? `<button type="button" class="btn ghost" id="hTrash">${icon('delete')}Корзина <span class="badge">${trash.length}</span></button>`
            : ''
        }<span class="h-morew"><button type="button" class="btn ghost h-moreb" data-hmore="1" aria-haspopup="menu" aria-expanded="false" data-tip="Импорт, загрузка нескольких, резервная копия" aria-label="Еще действия">⋯</button><span class="h-menu" role="menu" hidden><button type="button" role="menuitem" data-hproxy="imp">${icon('import')}Импорт</button><button type="button" role="menuitem" data-hproxy="impMany">${icon('import')}Загрузить несколько</button><button type="button" role="menuitem" data-hproxy="bkMake">${icon('export')}Резервная копия</button><button type="button" role="menuitem" data-hproxy="bkLoad">${icon('update')}Восстановить из копии</button></span></span></span></div>
      <div class="hfilter frow">\
        <input id="hq" type="search" aria-label="Поиск персонажей" placeholder="Поиск по имени, концепции, кампании" value="${esc(homeState.q)}"><select id="hsort" aria-label="Порядок персонажей">\
        <option value="date">Сначала недавние</option><option value="name">По имени</option><option value="sys">По системе</option>\
        </select>${Kind.sel(homeState, list)}</div><div class="ctabs" id="ctabs" role="tablist" aria-label="Кампании"></div><div id="chub"></div><div id="cbatch"></div>
      <div class="clist" id="clist">\
        </div></section>
      <section class="blk"><h2>Главное</h2><div class="sgrid tiles h-main"><button type="button" class="sys" data-pick="new">${icon('wizard')}\
        <b>Новый \
        персонаж</b>\
        <small>Выбери систему. Пошаговое создание с проверкой правил.</small></button>
        <button type="button" class="sys" data-go2="table">${icon('map')}<b>Стол</b>\
        <small>Карта, токены, стены, свет, туман войны и бой. Для игроков — отдельное окно на второй экран.</small></button>
        <button type="button" class="sys" \
        data-go2="lore">${icon('journal')}<b>Лор и кампании</b>\
        <small>Миры и кампании: места, НИП, фракции, сессии, раздаточные материалы. Можно показывать игрокам на втором экране.</small>\
        </button>
        <button type="button" class="sys" data-go2="net">${icon('u-party')}<b>Сетевая игра</b><small>Провести игру для игроков по сети или подключиться к ведущему</small></button></div></section>
      <section class="blk"><details class="h-tools" id="hTools"${toolsOpen ? ' open' : ''}><summary><h2>Инструменты</h2></summary><div class="sgrid tiles">
        <button type="button" class="sys" data-pick="builder">${icon('template')}<b>Пустой бланк</b>\
        <small>Выбери систему. Собери лист под себя, распечатай или сохрани PDF с полями.</small>\
        </button>
        <button type="button" class="sys" data-sndopen="1">${icon('u-music')}<b>Музыка</b><small>Плейлисты, обстановка и эффекты: загрузи свои файлы и собери плейлисты.</small></button>
        <button type="button" class="sys" data-go2="maps">${icon('u-builder-map')}<b>Картограф</b>\
        <small>Карты мира и регионов, боевые карты и подземелья. Сохраняются картинкой или переносятся на стол.</small></button>
        <button type="button" class="sys" data-go2="tokens">${icon('character')}<b>Мастерская токенов</b>\
        <small>Токен из любой картинки: форма, рамка, фон, оттенок и подпись. Сохраняется картинкой, персонажу или в библиотеку.</small>\
        </button>
        <button type="button" class="sys" id="hComp">${icon('search')}<b>Компендиум</b><small>Поиск по правилам, пакетам и своим правилам. Открывается \
        из любого места: Ctrl+Q.</small>\
        </button>
        <button type="button" class="sys" data-qol="tables">${icon('dice')}<b>Таблицы</b><small>Случайные таблицы ведущего: встречи, добыча, погода, слухи. Итог броска уходит в чат.</small></button>
        <button type="button" class="sys" data-go2="mass">${icon('shield')}<b>Массовый бой</b><small>Армии, сила отрядов, стратегии и раунды \
        боя по GURPS Mass Combat.</small>\
        </button>
        <button type="button" class="sys" data-foe="1">${icon('shield')}<b>Конструктор врагов</b><small>Враг GURPS или АвПП из расы и шаблона: звери, нежить, бойцы.</small></button>
        <button type="button" class="sys" data-go2="gurps">${icon('spellbook')}<b>Мастерская GURPS</b>\
        <small>Свои черты, навыки, заклинания и снаряжение для GMentor и GCS.</small></button>
        <button type="button" class="sys" data-go2="systems">${icon('package')}<b>Системы и пакеты</b>\
        <small>Установленные системы, пакеты контента, папка своих правил.</small></button></div></details></section></div>`
    );
    $('#hTools').addEventListener('toggle', e => {
      try {
        localStorage.setItem('vtt:homeTools', e.target.open ? '1' : '0');
      } catch (err) {
        /* без запоминания */
      }
    });
  } else {
    // главная — это общее меню, открытое на месте (app-menu.js): разделы сверху, у «Персонажей» подразделы — вкладки кампаний
    const MM = G$.MainMenu,
      mmHtml = MM ? MM.homeHtml() : '',
      rosterOn = !MM || MM.homeSec === 'roster';
    // порядок блоков списка (15.12.2026): вкладки кампаний → сведения о выбранной кампании → «Персонажи» и действия →
    // поиск и порядок → действия над выбранными → список (поиск — сразу над списком, сведения — под своей вкладкой)
    Morph.html(
      v,
      HTM`<div class="home mnuh">
      <h1 class="sr-only">VTT Workshop: главная</h1>${mmHtml}
      <section class="blk h-roster" id="hRoster"${rosterOn ? '' : ' hidden'}><div class="ctabs mnu-subs" id="ctabs" role="tablist" aria-label="Кампании"></div><div id="chub"></div>\
        <div class="row between gap h-head"><h2>Персонажи <span class="badge">${list.length}</span>\
        </h2><span class="row gap h-acts"><button type="button" class="btn h-newb" data-pick="new">${icon('plus')}Новый персонаж</button><button type="button" class="btn ghost" id="imp" data-tip="Открыть файл персонажа. ${FORMATS}. Файл можно и перетащить на \
        этот экран">${icon('import')}Импорт</button><button type="button" class="btn ghost" id="impMany" data-tip="Загрузить сразу \
        много персонажей: несколько файлов или папку. ${FORMATS}. Пачку файлов или папку можно и перетащить на этот экран">${icon('import')}Загрузить несколько</button><button type="button" class="btn ghost" id="bkMake">${icon('export')}Резервная копия</button>\
        <button type="button" class="btn ghost" id="bkLoad">${icon('update')}Восстановить из копии</button><span class="h-morew"><button type="button" class="btn ghost h-moreb" data-hmore="1" aria-haspopup="menu" aria-expanded="false" data-tip="Импорт, загрузка нескольких, резервная копия" aria-label="Еще действия">⋯</button><span class="h-menu" role="menu" hidden><button type="button" role="menuitem" data-hproxy="imp">${icon('import')}Импорт</button><button type="button" role="menuitem" data-hproxy="impMany">${icon('import')}Загрузить несколько</button><button type="button" role="menuitem" data-hproxy="bkMake">${icon('export')}Резервная копия</button><button type="button" role="menuitem" data-hproxy="bkLoad">${icon('update')}Восстановить из копии</button></span></span></span></div>
      <div class="hfilter frow">\
        <input id="hq" type="search" aria-label="Поиск персонажей" placeholder="Поиск по имени, концепции, кампании" value="${esc(homeState.q)}"><select id="hsort" aria-label="Порядок персонажей">\
        <option value="date">Сначала недавние</option><option value="name">По имени</option><option value="sys">По системе</option>\
        </select>${Kind.sel(homeState, list)}</div><div id="cbatch"></div>
      <div class="clist" id="clist">\
        </div></section></div>`
    );
  }
  $('#hsort').value = homeState.sort;
  if (homeState.camp && homeState.camp !== '-' && !camps.includes(homeState.camp)) homeState.camp = '';
  // вкладки «Без кампании» нет, пока нет кампаний (она совпала бы со «Все») — показывается «Все»
  if (homeState.camp === '-' && !camps.length) homeState.camp = '';
  draw();
  // поиск: список перерисовывается через 120 мс после последней буквы, а не на каждую
  let hqT = 0;
  $('#hq').oninput = e => {
    homeState.q = e.target.value;
    clearTimeout(hqT);
    hqT = setTimeout(() => {
      saveHomeUi(homeState);
      if ($('#clist')) draw();
    }, 120);
  };
  $('.hfilter').onchange = e => {
    if (e.target.tagName === 'SELECT') homeState[e.target.id === 'hkind' ? 'kind' : 'sort'] = e.target.value;
    saveHomeUi(homeState);
    draw();
  };
  // привязка персонажа к кампании: системы должны совпадать (кампания без системы получает систему персонажа)
  const bind = async (cid, name, quiet) => {
    const c = await api.charLoad(cid);
    if (!c) return false;
    name = (name || '').trim();
    const cb = name && Lore.byName(name),
      B = cb && Lore.book(cb.id);
    if (B && B.sys && B.sys !== c.system) {
      toast(
        `${c.name || 'Персонаж'}: нельзя — кампания «${name}» идет по системе «${sysName(B.sys)}», а персонаж — «${sysName(c.system)}»`,
        'bad'
      );
      return false;
    }
    if (B && !B.sys) {
      B.sys = c.system;
      Lore.save();
    }
    c.campaign = name;
    if (B) c.campId = B.id;
    else delete c.campId;
    await Chars.save(c);
    if (!quiet) toast(name ? `${c.name || 'Персонаж'} → кампания «${name}»` : 'Убран из кампании');
    return true;
  };
  // ---------- пакетный импорт ----------
  // Много файлов сразу (выбор нескольких, папка, перетаскивание пачки): по ходу ничего не спрашивается, файлы с вопросом
  // (похож на АвПП, такой персонаж уже есть) ждут в очереди до конца прохода, потом — по одному окну. В конце — сводка.
  // files — [{ name, text } | { name, err }]; info — { over, other }: сколько файлов не вошло в предел и сколько прочих в папке.
  const importBatch = async (files, info = {}) => {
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
  };
  // файлы из перетаскивания: отдельные и папки (с вложенными, до 4 уровней), не больше BATCH_MAX
  const dropFiles = async dt => {
    const out = [],
      info = { over: 0, other: 0 };
    const add = async f => {
      if (!/\.(json|gcs|xml)$/i.test(f.name)) {
        out.push({ name: f.name, err: 'формат не распознан' });
        return;
      }
      if (out.length >= BATCH_MAX) return void info.over++;
      try {
        out.push({ name: f.name, text: (await f.text()).replace(/^\ufeff/, '') });
      } catch (err) {
        out.push({ name: f.name, err: 'ошибка чтения файла' });
      }
    };
    const fileOf = en => new Promise(res => en.file(res, () => res(null)));
    const walk = async (en, depth) => {
      if (en.isFile) {
        const f = await fileOf(en);
        if (!f) return out.push({ name: en.name, err: 'ошибка чтения файла' });
        // в папке прочие файлы (картинки, заметки) не считаются ошибкой — только числом в сводке
        if (depth && !/\.(json|gcs|xml)$/i.test(f.name)) return void info.other++;
        return add(f);
      }
      if (!en.isDirectory || depth > 4) return;
      const rd = en.createReader();
      for (;;) {
        const part = await new Promise(res => rd.readEntries(res, () => res([])));
        if (!part.length) break;
        for (const x of part.sort((a, b) => a.name.localeCompare(b.name))) await walk(x, depth + 1);
      }
    };
    const ens = [...(dt.items || [])].map(x => x.webkitGetAsEntry && x.webkitGetAsEntry()).filter(Boolean);
    if (ens.length) for (const en of ens) await walk(en, 0);
    else for (const f of [...dt.files]) await add(f);
    return { files: out, info, dir: ens.some(x => x.isDirectory) };
  };
  // удаление — в корзину: персонаж целиком ложится в kv home:trash, потом стирается
  const toTrash = async (id, batch) => {
    const c = await api.charLoad(id);
    if (!c) return;
    const l = await trashGet();
    l.unshift({ at: Date.now(), c, batch });
    await trashPut(l);
    await api.charDelete(id);
  };
  // возврат из корзины по id (кнопка «Вернуть» в сообщении об удалении)
  const fromTrash = async ids => {
    const l = await trashGet();
    let n = 0;
    for (const id of ids) {
      const i = l.findIndex(x => x.c && x.c.id === id);
      if (i < 0) continue;
      await Chars.save(l[i].c);
      l.splice(i, 1);
      n++;
    }
    await trashPut(l);
    if (n) toast(n > 1 ? `Возвращено: ${n}` : 'Персонаж возвращен');
    if (state.view === 'home') render();
  };
  const trashDlg = async () => {
    const l = await trashGet();
    const box = Rules.modal(
      HTM`<h2>Корзина</h2><p class="muted">Удаленные персонажи хранятся ${TRASH_DAYS} дней (не больше ${TRASH_MAX}).</p>${
        l.length
          ? HTM`<ul class="htrash">${l
              .map(
                (x, i) =>
                  HTM`<li class="row gap between"><span><b>${esc(x.c.name || 'Без имени')}</b> <small class="muted">${esc(sysName(x.c.system))}${
                    x.c.campaign ? ' · ' + esc(x.c.campaign) : ''
                  } · удален ${new Date(x.at).toLocaleDateString('ru-RU')}</small></span><span class="row gap">\
                    <button type="button" class="btn sm" data-trback="${i}">Вернуть</button><button type="button" class="btn ghost sm" data-trkill="${i}">Удалить навсегда</button></span></li>`
              )
              .join('')}</ul><div class="row gap"><button type="button" class="btn ghost sm" data-trall="1">Очистить корзину</button></div>`
          : '<p class="muted">Корзина пуста.</p>'
      }`,
      'wide'
    );
    box.onclick = async ev => {
      const t = ev.target.closest('button');
      if (!t) return;
      if (t.dataset.trback !== undefined) {
        const x = l[Number(t.dataset.trback)];
        if (!x) return;
        const c = x.c;
        if (await api.charLoad(c.id)) c.id = uid();
        await Chars.save(c);
        l.splice(Number(t.dataset.trback), 1);
        await trashPut(l);
        $('#mdl').remove();
        toast('Персонаж возвращен: ' + (c.name || 'без имени'));
        return render();
      }
      if (t.dataset.trkill !== undefined) {
        const x = l[Number(t.dataset.trkill)];
        if (!x || !(await askOk(`Удалить «${x.c.name || 'Без имени'}» навсегда? Вернуть его будет нельзя.`, 'Удалить навсегда'))) return;
        l.splice(Number(t.dataset.trkill), 1);
        await trashPut(l);
        $('#mdl').remove();
        return l.length ? trashDlg() : render();
      }
      if (t.dataset.trall) {
        if (!(await askOk(`Удалить навсегда всех из корзины (${l.length})? Вернуть их будет нельзя.`, 'Удалить навсегда'))) return;
        await trashPut([]);
        $('#mdl').remove();
        return render();
      }
    };
  };
  const isFiles = e => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  v.ondragleave = e => {
    if (isFiles(e) && !v.contains(e.relatedTarget)) $$('.home.fdrop', v).forEach(x => x.classList.remove('fdrop'));
  };
  v.ondragstart = e => {
    const a = e.target.closest('[data-cdrag]');
    if (a && e.target.tagName !== 'INPUT') e.dataTransfer.setData('text/char', a.dataset.cdrag);
  };
  v.ondragover = e => {
    if (!$('.home', v)) return;
    // файлы с диска: импорт по отпусканию
    if (isFiles(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      $('.home', v).classList.add('fdrop');
      return;
    }
    const t = e.target.closest('[data-ctab]');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (t && t.dataset.ctab !== '') {
      e.preventDefault();
      t.classList.add('drop');
    }
  };
  v.ondrop = async e => {
    if (!$('.home', v)) return;
    if (isFiles(e)) {
      e.preventDefault();
      $$('.home.fdrop', v).forEach(x => x.classList.remove('fdrop'));
      // один файл — как кнопка «Импорт»; несколько или папка — пакетом со сводкой
      const D = await dropFiles(e.dataTransfer);
      if (D.files.length + D.info.over > 1 || D.dir) {
        if (D.files.length) await importBatch(D.files, D.info);
        else toast(`В папке нет файлов персонажей. ${FORMATS}`, 'bad');
        return;
      }
      const f = D.files[0];
      if (!f) return;
      if (f.err) return toast(`«${f.name}»: ${f.err === 'формат не распознан' ? 'это не персонаж' : f.err}. ${FORMATS}`, 'bad');
      if (await importFile(f, list)) render();
      return;
    }
    const t = e.target.closest('[data-ctab]'),
      id = e.dataTransfer.getData('text/char');
    $$('.ctab.drop', v).forEach(x => x.classList.remove('drop'));
    if (!t || !id || t.dataset.ctab === '') return;
    e.preventDefault();
    if (await bind(id, t.dataset.ctab === '-' ? '' : t.dataset.ctab)) render();
  };
  v.onchange = async e => {
    const t = e.target;
    if (t.dataset.hsys) {
      Lore.book(t.dataset.hsys).sys = t.value;
      Lore.save();
      return draw();
    }
    if (t.dataset.csel) {
      t.checked ? sel.add(t.dataset.csel) : sel.delete(t.dataset.csel);
      return draw();
    }
    if (t.dataset.bcamp) {
      let k = t.value;
      if (!k) return;
      const ids = [...sel],
        S0 = new Set(ids.map(id => (list.find(c => c.id === id) || {}).system));
      if (k === '__new') k = await newCamp(S0.size === 1 ? [...S0][0] : '');
      if (!k) return draw();
      let ok = 0;
      for (const id of ids) if (await bind(id, k === '-' ? '' : k, true)) ok++;
      toast(k === '-' ? `Убраны из кампании: ${ok}` : `В кампанию «${k}»: ${ok} из ${ids.length}`);
      sel.clear();
      return render();
    }
    if (!t.dataset.camp) return;
    let k = t.value;
    if (k === '__new') {
      const c = list.find(x => x.id === t.dataset.camp);
      k = await newCamp(c && c.system);
      if (k === null) return draw();
    }
    await bind(t.dataset.camp, k);
    return render();
  };
  // меню «⋯» (узкий экран): импорт, загрузка нескольких, резервная копия — те же кнопки строки «Персонажи»
  // у каждой «⋯» свое меню (строка «Персонажи», блок кампании): меню — соседнее с кнопкой
  const hMenu = (open, mb = $('[data-hmore]', v)) => {
    const m = mb && mb.parentElement.querySelector('.h-menu');
    if (!m || !mb) return;
    m.hidden = !open;
    mb.setAttribute('aria-expanded', String(open));
    if (open) {
      const f = m.querySelector('button');
      if (f) f.focus({ preventScroll: true });
    }
  };
  // обработчики документа — один раз на все перерисовки главной
  if (!hMenuBound) {
    hMenuBound = true;
    const shut = () =>
      document.querySelectorAll('.h-menu:not([hidden])').forEach(m => {
        m.hidden = true;
        const mb = m.parentElement.querySelector('[data-hmore]');
        if (mb) mb.setAttribute('aria-expanded', 'false');
      });
    document.addEventListener(
      'keydown',
      e => {
        if (e.key !== 'Escape' || !(e.target.closest && e.target.closest('.h-menu'))) return;
        e.stopPropagation();
        const mb = e.target.closest('.h-morew').querySelector('[data-hmore]');
        shut();
        if (mb) mb.focus();
      },
      true
    );
    document.addEventListener(
      'pointerdown',
      e => {
        if (!(e.target.closest && e.target.closest('.h-morew'))) shut();
      },
      true
    );
  }
  v.onclick = async e => {
    let b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hmore) return hMenu(b.parentElement.querySelector('.h-menu').hidden, b);
    // пункт меню «⋯» с действием — меню закрывается, действие идет дальше
    if (b.getAttribute('role') === 'menuitem' && !b.dataset.hproxy) hMenu(false, b.closest('.h-morew').querySelector('[data-hmore]'));
    if (b.dataset.hproxy) {
      hMenu(false, b.closest('.h-morew').querySelector('[data-hmore]'));
      const t = $('#' + b.dataset.hproxy, v);
      return t && t.click();
    }
    if (b.dataset.ctab !== undefined) {
      homeState.camp = b.dataset.ctab;
      saveHomeUi(homeState);
      return draw();
    }
    if (b.dataset.bclr) {
      sel.clear();
      return draw();
    }
    if (b.dataset.ball) {
      shown.forEach(id => sel.add(id));
      return draw();
    }
    if (b.dataset.bexp) {
      let n = 0;
      for (const id of [...sel]) {
        const c = cleanChar(await api.charLoad(id));
        if (c && (await api.charExport(c, G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null))) n++;
      }
      return toast(`Сохранено в файлы: ${n} из ${sel.size}`);
    }
    if (b.dataset.bdel) {
      const L = list.filter(c => sel.has(c.id));
      // удаление обратимо (корзина), всегда с вопросом (что пропадет насовсем — в нем же); «Вернуть» и Ctrl+Z возвращают
      if (!L.length) return;
      const over = (await trashGet()).length + L.length - TRASH_MAX,
        who = L.length > 1 ? `персонажей (${L.length})` : `«${L[0].name || 'Без имени'}»`;
      if (
        !(await askOk(
          L.length > TRASH_MAX
            ? `Убрать ${who} в корзину? Она хранит ${TRASH_MAX} персонажей, эта пачка ляжет целиком: вернуть можно всех, пока не удалишь следующих. Потом останутся последние ${TRASH_MAX}.`
            : over > 0
              ? `Убрать ${who} в корзину? Она почти полна: самые старые записи в ней (${over}) удалятся насовсем.`
              : `Убрать ${who} в корзину? ${L.length > 1 ? 'Их' : 'Его'} можно будет вернуть оттуда ${TRASH_DAYS} дней.`,
          'В корзину'
        ))
      )
        return;
      const pg = G$.Pets ? await G$.Pets.ownerGone(L.map(c => c.id)) : [];
      if (!pg) return;
      const batch = Date.now().toString(36);
      for (const id of [...L.map(c => c.id), ...pg]) await toTrash(id, batch);
      sel.clear();
      toastUndo(`Удалено: ${L.length}.`, () => fromTrash([...L.map(c => c.id), ...pg]));
      return render();
    }
    if (b.id === 'hTrash') return trashDlg();
    if (b.dataset.cnew) {
      const n = await askText('Название кампании');
      if (!n) return;
      const nb = Lore.byName(n.trim()) ? null : Lore.newCampaign(n.trim());
      homeState.camp = n.trim();
      saveHomeUi(homeState);
      await render();
      // новая кампания: сразу предложить дату в игре (окно можно закрыть — дата задается позже кнопкой «Задать дату»)
      if (nb) await dateDlg(nb);
      return;
    }
    if (b.dataset.hdate) {
      const B = Lore.book(b.dataset.hdate);
      return B ? dateDlg(B) : undefined;
    }
    if (b.dataset.hmk) {
      Lore.newCampaign(b.dataset.hmk);
      await Lore.relink();
      return render();
    }
    if (b.dataset.htable) return go('table', { tableCamp: b.dataset.htable });
    if (b.dataset.hnet) {
      if (G$.Net) G$.Net.prefer(b.dataset.hnet);
      return go('net');
    }
    if (b.dataset.hchron) return go('chron', { chronBook: b.dataset.hchron });
    if (b.dataset.hlore) return go('lore', { loreBook: b.dataset.hlore, lorePage: null });
    // переименовать кампанию: имя книги, у персонажей — по номеру книги (Lore.relink)
    if (b.dataset.hren) {
      const B = Lore.book(b.dataset.hren);
      if (!B) return;
      const n = ((await askText('Новое название кампании', B.name)) || '').trim();
      if (!n || n === B.name) return;
      if (Lore.byName(n)) return toast('Кампания с таким названием уже есть', 'bad');
      B.name = n;
      await Lore.flush();
      Lore.save();
      await Lore.flush();
      await Lore.relink();
      homeState.camp = n;
      saveHomeUi(homeState);
      toast('Кампания переименована');
      return render();
    }
    // удалить кампанию: книга лора с хроникой — после автокопии; персонажи остаются, без кампании
    if (b.dataset.hdel) {
      const B = Lore.book(b.dataset.hdel);
      if (!B) return;
      const mine = list.filter(c => c.campId === B.id || (!c.campId && c.campaign === B.name));
      if (
        !(await askOk(
          `Удалить кампанию «${B.name}»? Удалятся ее книга лора и хроника${(B.pages || []).length ? ` (страниц: ${B.pages.length})` : ''}. ` +
            (mine.length ? `Персонажи (${mine.length}) останутся — без кампании. ` : '') +
            'Перед удалением приложение сделает автокопию всех данных — из нее кампанию можно вернуть (Настройки, «Автокопии»).'
        ))
      )
        return;
      if (api.bakAuto) await api.bakAuto().catch(() => null);
      for (const x of mine) {
        const c = await api.charLoad(x.id);
        if (!c) continue;
        delete c.campId;
        c.campaign = '';
        await Chars.save(c);
      }
      Lore.dropBook(B.id);
      await Lore.flush();
      homeState.camp = '';
      saveHomeUi(homeState);
      toast('Кампания удалена. Вернуть можно из автокопии');
      return render();
    }
    // «Новый персонаж» строки «Персонажи» на вкладке кампании — сразу в эту кампанию (своей кнопки в блоке кампании нет)
    const campNew =
      b.dataset.hnew ||
      (b.classList.contains('h-newb') && homeState.camp && homeState.camp !== '-' && (Lore.byName(homeState.camp) || {}).id);
    if (campNew && Lore.book(campNew)) {
      const B = Lore.book(campNew);
      // у системы кампании есть сеттинги (GURPS → АвПП с расами и классами): выбор между ней и ее сеттингами
      if (B.sys && !sys.some(y => y.base === B.sys)) return newChar(B.sys, B, markFresh);
      state.newCamp = B.id;
      state.pickOnly = B.sys || '';
      b = $('[data-pick="new"]', v);
    }
    if (b.dataset.open) {
      state.step = 'name';
      return go('char', { charId: b.dataset.open, tab: 'sheet' });
    }
    if (b.dataset.pick) {
      const kind = b.dataset.pick;
      const box = Rules.modal(
        HTM`<h2>${kind === 'new' ? 'Новый персонаж' : 'Пустой бланк'}: система</h2><div class="sgrid tiles">${[
          ...sys.filter(x => !x.base),
          ...sys.filter(x => x.base && !sys.some(y => y.id === x.base)),
        ]
          .flatMap(x => [x, ...sys.filter(y => y.base === x.id)])
          .filter(x => !state.pickOnly || x.id === state.pickOnly || x.base === state.pickOnly)
          .map(
            x =>
              HTM`<button type="button" class="sys${x.base ? ' sub' : ''}" data-sysgo="${x.id}"${ENGINES[x.engine] || kind === 'builder' ? '' : ' disabled'}>${icon(x.base ? 'map' : 'package')}\
                <b>${esc(x.name)}</b>\
                ${SYS_ABOUT[x.id] ? `<span class="sys-d">${SYS_ABOUT[x.id]}</span>` : ''}<small>${
                  x.base ? 'сеттинг для ' + esc((sys.find(y => y.id === x.base) || {}).name || x.base) + ' · ' : ''
                }версия ${esc(x.version)}\
                ${ENGINES[x.engine] ? '' : ' · расчеты этой системы не подключены'}</small>\
                </button>`
          )
          .join('')}\
          </div>\
          ${kind === 'new' ? SYS_IMP() : ''}<p class="muted">Другие системы ставятся в «Системы и пакеты».</p>`,
        'wide syspick'
      );
      state.pickOnly = '';
      box.onclick = ev => {
        // импорт сразу при создании (замечание автора 20.12.2026): те же «Импорт» и «Загрузить несколько», что на главной
        const im = ev.target.closest('[data-sysimp]'),
          ib = im && document.getElementById(im.dataset.sysimp);
        if (im) return void ($('#mdl').remove(), (state.newCamp = null), ib && ib.click());
        const t = ev.target.closest('[data-sysgo]');
        if (!t) return;
        $('#mdl').remove();
        const cb = state.newCamp && Lore.book(state.newCamp);
        state.newCamp = null;
        return kind === 'new' ? newChar(t.dataset.sysgo, cb, markFresh) : openBuilder(t.dataset.sysgo);
      };
      return;
    }
    if (b.dataset.new) return newChar(b.dataset.new, null, markFresh);
    if (b.dataset.builder) return openBuilder(b.dataset.builder);
    if (b.dataset.foe) return G$.FoeMaker && G$.FoeMaker.open();
    if (b.dataset.go2) return go(b.dataset.go2);
    if (b.id === 'hComp') return Rules.compendium();
    if (b.dataset.del) {
      const c = list.find(x => x.id === b.dataset.del);
      // удаление обратимо (корзина), но все равно спрашиваем: случайный щелчок не должен убирать персонажа (просьба автора)
      if (
        !c ||
        !(await askOk(`Убрать «${c.name || 'Без имени'}» в корзину? Его можно будет вернуть оттуда ${TRASH_DAYS} дней.`, 'В корзину'))
      )
        return;
      // спутники хозяина: вместе с ним в корзину или отдельными персонажами (pets.js)
      const pg = G$.Pets ? await G$.Pets.ownerGone([c.id]) : [];
      if (!pg) return;
      for (const id of [c.id, ...pg]) await toTrash(id);
      toastUndo('Персонаж удален: ' + (c.name || 'без имени') + '.', () => fromTrash([c.id, ...pg]));
      return render();
    }
    if (b.dataset.dup) {
      const c = await api.charLoad(b.dataset.dup);
      const n = cleanChar(clone(c), true);
      n.id = uid();
      // спутники остаются у прежнего хозяина
      delete n.petIds;
      n.name = copyName(
        n.name,
        list.map(x => x.name)
      );
      await Chars.save(n);
      return render();
    }
    if (b.id === 'impMany') {
      const how = await choose(
        'Загрузить несколько',
        `Отдельные файлы или папку целиком (с вложенными папками), до ${BATCH_MAX} файлов. ${FORMATS}.`,
        [
          ['files', 'Выбрать файлы', true],
          ['dir', 'Выбрать папку'],
          ['', 'Отмена'],
        ]
      );
      if (!how) return;
      const r = await api.openTexts(['json', 'gcs', 'xml'], how === 'dir', BATCH_MAX);
      if (!r) return;
      if (!r.files.length) return toast(`${how === 'dir' ? 'В папке' : 'Среди выбранных'} нет файлов персонажей. ${FORMATS}`, 'bad');
      await importBatch(r.files, r);
      return;
    }
    if (b.id === 'imp') {
      const f = await api.openText(['json', 'gcs', 'xml']);
      if (!f) return;
      // импорт кнопкой — один файл: новый персонаж сразу открывается (не надо искать его в списке)
      const before = new Set(list.map(x => x.id));
      if (!(await importFile(f, list))) return;
      const nu = list.find(x => !before.has(x.id));
      if (nu) {
        // файл с неполными данными может не открыться листом — тогда персонаж остается в списке, как раньше
        try {
          return await go('char', { charId: nu.id, tab: 'sheet', char: null });
        } catch (err) {
          console.warn('импорт: лист не открылся', err);
          return go('home');
        }
      }
      return render();
    }
    if (b.id === 'bkMake') {
      const f = await api.backupMake();
      if (f) toast('Копия сохранена: ' + f);
    }
    if (b.id === 'bkLoad') {
      const r = await api.backupRestore();
      if (r) {
        // лор, стол и их части в памяти устарели: без перезагрузки следующее сохранение затерло бы восстановленное
        const msg = `Восстановлено: персонажей ${r.chars}, макетов ${r.tpls}${r.tplSkip ? ` (свои новее, оставлены: ${r.tplSkip})` : ''}`;
        try {
          sessionStorage.setItem('vtt:afterReload', msg);
        } catch (e) {
          toast(msg);
        }
        location.reload();
      }
    }
  };
}
export { home, importChar, diffChars };
