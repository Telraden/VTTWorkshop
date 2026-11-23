// Разовый инструмент: цепочки разметки «`…` + `…` + …» собираются обратно в одну шаблонную строку HTM`…`,
// где куски стоят по одному на строку и соединены продолжением строки («\» в конце). Результат строки тот же знак в знак:
// HTM (app/util.js) выбрасывает перенос после «\» и отступ за ним. Проверка: каждая цепочка до и после вычисляется
// с заглушками вместо имен, значения должны совпасть.
const fs = require('fs'),
  path = require('path'),
  espree = require('espree'),
  vm = require('vm');
const APP = path.join(__dirname, '..', 'app');
const parse = s => espree.parse(s, { ecmaVersion: 2022, sourceType: 'module', range: true });
const walk = (n, p, f) => {
  if (!n || typeof n.type !== 'string') return;
  f(n, p);
  for (const k in n) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(c => walk(c, n, f));
    else if (v && typeof v.type === 'string') walk(v, n, f);
  }
};
const isTpl = n => n.type === 'TemplateLiteral';
const isStr = n => n.type === 'Literal' && typeof n.value === 'string';
const plus = n => n.type === 'BinaryExpression' && n.operator === '+';
// левый край цепочки — строка или шаблон: тогда все сложения в ней строковые
const head = n => (plus(n) ? head(n.left) : n);
const strChain = n => plus(n) && (isTpl(head(n)) || isStr(head(n)));
const flat = n => (plus(n) ? [...flat(n.left), ...(strChain(n.right) ? flat(n.right) : [n.right])] : [n]);
// заглушка для проверки: любое имя — вызываемый объект, который в строке дает «§»
const stub = () => {
  const f = function () {};
  return new Proxy(f, {
    get: (_, k) => (k === Symbol.toPrimitive ? () => '§' : k === Symbol.iterator ? undefined : stub()),
    apply: () => stub(),
    construct: () => stub(),
    has: () => true,
  });
};
const BUILTIN = new Set([
  'WeakMap',
  'String',
  'parseInt',
  'Math',
  'Number',
  'Array',
  'Object',
  'JSON',
  'Symbol',
  'undefined',
  'Boolean',
  'isNaN',
  'NaN',
  'Infinity',
  'Date',
  'RegExp',
  'Set',
  'Map',
]);
const CTX = vm.createContext({});
const evalWith = src => {
  try {
    CTX.S = new Proxy({}, { has: (_, k) => !BUILTIN.has(k), get: (_, k) => (k === Symbol.unscopables ? undefined : stub()) });
    return String(vm.runInContext('with (S) { (' + src + ') }', CTX, { timeout: 2000 }));
  } catch (e) {
    return 'ERR ' + e.message;
  }
};
const _unused = src => {
  try {
    return String(
      vm.runInNewContext('with (S) { (' + src + ') }', {
        S: new Proxy({}, { has: (_, k) => !BUILTIN.has(k), get: (_, k) => (k === Symbol.unscopables ? undefined : stub()) }),
        HTMX: null,
      })
    );
  } catch (e) {
    return 'ERR ' + e.message;
  }
};
const { HTM_SRC } = (() => {
  const u = fs.readFileSync(path.join(APP, 'util.js'), 'utf8');
  const a = u.indexOf('const HTM_PARTS'),
    b = u.indexOf('const esc = ');
  return { HTM_SRC: u.slice(a, b) };
})();
let total = 0,
  checked = 0,
  bad = 0;
for (const f of fs.readdirSync(APP).filter(x => x.endsWith('.js'))) {
  const p = path.join(APP, f);
  let src = fs.readFileSync(p, 'utf8'),
    changed = false;
  for (let pass = 0; pass < 12; pass++) {
    const ast = parse(src),
      todo = [];
    walk(ast, null, (n, par) => {
      if (!strChain(n) || (par && plus(par) && (par.left === n || (par.right === n && strChain(par))))) return; // только верх цепочки
      const ops = flat(n);
      if (ops.filter(isTpl).length < 2) return;
      // внутри не должно остаться необработанных цепочек — сначала самые вложенные
      let inner = false;
      ops.forEach(o =>
        walk(o, null, m => {
          if (m !== n && strChain(m) && flat(m).filter(isTpl).length >= 2) inner = true;
        })
      );
      if (inner || ops.some(o => o.type === 'TaggedTemplateExpression')) return;
      todo.push([n, ops]);
    });
    if (!todo.length) break;
    todo.sort((a, b) => b[0].range[0] - a[0].range[0]);
    let did = 0;
    for (const [n, ops] of todo) {
      const ls = src.lastIndexOf('\n', n.range[0]) + 1,
        ind = src.slice(ls).match(/^[ \t]*/)[0] + '  ';
      const pieces = ops.map(o =>
        isTpl(o)
          ? src.slice(o.range[0] + 1, o.range[1] - 1)
          : isStr(o)
            ? o.value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\n/g, '\\n').replace(/\r/g, '\\r')
            : '${' + src.slice(o.range[0], o.range[1]) + '}'
      );
      // короткие подстановки не выносятся на свою строку: перенос только перед куском текста и после длинной строки
      let out = '',
        line = 0;
      pieces.forEach((pc, i) => {
        const text = isTpl(ops[i]) || isStr(ops[i]);
        if (i && (text || line + pc.length > 120) && pc.length && !/^[ \t]/.test(pc)) {
          out += '\\\n' + ind;
          line = 0;
        }
        out += pc;
        line = pc.includes('\n') ? pc.length - pc.lastIndexOf('\n') : line + pc.length;
      });
      const neu = 'HTM`' + out + '`',
        old = src.slice(n.range[0], n.range[1]);
      const A = evalWith('(() => { ' + HTM_SRC + ' return ' + old + '; })()'),
        B = evalWith('(() => { ' + HTM_SRC + ' return ' + neu + '; })()');
      checked++;
      if (A !== B) {
        bad++;
        if (bad < 40)
          console.log('НЕ СОВПАЛО', f, src.slice(0, n.range[0]).split('\n').length, '\n  ', A.slice(0, 160), '\n  ', B.slice(0, 160));
        continue;
      }
      src = src.slice(0, n.range[0]) + neu + src.slice(n.range[1]);
      total++;
      changed = true;
      did++;
    }
    if (!did) break;
  }
  if (!changed) continue;
  if (f !== 'util.js' && !/import \{[^}]*\bHTM\b[^}]*\} from '\.\/util\.js'/.test(src)) {
    if (/import \{([^}]*)\} from '\.\/util\.js';/.test(src))
      src = src.replace(/import \{([^}]*)\} from '\.\/util\.js';/, (m, a) => `import { HTM, ${a.trim()} } from './util.js';`);
    else src = "import { HTM } from './util.js';\n" + src;
  }
  parse(src);
  fs.writeFileSync(p, src);
}
console.log('цепочек собрано:', total, '| проверено:', checked, '| не совпало (оставлены как были):', bad);
