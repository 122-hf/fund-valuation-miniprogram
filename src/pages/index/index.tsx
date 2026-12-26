import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { usePullDownRefresh, useDidShow, useDidHide, useShareAppMessage } from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import { fetchMarketFlowSummary, type MarketFlowSummary } from '@/services/fund';
import { getChangeColorClass } from '@/utils/format';
import IndexCard from '@/components/IndexCard';
import MarketOverview from '@/components/MarketOverview';
import { HomeSkeleton } from '@/components/Skeleton';
import ErrorRetry from '@/components/ErrorRetry';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

/** 格式化资金流向数值（元 → 亿） */
const formatFlowValue = (value: number): string => {
  const yi = value / 1e8;
  const prefix = yi > 0 ? '+' : '';
  return `${prefix}${yi.toFixed(2)}亿`;
};

/** 当前时间 HH:mm */
const formatClock = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** 根据时间判断 A 股交易状态 */
const getMarketStatus = (): { label: string; live: boolean } => {
  const now = new Date();
  const weekday = now.getDay();
  const t = now.getHours() * 60 + now.getMinutes();
  if (weekday === 0 || weekday === 6) return { label: '休市', live: false };
  if ((t >= 9 * 60 + 30 && t <= 11 * 60 + 30) || (t >= 13 * 60 && t <= 15 * 60)) {
    return { label: '交易中', live: true };
  }
  if (t > 15 * 60) return { label: '已收盘', live: false };
  return { label: '未开盘', live: false };
};

