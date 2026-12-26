import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, Input, ScrollView } from '@tarojs/components';
import Taro, { usePullDownRefresh, useDidShow, useDidHide, useShareAppMessage } from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import { formatChangeRate, getChangeColorClass } from '@/utils/format';
import { type SortType, type FundEstimate } from '@/types/fund';
import {
  calcHoldingMetrics,
  formatMoney,
  formatSignedMoney,
  type HoldingMetrics,
} from '@/utils/holdings';
import { checkReminders, type ReminderAlert } from '@/utils/reminder';
import { type HoldingItem, type WatchlistItem } from '@/utils/storage';
import { isSubscribeConfigured } from '@/config/subscribe';
import {
  canUseSubscribeMessage,
  requestSubscribeAuth,
  syncReminderSubscription,
} from '@/services/subscription';
import Empty from '@/components/Empty';
import { ListSkeleton } from '@/components/Skeleton';
import ErrorRetry from '@/components/ErrorRetry';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

interface DisplayEntry {
  meta: WatchlistItem;
  fund: FundEstimate;
}

const GROUP_DOT_COLORS = ['#f97316', '#f59e0b', '#f472b6', '#60a5fa', '#34d399', '#a78bfa'];

const formatClock = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const WatchlistPage: React.FC = () => {
  const themeClass = useThemeClass();
  const watchlistData = useFundStore((s) => s.watchlistData);
  const watchlist = useFundStore((s) => s.watchlist);
  const sortType = useFundStore((s) => s.sortType);
  const setSortType = useFundStore((s) => s.setSortType);
  const fetchWatchlist = useFundStore((s) => s.fetchWatchlist);
  const removeWatchlist = useFundStore((s) => s.removeWatchlist);
  const holdings = useFundStore((s) => s.holdings);
  const removeHolding = useFundStore((s) => s.removeHolding);
  const reminders = useFundStore((s) => s.reminders);
  const saveReminder = useFundStore((s) => s.saveReminder);
  const removeReminder = useFundStore((s) => s.removeReminder);
  const ackReminder = useFundStore((s) => s.ackReminder);
  const watchlistGroups = useFundStore((s) => s.watchlistGroups);
  const addWatchGroup = useFundStore((s) => s.addWatchGroup);
  const renameWatchGroup = useFundStore((s) => s.renameWatchGroup);
  const removeWatchGroup = useFundStore((s) => s.removeWatchGroup);
  const setFundGroup = useFundStore((s) => s.setFundGroup);
  const toggleFundPin = useFundStore((s) => s.toggleFundPin);
  const swapFundOrder = useFundStore((s) => s.swapFundOrder);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reminderTarget, setReminderTarget] = useState<{ code: string; name: string } | null>(null);
  const [thresholdInput, setThresholdInput] = useState('');
  const [reminderError, setReminderError] = useState('');
  const [subscribeWanted, setSubscribeWanted] = useState(false);
  const [activeAlerts, setActiveAlerts] = useState<ReminderAlert[]>([]);
  const [lastUpdated, setLastUpdated] = useState('');

  // 分组与排序
  const [activeGroupId, setActiveGroupId] = useState<string>('all');
  const [editingOrder, setEditingOrder] = useState(false);
  const [groupManagerOpen, setGroupManagerOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [groupError, setGroupError] = useState('');
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [renameError, setRenameError] = useState('');
  const [groupPickerTarget, setGroupPickerTarget] = useState<{ code: string; name: string } | null>(null);

  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimerRef = useRef<(() => void) | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(false);
      await fetchWatchlist();
      setLastUpdated(formatClock(new Date()));
    } catch (e) {
      setError(true);
    } finally {
      setLoading(false);
      Taro.stopPullDownRefresh();
    }
  }, []);

  useEffect(() => {
    loadData();
    // 定时轮询：交易时间 1 分钟，净值更新时段 15 秒
    const refreshData = () => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const t = h * 60 + m;
      const weekday = now.getDay();
      if (weekday >= 1 && weekday <= 5) {
        // 交易时间 9:15-15:05：刷新自选
        if (t >= 9 * 60 + 15 && t <= 15 * 60 + 5) {
          fetchWatchlist();
        }
        // 净值更新时段 18:00-23:00：刷新自选（最快获取最新净值）
        if (t >= 18 * 60 && t <= 23 * 60) {
          fetchWatchlist();
        }
      }
    };

    // 根据时间段设置不同的刷新间隔
    const getRefreshInterval = () => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const t = h * 60 + m;
      // 净值更新时段 18:00-23:00：15秒刷新一次
      if (t >= 18 * 60 && t <= 23 * 60) {
        return 15000;
      }
      // 交易时间 9:15-15:05：60秒刷新一次
      if (t >= 9 * 60 + 15 && t <= 15 * 60 + 5) {
        return 60000;
      }
      // 其他时间：5分钟刷新一次
      return 300000;
    };

    // 启动定时器
    const startTimer = () => {
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      const interval = getRefreshInterval();
      refreshTimer.current = setInterval(() => {
        refreshData();
        // 动态调整刷新间隔
        const newInterval = getRefreshInterval();
        if (newInterval !== interval) {
          startTimer();
        }
      }, interval);
    };

    startTimerRef.current = startTimer;
    startTimer();

    return () => {
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      refreshTimer.current = null;
      startTimerRef.current = null;
    };
  }, []);

  usePullDownRefresh(async () => {
    await loadData();
  });

  useDidShow(() => {
    fetchWatchlist();
    startTimerRef.current?.();
  });

  // 离开自选页时暂停轮询，避免后台无效请求
  useDidHide(() => {
    if (refreshTimer.current) {
      clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    }
  });

  useShareAppMessage(() => ({
    title: '我的自选基金 · 实时估值与持仓收益',
    path: '/pages/watchlist/index',
  }));

  const goDetail = (code: string) => {
    Taro.navigateTo({ url: `/pages/detail/index?code=${code}` });
  };

  const goSearch = () => {
    Taro.navigateTo({ url: '/pages/search/index' });
  };

  const handleDelete = (code: string, name: string) => {
    const withHolding = !!holdings[code];
    Taro.showModal({
      title: '确认删除',
      content: withHolding
        ? `「${name}」有持仓记录，移除自选将同时清除持仓记录，确定继续吗？`
        : `确定要将「${name}」从自选中移除吗？`,
      success: (res) => {
        if (res.confirm) {
          removeWatchlist(code);
          if (withHolding) removeHolding(code);
          fetchWatchlist();
        }
      },
    });
  };

  const goCompare = () => {
    Taro.navigateTo({ url: '/pages/compare/index' });
  };

  // 提醒编辑
  const openReminderEditor = (e: any, code: string, name: string) => {
    e.stopPropagation();
    const existing = reminders[code];
    setReminderTarget({ code, name });
    setThresholdInput(existing ? String(existing.threshold) : '3');
    setReminderError('');
    setSubscribeWanted(!!existing?.subscribeEnabled && isSubscribeConfigured());
  };

  const handleToggleSubscribe = () => {
    if (!isSubscribeConfigured() || !canUseSubscribeMessage()) {
      Taro.showToast({ title: '订阅消息模板待配置，当前仅支持应用内提醒', icon: 'none' });
      return;
    }
    setSubscribeWanted((v) => !v);
  };

  const handleSaveReminder = async () => {
    if (!reminderTarget) return;
    const threshold = parseFloat(thresholdInput);
    if (!(threshold > 0) || threshold > 50) {
      setReminderError('请输入 0~50 之间的涨跌幅阈值');
      return;
    }
    const base = {
      code: reminderTarget.code,
      name: reminderTarget.name,
      threshold,
      enabled: true,
      lastAlertKey: undefined,
      updatedAt: Date.now(),
    };

    let subscribeSynced = false;
    if (subscribeWanted && isSubscribeConfigured()) {
      const accepted = await requestSubscribeAuth();
      if (accepted.length > 0) {
        subscribeSynced = await syncReminderSubscription({ ...base, templateIds: accepted }, 'save');
        if (!subscribeSynced) {
          Taro.showToast({ title: '云端推送同步失败，仅开启应用内提醒', icon: 'none' });
        }
      } else {
        Taro.showToast({ title: '未授权微信推送，仅开启应用内提醒', icon: 'none' });
      }
    }

    saveReminder({ ...base, subscribeEnabled: subscribeSynced });
    setReminderTarget(null);
    Taro.showToast({
      title: subscribeSynced
        ? `已开启 ±${threshold}% 提醒与微信推送`
        : `已开启 ±${threshold}% 提醒`,
      icon: 'none',
    });
  };

  const handleRemoveReminder = () => {
    if (!reminderTarget) return;
    const existing = reminders[reminderTarget.code];
    if (existing?.subscribeEnabled) {
      syncReminderSubscription(
        {
          code: existing.code,
          name: existing.name,
          threshold: existing.threshold,
          enabled: false,
          templateIds: [],
        },
        'remove'
      ).catch(() => {});
    }
    removeReminder(reminderTarget.code);
    setReminderTarget(null);
    Taro.showToast({ title: '已关闭提醒', icon: 'none' });
  };

  const closeAlerts = () => {
    activeAlerts.forEach((alert) => ackReminder(alert.code, alert.alertKey));
    setActiveAlerts([]);
  };

  // 持仓收益汇总
  const holdingEntries: Array<{ fund: FundEstimate; holding: HoldingItem; metrics: HoldingMetrics }> = [];
  const metricsMap: Record<string, HoldingMetrics> = {};
  watchlistData.forEach((fund) => {
    const holding = holdings[fund.code];
    if (!holding) return;
    const metrics = calcHoldingMetrics(fund, holding);
    if (!metrics) return;
    holdingEntries.push({ fund, holding, metrics });
    metricsMap[fund.code] = metrics;
  });
  const portfolio = holdingEntries.reduce(
    (acc, item) => ({
      marketValue: acc.marketValue + item.metrics.marketValue,
      cost: acc.cost + item.metrics.costAmount,
      totalProfit: acc.totalProfit + item.metrics.totalProfit,
      todayProfit: acc.todayProfit + item.metrics.todayProfit,
    }),
    { marketValue: 0, cost: 0, totalProfit: 0, todayProfit: 0 }
  );
  const portfolioRate = portfolio.cost > 0 ? (portfolio.totalProfit / portfolio.cost) * 100 : 0;

  // 自选当日概览
  const upCount = watchlistData.filter((f) => f.gszzlNum > 0).length;
  const downCount = watchlistData.filter((f) => f.gszzlNum < 0).length;
  const flatCount = watchlistData.length - upCount - downCount;
  const avgRate = watchlistData.length
    ? watchlistData.reduce((sum, f) => sum + (f.gszzlNum || 0), 0) / watchlistData.length
    : 0;

  // 检查涨跌提醒
  useEffect(() => {
    if (watchlistData.length === 0) return;
    const alerts = checkReminders(reminders, watchlistData);
    if (alerts.length > 0) {
      setActiveAlerts(alerts);
    }
  }, [watchlistData, reminders]);

  // ============ 分组与排序 ============
  const groupNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    watchlistGroups.forEach((g) => {
      map[g.id] = g.name;
    });
    return map;
  }, [watchlistGroups]);

  const getGroupColor = (gid: string): string => {
    if (!gid) return '#a89284';
    const idx = watchlistGroups.findIndex((g) => g.id === gid);
    return GROUP_DOT_COLORS[(idx >= 0 ? idx : 0) % GROUP_DOT_COLORS.length];
  };

  const activeGroupLabel = activeGroupId === '' ? '未分组' : groupNameMap[activeGroupId] || '';

  const getValidGroupId = useCallback(
    (item: WatchlistItem) => (item.groupId && groupNameMap[item.groupId] ? item.groupId : ''),
    [groupNameMap]
  );

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = { all: watchlist.length };
    watchlist.forEach((item) => {
      const gid = item.groupId && groupNameMap[item.groupId] ? item.groupId : '';
      counts[gid] = (counts[gid] || 0) + 1;
    });
    return counts;
  }, [watchlist, groupNameMap]);

  // 当前选中的分组被删除时回到全部
  useEffect(() => {
    if (activeGroupId !== 'all' && activeGroupId !== '' && !groupNameMap[activeGroupId]) {
      setActiveGroupId('all');
    }
  }, [activeGroupId, groupNameMap]);

  const displayEntries = useMemo<DisplayEntry[]>(() => {
    const fundMap: Record<string, FundEstimate> = {};
    watchlistData.forEach((f) => {
      fundMap[f.code] = f;
    });
    const orderMap: Record<string, number> = {};
    watchlist.forEach((w, i) => {
      orderMap[w.code] = i;
    });

    let metas = watchlist.filter((w) => !!fundMap[w.code]);
    if (activeGroupId !== 'all') {
      metas = metas.filter((w) => getValidGroupId(w) === activeGroupId);
    }
    metas = [...metas].sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      if (sortType === 'rate_desc') {
        return (fundMap[b.code].gszzlNum || 0) - (fundMap[a.code].gszzlNum || 0);
      }
      if (sortType === 'rate_asc') {
        return (fundMap[a.code].gszzlNum || 0) - (fundMap[b.code].gszzlNum || 0);
      }
      return (orderMap[a.code] ?? 0) - (orderMap[b.code] ?? 0);
    });
    return metas.map((meta) => ({ meta, fund: fundMap[meta.code] }));
  }, [watchlist, watchlistData, activeGroupId, groupNameMap, sortType, getValidGroupId]);

  const handleSortSelect = (value: SortType | 'custom') => {
    if (value === 'custom') {
      if (editingOrder) {
        setEditingOrder(false);
        return;
      }
      setSortType('time_desc');
      setEditingOrder(true);
      return;
    }
    setEditingOrder(false);
    setSortType(value);
  };

  const handleMove = (code: string, dir: -1 | 1) => {
    const idx = displayEntries.findIndex((entry) => entry.fund.code === code);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= displayEntries.length) {
      Taro.showToast({ title: dir < 0 ? '已经是最前面了' : '已经是最后面了', icon: 'none' });
      return;
    }
    const target = displayEntries[targetIdx];
    swapFundOrder(code, target.fund.code);
  };

  const openGroupPicker = (code: string, name: string) => {
    setGroupPickerTarget({ code, name });
  };

  const handleSelectGroup = (groupId: string) => {
    if (!groupPickerTarget) return;
    setFundGroup(groupPickerTarget.code, groupId);
    setGroupPickerTarget(null);
    Taro.showToast({
      title: `已移动到「${groupId ? groupNameMap[groupId] || '分组' : '未分组'}」`,
      icon: 'none',
    });
  };

  const openGroupManager = () => {
    setGroupManagerOpen(true);
    setNewGroupName('');
    setGroupError('');
    setRenamingGroupId(null);
    setRenameError('');
  };

  const handleAddGroup = () => {
    const res = addWatchGroup(newGroupName);
    if (!res.ok) {
      setGroupError(res.message || '添加失败');
      return;
    }
    setNewGroupName('');
    setGroupError('');
    Taro.showToast({ title: '分组已创建', icon: 'none' });
  };

  const startRenameGroup = (id: string, name: string) => {
    setRenamingGroupId(id);
    setRenameInput(name);
    setRenameError('');
  };

  const handleConfirmRename = () => {
    if (!renamingGroupId) return;
    const res = renameWatchGroup(renamingGroupId, renameInput);
    if (!res.ok) {
      setRenameError(res.message || '重命名失败');
      return;
    }
    setRenamingGroupId(null);
    setRenameError('');
    Taro.showToast({ title: '已重命名', icon: 'none' });
  };

  const handleDeleteGroup = (id: string, name: string) => {
    Taro.showModal({
      title: '删除分组',
      content: `删除分组「${name}」后，组内基金将移到未分组，确定删除吗？`,
      success: (res) => {
        if (res.confirm) {
          removeWatchGroup(id);
          if (renamingGroupId === id) setRenamingGroupId(null);
          Taro.showToast({ title: '分组已删除', icon: 'none' });
        }
      },
    });
  };

  const sortOptions: { label: string; value: SortType | 'custom' }[] = [
    { label: '添加时间', value: 'time_desc' },
    { label: '涨幅降序', value: 'rate_desc' },
    { label: '涨幅升序', value: 'rate_asc' },
    { label: '自定义', value: 'custom' },
  ];

  if (error && !loading) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <ErrorRetry onRetry={loadData} />
      </View>
    );
  }

  const pickerTargetMeta = groupPickerTarget
    ? watchlist.find((w) => w.code === groupPickerTarget.code)
    : undefined;
  const pickerTargetGroupId = pickerTargetMeta ? getValidGroupId(pickerTargetMeta) : '';

  return (
    <View className={`${styles.page} ${themeClass}`}>
      {/* Hero 头部：标题 + 概览 + 持仓 + 分组 + 排序 */}
      <View className={styles.hero}>
        <View className={styles.heroDecor1} />
        <View className={styles.heroDecor2} />

        <View className={styles.heroHeader}>
          <View className={styles.heroTitleWrap}>
            <Text className={styles.heroTitle}>我的自选</Text>
            <Text className={styles.heroSub}>
              {watchlist.length > 0
                ? `共 ${watchlist.length} 只${lastUpdated ? ` · 更新 ${lastUpdated}` : ''}`
                : '把常看的基金加进来吧'}
            </Text>
          </View>
          <View className={styles.compareBtn} onClick={goCompare}>
            <View className={styles.compareIcon}>
              <Text className={styles.compareIconText}>比</Text>
            </View>
            <Text className={styles.compareBtnText}>基金对比</Text>
          </View>
        </View>

        {/* 当日概览 */}
        {watchlistData.length > 0 && (
          <View className={styles.overviewRow}>
            <View className={styles.overviewPill}>
              <View className={`${styles.overviewDot} ${styles.overviewDotUp}`} />
              <Text className={styles.overviewPillText}>涨 {upCount}</Text>
              <View className={`${styles.overviewDot} ${styles.overviewDotFlat}`} />
              <Text className={styles.overviewPillText}>平 {flatCount}</Text>
              <View className={`${styles.overviewDot} ${styles.overviewDotDown}`} />
              <Text className={styles.overviewPillText}>跌 {downCount}</Text>
            </View>
            <View className={styles.overviewPill}>
              <Text className={styles.overviewAvgLabel}>今日估算</Text>
              <Text
                key={`avg-${avgRate.toFixed(2)}`}
                className={`${styles.overviewAvgValue} ${getChangeColorClass(avgRate)}`}
              >
                {formatChangeRate(avgRate)}
              </Text>
            </View>
          </View>
        )}

        {/* 持仓收益汇总 */}
        {holdingEntries.length > 0 && (
          <View className={styles.portfolioCard}>
            <View className={styles.portfolioHeader}>
              <View className={styles.portfolioTitleRow}>
                <View className={styles.titleAccent} />
                <Text className={styles.portfolioTitle}>持仓收益</Text>
              </View>
              <Text className={styles.portfolioSub}>共 {holdingEntries.length} 只持仓</Text>
            </View>
            <View className={styles.portfolioBody}>
              <View>
                <Text className={styles.portfolioLabel}>持仓总市值</Text>
                <Text key={`mv-${portfolio.marketValue.toFixed(2)}`} className={styles.portfolioValue}>
                  {formatMoney(portfolio.marketValue)}
                </Text>
              </View>
              <View className={styles.portfolioRight}>
                <Text className={styles.portfolioLabel}>累计收益</Text>
                <Text
                  key={`tp-${portfolio.totalProfit.toFixed(2)}`}
                  className={`${styles.portfolioProfit} ${getChangeColorClass(portfolio.totalProfit)}`}
                >
                  {formatSignedMoney(portfolio.totalProfit)}
                </Text>
                <Text className={styles.portfolioRate}>{formatChangeRate(portfolioRate)}</Text>
              </View>
            </View>
            <View className={styles.portfolioFooter}>
              <Text className={styles.portfolioFooterLabel}>当日估算收益</Text>
              <Text
                key={`td-${portfolio.todayProfit.toFixed(2)}`}
                className={`${styles.portfolioFooterValue} ${getChangeColorClass(portfolio.todayProfit)}`}
              >
                {formatSignedMoney(portfolio.todayProfit)}
              </Text>
            </View>
          </View>
        )}

        {/* 分组切换 */}
        {watchlist.length > 0 && (
          <View className={styles.groupBar}>
            <ScrollView scrollX className={styles.groupScroll} enhanced showScrollbar={false}>
              <View className={styles.groupTabs}>
                <View
                  className={`${styles.groupTab} ${activeGroupId === 'all' ? styles.groupTabActive : ''}`}
                  onClick={() => setActiveGroupId('all')}
                >
                  <Text className={`${styles.groupTabText} ${activeGroupId === 'all' ? styles.groupTabTextActive : ''}`}>
                    全部
                  </Text>
                  <Text className={`${styles.groupTabCount} ${activeGroupId === 'all' ? styles.groupTabCountActive : ''}`}>
                    {watchlist.length}
                  </Text>
                </View>
                {watchlistGroups.map((group) => {
                  const active = activeGroupId === group.id;
                  return (
                    <View
                      key={group.id}
                      className={`${styles.groupTab} ${active ? styles.groupTabActive : ''}`}
                      onClick={() => setActiveGroupId(group.id)}
                    >
                      <Text className={`${styles.groupTabText} ${active ? styles.groupTabTextActive : ''}`}>
                        {group.name}
                      </Text>
                      <Text className={`${styles.groupTabCount} ${active ? styles.groupTabCountActive : ''}`}>
                        {groupCounts[group.id] || 0}
                      </Text>
                    </View>
                  );
                })}
                {watchlistGroups.length > 0 && (groupCounts[''] || 0) > 0 && (
                  <View
                    className={`${styles.groupTab} ${activeGroupId === '' ? styles.groupTabActive : ''}`}
                    onClick={() => setActiveGroupId('')}
                  >
                    <Text className={`${styles.groupTabText} ${activeGroupId === '' ? styles.groupTabTextActive : ''}`}>
                      未分组
                    </Text>
                    <Text className={`${styles.groupTabCount} ${activeGroupId === '' ? styles.groupTabCountActive : ''}`}>
                      {groupCounts[''] || 0}
                    </Text>
                  </View>
                )}
              </View>
            </ScrollView>
            <View className={styles.groupManageBtn} onClick={openGroupManager}>
              <Text className={styles.groupManageText}>
                {watchlistGroups.length > 0 ? '管理' : '＋ 分组'}
              </Text>
            </View>
          </View>
        )}

        {/* 排序（自定义并入分段控件） */}
        {watchlist.length > 0 && (
          <View className={styles.sortWrap}>
            <View className={styles.sortBar}>
              {sortOptions.map((opt) => {
                const isCustom = opt.value === 'custom';
                const done = isCustom && editingOrder;
                const active = isCustom ? editingOrder : !editingOrder && sortType === opt.value;
                return (
                  <View
                    key={opt.value}
                    className={`${styles.sortItem} ${active ? styles.activeSort : ''} ${done ? styles.sortItemDone : ''}`}
                    onClick={() => handleSortSelect(opt.value)}
                  >
                    <Text className={`${styles.sortText} ${active && !done ? styles.sortTextActive : ''} ${done ? styles.sortTextDone : ''}`}>
                      {done ? '完成' : opt.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {editingOrder && (
          <View className={styles.editHint}>
            <Text className={styles.editHintText}>
              置顶或上下移动调整顺序；点「分组」可把基金移到其他分组
            </Text>
          </View>
        )}
      </View>

      {loading ? (
        <ListSkeleton count={6} />
      ) : watchlist.length === 0 ? (
        <Empty
          text="把常看的基金加进来吧"
          buttonText="去添加自选"
          onButtonClick={goSearch}
        />
      ) : displayEntries.length === 0 ? (
        <Empty
          text={`「${activeGroupLabel || '该分组'}」暂无自选基金`}
          buttonText="去添加自选"
          onButtonClick={goSearch}
        />
      ) : (
        <View className={styles.list}>
          {displayEntries.map(({ meta, fund }) => {
            const groupId = getValidGroupId(meta);
            const groupLabel = groupNameMap[groupId] || '';
            const rateNum = fund.gszzlNum;
            const barClass =
              rateNum > 0 ? styles.rateBarUp : rateNum < 0 ? styles.rateBarDown : styles.rateBarFlat;
            const ratePillClass =
              rateNum > 0 ? styles.rateUp : rateNum < 0 ? styles.rateDown : styles.rateFlat;
            const reminderOn = !!reminders[fund.code]?.enabled;
            const metrics = metricsMap[fund.code];
            const rateText =
              fund.gsz && fund.gsz !== '--'
                ? formatChangeRate(fund.gszzlNum)
                : fund.navChgRt != null
                  ? formatChangeRate(fund.navChgRt)
                  : '--';
            const netLabel = fund.isUpdated ? '净值' : fund.gsz && fund.gsz !== '--' ? '估算' : '估值';
            const netValue = fund.isUpdated
              ? fund.gsz || '--'
              : fund.gsz && fund.gsz !== '--'
                ? fund.gsz
                : fund.dwjz || '--';
            return (
              <View
                key={fund.code}
                className={`${styles.itemWrapper} ${editingOrder ? styles.itemWrapperEditing : ''}`}
              >
                <View
                  className={styles.itemContent}
                  onClick={() => {
                    if (!editingOrder) goDetail(fund.code);
                  }}
                >
                  <View className={`${styles.rateBar} ${barClass}`} />
                  <View className={styles.left}>
                    <View className={styles.nameRow}>
                      <View className={`${styles.nameDot} ${barClass}`} />
                      <Text className={styles.fundName}>{fund.name}</Text>
                      {meta.pinned && <Text className={styles.pinnedTag}>置顶</Text>}
                      {fund.isUpdated && (
                        <Text className={styles.updatedTag}>已更新</Text>
                      )}
                    </View>
                    <View className={styles.metaRow}>
                      <Text className={styles.fundCode}>{fund.code}</Text>
                      {groupLabel && activeGroupId === 'all' && (
                        <View className={styles.groupTag}>
                          <View
                            className={styles.groupTagDot}
                            style={{ backgroundColor: getGroupColor(groupId) }}
                          />
                          <Text className={styles.groupTagText}>{groupLabel}</Text>
                        </View>
                      )}
                    </View>
                    {fund.gztime && (
                      <Text className={styles.updateTime}>更新于 {fund.gztime}</Text>
                    )}
                    {metrics && (
                      <View className={styles.holdingRow}>
                        <Text className={styles.holdingRowText}>
                          持仓 {formatMoney(metrics.marketValue)}
                        </Text>
                        <Text
                          key={`hp-${metrics.totalProfit.toFixed(2)}`}
                          className={`${styles.holdingRowProfit} ${getChangeColorClass(metrics.totalProfit)}`}
                        >
                          {formatSignedMoney(metrics.totalProfit)}（{formatChangeRate(metrics.totalProfitRate)}）
                        </Text>
                      </View>
                    )}
                  </View>
                  <View className={styles.right}>
                    <View className={`${styles.ratePill} ${ratePillClass}`}>
                      <Text key={`r-${rateNum}`} className={styles.changeRate}>
                        {rateText}
                      </Text>
                    </View>
                    <Text className={styles.estimateNet}>
                      {netLabel} {netValue}
                    </Text>
                  </View>
                </View>
                {editingOrder ? (
                  <View className={styles.editBar}>
                    <View
                      className={`${styles.editBtn} ${meta.pinned ? styles.editBtnPinned : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFundPin(fund.code);
                      }}
                    >
                      <Text className={`${styles.editBtnIcon} ${meta.pinned ? styles.editBtnTextPinned : ''}`}>▲</Text>
                      <Text className={`${styles.editBtnText} ${meta.pinned ? styles.editBtnTextPinned : ''}`}>
                        {meta.pinned ? '取消置顶' : '置顶'}
                      </Text>
                    </View>
                    <View
                      className={styles.editBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMove(fund.code, -1);
                      }}
                    >
                      <Text className={styles.editBtnIcon}>↑</Text>
                      <Text className={styles.editBtnText}>上移</Text>
                    </View>
                    <View
                      className={styles.editBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMove(fund.code, 1);
                      }}
                    >
                      <Text className={styles.editBtnIcon}>↓</Text>
                      <Text className={styles.editBtnText}>下移</Text>
                    </View>
                    <View
                      className={styles.editBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        openGroupPicker(fund.code, fund.name);
                      }}
                    >
                      <View
                        className={styles.editBtnGroupDot}
                        style={{ backgroundColor: getGroupColor(groupId) }}
                      />
                      <Text className={styles.editBtnText}>分组</Text>
                    </View>
                  </View>
                ) : (
                  <View className={styles.actionsCol}>
                    <View
                      className={`${styles.iconBtn} ${reminderOn ? styles.iconBtnActive : ''}`}
                      onClick={(e) => openReminderEditor(e, fund.code, fund.name)}
                    >
                      <Text className={`${styles.iconBtnText} ${reminderOn ? styles.iconBtnTextActive : ''}`}>
                        铃
                      </Text>
                    </View>
                    <View
                      className={`${styles.iconBtn} ${styles.iconBtnDelete}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(fund.code, fund.name);
                      }}
                    >
                      <Text className={`${styles.iconBtnText} ${styles.iconBtnDeleteText}`}>删</Text>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* 合规提示 */}
      <View className={styles.disclaimer}>
        <Text className={styles.disclaimerText}>
          估值为盘中估算值，仅供参考，不构成任何投资建议，最终净值以基金公司晚间公布为准
        </Text>
      </View>

      {/* 涨跌提醒编辑弹层 */}
      {reminderTarget && (
        <View className={styles.sheetMask} onClick={() => setReminderTarget(null)}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <View className={styles.sheetHandle} />
            <Text className={styles.sheetTitle}>涨跌提醒</Text>
            <Text className={styles.sheetDesc}>{reminderTarget.name}</Text>
            <Text className={styles.inputHint}>当估算涨跌幅达到 ± 阈值时提醒（0~50）</Text>
            <View className={styles.thresholdRow}>
              <Text className={styles.thresholdPrefix}>±</Text>
              <Input
                className={styles.thresholdInput}
                type="digit"
                value={thresholdInput}
                placeholder="3"
                placeholderClass={styles.inputPlaceholder}
                onInput={(e) => {
                  setThresholdInput(e.detail.value);
                  setReminderError('');
                }}
              />
              <Text className={styles.thresholdSuffix}>%</Text>
            </View>
            {reminderError && <Text className={styles.inputError}>{reminderError}</Text>}

            <View
              className={`${styles.subscribeBox} ${subscribeWanted ? styles.subscribeBoxActive : ''}`}
              onClick={handleToggleSubscribe}
            >
              <View className={styles.subscribeIcon}>
                <Text className={styles.subscribeIconText}>铃</Text>
              </View>
              <View className={styles.subscribeInfo}>
                <Text className={styles.subscribeTitle}>微信订阅提醒</Text>
                <Text className={styles.subscribeDesc}>
                  {isSubscribeConfigured() && canUseSubscribeMessage()
                    ? '触发阈值或晚间净值公布时通过微信服务通知推送，需授权'
                    : '订阅消息模板待配置，当前仅支持应用内提醒'}
                </Text>
              </View>
              <View className={`${styles.subscribeCheck} ${subscribeWanted ? styles.subscribeCheckActive : ''}`}>
                {subscribeWanted && <Text className={styles.subscribeCheckText}>✓</Text>}
              </View>
            </View>

            <View className={styles.sheetActions}>
              {reminders[reminderTarget.code] && (
                <View className={styles.sheetDangerBtn} onClick={handleRemoveReminder}>
                  <Text className={styles.sheetDangerText}>关闭提醒</Text>
                </View>
              )}
              <View className={styles.sheetPrimaryBtn} onClick={handleSaveReminder}>
                <Text className={styles.sheetPrimaryText}>保存</Text>
              </View>
            </View>
            <View className={styles.sheetCancel} onClick={() => setReminderTarget(null)}>
              <Text className={styles.sheetCancelText}>取消</Text>
            </View>
          </View>
        </View>
      )}

      {/* 触发提醒弹层 */}
      {activeAlerts.length > 0 && (
        <View className={styles.sheetMask} onClick={closeAlerts}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <View className={styles.sheetHandle} />
            <Text className={styles.sheetTitle}>涨跌提醒</Text>
            <Text className={styles.sheetDesc}>以下自选基金估算涨跌幅已超过设定阈值</Text>
            {activeAlerts.map((alert) => (
              <View key={alert.code} className={styles.alertItem}>
                <View className={styles.alertInfo}>
                  <Text className={styles.alertName}>{alert.name}</Text>
                  <Text className={styles.alertThreshold}>阈值 ±{alert.threshold}%</Text>
                </View>
                <Text className={`${styles.alertRate} ${getChangeColorClass(alert.rate)}`}>
                  {formatChangeRate(alert.rate)}
                </Text>
              </View>
            ))}
            <View className={styles.sheetPrimaryBtn} onClick={closeAlerts}>
              <Text className={styles.sheetPrimaryText}>知道了</Text>
            </View>
          </View>
        </View>
      )}

      {/* 分组管理弹层 */}
      {groupManagerOpen && (
        <View className={styles.sheetMask} onClick={() => setGroupManagerOpen(false)}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <View className={styles.sheetHandle} />
            <Text className={styles.sheetTitle}>自选分组</Text>
            <Text className={styles.sheetDesc}>创建分组后可把自选基金归类管理（最多 12 个）</Text>

            <View className={styles.groupAddRow}>
              <Input
                className={styles.groupAddInput}
                type="text"
                value={newGroupName}
                placeholder="输入分组名，如 核心持仓"
                placeholderClass={styles.inputPlaceholder}
                maxlength={10}
                onInput={(e) => {
                  setNewGroupName(e.detail.value);
                  setGroupError('');
                }}
              />
              <View className={styles.groupAddBtn} onClick={handleAddGroup}>
                <Text className={styles.groupAddBtnText}>添加</Text>
              </View>
            </View>
            {groupError && <Text className={styles.inputError}>{groupError}</Text>}

            <View className={styles.groupList}>
              {watchlistGroups.length === 0 ? (
                <Text className={styles.groupEmpty}>还没有分组，创建一个试试</Text>
              ) : (
                watchlistGroups.map((group) => (
                  <View key={group.id} className={styles.groupRow}>
                    {renamingGroupId === group.id ? (
                      <View className={styles.groupRenameRow}>
                        <Input
                          className={styles.groupRenameInput}
                          type="text"
                          value={renameInput}
                          maxlength={10}
                          placeholder="分组名称"
                          placeholderClass={styles.inputPlaceholder}
                          onInput={(e) => {
                            setRenameInput(e.detail.value);
                            setRenameError('');
                          }}
                        />
                        <View className={styles.groupRenameSave} onClick={handleConfirmRename}>
                          <Text className={styles.groupRenameSaveText}>保存</Text>
                        </View>
                        <View
                          className={styles.groupRenameCancel}
                          onClick={() => {
                            setRenamingGroupId(null);
                            setRenameError('');
                          }}
                        >
                          <Text className={styles.groupRenameCancelText}>取消</Text>
                        </View>
                      </View>
                    ) : (
                      <>
                        <View className={styles.groupRowInfo}>
                          <Text className={styles.groupRowName}>{group.name}</Text>
                          <Text className={styles.groupRowCount}>{groupCounts[group.id] || 0} 只</Text>
                        </View>
                        <Text
                          className={styles.groupRowAction}
                          onClick={() => startRenameGroup(group.id, group.name)}
                        >
                          重命名
                        </Text>
                        <Text
                          className={styles.groupRowDelete}
                          onClick={() => handleDeleteGroup(group.id, group.name)}
                        >
                          删除
                        </Text>
                      </>
                    )}
                  </View>
                ))
              )}
            </View>
            {renameError && <Text className={styles.inputError}>{renameError}</Text>}

            <View className={styles.sheetCancel} onClick={() => setGroupManagerOpen(false)}>
              <Text className={styles.sheetCancelText}>完成</Text>
            </View>
          </View>
        </View>
      )}

      {/* 移动分组弹层 */}
      {groupPickerTarget && (
        <View className={styles.sheetMask} onClick={() => setGroupPickerTarget(null)}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <View className={styles.sheetHandle} />
            <Text className={styles.sheetTitle}>移动到分组</Text>
            <Text className={styles.sheetDesc}>{groupPickerTarget.name}</Text>
            <View className={styles.groupPickerList}>
              {[{ id: '', name: '未分组' }, ...watchlistGroups.map((g) => ({ id: g.id, name: g.name }))].map(
                (opt) => {
                  const active = pickerTargetGroupId === opt.id;
                  return (
                    <View
                      key={opt.id || 'ungrouped'}
                      className={`${styles.groupPickerItem} ${active ? styles.groupPickerItemActive : ''}`}
                      onClick={() => handleSelectGroup(opt.id)}
                    >
                      <Text className={`${styles.groupPickerName} ${active ? styles.groupPickerNameActive : ''}`}>
                        {opt.name}
                      </Text>
                      {active && <Text className={styles.groupPickerCheck}>✓</Text>}
                    </View>
                  );
                }
              )}
            </View>
            {watchlistGroups.length === 0 && (
              <Text className={styles.groupPickerHint}>还没有分组，可在「管理」中创建分组</Text>
            )}
            <View className={styles.sheetCancel} onClick={() => setGroupPickerTarget(null)}>
              <Text className={styles.sheetCancelText}>取消</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

export default WatchlistPage;
