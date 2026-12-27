// Очередь плейлиста: какая дорожка следующая. Чистые функции, без звука и экрана (проверка mus1).
// l — плейлист { tracks: [{ id }], mode: 'seq' | 'shuffle' | 'one', loop }, q — что играет: { tid — дорожка, at — ее место
// в списке, left — еще не сыгранные «вперемешку» }. VTT Workshop © Sardor Isakhodjaev
function mix(L) {
  const o = [...L];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
}
// дорожка началась: место в списке запоминается (ее могут убрать, пока она играет)
function mark(l, q, tid) {
  q.tid = tid;
  q.at = l.tracks.findIndex(t => t.id === tid);
}
// круг «вперемешку» с этой дорожки: остальные по разу
const round = (l, q, tid) => (q.left = l.mode === 'shuffle' ? mix(l.tracks.map(t => t.id).filter(id => id !== tid)) : []);
// с чего начать: выбранная дорожка, иначе первая, «вперемешку» — случайная
function first(l, q, tid) {
  const ids = l.tracks.map(t => t.id),
    id = ids.includes(tid) ? tid : l.mode === 'shuffle' ? mix(ids)[0] : ids[0];
  round(l, q, id);
  return id;
}
// следующая. «По порядку» — та, что ниже играющей в списке, как он выглядит сейчас (27.12.2026: прежде после дорожки, выбранной
// щелчком, шла первая); null — список кончился, а «Список по кругу» снят
function next(l, q) {
  const ids = l.tracks.map(t => t.id);
  if (!ids.length) return null;
  if (l.mode === 'shuffle') {
    q.left = (q.left || []).filter(id => ids.includes(id));
    if (!q.left.length) {
      if (l.loop === false) return null;
      q.left = mix(ids);
      // новый круг не начинается с только что сыгранной
      if (ids.length > 1 && q.left[0] === q.tid) q.left.push(q.left.shift());
    }
    return q.left.shift();
  }
  const i = ids.indexOf(q.tid),
    n = i >= 0 ? i + 1 : Math.max(0, q.at);
  return ids[n] || (l.loop === false && l.mode !== 'one' ? null : ids[0]);
}
const Queue = { mark, round, first, next };
export { Queue };
