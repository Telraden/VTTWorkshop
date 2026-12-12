// Заполняемые поля в PDF: поверх готового PDF кладем AcroForm-поля по координатам из листа
// VTT Workshop © Sardor Isakhodjaev
const { PDFDocument, rgb } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const fs = require('fs');
const path = require('path');

// fields: [{page, kind:'t'|'m'|'c', name, value, x, y, w, h, fs}] — координаты в pt от левого верхнего угла страницы
async function addFields(pdfBytes, fields, fontPath) {
  const doc = await PDFDocument.load(pdfBytes);
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fs.readFileSync(fontPath || path.join(__dirname, 'fonts', 'DejaVuSans.ttf')), { subset: false });
  const form = doc.getForm();
  const pages = doc.getPages();
  const used = new Set();
  for (const f of fields) {
    const pg = pages[f.page];
    if (!pg) continue;
    const H = pg.getHeight();
    let name = String(f.name || 'f').replace(/[.\s]+/g, '_');
    let n = name,
      i = 2;
    while (used.has(n)) n = name + '_' + i++;
    used.add(n);
    const rect = {
      x: f.x,
      y: H - f.y - f.h,
      width: Math.max(4, f.w),
      height: Math.max(4, f.h),
      borderWidth: 0,
      backgroundColor: undefined,
    };
    if (f.kind === 'c') {
      const cb = form.createCheckBox(n);
      cb.addToPage(pg, { ...rect, borderWidth: 0 });
      if (f.value) cb.check();
    } else {
      const tf = form.createTextField(n);
      if (f.kind === 'm') tf.enableMultiline();
      tf.disableRichFormatting && tf.disableRichFormatting();
      tf.addToPage(pg, { ...rect, font, textColor: rgb(0.08, 0.08, 0.1) });
      if (f.value) tf.setText(String(f.value));
      tf.setFontSize(f.kind === 'm' ? Math.min(f.fs || 9, 10) : Math.max(6, Math.min(f.fs || 10, Math.round(f.h * 0.62))));
      if (f.align === 'center') tf.setAlignment(1);
    }
  }
  form.updateFieldAppearances(font);
  return await doc.save();
}
module.exports = { addFields };
