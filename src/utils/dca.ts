import { type FundHistoryNav } from '@/types/fund';

export interface DcaRecord {
  date: string;      // 实际买入日期（交易日）
  amount: number;    // 买入金额（元）
  nav: number;       // 买入净值
  shares: number;    // 买入份额
}

export interface DcaResult {
  records: DcaRecord[];
  totalInvested: number;   // 累计投入
  totalShares: number;     // 累计份额
  finalNav: number;        // 最新净值
  finalDate: string;       // 最新净值日期
  marketValue: number;     // 期末市值
  profit: number;          // 累计收益
  returnRate: number;      // 累计收益率 %
  annualized: number;      // 年化收益率 %（XIRR）
  maxDrawdown: number;     // 最大回撤 %（负值）
}

const pad2 = (n: number) => String(n).padStart(2, '0');

const toDateStr = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const parseDateStr = (s: string): Date | null => {
  if (!s) return null;
  const parts = s.split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
};

const dayDiff = (a: Date, b: Date): number =>
  Math.round((a.getTime() - b.getTime()) / 86400000);

/** 使用 XIRR（资金加权年化）求解定投年化收益率 % */
const calcAnnualized = (
  records: DcaRecord[],
  finalDate: Date,
  marketValue: number
): number => {
  const flows: Array<{ date: Date; amount: number }> = [];
  records.forEach((r) => {
    const d = parseDateStr(r.date);
    if (d) flows.push({ date: d, amount: -r.amount });
  });
  flows.push({ date: finalDate, amount: marketValue });
  if (flows.length < 2) return 0;

  const first = flows[0].date;
  const npv = (rate: number) =>
    flows.reduce((acc, f) => {
      const years = (f.date.getTime() - first.getTime()) / (365 * 86400000);
      return acc + f.amount / Math.pow(1 + rate, years);
    }, 0);

  let low = -0.9999;
  let high = 10;
  let fLow = npv(low);
  let fHigh = npv(high);

  if (!isFinite(fLow) || !isFinite(fHigh) || fLow * fHigh > 0) {
    // 无法二分求解时退回简单年化
    const totalDays = (finalDate.getTime() - first.getTime()) / 86400000;
    const totalInvested = records.reduce((acc, r) => acc + r.amount, 0);
    if (totalDays <= 0 || totalInvested <= 0) return 0;
    return (Math.pow(marketValue / totalInvested, 365 / totalDays) - 1) * 100;
  }

  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-6) return mid * 100;
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return ((low + high) / 2) * 100;
};

/**
 * 按月定投回测
 * @param history 历史净值（任意顺序，内部按日期升序）
 * @param amount 每期定投金额（元）
 * @param day 每月定投日（1~28，非交易日顺延到下一个交易日）
 * @param months 回测时长（月）
 */
export const simulateDca = (
  history: FundHistoryNav[],
  amount: number,
  day: number,
  months: number
): DcaResult | null => {
  const points = [...history]
    .filter((h) => h.date && h.nav > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (points.length < 2 || !(amount > 0) || !(months > 0)) return null;

  const latest = points[points.length - 1];
  const latestDate = parseDateStr(latest.date);
  if (!latestDate) return null;
  const clampedDay = Math.min(Math.max(Math.round(day), 1), 28);

  const records: DcaRecord[] = [];
  const usedDates = new Set<string>();

  for (let i = months - 1; i >= 0; i -= 1) {
    const target = new Date(
      latestDate.getFullYear(),
      latestDate.getMonth() - i,
      clampedDay
    );
    if (target.getTime() > latestDate.getTime()) continue;
    const targetStr = toDateStr(target);

    // 找到定投日当天或之后的第一个交易日
    const hit = points.find((p) => p.date >= targetStr);
    if (!hit) continue;
    const hitDate = parseDateStr(hit.date);
    if (!hitDate) continue;
    // 超出假期顺延范围（说明该月没有可用数据），跳过
    if (dayDiff(hitDate, target) > 10) continue;
    if (usedDates.has(hit.date)) continue;

    usedDates.add(hit.date);
    records.push({
      date: hit.date,
      amount,
      nav: hit.nav,
      shares: amount / hit.nav,
    });
  }

  if (records.length === 0) return null;

  const totalShares = records.reduce((acc, r) => acc + r.shares, 0);
  const totalInvested = records.reduce((acc, r) => acc + r.amount, 0);
  const marketValue = totalShares * latest.nav;
  const profit = marketValue - totalInvested;
  const returnRate = totalInvested > 0 ? (profit / totalInvested) * 100 : 0;
  const annualized = calcAnnualized(records, latestDate, marketValue);

  // 最大回撤：按每日净值计算定投组合市值曲线
  let maxDrawdown = 0;
  let peak = 0;
  let shares = 0;
  let recordIdx = 0;
  points.forEach((p) => {
    while (recordIdx < records.length && records[recordIdx].date <= p.date) {
      shares += records[recordIdx].shares;
      recordIdx += 1;
    }
    if (shares <= 0) return;
    const value = shares * p.nav;
    if (value > peak) peak = value;
    if (peak > 0) {
      const dd = ((value - peak) / peak) * 100;
      if (dd < maxDrawdown) maxDrawdown = dd;
    }
  });

  return {
    records,
    totalInvested,
    totalShares,
    finalNav: latest.nav,
    finalDate: latest.date,
    marketValue,
    profit,
    returnRate,
    annualized,
    maxDrawdown,
  };
};
