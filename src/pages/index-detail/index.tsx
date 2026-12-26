import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { useRouter, usePullDownRefresh, useDidShow, useDidHide, useShareAppMessage } from '@tarojs/taro';
import { fetchIndexDetail, fetchIndexTrend } from '@/services/fund';
import { formatIndexPoint, formatChangeRate, formatChangeAmount, getChangeColorClass } from '@/utils/format';
import { type IndexData, type IndexTrendPoint } from '@/types/fund';
import MiniLineChart from '@/components/MiniChart';
import ErrorRetry from '@/components/ErrorRetry';
import { useTheme } from '@/utils/theme';
import { getChartPalette } from '@/utils/chartPalette';
import styles from './index.module.scss';

/** 根据指数代码生成 secid */
const codeToSecid = (code: string): string => {
  // 上证指数以 000 开头（000001 上证综指、000300 沪深300 等）
  if (code.startsWith('000')) return `1.${code}`;
  // 深圳指数以 399 开头
  if (code.startsWith('399')) return `0.${code}`;
  // 其他上海市场
  if (code.startsWith('6') || code.startsWith('5')) return `1.${code}`;
  // 其他深圳市场
  return `0.${code}`;
};

/** 格式化成交量（手→万手/亿手） */
const formatVolume = (vol: number): string => {
  if (!vol) return '--';
  if (vol >= 100000000) return `${(vol / 100000000).toFixed(2)}亿手`;
  if (vol >= 10000) return `${(vol / 10000).toFixed(2)}万手`;
  return `${vol}手`;
};

/** 格式化成交额 */
const formatTurnover = (val: number): string => {
  if (!val) return '--';
  if (val >= 100000000) return `${(val / 100000000).toFixed(2)}亿`;
  if (val >= 10000) return `${(val / 10000).toFixed(2)}万`;
  return val.toFixed(0);
};

