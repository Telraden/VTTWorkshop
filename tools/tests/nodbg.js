// Запуск сценария без отладочных имен в окне: node -r ./tools/tests/nodbg.js tools/tests/<сценарий>.js
// Страница открывается с ?nodbg=1 (как в приложении: модули не видны как глобальные имена), а код сценария,
// который выполняется на странице, получает имена модулей из реестра window.VTT. Так сценарий ловит забытый import или G$.
const pw = require('playwright');
const wrap = fn =>
  typeof fn === 'function' ? new Function('arg', 'with (window.VTT || {}) { return (' + fn.toString() + ')(arg); }') : fn;
let done = false;
// сценарии подменяют окно ввода и подтверждение броска записью в window; без отладочных имен запись передается в реестр,
// а чтение из window ничего не дает — код приложения по-прежнему не может случайно опереться на глобальное имя
const hooks = oldView => {
  // случайные числа с постоянным зерном: броски, идентификаторы и случайные таблицы в каждом прогоне одни и те же,
  // поэтому сценарии можно сверять с точными строками вывода (expect.json, раздел exact)
  let seed = 20261123;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // сценарии писались под прежний вид листа GURPS и АвПП (вкладки): с 20.12.2026 по умолчанию «Новый» (sheetNew в sys-ui.js).
  // Персонаж без выбранного вида получает в сценариях прежний вид; «Новый» проверяют wv1, invg1, invf1, ui
  // только в сценариях (scenarios.js ставит VTT_SCN_OLDVIEW): ui, unit и прочие проверки идут с видом по умолчанию
  let api0;
  if (oldView)
    Object.defineProperty(window, 'api', {
      configurable: true,
      get: () => api0,
      set: v => {
        api0 = v;
        if (!v || !v.charSave) return;
        const save = v.charSave.bind(v),
          load = v.charLoad && v.charLoad.bind(v);
        const old = c => (c && typeof c === 'object' && !('view' in c) && /^(gurps4|avpp)$/.test(c.system) ? ((c.view = 'tabs'), c) : c);
        v.charSave = c => save(old(c));
        if (load) v.charLoad = async id => old(await load(id));
      },
    });
  for (const k of ['askText', 'ROLL_CONFIRM'])
    Object.defineProperty(window, k, {
      configurable: true,
      get: () => undefined,
      set: v => {
        if (window.VTT) window.VTT[k] = v;
      },
    });
};
const patch = page => {
  page.addInitScript(hooks, !!process.env.VTT_SCN_OLDVIEW);
  if (done) return;
  done = true;
  const P = Object.getPrototypeOf(page);
  for (const k of ['evaluate', 'evaluateHandle', 'waitForFunction']) {
    const o = P[k];
    P[k] = function (fn, ...a) {
      return o.call(this, wrap(fn), ...a);
    };
  }
  const g = P.goto;
  // VTT_URL (например http://localhost:8791/index.html) — свой сервер вместо 8765: адрес в сценарии подменяется
  const base = process.env.VTT_URL && process.env.VTT_URL.replace(/\/index\.html$/, '').replace(/\/$/, '');
  P.goto = function (url, ...a) {
    if (base) url = String(url).replace(/^http:\/\/localhost:8765/, base);
    return g.call(this, /nodbg/.test(url) ? url : url + (url.includes('?') ? '&' : '?') + 'nodbg=1', ...a);
  };
};
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => {
  const b = await launch(...a);
  const hook = c => {
    const np = c.newPage.bind(c);
    c.newPage = async (...x) => {
      const p = await np(...x);
      patch(p);
      // прототип меняется после создания первой страницы, поэтому ей самой методы ставятся заново не нужны: они берутся из прототипа
      return p;
    };
    return c;
  };
  const nc = b.newContext.bind(b);
  b.newContext = async (...x) => hook(await nc(...x));
  const bp = b.newPage.bind(b);
  b.newPage = async (...x) => {
    const p = await bp(...x);
    patch(p);
    return p;
  };
  return b;
};
