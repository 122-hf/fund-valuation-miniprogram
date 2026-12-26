import { create } from 'zustand';
import Taro from '@tarojs/taro';
import {
  getWatchlist,
  addToWatchlist,
  removeFromWatchlist,
  isInWatchlist,
  getWatchlistGroups,
  createWatchlistGroup,
  updateWatchlistGroupName,
  deleteWatchlistGroup,
  setWatchlistItemGroup,
  setWatchlistItemPinned,
  swapWatchlistOrder,
  getSearchHistory,
  addSearchHistory,
  clearSearchHistory,
  getSettings,
  updateSettings,
  getHoldings,
  setHoldings,
  getReminders,
  setReminders,
  getDcaPlans,
  setDcaPlans,
  type WatchlistItem,
  type WatchlistGroup,
  type SearchHistoryItem,
  type UserSettings,
  type HoldingItem,
  type FundReminder,
  type DcaPlanItem,
} from '@/utils/storage';
import {
  fetchIndexData,
  fetchFundEstimate,
  fetchBatchFundEstimate,
  fetchFundSearch,
  fetchFundHistoryNav,
  fetchHotFunds,
} from '@/services/fund';
import { type IndexData, type FundEstimate, type FundSearchItem, type FundHistoryNav, type SortType } from '@/types/fund';
import { recordEstimateSnapshot } from '@/utils/estimateHistory';

// 全局状态定义
interface FundStore {
  // 大盘指数
  indexData: IndexData[];
  indexLoading: boolean;
  fetchIndex: () => Promise<void>;

  // 自选基金
  watchlist: WatchlistItem[];
  watchlistData: FundEstimate[];
  watchlistLoading: boolean;
  sortType: SortType;
  setSortType: (type: SortType) => void;
  fetchWatchlist: () => Promise<void>;
  addWatchlist: (code: string, name: string) => void;
  removeWatchlist: (code: string) => void;
  checkInWatchlist: (code: string) => boolean;

  // 自选分组与自定义排序
  watchlistGroups: WatchlistGroup[];
  addWatchGroup: (name: string) => { ok: boolean; message?: string };
  renameWatchGroup: (id: string, name: string) => { ok: boolean; message?: string };
  removeWatchGroup: (id: string) => void;
  setFundGroup: (code: string, groupId: string) => void;
  toggleFundPin: (code: string) => void;
  swapFundOrder: (codeA: string, codeB: string) => void;

  // 搜索
  searchHistory: SearchHistoryItem[];
  searchResult: FundSearchItem[];
  searchLoading: boolean;
  search: (keyword: string) => Promise<void>;
  clearHistory: () => void;

  // 基金详情
  currentFund: FundEstimate | null;
  fundHistoryNav: FundHistoryNav[];
  detailLoading: boolean;
  fetchFundDetail: (code: string) => Promise<void>;
  fetchFundHistory: (code: string) => Promise<void>;

  // 设置
  settings: UserSettings;
  updateSetting: (partial: Partial<UserSettings>) => void;

  // 持仓记录
  holdings: Record<string, HoldingItem>;
  saveHolding: (holding: HoldingItem) => void;
  removeHolding: (code: string) => void;

  // 涨跌提醒
  reminders: Record<string, FundReminder>;
  saveReminder: (reminder: FundReminder) => void;
  removeReminder: (code: string) => void;
  ackReminder: (code: string, alertKey: string) => void;

  // 定投计划
  dcaPlans: DcaPlanItem[];
  saveDcaPlan: (plan: DcaPlanItem) => void;
  removeDcaPlan: (id: string) => void;

  // 热门基金
  hotFundsUp: FundEstimate[];
  hotFundsDown: FundEstimate[];
  fetchHotFunds: (type?: 'up' | 'down') => Promise<void>;
}

