import { Injectable } from '@nestjs/common';
import { formatDateTime, formatIndianNumber, APP_NAME, APP_VENDOR } from '@tharai/shared';
import type { TDocumentDefinitions, Content } from 'pdfmake/interfaces';
import { ExcelService, type ExportColumn } from '../excel/excel.service';

// pdfmake server-side printer with the bundled Roboto font (vfs)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PdfPrinter = require('pdfmake');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const vfsModule = require('pdfmake/build/vfs_fonts');
const vfs: Record<string, string> = vfsModule.pdfMake?.vfs ?? vfsModule.vfs ?? vfsModule;
const font = (name: string) => Buffer.from(vfs[name], 'base64');
const printer = new PdfPrinter({
  Roboto: {
    normal: font('Roboto-Regular.ttf'),
    bold: font('Roboto-Medium.ttf'),
    italics: font('Roboto-Italic.ttf'),
    bolditalics: font('Roboto-MediumItalic.ttf'),
  },
});

@Injectable()
export class PdfService {
  render(doc: TDocumentDefinitions): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const pdf = printer.createPdfKitDocument(doc);
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);
      pdf.end();
    });
  }

  /** Landscape table export with company header + IST timestamp. (Bundled font has no ₹ glyph → "Rs.") */
  async table(title: string, companyName: string, columns: ExportColumn[], rows: any[], subtitle?: string): Promise<Buffer> {
    const header = ['S.No', ...columns.map((c) => c.label)];
    const body: any[][] = [
      header.map((h) => ({ text: h, bold: true, color: '#ffffff', fillColor: '#1677ff' })),
      ...rows.map((r, i) => [
        String(i + 1),
        ...columns.map((c) => {
          const v = ExcelService.display(c, r);
          if (c.type === 'money') return { text: v === '' ? '' : 'Rs. ' + formatIndianNumber(v as number, 2), alignment: 'right' };
          if (c.type === 'number') return { text: v === '' ? '' : formatIndianNumber(v as number, 2).replace(/\.00$/, ''), alignment: 'right' };
          return String(v ?? '');
        }),
      ]),
    ];
    const content: Content[] = [
      { text: companyName, style: 'company' },
      { text: title, style: 'title' },
      { text: `${subtitle ? subtitle + '  ·  ' : ''}Generated ${formatDateTime(new Date())} IST  ·  ${rows.length} records`, style: 'meta' },
      {
        table: { headerRows: 1, body, widths: header.map((_, i) => (i === 0 ? 22 : '*')) },
        layout: { fillColor: (row: number) => (row > 0 && row % 2 === 0 ? '#f5f9ff' : null), hLineColor: () => '#d9d9d9', vLineColor: () => '#d9d9d9' },
      },
    ];
    return this.render({
      pageSize: 'A4',
      pageOrientation: columns.length > 6 ? 'landscape' : 'portrait',
      pageMargins: [20, 24, 20, 28],
      defaultStyle: { fontSize: columns.length > 12 ? 6 : 7.5 },
      styles: {
        company: { fontSize: 9, color: '#595959' },
        title: { fontSize: 14, bold: true, color: '#1677ff', margin: [0, 2, 0, 2] },
        meta: { fontSize: 7, color: '#8c8c8c', margin: [0, 0, 0, 8] },
      },
      footer: (page: number, pages: number) => ({
        columns: [
          { text: `${APP_NAME} · ${APP_VENDOR}`, fontSize: 7, color: '#8c8c8c', margin: [20, 0, 0, 0] },
          { text: `Page ${page} of ${pages}`, alignment: 'right', fontSize: 7, color: '#8c8c8c', margin: [0, 0, 20, 0] },
        ],
      }),
      content,
    });
  }
}
