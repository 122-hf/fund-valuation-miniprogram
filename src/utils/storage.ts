import Taro from '@tarojs/taro';

const STORAGE_KEYS = {
  WATCHLIST: 'fund_watchlist',
  WATCHLIST_GROUPS: 'fund_watchlist_groups',
  SEARCH_HISTORY: 'fund_search_history',
  SETTINGS: 'fund_settings',
  RATE_LIMITS: 'fund_rate_limits',
  HOLDINGS: 'fund_holdings',
  REMINDERS: 'fund_reminders',
  DCA_PLANS: 'fund_dca_plans',
};

// 通用存储操作
export const setStorage = <T>(key: string, data: T): boolean => {
  try {
    Taro.setStorageSync(key, JSON.stringify(data));
    return true;
  } catch (e) {
    console.error('[Storage] 写入失败', key, e);
    return false;
  }
};

export const getStorage = <T>(key: string, defaultValue: T): T => {
  try {
    const raw = Taro.getStorageSync(key);
    if (raw) {
      return JSON.parse(raw) as T;
    }
  } catch (e) {
    console.error('[Storage] 读取失败', key, e);
  }
  return defaultValue;
};

export const removeStorage = (key: string): void => {
  try {
    Taro.removeStorageSync(key);
  } catch (e) {
    console.error('[Storage] 删除失败', key, e);
  }
};

export const clearAllStorage = (): void => {
  try {
    Taro.clearStorageSync();
  } catch (e) {
    console.error('[Storage] 清空失败', e);
  }
};

// ============ 自选基金 ============
export interface WatchlistItem {
  code: string;
  name: string;
  addedAt: number;
  groupId?: string;   // 所属分组 id，空字符串为未分组
  pinned?: boolean;   // 是否置顶
}

export interface WatchlistGroup {
  id: string;
  name: string;
  createdAt: number;
}

const MAX_GROUP_NAME_LENGTH = 10;
const MAX_GROUPS = 12;

export const getWatchlist = (): WatchlistItem[] => {
  return getStorage<WatchlistItem[]>(STORAGE_KEYS.WATCHLIST, []);
};

export const setWatchlist = (list: WatchlistItem[]): void => {
  setStorage(STORAGE_KEYS.WATCHLIST, list);
};

export const addToWatchlist = (code: string, name: string): boolean => {
  const list = getWatchlist();
  if (list.some((item) => item.code === code)) return false;
  list.unshift({ code, name, addedAt: Date.now(), groupId: '', pinned: false });
  setWatchlist(list);
  return true;
};

export const removeFromWatchlist = (code: string): boolean => {
  const list = getWatchlist().filter((item) => item.code !== code);
  setWatchlist(list);
  return true;
};

export const isInWatchlist = (code: string): boolean => {
  return getWatchlist().some((item) => item.code === code);
};

// ============ 自选分组与排序 ============
export const getWatchlistGroups = (): WatchlistGroup[] => {
  return getStorage<WatchlistGroup[]>(STORAGE_KEYS.WATCHLIST_GROUPS, []);
};

export const setWatchlistGroups = (groups: WatchlistGroup[]): void => {
  setStorage(STORAGE_KEYS.WATCHLIST_GROUPS, groups);
};

export const createWatchlistGroup = (
  name: string
): { ok: boolean; message?: string; group?: WatchlistGroup } => {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, message: '请输入分组名称' };
  if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
    return { ok: false, message: `分组名称最多 ${MAX_GROUP_NAME_LENGTH} 个字` };
  }
  const groups = getWatchlistGroups();
  if (groups.some((g) => g.name === trimmed)) return { ok: false, message: '分组名称已存在' };
  if (groups.length >= MAX_GROUPS) return { ok: false, message: `最多创建 ${MAX_GROUPS} 个分组` };
  const group: WatchlistGroup = {
    id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed,
    createdAt: Date.now(),
  };
  setWatchlistGroups([...groups, group]);
  return { ok: true, group };
};

export const updateWatchlistGroupName = (
  id: string,
  name: string
): { ok: boolean; message?: string } => {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, message: '请输入分组名称' };
  if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
    return { ok: false, message: `分组名称最多 ${MAX_GROUP_NAME_LENGTH} 个字` };
  }
  const groups = getWatchlistGroups();
  if (groups.some((g) => g.id !== id && g.name === trimmed)) {
    return { ok: false, message: '分组名称已存在' };
  }
  setWatchlistGroups(groups.map((g) => (g.id === id ? { ...g, name: trimmed } : g)));
  return { ok: true };
};

