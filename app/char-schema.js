// Версия схемы данных (решение автора 22.12.2026, аудит 8, С1): разовые переносы прежних данных — по порядку, в одном
// месте, с одним номером вместо флага на каждый перенос (прежде: c.mig04, c.migPts, c.migPets, d.tplMig, d.tplMark,
// d.skMig, d.nameMig, d.coinMig, d.wtMig, p.nameMig, p.coinMig).
// Документы: 'layout' — макет листа персонажа (номер в c.schema), 'gurps' — данные персонажа GURPS и АвПП (d.schema),
// 'party' — общий инвентарь партии (p.schema). Номер — сколько шагов документа пройдено. Новый шаг дописывается в конец
// списка своего документа (Schema.add) и больше не переставляется.
// Шаг: { id, legacy(o) — прежний флаг говорит, что шаг уже пройден (только у файла без номера), ready(ctx) — данных для
// шага пока нет (система не загружена или загружена другая): перенос останавливается на этом шаге и повторится позже,
// skip(ctx, o) — шаг к этому файлу не относится (считается пройденным), run(o, ctx) }.
// Прежние флаги в файле остаются и ставятся, как раньше: программа их больше не читает (кроме файла без номера), но версия
// до 0.051 по ним понимает, что перенос сделан. Без них прежняя версия, открыв файл, разделила бы деньги АвПП второй раз.
// Копия файла до переноса: главный процесс при записи персонажа с новым номером кладет прежний файл в
// «Служебное/schema-backup» (main.js, schemaKeep) — один раз на каждую пару номеров.
// VTT Workshop © Sardor Isakhodjaev
import { bus, reg } from './reg.js';

const DOCS = { layout: [], gurps: [], party: [] };
const Schema = {
  add(doc, step) {
    DOCS[doc].push(step);
  },
  latest: doc => DOCS[doc].length,
  // довести документ o до последней версии; ответ — сколько шагов выполнено
  up(doc, o, ctx) {
    const L = DOCS[doc];
    if (!o || !L.length || o.schema >= L.length) return 0;
    const old = o.schema === undefined,
      from = old ? 0 : Number(o.schema) || 0;
    let at = from,
      ran = 0;
    for (; at < L.length; at++) {
      const s = L[at];
      if (old && s.legacy && s.legacy(o)) continue;
      if (s.skip && s.skip(ctx, o)) continue;
      if (s.ready && !s.ready(ctx, o)) break;
      s.run(o, ctx);
      ran++;
    }
    o.schema = at;
    if (ran) bus.emit('schemaUp', { doc, o, from, to: at, ran });
    return ran;
  },
  // документ создан сейчас в нынешнем виде: переносить нечего
  fresh(doc, o) {
    if (o && o.schema === undefined) o.schema = DOCS[doc].length;
    return o;
  },
};
reg({ Schema: () => Schema });
export { Schema };
