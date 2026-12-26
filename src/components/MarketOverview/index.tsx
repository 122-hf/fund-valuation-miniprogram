import React, { useState, useEffect, useRef } from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { fetchFundDistribution, type FundDistribution } from '@/services/fund';
import {
  fetchFinanceNews,
  formatNewsTime,
  setSelectedNews,
  type FinanceNews,
} from '@/services/news';
import styles from './index.module.scss';

const NEWS_PREVIEW_COUNT = 5;
const NEWS_REFRESH_INTERVAL = 120000;

interface MarketOverviewProps {
  /** 外部触发刷新（下拉刷新、返回首页等），变化时重新拉取 */
  refreshKey?: number;
  /** 页面不可见时暂停自动轮询 */
  paused?: boolean;
}

const formatClock = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const MarketOverview: React.FC<MarketOverviewProps> = ({ refreshKey = 0, paused = false }) => {
  const [distribution, setDistribution] = useState<FundDistribution | null>(null);
  const [newsList, setNewsList] = useState<FinanceNews[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState(false);
  const [newsExpanded, setNewsExpanded] = useState(false);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedAtRef = useRef(Date.now());
  const prevRefreshKeyRef = useRef(refreshKey);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    loadData();
    loadNews();

    // 资讯每 2 分钟自动刷新一次（页面不可见时跳过）
    const newsTimer = setInterval(() => {
      if (pausedRef.current) return;
      loadNews();
    }, NEWS_REFRESH_INTERVAL);

    // 从后台切回前台时立即刷新资讯
    const handleAppShow = () => {
      if (pausedRef.current) return;
      if (Date.now() - mountedAtRef.current < 1500) return;
      loadData();
      loadNews();
    };
    Taro.onAppShow(handleAppShow);

    // 定时刷新：交易时间60秒，净值更新时段15秒
    const getRefreshInterval = () => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const t = h * 60 + m;
      const weekday = now.getDay();
      if (weekday >= 1 && weekday <= 5) {
        // 净值更新时段 18:00-23:00：15秒刷新一次
        if (t >= 18 * 60 && t <= 23 * 60) {
          return 15000;
        }
        // 交易时间 9:15-15:05：60秒刷新一次
        if (t >= 9 * 60 + 15 && t <= 15 * 60 + 5) {
          return 60000;
        }
      }
      // 其他时间：5分钟刷新一次
      return 300000;
    };

    // 启动定时器
    const startTimer = () => {
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      const interval = getRefreshInterval();
      refreshTimer.current = setInterval(() => {
        if (!pausedRef.current) {
          loadData();
        }
        // 动态调整刷新间隔
        const newInterval = getRefreshInterval();
        if (newInterval !== interval) {
          startTimer();
        }
      }, interval);
    };

    startTimer();

    return () => {
      if (refreshTimer.current) clearInterval(refreshTimer.current);
      clearInterval(newsTimer);
      Taro.offAppShow(handleAppShow);
    };
  }, []);

  // 外部触发刷新（下拉刷新 / 返回首页）
  useEffect(() => {
    if (prevRefreshKeyRef.current === refreshKey) return;
    prevRefreshKeyRef.current = refreshKey;
    loadData();
    loadNews();
  }, [refreshKey]);

  const loadData = async () => {
    try {
      const distData = await fetchFundDistribution();
      setDistribution(distData);
    } catch (e) {
      console.error('[MarketOverview] 加载失败', e);
    } finally {
      setLoading(false);
    }
  };

  const loadNews = async () => {
    try {
      setNewsError(false);
      const data = await fetchFinanceNews(10);
      if (data.length > 0) {
        setNewsList(data);
        setNewsUpdatedAt(formatClock(new Date()));
      }
    } catch (e) {
      console.error('[MarketOverview] 资讯加载失败', e);
      setNewsError(true);
    } finally {
      setNewsLoading(false);
    }
  };

  const goNewsDetail = (news: FinanceNews) => {
    setSelectedNews(news);
    Taro.navigateTo({ url: `/pages/news-detail/index?code=${news.code}` });
  };

  if (loading || !distribution) {
    return (
      <View className={styles.container}>
        <View className={styles.loading}>加载中...</View>
      </View>
    );
  }

  const total = distribution.down + distribution.up + distribution.zero;
  const downPercent = total > 0 ? (distribution.down / total * 100) : 0;
  const upPercent = total > 0 ? (distribution.up / total * 100) : 0;
  const zeroPercent = total > 0 ? (distribution.zero / total * 100) : 0;
  const maxBar = Math.max(
    distribution.le5,
    distribution.m5m3,
    distribution.m3m1,
    distribution.m1_0,
    distribution.zero,
    distribution['0_1'],
    distribution['1_3'],
    distribution['3_5'],
    distribution.ge5,
    1
  );
  const barHeight = (value: number) => `${Math.round((value / maxBar) * 150) + 10}rpx`;

  const bars = [
    { label: '≤-5', value: distribution.le5, tone: 'fall' },
    { label: '-5~-3', value: distribution.m5m3, tone: 'fall' },
    { label: '-3~-1', value: distribution.m3m1, tone: 'fall' },
    { label: '-1~0', value: distribution.m1_0, tone: 'fall' },
    { label: '0', value: distribution.zero, tone: 'flat' },
    { label: '0~1', value: distribution['0_1'], tone: 'rise' },
    { label: '1~3', value: distribution['1_3'], tone: 'rise' },
    { label: '3~5', value: distribution['3_5'], tone: 'rise' },
    { label: '≥5', value: distribution.ge5, tone: 'rise' },
  ];

  const visibleNews = newsExpanded ? newsList : newsList.slice(0, NEWS_PREVIEW_COUNT);
  const hasMoreNews = newsList.length > NEWS_PREVIEW_COUNT;

  return (
    <View className={styles.container}>
      {/* 基金涨跌分布 */}
      <View className={`${styles.section} ${styles.distributionCard}`}>
        <View className={styles.sectionHeader}>
          <View className={styles.sectionTitleRow}>
            <View className={styles.titleAccent} />
            <Text className={styles.sectionTitle}>基金涨跌分布</Text>
          </View>
          <Text className={styles.updateTime}>更新 {distribution.updateTime}</Text>
        </View>

        {/* 柱状图 */}
        <View className={styles.barChart}>
          {bars.map((bar) => (
            <View key={bar.label} className={styles.barItem}>
              <Text className={`${styles.barValue} ${bar.value === 0 ? styles.barValueEmpty : ''}`}>
                {bar.value}
              </Text>
              <View
                className={`${styles.bar} ${
                  bar.tone === 'fall'
                    ? styles.barFall
                    : bar.tone === 'rise'
                      ? styles.barRise
                      : styles.barFlat
                }`}
                style={{ height: barHeight(bar.value) }}
              />
              <Text className={styles.barLabel}>{bar.label}</Text>
            </View>
          ))}
        </View>

        {/* 涨跌比例条 */}
        <View className={styles.ratioBar}>
          <View className={styles.ratioSide}>
            <Text className={styles.ratioText}>下跌</Text>
            <Text key={`down-${distribution.down}`} className={`${styles.ratioNum} ${styles.colorDown}`}>
              {distribution.down}
            </Text>
            <Text className={styles.ratioPercent}>{downPercent.toFixed(0)}%</Text>
          </View>
          <View className={styles.ratioProgress}>
            <View className={styles.ratioDown} style={{ width: `${downPercent}%` }} />
            <View className={styles.ratioZero} style={{ width: `${zeroPercent}%` }} />
            <View className={styles.ratioUp} style={{ width: `${upPercent}%` }} />
          </View>
          <View className={`${styles.ratioSide} ${styles.ratioSideRight}`}>
            <Text className={styles.ratioPercent}>{upPercent.toFixed(0)}%</Text>
            <Text key={`up-${distribution.up}`} className={`${styles.ratioNum} ${styles.colorUp}`}>
              {distribution.up}
            </Text>
            <Text className={styles.ratioText}>上涨</Text>
          </View>
        </View>
        <View className={styles.ratioMeta}>
          <Text className={styles.ratioMetaText}>
            共 {total} 只基金 · 平盘 {distribution.zero} 只
          </Text>
        </View>
      </View>

      {/* 财经要闻 */}
      <View className={styles.section}>
        <View className={styles.sectionHeader}>
          <View className={styles.sectionTitleRow}>
            <View className={styles.titleAccent} />
            <Text className={styles.sectionTitle}>财经要闻</Text>
          </View>
          <View className={styles.newsHeaderRight}>
            <Text className={styles.sectionTag}>国内 · 国际</Text>
            {newsUpdatedAt && <Text className={styles.updateTime}>更新 {newsUpdatedAt}</Text>}
          </View>
        </View>

        {newsLoading ? (
          <View className={styles.empty}>
            <Text className={styles.emptyText}>资讯加载中...</Text>
          </View>
        ) : newsList.length > 0 ? (
          <>
            <View className={styles.newsList}>
              {visibleNews.map((news, index) => (
                <View
                  key={news.code}
                  className={`${styles.newsItem} ${index === 0 ? styles.newsItemFirst : ''}`}
                  onClick={() => goNewsDetail(news)}
                >
                  <View className={`${styles.newsRank} ${index < 3 ? styles.newsRankTop : ''}`}>
                    <Text className={`${styles.newsRankText} ${index < 3 ? styles.newsRankTextTop : ''}`}>
                      {index + 1}
                    </Text>
                  </View>
                  <View className={styles.newsBody}>
                    <Text className={styles.newsTitle}>{news.title}</Text>
                    <View className={styles.newsMeta}>
                      <Text className={styles.newsSource}>{news.source}</Text>
                      <Text className={styles.newsTime}>{formatNewsTime(news.publishTime)}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
            {hasMoreNews && (
              <View className={styles.newsToggle} onClick={() => setNewsExpanded((v) => !v)}>
                <Text className={styles.newsToggleText}>
                  {newsExpanded ? '收起要闻' : `展开全部 ${newsList.length} 条`}
                </Text>
                <Text className={styles.newsToggleArrow}>{newsExpanded ? '▴' : '▾'}</Text>
              </View>
            )}
          </>
        ) : (
          <View className={styles.empty}>
            <Text className={styles.emptyText}>
              {newsError ? '资讯加载失败，请稍后重试' : '暂无资讯'}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
};

export default MarketOverview;
