import type { CSSProperties } from 'react';

/**
 * Tharai Travelss branding (logo from tharaitravels.com).
 * The source logo is 423×80: tree emblem on the left (~78 px wide), "THARAI TRAVELS" text on the right.
 */
const LOGO = '/tharai-logo.png';
const RATIO = 423 / 80;
const EMBLEM_W = 78 / 80; // emblem width as a fraction of the logo height

/** Full logo on a white badge, for dark backgrounds (or bare on light ones) */
export function BrandLogo({ height = 36, badge = true, style }: { height?: number; badge?: boolean; style?: CSSProperties }) {
  const img = <img src={LOGO} alt="Tharai Travels" height={height} width={Math.round(height * RATIO)} style={{ display: 'block' }} />;
  if (!badge) return img;
  return (
    <span style={{ display: 'inline-flex', background: '#fff', borderRadius: 12, padding: `${Math.round(height * 0.18)}px ${Math.round(height * 0.32)}px`, boxShadow: '0 6px 18px -8px rgba(0,0,0,.45)', ...style }}>
      {img}
    </span>
  );
}

/** Just the tree emblem, cropped from the logo, on a white rounded square */
export function BrandMark({ size = 36, style }: { size?: number; style?: CSSProperties }) {
  const h = Math.round(size * 0.86);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size, flex: 'none', background: '#fff', borderRadius: Math.round(size * 0.26), overflow: 'hidden', ...style }}>
      <span style={{ width: Math.round(h * EMBLEM_W), height: h, overflow: 'hidden', display: 'block' }}>
        <img src={LOGO} alt="Tharai Travels" height={h} width={Math.round(h * RATIO)} style={{ display: 'block', maxWidth: 'none' }} />
      </span>
    </span>
  );
}
