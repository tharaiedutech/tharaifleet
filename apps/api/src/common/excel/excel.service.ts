import { BadRequestException, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  buildResourceSchema,
  formatDate,
  formatDateTime,
  formatVehicleNo,
  importableFields,
  RESOURCES,
  type FieldDef,
  type ResourceDef,
} from '@tharai/shared';
import type { RequestCtx } from '../auth/request-ctx';
import { ResourceService } from '../crud/resource.service';
import { PrismaService } from '../prisma/prisma.service';

/** Indian digit grouping for Excel cells: 30,40,000 */
export const INR_NUMFMT = '[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0';
const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1677FF' } };

export interface ExportColumn {
  key: string;
  label: string;
  type?: FieldDef['type'];
  /** custom value getter */
  value?: (row: any) => unknown;
  options?: { value: string; label: string }[];
}

export interface PreviewRow {
  rowNo: number;
  data: Record<string, any>;
  errors: Record<string, string>;
}

@Injectable()
export class ExcelService {
  constructor(
    private resources: ResourceService,
    private prisma: PrismaService,
  ) {}

  /** Display text for a field value (used by Excel + PDF export) */
  static display(col: ExportColumn, row: any): unknown {
    if (col.value) return col.value(row);
    const v = row[col.key];
    if (v === null || v === undefined) return '';
    switch (col.type) {
      case 'date':
        return formatDate(v);
      case 'datetime':
        return formatDateTime(v);
      case 'bool':
        return col.key === 'isActive' ? (v ? 'Active' : 'Inactive') : v ? 'Yes' : 'No';
      case 'vehicleNo':
        return formatVehicleNo(v);
      case 'select':
        return col.options?.find((o) => o.value === v)?.label ?? v;
      case 'money':
      case 'number':
        return typeof v === 'number' ? v : Number(v);
      default:
        return Array.isArray(v) ? v.join(', ') : v;
    }
  }

  /** Export columns for a resource from its list fields (optionally restricted to `cols`) */
  columnsFor(def: ResourceDef, cols?: string[]): ExportColumn[] {
    const fields = def.fields.filter((f) => f.list && f.type !== 'children' && f.type !== 'password');
    const chosen = cols?.length ? cols.map((c) => fields.find((f) => f.name === c)).filter(Boolean) as FieldDef[] : fields.filter((f) => !f.listHidden);
    return chosen.map((f) => {
      if (f.type === 'ref') {
        const rel = this.resources.relationOf(f);
        const target = RESOURCES[f.ref!.resource];
        const disp = f.ref!.display ?? target.titleField;
        return { key: f.name, label: f.label, value: (r: any) => (disp === 'regNo' ? formatVehicleNo(r[rel]?.[disp]) : r[rel]?.[disp] ?? '') };
      }
      return { key: f.name, label: f.label, type: f.type, options: f.options };
    });
  }

  async toWorkbook(title: string, columns: ExportColumn[], rows: any[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Tharai Fleet';
    const ws = wb.addWorksheet(title.slice(0, 31));
    ws.columns = [{ header: 'S.No', key: '__sno', width: 7 }, ...columns.map((c) => ({ header: c.label, key: c.key, width: Math.max(12, Math.min(40, c.label.length + 4)) }))];
    rows.forEach((r, i) => {
      const obj: any = { __sno: i + 1 };
      for (const c of columns) obj[c.key] = ExcelService.display(c, r);
      ws.addRow(obj);
    });
    columns.forEach((c, i) => {
      if (c.type === 'money') ws.getColumn(i + 2).numFmt = INR_NUMFMT;
    });
    this.styleHeader(ws);
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length + 1 } };
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  private styleHeader(ws: ExcelJS.Worksheet) {
    const h = ws.getRow(1);
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h.fill = HEADER_FILL;
    h.alignment = { vertical: 'middle', wrapText: true };
    h.height = 22;
  }

  // ───────────────────────── bulk upload ─────────────────────────

