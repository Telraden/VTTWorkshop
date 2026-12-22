// el.morphHTML = html — запись, как у innerHTML, но сверкой (Morph.html в ui-morph.js): прежние узлы остаются в документе,
// меняется только изменившееся. Обычный скрипт в начале <body>, раньше всех модулей: свойство есть у узлов с первой
// строки любого модуля (модуль, который рисует при загрузке, иначе записал бы свое поле узла, и экран бы не обновился).
// Пока ui-morph.js не загружен — обычная запись innerHTML. Читается как innerHTML.
// VTT Workshop © Sardor Isakhodjaev
(function () {
  if (typeof Element === 'undefined' || 'morphHTML' in Element.prototype) return;
  Object.defineProperty(Element.prototype, 'morphHTML', {
    configurable: true,
    get: function () {
      return this.innerHTML;
    },
    set: function (h) {
      if (window.__vttMorph) window.__vttMorph(this, h);
      else this.innerHTML = h;
    },
  });
})();
