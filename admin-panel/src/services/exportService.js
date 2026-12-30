import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { strToU8, zipSync } from 'fflate';

/**
 * Client-side PDF Export
 */
export const exportToPDF = ({ filename, title, subtitle, columns, data }) => {
  try {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    // Premium Header Formatter
    doc.setFont("helvetica", "bold");
    doc.setFontSize(24);
    doc.setTextColor(212, 175, 55); // #D4AF37 Gold
    doc.text("DineXis", pageWidth / 2, 25, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(14);
    doc.setTextColor(102, 102, 102); // #666666
    doc.text(title.toUpperCase(), pageWidth / 2, 35, { align: "center" });

    doc.setFontSize(8);
    doc.setTextColor(153, 153, 153); // #999999
    doc.text(`INTEL SOURCE: STAFF MANAGEMENT | GENERATED: ${new Date().toLocaleString()}`, pageWidth / 2, 42, { align: "center" });

    let startYPos = 48;
    if (subtitle && !subtitle.includes('Date:')) {
      doc.text(subtitle, pageWidth / 2, 47, { align: "center" });
      startYPos = 53;
    }

    // Premium Table Integration
    autoTable(doc, {
      startY: startYPos,
      head: [columns],
      body: data,
      theme: 'grid',
      styles: { 
        font: 'helvetica',
        fontSize: 9, 
        cellPadding: 5,
        textColor: [51, 51, 51], // #333333
        lineColor: [238, 238, 238], // #eeeeee
        lineWidth: 0.5,
      },
      headStyles: { 
        fillColor: [26, 29, 35], // #1A1D23 Charcoal
        textColor: [212, 175, 55], // Gold
        fontStyle: 'bold',
        fontSize: 10,
        halign: 'left'
      },
      alternateRowStyles: { 
        fillColor: [249, 249, 249] // #f9f9f9
      },
      margin: { top: startYPos, left: 15, right: 15 },
      columnStyles: {
        0: { fontStyle: 'bold' } // Emphasize first column (usually Name)
      }
    });

    doc.save(`${filename}.pdf`);
  } catch (error) {
    console.error("PDF Export failed:", error);
    if (window.toast) window.toast.error("Failed to generate PDF. Check console.");
    else alert("Failed to generate PDF: " + error.message);
  }
};

const escapeXml = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const OFFICE = 'http://schemas.openxmlformats.org';

/**
 * An Excel file with one sheet. An .xlsx is a zip of small XML files. Every cell
 * is written as text, so a name that starts with "=" does not become a formula. Up to 26 columns.
 */
export const makeWorkbook = (sheetName, data) => {
  const columns = Object.keys(data[0] || {});
  const row = (cells, n) => `<row r="${n + 1}">${cells.map((cell, i) => `<c r="${String.fromCharCode(65 + i)}${n + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`).join('')}</row>`;
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="${OFFICE}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${OFFICE}/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${OFFICE}/spreadsheetml/2006/main" xmlns:r="${OFFICE}/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${OFFICE}/package/2006/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `${HEAD}<worksheet xmlns="${OFFICE}/spreadsheetml/2006/main"><sheetData>${[columns, ...data.map((item) => columns.map((name) => item[name]))].map(row).join('')}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
};

/**
 * Client-side Excel Export
 */
export const exportToExcel = ({ filename, sheetName, data }) => {
  const url = URL.createObjectURL(new Blob([makeWorkbook(sheetName, data)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  Object.assign(document.createElement('a'), { href: url, download: `${filename}.xlsx` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
