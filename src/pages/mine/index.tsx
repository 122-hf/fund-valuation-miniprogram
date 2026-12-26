import React, { useCallback, useState } from 'react';
import { View, Text, Button } from '@tarojs/components';
import Taro, { useDidShow } from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import {
  clearAllStorage,
  getSettings,
  updateSettings,
  getWatchlist,
  getHoldings,
  getReminders,
  getDcaPlans,
} from '@/utils/storage';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

const themeOptions = [
  { value: 'light' as const, label: '浅色模式', desc: '暖色奶油风，明亮清爽' },
  { value: 'dark' as const, label: '深色模式', desc: '柔和深棕，夜间护眼' },
  { value: 'system' as const, label: '跟随系统', desc: '自动匹配系统外观' },
];

const DISCLAIMER_ITEMS = [
  '本工具提供的基金估值数据来源于天天基金网等公开渠道，仅供投资者参考，不构成任何投资建议。',
  '盘中估值数据为系统根据基金持仓和实时行情估算，与最终公布净值可能存在偏差。',
  '基金最终净值以基金管理公司当晚公布为准，投资者应以官方净值为准进行交易决策。',
  '投资有风险，入市需谨慎。本工具不承担因使用估值数据而产生的任何损失。',
];

const DATA_SOURCES = [
  { name: '基金实时估值', desc: '天天基金网公开估值接口，交易时段内持续更新' },
  { name: '基金净值与历史净值', desc: '天天基金网净值数据，晚间公布后自动更新并用于回测' },
  { name: '大盘指数与个股行情', desc: '东方财富行情接口，用于指数与重仓股实时涨跌' },
  { name: '财经要闻', desc: '公开财经媒体资讯接口，仅作信息聚合参考' },
];

interface MineStats {
  watchlist: number;
  holdings: number;
  plans: number;
  reminders: number;
}

const readStats = (): MineStats => {
  const reminderMap = getReminders();
  return {
    watchlist: getWatchlist().length,
    holdings: Object.keys(getHoldings()).length,
    plans: getDcaPlans().length,
    reminders: Object.values(reminderMap).filter((r) => r.enabled).length,
  };
};