const IndexDetailPage: React.FC = () => {
  const router = useRouter();
  const theme = useTheme();
  const palette = getChartPalette(theme);
  const themeClass = theme === 'dark' ? 'theme-dark' : '';
  const code = router.params.code || '000001';
  const name = decodeURIComponent(router.params.name || '上证指数');
  const secid = codeToSecid(code);

  const [detail, setDetail] = useState<IndexData | null>(null);
  const [trend, setTrend] = useState<IndexTrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [chartTab, setChartTab] = useState<'trend' | 'five'>('trend');
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(false);
      const [detailData, trendData] = await Promise.allSettled([
        fetchIndexDetail(secid),
        fetchIndexTrend(secid),
      ]);
      if (detailData.status === 'fulfilled' && detailData.value) {
        setDetail(detailData.value);
      }
      if (trendData.status === 'fulfilled') {
        setTrend(trendData.value);
        console.log('[IndexDetail] 分时数据:', trendData.value.length, '条, 前3:', trendData.value.slice(0, 3));
      }
    } catch (e) {
      console.error('[IndexDetail] loadData error', e);
      setError(true);
    } finally {
      setLoading(false);
      Taro.stopPullDownRefresh();
    }
  }, [secid]);

  // 交易时间内每 10 秒刷新一次
  const startTimer = useCallback(() => {
    if (refreshTimer.current) clearInterval(refreshTimer.current);
    refreshTimer.current = setInterval(() => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const weekday = now.getDay();
      // 周一到周五 9:15-15:05 刷新
      if (weekday >= 1 && weekday <= 5) {
        const t = h * 60 + m;
        if (t >= 9 * 60 + 15 && t <= 15 * 60 + 5) {
          loadData();
        }
      }
    }, 10000);
  }, [loadData]);

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: name });
    loadData();
    startTimer();
    return () => {
      if (refreshTimer.current) {
        clearInterval(refreshTimer.current);
        refreshTimer.current = null;
      }
    };
  }, [name, loadData, startTimer]);

  useDidHide(() => {
    if (refreshTimer.current) {
      clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    }
  });

  useDidShow(() => {
    startTimer();
  });

  usePullDownRefresh(async () => { await loadData(); });

  useShareAppMessage(() => ({
    title: `${name} ${detail ? formatChangeRate(detail.changeRate) : '行情走势'}`,
    path: `/pages/index-detail/index?code=${code}&name=${encodeURIComponent(name)}`,
  }));

  if (error && !loading && !detail) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <ErrorRetry onRetry={loadData} />
      </View>
    );
  }

  if (loading || !detail) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <View className={styles.loadingCenter}>
          <Text className={styles.loadingText}>加载中...</Text>
        </View>
      </View>
    );
  }

  const rateNum = detail.changeRate;
  const colorClass = getChangeColorClass(rateNum);
  const isUp = rateNum >= 0;

  // 昨收用于分时图基准线
  const preClose = detail.preClose || detail.point - detail.changeAmount;

  // 分时走势数据
  const trendPrices = trend.map((t) => t.price);
  const trendVolumes = trend.map((t) => t.volume || 0);
  console.log('[IndexDetail] trendPrices:', trendPrices.length, '条, 前5:', trendPrices.slice(0, 5));

  // 当前时间标签
  const updateTime = trend.length > 0 ? trend[trend.length - 1].time : '';

  return (
    <View className={`${styles.page} ${themeClass}`}>
        {/* 核心数据区 */}
        <View className={styles.headerCard}>
          <View className={styles.headerTop}>
            <Text className={styles.indexName}>{detail.name || name}</Text>
            <Text className={styles.indexCode}>{detail.code || code}</Text>
          </View>
          <Text className={`${styles.bigPoint} ${colorClass}`}>{formatIndexPoint(detail.point)}</Text>
          <View className={styles.changeRow}>
            <Text className={`${styles.changeText} ${colorClass}`}>
              {formatChangeAmount(detail.changeAmount)}
            </Text>
            <Text className={`${styles.changeText} ${colorClass} ${styles.changeRate}`}>
              {formatChangeRate(rateNum)}
            </Text>
          </View>
          <View className={styles.metaGrid}>
            <View className={styles.metaItem}>
              <Text className={styles.metaLabel}>成交量</Text>
              <Text className={styles.metaValue}>{formatVolume(detail.volume || 0)}</Text>
            </View>
            <View className={styles.metaItem}>
              <Text className={styles.metaLabel}>成交额</Text>
              <Text className={styles.metaValue}>{formatTurnover(detail.turnover || 0)}</Text>
            </View>
            <View className={styles.metaItem}>
              <Text className={styles.metaLabel}>振幅</Text>
              <Text className={styles.metaValue}>{detail.amplitude != null ? `${detail.amplitude.toFixed(2)}%` : '--'}</Text>
            </View>
          </View>
          <View className={styles.metaGrid}>
            <View className={styles.metaItem}>
              <Text className={styles.metaLabel}>最高</Text>
              <Text className={`${styles.metaValue} ${detail.high && detail.high > preClose ? 'color-rise' : detail.high && detail.high < preClose ? 'color-fall' : ''}`}>
                {detail.high ? formatIndexPoint(detail.high) : '--'}
              </Text>
            </View>
            <View className={styles.metaItem}>
              <Text className={styles.metaLabel}>最低</Text>
              <Text className={`${styles.metaValue} ${detail.low && detail.low > preClose ? 'color-rise' : detail.low && detail.low < preClose ? 'color-fall' : ''}`}>
                {detail.low ? formatIndexPoint(detail.low) : '--'}
              </Text>
            </View>
            <View className={styles.metaItem}>
              <Text className={styles.metaLabel}>昨收</Text>
              <Text className={styles.metaValue}>{preClose ? formatIndexPoint(preClose) : '--'}</Text>
            </View>
          </View>
          {updateTime && (
            <Text className={styles.updateTime}>更新于 {updateTime}</Text>
          )}
        </View>

        {/* 分时走势图 */}
        <View className={styles.chartCard}>
          <View className={styles.chartTabs}>
            <View
              className={`${styles.chartTab} ${chartTab === 'trend' ? styles.activeChartTab : ''}`}
              onClick={() => setChartTab('trend')}
            >
              <Text className={styles.chartTabText}>分时</Text>
            </View>
            <View
              className={`${styles.chartTab} ${chartTab === 'five' ? styles.activeChartTab : ''}`}
              onClick={() => setChartTab('five')}
            >
              <Text className={styles.chartTabText}>五日</Text>
            </View>
          </View>

          {trendPrices.length > 1 ? (
            <View className={styles.chartWrap}>
              <MiniLineChart
                data={trendPrices}
                width={630}
                height={380}
                baseline={preClose}
                showYAxis
                showVolume
                volumes={trendVolumes}
                avgPrices={trend.map((t) => t.avgPrice || 0)}
                timeLabels={['09:30', '11:30', '13:00', '15:00']}
                dark={theme === 'dark'}
              />
            </View>
          ) : (
            <View className={styles.noData}>
              <Text className={styles.noDataText}>暂无分时数据</Text>
            </View>
          )}

          {/* 图例 */}
          <View className={styles.chartLegend}>
            <View className={styles.legendItem}>
              <View className={styles.legendLine} style={`background:${isUp ? palette.rise : palette.fall}`} />
              <Text className={styles.legendText}>价格</Text>
            </View>
            <View className={styles.legendItem}>
              <View className={styles.legendLine} style={`background:${palette.avg}`} />
              <Text className={styles.legendText}>均价</Text>
            </View>
          </View>
        </View>

        {/* 指数说明 */}
        <View className={styles.infoCard}>
          <Text className={styles.infoTitle}>指数说明</Text>
          <View className={styles.infoRow}>
            <Text className={styles.infoLabel}>指数代码</Text>
            <Text className={styles.infoValue}>{detail.code || code}</Text>
          </View>
          <View className={styles.infoRow}>
            <Text className={styles.infoLabel}>指数名称</Text>
            <Text className={styles.infoValue}>{detail.name || name}</Text>
          </View>
          <View className={styles.infoRow}>
            <Text className={styles.infoLabel}>数据来源</Text>
            <Text className={styles.infoValue}>东方财富</Text>
          </View>
        </View>

        <View className={styles.bottomSpacer} />
    </View>
  );
};

export default IndexDetailPage;
