import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import { fetchFundHistoryNavPages } from '@/services/fund';
import { simulateDca, type DcaResult } from '@/utils/dca';
import { formatChangeRate, getChangeColorClass } from '@/utils/format';
import { formatMoney, formatSignedMoney } from '@/utils/holdings';
import { type DcaPlanItem } from '@/utils/storage';
import Empty from '@/components/Empty';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

interface SelectedFund {
  code: string;
  name: string;
}

const PERIODS = [
  { label: '近6月', months: 6 },
  { label: '近1年', months: 12 },
  { label: '近2年', months: 24 },
  { label: '近3年', months: 36 },
];

const DEFAULT_AMOUNT = '1000';
const DEFAULT_DAY = '1';
const DEFAULT_MONTHS = 12;

const DcaPage: React.FC = () => {
  const router = useRouter();
  const routeCode = router.params.code || '';
  const routeName = decodeURIComponent(router.params.name || '');
  const themeClass = useThemeClass();

  const watchlist = useFundStore((s) => s.watchlist);
  const searchResult = useFundStore((s) => s.searchResult);
  const searchLoading = useFundStore((s) => s.searchLoading);
  const search = useFundStore((s) => s.search);
  const dcaPlans = useFundStore((s) => s.dcaPlans);
  const saveDcaPlan = useFundStore((s) => s.saveDcaPlan);
  const removeDcaPlan = useFundStore((s) => s.removeDcaPlan);

  const [tab, setTab] = useState<'calc' | 'plans'>('calc');
  const [selectedFund, setSelectedFund] = useState<SelectedFund | null>(null);
  const [showPicker, setShowPicker] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [amountInput, setAmountInput] = useState(DEFAULT_AMOUNT);
  const [dayInput, setDayInput] = useState(DEFAULT_DAY);
  const [months, setMonths] = useState(DEFAULT_MONTHS);
  const [computing, setComputing] = useState(false);
  const [calcError, setCalcError] = useState('');
  const [result, setResult] = useState<DcaResult | null>(null);
  const [planResults, setPlanResults] = useState<Record<string, DcaResult | null>>({});
  const [plansLoading, setPlansLoading] = useState(false);

  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialRef = useRef(false);

  useShareAppMessage(() => ({
    title: '定投收益计算器 · 用历史净值回测你的定投',
    path: '/pages/dca/index',
  }));

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  const runCalc = async (opts?: {
    fund?: SelectedFund;
    amount?: string;
    day?: string;
    months?: number;
  }) => {
    const fund = opts?.fund ?? selectedFund;
    const amountStr = opts?.amount ?? amountInput;
    const dayStr = opts?.day ?? dayInput;
    const monthsVal = opts?.months ?? months;
    if (!fund) {
      Taro.showToast({ title: '请先选择基金', icon: 'none' });
      return;
    }
    const amount = parseFloat(amountStr);
    const day = parseInt(dayStr, 10);
    if (!(amount > 0)) {
      setCalcError('请输入大于 0 的每期定投金额');
      setResult(null);
      return;
    }
    if (!(day >= 1 && day <= 28)) {
      setCalcError('定投日请输入 1~28 之间的整数');
      setResult(null);
      return;
    }
    setCalcError('');
    setComputing(true);
    try {
      const history = await fetchFundHistoryNavPages(fund.code, monthsVal > 12 ? 2 : 1);
      const res = simulateDca(history, amount, day, monthsVal);
      if (!res) {
        setResult(null);
        setCalcError('历史净值数据不足，无法完成回测');
      } else {
        setResult(res);
      }
    } catch (e) {
      console.error('[DCA] 回测失败', e);
      setResult(null);
      setCalcError('历史净值获取失败，请稍后重试');
    } finally {
      setComputing(false);
    }
  };

  // 从详情页带入基金时自动回测
  useEffect(() => {
    if (initialRef.current || !routeCode) return;
    initialRef.current = true;
    const fund = { code: routeCode, name: routeName || routeCode };
    setSelectedFund(fund);
    setShowPicker(false);
    runCalc({ fund, amount: DEFAULT_AMOUNT, day: DEFAULT_DAY, months: DEFAULT_MONTHS });
  }, []);

  // 我的定投计划：按当前历史净值重新计算收益
  useEffect(() => {
    if (tab !== 'plans') return;
    if (dcaPlans.length === 0) {
      setPlanResults({});
      setPlansLoading(false);
      return;
    }
    let cancelled = false;
    setPlansLoading(true);
    Promise.all(
      dcaPlans.map(async (plan) => {
        try {
          const history = await fetchFundHistoryNavPages(plan.code, plan.months > 12 ? 2 : 1);
          return { id: plan.id, res: simulateDca(history, plan.amount, plan.day, plan.months) };
        } catch (e) {
          console.warn('[DCA] 加载定投计划失败', plan.code, e);
          return { id: plan.id, res: null };
        }
      })
    ).then((list) => {
      if (cancelled) return;
      const map: Record<string, DcaResult | null> = {};
      list.forEach((item) => {
        map[item.id] = item.res;
      });
      setPlanResults(map);
      setPlansLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [tab, dcaPlans]);

  const handleKeywordInput = (value: string) => {
    setKeyword(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    const kw = value.trim();
    if (!kw) return;
    debounceTimer.current = setTimeout(() => {
      search(kw);
    }, 500);
  };

  const selectFund = (code: string, name: string) => {
    setSelectedFund({ code, name });
    setShowPicker(false);
    setKeyword('');
    setResult(null);
    setCalcError('');
  };

  const handleSavePlan = () => {
    if (!selectedFund || !result) return;
    const amount = parseFloat(amountInput);
    const day = parseInt(dayInput, 10);
    const plan: DcaPlanItem = {
      id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: selectedFund.code,
      name: selectedFund.name,
      amount,
      day,
      months,
      createdAt: Date.now(),
    };
    saveDcaPlan(plan);
    Taro.showToast({ title: '已保存到我的定投计划', icon: 'none' });
  };

  const handleViewPlan = (plan: DcaPlanItem) => {
    const fund = { code: plan.code, name: plan.name };
    setSelectedFund(fund);
    setShowPicker(false);
    setAmountInput(String(plan.amount));
    setDayInput(String(plan.day));
    setMonths(plan.months);
    setCalcError('');
    setResult(null);
    setTab('calc');
    runCalc({
      fund,
      amount: String(plan.amount),
      day: String(plan.day),
      months: plan.months,
    });
  };

  const handleRemovePlan = (plan: DcaPlanItem) => {
    Taro.showModal({
      title: '删除定投计划',
      content: `确定删除「${plan.name}」的定投计划吗？`,
      success: (res) => {
        if (res.confirm) {
          removeDcaPlan(plan.id);
          Taro.showToast({ title: '已删除定投计划', icon: 'none' });
        }
      },
    });
  };

  const renderPlan = (plan: DcaPlanItem) => {
    const res = planResults[plan.id];
    const loadingThis = plansLoading && res === undefined;
    return (
      <View key={plan.id} className={styles.planCard}>
        <View className={styles.planHeader}>
          <View className={styles.planInfo}>
            <Text className={styles.planName}>{plan.name}</Text>
            <Text className={styles.planCode}>{plan.code}</Text>
          </View>
          <Text className={styles.planDelete} onClick={() => handleRemovePlan(plan)}>删除</Text>
        </View>
        <Text className={styles.planConfig}>
          每月 {plan.day} 日定投 {formatMoney(plan.amount, 0)} 元 · 回测 {plan.months} 个月
        </Text>
        {loadingThis ? (
          <Text className={styles.planLoading}>正在计算当前收益...</Text>
        ) : res ? (
          <>
            <View className={styles.planStats}>
              <View className={styles.planStat}>
                <Text className={styles.planStatLabel}>累计投入</Text>
                <Text className={styles.planStatValue}>{formatMoney(res.totalInvested)}</Text>
              </View>
              <View className={styles.planStat}>
                <Text className={styles.planStatLabel}>期末市值</Text>
                <Text className={styles.planStatValue}>{formatMoney(res.marketValue)}</Text>
              </View>
              <View className={styles.planStat}>
                <Text className={styles.planStatLabel}>累计收益</Text>
                <Text className={`${styles.planStatValue} ${getChangeColorClass(res.profit)}`}>
                  {formatSignedMoney(res.profit)}
                </Text>
              </View>
            </View>
            <View className={styles.planFooter}>
              <Text className={styles.planFooterText}>
                收益率 {formatChangeRate(res.returnRate)} · 年化 {formatChangeRate(res.annualized)}
              </Text>
              <View className={styles.planViewBtn} onClick={() => handleViewPlan(plan)}>
                <Text className={styles.planViewText}>查看回测 ›</Text>
              </View>
            </View>
          </>
        ) : (
          <Text className={styles.planLoading}>历史净值数据不足，暂无回测结果</Text>
        )}
      </View>
    );
  };

  const candidates = keyword.trim()
    ? searchResult.slice(0, 8).map((item) => ({ code: item.code, name: item.name, extra: item.type }))
    : watchlist.slice(0, 15).map((item) => ({ code: item.code, name: item.name, extra: '' }));

  return (
    <View className={`${styles.page} ${themeClass}`}>
      {/* 标题 */}
      <View className={styles.headerCard}>
        <Text className={styles.pageTitle}>定投收益计算器</Text>
        <Text className={styles.pageDesc}>基于历史净值模拟每月定投，还可保存为定投计划</Text>
      </View>

      {/* 切换 */}
      <View className={styles.tabWrap}>
        <View className={styles.tabBar}>
          <View
            className={`${styles.tabItem} ${tab === 'calc' ? styles.tabItemActive : ''}`}
            onClick={() => setTab('calc')}
          >
            <Text className={styles.tabText}>收益计算</Text>
          </View>
          <View
            className={`${styles.tabItem} ${tab === 'plans' ? styles.tabItemActive : ''}`}
            onClick={() => setTab('plans')}
          >
            <Text className={styles.tabText}>
              我的计划{dcaPlans.length > 0 ? ` (${dcaPlans.length})` : ''}
            </Text>
          </View>
        </View>
      </View>

      {tab === 'calc' ? (
        <>
          {/* 选择基金 */}
          <View className={styles.sectionCard}>
            <View className={styles.sectionHeader}>
              <Text className={styles.sectionTitle}>选择基金</Text>
              {selectedFund && (
                <Text className={styles.changeLink} onClick={() => setShowPicker((v) => !v)}>
                  {showPicker ? '收起' : '更换基金'}
                </Text>
              )}
            </View>

            {selectedFund && !showPicker ? (
              <View className={styles.selectedFund}>
                <View className={styles.selectedFundInfo}>
                  <Text className={styles.selectedFundName}>{selectedFund.name}</Text>
                  <Text className={styles.selectedFundCode}>{selectedFund.code}</Text>
                </View>
                <Text className={styles.selectedFundBadge}>已选择</Text>
              </View>
            ) : null}

            {(!selectedFund || showPicker) && (
              <>
                <View className={styles.searchBox}>
                  <Input
                    className={styles.searchInput}
                    type="text"
                    value={keyword}
                    placeholder="搜索基金名称或代码"
                    placeholderClass={styles.searchPlaceholder}
                    onInput={(e) => handleKeywordInput(e.detail.value)}
                  />
                  {keyword && (
                    <Text className={styles.searchClear} onClick={() => setKeyword('')}>✕</Text>
                  )}
                </View>
                <View className={styles.pickerHeader}>
                  <Text className={styles.pickerTitle}>{keyword.trim() ? '搜索结果' : '我的自选'}</Text>
                  <Text className={styles.pickerHint}>{keyword.trim() ? '' : '点击下方基金选中'}</Text>
                </View>
                {keyword.trim() && searchLoading ? (
                  <View className={styles.pickerEmpty}>
                    <Text className={styles.pickerEmptyText}>搜索中...</Text>
                  </View>
                ) : candidates.length === 0 ? (
                  <View className={styles.pickerEmpty}>
                    <Text className={styles.pickerEmptyText}>
                      {keyword.trim() ? '未找到相关基金' : '自选为空，可搜索基金名称或代码'}
                    </Text>
                  </View>
                ) : (
                  candidates.map((item) => {
                    const active = selectedFund?.code === item.code;
                    return (
                      <View
                        key={item.code}
                        className={`${styles.candidateItem} ${active ? styles.candidateActive : ''}`}
                        onClick={() => selectFund(item.code, item.name)}
                      >
                        <View className={styles.candidateInfo}>
                          <Text className={styles.candidateName}>{item.name}</Text>
                          <Text className={styles.candidateCode}>
                            {item.code}{item.extra ? ` · ${item.extra}` : ''}
                          </Text>
                        </View>
                        <View className={`${styles.candidateCheck} ${active ? styles.candidateCheckActive : ''}`}>
                          <Text className={styles.candidateCheckText}>{active ? '✓' : '+'}</Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </>
            )}
          </View>

          {/* 定投设置 */}
          <View className={styles.sectionCard}>
            <Text className={styles.sectionTitle}>定投设置</Text>
            <View className={styles.periodRow}>
              {PERIODS.map((p) => (
                <View
                  key={p.months}
                  className={`${styles.periodTab} ${months === p.months ? styles.periodTabActive : ''}`}
                  onClick={() => {
                    setMonths(p.months);
                    setResult(null);
                    setCalcError('');
                  }}
                >
                  <Text className={styles.periodText}>{p.label}</Text>
                </View>
              ))}
            </View>

            <View className={styles.inputRow}>
              <Text className={styles.inputLabel}>每月定投金额</Text>
              <View className={styles.inputBox}>
                <Input
                  className={styles.input}
                  type="digit"
                  value={amountInput}
                  placeholder="1000"
                  placeholderClass={styles.inputPlaceholder}
                  onInput={(e) => {
                    setAmountInput(e.detail.value);
                    setResult(null);
                    setCalcError('');
                  }}
                />
                <Text className={styles.inputUnit}>元</Text>
              </View>
            </View>

            <View className={styles.inputRow}>
              <Text className={styles.inputLabel}>每月定投日</Text>
              <View className={styles.inputBox}>
                <Text className={styles.inputPrefix}>每月</Text>
                <Input
                  className={`${styles.input} ${styles.inputCenter}`}
                  type="digit"
                  value={dayInput}
                  placeholder="1"
                  placeholderClass={styles.inputPlaceholder}
                  onInput={(e) => {
                    setDayInput(e.detail.value);
                    setResult(null);
                    setCalcError('');
                  }}
                />
                <Text className={styles.inputUnit}>日（1~28）</Text>
              </View>
            </View>

            {calcError && <Text className={styles.calcError}>{calcError}</Text>}

            <View
              className={`${styles.primaryBtn} ${computing ? styles.btnDisabled : ''}`}
              onClick={() => {
                if (!computing) runCalc();
              }}
            >
              <Text className={styles.primaryBtnText}>{computing ? '回测中...' : '开始计算'}</Text>
            </View>
          </View>

          {/* 回测结果 */}
          {result && selectedFund && (
            <>
              <View className={styles.resultCard}>
                <Text className={styles.resultLabel}>累计收益（元）</Text>
                <Text className={`${styles.resultProfit} ${getChangeColorClass(result.profit)}`}>
                  {formatSignedMoney(result.profit)}
                </Text>
                <Text className={`${styles.resultRate} ${getChangeColorClass(result.returnRate)}`}>
                  收益率 {formatChangeRate(result.returnRate)}
                </Text>
                <Text className={styles.resultRange}>
                  回测区间 {result.records[0].date} ~ {result.finalDate} · 共 {result.records.length} 期
                </Text>

                <View className={styles.metricsGrid}>
                  <View className={styles.metricItem}>
                    <Text className={styles.metricLabel}>累计投入</Text>
                    <Text className={styles.metricValue}>{formatMoney(result.totalInvested)}</Text>
                  </View>
                  <View className={styles.metricItem}>
                    <Text className={styles.metricLabel}>期末市值</Text>
                    <Text className={styles.metricValue}>{formatMoney(result.marketValue)}</Text>
                  </View>
                  <View className={styles.metricItem}>
                    <Text className={styles.metricLabel}>年化收益</Text>
                    <Text className={`${styles.metricValue} ${getChangeColorClass(result.annualized)}`}>
                      {formatChangeRate(result.annualized)}
                    </Text>
                  </View>
                  <View className={styles.metricItem}>
                    <Text className={styles.metricLabel}>最大回撤</Text>
                    <Text className={`${styles.metricValue} ${styles.metricFall}`}>
                      {result.maxDrawdown.toFixed(2)}%
                    </Text>
                  </View>
                  <View className={styles.metricItem}>
                    <Text className={styles.metricLabel}>定投期数</Text>
                    <Text className={styles.metricValue}>{result.records.length} 期</Text>
                  </View>
                  <View className={styles.metricItem}>
                    <Text className={styles.metricLabel}>最新净值</Text>
                    <Text className={styles.metricValue}>{result.finalNav.toFixed(4)}</Text>
                  </View>
                </View>

                <View className={styles.saveBtn} onClick={handleSavePlan}>
                  <Text className={styles.saveBtnText}>保存为定投计划</Text>
                </View>
              </View>

              <View className={styles.recordsCard}>
                <Text className={styles.sectionTitle}>定投明细</Text>
                <View className={styles.recordsHeader}>
                  <Text className={styles.recordColDate}>买入日期</Text>
                  <Text className={styles.recordColNav}>买入净值</Text>
                  <Text className={styles.recordColShares}>买入份额</Text>
                </View>
                {[...result.records].reverse().map((r) => (
                  <View key={r.date} className={styles.recordRow}>
                    <Text className={styles.recordColDate}>{r.date}</Text>
                    <Text className={styles.recordColNav}>{r.nav.toFixed(4)}</Text>
                    <Text className={styles.recordColShares}>{r.shares.toFixed(2)} 份</Text>
                  </View>
                ))}
                <Text className={styles.recordsTip}>
                  每期 {formatMoney(parseFloat(amountInput), 0)} 元，按定投日或其后首个交易日净值成交
                </Text>
              </View>
            </>
          )}

          <View className={styles.disclaimer}>
            <Text className={styles.disclaimerText}>
              回测基于历史净值模拟，未考虑申购赎回费用与分红方式差异；历史收益不代表未来表现，不构成投资建议
            </Text>
          </View>
        </>
      ) : dcaPlans.length === 0 ? (
        <Empty
          text="还没有定投计划"
          buttonText="去计算定投收益"
          onButtonClick={() => setTab('calc')}
        />
      ) : (
        <View className={styles.plansWrap}>
          {dcaPlans.map((plan) => renderPlan(plan))}
          <View className={styles.disclaimer}>
            <Text className={styles.disclaimerText}>
              计划收益按当前历史净值回测，仅供参考，不构成投资建议
            </Text>
          </View>
        </View>
      )}
    </View>
  );
};

export default DcaPage;
