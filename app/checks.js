import { reg } from './reg.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Checks: () => Checks });
// Проверки текста из скилла «Мастерская НРИ»: работают без интернета
const Checks = (() => {
  const IDIOMS = [
    'понятное дело',
    'по итогу',
    'как итог',
    'в один момент',
    'конечно',
    'на самом деле',
    'мягко говоря',
    'ибо',
    'казалось бы',
    'опять-таки',
    'в принципе',
    'скажем так',
    'довольно',
    'неплохо так',
  ];
  const ctx = (t, i, len, a = 30) =>
    (i > a ? '…' : '') + t.slice(Math.max(0, i - a), i + len + a).replace(/\n/g, ' ⏎ ') + (i + len + a < t.length ? '…' : '');
  function plain(html) {
    const d = document.createElement('div');
    d.innerHTML = html.replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n');
    return d.textContent;
  }
  function run(text, opts = {}) {
    const res = [];
    const add = (kind, title, items, fix) => {
      if (items.length) res.push({ kind, title, items, fix });
    };
    const all = re => {
      const out = [];
      let m;
      const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
      while ((m = r.exec(text))) out.push({ i: m.index, s: m[0] });
      return out;
    };
    add(
      'err',
      'Буква «ё»',
      all(/[ёЁ]/).map(m => ctx(text, m.i, 1)),
      'yo'
    );
    add(
      'err',
      'Двойные пробелы',
      all(/\S {2,}\S/).map(m => ctx(text, m.i, m.s.length)),
      'spaces'
    );
    add(
      'err',
      'Дефис вместо тире',
      all(/[а-яА-Я»)] - [а-яА-Я«(]/).map(m => ctx(text, m.i, m.s.length)),
      'dash'
    );
    add(
      'err',
      'Латиница внутри русского слова',
      all(/[а-яА-Я][a-zA-Z]+[а-яА-Я]/).map(m => ctx(text, m.i, m.s.length, 15))
    );
    add(
      'warn',
      'Повтор слова подряд',
      all(/\b([а-яА-Яa-zA-Z]{3,}) \1\b/i).map(m => ctx(text, m.i, m.s.length, 20))
    );
    const sents = text
      .split(/(?<=[.!?»])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 45);
    const cnt = {};
    sents.forEach(s => (cnt[s] = (cnt[s] || 0) + 1));
    add(
      'warn',
      'Повторяющиеся предложения',
      Object.entries(cnt)
        .filter(([, n]) => n > 1)
        .map(([s, n]) => `×${n} ${s.slice(0, 120)}`)
    );
    const lower = text.toLowerCase();
    const idi = IDIOMS.map(w => [
      w,
      (lower.match(new RegExp('(^|[^а-яё])' + w.replace(/-/g, '\\-') + '(?![а-яё])', 'g')) || []).length,
    ]).filter(([, n]) => n > 2);
    add(
      'info',
      'Слово-паразит чаще двух раз',
      idi.map(([w, n]) => `«${w}» — ${n} раз`)
    );
    // годы и возрасты — для сверки хронологии
    const years = all(/\b(\d{1,4})\s?(?:лет|года|год|году)\b|(?:в|к|до|после)\s(\d{1,2})\b(?=[^.]{0,20}(?:лет|года))/).map(m =>
      ctx(text, m.i, m.s.length, 25)
    );
    const words = all(
      /\b(?:в|к|до)\s(тринадцать|пятнадцать|шестнадцать|двенадцать|девять|десять|семь|шесть|восемнадцать|двадцать[а-я -]*)\b/i
    ).map(m => ctx(text, m.i, m.s.length, 25));
    add('info', 'Возрасты и годы — сверь с хронологией', years.concat(words));
    if (opts.names)
      for (const n of opts.names) {
        const forms = {};
        (text.match(new RegExp(n.slice(0, Math.max(3, n.length - 2)) + "[а-яёА-ЯЁ']*", 'g')) || []).forEach(
          f => (forms[f] = (forms[f] || 0) + 1)
        );
        if (Object.keys(forms).length > 1)
          add(
            'info',
            `Имя «${n}» в разных формах`,
            Object.entries(forms).map(([f, c]) => `${f} ×${c}`)
          );
      }
    return res;
  }
  function fix(html, kind) {
    if (kind === 'yo') return html.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
    if (kind === 'spaces') return html.replace(/(\S) {2,}(?=\S)/g, '$1 ');
    if (kind === 'dash') return html.replace(/([а-яА-Я»)]) - ([а-яА-Я«(])/g, '$1 — $2');
    return html;
  }
  return { run, fix, plain };
})();

export { Checks };
