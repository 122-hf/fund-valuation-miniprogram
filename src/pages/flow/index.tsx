import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { usePullDownRefresh, useDidShow, useDidHide } from '@tarojs/taro';
import { fetchSectorFlows } from '@/services/fund';
import { type SectorFlow } from '@/types/fund';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

type TabType = 'inflow' | 'outflow';

/** 格式化金额为亿元 */
const formatAmount = (yuan: number): string => {
  const yi = yuan / 1e8;
  if (Math.abs(yi) >= 1) return `${yi > 0 ? '+' : ''}${yi.toFixed(2)}亿`;
  const wan = yuan / 1e4;
  return `${wan > 0 ? '+' : ''}${wan.toFixed(0)}万`;
};

/** 涨跌颜色类名 */
const getColorClass = (val: number): string => {
  if (val > 0) return 'color-rise';
  if (val < 0) return 'color-fall';
  return 'color-flat';
};

const FlowPage: React.FC = () => {
  const themeClass = useThemeClass();
  const [tab, setTab] = useState<TabType>('inflow');
  const [sectors, setSectors] = useState<SectorFlow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const refreshTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = useCallback(async () => {
    setErrorMsg('');
    try {
      const direction = tab === 'inflow' ? 1 : 0;
      console.log('[Flow] 开始加载, tab=' + tab + ', direction=' + direction);
      const data = await fetchSectorFlows(30, 'f62', direction);
      console.log('[Flow] 获取到', data.length, '条数据');
      setSectors(data);
      setLoading(false);
      if (data.length === 0) {
        setErrorMsg('暂无数据，请下拉刷新重试');
      }
    } catch (e) {
      console.error('[Flow] 获取板块资金流向失败', e);
      setErrorMsg('加载失败，请下拉刷新重试');
      setLoading(false);
    }
  }, [tab]);

  // 交易时间每 60 秒自动刷新
  const startTimer = useCallback(() => {
    if (refreshTimer.current) clearInterval(refreshTimer.current);
    refreshTimer.current = setInterval(() => {
      const now = new Date();
      const weekday = now.getDay();
      if (weekday >= 1 && weekday <= 5) {
        const t = now.getHours() * 60 + now.getMinutes();
        if (t >= 9 * 60 + 15 && t <= 15 * 60 + 5) {
          loadData();
        }
      }
    }, 60000);
  }, [loadData]);

  useEffect(() => {
    loadData();
    startTimer();
    return () => {
      if (refreshTimer.current) {
        clearInterval(refreshTimer.current);
        refreshTimer.current = null;
      }
    };
  }, [loadData, startTimer]);

  useDidHide(() => {
    if (refreshTimer.current) {
      clearInterval(refreshTimer.current);
      refreshTimer.current = null;
    }
  });

  useDidShow(() => {
    startTimer();
  });

  usePullDownRefresh(async () => {
    await loadData();
    Taro.stopPullDownRefresh();
  });

  // 汇总数据
  const totalInflow = sectors.reduce((sum, s) => sum + (s.mainNetInflow > 0 ? s.mainNetInflow : 0), 0);
  const totalOutflow = sectors.reduce((sum, s) => sum + (s.mainNetInflow < 0 ? Math.abs(s.mainNetInflow) : 0), 0);
  const netFlow = totalInflow - totalOutflow;

  return (
    <View className={`${styles.flowPage} ${themeClass}`}>
      {/* 顶部切换 */}
      <View className={styles.topBar}>
        <View className={styles.tabs}>
          <View
            className={`${styles.tab} ${tab === 'inflow' ? styles.active : ''}`}
            onClick={() => setTab('inflow')}
          >
            主力净流入
          </View>
          <View
            className={`${styles.tab} ${tab === 'outflow' ? styles.active : ''}`}
            onClick={() => setTab('outflow')}
          >
            主力净流出
          </View>
        </View>
        <Text className={styles.subtitle}>数据来源：东方财富 · 交易日自动更新</Text>
      </View>

      {/* 汇总卡片 */}
      {!loading && sectors.length > 0 && (
        <View className={styles.summaryCard}>
          <View className={styles.summaryItem}>
            <Text className={styles.summaryLabel}>净流入板块</Text>
            <Text className={`${styles.summaryValue} color-rise`}>
              {formatAmount(totalInflow)}
            </Text>
          </View>
          <View className={styles.summaryItem}>
            <Text className={styles.summaryLabel}>净流出板块</Text>
            <Text className={`${styles.summaryValue} color-fall`}>
              {formatAmount(-totalOutflow)}
            </Text>
          </View>
          <View className={styles.summaryItem}>
            <Text className={styles.summaryLabel}>主力净额</Text>
            <Text className={`${styles.summaryValue} ${getColorClass(netFlow)}`}>
              {formatAmount(netFlow)}
            </Text>
          </View>
        </View>
      )}

      {/* 列表 */}
      <View className={styles.list}>
        {loading ? (
          <View className={styles.emptyWrap}>
            <Text className={styles.emptyText}>加载中...</Text>
          </View>
        ) : sectors.length === 0 ? (
          <View className={styles.emptyWrap}>
            <Text className={styles.emptyText}>{errorMsg || '暂无数据'}</Text>
          </View>
        ) : (
          sectors.map((sector, index) => (
            <View key={sector.code} className={styles.sectorItem}>
              <View className={`${styles.rank} ${index < 3 ? styles.rankTop : ''}`}>
                {index + 1}
              </View>
              <View className={styles.sectorInfo}>
                <Text className={styles.sectorName}>{sector.name}</Text>
                <Text className={`${styles.sectorChange} ${getColorClass(sector.changeRate)}`}>
                  涨跌 {sector.changeRate > 0 ? '+' : ''}{sector.changeRate.toFixed(2)}%
                </Text>
              </View>
              <View className={styles.flowRight}>
                <Text className={`${styles.mainFlow} ${getColorClass(sector.mainNetInflow)}`}>
                  {formatAmount(sector.mainNetInflow)}
                </Text>
                <Text className={styles.mainRatio}>
                  主力占比 {sector.mainRatio.toFixed(2)}%
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
};

export default FlowPage;