const MinePage: React.FC = () => {
  const { settings, updateSetting } = useFundStore();
  const themeClass = useThemeClass();
  const [themeSheetVisible, setThemeSheetVisible] = useState(false);
  const [infoSheet, setInfoSheet] = useState<'source' | 'disclaimer' | null>(null);
  const [stats, setStats] = useState<MineStats>(() => readStats());

  const refreshStats = useCallback(() => {
    setStats(readStats());
  }, []);

  useDidShow(() => {
    refreshStats();
  });

  const handleClearCache = () => {
    Taro.showModal({
      title: '确认清空',
      content: '将清空自选基金、持仓、定投计划、涨跌提醒与搜索历史（主题设置会保留），确定继续吗？',
      success: (res) => {
        if (res.confirm) {
          // 清空后保留当前主题设置
          const preservedSettings = getSettings();
          clearAllStorage();
          updateSettings(preservedSettings);
          refreshStats();
          Taro.showToast({ title: '缓存已清空', icon: 'success' });
        }
      },
    });
  };

  const handleSelectTheme = (mode: 'light' | 'dark' | 'system') => {
    updateSetting({ themeMode: mode });
    setThemeSheetVisible(false);
  };

  const getThemeLabel = () =>
    themeOptions.find((opt) => opt.value === settings.themeMode)?.label || '浅色模式';

  const goWatchlist = () => {
    Taro.switchTab({ url: '/pages/watchlist/index' });
  };

  const goDca = () => {
    Taro.navigateTo({ url: '/pages/dca/index' });
  };

  const goCompare = () => {
    Taro.navigateTo({ url: '/pages/compare/index' });
  };

  const statItems = [
    { label: '自选', value: stats.watchlist, onClick: goWatchlist },
    { label: '持仓', value: stats.holdings, onClick: goWatchlist },
    { label: '定投计划', value: stats.plans, onClick: goDca },
    { label: '提醒中', value: stats.reminders, onClick: goWatchlist },
  ];

  return (
    <View className={`${styles.page} ${themeClass}`}>
      {/* Hero 头部：用户信息 + 数据概览 */}
      <View className={styles.hero}>
        <View className={styles.heroDecor1} />
        <View className={styles.heroDecor2} />

        <View className={styles.userSection}>
          <View className={styles.avatar}>估</View>
          <View className={styles.userInfo}>
            <View className={styles.userNameRow}>
              <Text className={styles.userName}>基金估值工具</Text>
              <Text className={styles.versionTag}>v1.0.0</Text>
            </View>
            <Text className={styles.userDesc}>实时估值 · 自选跟踪 · 定投回测</Text>
          </View>
        </View>

        <View className={styles.statsCard}>
          {statItems.map((item) => (
            <View key={item.label} className={styles.statItem} onClick={item.onClick}>
              <Text key={`${item.label}-${item.value}`} className={styles.statValue}>
                {item.value}
              </Text>
              <Text className={styles.statLabel}>{item.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 常用工具 */}
      <View className={styles.group}>
        <View className={styles.groupHeader}>
          <View className={styles.groupTitleRow}>
            <View className={styles.titleAccent} />
            <Text className={styles.groupTitle}>常用工具</Text>
          </View>
          <Text className={styles.groupHint}>回测 · 对比 · 自选</Text>
        </View>
        <View className={styles.menuSection}>
          <View className={styles.menuItem} onClick={goWatchlist}>
            <View className={`${styles.menuIcon} ${styles.menuIconYellow}`}>
              <Text className={styles.menuIconText}>选</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>自选基金</Text>
            </View>
            <Text className={styles.menuValuePill}>{stats.watchlist} 只</Text>
            <Text className={styles.menuArrow}>›</Text>
          </View>
          <View className={styles.menuItem} onClick={goDca}>
            <View className={`${styles.menuIcon} ${styles.menuIconOrange}`}>
              <Text className={styles.menuIconText}>定</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>定投计算器</Text>
            </View>
            <Text className={styles.menuValuePill}>
              {stats.plans > 0 ? `${stats.plans} 个计划` : '按月回测'}
            </Text>
            <Text className={styles.menuArrow}>›</Text>
          </View>
          <View className={styles.menuItem} onClick={goCompare}>
            <View className={`${styles.menuIcon} ${styles.menuIconPink}`}>
              <Text className={styles.menuIconText}>比</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>基金对比</Text>
            </View>
            <Text className={styles.menuValuePill}>最多 3 只</Text>
            <Text className={styles.menuArrow}>›</Text>
          </View>
        </View>
      </View>

      {/* 设置与关于 */}
      <View className={styles.group}>
        <View className={styles.groupHeader}>
          <View className={styles.groupTitleRow}>
            <View className={styles.titleAccent} />
            <Text className={styles.groupTitle}>设置与关于</Text>
          </View>
          <Text className={styles.groupHint}>主题 · 数据说明</Text>
        </View>
        <View className={styles.menuSection}>
          <View className={styles.menuItem} onClick={() => setThemeSheetVisible(true)}>
            <View className={`${styles.menuIcon} ${styles.menuIconPurple}`}>
              <Text className={styles.menuIconText}>主</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>主题设置</Text>
            </View>
            <Text className={styles.menuValuePill}>{getThemeLabel()}</Text>
            <Text className={styles.menuArrow}>›</Text>
          </View>
          <View className={styles.menuItem} onClick={handleClearCache}>
            <View className={`${styles.menuIcon} ${styles.menuIconRed}`}>
              <Text className={styles.menuIconText}>清</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>清除缓存</Text>
            </View>
            <Text className={styles.menuArrow}>›</Text>
          </View>
          <View className={styles.menuItem} onClick={() => setInfoSheet('source')}>
            <View className={`${styles.menuIcon} ${styles.menuIconBlue}`}>
              <Text className={styles.menuIconText}>源</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>数据来源说明</Text>
            </View>
            <Text className={styles.menuArrow}>›</Text>
          </View>
          <View className={styles.menuItem} onClick={() => setInfoSheet('disclaimer')}>
            <View className={`${styles.menuIcon} ${styles.menuIconWarm}`}>
              <Text className={styles.menuIconText}>免</Text>
            </View>
            <View className={styles.menuBody}>
              <Text className={styles.menuText}>免责声明</Text>
            </View>
            <Text className={styles.menuArrow}>›</Text>
          </View>
        </View>
      </View>

      {/* 版本与分享 */}
      <View className={styles.versionSection}>
        <View className={styles.versionPill}>
          <Text className={styles.versionText}>基金估值 v1.0.0 · 数据仅供参考</Text>
        </View>
        <Button className={styles.shareBtn} openType="share">
          <Text className={styles.shareBtnText}>推荐给朋友</Text>
        </Button>
      </View>

      {/* 完整免责声明 */}
      <View className={styles.disclaimerSection}>
        <View className={styles.disclaimerHeader}>
          <View className={styles.titleAccent} />
          <Text className={styles.disclaimerTitle}>免责声明</Text>
        </View>
        <View className={styles.disclaimerList}>
          {DISCLAIMER_ITEMS.map((text, idx) => (
            <View key={idx} className={styles.disclaimerItem}>
              <View className={styles.disclaimerIndex}>
                <Text className={styles.disclaimerIndexText}>{idx + 1}</Text>
              </View>
              <Text className={styles.disclaimerContent}>{text}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* 主题模式选择弹层 */}
      {themeSheetVisible && (
        <View className={styles.sheetMask} onClick={() => setThemeSheetVisible(false)}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <View className={styles.sheetHandle} />
            <Text className={styles.sheetTitle}>主题模式</Text>
            <Text className={styles.sheetDesc}>选择适合你的界面配色</Text>
            <View className={styles.themeList}>
              {themeOptions.map((opt) => {
                const active = settings.themeMode === opt.value;
                return (
                  <View
                    key={opt.value}
                    className={`${styles.themeItem} ${active ? styles.themeItemActive : ''}`}
                    onClick={() => handleSelectTheme(opt.value)}
                  >
                    <View
                      className={`${styles.themePreview} ${
                        opt.value === 'light'
                          ? styles.themePreviewLight
                          : opt.value === 'dark'
                            ? styles.themePreviewDark
                            : styles.themePreviewSystem
                      }`}
                    />
                    <View className={styles.themeInfo}>
                      <Text className={`${styles.themeName} ${active ? styles.themeNameActive : ''}`}>
                        {opt.label}
                      </Text>
                      <Text className={styles.themeDesc}>{opt.desc}</Text>
                    </View>
                    <View className={`${styles.themeCheck} ${active ? styles.themeCheckActive : ''}`}>
                      {active && <Text className={styles.themeCheckText}>✓</Text>}
                    </View>
                  </View>
                );
              })}
            </View>
            <View className={styles.sheetCancel} onClick={() => setThemeSheetVisible(false)}>
              <Text className={styles.sheetCancelText}>取消</Text>
            </View>
          </View>
        </View>
      )}

      {/* 数据来源 / 免责声明弹层 */}
      {infoSheet && (
        <View className={styles.sheetMask} onClick={() => setInfoSheet(null)}>
          <View className={styles.sheetPanel} onClick={(e) => e.stopPropagation()}>
            <View className={styles.sheetHandle} />
            <Text className={styles.sheetTitle}>
              {infoSheet === 'source' ? '数据来源说明' : '免责声明'}
            </Text>
            <Text className={styles.sheetDesc}>
              {infoSheet === 'source' ? '以下为本工具使用的公开数据来源' : '请在使用前仔细阅读'}
            </Text>
            {infoSheet === 'source' ? (
              <View className={styles.sourceList}>
                {DATA_SOURCES.map((source) => (
                  <View key={source.name} className={styles.sourceItem}>
                    <View className={styles.sourceDot} />
                    <View className={styles.sourceInfo}>
                      <Text className={styles.sourceName}>{source.name}</Text>
                      <Text className={styles.sourceDesc}>{source.desc}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View className={styles.infoList}>
                {DISCLAIMER_ITEMS.map((text, idx) => (
                  <View key={idx} className={styles.infoItem}>
                    <Text className={styles.infoIndex}>{idx + 1}.</Text>
                    <Text className={styles.infoText}>{text}</Text>
                  </View>
                ))}
              </View>
            )}
            <View className={styles.sheetPrimaryBtn} onClick={() => setInfoSheet(null)}>
              <Text className={styles.sheetPrimaryText}>知道了</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

export default MinePage;
