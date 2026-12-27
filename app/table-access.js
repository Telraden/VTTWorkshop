import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, esc, toast, toastUndo } from './util.js';
import { Pop } from './table-pop.js';
import { Dir } from './dir-list.js';
import { Party } from './party.js';
import { Chars, Net, Trash } from './data-io.js';
// Стол, вкладка «Персонажи»: кто из игроков сетевой игры видит и берет персонажа (c.netAccess) — у одного персонажа и у всей
// папки сразу (f.acc в папке: получают все, кто в ней лежит, и кого положат потом; решение по замечанию автора 27.12.2026
// «видимость отдельной папки нельзя поставить»), и удаление персонажа прямо из списка.
// Что уходит игрокам, решает net-main.js по c.netAccess — у папки своего правила на сервере нет.
// VTT Workshop © Sardor Isakhodjaev
const shut = A => !A || !A.mode || A.mode === 'hidden';
// подсказка кнопки-двери: у персонажа и у папки
const accTitle = c => {
  const A = c.netAccess || {};
  return shut(A)
    ? 'НИП: игроки не видят и не могут взять. Щелчок — выдать игроку'
    : A.mode === 'owners'
      ? `Закреплен за: ${(A.who || []).join(', ') || 'никем'}; другим игрокам видны только портрет и внешность. Щелчок — изменить`
      : 'Игроки: видят все, взять может любой. Щелчок — изменить';
};
const folderTitle = f =>
  !f.acc
    ? 'Кто из игроков видит персонажей папки'
    : shut(f.acc)
      ? 'Папка скрыта от игроков. Щелчок — изменить'
      : f.acc.mode === 'owners'
        ? `Персонажи папки закреплены за: ${(f.acc.who || []).join(', ') || 'никем'}. Щелчок — изменить`
        : 'Персонажей папки видят все игроки. Щелчок — изменить';
// окно выбора у кнопки b; save({ mode, who }) — что выбрали
async function choose(b, { id, title, A, note, save }) {
  const st = Net.has('status') ? await Net.send('status').catch(() => null) : null,
    online = ((st && st.host && st.host.players) || []).map(p => p.name).filter(Boolean),
    names = [...new Set([...online, ...(A.who || [])])],
    row = (v, on, t) => `<label class="chk"><input type="radio" name="tacc" value="${v}"${on ? ' checked' : ''}><span>${t}</span></label>`;
  const box = Pop.open(
    b,
    HTM`<div class="tb-acc">${row('npc', shut(A), 'НИП: только ведущему, игроки не видят и не берут')}${row('all', A.mode === 'all', 'Видят все игроки, взять может любой')}${row(
      'owners',
      A.mode === 'owners',
      'Закреплен за выбранными игроками: они берут и правят, остальные видят только портрет и внешность'
    )}<div class="tb-acc-who">${names
      .map(
        n =>
          `<label class="chk"><input type="checkbox" data-taccwho="${esc(n)}"${(A.who || []).includes(n) ? ' checked' : ''}><span>${esc(n)}${online.includes(n) ? '' : ' <small class="muted">(не в игре)</small>'}</span></label>`
      )
      .join('')}<input data-taccnew="1" placeholder="Ник игрока" aria-label="Ник игрока" style="max-width:12rem"></div>\
      <div class="row gap"><button type="button" class="btn sm" data-taccok="1">Сохранить</button></div>\
      <p class="small muted">${esc(note)}</p></div>`,
    { title, id }
  );
  if (!box) return;
  box.addEventListener('click', async e => {
    if (!e.target.closest('[data-taccok]')) return;
    const mode = (box.querySelector('input[name="tacc"]:checked') || {}).value || 'npc',
      who = [...box.querySelectorAll('[data-taccwho]:checked')].map(x => x.dataset.taccwho),
      extra = String((box.querySelector('[data-taccnew]') || {}).value || '').trim();
    if (extra) who.push(extra.slice(0, 40));
    Pop.close();
    await save({ mode, who: mode === 'owners' ? [...new Set(who)] : [] });
  });
}
// записать доступ персонажу; рассылка игрокам — один раз после всех (told)
async function setAcc(id, { mode, who }, told = true) {
  const ch = TS.chars[id] || (await api.charLoad(id));
  if (!ch) return false;
  const self = (ch.netAccess || {}).self;
  // ники самого хозяина (self, net-main.js) остаются: по ним без ключа приложения персонажа не взять
  if (shut({ mode }) || mode === 'npc') delete ch.netAccess;
  else ch.netAccess = { mode, who: [...who], ...(self ? { self } : {}) };
  await Chars.save(ch);
  const r = (TS.roster || []).find(x => x.id === id);
  if (r) r.netAccess = ch.netAccess;
  if (told && Net.has('access')) Net.send('access');
  return true;
}
const done = ({ mode, who }, one, many) =>
  toast(
    mode === 'all'
      ? `${one}: видят все игроки`
      : mode === 'npc'
        ? `${one}: игроки не ${many ? 'видят' : 'видят'}`
        : `${one}: ${who.join(', ') || 'никому'}`
  );