  async template(def: ResourceDef, ctx: RequestCtx): Promise<Buffer> {
    const fields = importableFields(def);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(def.labelPlural.slice(0, 31));
    ws.columns = fields.map((f) => ({ header: f.label + (f.required ? ' *' : ''), key: f.name, width: Math.max(14, f.label.length + 4) }));
    this.styleHeader(ws);
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    // Lists sheet: allowed values for select/ref/master fields + dropdown validation
    const lists = wb.addWorksheet('Allowed Values');
    let col = 1;
    for (const [i, f] of fields.entries()) {
      const values = await this.allowedValues(f, ctx);
      if (!values) continue;
      lists.getCell(1, col).value = f.label;
      lists.getCell(1, col).font = { bold: true };
      values.forEach((v, j) => (lists.getCell(j + 2, col).value = v));
      lists.getColumn(col).width = Math.max(16, f.label.length + 2);
      if (values.length) {
        const letter = lists.getColumn(col).letter;
        for (let r = 2; r <= 500; r++) {
          ws.getCell(r, i + 1).dataValidation = {
            type: 'list',
            allowBlank: !f.required,
            formulae: [`'Allowed Values'!$${letter}$2:$${letter}$${values.length + 1}`],
          };
        }
      }
      col++;
    }

    const help = wb.addWorksheet('Instructions');
    help.addRow(['How to fill this template']).font = { bold: true, size: 13 };
    help.addRow(['• Columns marked * are mandatory.']);
    help.addRow(['• Dates: DD-MM-YYYY (e.g. 04-12-2026).']);
    help.addRow(['• Yes/No columns: Y or N.']);
    help.addRow(['• Vehicle numbers: TN 87 J 4497 (spaces optional).']);
    help.addRow(['• Dropdown columns must use a value from the "Allowed Values" sheet.']);
    help.getColumn(1).width = 80;
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  private async allowedValues(f: FieldDef, ctx: RequestCtx): Promise<string[] | null> {
    if (f.type === 'bool') return ['Y', 'N'];
    if (f.type === 'select' && f.options?.length) return f.options.map((o) => o.label);
    if (f.type === 'select' && f.master) {
      const rows = await this.prisma.masterValue.findMany({
        where: { companyId: ctx.companyId, group: f.master, isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }],
      });
      return rows.map((r) => r.value);
    }
    if (f.type === 'ref' && f.ref) {
      const opts = await this.resources.lookup(f.ref.resource, ctx, { limit: '1000' });
      return opts.map((o: any) => o.label);
    }
    return null;
  }

  /** Parse an uploaded template → per-row validation preview (nothing saved) */
  async preview(def: ResourceDef, ctx: RequestCtx, buffer: Buffer): Promise<{ rows: PreviewRow[]; valid: number; invalid: number }> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as any);
    } catch {
      throw new BadRequestException('Could not read the file. Upload the .xlsx template.');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw new BadRequestException('The workbook is empty');
    const fields = importableFields(def);
    const byLabel = new Map(fields.map((f) => [f.label.toLowerCase(), f]));
    const headerMap: (FieldDef | undefined)[] = [];
    ws.getRow(1).eachCell((cell, colNo) => {
      const label = String(cell.value ?? '').replace(/\*/g, '').trim().toLowerCase();
      headerMap[colNo] = byLabel.get(label) ?? fields.find((f) => f.name.toLowerCase() === label);
    });
    if (!headerMap.some(Boolean)) throw new BadRequestException('No recognised column headers. Download the template and use it.');

    // ref resolvers: label / extra / id → id
    const resolvers = new Map<string, Map<string, string>>();
    for (const f of fields.filter((x) => x.type === 'ref' && x.ref)) {
      const opts = await this.resources.lookup(f.ref!.resource, ctx, { limit: '10000', all: '1' });
      const m = new Map<string, string>();
      for (const o of opts as any[]) {
        m.set(String(o.label).toLowerCase().replace(/\s+/g, ''), o.value);
        if (o.extra) m.set(String(o.extra).toLowerCase().replace(/\s+/g, ''), o.value);
        m.set(o.value, o.value);
      }
      resolvers.set(f.name, m);
    }

    const schema = buildResourceSchema(def, false);
    const out: PreviewRow[] = [];
    ws.eachRow((row, rowNo) => {
      if (rowNo === 1) return;
      const data: Record<string, any> = {};
      const errors: Record<string, string> = {};
      let any = false;
      headerMap.forEach((f, colNo) => {
        if (!f) return;
        let v: any = row.getCell(colNo).value;
        if (v && typeof v === 'object' && 'text' in v) v = (v as any).text; // hyperlink / rich text
        if (v && typeof v === 'object' && 'result' in v) v = (v as any).result; // formula
        if (v === null || v === undefined || v === '') return;
        any = true;
        if (f.type === 'ref') {
          const id = resolvers.get(f.name)?.get(String(v).toLowerCase().replace(/\s+/g, ''));
          if (!id) errors[f.name] = `${f.label}: "${v}" not found`;
          data[f.name] = id ?? null;
        } else if (f.type === 'phone' || f.type === 'text') data[f.name] = String(v);
        else data[f.name] = v;
      });
      if (!any) return;
      const r = schema.safeParse(data);
      if (!r.success) for (const i of r.error.issues) errors[i.path.join('.')] ??= i.message;
      out.push({ rowNo, data: r.success ? r.data : data, errors });
    });
    const invalid = out.filter((r) => Object.keys(r.errors).length).length;
    return { rows: out, valid: out.length - invalid, invalid };
  }

  /** Save previewed rows one by one; returns per-row outcome */
  async commit(def: ResourceDef, ctx: RequestCtx, rows: { rowNo: number; data: any }[]) {
    const results: { rowNo: number; ok: boolean; id?: string; error?: string }[] = [];
    for (const r of rows) {
      try {
        const saved: any = await this.resources.create(def.key, ctx, r.data);
        results.push({ rowNo: r.rowNo, ok: true, id: saved.id });
      } catch (e: any) {
        results.push({ rowNo: r.rowNo, ok: false, error: e?.response?.message ?? e.message });
      }
    }
    return { created: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  }
}
