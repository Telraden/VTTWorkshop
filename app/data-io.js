// Единый путь к главному процессу для персонажей и сети (аудит 4, п. 3).
// Экраны не зовут api.charSave и api.net… сами (правило lint), а идут через Chars и Net: одно место,
// где можно добавить версию, права, отметку синхронизации или отложенное сохранение.
// Chars.save(c, why) — сохранить персонажа; why — кто сохраняет (для отладки и событий шины).
// Net.send('patch', …) — то же, что api.netPatch(…); Net.has('patch') — есть ли такой вызов (вне Electron и без сети — нет).
import { bus } from './reg.js';

const A = () => (typeof window !== 'undefined' && window.api) || null;
const fnOf = k => 'net' + k[0].toUpperCase() + k.slice(1);

export const Chars = {
  save(c, why = '') {
    const a = A();
    if (!a || !a.charSave) return Promise.resolve();
    const r = a.charSave(c);
    bus.emit('charSave', { c, why });
    return r;
  },
};

export const Net = {
  has: k => !!(A() && A()[fnOf(k)]),
  send(k, ...args) {
    const a = A(),
      f = a && a[fnOf(k)];
    return f ? f.apply(a, args) : undefined;
  },
};
