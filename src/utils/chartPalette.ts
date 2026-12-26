export type ResolvedTheme = 'light' | 'dark';

export interface ChartPalette {
  rise: string;
  fall: string;
  rise25: string;
  fall25: string;
  rise02: string;
  fall02: string;
  rise18: string;
  fall18: string;
  rise40: string;
  fall40: string;
  axis: string;
  timeAxis: string;
  grid: string;
  baseline: string;
  avg: string;
  labelBg: string;
  primary: string;
}

const LIGHT_PALETTE: ChartPalette = {
  rise: '#ef5350',
  fall: '#2fa36b',
  rise25: 'rgba(239,83,80,0.25)',
  fall25: 'rgba(47,163,107,0.25)',
  rise02: 'rgba(239,83,80,0.02)',
  fall02: 'rgba(47,163,107,0.02)',
  rise18: 'rgba(239,83,80,0.18)',
  fall18: 'rgba(47,163,107,0.18)',
  rise40: 'rgba(239,83,80,0.4)',
  fall40: 'rgba(47,163,107,0.4)',
  axis: '#a89284',
  timeAxis: '#d4c3b6',
  grid: 'rgba(122,82,54,0.07)',
  baseline: '#e0cec0',
  avg: '#f59e0b',
  labelBg: 'rgba(255,255,255,0.9)',
  primary: '#f97316',
};

const DARK_PALETTE: ChartPalette = {
  rise: '#ff6b6b',
  fall: '#3cc98a',
  rise25: 'rgba(255,107,107,0.25)',
  fall25: 'rgba(60,201,138,0.25)',
  rise02: 'rgba(255,107,107,0.02)',
  fall02: 'rgba(60,201,138,0.02)',
  rise18: 'rgba(255,107,107,0.18)',
  fall18: 'rgba(60,201,138,0.18)',
  rise40: 'rgba(255,107,107,0.4)',
  fall40: 'rgba(60,201,138,0.4)',
  axis: '#9c887a',
  timeAxis: '#6b5a4f',
  grid: 'rgba(255,255,255,0.08)',
  baseline: '#4a3b32',
  avg: '#ffb020',
  labelBg: 'rgba(42,33,28,0.92)',
  primary: '#ff9a4d',
};

export const getChartPalette = (theme: ResolvedTheme): ChartPalette =>
  theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
