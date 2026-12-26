import Taro from '@tarojs/taro';
import { getSubscribeTemplateIds } from '@/config/subscribe';

/** 当前环境是否支持微信订阅消息授权 */
export const canUseSubscribeMessage = (): boolean =>
  typeof Taro.requestSubscribeMessage === 'function';

/**
 * 调起微信订阅消息授权弹窗
 * @returns 用户同意的模板 ID 列表（未配置模板或未授权时返回空数组）
 */
export const requestSubscribeAuth = async (): Promise<string[]> => {
  const tmplIds = getSubscribeTemplateIds();
  if (tmplIds.length === 0 || !canUseSubscribeMessage()) return [];
  try {
    const res: any = await Taro.requestSubscribeMessage({ tmplIds } as any);
    return tmplIds.filter((id) => res && res[id] === 'accept');
  } catch (e) {
    console.warn('[Subscribe] 订阅授权失败', e);
    return [];
  }
};

export interface ReminderSubscriptionPayload {
  code: string;
  name: string;
  threshold: number;
  enabled: boolean;
  templateIds: string[];
}

/** 将订阅提醒同步到云端，供定时云函数检查并推送 */
export const syncReminderSubscription = async (
  payload: ReminderSubscriptionPayload,
  action: 'save' | 'remove'
): Promise<boolean> => {
  if (!Taro.cloud) return false;
  try {
    const res: any = await Taro.cloud.callFunction({
      name: 'reminderNotify',
      data: { action, ...payload },
    });
    return res?.result?.code === 0;
  } catch (e) {
    console.warn('[Subscribe] 云端订阅同步失败', e);
    return false;
  }
};
