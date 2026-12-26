// 格式化净值（保留4位小数）
export const formatNav = (value: number): string => {
  if (value === null || value === undefined || isNaN(value)) return '--';
  return value.toFixed(4);
};

// 格式化涨跌幅（保留2位小数，带+/-号）
export const formatChangeRate = (value: number): string => {
  if (value === null || value === undefined || isNaN(value)) return '--';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}%`;
};

// 格式化涨跌额（保留4位小数，带+/-号）
export const formatChangeAmount = (value: number): string => {
  if (value === null || value === undefined || isNaN(value)) return '--';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(4)}`;
};

// 格式化指数点位
export const formatIndexPoint = (value: number): string => {
  if (value === null || value === undefined || isNaN(value)) return '--';
  return value.toFixed(2);
};

// 获取涨跌色类名
export const getChangeColorClass = (value: number): string => {
  if (value > 0) return 'color-rise';
  if (value < 0) return 'color-fall';
  return 'color-flat';
};

// 格式化时间
export const formatTime = (date: Date | string | number): string => {
  const d = new Date(date);
  const h = d.getHours().toString().padStart(2, '0');
  const m = d.getMinutes().toString().padStart(2, '0');
  const s = d.getSeconds().toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
};

// 格式化日期
export const formatDate = (date: Date | string | number): string => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// 格式化完整日期时间
export const formatDateTime = (date: Date | string | number): string => {
  return `${formatDate(date)} ${formatTime(date)}`;
};

// 格式化大数字（亿/万）
export const formatLargeNumber = (value: number): string => {
  if (value >= 100000000) {
    return `${(value / 100000000).toFixed(2)}亿`;
  }
  if (value >= 10000) {
    return `${(value / 10000).toFixed(2)}万`;
  }
  return value.toFixed(2);
};

// 格式化相对时间
export const formatRelativeTime = (date: Date | string | number): string => {
  const now = Date.now();
  const d = new Date(date).getTime();
  const diff = now - d;

  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}小时前`;
  return formatDate(date);
};
