import { Card, Col, Row, Skeleton } from 'antd';
import { formatINRCompact, formatIndianNumber, type KpiDef } from '@tharai/shared';
import type { ReactNode } from 'react';
import { PASTEL } from '../theme';

export interface Tile {
  key: string;
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  color?: string;
  icon?: ReactNode;
  active?: boolean;
  onClick?: () => void;
}

/** Soft pastel KPI cards that wrap responsively */
export function TileGrid({ tiles, loading, min = 160 }: { tiles: Tile[]; loading?: boolean; min?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 12, marginBottom: 16 }}>
      {tiles.map((t) => {
        const p = PASTEL[t.color ?? 'blue'] ?? PASTEL.blue;
        return (
          <Card
            key={t.key}
            size="small"
            hoverable={!!t.onClick}
            onClick={t.onClick}
            style={{ background: p.bg, borderColor: t.active ? p.fg : p.border, boxShadow: t.active ? `0 0 0 1px ${p.fg}` : undefined }}
            styles={{ body: { padding: '10px 14px' } }}
          >
            <div style={{ color: '#595959', fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 6 }}>
              <span>{t.label}</span>
              {t.icon && <span style={{ color: p.fg }}>{t.icon}</span>}
            </div>
            {loading ? <Skeleton.Input active size="small" style={{ marginTop: 6 }} /> : <div style={{ fontSize: 22, fontWeight: 700, color: p.fg, lineHeight: 1.3 }}>{t.value}</div>}
            {t.sub && <div style={{ fontSize: 12, color: '#8c8c8c' }}>{t.sub}</div>}
          </Card>
        );
      })}
    </div>
  );
}

/** KPI tiles driven by a resource definition */
export function KpiTiles({
  defs,
  values,
  loading,
  activeKey,
  onPick,
}: {
  defs: KpiDef[];
  values?: Record<string, number>;
  loading?: boolean;
  activeKey?: string;
  onPick?: (k: KpiDef) => void;
}) {
  if (!defs.length) return null;
  return (
    <TileGrid
      loading={loading}
      tiles={defs.map((k) => ({
        key: k.key,
        label: k.label,
        color: k.color,
        active: activeKey === k.key,
        value: k.format === 'money' ? formatINRCompact(values?.[k.key] ?? 0) : formatIndianNumber(values?.[k.key] ?? 0, k.format === 'litres' ? 1 : 0),
        sub: k.type === 'expiring' ? `within ${k.days ?? 30} days / expired` : undefined,
        onClick: onPick && (k.type === 'expiring' || k.filter || k.where?.isActive !== undefined) ? () => onPick(k) : undefined,
      }))}
    />
  );
}

export { Row, Col };
