import type { ThemeConfig } from 'antd';

export const theme: ThemeConfig = {
  token: {
    colorPrimary: '#1677ff',
    borderRadius: 8,
    fontFamily: "'Inter', 'Segoe UI', Roboto, 'Noto Sans Tamil', system-ui, sans-serif",
    colorBgLayout: '#f4f7fb',
  },
  components: {
    Layout: { siderBg: '#0b1f3a', headerBg: '#ffffff', headerPadding: '0 16px', headerHeight: 56 },
    Menu: { darkItemBg: '#0b1f3a', darkSubMenuItemBg: '#08182e', darkItemSelectedBg: '#1677ff' },
    Table: { headerBg: '#f0f5ff', headerColor: '#1d2b4f', cellPaddingBlockSM: 6 },
  },
};

/** Soft pastel backgrounds for KPI tiles */
export const PASTEL: Record<string, { bg: string; fg: string; border: string }> = {
  blue: { bg: '#e6f4ff', fg: '#0958d9', border: '#bae0ff' },
  green: { bg: '#f0fbe8', fg: '#389e0d', border: '#d9f7be' },
  orange: { bg: '#fff4e6', fg: '#d46b08', border: '#ffe7ba' },
  red: { bg: '#fff1f0', fg: '#cf1322', border: '#ffccc7' },
  purple: { bg: '#f6f0ff', fg: '#722ed1', border: '#efdbff' },
  cyan: { bg: '#e6fffb', fg: '#08979c', border: '#b5f5ec' },
  gold: { bg: '#fffbe6', fg: '#d48806', border: '#fff1b8' },
  magenta: { bg: '#fff0f6', fg: '#c41d7f', border: '#ffd6e7' },
};
