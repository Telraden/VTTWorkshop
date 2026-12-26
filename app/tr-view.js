// Переводы описаний D&D 5.5e и PF2e и переключатель «Оригинал/Перевод».
// Файлы перевода: systems/<система>/lib/tr/<файл>.ru.json вида { "<id записи>": { "name", "desc", "higher" } };
// вложенные записи — ключом-путем: "elf/fey-ancestry", "elf/elven-lineage-drow/darkvision-120", "cleric/life-domain/life-domain-spells".
// Какие файлы есть — список lib/tr/index.json (["spells", "feats", …]): без списка лишних запросов нет (и ошибок 404).
// При загрузке библиотеки в записи появляются ruName, ruDesc, ruHigher; английский текст остается в name, desc, higher.
// Нет файла или записи — все как раньше (только английский). Переключатель один на все приложение, помнится в localStorage.
// VTT Workshop © Sardor Isakhodjaev
import { esc } from './util.js';

// какие файлы библиотеки переводятся (имя файла = ключ библиотеки L[k])
const FILES = {
  dnd2024: ['spells', 'magic', 'equipment', 'feats', 'conditions', 'mastery', 'features', 'species', 'classes'],
  pf2e: ['spells', 'equipment', 'feats', 'conditions', 'heritages', 'ancestries', 'backgrounds', 'classes'],
};
const KEY = 'vtt:trOrig';
const LIBS = {};
const isOrig = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch (e) {
    return false;
  }
};
const mark = () => document.documentElement.classList.toggle('tr-orig', isOrig());
if (typeof document !== 'undefined') mark();

