import Taro from '@tarojs/taro';
import { type FundEstimate } from '@/types/fund';

export interface EstimateSnapshot {
  time: string;   // HH:mm
  nav: number;    // 估算净值
  rate: number;   // 估算涨跌幅（%）
}

interface DaySnapshots {
  date: string;   // YYYY-MM-DD
  snapshots: EstimateSnapshot[];
}

const STORAGE_KEY = 'fund_estimate_history_v1';
const MAX_DAYS = 3;
const MAX_POINTS = 240;

const pad2 = (n: number) => String(n).padStart(2, '0');

const getDateStr = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const getTimeStr = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

const readAll = (): Record<string, DaySnapshots[]> => {
  try {
    const text = Taro.getStorageSync(STORAGE_KEY);
    const raw = typeof text === 'string' ? JSON.parse(text || '{}') : text;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
};

const writeAll = (data: Record<string, DaySnapshots[]>): void => {
  try {
    Taro.setStorageSync(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
};

/** 记录一次盘中估值快照（仅记录未更新为实际净值的数据） */
export const recordEstimateSnapshot = (fund: FundEstimate, now = new Date()): void => {
  if (!fund || !fund.code || fund.isUpdated) return;
  const nav = parseFloat(fund.gsz);
  if (!(nav > 0)) return;

  const today = getDateStr(now);
  // gztime 带有日期时，只记录当天的估值，避免把上一交易日估值记到今天
  if (fund.gztime && fund.gztime.length >= 10 && fund.gztime.slice(0, 10) !== today) {
    return;
  }

  const time = getTimeStr(now);
  const rate = Number.isFinite(fund.gszzlNum) ? fund.gszzlNum : 0;
  const all = readAll();
  const days = all[fund.code] ? [...all[fund.code]] : [];
  let day = days.find((d) => d.date === today);
  if (!day) {
    day = { date: today, snapshots: [] };
    days.push(day);
  }
  const snapshots = day.snapshots;
  const last = snapshots[snapshots.length - 1];
  if (last && last.time === time) {
    const nextNav = Math.round(nav * 10000) / 10000;
    const nextRate = Math.round(rate * 100) / 100;
    if (last.nav === nextNav && last.rate === nextRate) return;
    last.nav = nextNav;
    last.rate = nextRate;
  } else {
    snapshots.push({ time, nav: Math.round(nav * 10000) / 10000, rate: Math.round(rate * 100) / 100 });
    if (snapshots.length > MAX_POINTS) {
      snapshots.splice(0, snapshots.length - MAX_POINTS);
    }
  }
  all[fund.code] = days.slice(-MAX_DAYS);
  writeAll(all);
};

/** 获取某个基金今天已记录的估值快照 */
export const getTodayEstimateSnapshots = (code: string, now = new Date()): EstimateSnapshot[] => {
  if (!code) return [];
  const today = getDateStr(now);
  const days = readAll()[code] || [];
  const day = days.find((d) => d.date === today);
  return day ? day.snapshots.slice() : [];
};