const HomePage: React.FC = () => {
  const indexData = useFundStore((s) => s.indexData);
  const fetchIndex = useFundStore((s) => s.fetchIndex);
  const themeClass = useThemeClass();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [marketFlow, setMarketFlow] = useState<MarketFlowSummary | null>(null);
  const [lastUpdated, setLastUpdated] = useState('');
  const [marketRefreshKey, setMarketRefreshKey] = useState(0);
  const [pageVisible, setPageVisible] = useState(true);
  const indexTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimerRef = useRef<(() => void) | null>(null);
  const firstShowRef = useRef(true);

  const loadData = useCallback(async () => {
    try {
      setError(false);
      // 获取大盘数据
      await fetchIndex();
      setLastUpdated(formatClock(new Date()));
      // 获取大盘资金流向
      fetchMarketFlowSummary().then(setMarketFlow).catch(() => {});
    } catch (e) {
      console.error('[Index] loadData error', e);
      // 没有可展示的历史数据时进入错误重试页，避免展示空白或假数据
      if (useFundStore.getState().indexData.length === 0) {
        setError(true);
      }
    } finally {
      setLoading(false);
      Taro.stopPullDownRefresh();
    }
  }, []);

  useEffect(() => {
    loadData();
    // 定时轮询：交易时间 60 秒
    const refreshData = () => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const weekday = now.getDay();
      if (weekday >= 1 && weekday <= 5) {
        const t = h * 60 + m;
        // 交易时间 9:15-15:05：刷新大盘+资金流向
        if (t >= 9 * 60 + 15 && t <= 15 * 60 + 5) {
          fetchIndex()
            .then(() => setLastUpdated(formatClock(new Date())))
            .catch(() => {});
          fetchMarketFlowSummary().then(setMarketFlow).catch(() => {});
        }
      }
    };

    // 根据时间段设置不同的刷新间隔
    const getRefreshInterval = () => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const t = h * 60 + m;
      // 净值更新时段 18:00-23:00：15秒刷新一次（最快获取最新净值）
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
      if (indexTimer.current) clearInterval(indexTimer.current);
      const interval = getRefreshInterval();
      indexTimer.current = setInterval(() => {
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
      if (indexTimer.current) clearInterval(indexTimer.current);
      indexTimer.current = null;
      startTimerRef.current = null;
    };
  }, []);

  usePullDownRefresh(async () => {
    await loadData();
    setMarketRefreshKey((k) => k + 1);
  });

  // 返回首页（切换 Tab / 从其他页面返回）时刷新行情与资讯，并恢复轮询
  useDidShow(() => {
    setPageVisible(true);
    if (firstShowRef.current) {
      firstShowRef.current = false;
      return;
    }
    loadData();
    setMarketRefreshKey((k) => k + 1);
    startTimerRef.current?.();
  });

  // 离开首页时暂停轮询，避免后台无效请求与耗电
  useDidHide(() => {
    setPageVisible(false);
    if (indexTimer.current) {
      clearInterval(indexTimer.current);
      indexTimer.current = null;
    }
  });

  useShareAppMessage(() => ({
    title: '基金估值 · 实时估算涨跌与财经要闻',
    path: '/pages/index/index',
  }));

  const goSearch = () => {
    Taro.navigateTo({ url: '/pages/search/index' });
  };

  const goFlow = () => {
    Taro.navigateTo({ url: '/pages/flow/index' });
  };

  const goDca = () => {
    Taro.navigateTo({ url: '/pages/dca/index' });
  };

  const goCompare = () => {
    Taro.navigateTo({ url: '/pages/compare/index' });
  };

  const goIndexDetail = (item: { code: string; name: string }) => {
    Taro.navigateTo({ url: `/pages/index-detail/index?code=${item.code}&name=${encodeURIComponent(item.name)}` });
  };

  if (error && !loading) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <ErrorRetry onRetry={loadData} />
      </View>
    );
  }

  const marketStatus = getMarketStatus();
  const avgRate = indexData.length
    ? indexData.reduce((sum, item) => sum + item.changeRate, 0) / indexData.length
    : 0;
  const marketTone = avgRate > 0 ? 'up' : avgRate < 0 ? 'down' : 'flat';
  const mainNetInflow = marketFlow ? marketFlow.institutional + marketFlow.mainForce : 0;
  const flowItems = marketFlow
    ? [
        { label: '超大单', tag: '机构', value: marketFlow.institutional },
        { label: '大单', tag: '大户', value: marketFlow.mainForce },
        { label: '中单', tag: '中户', value: marketFlow.largeRetail },
        { label: '小单', tag: '散户', value: marketFlow.smallRetail },
      ]
    : [];

  return (
    <View className={`${styles.page} ${themeClass}`}>
        {/* Hero 头部：搜索 + 大盘指数 */}
        <View className={styles.hero}>
          <View className={styles.heroDecor1} />
          <View className={styles.heroDecor2} />

          <View className={styles.searchWrap}>
            <View className={styles.searchBar} onClick={goSearch}>
              <View className={styles.searchIconWrap}>
                <View className={styles.searchIcon} />
              </View>
              <Text className={styles.searchPlaceholder}>搜索基金代码 / 名称</Text>
              <View className={styles.searchBtn}>
                <Text className={styles.searchBtnText}>搜索</Text>
              </View>
            </View>
          </View>

          {!loading && (
            <View className={styles.indexSection}>
              <View className={styles.indexPanel}>
                <View className={styles.indexHeader}>
                  <View className={styles.indexHeaderLeft}>
                    <View
                      className={`${styles.marketDot} ${
                        marketTone === 'up'
                          ? styles.marketDotUp
                          : marketTone === 'down'
                            ? styles.marketDotDown
                            : styles.marketDotFlat
                      }`}
                    />
                    <Text className={styles.indexHeaderTitle}>大盘指数</Text>
                    <Text
                      className={`${styles.marketStatus} ${marketStatus.live ? styles.marketStatusLive : ''}`}
                    >
                      {marketStatus.label}
                    </Text>
                  </View>
                  {lastUpdated && (
                    <Text className={styles.indexHeaderTime}>更新 {lastUpdated}</Text>
                  )}
                </View>
                <View className={styles.indexRow}>
                  {indexData.map((item) => (
                    <IndexCard key={item.code} data={item} onClick={() => goIndexDetail(item)} />
                  ))}
                </View>
              </View>
            </View>
          )}
        </View>

        {loading ? (
          <HomeSkeleton />
        ) : (
          <>
            {/* 快捷工具入口 */}
            <View className={styles.quickGrid}>
              <View className={styles.quickItem} onClick={goFlow}>
                <View className={`${styles.quickIcon} ${styles.quickIconFlow}`}>
                  <Text className={styles.quickIconText}>流</Text>
                </View>
                <Text className={styles.quickTitle}>板块资金</Text>
                <Text className={styles.quickDesc}>行业主力流向</Text>
              </View>
              <View className={styles.quickItem} onClick={goDca}>
                <View className={`${styles.quickIcon} ${styles.quickIconDca}`}>
                  <Text className={styles.quickIconText}>定</Text>
                </View>
                <Text className={styles.quickTitle}>定投计算</Text>
                <Text className={styles.quickDesc}>按月收益回测</Text>
              </View>
              <View className={styles.quickItem} onClick={goCompare}>
                <View className={`${styles.quickIcon} ${styles.quickIconCompare}`}>
                  <Text className={styles.quickIconText}>比</Text>
                </View>
                <Text className={styles.quickTitle}>基金对比</Text>
                <Text className={styles.quickDesc}>最多 3 只</Text>
              </View>
            </View>

            {/* 大盘资金流向 */}
            {marketFlow && (
              <View className={styles.flowSection}>
                <View className={styles.sectionHeader}>
                  <View className={styles.sectionTitleRow}>
                    <View className={styles.titleAccent} />
                    <Text className={styles.sectionTitle}>大盘资金流向</Text>
                  </View>
                  <Text className={styles.sectionHint}>超大单 + 大单 = 主力</Text>
                </View>
                <View className={styles.flowCard}>
                  <View className={styles.flowMain}>
                    <View className={styles.flowMainInfo}>
                      <Text className={styles.flowMainLabel}>主力净流入</Text>
                      <Text
                        key={`main-${mainNetInflow}`}
                        className={`${styles.flowMainValue} ${getChangeColorClass(mainNetInflow)}`}
                      >
                        {formatFlowValue(mainNetInflow)}
                      </Text>
                    </View>
                    <View
                      className={`${styles.flowMainBadge} ${
                        mainNetInflow >= 0 ? styles.flowBadgeUp : styles.flowBadgeDown
                      }`}
                    >
                      <Text className={styles.flowMainBadgeText}>
                        {mainNetInflow >= 0 ? '净流入' : '净流出'}
                      </Text>
                    </View>
                  </View>
                  <View className={styles.flowGrid}>
                    {flowItems.map((item) => (
                      <View
                        key={item.label}
                        className={`${styles.flowTile} ${
                          item.value >= 0 ? styles.flowTileUp : styles.flowTileDown
                        }`}
                      >
                        <View className={styles.flowTileHead}>
                          <View
                            className={`${styles.flowDot} ${
                              item.value >= 0 ? styles.flowDotUp : styles.flowDotDown
                            }`}
                          />
                          <Text className={styles.flowLabel}>{item.label}</Text>
                          <Text className={styles.flowTag}>{item.tag}</Text>
                        </View>
                        <Text
                          key={`${item.label}-${item.value}`}
                          className={`${styles.flowValue} ${getChangeColorClass(item.value)}`}
                        >
                          {formatFlowValue(item.value)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
            )}

            {/* 基金涨跌分布 & 财经要闻 */}
            <MarketOverview refreshKey={marketRefreshKey} paused={!pageVisible} />

            {/* 合规提示 */}
            <View className={styles.disclaimer}>
              <Text className={styles.disclaimerText}>
                估值为盘中估算值，仅供参考，不构成投资建议，最终净值以基金公司晚间公布为准
              </Text>
            </View>

            {/* 底部安全区 */}
            <View className={styles.bottomSpacer} />
          </>
        )}
    </View>
  );
};

export default HomePage;
