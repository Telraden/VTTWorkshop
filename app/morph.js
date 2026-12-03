// Перерисовка листа без мигания: неизменившиеся куски прежней разметки возвращаются на место.
// charView строит экран заново (так работают все обработчики листа: они висят на корне #cv и берут данные из нового замыкания),
// а здесь после сборки каждый кусок нового дерева, не отличающийся от прежнего, заменяется самим прежним узлом.
// Старый узел уже нарисован, поэтому на экране не меняется ни пиксель; новыми остаются только отличающиеся части (нажатое число, строка).
// Узлы с прямыми обработчиками (details: событие toggle) не переиспользуются: у них прежнее замыкание.
// Выключатель для проверки: localStorage['vtt:noMorph'] = '1'.
// VTT Workshop © Sardor Isakhodjaev
const WINDOW = 4; // насколько далеко от своего места ищется прежний узел (вставка или удаление строки сдвигает соседей)
const MAX_DEPTH = 14;
const skip = el => el.matches('details, script, style') || !!el.querySelector('details');
const same = (o, n) => o.outerHTML === n.outerHTML;

function level(oldP, newP, depth) {
  const olds = [...oldP.children],
    used = new Set();
  let stat = { kept: 0, fresh: 0 };
  for (const n of [...newP.children]) {
    let hit = null;
    if (!skip(n)) {
      const i = [...newP.children].indexOf(n);
      for (let d = 0; d <= WINDOW && !hit; d++)
        for (const j of d ? [i - d, i + d] : [i]) {
          const o = olds[j];
          if (o && !used.has(o) && o.tagName === n.tagName && same(o, n)) {
            hit = o;
            break;
          }
        }
    }
    if (hit) {
      used.add(hit);
      n.replaceWith(hit);
      stat.kept++;
      continue;
    }
    stat.fresh++;
    // отличается: то же место и тот же тег — смотрим глубже, меняются только настоящие различия
    if (depth < MAX_DEPTH && n.children.length) {
      const i = [...newP.children].indexOf(n),
        o = olds[i];
      if (o && !used.has(o) && o.tagName === n.tagName && !o.matches('details, canvas')) {
        const s = level(o, n, depth + 1);
        stat.kept += s.kept;
        stat.fresh += s.fresh;
      }
    }
  }
  return stat;
}

export const Morph = {
  // oldRoot — прежний (отсоединенный) корень, newRoot — только что собранный, уже в документе
  reuse(oldRoot, newRoot) {
    try {
      if (localStorage.getItem('vtt:noMorph') === '1') return null;
    } catch (e) {
      /* без хранилища выключателя нет */
    }
    if (!oldRoot || !newRoot || oldRoot === newRoot || oldRoot.tagName !== newRoot.tagName) return null;
    try {
      return level(oldRoot, newRoot, 0);
    } catch (e) {
      console.warn('morph: пропущено', e);
      return null;
    }
  },
};
