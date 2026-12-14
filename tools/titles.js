// Всплывающие подсказки в разметке app/*.js (решения автора 14.12.2026: «со штуками, которые названиями о себе заявляют,
// пояснения не делать»; «много где эти старые и зачастую ненужные попапы остались»).
// Правило: подсказка — только у значков без подписи и у неочевидного (правило игры, почему кнопка недоступна, что пропадет),
// и только единым видом app/ui-tip.js (data-tip, появляется через 2 с). Нативный title у элемента с видимой подписью не нужен.
//
//   node tools/titles.js            — проверка (часть npm run lint): новый title у элемента с подписью не пропускается;
//                                     прежние случаи — в tools/titles.json (белый список, по файлам)
//   node tools/titles.js --report   — что сделал бы перевод: убрать / в data-tip / оставить (файлы не меняются)
//   node tools/titles.js --write    — перевести (кроме файлов и мест из SKIP), потом prettier
//   node tools/titles.js --write-list — записать белый список заново по текущим файлам
// Перевод на строке: title у элемента с подписью — убрать, если пояснение очевидное или повторяет подпись; объясняющее правило,
// недоступность или потерю — в data-tip. У значка, поля ввода без подписи — data-tip и aria-label (имя для читалки).
// VTT Workshop © Sardor Isakhodjaev
'use strict';
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..', 'app');
const LIST = path.join(__dirname, 'titles.json');

// не трогать: файлы других тредов (меню, главная, быстрый лист, шапка листа, макет, экран ведущего)
const SKIP_FILES = new Set(['app-menu.js', 'home.js', 'quick.js', 'quick-side.js', 'quick-more.js', 'app.js', 'gmscreen.js', 'ui-tip.js']);
const ARG_SKIP = new Set(process.argv.filter(a => a.startsWith('--skip=')).flatMap(a => a.slice(7).split(',')));
const skipFile = f => SKIP_FILES.has(f) || ARG_SKIP.has(f) || /^sheet-layout/.test(f);
// не трогать места: счетчики ресурсов листа и мини-листа (тред меню), описания черт и навыков в строках (тред описаний)
const SKIP_ATTR = /data-(?:gres|gresbar|qhp|mres|mhp|mns-r|res)\b/;
const SKIP_TITLE = /desc|notes|\.d\b|descOf|tipOf|rowTip|Полоса на токене|Запас сил/;

// неочевидное: правило, число, причина недоступности, потеря данных
const KEEP =
  /\b[BMМ]\d{2,}|с\.\s?\d|Basic Set|Magic\b|«Магии»|\dd\d|\bd(?:4|6|8|10|12|20|100)\b|[×±]|\bСП\b|\bЕЖ\b|\bЕУ\b|урон|штраф|бонус|поправк|[+−]\d|нельзя|недоступ|не хватает|нужн[аоы]? |пока не|ниже ступ|ступень|пропад|удалит|удаля|сотр|навсегда|затр[уе]|заменит|без возврата|сам не сохраня|не сохран|снова закроет|раз за ход|брос|провер|по книге|по правил|спасброс|концентрац|ячейк|травм|шок|осколк|укрыт|видит|видят|скрыт|больше не действ|лимит|\.(?:json|gcs|gct|csv|xml|uvtt|md|zip)\b|по сети|приложение игрока|не равен|щелкни|останутся|останется|снимется|клавиш|наведи|Shift|Ctrl|станет тво|ляжет|только такое|было|снижен|повышен|→|нагрузк|состояни|why|gurpsWhy|покрывает|Прокачка|подставляется|своим ресурсом|Обвес|Правая кнопка/i;
// кнопка-значение броска: подсказка «3d6 под 12», «Бросить урон» повторяет видимое (решение автора 14.12.2026: «ну нахуя»);
// если в ней объяснение расчета (было, снижен, состояния, почему) — оставить
const ROLLBTN = /class="[^"]*\broll\b|data-(?:qg|qr|wroll|gdmg|rl|roll|droll|groll|p2roll|d5roll|sroll|dhdroll)=/;
const KEEP2 = /было|снижен|повышен|→|=|состояни|штраф|why|gurpsWhy|нагрузк/i;
const ROLLTXT = /^\s*(?:3d6 под|Брос|Бросок|Урон|Сбросить)/;

