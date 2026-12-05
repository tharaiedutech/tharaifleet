import { DownloadOutlined, PrinterOutlined } from '@ant-design/icons';
import { Button, Empty, Input, Popover, Space, Spin, Tag, Tooltip, Typography } from 'antd';
import { useMemo, useState, type ReactNode } from 'react';
import { NO_ENTRY, todayIST, type StatusCode } from '@tharai/shared';

export interface GridDay {
  date: string;
  label: string; // "01 TUE"
  weekday: number;
}
export interface GridRow {
  id: string;
  name: string;
  sub?: string;
  cells: Record<string, { code?: string; remarks?: string | null; [k: string]: any }>;
  [k: string]: any;
}
export interface SummaryCol {
  key: string;
  label: string;
  value: (row: GridRow) => ReactNode;
  /** numeric value for CSV export */
  raw?: (row: GridRow) => string | number;
}

export interface MonthlyGridProps {
  title?: string;
  days: GridDay[];
  rows: GridRow[];
  codes: StatusCode[];
  loading?: boolean;
  rowHeader?: string;
  summary?: SummaryCol[];
  /** enable click-to-edit */
  onSet?: (row: GridRow, date: string, code: string | null) => Promise<void> | void;
  /** header click on a day → mark all rows */
  onMarkDay?: (date: string, code: string) => Promise<void> | void;
  /** custom cell tooltip */
  cellTip?: (row: GridRow, date: string) => ReactNode;
  /** text inside cell; default = code.short */
  cellText?: (row: GridRow, date: string, code: StatusCode) => ReactNode;
  toolbar?: ReactNode;
  exportName?: string;
}

const CELL_W = 34;

