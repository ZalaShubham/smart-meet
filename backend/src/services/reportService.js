const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

async function buildSpreadsheetReport({ title, columns, rows, format = 'xlsx', filenameBase = 'report' }) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(title.slice(0, 31));

  sheet.columns = columns;
  sheet.getRow(1).font = { bold: true };
  rows.forEach((row) => sheet.addRow(row));

  if (format === 'csv') {
    const buf = await workbook.csv.writeBuffer();
    return {
      buffer: Buffer.from(buf),
      contentType: 'text/csv; charset=utf-8',
      filename: `${filenameBase}.csv`,
    };
  }

  const buf = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buf),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename: `${filenameBase}.xlsx`,
  };
}

function buildPdfReport({ title, subtitle = '', headers = [], rows = [], filenameBase = 'report' }) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => {
      resolve({
        buffer: Buffer.concat(chunks),
        contentType: 'application/pdf',
        filename: `${filenameBase}.pdf`,
      });
    });

    doc.fontSize(18).fillColor('#4f46e5').text('SmartMeet', { continued: true });
    doc.fillColor('#0f172a').text(` — ${title}`);
    if (subtitle) {
      doc.moveDown(0.3).fontSize(10).fillColor('#475569').text(subtitle);
    }
    doc.moveDown(0.5).fontSize(9).fillColor('#64748b').text(`Generated: ${new Date().toISOString()}`);
    doc.moveDown(1);

    if (headers.length > 0) {
      doc.fontSize(10).fillColor('#0f172a').text(headers.join('  |  '));
      doc.moveTo(40, doc.y + 3).lineTo(555, doc.y + 3).stroke('#cbd5e1');
      doc.moveDown(0.6);
    }

    if (rows.length === 0) {
      doc.fontSize(10).fillColor('#64748b').text('No records found for the selected filters.');
    } else {
      rows.forEach((row, index) => {
        if (doc.y > 760) {
          doc.addPage();
        }
        doc
          .fontSize(9)
          .fillColor('#1e293b')
          .text(`${index + 1}. ${row.map((cell) => String(cell ?? '')).join('  |  ')}`);
        doc.moveDown(0.25);
      });
    }

    doc.end();
  });
}

module.exports = {
  buildSpreadsheetReport,
  buildPdfReport,
};