async function charAcc(b, id, redraw) {
  const ch = TS.chars[id] || (await api.charLoad(id));
  if (!ch) return;
  const name = ch.name || 'Персонаж';
  await choose(b, {
    id: 'acc-' + ch.id,
    title: 'Игроки: ' + name,
    A: ch.netAccess || {},
    note: 'Игрок может взять только доступных ему персонажей.',
    save: async v => {
      await setAcc(id, v);
      redraw();
      done(v, name);
    },
  });
}
async function folderAcc(b, fid, redraw) {
  const D = Dir.of('actors'),
    f = D.f.find(x => x.id === fid);
  if (!f) return;
  const inside = () => (TS.roster || []).filter(c => D.of[c.id] === fid);
  await choose(b, {
    id: 'accf-' + fid,
    title: `Игроки: папка «${f.name}»`,
    A: f.acc || {},
    note: `Получат все персонажи папки (сейчас ${inside().length}) и те, кого положишь в нее потом. У одного персонажа можно поставить свое — кнопкой в его строке.`,
    save: async v => {
      f.acc = { mode: v.mode === 'npc' ? 'hidden' : v.mode, who: v.who };
      for (const c of inside()) await setAcc(c.id, v, false);
      if (Net.has('access')) Net.send('access');
      redraw(true);
      done(v, `Папка «${f.name}»`, true);
    },
  });
}
// персонажа положили в папку с выбранной видимостью
async function intoFolder(id, f, redraw) {
  if (!f || !f.acc) return;
  const v = { mode: shut(f.acc) ? 'npc' : f.acc.mode, who: f.acc.who || [] };
  if (await setAcc(id, v)) redraw();
}
// удалить персонажа: в корзину, с «Вернуть» и Ctrl+Z; место в папке и в партии возвращается вместе с ним
async function dropChar(id, redraw) {
  const c = (TS.roster || []).find(x => x.id === id) || TS.chars[id];
  if (!c) return;
  const pets = G$.Pets ? await G$.Pets.ownerGone([id]) : [];
  if (!pets) return;
  const ids = [id, ...pets],
    D = Dir.of('actors'),
    was = ids.map(x => [x, D.of[x]]).filter(x => x[1]);
  await Party.load();
  const M = Party.of(TS.store.camp || '').members,
    inParty = ids.filter(x => M.includes(x));
  const reread = async () => {
    TS.roster = await api.charList();
    redraw(true);
    if (Net.has('access')) Net.send('access');
  };
  for (const x of ids) await Trash.drop(x);
  for (const x of ids) delete D.of[x];
  for (const x of inParty) M.splice(M.indexOf(x), 1);
  if (inParty.length) await Party.save();
  await reread();
  toastUndo(`Персонаж удален: ${c.name || 'без имени'}.`, async () => {
    await Trash.back(ids);
    for (const [x, f] of was) if (D.f.some(q => q.id === f)) D.of[x] = f;
    const M2 = Party.of(TS.store.camp || '').members;
    for (const x of inParty) if (!M2.includes(x)) M2.push(x);
    if (inParty.length) await Party.save();
    await reread();
    toast('Персонаж возвращен');
  });
}
export { accTitle, folderTitle, charAcc, folderAcc, intoFolder, dropChar, shut };