/** Rows × days 1..31 colour-coded grid with legend, editable cells, summary columns, print & CSV export */
export function MonthlyGrid(p: MonthlyGridProps) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const today = todayIST();
  const byCode = useMemo(() => new Map(p.codes.map((c) => [c.code, c])), [p.codes]);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return n ? p.rows.filter((r) => `${r.name} ${r.sub ?? ''}`.toLowerCase().includes(n)) : p.rows;
  }, [p.rows, q]);

  const exportCsv = () => {
    const head = [p.rowHeader ?? 'Name', 'Details', ...p.days.map((d) => d.label), ...(p.summary ?? []).map((s) => s.label)];
    const lines = rows.map((r) => [
      r.name,
      r.sub ?? '',
      ...p.days.map((d) => byCode.get(r.cells[d.date]?.code ?? '')?.short ?? ''),
      ...(p.summary ?? []).map((s) => (s.raw ? s.raw(r) : String(s.value(r) ?? ''))),
    ]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `${p.exportName ?? 'grid'}.csv`;
    a.click();
  };

  const cellPicker = (row: GridRow, date: string, current?: string) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxWidth: 260 }}>
      {p.codes.map((c) => (
        <Button
          key={c.code}
          size="small"
          style={{ background: c.color, color: c.text ?? '#262626', borderColor: current === c.code ? '#1677ff' : c.color, fontWeight: current === c.code ? 700 : 400 }}
          onClick={async () => {
            setBusy(`${row.id}:${date}`);
            await p.onSet?.(row, date, c.code);
            setBusy(null);
          }}
        >
          {c.label}
        </Button>
      ))}
      {current && (
        <Button
          size="small"
          danger
          onClick={async () => {
            setBusy(`${row.id}:${date}`);
            await p.onSet?.(row, date, null);
            setBusy(null);
          }}
        >
          Clear (No Entry)
        </Button>
      )}
    </div>
  );

  return (
    <div className="tf-grid">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }} className="no-print">
        {p.toolbar}
        <Input.Search allowClear placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
        <div style={{ flex: 1 }} />
        <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
          Print
        </Button>
        <Button icon={<DownloadOutlined />} onClick={exportCsv}>
          Export
        </Button>
      </div>

      {/* Color Codes legend */}
      <Space size={[4, 4]} wrap style={{ marginBottom: 8 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Color Codes:
        </Typography.Text>
        {[...p.codes, NO_ENTRY].map((c) => (
          <Tag key={c.code || 'none'} style={{ background: c.color, color: c.text ?? '#262626', borderColor: '#d9d9d9', marginInlineEnd: 0 }}>
            {c.short ? `${c.short} · ` : ''}
            {c.label}
          </Tag>
        ))}
      </Space>

      <Spin spinning={!!p.loading}>
        {rows.length === 0 && !p.loading ? (
          <Empty style={{ padding: 40, background: '#fff' }} />
        ) : (
          <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 260px)', background: '#fff', border: '1px solid #f0f0f0', borderRadius: 8 }}>
            <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 12, width: 'max-content' }}>
              <thead>
                <tr>
                  <th style={{ ...th, left: 0, zIndex: 3, minWidth: 44 }}>S.No</th>
                  <th style={{ ...th, left: 44, zIndex: 3, minWidth: 180, textAlign: 'left' }}>{p.rowHeader ?? 'Name'}</th>
                  {p.days.map((d) => {
                    const head = (
                      <div style={{ lineHeight: 1.1, color: d.weekday === 0 ? '#cf1322' : undefined }}>
                        <div style={{ fontWeight: 700 }}>{d.label.slice(0, 2)}</div>
                        <div style={{ fontSize: 9 }}>{d.label.slice(3)}</div>
                      </div>
                    );
                    return (
                      <th key={d.date} style={{ ...th, minWidth: CELL_W, background: d.date === today ? '#bae0ff' : th.background }}>
                        {p.onMarkDay ? (
                          <Popover
                            trigger="click"
                            title={`Mark all blank cells on ${d.label}`}
                            content={
                              <Space wrap style={{ maxWidth: 260 }}>
                                {p.codes.map((c) => (
                                  <Button key={c.code} size="small" style={{ background: c.color, color: c.text }} onClick={() => p.onMarkDay!(d.date, c.code)}>
                                    {c.label}
                                  </Button>
                                ))}
                              </Space>
                            }
                          >
                            <a>{head}</a>
                          </Popover>
                        ) : (
                          head
                        )}
                      </th>
                    );
                  })}
                  {(p.summary ?? []).map((s) => (
                    <th key={s.key} style={{ ...th, minWidth: 70, background: '#f6ffed' }}>
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id}>
                    <td style={{ ...td, ...stickyCol, left: 0, textAlign: 'center' }}>{i + 1}</td>
                    <td style={{ ...td, ...stickyCol, left: 44, minWidth: 180 }}>
                      <div style={{ fontWeight: 600 }}>{r.name}</div>
                      {r.sub && <div style={{ color: '#8c8c8c', fontSize: 11 }}>{r.sub}</div>}
                    </td>
                    {p.days.map((d) => {
                      const cell = r.cells[d.date];
                      const c = byCode.get(cell?.code ?? '') ?? NO_ENTRY;
                      const future = d.date > today;
                      const inner = (
                        <div
                          style={{
                            background: future && !cell ? '#fff' : c.color,
                            color: c.text ?? '#262626',
                            height: 26,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 600,
                            cursor: p.onSet ? 'pointer' : 'default',
                            opacity: busy === `${r.id}:${d.date}` ? 0.4 : 1,
                            outline: d.date === today ? '1px solid #1677ff' : undefined,
                          }}
                        >
                          {p.cellText ? p.cellText(r, d.date, c) : c.short}
                        </div>
                      );
                      const tip = p.cellTip?.(r, d.date) ?? (cell?.remarks ? `${c.label}: ${cell.remarks}` : c.label);
                      return (
                        <td key={d.date} style={{ ...td, padding: 1 }}>
                          {p.onSet ? (
                            <Popover trigger="click" title={`${r.name} · ${d.label}`} content={cellPicker(r, d.date, cell?.code)}>
                              <Tooltip title={tip} mouseEnterDelay={0.4}>
                                {inner}
                              </Tooltip>
                            </Popover>
                          ) : (
                            <Tooltip title={tip}>{inner}</Tooltip>
                          )}
                        </td>
                      );
                    })}
                    {(p.summary ?? []).map((s) => (
                      <td key={s.key} style={{ ...td, textAlign: 'center', fontWeight: 600, background: '#fcfffa' }}>
                        {s.value(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Spin>
    </div>
  );
}

const th: React.CSSProperties = { position: 'sticky', top: 0, zIndex: 2, background: '#f0f5ff', padding: '4px 2px', borderBottom: '1px solid #d9d9d9', borderRight: '1px solid #f0f0f0', textAlign: 'center', fontWeight: 600 };
const td: React.CSSProperties = { borderBottom: '1px solid #f0f0f0', borderRight: '1px solid #f5f5f5', padding: '2px 6px' };
const stickyCol: React.CSSProperties = { position: 'sticky', background: '#fff', zIndex: 1 };
