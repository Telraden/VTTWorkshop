// Делит пакеты значков design/icons-v2/batches/batch-NNN.txt на части по 20 для генератора: design/icons-v2/gpt/parts/part-NNN.txt.
// В каждой части повторены короткие правила, чтобы она работала и в новом чате. VTT Workshop © Sardor Isakhodjaev.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..', 'design', 'icons-v2'),
  SRC = path.join(ROOT, 'batches'),
  OUT = path.join(ROOT, 'gpt', 'parts');
const SIZE = 20;
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));
const RULES = `Правила (те же, что в первом сообщении):
- Каждый значок рисуешь отдельно, под его смысл. Никаких шаблонов, заготовок, скриптов и циклов.
- Ни у каких двух значков нет одинакового основного контура. Значок узнается без подписи.
- <symbol id="NAME" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
- Основная форма дважды: заливкой style="fill:var(--icon-accent,currentColor);fill-opacity:var(--icon-accent-opacity,.35)" stroke="none", потом тот же контур обводкой.
- Значки интерфейса с тем же именем, что на картинке-образце, — тот же смысл, но нарисованы заново в этом стиле.
- Детали по смыслу предмета — stroke-width="1". Только currentColor; без текста, букв, цифр, градиентов, фильтров, <image>.
- Ответ: один блок кода, по строке <symbol>…</symbol> на значок, NAME ровно как ниже, все ${'{N}'} без пропусков и повторов. Перед ответом проверь число, имена и что контуры разные.`;
const files = fs
  .readdirSync(SRC)
  .filter(f => /^batch-\d+\.txt$/.test(f))
  .sort();
let n = 0;
const index = ['часть\tпакет\tзначков\tгруппа'];
for (const f of files) {
  const lines = fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\r/g, '').split('\n');
  const title = lines[0].replace(/^Пакет \d+\.\s*/, '').replace(/\.?\s*Папка:.*$/, '');
  const rows = lines.slice(4).filter(l => l.trim());
  for (let i = 0; i < rows.length; i += SIZE) {
    n++;
    const part = rows.slice(i, i + SIZE),
      id = String(n).padStart(3, '0');
    const text = [
      `Часть ${n}. ${title}, строки ${i + 1}–${i + part.length} из ${f}. Значков: ${part.length}.`,
      '',
      RULES.replace('{N}', part.length),
      '',
      'NAME | что это | подсказка',
      ...part,
      '',
    ].join('\n');
    fs.writeFileSync(path.join(OUT, `part-${id}.txt`), text);
    index.push(`part-${id}.txt\t${f}\t${part.length}\t${title}`);
  }
}
fs.writeFileSync(path.join(OUT, 'INDEX.tsv'), index.join('\n') + '\n');
console.log(`частей: ${n}`);
