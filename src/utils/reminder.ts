import { type FundEstimate } from '@/types/fund';
import { type FundReminder } from '@/utils/storage';
import { getFundChangeRate } from '@/utils/holdings';

export interface ReminderAlert {
  code: string;
  name: string;
  rate: number;
  threshold: number;
  alertKey: string;
}

const getTodayKey = (): string => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

/** 根据最新估值检查哪些提醒需要触发 */
export const checkReminders = (
  reminders: Record<string, FundReminder>,
  funds: FundEstimate[]
): ReminderAlert[] => {
  const today = getTodayKey();
  const alerts: ReminderAlert[] = [];

  funds.forEach((fund) => {
    const reminder = reminders[fund.code];
    if (!reminder || !reminder.enabled || reminder.threshold <= 0) return;

    const rate = getFundChangeRate(fund);
    if (Math.abs(rate) + 1e-9 < reminder.threshold) return;

    const alertKey = `${today}_${rate >= 0 ? 'up' : 'down'}`;
    if (reminder.lastAlertKey === alertKey) return;

    alerts.push({
      code: fund.code,
      name: fund.name || reminder.name,
      rate,
      threshold: reminder.threshold,
      alertKey,
    });
  });

  return alerts;
};
