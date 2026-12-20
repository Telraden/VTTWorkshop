// Прежний вид листа GURPS и АвПП (лист с вкладками) для проверок, написанных под него: require('./oldview') в начале проверки.
// С 20.12.2026 по умолчанию вид «Новый» (sheetNew в app/sys-ui.js, решение автора); персонаж без выбранного вида
// (поля view нет) получает view = 'tabs' при записи и чтении через api — как в сценариях (nodbg.js, VTT_SCN_OLDVIEW).
// «Новый» вид проверяют wv1, wv2, invg1, invf1, ui. Персонаж с явным view остается как есть.
// VTT Workshop © Sardor Isakhodjaev
const pw = require('playwright');
const hook = () => {
  let api0;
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
};
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => {
  const b = await launch(...a);
  const ctx0 = b.newContext.bind(b);
  b.newContext = async (...o) => {
    const c = await ctx0(...o);
    await c.addInitScript(hook);
    return c;
  };
  b.newPage = async (...o) => (await b.newContext(...o)).newPage();
  return b;
};
