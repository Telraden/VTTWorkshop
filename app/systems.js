import { reg } from './reg.js';
import { FOM2 } from './engine-fom2.js';
import { GURPS4 } from './engine-gurps.js';
// части движка GURPS дописывают ему свои методы: реестр систем отдает уже полный движок
import './gurps-gcs.js';
import './gurps-gmx.js';
import './gurps-edit.js';
import './gurps-tpl.js';
import './gurps-purse.js';
import './gurps-rules.js';
import './gurps-book.js';
import './gurps-combat.js';
import './gurps-units.js';
import './gurps-grade.js';
import { DND } from './engine-dnd.js';
import { PF2 } from './engine-pf2.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Sys: () => Sys });
// Реестр систем: одно место, где приложение узнает, какой движок у системы и что он умеет.
// Движок может дать: lib(S) — загрузка библиотеки; bars(S, data) — полоски токена; book(S) — записи компендиума;
// take(S, c, e) — «взять персонажу»; checks(S, data) — проверки для группового броска; money — { unit, price(it), wallet(d), pay(d, cost) }.
// VTT Workshop © Sardor Isakhodjaev
const Sys = (() => {
  const ENG = { 'fate-fom2': FOM2, gurps4: GURPS4, dnd2024: DND, pf2e: PF2 },
    cache = {},
    wait = {};
  const eng = S => (S && ENG[S.engine]) || null;
  // система с загруженной библиотекой (один раз на запуск)
  function get(id) {
    if (cache[id]) return Promise.resolve(cache[id]);
    if (!wait[id])
      wait[id] = (async () => {
        const S = await api.sysGet(id);
        if (!S) return null;
        const E = eng(S);
        if (E && E.lib) await E.lib(S);
        cache[id] = S;
        return S;
      })().catch(() => null);
    return wait[id];
  }
  // без ожидания: если еще не загружена — начинает загрузку и возвращает null
  const now = (id, then) => cache[id] || (get(id).then(S => S && then && then()), null);
  function bars(ch, then) {
    const S = now(ch.system, then),
      E = eng(S);
    if (!S || !E || !E.bars) return null;
    try {
      return E.bars(S, ch.data);
    } catch (e) {
      return [];
    }
  }
  function checks(ch) {
    const S = now(ch.system),
      E = eng(S);
    if (!S || !E || !E.checks) return [];
    try {
      return E.checks(S, ch.data);
    } catch (e) {
      return [];
    }
  }
  // движок системы по id (без ожидания): «gurps4» и у АвПП (надстройка над GURPS) — gurps4
  const engineOf = id => {
    if (!id) return '';
    const S = now(id);
    return S ? S.engine : '';
  };
  return { ENG, eng, get, now, bars, checks, engineOf };
})();

export { Sys };
