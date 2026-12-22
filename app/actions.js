// Реестр действий приложения (аудит 8, В2; решение автора 22.12.2026 «правим все»): действие — функция с именем, а не
// кнопка, которую кто-то нажимает за пользователя. Обработчик кнопки, клавиша, палитра Ctrl+K, меню и стол зовут одно и
// то же: Act.run('char.new', { camp }). Прежде палитра и меню переходили на экран, ждали кнопку по таймеру и нажимали ее —
// кнопку переименовали или экран рисовался дольше паузы, и действие молча не происходило.
// Запись: Act.add(id, { name, kind, key, when, run }) — name, kind и key (подпись клавиши) нужны палитре: действие без
// name в ней не показывается; when() — доступно ли сейчас; run(arg) — само действие (можно async).
// Модуль действие объявляет у себя, рядом с кодом, который его выполняет; ленивый модуль — через need() внутри run.
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';

const DEFS = new Map();
const Act = {
  add(id, def) {
    DEFS.set(id, { id, ...def });
    return Act;
  },
  has: id => DEFS.has(id),
  get: id => DEFS.get(id) || null,
  can(id) {
    const d = DEFS.get(id);
    return !!d && (!d.when || !!d.when());
  },
  // выполнить; неизвестное или недоступное действие — false и запись в консоль (не молча)
  run(id, arg) {
    const d = DEFS.get(id);
    if (!d) return (console.warn('Act: нет действия', id), false);
    if (d.when && !d.when()) return false;
    return d.run(arg);
  },
  // для палитры: действия с названием, доступные сейчас, в порядке объявления
  list: () => [...DEFS.values()].filter(d => d.name && (!d.when || d.when())),
};
reg({ Act: () => Act });
export { Act };
