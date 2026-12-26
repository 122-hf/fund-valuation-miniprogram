import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, Button, Input } from '@tarojs/components';
import Taro, { useRouter, usePullDownRefresh, useDidHide, useDidShow, useShareAppMessage } from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import {
  formatNav,
  formatChangeRate,
  formatChangeAmount,
  getChangeColorClass,
} from '@/utils/format';
import {
  calcHoldingMetrics,
  formatMoney,
  formatSignedMoney,
} from '@/utils/holdings';
import { type FundHistoryNav, type FundTopStock } from '@/types/fund';
import { fetchFundTopStocks } from '@/services/fund';
import { getTodayEstimateSnapshots } from '@/utils/estimateHistory';
import ErrorRetry from '@/components/ErrorRetry';
import MiniLineChart from '@/components/MiniChart';
import { useTheme } from '@/utils/theme';
import { getChartPalette } from '@/utils/chartPalette';
import styles from './index.module.scss';

const DetailPage: React.FC = () => {
  const router = useRouter();
  const theme = useTheme();
  const palette = getChartPalette(theme);
  const themeClass = theme === 'dark' ? 'theme-dark' : '';
  const code = router.params.code || '';
  const currentFund = useFundStore((s) => s.currentFund);
  const detailLoading = useFundStore((s) => s.detailLoading);
  const fetchFundDetail = useFundStore((s) => s.fetchFundDetail);
  const fundHistoryNav = useFundStore((s) => s.fundHistoryNav);
  const fetchFundHistory = useFundStore((s) => s.fetchFundHistory);
  const checkInWatchlist = useFundStore((s) => s.checkInWatchlist);
  const addWatchlist = useFundStore((s) => s.addWatchlist);
  const removeWatchlist = useFundStore((s) => s.removeWatchlist);
  const holding = useFundStore((s) => s.holdings[code]);
  const saveHolding = useFundStore((s) => s.saveHolding);
  const removeHolding = useFundStore((s) => s.removeHolding);

  const [error, setError] = useState(false);
  const [historyTab, setHistoryTab] = useState<string>('1m');
  const [showFundInfo, setShowFundInfo] = useState(false);
  const [showHoldingEditor, setShowHoldingEditor] = useState(false);
  const [sharesInput, setSharesInput] = useState('');
  const [costInput, setCostInput] = useState('');
  const [holdingError, setHoldingError] = useState('');
  const [topStocks, setTopStocks] = useState<FundTopStock[]>([]);
  const [topStocksReportDate, setTopStocksReportDate] = useState('');
  const [topStocksLoading, setTopStocksLoading] = useState(true);
  const [topStocksError, setTopStocksError] = useState(false);
  const [topStocksTick, setTopStocksTick] = useState(0);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const requestCountRef = useRef(0);
  const lastRequestTimeRef = useRef(0);
  const fetchFundDetailRef = useRef(fetchFundDetail);
  fetchFundDetailRef.current = fetchFundDetail;
  const fetchFundHistoryRef = useRef(fetchFundHistory);
  fetchFundHistoryRef.current = fetchFundHistory;
  const hasLoadedRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!code) return;
    try {
      setError(false);
      await Promise.all([fetchFundDetailRef.current(code), fetchFundHistoryRef.current(code)]);
      hasLoadedRef.current = true;
    } catch (e) {
      setError(true);
    } finally {
      Taro.stopPullDownRefresh();
    }
  }, [code]);

  // 检查是否在交易时间
  const isTradingTime = () => {
    const now = new Date();
    const weekday = now.getDay();
    if (weekday === 0 || weekday === 6) return false;
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const time = hours * 60 + minutes;
    return time >= 9 * 60 + 15 && time <= 15 * 60;
  };

  useEffect(() => {
    loadData();
    // 自动刷新（交易时间每5秒，但限制请求频率）
    refreshTimer.current = setInterval(() => {
      if (!isTradingTime()) return;
      // 限制每秒最多1次请求
      const now = Date.now();
      if (now - lastRequestTimeRef.current < 1000) return;
      lastRequestTimeRef.current = now;
      requestCountRef.current++;
      // 每30次请求后暂停一次，避免被限制
      if (requestCountRef.current % 30 === 0) {
        console.log('[Detail] 暂停刷新，避免请求限制');
        return;
      }
      fetchFundDetailRef.current(code).catch(() => {
        console.warn('[Detail] 自动刷新失败，停止自动刷新');
        if (refreshTimer.current) {
          clearInterval(refreshTimer.current);
          refreshTimer.current = null;
        }
      });
    }, 5000);

    return () => {
      if (refreshTimer.current) {
        clearInterval(refreshTimer.current);
      }
    };
  }, [code]);

  useDidHide(() => {
    if (refreshTimer.current) {
      clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    }
  });

  useDidShow(() => {
    if (!refreshTimer.current && hasLoadedRef.current) {
      refreshTimer.current = setInterval(() => {
        if (!isTradingTime()) return;
        const now = Date.now();
        if (now - lastRequestTimeRef.current < 1000) return;
        lastRequestTimeRef.current = now;
        requestCountRef.current++;
        if (requestCountRef.current % 30 === 0) return;
        fetchFundDetailRef.current(code).catch(() => {
          if (refreshTimer.current) {
            clearInterval(refreshTimer.current);
            refreshTimer.current = null;
          }
        });
      }, 5000);
    }
  });

  usePullDownRefresh(async () => {
    await loadData();
    setTopStocksTick((t) => t + 1);
  });

  useShareAppMessage(() => ({
    title: currentFund
      ? `${currentFund.name} ${currentFund.isUpdated ? '净值' : '估值'} ${formatChangeRate(currentFund.gszzlNum)}`
      : '基金详情 · 实时估值',
    path: `/pages/detail/index?code=${code}`,
  }));

  // 加载重仓股穿透数据
  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    setTopStocksLoading(true);
    setTopStocksError(false);
    fetchFundTopStocks(code)
      .then((res) => {
        if (cancelled) return;
        setTopStocks(res.stocks);
        setTopStocksReportDate(res.reportDate);
      })
      .catch((e) => {
        console.error('[Detail] 获取重仓股失败', e);
        if (!cancelled) setTopStocksError(true);
      })
      .finally(() => {
        if (!cancelled) setTopStocksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code, topStocksTick]);

  const isInWatchlist = checkInWatchlist(code);

  const toggleWatchlist = () => {
    if (!currentFund) return;
    if (isInWatchlist) {
      removeWatchlist(code);
      Taro.showToast({ title: '已取消自选', icon: 'none' });
    } else {
      addWatchlist(code, currentFund.name);
      Taro.showToast({ title: '已添加自选', icon: 'none' });
    }
  };

  // 获取涨跌颜色类
  const getRateColor = (num: number) => getChangeColorClass(num);

  // 持仓编辑
  const openHoldingEditor = () => {
    if (!currentFund) return;
    setSharesInput(holding ? String(holding.shares) : '');
    setCostInput(holding ? String(holding.costNav) : '');
    setHoldingError('');
    setShowHoldingEditor(true);
  };

  const handleSaveHolding = () => {
    const shares = parseFloat(sharesInput);
    const costNav = parseFloat(costInput);
    if (!(shares > 0)) {
      setHoldingError('请输入大于 0 的持有份额');
      return;
    }
    if (!(costNav > 0)) {
      setHoldingError('请输入大于 0 的成本净值');
      return;
    }
    const name = currentFund?.name || '';
    saveHolding({
      code,
      name,
      shares,
      costNav,
      updatedAt: Date.now(),
    });
    if (!checkInWatchlist(code) && name) {
      addWatchlist(code, name);
    }
    setShowHoldingEditor(false);
    Taro.showToast({ title: '持仓已保存', icon: 'success' });
  };

  const handleRemoveHolding = () => {
    Taro.showModal({
      title: '清除持仓',
      content: '确定要清除该基金的持仓记录吗？',
      success: (res) => {
        if (res.confirm) {
          removeHolding(code);
          setShowHoldingEditor(false);
          Taro.showToast({ title: '已清除持仓', icon: 'none' });
        }
      },
    });
  };

  const goDca = () => {
    Taro.navigateTo({
      url: `/pages/dca/index?code=${code}&name=${encodeURIComponent(currentFund?.name || '')}`,
    });
  };

  // 获取过滤后的历史数据（从新到旧，用于列表）
  const getFilteredHistory = (): FundHistoryNav[] => {
    if (!fundHistoryNav.length) return [];
    const now = new Date();
    let daysAgo = 0;
    switch (historyTab) {
      case '1w': daysAgo = 7; break;
      case '1m': daysAgo = 30; break;
      case '3m': daysAgo = 90; break;
      case '6m': daysAgo = 180; break;
      case '1y': daysAgo = 365; break;
      default: daysAgo = 30;
    }
    const cutoff = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
    const filtered = fundHistoryNav.filter((item) => new Date(item.date) >= cutoff);
    console.log(`[Detail] 历史净值: 总${fundHistoryNav.length}条, 过滤后${filtered.length}条, tab=${historyTab}`);
    return filtered;
  };

  // 获取过滤后的历史数据（从旧到新，用于走势图）
  const getFilteredHistoryForChart = (): FundHistoryNav[] => {
    return [...getFilteredHistory()].reverse();
  };

  // 区间涨跌
  const getPeriodChange = () => {
    const data = getFilteredHistory();
    if (data.length < 2) return null;
    const first = data[0].nav;
    const last = data[data.length - 1].nav;
    const change = ((last - first) / first) * 100;
    const maxNav = Math.max(...data.map((d) => d.nav));
    const minNav = Math.min(...data.map((d) => d.nav));
    return { change, maxNav, minNav };
  };

  const historyTabs = [
    { label: '近1周', value: '1w' },
    { label: '近1月', value: '1m' },
    { label: '近3月', value: '3m' },
    { label: '近半年', value: '6m' },
    { label: '近1年', value: '1y' },
  ];

  if (error && !detailLoading) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <ErrorRetry onRetry={loadData} />
      </View>
    );
  }

  if (detailLoading && !currentFund) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <View className={styles.loadingCenter}>
          <Text className={styles.loadingText}>加载中...</Text>
        </View>
      </View>
    );
  }

  const rateNum = currentFund!.gszzlNum;
  const periodChange = getPeriodChange();
  const holdingMetrics = holding ? calcHoldingMetrics(currentFund!, holding) : null;

  // 估值分时与准确度复盘
  const snapshots = getTodayEstimateSnapshots(code);
  const lastSnapshot = snapshots.length ? snapshots[snapshots.length - 1] : null;
  const estimateBias = lastSnapshot ? rateNum - lastSnapshot.rate : 0;
  const trendMax = snapshots.length ? Math.max(...snapshots.map((s) => s.nav)) : 0;
  const trendMin = snapshots.length ? Math.min(...snapshots.map((s) => s.nav)) : 0;
  const trendLastRate = lastSnapshot ? lastSnapshot.rate : 0;
  const trendLabels = snapshots.length >= 2
    ? [snapshots[0].time, snapshots[Math.floor((snapshots.length - 1) / 2)].time, snapshots[snapshots.length - 1].time]
    : ['', '', ''];

  // 重仓股统计
  const topTenStocks = topStocks.slice(0, 10);
  const stocksTotalWeight = topTenStocks.reduce((acc, s) => acc + s.weight, 0);
  const stocksTop3Weight = topTenStocks.slice(0, 3).reduce((acc, s) => acc + s.weight, 0);
  const stocksContribution = topTenStocks.reduce(
    (acc, s) => acc + (s.changeRate != null ? (s.weight * s.changeRate) / 100 : 0),
    0
  );

  return (
    <View className={`${styles.page} ${themeClass}`}>
        {/* 基础信息 */}
        <View className={styles.header}>
          <View className={styles.nameRow}>
            <Text className={styles.fundName}>{currentFund!.name}</Text>
            {currentFund!.isUpdated && (
              <Text className={styles.updatedTag}>已更新</Text>
            )}
          </View>
          <View className={styles.tagRow}>
            <Text className={styles.codeTag}>{currentFund!.code}</Text>
            {currentFund!.fundType && (
              <Text className={styles.typeTag}>{currentFund!.fundType}</Text>
            )}
          </View>
        </View>

        {/* 实时估值核心卡片 */}
        <View className={styles.estimateCard}>
          <View className={styles.estimateMain}>
            <Text className={styles.estimateLabel}>{currentFund!.isUpdated ? '实际涨跌幅' : '估算涨跌幅'}</Text>
            <Text className={`${styles.estimateValue} ${getRateColor(rateNum)}`}>
              {formatChangeRate(rateNum)}
            </Text>
          </View>
          <View className={styles.estimateRow}>
            <View className={styles.estimateItem}>
              <Text className={styles.itemLabel}>{currentFund!.isUpdated ? '最新净值' : '估算净值'}</Text>
              <Text className={`${styles.itemValue} ${getRateColor(rateNum)}`}>
                {currentFund!.gsz || '--'}
              </Text>
            </View>
            <View className={styles.estimateItem}>
              <Text className={styles.itemLabel}>{currentFund!.isUpdated ? '实际涨跌额' : '估算涨跌额'}</Text>
              <Text className={`${styles.itemValue} ${getRateColor(rateNum)}`}>
                {formatChangeAmount(rateNum * 0.01 * parseFloat(currentFund!.dwjz || '1'))}
              </Text>
            </View>
          </View>
          <View className={styles.estimateMeta}>
            <View className={styles.metaRow}>
              {currentFund!.isUpdated ? (
                <Text className={styles.metaText}>净值日期：{currentFund!.jzrq}</Text>
              ) : (
                <Text className={styles.metaText}>上一交易日净值：{currentFund!.dwjz}</Text>
              )}
              {currentFund!.gztime && (
                <Text className={styles.metaText}>{currentFund!.isUpdated ? '净值更新' : '估值更新'}：{currentFund!.gztime}</Text>
              )}
            </View>
          </View>
          {!currentFund!.isUpdated && (
            <View className={styles.disclaimerBar}>
              <Text className={styles.disclaimerText}>
                估值为盘中估算值，仅供参考，不构成投资建议，最终净值以基金公司晚间公布为准
              </Text>
            </View>
          )}
        </View>

        {/* 我的持仓 */}
        {holding && (
          <View className={styles.holdingCard}>
            <View className={styles.holdingHeader}>
              <Text className={styles.holdingTitle}>我的持仓</Text>
              <Text className={styles.holdingEdit} onClick={openHoldingEditor}>编辑</Text>
            </View>
            {holdingMetrics ? (
              <>
                <View className={styles.holdingMain}>
                  <View>
                    <Text className={styles.holdingLabel}>累计收益</Text>
                    <Text className={`${styles.holdingProfit} ${getRateColor(holdingMetrics.totalProfit)}`}>
                      {formatSignedMoney(holdingMetrics.totalProfit)}
                    </Text>
                  </View>
                  <Text className={`${styles.holdingRateTag} ${getRateColor(holdingMetrics.totalProfitRate)}`}>
                    {formatChangeRate(holdingMetrics.totalProfitRate)}
                  </Text>
                </View>
                <View className={styles.holdingGrid}>
                  <View className={styles.holdingItem}>
                    <Text className={styles.holdingItemLabel}>持仓市值</Text>
                    <Text className={styles.holdingItemValue}>{formatMoney(holdingMetrics.marketValue)}</Text>
                  </View>
                  <View className={styles.holdingItem}>
                    <Text className={styles.holdingItemLabel}>持仓成本</Text>
                    <Text className={styles.holdingItemValue}>{formatMoney(holdingMetrics.costAmount)}</Text>
                  </View>
                  <View className={styles.holdingItem}>
                    <Text className={styles.holdingItemLabel}>当日估算</Text>
                    <Text className={`${styles.holdingItemValue} ${getRateColor(holdingMetrics.todayProfit)}`}>
                      {formatSignedMoney(holdingMetrics.todayProfit)}
                    </Text>
                  </View>
                </View>
                <Text className={styles.holdingMeta}>
                  持有 {formatMoney(holding.shares, 2)} 份 · 成本净值 {holding.costNav.toFixed(4)}
                </Text>
              </>
            ) : (
              <Text className={styles.holdingMeta}>当前暂无有效估值，暂无法计算持仓收益</Text>
            )}
          </View>
        )}

        {/* 当日估值走势与准确度复盘 */}
        <View className={styles.trendCard}>
          <View className={styles.holdingHeader}>
            <Text className={styles.holdingTitle}>当日估值走势</Text>
            <Text className={styles.trendHint}>
              {snapshots.length > 1 ? `已记录 ${snapshots.length} 个点` : '盘中自动记录'}
            </Text>
          </View>

          {snapshots.length >= 2 ? (
            <>
              <Text className={styles.trendRange}>
                最高 {trendMax.toFixed(4)} · 最低 {trendMin.toFixed(4)}
              </Text>
              <MiniLineChart
                data={snapshots.map((s) => s.nav)}
                width={620}
                height={280}
                baseline={snapshots[0].nav}
                baselineColor={palette.baseline}
                color={trendLastRate >= 0 ? palette.rise : palette.fall}
                fill={false}
                showYAxis={false}
                timeLabels={trendLabels}
                dark={theme === 'dark'}
              />
            </>
          ) : (
            <View className={styles.trendEmpty}>
              <Text className={styles.trendEmptyText}>
                盘中打开本页后会自动记录当日估值变化
              </Text>
            </View>
          )}

          <View className={styles.reviewBox}>
            <Text className={styles.reviewTitle}>估值准确度复盘</Text>
            {currentFund!.isUpdated ? (
              lastSnapshot ? (
                <>
                  <View className={styles.reviewGrid}>
                    <View className={styles.reviewItem}>
                      <Text className={styles.reviewLabel}>最后估算</Text>
                      <Text className={`${styles.reviewValue} ${getRateColor(lastSnapshot.rate)}`}>
                        {formatChangeRate(lastSnapshot.rate)}
                      </Text>
                    </View>
                    <View className={styles.reviewItem}>
                      <Text className={styles.reviewLabel}>实际净值涨跌</Text>
                      <Text className={`${styles.reviewValue} ${getRateColor(rateNum)}`}>
                        {formatChangeRate(rateNum)}
                      </Text>
                    </View>
                    <View className={styles.reviewItem}>
                      <Text className={styles.reviewLabel}>偏差</Text>
                      <Text className={styles.reviewValue}>
                        {estimateBias > 0 ? '+' : ''}{estimateBias.toFixed(2)}%
                      </Text>
                    </View>
                  </View>
                  <Text className={styles.reviewTip}>
                    偏差 = 实际净值涨跌幅 − 最后估算涨跌幅
                  </Text>
                </>
              ) : (
                <Text className={styles.reviewTip}>
                  今日未记录盘中估值，无法复盘；下次交易时段打开详情页即可自动记录
                </Text>
              )
            ) : (
              <Text className={styles.reviewTip}>
                晚间净值公布后，将自动对比“最后估算”与“实际净值涨跌”的偏差
              </Text>
            )}
          </View>
        </View>

        {/* 重仓股穿透 */}
        <View className={styles.stocksCard}>
          <View className={styles.holdingHeader}>
            <Text className={styles.holdingTitle}>重仓股穿透</Text>
            <Text className={styles.trendHint}>
              {topStocksReportDate ? `报告期 ${topStocksReportDate}` : ''}
            </Text>
          </View>

          {topStocksLoading ? (
            <Text className={styles.holdingMeta}>正在加载重仓股...</Text>
          ) : topStocksError ? (
            <Text className={styles.holdingMeta}>重仓股加载失败，下拉刷新重试</Text>
          ) : topTenStocks.length === 0 ? (
            <Text className={styles.holdingMeta}>暂无重仓股数据（指数型、债券型基金可能不披露）</Text>
          ) : (
            <>
              <View className={styles.stocksHeaderRow}>
                <Text className={styles.stockColName}>股票名称</Text>
                <Text className={styles.stockColWeight}>占净值</Text>
                <Text className={styles.stockColRate}>当日涨跌</Text>
              </View>
              {topTenStocks.map((stock) => (
                <View key={`${stock.code}_${stock.name}`} className={styles.stockRow}>
                  <View className={styles.stockInfo}>
                    <Text className={styles.stockName}>{stock.name}</Text>
                    <Text className={styles.stockCode}>
                      {stock.code}
                      {stock.industry ? ` · ${stock.industry}` : ''}
                      {stock.changeType ? ` · ${stock.changeType}` : ''}
                    </Text>
                  </View>
                  <Text className={styles.stockWeight}>{stock.weight.toFixed(2)}%</Text>
                  <Text className={`${styles.stockRate} ${stock.changeRate != null ? getRateColor(stock.changeRate) : ''}`}>
                    {stock.changeRate != null ? formatChangeRate(stock.changeRate) : '--'}
                  </Text>
                </View>
              ))}
              <View className={styles.stocksSummary}>
                <Text className={styles.stocksSummaryText}>
                  前十大重仓合计占净值 {stocksTotalWeight.toFixed(2)}%，前三大合计 {stocksTop3Weight.toFixed(2)}%
                </Text>
                <Text className={styles.stocksSummaryText}>
                  按重仓股当日表现估算贡献{' '}
                  <Text className={`${styles.stocksContribution} ${getRateColor(stocksContribution)}`}>
                    {stocksContribution > 0 ? '+' : ''}{stocksContribution.toFixed(2)}%
                  </Text>
                </Text>
                <Text className={styles.stocksSummaryHint}>
                  重仓股涨跌为实时行情，实际估值还会受其余持仓、汇率及调仓影响
                </Text>
              </View>
            </>
          )}
        </View>

        {/* 历史净值走势 */}
        <View className={styles.chartSection}>
          <View className={styles.chartHeaderRow}>
            <Text className={styles.sectionTitle}>历史净值走势</Text>
            <Text className={styles.dcaEntry} onClick={goDca}>定投回测 ›</Text>
          </View>
          <View className={styles.historyTabs}>
            {historyTabs.map((tab) => (
              <View
                key={tab.value}
                className={`${styles.historyTab} ${historyTab === tab.value ? styles.activeHistoryTab : ''}`}
                onClick={() => setHistoryTab(tab.value)}
              >
                <Text className={styles.historyTabText}>{tab.label}</Text>
              </View>
            ))}
          </View>

          {/* 区间统计 */}
          {periodChange && (
            <View className={styles.periodStats}>
              <View className={styles.statItem}>
                <Text className={styles.statLabel}>区间涨跌幅</Text>
                <Text className={`${styles.statValue} ${getRateColor(periodChange.change)}`}>
                  {formatChangeRate(periodChange.change)}
                </Text>
              </View>
              <View className={styles.statItem}>
                <Text className={styles.statLabel}>最高净值</Text>
                <Text className={styles.statValue}>{formatNav(periodChange.maxNav)}</Text>
              </View>
              <View className={styles.statItem}>
                <Text className={styles.statLabel}>最低净值</Text>
                <Text className={styles.statValue}>{formatNav(periodChange.minNav)}</Text>
              </View>
            </View>
          )}

          {/* 历史净值走势图 */}
          {getFilteredHistory().length > 1 && (
            <MiniLineChart
              data={getFilteredHistoryForChart().map((d) => d.nav)}
              width={630}
              height={300}
              color={palette.primary}
              showYAxis
              fill={false}
              dark={theme === 'dark'}
            />
          )}

          {/* 历史净值列表 */}
          <View className={styles.historyList}>
            <View className={styles.historyListHeader}>
              <Text className={styles.historyListHeaderCell}>日期</Text>
              <Text className={styles.historyListHeaderCell}>净值</Text>
              <Text className={styles.historyListHeaderCell}>日涨幅</Text>
            </View>
            {getFilteredHistory().map((item) => (
              <View key={item.date} className={styles.historyListItem}>
                <Text className={styles.historyListCell}>{item.date}</Text>
                <Text className={styles.historyListCell}>{formatNav(item.nav)}</Text>
                <Text className={`${styles.historyListCell} ${getRateColor(item.changeRate)}`}>
                  {formatChangeRate(item.changeRate)}
                </Text>
              </View>
            ))}
            {getFilteredHistory().length === 0 && (
              <View className={styles.emptyWrap}>
                <Text className={styles.emptyText}>暂无历史净值数据</Text>
              </View>
            )}
          </View>
        </View>

        {/* 基金档案 */}
        <View className={styles.infoSection}>
          <View
            className={styles.infoHeader}
            onClick={() => setShowFundInfo(!showFundInfo)}
          >
            <Text className={styles.sectionTitle}>基金档案</Text>
            <Text className={styles.expandIcon}>{showFundInfo ? '▲' : '▼'}</Text>
          </View>
          {showFundInfo && (
            <View className={styles.infoList}>
              <View className={styles.infoItem}>
                <Text className={styles.infoLabel}>基金代码</Text>
                <Text className={styles.infoValue}>{currentFund!.code}</Text>
              </View>
              <View className={styles.infoItem}>
                <Text className={styles.infoLabel}>基金类型</Text>
                <Text className={styles.infoValue}>{currentFund!.fundType || '暂无'}</Text>
              </View>
              <View className={styles.infoItem}>
                <Text className={styles.infoLabel}>上一交易日净值</Text>
                <Text className={styles.infoValue}>{currentFund!.dwjz}</Text>
              </View>
              <View className={styles.infoItem}>
                <Text className={styles.infoLabel}>净值日期</Text>
                <Text className={styles.infoValue}>{currentFund!.jzrq || '暂无'}</Text>
              </View>
            </View>
          )}
        </View>

        <View className={styles.bottomSpacer} />

      {/* 底部操作栏 */}
      <View className={styles.bottomBar}>
        <Button
          className={`${styles.watchlistBtn} ${isInWatchlist ? styles.removeBtn : ''}`}
          onClick={toggleWatchlist}
        >
          <Text className={styles.watchlistBtnText}>
            {isInWatchlist ? '取消自选' : '加自选'}
          </Text>
        </Button>
        <Button className={styles.holdingBtn} onClick={openHoldingEditor}>
          <Text className={styles.holdingBtnText}>{holding ? '编辑持仓' : '记持仓'}</Text>
        </Button>
        <Button className={styles.shareBtn} openType="share">
          <Text className={styles.shareBtnText}>分享</Text>
        </Button>
      </View>

      {/* 持仓编辑弹层 */}
      {showHoldingEditor && (
        <View className={styles.sheetMask} onClick={() => setShowHoldingEditor(false)}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <Text className={styles.sheetTitle}>记录持仓</Text>
            <Text className={styles.sheetDesc}>填写持有份额和成本净值，自动估算收益</Text>

            <View className={styles.inputRow}>
              <Text className={styles.inputLabel}>持有份额（份）</Text>
              <Input
                className={styles.inputBox}
                type="digit"
                value={sharesInput}
                placeholder="例如 1000"
                placeholderClass={styles.inputPlaceholder}
                onInput={(e) => {
                  setSharesInput(e.detail.value);
                  setHoldingError('');
                }}
              />
            </View>
            <View className={styles.inputRow}>
              <Text className={styles.inputLabel}>成本净值</Text>
              <Input
                className={styles.inputBox}
                type="digit"
                value={costInput}
                placeholder="例如 1.2345"
                placeholderClass={styles.inputPlaceholder}
                onInput={(e) => {
                  setCostInput(e.detail.value);
                  setHoldingError('');
                }}
              />
            </View>

            {holdingError && <Text className={styles.inputError}>{holdingError}</Text>}

            <View className={styles.sheetActions}>
              {holding && (
                <View className={styles.sheetDangerBtn} onClick={handleRemoveHolding}>
                  <Text className={styles.sheetDangerText}>清除</Text>
                </View>
              )}
              <View className={styles.sheetPrimaryBtn} onClick={handleSaveHolding}>
                <Text className={styles.sheetPrimaryText}>保存</Text>
              </View>
            </View>
            <View className={styles.sheetCancel} onClick={() => setShowHoldingEditor(false)}>
              <Text className={styles.sheetCancelText}>取消</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

export default DetailPage;
