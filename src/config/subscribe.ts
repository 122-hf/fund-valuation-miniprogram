/**
 * 微信订阅消息配置
 *
 * 使用前请在小程序管理后台「功能 → 订阅消息」申请以下模板，并把模板 ID 填到对应位置：
 * - threshold：基金涨跌提醒（盘中估算涨跌幅达到阈值时推送）
 * - navUpdated：基金净值更新提醒（晚间净值公布后推送）
 *
 * 未填写模板 ID 时，订阅推送自动降级为仅应用内提醒，不影响其他功能。
 * 云函数 cloudfunctions/reminderNotify/config.js 中也需要填写相同的模板 ID 与字段映射。
 */
export const SUBSCRIBE_TEMPLATE_IDS = {
  threshold: '',
  navUpdated: '',
};

export const getSubscribeTemplateIds = (): string[] =>
  [SUBSCRIBE_TEMPLATE_IDS.threshold, SUBSCRIBE_TEMPLATE_IDS.navUpdated].filter(
    (id) => typeof id === 'string' && id.trim().length > 0
  );

export const isSubscribeConfigured = (): boolean => getSubscribeTemplateIds().length > 0;