// вложенные списки записей и ключ записи в пути: id или первые 5 слов имени (особенности подклассов D&D без id)
const NEST = ['traits', 'subs', 'features'];
const trKey = y =>
  (y && y.id) ||
  String((y && y.name) || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .split('-')
    .slice(0, 5)
    .join('-');
// загрузка переводов в уже загруженную библиотеку L системы sysId
async function loadTr(sysId, L) {
  const want = FILES[sysId];
  if (!want || !L) return L;
  LIBS[sysId] = L;
  let have;
  try {
    have = await api.assetJson(`systems/${sysId}/lib/tr/index.json`);
  } catch (e) {
    return L;
  }
  const list = (Array.isArray(have) ? have : (have && have.files) || []).map(f => String(f).replace(/\.ru\.json$/, ''));
  await Promise.all(
    want
      .filter(f => list.includes(f))
      .map(async f => {
        let T;
        try {
          T = await api.assetJson(`systems/${sysId}/lib/tr/${f}.ru.json`);
        } catch (e) {
          return;
        }
        if (!T || typeof T !== 'object' || !L[f] || typeof L[f] !== 'object') return;
        // поля неперечисляемые: при копировании записи персонажу (clone, {...x}) перевод в его файл не попадает
        const put = (x, k, v) => v && Object.defineProperty(x, k, { value: String(v), writable: true, configurable: true });
        const one = (x, t) => {
          if (!x || !t) return;
          put(x, 'ruName', t.name);
          put(x, 'ruDesc', t.desc);
          put(x, 'ruHigher', t.higher);
          put(x, 'ruSummary', t.summary);
        };
        // вложенные записи (D&D: черты вида и подвидов, подклассы и их особенности) — ключ-путь «вид/черта», «класс/подкласс/особенность»
        const walk = (x, path) => {
          for (const k of NEST)
            if (Array.isArray(x[k]))
              for (const [i, y] of x[k].entries()) {
                const p = path + '/' + trKey(y);
                // PF2e: особенности класса и по номеру в списке («класс/0»)
                one(y, T[p] || (k === 'features' && T[path + '/' + i]));
                walk(y, p);
              }
        };
        // массив записей с id или объект «id → запись» (D&D features.json)
        if (Array.isArray(L[f]))
          for (const x of L[f]) {
            if (!x) continue;
            one(x, T[x.id]);
            if (x.id) walk(x, x.id);
          }
        else for (const [k, x] of Object.entries(L[f])) one(x, T[k]);
      })
  );
  return L;
}

const P = t => `<p>${esc(t)}</p>`;
const BTN = () => `<button type="button" class="tr-btn" aria-pressed="${isOrig()}">Оригинал</button>`;
// описание с переключателем: ru — перевод, en — оригинал, fmt — как показывать текст (по умолчанию абзац)
// без перевода — только fmt(en), как было
function trHtml(ru, en, fmt = P, opt = {}) {
  if (!ru) return en ? fmt(en) : '';
  const tag = opt.inline ? 'span' : 'div';
  return `<${tag} class="tr-box${opt.cls ? ' ' + opt.cls : ''}">${opt.nobtn ? '' : BTN()}<${tag} class="tr-ru" lang="ru">${fmt(ru)}</${tag}><${tag} class="tr-en" lang="en">${en ? fmt(en) : ''}</${tag}></${tag}>`;
}
// описание записи библиотеки: поле desc (или higher) с переводом ruDesc (ruHigher)
const trDesc = (x, fmt = P, opt) => trHtml(x && x.ruDesc, x && x.desc, fmt, opt);
const trHigher = (x, fmt = P, opt) => trHtml(x && x.ruHigher, x && x.higher, fmt, opt);
// текст без кнопки (внутри кнопки, подсказки строки): переключается тем же общим флагом
const trSpan = (ru, en, fmt = esc) => trHtml(ru, en, fmt, { inline: true, nobtn: true });
// обычный текст по текущему выбору (для title и всплывающих подсказок)
const trTip = (x, f = 'desc') => {
  const ru = x && x['ru' + f[0].toUpperCase() + f.slice(1)];
  return (ru && !isOrig() ? ru : x && x[f]) || '';
};
// русское имя второй строкой (где сейчас только английское)
const ruSub = (x, cls = 'tr-rn') => (x && x.ruName ? `<small class="${cls}" lang="ru">${esc(x.ruName)}</small>` : '');
// PF2e: дистанция и длительность — простые замены единиц (до 26.12.2026 вместо «\b» стоял знак 0x08, и замены не срабатывали)
const pfU = v =>
  String(v)
    .replace(/(\d)-foot\b/gi, '$1 фт.')
    .replace(/\bmiles?\b/gi, 'миль')
    .replace(/\bsee text\b/gi, 'см. описание')
    .replace(/\bvaries\b/gi, 'разная')
    .replace(/\binterplanar\b/gi, 'между планами')
    .replace(/\bplanetary\b/gi, 'вся планета')
    .replace(/\bburst only\b/gi, 'только взрыв')
    .replace(/\bor\b/gi, 'или')
    .replace(/\bradius\b/gi, 'радиус')
    .replace(/\btall cylinder\b/gi, 'высота, цилиндр')
    .replace(/\bon each side\b/gi, 'с каждой стороны')
    .replace(/\bcube\b/gi, 'куб')
    .replace(/\bfeet\b|\bfoot\b/gi, 'фт.')
    .replace(/\btouch\b/gi, 'касание')
    .replace(/\bsustained up to\b/gi, 'поддержка до')
    .replace(/\bunlimited\b/gi, 'без предела')
    .replace(/\bminutes?\b/gi, 'мин.')
    .replace(/\brounds?\b/gi, 'раунд.')
    .replace(/\bhours?\b/gi, 'ч')
    .replace(/\bdays?\b/gi, 'дн.')
    .replace(/\bto\b/gi, '–');
// текст для поиска: русские имя и описание
const trFind = x => (x ? [x.ruName, x.ruDesc, x.ruHigher].filter(Boolean).join(' ') : '');
// запись компендиума (e.tr или e.raw — запись библиотеки): тот же текст, где английские desc и higher заменены русскими
const trEntry = e => {
  const r = e && (e.tr || e.raw);
  if (!r || !(r.ruDesc || r.ruHigher)) return '';
  let t = String(e.text || '');
  if (r.desc && r.ruDesc) t = t.replace(r.desc, () => r.ruDesc);
  if (r.higher && r.ruHigher) t = t.replace(r.higher, () => r.ruHigher);
  return t !== e.text ? t : '';
};
// второе имя записи компендиума: свое (alt) или русское из перевода, если в названии его еще нет
const trAlt = e => {
  const r = e && (e.tr || e.raw);
  return (e && e.alt) || (r && r.ruName && !String(e.name).startsWith(r.ruName) ? r.ruName : '');
};
// запись библиотеки системы по id (для состояний на столе и в шпаргалке)
const trRec = (sysId, kind, id) => ((LIBS[sysId] || {})[kind] || []).find(x => x && x.id === id) || null;

function setOrig(v) {
  try {
    if (v) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch (e) {
    /* без хранилища — до перезапуска */
  }
  mark();
  document.querySelectorAll('.tr-btn').forEach(b => b.setAttribute('aria-pressed', String(!!v)));
}
if (typeof document !== 'undefined')
  document.addEventListener(
    'click',
    e => {
      const b = e.target.closest && e.target.closest('.tr-btn');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      setOrig(!isOrig());
    },
    true
  );

const TR = { FILES, loadTr, trHtml, trDesc, trHigher, trSpan, trTip, ruSub, trFind, trEntry, trAlt, trRec, isOrig, setOrig };
export { pfU, TR, loadTr, trHtml, trDesc, trHigher, trSpan, trTip, ruSub, trFind, trEntry, trAlt, trRec };