export const useFundStore = create<FundStore>((set, get) => ({
  // 大盘指数
  indexData: [],
  indexLoading: true,
  fetchIndex: async () => {
    const isFirstLoad = get().indexData.length === 0;
    if (isFirstLoad) {
      set({ indexLoading: true });
    }
    try {
      const data = await fetchIndexData();
      set({ indexData: data, indexLoading: false });
    } catch (e) {
      console.error('[Store] 获取大盘数据失败', e);
      set({ indexLoading: false });
      throw e;
    }
  },

  // 自选基金（初始化时从 storage 读取）
  watchlist: (() => {
    const saved = getWatchlist();
    console.log('[Store] 初始化自选列表, 数量:', saved.length, saved.map(s => s.code).join(','));
    return saved;
  })(),
  watchlistData: [],
  watchlistLoading: true,
  sortType: 'time_desc',
  setSortType: (type) => {
    set({ sortType: type });
    const { watchlistData, watchlist } = get();
    const sorted = [...watchlistData];
    sorted.sort((a, b) => {
      switch (type) {
        case 'rate_desc':
          return b.gszzlNum - a.gszzlNum;
        case 'rate_asc':
          return a.gszzlNum - b.gszzlNum;
        case 'time_desc': {
          const idxA = watchlist.findIndex((w) => w.code === a.code);
          const idxB = watchlist.findIndex((w) => w.code === b.code);
          return idxA - idxB;
        }
        default:
          return 0;
      }
    });
    set({ watchlistData: sorted });
  },
  fetchWatchlist: async () => {
    // 每次都从 storage 重新读取，确保同步
    const watchlist = getWatchlist();
    console.log('[Store] fetchWatchlist 从 storage 读取:', watchlist.length, '只');
    if (watchlist.length === 0) {
      set({ watchlistData: [], watchlist, watchlistLoading: false });
      return;
    }
    const isFirstLoad = get().watchlistData.length === 0;
    if (isFirstLoad) {
      set({ watchlistLoading: true });
    }
    try {
      const codes = watchlist.map((w) => w.code);
      const data = await fetchBatchFundEstimate(codes);
      // 保持添加顺序
      const ordered = watchlist
        .map((w) => data.find((d) => d.code === w.code))
        .filter(Boolean) as FundEstimate[];
      ordered.forEach((fund) => recordEstimateSnapshot(fund));
      set({ watchlistData: ordered, watchlist, watchlistLoading: false });
    } catch (e) {
      console.error('[Store] 获取自选基金数据失败', e);
      set({ watchlist, watchlistLoading: false });
    }
  },
  addWatchlist: (code, name) => {
    addToWatchlist(code, name);
    const list = getWatchlist();
    console.log('[Store] 添加自选后, 数量:', list.length, list.map(s => s.code).join(','));
    set({ watchlist: list });
  },
  removeWatchlist: (code) => {
    removeFromWatchlist(code);
    const list = getWatchlist();
    console.log('[Store] 删除自选后, 数量:', list.length);
    set({ watchlist: list });
  },
  checkInWatchlist: (code) => {
    return isInWatchlist(code);
  },

  // 自选分组与自定义排序
  watchlistGroups: getWatchlistGroups(),
  addWatchGroup: (name) => {
    const res = createWatchlistGroup(name);
    if (res.ok) {
      set({ watchlistGroups: getWatchlistGroups() });
    }
    return { ok: res.ok, message: res.message };
  },
  renameWatchGroup: (id, name) => {
    const res = updateWatchlistGroupName(id, name);
    if (res.ok) {
      set({ watchlistGroups: getWatchlistGroups() });
    }
    return { ok: res.ok, message: res.message };
  },
  removeWatchGroup: (id) => {
    deleteWatchlistGroup(id);
    set({ watchlistGroups: getWatchlistGroups(), watchlist: getWatchlist() });
  },
  setFundGroup: (code, groupId) => {
    const list = setWatchlistItemGroup(code, groupId);
    set({ watchlist: list });
  },
  toggleFundPin: (code) => {
    const current = get().watchlist.find((w) => w.code === code);
    const list = setWatchlistItemPinned(code, !current?.pinned);
    set({ watchlist: list });
  },
  swapFundOrder: (codeA, codeB) => {
    const list = swapWatchlistOrder(codeA, codeB);
    set({ watchlist: list });
  },

  // 搜索
  searchHistory: getSearchHistory(),
  searchResult: [],
  searchLoading: false,
  search: async (keyword) => {
    if (!keyword.trim()) {
      set({ searchResult: [] });
      return;
    }
    set({ searchLoading: true });
    try {
      const data = await fetchFundSearch(keyword);
      set({ searchResult: data, searchLoading: false });
      addSearchHistory(keyword);
      set({ searchHistory: getSearchHistory() });
    } catch (e) {
      console.error('[Store] 搜索失败', e);
      set({ searchResult: [], searchLoading: false });
      Taro.showToast({ title: '搜索失败，请检查网络后重试', icon: 'none' });
    }
  },
  clearHistory: () => {
    clearSearchHistory();
    set({ searchHistory: [] });
  },

  // 基金详情
  currentFund: null,
  fundHistoryNav: [],
  detailLoading: true,
  fetchFundDetail: async (code) => {
    if (!get().currentFund) {
      set({ detailLoading: true });
    }
    try {
      const fundData = await fetchFundEstimate(code);
      recordEstimateSnapshot(fundData);
      set({ currentFund: fundData, detailLoading: false });
    } catch (e) {
      console.error('[Store] 获取基金详情失败', e);
      set({ detailLoading: false });
      throw e;
    }
  },
  fetchFundHistory: async (code) => {
    try {
      const data = await fetchFundHistoryNav(code);
      console.log(`[Store] 历史净值设置: ${data.length} 条`);
      set({ fundHistoryNav: data });
    } catch (e) {
      console.error('[Store] 获取历史净值失败', e);
    }
  },

  // 设置
  settings: getSettings(),
  updateSetting: (partial) => {
    updateSettings(partial);
    set({ settings: { ...get().settings, ...partial } });
  },

  // 持仓记录
  holdings: getHoldings(),
  saveHolding: (holding) => {
    const next = { ...get().holdings, [holding.code]: holding };
    setHoldings(next);
    set({ holdings: next });
  },
  removeHolding: (code) => {
    const next = { ...get().holdings };
    delete next[code];
    setHoldings(next);
    set({ holdings: next });
  },

  // 涨跌提醒
  reminders: getReminders(),
  saveReminder: (reminder) => {
    const next = { ...get().reminders, [reminder.code]: reminder };
    setReminders(next);
    set({ reminders: next });
  },
  removeReminder: (code) => {
    const next = { ...get().reminders };
    delete next[code];
    setReminders(next);
    set({ reminders: next });
  },
  ackReminder: (code, alertKey) => {
    const current = get().reminders[code];
    if (!current) return;
    const next = { ...get().reminders, [code]: { ...current, lastAlertKey: alertKey } };
    setReminders(next);
    set({ reminders: next });
  },

  // 定投计划
  dcaPlans: getDcaPlans(),
  saveDcaPlan: (plan) => {
    const next = [plan, ...get().dcaPlans.filter((p) => p.id !== plan.id)];
    setDcaPlans(next);
    set({ dcaPlans: next });
  },
  removeDcaPlan: (id) => {
    const next = get().dcaPlans.filter((p) => p.id !== id);
    setDcaPlans(next);
    set({ dcaPlans: next });
  },

  // 热门基金
  hotFundsUp: [],
  hotFundsDown: [],
  fetchHotFunds: async (type = 'up') => {
    try {
      const data = await fetchHotFunds(type);
      if (type === 'up') {
        set({ hotFundsUp: data });
      } else {
        set({ hotFundsDown: data });
      }
    } catch (e) {
      console.error('[Store] 获取热门基金失败', e);
    }
  },
}));
