const { chromium } = require('D:/Claude Projects/forge/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file:///' + process.argv[2].split(String.fromCharCode(92)).join('/'));
  const r = await p.evaluate(() => { const o = {}; for (const q of document.querySelectorAll('.gpanel .gq')) { q.click();
    const w = [...document.querySelectorAll('.it.gear')].find(x => x.querySelector('.inm').textContent.startsWith('Малый магический жезл'));
    o[q.textContent] = w.querySelector('.gp2').textContent + ' | ' + w.querySelector('.dmv').textContent + ' | ' + w.querySelector('.wtv').textContent + ' | ' + w.querySelector('.gdyn').textContent; }
    const tot = [...document.querySelectorAll('#t13 .it')].filter(x => /Тотем|Камень возвращения|Обучение верховой/.test(x.querySelector('.inm').textContent)).map(x => x.querySelector('.inm').textContent + ' ' + x.querySelector('.ipr').textContent + ' :: ' + x.querySelector('.idesc').textContent);
    return { o, tot, sp: document.querySelector('#tsp').innerText.slice(0, 700), cl: document.querySelector('#t4 p.clinks').innerHTML }; });
  console.log(JSON.stringify(r, null, 1)); await b.close(); })();
