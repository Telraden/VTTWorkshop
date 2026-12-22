// Таблица нажатий: правила «ключ data-* кнопки → обработчик» вместо длинной цепочки if (аудит 8, В1).
//   const K = clickTable();
//   K.on('ключ', (b, e, cx) => { … });                       — кнопка с data-ключ (значение не пустое)
//   K.on(['а', 'б'], обработчик);                             — любой из ключей
//   K.on('ключ', обработчик, (b, e) => условие);              — свое условие вместо «значение не пустое»
//   K.on(null, обработчик);                                   — без ключа: смотрится при каждом нажатии, сам решает по кнопке
//   await K.click(e, b, cx);                                  — нажатие: правила ключей кнопки по порядку объявления
// Обработчик, вернувший NEXT, нажатие не взял — смотрим следующее правило. Порядок правил важен только для кнопки,
// которую берут сразу несколько правил; в режиме проверки такие нажатия пишутся в window.__vttClick2.
// VTT Workshop © Sardor Isakhodjaev
const NEXT = {};
// режим проверки — как у сторожа перерисовки (ui-morph.js): в браузере, не в установленной программе
const dev = () => {
  try {
    return !(window.api && window.api.desktop) && !new URLSearchParams(location.search).has('nodbg');
  } catch (e) {
    return false;
  }
};
function clickTable() {
  const BY = new Map(), // ключ data-* → правила
    FREE = []; // правила без ключа
  let n = 0;
  const on = (keys, run, when) => {
    const r = { i: n++, keys: keys == null ? [] : [].concat(keys), run, when };
    if (!r.keys.length) FREE.push(r);
    for (const k of r.keys) (BY.get(k) || BY.set(k, []).get(k)).push(r);
  };
  const hit = (r, b, e) => (r.when ? r.when(b, e) : !r.keys.length || r.keys.some(k => b.dataset[k]));
  async function click(e, b, cx) {
    const set = new Set(FREE);
    for (const k in b.dataset) for (const r of BY.get(k) || []) set.add(r);
    const list = [...set].sort((a, c) => a.i - c.i);
    if (dev()) {
      const m = list.filter(r => r.keys.length && hit(r, b, e));
      if (m.length > 1) (window.__vttClick2 || (window.__vttClick2 = [])).push(m.map(r => r.keys.join('|')).join(' + '));
    }
    for (const r of list) {
      if (!hit(r, b, e)) continue;
      let v = r.run(b, e, cx);
      if (v && typeof v.then === 'function') v = await v;
      if (v !== NEXT) return v;
    }
  }
  return { on, click, keys: () => [...BY.keys()] };
}
export { clickTable, NEXT };
