import { type FundEstimate } from '@/types/fund';
import { type HoldingItem } from '@/utils/storage';

export interface HoldingMetrics {
  currentNav: number;
  costNav: number;
  shares: number;
  costAmount: number;
  marketValue: number;
  totalProfit: number;
  totalProfitRate: number;
  todayProfit: number;
  todayRate: number;
}

/** 获取基金当前展示净值（优先估算净值/已更新净值） */
export const getFundCurrentNav = (fund: FundEstimate): number => {
  const gsz = parseFloat(fund.gsz);
  if (!isNaN(gsz) && gsz > 0) return gsz;
  if (fund.netValue > 0) return fund.netValue;
  const dwjz = parseFloat(fund.dwjz);
  return !isNaN(dwjz) && dwjz > 0 ? dwjz : 0;
};

/** 获取基金当日涨跌幅（百分比） */
export const getFundChangeRate = (fund: FundEstimate): number => {
  const gsz = parseFloat(fund.gsz);
  if (!isNaN(gsz) && gsz > 0) return fund.gszzlNum || 0;
  return fund.navChgRt || fund.gszzlNum || 0;
};

/** 计算持仓收益指标 */
export const calcHoldingMetrics = (
  fund: FundEstimate,
  holding: HoldingItem
): HoldingMetrics | null => {
  const currentNav = getFundCurrentNav(fund);
  if (!currentNav || holding.shares <= 0 || holding.costNav <= 0) return null;

  const costAmount = holding.shares * holding.costNav;
  const marketValue = holding.shares * currentNav;
  const totalProfit = marketValue - costAmount;
  const totalProfitRate = costAmount > 0 ? (totalProfit / costAmount) * 100 : 0;

  const todayRate = getFundChangeRate(fund);
  const prevNav = currentNav / (1 + todayRate / 100);
  const todayProfit = holding.shares * (currentNav - prevNav);

  return {
    currentNav,
    costNav: holding.costNav,
    shares: holding.shares,
    costAmount,
    marketValue,
    totalProfit,
    totalProfitRate,
    todayProfit,
    todayRate,
  };
};

/** 金额格式化（千分位） */
export const formatMoney = (value: number, digits = 2): string => {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  const fixed = Math.abs(safe).toFixed(digits);
  const [intPart, decPart] = fixed.split('.');
  const withComma = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart ? `${sign}${withComma}.${decPart}` : `${sign}${withComma}`;
};

/** 带正负号的金额格式化 */
export const formatSignedMoney = (value: number, digits = 2): string => {
  const safe = Number.isFinite(value) ? value : 0;
  const normalized = Math.abs(safe) < 0.005 ? 0 : safe;
  const prefix = normalized > 0 ? '+' : '';
  return `${prefix}${formatMoney(normalized, digits)}`;
};
