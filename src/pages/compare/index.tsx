import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, { useShareAppMessage } from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import { fetchFundHistoryNav } from '@/services/fund';
import { type FundHistoryNav } from '@/types/fund';
import { formatChangeRate, getChangeColorClass } from '@/utils/format';
import { useTheme } from '@/utils/theme';
import CompareChart, { type CompareSeries } from '@/components/CompareChart';
import ErrorRetry from '@/components/ErrorRetry';
import styles from './index.module.scss';

interface SelectedFund {
  code: string;
  name: string;
}

const PERIODS = [
  { label: '近1月', value: '1m', days: 30 },
  { label: '近3月', value: '3m', days: 90 },
  { label: '近6月', value: '6m', days: 180 },
  { label: '近1年', value: '1y', days: 365 },
];

const MAX_COMPARE = 3;

const pad2 = (n: number) => String(n).padStart(2, '0');

const formatDate = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const ComparePage: React.FC = () => {
  const theme = useTheme();
  const themeClass = theme === 'dark' ? 'theme-dark' : '';
  const watchlist = useFundStore((s) => s.watchlist);
  const searchResult = useFundStore((s) => s.searchResult);
  const searchLoading = useFundStore((s) => s.searchLoading);
  const search = useFundStore((s) => s.search);

  const [selectedFunds, setSelectedFunds] = useState<SelectedFund[]>([]);
  const [periodValue, setPeriodValue] = useState('3m');
  const [keyword, setKeyword] = useState('');
  const [histories, setHistories] = useState<Record<string, FundHistoryNav[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useShareAppMessage(() => ({
    title: '基金对比 · 收益、回撤、波动率一目了然',
    path: '/pages/compare/index',
  }));

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  const codesKey = selectedFunds.map((f) => f.code).join(',');

  useEffect(() => {
    if (selectedFunds.length < 2) {
      setHistories({});
      setLoading(false);
      setError(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(false);
      try {
        const results = await Promise.all(
          selectedFunds.map(async (fund) => {
            const items = await fetchFundHistoryNav(fund.code);
            return { code: fund.code, items };
          })
        );
        if (cancelled) return;
        const next: Record<string, FundHistoryNav[]> = {};
        results.forEach(({ code, items }) => {
          next[code] = [...items].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
        });
        setHistories(next);
      } catch (e) {
        console.error('[Compare] 加载历史净值失败', e);
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [codesKey, reloadTick]);

  const toggleFund = (fund: SelectedFund) => {
    setSelectedFunds((prev) => {
      if (prev.some((f) => f.code === fund.code)) {
        return prev.filter((f) => f.code !== fund.code);
      }
      if (prev.length >= MAX_COMPARE) {
        Taro.showToast({ title: `最多对比 ${MAX_COMPARE} 只基金`, icon: 'none' });
        return prev;
      }
      return [...prev, fund];
    });
  };

  const handleKeywordInput = (value: string) => {
    setKeyword(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    const kw = value.trim();
    if (!kw) return;
    debounceTimer.current = setTimeout(() => {
      search(kw);
    }, 500);
  };

  const comparison = useMemo(() => {
    if (selectedFunds.length < 2 || loading || error) return null;
    const period = PERIODS.find((p) => p.value === periodValue) || PERIODS[1];

    const sortedByCode: Record<string, FundHistoryNav[]> = {};
    let latestDate = '';
    selectedFunds.forEach((fund) => {
      const items = (histories[fund.code] || []).filter((it) => it.date && it.nav > 0);
      const sorted = [...items].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      sortedByCode[fund.code] = sorted;
      if (sorted.length && sorted[sorted.length - 1].date > latestDate) {
        latestDate = sorted[sorted.length - 1].date;
      }
    });
    if (!latestDate) return null;

    const latestTime = new Date(latestDate.replace(/-/g, '/')).getTime();
    const cutoffStr = formatDate(new Date(latestTime - period.days * 24 * 60 * 60 * 1000));

    const filtered: Record<string, FundHistoryNav[]> = {};
    const dateSet = new Set<string>();
    selectedFunds.forEach((fund) => {
      const arr = (sortedByCode[fund.code] || []).filter((it) => it.date >= cutoffStr);
      filtered[fund.code] = arr;
      arr.forEach((it) => dateSet.add(it.date));
    });
    const dates = Array.from(dateSet).sort();
    if (dates.length < 2) return null;

    const colors =
      theme === 'dark'
        ? ['#ff9a4d', '#60a5fa', '#a78bfa']
        : ['#f97316', '#3b82f6', '#8b5cf6'];

    const series: CompareSeries[] = [];
    const stats: Array<{
      code: string;
      name: string;
      color: string;
      periodReturn: number;
      maxDrawdown: number;
      volatility: number;
      latestNav: number;
    }> = [];

    selectedFunds.forEach((fund, index) => {
      const arr = filtered[fund.code] || [];
      if (arr.length < 2) return;
      const baseNav = arr[0].nav;
      let ptr = 0;
      let lastNav = arr[0].nav;
      const values = dates.map((date) => {
        while (ptr < arr.length && arr[ptr].date <= date) {
          lastNav = arr[ptr].nav;
          ptr += 1;
        }
        return ((lastNav / baseNav) - 1) * 100;
      });

      let peak = arr[0].nav;
      let maxDrawdown = 0;
      const dailyReturns: number[] = [];
      for (let i = 0; i < arr.length; i += 1) {
        const nav = arr[i].nav;
        if (nav > peak) peak = nav;
        const dd = ((nav - peak) / peak) * 100;
        if (dd < maxDrawdown) maxDrawdown = dd;
        if (i > 0 && arr[i - 1].nav > 0) {
          dailyReturns.push(nav / arr[i - 1].nav - 1);
        }
      }
      const mean = dailyReturns.length
        ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length
        : 0;
      const variance = dailyReturns.length
        ? dailyReturns.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / dailyReturns.length
        : 0;
      const volatility = Math.sqrt(variance) * Math.sqrt(250) * 100;
      const latestNav = arr[arr.length - 1].nav;
      const color = colors[index % colors.length];

      series.push({ name: fund.name, color, values });
      stats.push({
        code: fund.code,
        name: fund.name,
        color,
        periodReturn: (latestNav / baseNav - 1) * 100,
        maxDrawdown,
        volatility,
        latestNav,
      });
    });

    if (series.length === 0) return null;
    return { dates, series, stats };
  }, [selectedFunds, histories, periodValue, loading, error, theme]);

  const isSelected = (code: string) => selectedFunds.some((f) => f.code === code);

  const renderCandidate = (code: string, name: string, extra?: string) => {
    const active = isSelected(code);
    return (
      <View
        key={code}
        className={`${styles.candidateItem} ${active ? styles.candidateActive : ''}`}
        onClick={() => toggleFund({ code, name })}
      >
        <View className={styles.candidateInfo}>
          <Text className={styles.candidateName}>{name}</Text>
          <Text className={styles.candidateCode}>
            {code}{extra ? ` · ${extra}` : ''}
          </Text>
        </View>
        <View className={`${styles.candidateCheck} ${active ? styles.candidateCheckActive : ''}`}>
          <Text className={styles.candidateCheckText}>{active ? '✓' : '+'}</Text>
        </View>
      </View>
    );
  };

  return (
    <View className={`${styles.page} ${themeClass}`}>
      {/* 已选基金 */}
      <View className={styles.headerCard}>
        <Text className={styles.pageTitle}>基金对比</Text>
        <Text className={styles.pageDesc}>选择 2~3 只基金，对比区间收益、回撤与走势</Text>
        {selectedFunds.length > 0 ? (
          <View className={styles.selectedList}>
            {selectedFunds.map((fund) => (
              <View key={fund.code} className={styles.selectedChip}>
                <Text className={styles.selectedName}>{fund.name}</Text>
                <Text className={styles.selectedRemove} onClick={() => toggleFund(fund)}>✕</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text className={styles.selectedEmpty}>暂未选择基金</Text>
        )}
      </View>

      {/* 选择基金 */}
      {selectedFunds.length < MAX_COMPARE && (
        <View className={styles.pickerCard}>
          <View className={styles.searchBox}>
            <Input
              className={styles.searchInput}
              type="text"
              value={keyword}
              placeholder="搜索基金名称或代码添加"
              placeholderClass={styles.searchPlaceholder}
              onInput={(e) => handleKeywordInput(e.detail.value)}
            />
            {keyword && (
              <Text className={styles.searchClear} onClick={() => setKeyword('')}>✕</Text>
            )}
          </View>

          <View className={styles.pickerHeader}>
            <Text className={styles.sectionTitle}>{keyword.trim() ? '搜索结果' : '我的自选'}</Text>
            <Text className={styles.pickerHint}>
              {keyword.trim() ? '' : '点击下方基金加入对比'}
            </Text>
          </View>

          {keyword.trim() ? (
            searchLoading ? (
              <View className={styles.pickerEmpty}><Text className={styles.pickerEmptyText}>搜索中...</Text></View>
            ) : searchResult.length === 0 ? (
              <View className={styles.pickerEmpty}><Text className={styles.pickerEmptyText}>未找到相关基金</Text></View>
            ) : (
              searchResult.slice(0, 8).map((item) => renderCandidate(item.code, item.name, item.type))
            )
          ) : watchlist.length === 0 ? (
            <View className={styles.pickerEmpty}>
              <Text className={styles.pickerEmptyText}>自选为空，可搜索基金添加对比</Text>
            </View>
          ) : (
            watchlist.map((item) => renderCandidate(item.code, item.name))
          )}
        </View>
      )}

      {selectedFunds.length === MAX_COMPARE && (
        <View className={styles.tipRow}>
          <Text className={styles.tipText}>已选择 3 只基金，移除一只后可继续添加</Text>
        </View>
      )}

      {selectedFunds.length < 2 && (
        <View className={styles.hintCard}>
          <Text className={styles.hintText}>
            {selectedFunds.length === 0 ? '请先在上方选择基金' : '再选择 1 只基金即可开始对比'}
          </Text>
        </View>
      )}

      {/* 对比结果 */}
      {selectedFunds.length >= 2 && (
        <View className={styles.resultSection}>
          <View className={styles.periodRow}>
            {PERIODS.map((period) => (
              <View
                key={period.value}
                className={`${styles.periodTab} ${periodValue === period.value ? styles.periodTabActive : ''}`}
                onClick={() => setPeriodValue(period.value)}
              >
                <Text className={styles.periodText}>{period.label}</Text>
              </View>
            ))}
          </View>

          {loading ? (
            <View className={styles.stateCard}>
              <Text className={styles.stateText}>正在加载历史净值...</Text>
            </View>
          ) : error ? (
            <ErrorRetry onRetry={() => setReloadTick((t) => t + 1)} />
          ) : comparison ? (
            <>
              <View className={styles.chartCard}>
                <View className={styles.chartHeader}>
                  <Text className={styles.sectionTitle}>区间收益走势</Text>
                  <Text className={styles.chartUnit}>累计收益率 %</Text>
                </View>
                <CompareChart
                  series={comparison.series}
                  dates={comparison.dates}
                  height={400}
                  dark={theme === 'dark'}
                />
              </View>

              {comparison.stats.map((stat) => (
                <View key={stat.code} className={styles.statsCard}>
                  <View className={styles.statsHeader}>
                    <View className={styles.statsDot} style={`background:${stat.color}`} />
                    <Text className={styles.statsName}>{stat.name}</Text>
                    <Text className={styles.statsCode}>{stat.code}</Text>
                  </View>
                  <View className={styles.statsGrid}>
                    <View className={styles.statItem}>
                      <Text className={styles.statLabel}>区间收益</Text>
                      <Text className={`${styles.statValue} ${getChangeColorClass(stat.periodReturn)}`}>
                        {formatChangeRate(stat.periodReturn)}
                      </Text>
                    </View>
                    <View className={styles.statItem}>
                      <Text className={styles.statLabel}>最大回撤</Text>
                      <Text className={`${styles.statValue} ${styles.drawdown}`}>
                        -{Math.abs(stat.maxDrawdown).toFixed(2)}%
                      </Text>
                    </View>
                    <View className={styles.statItem}>
                      <Text className={styles.statLabel}>年化波动率</Text>
                      <Text className={styles.statValue}>{stat.volatility.toFixed(2)}%</Text>
                    </View>
                  </View>
                  <Text className={styles.latestNav}>最新净值 {stat.latestNav.toFixed(4)}</Text>
                </View>
              ))}

              <View className={styles.disclaimer}>
                <Text className={styles.disclaimerText}>
                  历史收益不代表未来表现，对比数据仅供参考，不构成投资建议
                </Text>
              </View>
            </>
          ) : (
            <View className={styles.stateCard}>
              <Text className={styles.stateText}>所选基金区间净值数据不足，暂时无法对比</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

export default ComparePage;
