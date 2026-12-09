// Разметка описаний Foundry pf2e (HTML, @Check, @Damage, @Template, @UUID, @Localize, [[/act]], [[/r]], таблицы,
// значки действий) → текст данных приложения: строки, «• » для списков, таблицы markdown, ◆ ◆◆ ◆◆◆ ⤾ ◇.
// Общий модуль для tools/pf2-desc-fix.js (описания библиотеки) и tools/pf2-actions-import.js (действия).
// makeConv(ctx): ctx = { resolveUuid(uuid) → {name, html}|null, loc(key) → строка|null, actorWords, warn(msg), actionName(slug) }.
// VTT Workshop © Sardor Isakhodjaev
'use strict';

const MARK = String.fromCharCode(1);

const ACT = { a: '◆', 1: '◆', d: '◆◆', 2: '◆◆', t: '◆◆◆', 3: '◆◆◆', r: '⤾', f: '◇' };
const glyph = s =>
  String(s)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map(w => ACT[w] || (w === 'or' ? 'or' : w === 'to' ? 'to' : w))
    .join(' ');

const cap = s => s.replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const STAT = {
  fortitude: 'Fortitude',
  reflex: 'Reflex',
  will: 'Will',
  perception: 'Perception',
  flat: 'flat',
};

// безопасное вычисление числовых выражений (после подстановки чисел)
const FN = {
  max: Math.max,
  min: Math.min,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  abs: Math.abs,
  ternary: (c, a, b) => (c ? a : b),
  gte: (a, b) => a >= b,
  gt: (a, b) => a > b,
  lte: (a, b) => a <= b,
  lt: (a, b) => a < b,
  eq: (a, b) => a === b,
};
function evalNum(expr) {
  if (!/^[\d\s.+\-*/(),a-z]*$/.test(expr)) return null;
  const words = expr.match(/[a-z]+/g) || [];
  if (words.some(w => !(w in FN))) return null;
  try {
    // eslint-disable-next-line no-new-func
    const v = Function(...Object.keys(FN), `return (${expr});`)(...Object.values(FN));
    return typeof v === 'number' && isFinite(v) ? v : null;
  } catch (e) {
    return null;
  }
}
// упростить формулу броска: числовые части -> числа
function simplify(f) {
  let s = String(f).replace(/\s+/g, '');
  // убрать внешние скобки целиком
  let prev;
  do {
    prev = s;
    // функции и скобки без кубиков внутри
    s = s.replace(/([a-z]+)?\(([^()]*)\)/g, (m, fn, inner) => {
      if (/\d[dD]\d/.test(inner) || /@/.test(inner)) {
        if (!fn) return m;
        return m;
      }
      const v = evalNum((fn || '') + '(' + inner + ')');
      return v == null ? m : String(v);
    });
  } while (s !== prev);
  // произведения/суммы чисел без кубиков
  if (!/[dD@]/.test(s)) {
    const v = evalNum(s);
    if (v != null) return String(v);
  }
  // "(2)d6" -> "2d6", "3d6+3*4"
  s = s.replace(/\((\d+)\)([dD])/g, '$1$2').replace(/(\d+)\*(\d+)/g, (m, a, b) => String(a * b));
  s = s.replace(/^\((.*)\)$/, (m, inner) => (balanced(inner) ? inner : m));
  s = s.replace(/\+-/g, '-').replace(/([dD]\d+)\+0$/, '$1');
  s = s.replace(/D/g, 'd');
  return s.replace(/([+\-])/g, '$1');
}
function balanced(s) {
  let d = 0;
  for (const c of s) {
    if (c === '(') d++;
    if (c === ')' && --d < 0) return false;
  }
  return d === 0;
}
// разбить по запятым верхнего уровня
function splitTop(s, sep = ',') {
  const out = [];
  let d = 0,
    cur = '';
  for (const c of s) {
    if (c === '[' || c === '(') d++;
    if (c === ']' || c === ')') d--;
    if (c === sep && d === 0) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function makeConv(ctx) {
  // ctx: { resolveUuid(uuid) -> {name, html}|null, loc(key) -> string|null, actorWords: {formula: text}, warn(msg) }
  const warn = ctx.warn || (() => {});

  function subst(formula, item) {
    let f = String(formula);
    if (item && item.level != null) f = f.replace(/@item\.(level|rank)/g, String(item.level));
    return f;
  }
  function formulaText(formula, item) {
    const f0 = formula.trim();
    const f = subst(f0, item);
    if (/@/.test(f)) {
      const k = f0.replace(/\s+/g, '');
      const w = ctx.actorWords[(ctx.id || '') + '|' + k] ?? ctx.actorWords[k];
      if (w != null) return { words: w };
      warn('formula: ' + f0);
      return null;
    }
    return simplify(f);
  }

  // одна часть урона: formula[types] или (formula[t1])[t2]
  function damagePart(p, item) {
    p = p.trim();
    let types = [];
    let m;
    for (;;) {
      m = p.match(/^(.*)\[([^\[\]]*)\]$/s);
      if (!m) break;
      const inner = m[1];
      // убедиться, что скобка [] — именно хвост с типами
      types = m[2].split(',').concat(types);
      p = inner.trim();
      const mm = p.match(/^\((.*)\)$/s);
      if (mm && balanced(mm[1]) && /\]$/.test(mm[1])) p = mm[1].trim();
      else break;
    }
    const raw = p;
    let f = formulaText(raw, item);
    const T = types.map(x => x.trim()).filter(Boolean);
    const isHeal = T.includes('healing');
    const persistent = T.includes('persistent');
    const splash = T.includes('splash');
    const precision = T.includes('precision');
    const dtypes = T.filter(
      x => !['healing', 'persistent', 'splash', 'precision', 'vitality', 'untyped'].includes(x) || (x === 'vitality' && !isHeal)
    );
    if (f == null) return null;
    if (/@/.test(dtypes.join(''))) dtypes.length = 0;
    const words = isHeal
      ? ''
      : [persistent || T.includes('bleed') ? 'persistent' : '', ...dtypes, precision ? 'precision' : '', splash ? 'splash' : '']
          .filter(Boolean)
          .join(' ');
    if (typeof f === 'object') {
      const w = f.words.replace('{t}', words).replace(/^ damage/, 'damage');
      return { text: /damage/.test(w) ? w + MARK : w };
    }
    return { f, words };
  }
  function damage(body, label, item) {
    if (label != null) return label;
    const parts = splitTop(body, '|');
    const formula = parts[0];
    const ps = splitTop(formula, ',').map(p => damagePart(p, item));
    if (ps.some(p => !p)) return null;
    return ps.map(p => (p.text != null ? p.text : p.words ? `${p.f} ${p.words}` : p.f)).join(' plus ');
  }

  function check(body, label, before, after) {
    if (label != null) return label;
    const ps = body.split('|');
    const type = ps[0].trim();
    const opt = {};
    for (const p of ps.slice(1)) {
      const i = p.indexOf(':');
      if (i < 0) opt[p.trim()] = true;
      else opt[p.slice(0, i).trim()] = p.slice(i + 1).trim();
    }
    let name = STAT[type] || cap(type.replace(/-/g, ' '));
    if (opt.basic) name = 'basic ' + name;
    const dc = opt.dc;
    if (type === 'flat') {
      const near =
        /flat check[^.]*$/.test(
          String(before || '')
            .replace(/@UUID\[[^\]]*\]/g, '')
            .slice(-200)
        ) || /^\s*flat\b/.test(after || '');
      if (/^\s*check\b/.test(after || '')) return dc && /^\d+$/.test(dc) ? `DC ${dc} flat` : 'flat';
      return dc && /^\d+$/.test(dc) ? (near ? `DC ${dc}` : `DC ${dc} flat check`) : 'flat check';
    }
    const save = ['fortitude', 'reflex', 'will'].includes(type);
    // навык с КС без слова «check» после — как в книге: «DC 15 Athletics check»
    const tail = !save && dc && /^\d+$/.test(dc) && !/^\s*(?:checks?|DC|modifier|rolls?)\b/.test(after || '') ? ' check' : '';
    if (dc && /^\d+$/.test(dc)) return `DC ${dc} ${name}${tail}`;
    return name;
  }

  function template(body, label) {
    if (label != null) return label;
    const ps = body.split('|');
    let type = ps[0].trim(),
      dist = '',
      width = '';
    for (const p of ps) {
      const [k, v] = p.split(':');
      if (k === 'type') type = v;
      if (k === 'distance') dist = v;
      if (k === 'width') width = v;
    }
    if (type === 'square') return `${dist}-foot square`;
    if (type === 'line' && width && width !== '5') return `${dist}-foot line`;
    return `${dist}-foot ${type}`;
  }

  function inlineRoll(cmd, body, label, item, before) {
    if (label != null) return label;
    if (cmd === 'act') {
      const slug = body.trim().split(/\s+/)[0];
      const r = (ctx.actionName && ctx.actionName(slug)) || cap(slug.replace(/-/g, ' '));
      const sk = (body.match(/\b(?:skill|statistic)=([\w-]+)/) || [])[1];
      if (!sk) return r;
      const skn = cap(sk.replace(/-/g, ' '));
      // навык уже назван рядом в тексте — без повтора
      if (new RegExp(skn, 'i').test(String(before || '').slice(-60))) return r;
      return `${r} (using ${skn})`;
    }
    let f = body.replace(/#.*$/, '').trim();
    const t = formulaText(f, item);
    return t == null ? null : typeof t === 'object' ? t.words : t;
  }

  // inline-обогащение строки (без HTML-блоков)
  function enrich(s, item, depth = 0) {
    let out = s;
    // @Localize
    out = out.replace(/@Localize\[([^\]]+)\]/g, (m, k) => {
      const v = ctx.loc(k);
      if (v == null) {
        warn('localize: ' + k);
        return m;
      }
      return v;
    });
    // [[/cmd ...]]{label}
    out = out.replace(/\[\[\/(r|gmr|br|pr|act)\s+((?:[^\[\]]|\[[^\[\]]*\])*)\]\](?:\{([^}]*)\})?/g, (m, cmd, body, label, off, str) => {
      const r = inlineRoll(cmd, body, label, item, str.slice(0, off).replace(/<[^>]+>/g, ''));
      if (r == null) {
        warn('roll: ' + m);
        return m;
      }
      return r;
    });
    // @Name[...]{label} c вложенными [] (до 3 уровней)
    const RE =
      /@(UUID|Check|Damage|Template|Embed|Compendium|Localize)\[((?:[^\[\]]|\[(?:[^\[\]]|\[(?:[^\[\]]|\[[^\[\]]*\])*\])*\])*)\](?:\{([^}]*)\})?/g;
    out = out.replace(RE, (m, kind, body, label, ...args) => {
      let r = null;
      if (kind === 'UUID' || kind === 'Compendium') {
        // встроенная ссылка на эффект Foundry («Spell Effect: …», «Stance: …») — не текст книги
        if (!ctx.legacy && /\.[a-z-]*effects\./.test(body) && /^(?:[A-Z][a-z]+ )?(?:Effect|Stance):/.test(label || '')) r = '';
        else if (label != null) r = label;
        else {
          const d = ctx.resolveUuid(body);
          r = d ? d.name : null;
        }
      } else if (kind === 'Check')
        r = check(
          body,
          label,
          args[args.length - 1].slice(0, args[args.length - 2]),
          args[args.length - 1].slice(args[args.length - 2] + m.length)
        );
      else if (kind === 'Damage') r = damage(body, label, item);
      else if (kind === 'Template') r = template(body, label);
      else if (kind === 'Embed') {
        const d = ctx.resolveUuid(body.split(/\s+/)[0]);
        r = d && depth < 2 ? '\u0000EMBED' + JSON.stringify(d.html) + '\u0000' : null;
      }
      if (r == null) {
        warn(kind + ': ' + m);
        return m;
      }
      return r;
    });
    return out;
  }

  const ent = s =>
    s
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;|&rsquo;/g, '’')
      .replace(/&lsquo;/g, '‘')
      .replace(/&ldquo;/g, '“')
      .replace(/&rdquo;/g, '”')
      .replace(/&mdash;/g, '—')
      .replace(/&ndash;/g, '–')
      .replace(/&times;/g, '×')
      .replace(/&amp;/g, '&');

  // HTML -> текст
  function convert(html, item, depth = 0) {
    let h = String(html || '');
    // служебные абзацы: только ссылка на эффект/журнал, только кнопка урона с подписью
    h = h.replace(/<p>\s*(?:<em>)?\s*@UUID\[Compendium\.pf2e\.([a-z0-9-]+)\.[^\]]*\](?:\{[^}]*\})?\s*(?:<\/em>)?\s*<\/p>/g, (m, pack) =>
      /effects|journals|rollable-tables|equipment-srd/.test(pack) && !ctx.legacy ? '' : m
    );
    h = h.replace(/<p>\s*@Damage\[(?:[^\[\]]|\[(?:[^\[\]]|\[[^\[\]]*\])*\])*\]\{[^}]*\}\s*<\/p>/g, '');
    if (!ctx.legacy) {
      // скобки из одних кнопок проверок (два и больше подряд) — служебные
      h = h.replace(/ ?\((?:\s*@Check\[[^\]]*\]){2,}\s*\)/g, '');
      h = h.replace(/<p>\s*@Damage\[(?:[^\[\]]|\[(?:[^\[\]]|\[[^\[\]]*\])*\])*\]\s*<\/p>/g, '');
      h = h.replace(/<p>\s*\[\[\/(?:act|r|gmr|br)\s[^\]]*\]\](?:\{[^}]*\})?\s*<\/p>/g, '');
    }
    // значки действий
    h = h.replace(/<span class="action-glyph">([^<]*)<\/span>/g, (m, g) => ' ' + (ctx.legacy ? g.trim() : glyph(g)) + ' ');
    // таблицы -> markdown
    h = h.replace(/<table[^>]*>([\s\S]*?)<\/table>/g, (m, t) => {
      const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(r =>
        [...r[1].matchAll(/<t([hd])[^>]*>([\s\S]*?)<\/t[hd]>/g)].map(c => ({ h: c[1] === 'h', t: c[2] }))
      );
      if (!rows.length) return '';
      const cell = c =>
        ent(
          enrich(c.t, item, depth)
            .replace(/<br\s*\/?>/g, ' ')
            .replace(/<[^>]+>/g, '')
        )
          .replace(/\s+/g, ' ')
          .replace(/\|/g, '/')
          .trim();
      const lines = rows.map(r => '| ' + r.map(cell).join(' | ') + ' |');
      const n = rows[0].length;
      lines.splice(1, 0, '|' + ' --- |'.repeat(n));
      return '\n<p>' + lines.join('\n') + '</p>\n';
    });
    h = enrich(h, item, depth);
    // встроенные описания
    h = h.replace(
      /\u0000EMBED("(?:[^"\\]|\\.)*")\u0000/g,
      (m, j) => '</p>\n<p>' + convert(JSON.parse(j), null, depth + 1).replace(/\n/g, '</p>\n<p>') + '</p>\n<p>'
    );
    let t = h
      .replace(/<li[^>]*>/g, '\n' + (ctx.bullet ?? '• '))
      .replace(/<br\s*\/?>/g, '\n')
      .replace(/<\/(p|h\d|li|tr|div|ul|ol)>/g, '\n')
      .replace(/<hr\s*\/?>/g, '\n')
      .replace(/<[^>]+>/g, '');
    t = ent(t)
      .replace(new RegExp(MARK + '\\s+damage\\b', 'g'), '')
      .split(MARK)
      .join('')
      .replace(/[ \t]*\(\s*(?:feet|damage)?\s*\)/g, '');
    t = t
      .split('\n')
      .map(l => l.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
    return t;
  }
  return { convert, enrich, simplify };
}

module.exports = { makeConv, simplify, glyph };