export const deleteWatchlistGroup = (id: string): void => {
  setWatchlistGroups(getWatchlistGroups().filter((g) => g.id !== id));
  const list = getWatchlist();
  let changed = false;
  const next = list.map((item) => {
    if (item.groupId === id) {
      changed = true;
      return { ...item, groupId: '' };
    }
    return item;
  });
  if (changed) setWatchlist(next);
};

export const setWatchlistItemGroup = (code: string, groupId: string): WatchlistItem[] => {
  const next = getWatchlist().map((item) => (item.code === code ? { ...item, groupId } : item));
  setWatchlist(next);
  return next;
};

export const setWatchlistItemPinned = (code: string, pinned: boolean): WatchlistItem[] => {
  const next = getWatchlist().map((item) => (item.code === code ? { ...item, pinned } : item));
  setWatchlist(next);
  return next;
};

export const swapWatchlistOrder = (codeA: string, codeB: string): WatchlistItem[] => {
  const list = [...getWatchlist()];
  const idxA = list.findIndex((item) => item.code === codeA);
  const idxB = list.findIndex((item) => item.code === codeB);
  if (idxA === -1 || idxB === -1) return list;
  [list[idxA], list[idxB]] = [list[idxB], list[idxA]];
  setWatchlist(list);
  return list;
};

// ============ 搜索历史 ============
export const MAX_SEARCH_HISTORY = 10;

export interface SearchHistoryItem {
  keyword: string;
  timestamp: number;
}

export const getSearchHistory = (): SearchHistoryItem[] => {
  return getStorage<SearchHistoryItem[]>(STORAGE_KEYS.SEARCH_HISTORY, []);
};

export const addSearchHistory = (keyword: string): void => {
  const history = getSearchHistory().filter((h) => h.keyword !== keyword);
  history.unshift({ keyword, timestamp: Date.now() });
  if (history.length > MAX_SEARCH_HISTORY) {
    history.length = MAX_SEARCH_HISTORY;
  }
  setStorage(STORAGE_KEYS.SEARCH_HISTORY, history);
};

export const clearSearchHistory = (): void => {
  setStorage(STORAGE_KEYS.SEARCH_HISTORY, []);
};

// ============ 用户设置 ============
export interface UserSettings {
  themeMode: 'light' | 'dark' | 'system';
  reminderThreshold: number;
  enableReminder: boolean;
}

const DEFAULT_SETTINGS: UserSettings = {
  themeMode: 'light',
  reminderThreshold: 3,
  enableReminder: false,
};

export const getSettings = (): UserSettings => {
  return getStorage<UserSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
};

export const updateSettings = (partial: Partial<UserSettings>): void => {
  const current = getSettings();
  setStorage(STORAGE_KEYS.SETTINGS, { ...current, ...partial });
};

// ============ 持仓记录 ============
export interface HoldingItem {
  code: string;
  name: string;
  shares: number;   // 持有份额
  costNav: number;  // 成本净值
  updatedAt: number;
}

export const getHoldings = (): Record<string, HoldingItem> => {
  return getStorage<Record<string, HoldingItem>>(STORAGE_KEYS.HOLDINGS, {});
};

export const setHoldings = (holdings: Record<string, HoldingItem>): void => {
  setStorage(STORAGE_KEYS.HOLDINGS, holdings);
};

// ============ 涨跌提醒 ============
export interface FundReminder {
  code: string;
  name: string;
  threshold: number;    // 触发阈值（百分比绝对值）
  enabled: boolean;
  lastAlertKey?: string; // 已提醒标记，避免同一天同一方向重复提醒
  subscribeEnabled?: boolean; // 是否已授权并同步微信订阅消息
  updatedAt: number;
}

export const getReminders = (): Record<string, FundReminder> => {
  return getStorage<Record<string, FundReminder>>(STORAGE_KEYS.REMINDERS, {});
};

export const setReminders = (reminders: Record<string, FundReminder>): void => {
  setStorage(STORAGE_KEYS.REMINDERS, reminders);
};

// ============ 定投计划 ============
export interface DcaPlanItem {
  id: string;
  code: string;
  name: string;
  amount: number;   // 每期定投金额（元）
  day: number;      // 每月定投日 1~28
  months: number;   // 回测时长（月）
  createdAt: number;
}

export const getDcaPlans = (): DcaPlanItem[] => {
  return getStorage<DcaPlanItem[]>(STORAGE_KEYS.DCA_PLANS, []);
};

export const setDcaPlans = (plans: DcaPlanItem[]): void => {
  setStorage(STORAGE_KEYS.DCA_PLANS, plans);
};