const tags = new Set([
  'button',
  'a',
  'summary',
  'span',
  'i',
  'b',
  'small',
  'label',
  'th',
  'td',
  'li',
  'div',
  'option',
  'img',
  'input',
  'select',
  'textarea',
  'em',
  'strong',
  'abbr',
  'output',
  'p',
  'h3',
  'h4',
  'sup',
  'u',
  'tr',
  'section',
  'details',
  'nav',
  'canvas',
  'svg',
  'figure',
  'kbd',
  'mark',
  'header',
]);
const NOTEXT = new Set(['input', 'select', 'textarea', 'img', 'canvas']);

// конец значения атрибута: до " вне ${…}
function attrEnd(s, i) {
  let d = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '$' && s[i + 1] === '{') {
      d++;
      i++;
    } else if (c === '{' && d) d++;
    else if (c === '}' && d) d--;
    else if (c === '`' && d) {
      // вложенный шаблон внутри ${…}
      i++;
      let dd = 0;
      for (; i < s.length; i++) {
        if (s[i] === '\\') {
          i++;
          continue;
        }
        if (s[i] === '$' && s[i + 1] === '{') {
          dd++;
          i++;
        } else if (s[i] === '}' && dd) dd--;
        else if (s[i] === '`' && !dd) break;
      }
    } else if (c === '"' && !d) return i;
  }
  return -1;
}
// начало открывающего тега: ближайший < слева, за которым имя тега
function tagStart(s, i) {
  for (let j = i; j >= 0 && i - j < 1200; j--) if (s[j] === '<' && /[a-z]/.test(s[j + 1] || '')) return j;
  return -1;
}
// конец открывающего тега: > вне кавычек и ${…}
function tagEnd(s, i) {
  for (; i < s.length; i++) {
    if (s[i] === '"') {
      const e = attrEnd(s, i + 1);
      if (e < 0) return -1;
      i = e;
    } else if (s[i] === '$' && s[i + 1] === '{') {
      let d = 1;
      for (i += 2; i < s.length && d; i++) s[i] === '{' ? d++ : s[i] === '}' ? d-- : 0;
      i--;
    } else if (s[i] === '>') return i;
    else if (s[i] === '`') return -1;
  }
  return -1;
}
const strip = t =>
  t
    .replace(/\$\{\s*(?:icon|uiIcon|tbIcon|ico|art|thumb|pic)\([^`]*?\)\s*\}/g, '')
    .replace(/<(svg|small|kbd)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\$\{[\s\S]*?\}/g, 'X')
    .replace(/&[a-z#0-9]+;/g, '')
    .replace(/\\\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const letters = s => (s.match(/[A-Za-zА-Яа-яЁё]/g) || []).length;
const norm = s =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim();

// все title="…" в файле: { at, end, tag, open, text, title }
function scan(src) {
  const out = [];
  const re = /\stitle="/g;
  let m;
  while ((m = re.exec(src))) {
    const vs = m.index + m[0].length,
      ve = attrEnd(src, vs);
    if (ve < 0) continue;
    const ts = tagStart(src, m.index);
    if (ts < 0) continue;
    const name = (src.slice(ts + 1).match(/^[a-z][a-z0-9-]*/) || [''])[0];
    if (!tags.has(name)) continue;
    const te = tagEnd(src, ts + 1 + name.length);
    if (te < 0 || te < ve) continue;
    const open = src.slice(ts, te + 1);
    let text = '';
    if (!NOTEXT.has(name)) {
      const close = src.indexOf('</' + name + '>', te);
      const tick = src.indexOf('`', te);
      const lim = close < 0 ? te : tick >= 0 && tick < close && !/\$\{/.test(src.slice(te, tick)) ? te : close;
      text = strip(src.slice(te + 1, lim > te ? lim : te + 1));
    }
    out.push({ at: m.index, end: ve + 1, tag: name, open, text, title: src.slice(vs, ve), line: src.slice(0, m.index).split('\n').length });
    re.lastIndex = ve;
  }
  return out;
}
// что делать с одним title
function decide(x) {
  if (SKIP_ATTR.test(x.open) || SKIP_TITLE.test(x.title)) return 'skip';
  if (/\sdata-tip(?:Keep)?=/.test(x.open)) return 'drop'; // уже есть своя подсказка: вторая не нужна
  const t = strip(x.title);
  if (!letters(t)) return 'drop';
  if (ROLLBTN.test(x.open) && ROLLTXT.test(x.title) && !KEEP2.test(x.title)) return 'drop';
  const vis = NOTEXT.has(x.tag) ? '' : x.text;
  const icon = letters(vis) <= 3;
  if (icon) return 'tip'; // значок, поле, короткая метка — подсказка нужна
  // вычисляемое пояснение (причина, формула) — оставить подсказкой
  if (/\$\{/.test(x.title)) return 'tip';
  const nv = norm(vis),
    nt = norm(t);
  if (nt === nv || nv.includes(nt) || (nt.startsWith(nv) && nt.length < nv.length + 12)) return 'drop';
  return KEEP.test(t) ? 'tip' : 'drop';
}
function apply(src) {
  const L = scan(src);
  let out = '',
    pos = 0;
  const stat = { drop: 0, tip: 0, skip: 0 };
  for (const x of L) {
    const d = decide(x);
    stat[d]++;
    if (d === 'skip') continue;
    const attr = src.slice(x.at, x.end); // ' title="…"'
    let rep = '';
    if (d === 'tip') {
      rep = ' data-tip="' + x.title + '"';
      // имя для читалки у значка и поля: та же надпись без сочетания клавиш
      // у подписи из ${…} (имя атаки, число) свое имя есть — aria-label его бы заменил
      if (
        (NOTEXT.has(x.tag) || (letters(x.text) <= 3 && !/X/.test(x.text))) &&
        !/\saria-label(?:ledby)?=/.test(x.open) &&
        x.tag !== 'label'
      )
        rep += ' aria-label="' + x.title.replace(/\s*\((?:Ctrl|Alt|Shift|Esc|Enter|F\d|Home|PageUp|PageDown)[^()"]*\)\s*$/, '') + '"';
    }
    out += src.slice(pos, x.at) + rep;
    pos = x.end;
  }
  return { src: out + src.slice(pos), stat };
}
// для проверки: title у элемента с подписью (что перевод убрал бы или перевел)
function offenders(f, src) {
  return scan(src)
    .filter(x => {
      if (SKIP_ATTR.test(x.open) || SKIP_TITLE.test(x.title)) return false;
      if (NOTEXT.has(x.tag)) return false;
      return letters(x.text) > 3;
    })
    .map(x => strip(x.title).slice(0, 80));
}
const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.js'));
module.exports = { scan, decide, apply, offenders, skipFile, attrEnd, tagStart, tagEnd, strip, letters };
if (require.main !== module) return;
const arg = process.argv.slice(2).find(a => !a.startsWith('--skip=') && a !== '-v') || '';
if (arg === '--report' || arg === '--write') {
  const T = { drop: 0, tip: 0, skip: 0 },
    per = {};
  for (const f of files) {
    if (skipFile(f)) continue;
    const p = path.join(ROOT, f),
      s = fs.readFileSync(p, 'utf8'),
      r = apply(s);
    if (process.argv.includes('-v'))
      for (const x of scan(s))
        console.log(decide(x) + '\t' + f + ':' + x.line + '\t' + x.tag + '\t' + x.text.slice(0, 40) + '\t' + strip(x.title).slice(0, 110));
    for (const k in T) T[k] += r.stat[k];
    if (r.stat.drop + r.stat.tip) per[f] = r.stat;
    if (arg === '--write' && r.src !== s) fs.writeFileSync(p, r.src);
  }
  console.log('убрать:', T.drop, '· в data-tip:', T.tip, '· не трогать:', T.skip, '· файлов:', Object.keys(per).length);
} else if (arg === '--file') {
  // node tools/titles.js --file <вход> <выход>: перевод одного файла (для коммита поверх HEAD)
  const s = fs.readFileSync(process.argv[3], 'utf8');
  fs.writeFileSync(process.argv[4], apply(s).src);
} else if (arg === '--write-list') {
  const W = {};
  for (const f of files) {
    const o = offenders(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (o.length) W[f] = [...new Set(o)].sort();
  }
  fs.writeFileSync(LIST, JSON.stringify(W, null, 1) + '\n');
  console.log('белый список: ' + Object.values(W).flat().length + ' в ' + Object.keys(W).length + ' файлах');
} else {
  const W = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : {};
  const bad = [];
  for (const f of files) {
    const ok = new Set(W[f] || []);
    for (const t of offenders(f, fs.readFileSync(path.join(ROOT, f), 'utf8'))) if (!ok.has(t)) bad.push(f + ': «' + t + '»');
  }
  if (bad.length) {
    console.log(
      'titles: всплывающий title у элемента с подписью (' +
        bad.length +
        '). Очевидное — убрать; правило, недоступность, потеря данных — data-tip (app/ui-tip.js):\n  ' +
        bad.slice(0, 30).join('\n  ')
    );
    process.exit(1);
  }
  console.log('titles: OK');
}
