import Taro from '@tarojs/taro';
import { request, fetchJsonp } from '@/utils/request';
import { type IndexData, type FundEstimate, type FundSearchItem, type FundHistoryNav, type SectorFlow, type IndexTrendPoint, type FundTopStock, type FundTopStocks } from '@/types/fund';

// ============================================================
//  净值更新检测：对比本地缓存的净值/jzrq，判断是否为新发布的净值
// ============================================================
const FUND_DATE_CACHE_KEY = 'fund_jzrq_cache'; // { [code]: jzrq }
const FUND_NAV_CACHE_KEY = 'fund_nav_cache'; // { [code]: net_value }
const FUND_UPDATED_CACHE_KEY = 'fund_updated_cache_v2'; // { [code]: { date, gsz, gszzl, gszzlNum } }
const FUND_ESTIMATE_CACHE_KEY = 'fund_estimate_cache'; // { [code]: { gsz, gszzl, gszzlNum, gztime, date } }

const getFundDateCache = (): Record<string, string> => {
  try {
    return JSON.parse(Taro.getStorageSync(FUND_DATE_CACHE_KEY) || '{}');
  } catch { return {}; }
};

const saveFundDateCache = (cache: Record<string, string>) => {
  try { Taro.setStorageSync(FUND_DATE_CACHE_KEY, JSON.stringify(cache)); } catch { /* ignore */ }
};

const getFundNavCache = (): Record<string, number> => {
  try {
    return JSON.parse(Taro.getStorageSync(FUND_NAV_CACHE_KEY) || '{}');
  } catch { return {}; }
};

const saveFundNavCache = (cache: Record<string, number>) => {
  try { Taro.setStorageSync(FUND_NAV_CACHE_KEY, JSON.stringify(cache)); } catch { /* ignore */ }
};

// 估值缓存：在交易时间内缓存估值数据，收盘后继续显示
const getFundEstimateCache = (): Record<string, { gsz: string; gszzl: string; gszzlNum: number; gztime: string; date: string }> => {
  try {
    return JSON.parse(Taro.getStorageSync(FUND_ESTIMATE_CACHE_KEY) || '{}');
  } catch { return {}; }
};

const saveFundEstimateCache = (cache: Record<string, { gsz: string; gszzl: string; gszzlNum: number; gztime: string; date: string }>) => {
  try { Taro.setStorageSync(FUND_ESTIMATE_CACHE_KEY, JSON.stringify(cache)); } catch { /* ignore */ }
};

// 获取今天的日期字符串
const getTodayStr = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

interface UpdatedCacheEntry {
  date: string;       // 标记日期
  gsz: string;        // 替换后的净值
  gszzl: string;      // 替换后的涨跌幅
  gszzlNum: number;   // 替换后的涨跌幅数值
}
const getFundUpdatedCache = (): Record<string, UpdatedCacheEntry> => {
  try {
    return JSON.parse(Taro.getStorageSync(FUND_UPDATED_CACHE_KEY) || '{}');
  } catch { return {}; }
};
const saveFundUpdatedCache = (cache: Record<string, UpdatedCacheEntry>) => {
  try { Taro.setStorageSync(FUND_UPDATED_CACHE_KEY, JSON.stringify(cache)); } catch { /* ignore */ }
};

/**
 * 标记 isUpdated 并用实际净值替换估值
 *
 * 核心逻辑：
 * 1. 当 jzrq 是今天且 netValue > 0 时 → 净值已发布，用实际值替换估值
 * 2. 一旦标记过"已更新"，当天内缓存该状态，后续请求直接复用，不依赖 API 一致性
 * 3. 跨天时自动清除前一天的缓存
 */
const markUpdatedFlags = (funds: FundEstimate[], latestNavDates?: Record<string, string>): FundEstimate[] => {
  const today = getTodayStr();
  const dateCache = getFundDateCache();
  const navCache = getFundNavCache();
  const updatedCache = getFundUpdatedCache();
  const newDateCache: Record<string, string> = {};
  const newNavCache: Record<string, number> = {};

  // 跨天时清除前一天的已更新缓存
  if ((updatedCache as any)._today !== today) {
    saveFundUpdatedCache({ _today: today } as any);
  }

  const result = funds.map((f) => {
    if (!f.jzrq) return f;

    const currentNav = parseFloat(String(f.netValue || '0'));
    const cachedJzrq = dateCache[f.code] || '';
    const cachedNav = navCache[f.code] || 0;

    // 1. 优先检查已更新缓存：当天内已标记过 → 直接复用，不再依赖 API
    const cached = updatedCache[f.code];
    if (cached && cached.date === today) {
      console.log(`[Mark] ${f.code} ${f.name}: 命中已更新缓存, 使用缓存值 gsz=${cached.gsz}, gszzl=${cached.gszzl}`);
      // 更新基础缓存
      newDateCache[f.code] = f.jzrq;
      if (currentNav > 0) newNavCache[f.code] = currentNav;
      return {
        ...f,
        isUpdated: true,
        gsz: cached.gsz,
        estimateNet: parseFloat(cached.gsz) || f.estimateNet,
        gszzl: cached.gszzl,
        gszzlNum: cached.gszzlNum,
        dwjz: cached.gsz,
      };
    }

    // 2. 根据净值走势判断是否已更新：取蛋卷与东方财富两者中较新的净值日期
    const djDate = latestNavDates?.[f.code] || '';
    const latestDate = djDate > f.jzrq ? djDate : f.jzrq;
    const navPublished = latestDate === today && currentNav > 0;

    console.log(`[Mark] ${f.code} ${f.name}: latestDate=${latestDate}, jzrq=${f.jzrq}, cachedJzrq=${cachedJzrq}, today=${today}, nav=${currentNav}, cachedNav=${cachedNav}, navPublished=${navPublished}`);

    // 更新基础缓存
    newDateCache[f.code] = f.jzrq;
    if (currentNav > 0) newNavCache[f.code] = currentNav;

    if (navPublished) {
      // 仅当缓存净值确实来自上一交易日时才用差值计算，避免缓存被当日净值污染后得到 0.00%
      const canComputeFromCache =
        cachedNav > 0 && cachedNav !== currentNav && cachedJzrq !== f.jzrq;
      const actualRate = canComputeFromCache
        ? ((currentNav - cachedNav) / cachedNav * 100)
        : (f.navChgRt || 0);
      const actualRateStr = actualRate.toFixed(2);
      const replacedGsz = String(currentNav);

      console.log(`[Mark] ${f.code} 净值已发布，替换估值: gsz=${f.gsz} → nav=${currentNav}, gszzl=${f.gszzl} → rate=${actualRateStr}%, cachedNav=${cachedNav}`);

      // 写入已更新缓存，当天内后续请求直接复用
      const newUpdatedCache = { ...updatedCache };
      newUpdatedCache[f.code] = { date: today, gsz: replacedGsz, gszzl: actualRateStr, gszzlNum: actualRate };
      (newUpdatedCache as any)._today = today;
      saveFundUpdatedCache(newUpdatedCache);

      return {
        ...f,
        isUpdated: true,
        gsz: replacedGsz,
        estimateNet: currentNav,
        gszzl: actualRateStr,
        gszzlNum: actualRate,
        dwjz: replacedGsz,
      };
    }

    return { ...f, isUpdated: false };
  });

  // 保存基础缓存
  newDateCache._today = today;
  saveFundDateCache({ ...dateCache, ...newDateCache });
  saveFundNavCache({ ...navCache, ...newNavCache });
  return result;
};

// ============================================================
//  H5 预览模式使用内嵌模拟数据（Trae 云端沙箱无法访问外部 API）
//  微信小程序模式直接请求真实 API
// ============================================================

const MOCK_INDEX_DATA: IndexData[] = [
  { name: '上证指数', code: '000001', point: 3405.28, changeRate: 1.16, changeAmount: 38.92 },
  { name: '深证成指', code: '399001', point: 11287.54, changeRate: 0.89, changeAmount: 99.61 },
  { name: '创业板指', code: '399006', point: 2263.17, changeRate: 1.53, changeAmount: 34.08 },
];

const MOCK_HOT_FUNDS: FundEstimate[] = [
  { code: '005827', name: '易方达蓝筹精选混合', fundType: '混合型', netValue: 1.5234, expectGrowth: '2.31', estimateNet: 1.5585, gsz: '1.5585', gszzl: '2.31', gztime: '2025-06-27 15:00', dwjz: '1.5234', jzrq: '2025-06-26', gszzlNum: 2.31, navChgRt: 2.31 },
  { code: '161725', name: '招商中证白酒指数(LOF)', fundType: '指数型', netValue: 1.2856, expectGrowth: '1.87', estimateNet: 1.3096, gsz: '1.3096', gszzl: '1.87', gztime: '2025-06-27 15:00', dwjz: '1.2856', jzrq: '2025-06-26', gszzlNum: 1.87, navChgRt: 1.87 },
  { code: '110011', name: '易方达中小盘混合', fundType: '混合型', netValue: 4.3521, expectGrowth: '1.56', estimateNet: 4.4200, gsz: '4.4200', gszzl: '1.56', gztime: '2025-06-27 15:00', dwjz: '4.3521', jzrq: '2025-06-26', gszzlNum: 1.56, navChgRt: 1.56 },
  { code: '003095', name: '中欧医疗健康混合A', fundType: '混合型', netValue: 0.7842, expectGrowth: '-0.95', estimateNet: 0.7768, gsz: '0.7768', gszzl: '-0.95', gztime: '2025-06-27 15:00', dwjz: '0.7842', jzrq: '2025-06-26', gszzlNum: -0.95, navChgRt: -0.95 },
  { code: '001156', name: '申万菱信新能源汽车主题', fundType: '股票型', netValue: 2.1467, expectGrowth: '3.12', estimateNet: 2.2137, gsz: '2.2137', gszzl: '3.12', gztime: '2025-06-27 15:00', dwjz: '2.1467', jzrq: '2025-06-26', gszzlNum: 3.12, navChgRt: 3.12 },
];

const MOCK_SEARCH_MAP: Record<string, FundSearchItem[]> = {
  '易': [
    { code: '005827', name: '易方达蓝筹精选混合', type: '混合型-偏股', typeCode: '11', pinyin: 'YFDLJXHH' },
    { code: '110011', name: '易方达中小盘混合', type: '混合型-偏股', typeCode: '11', pinyin: 'YFDZXP' },
    { code: '007340', name: '易方达优质精选混合(QDII)', type: 'QDII', typeCode: '13', pinyin: 'YFDYJZHH' },
    { code: '110022', name: '易方达消费行业股票', type: '股票型', typeCode: '12', pinyin: 'YFDXFHY' },
  ],
  '招': [
    { code: '161725', name: '招商中证白酒指数(LOF)', type: '指数型', typeCode: '14', pinyin: 'ZSZSZBJZS' },
    { code: '217022', name: '招商产业债券A', type: '债券型', typeCode: '21', pinyin: 'ZSCY' },
  ],
  '医': [
    { code: '003095', name: '中欧医疗健康混合A', type: '混合型-偏股', typeCode: '11', pinyin: 'ZOYLJK' },
    { code: '001717', name: '工银前沿医疗股票', type: '股票型', typeCode: '12', pinyin: 'GYQLYL' },
  ],
};

const generateMockHistory = (baseNav: number): FundHistoryNav[] => {
  const list: FundHistoryNav[] = [];
  const now = new Date();
  let nav = baseNav * 0.95;
  for (let i = 30; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const change = (Math.random() - 0.48) * 0.03;
    nav = Math.max(0.5, nav * (1 + change));
    list.push({
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      nav: parseFloat(nav.toFixed(4)),
      accNav: parseFloat((nav * 1.2).toFixed(4)),
      changeRate: parseFloat((change * 100).toFixed(2)),
    });
  }
  return list;
};

// ============ API 函数 ============

// 获取大盘指数数据（直接请求，失败时降级模拟数据）
export const fetchIndexData = async (): Promise<IndexData[]> => {
  try {
    console.log('[API] 开始获取大盘指数...');
    const res = await request({
      url: 'https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f12,f14&secids=1.000001,0.399001,0.399006',
    });
    console.log('[API] 大盘指数响应:', JSON.stringify(res).substring(0, 200));
    const diff = res?.data?.diff || [];
    if (diff.length === 0) {
      if (process.env.TARO_ENV === 'h5') {
        console.warn('[API] 大盘指数数据为空，H5 预览使用模拟数据');
        return [...MOCK_INDEX_DATA];
      }
      throw new Error('大盘指数数据为空');
    }
    return diff.map((item: any) => ({
      name: item.f14,
      code: item.f12,
      point: item.f2,
      changeRate: item.f3,
      changeAmount: item.f4 || 0,
    }));
  } catch (e) {
    if (process.env.TARO_ENV === 'h5') {
      console.warn('[API] 获取大盘指数失败，H5 预览使用模拟数据', e);
      return [...MOCK_INDEX_DATA];
    }
    console.error('[API] 获取大盘指数失败', e);
    throw e instanceof Error ? e : new Error('大盘指数获取失败');
  }
};

// 获取基金实时估值（使用移动端 API，分批请求避免 URL 过长和超时）
const fetchFundInfoByCodes = async (codes: string[]): Promise<Record<string, any>> => {
  const result: Record<string, any> = {};
  if (codes.length === 0) return result;

  // 每批最多 10 个基金代码
  const BATCH_SIZE = 10;
  const batches: string[][] = [];
  for (let i = 0; i < codes.length; i += BATCH_SIZE) {
    batches.push(codes.slice(i, i + BATCH_SIZE));
  }

  for (const batch of batches) {
    try {
      const res = await request({
        url: `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=${batch.length}&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Ession=1&Fcodes=${batch.join(',')}`,
        header: { 'Referer': 'https://fundf10.eastmoney.com/' },
      });
      const datas = res?.Datas ?? res?.data?.Datas ?? [];
      datas.forEach((item: any) => {
        if (item.FCODE) result[item.FCODE] = item;
      });
    } catch (e) {
      console.error('[API] 获取基金信息失败(批次):', batch.join(','), e);
    }
  }
  return result;
};

/**
 * 通过蛋卷基金历史净值 API 获取最新一条净值
 * 比东方财富的 PDATE 字段更及时，用于检测净值是否已发布
 * 同时返回估算净值 gsz（如果有）
 */
const fetchLatestNavFromDanjuan = async (code: string): Promise<{ nav: number; jzrq: string; gsz?: number; gszzl?: number } | null> => {
  try {
    const res = await request<any>({
      url: `https://danjuanfunds.com/djapi/fund/nav/history/${code}?size=1&page=1`,
      header: { 'Referer': 'https://danjuanfunds.com/' },
      timeout: 8000,
    });
    const items = res?.data?.items || [];
    if (items.length === 0) return null;
    const latest = items[0];
    const nav = parseFloat(latest.nav || latest.value || '0');
    const jzrq = latest.date || '';
    const gsz = latest.gsz ? parseFloat(latest.gsz) : undefined;
    const rawRate = latest.percentage ?? latest.rate;
    const rate = rawRate != null && rawRate !== '' ? parseFloat(String(rawRate)) : NaN;
    if (nav > 0 && jzrq) {
      return { nav, jzrq, gsz, gszzl: Number.isFinite(rate) ? rate : undefined };
    }
    return null;
  } catch {
    return null;
  }
};

export const fetchFundEstimate = async (code: string): Promise<FundEstimate> => {
  // 并行请求东方财富 + 蛋卷基金
  const [infoMap, dj] = await Promise.all([
    fetchFundInfoByCodes([code]),
    fetchLatestNavFromDanjuan(code),
  ]);
  const item = infoMap[code];

  // 构建基础 fund 对象
  let fund: FundEstimate;
  if (item && item.GSZ != null && item.GSZZL != null) {
    fund = {
      code: item.FCODE || code,
      name: item.SHORTNAME || '',
      fundType: '',
      netValue: parseFloat(item.NAV) || 0,
      expectGrowth: String(item.GSZZL),
      estimateNet: parseFloat(String(item.GSZ)) || 0,
      gsz: String(item.GSZ),
      gszzl: String(item.GSZZL),
      gztime: item.GZTIME || '',
      dwjz: item.NAV || '--',
      jzrq: item.PDATE || '',
      gszzlNum: parseFloat(String(item.GSZZL)) || 0,
      navChgRt: parseFloat(item.NAVCHGRT) || 0,
    };
  } else {
    // 东方财富无估值 → 降级到移动端 API
    const gz = await fetchFundGZFromMobileAPI(code);
    if (gz) {
      fund = {
        code: gz.fundcode || code,
        name: gz.name || item?.SHORTNAME || '',
        fundType: '',
        netValue: parseFloat(gz.dwjz) || parseFloat(item?.NAV) || 0,
        expectGrowth: gz.gszzl || '0',
        estimateNet: parseFloat(gz.gsz) || 0,
        gsz: gz.gsz || '--',
        gszzl: gz.gszzl || '0',
        gztime: gz.gztime || '',
        dwjz: gz.dwjz || item?.NAV || '--',
        jzrq: gz.jzrq || item?.PDATE || '',
        gszzlNum: parseFloat(gz.gszzl) || 0,
        navChgRt: parseFloat(item?.NAVCHGRT) || 0,
      };
    } else {
      fund = {
        code,
        name: item?.SHORTNAME || '',
        fundType: '',
        netValue: parseFloat(item?.NAV) || 0,
        expectGrowth: item?.NAVCHGRT || '0',
        estimateNet: 0,
        gsz: '--',
        gszzl: item?.NAVCHGRT || '0',
        gztime: '',
        dwjz: item?.NAV || '--',
        jzrq: item?.PDATE || '',
        gszzlNum: parseFloat(item?.NAVCHGRT) || 0,
        navChgRt: parseFloat(item?.NAVCHGRT) || 0,
      };
    }
  }

  // 蛋卷有更新的数据 → 用蛋卷的净值和日期
  const latestNavDates: Record<string, string> = {};
  if (dj && dj.nav > 0) {
    // 记录蛋卷返回的最新净值日期（用于 markUpdatedFlags 判断已更新）
    latestNavDates[code] = dj.jzrq;
    const currentJzrq = fund.jzrq || '';
    if (dj.jzrq > currentJzrq || (dj.jzrq === currentJzrq && Math.abs(dj.nav - fund.netValue) > 0.0001) || (dj.jzrq !== '' && currentJzrq === '')) {
      console.log(`[API] 蛋卷覆盖: jzrq=${dj.jzrq}(原${currentJzrq}), nav=${dj.nav}(原${fund.netValue})`);
      fund = {
        ...fund,
        netValue: dj.nav,
        dwjz: String(dj.nav),
        jzrq: dj.jzrq,
        ...(dj.gszzl != null ? { navChgRt: dj.gszzl } : {}),
      };
    }
  }

  return markUpdatedFlags([fund], latestNavDates)[0];
};

/**
 * 获取基金实时估值（使用东方财富移动端 API 作为备选）
 */
const fetchFundGZFromMobileAPI = async (code: string): Promise<Record<string, string> | null> => {
  try {
    const res = await request({
      url: `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=1&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Ession=1&Fcodes=${code}`,
      header: { 'Referer': 'https://fundf10.eastmoney.com/' },
      timeout: 8000,
    });
    const datas = res?.Datas ?? res?.data?.Datas ?? [];
    if (datas.length > 0) {
      const item = datas[0];
      if (item.GSZ != null && item.GSZZL != null) {
        return {
          fundcode: code,
          name: item.SHORTNAME || '',
          gsz: String(item.GSZ),
          gszzl: String(item.GSZZL),
          gztime: item.GZTIME || '',
          dwjz: String(item.NAV || ''),
          jzrq: item.PDATE || '',
        };
      }
    }
    return null;
  } catch {
    return null;
  }
};

export const fetchBatchFundEstimate = async (codes: string[]): Promise<FundEstimate[]> => {
  const infoMap = await fetchFundInfoByCodes(codes);
  const today = getTodayStr();
  const estimateCache = getFundEstimateCache();

  // 第一遍：用东方财富数据，标记哪些基金缺少估值
  const missingGZ: string[] = [];
  const result = codes.map((code) => {
    const item = infoMap[code];
    if (item && item.GSZ != null && item.GSZZL != null) {
      // 有实时估值，缓存它
      const gsz = String(item.GSZ);
      const gszzl = String(item.GSZZL);
      const gszzlNum = parseFloat(String(item.GSZZL)) || 0;
      estimateCache[code] = { gsz, gszzl, gszzlNum, gztime: item.GZTIME || '', date: today };
      return {
        code: item.FCODE || code,
        name: item.SHORTNAME || '',
        fundType: '',
        netValue: parseFloat(item.NAV) || 0,
        expectGrowth: gszzl,
        estimateNet: parseFloat(gsz) || 0,
        gsz,
        gszzl,
        gztime: item.GZTIME || '',
        dwjz: item.NAV || '--',
        jzrq: item.PDATE || '',
        gszzlNum,
        navChgRt: parseFloat(item.NAVCHGRT) || 0,
      };
    }
    missingGZ.push(code);
    return {
      code,
      name: item?.SHORTNAME || '',
      fundType: '',
      netValue: parseFloat(item?.NAV) || 0,
      expectGrowth: item?.NAVCHGRT || '0',
      estimateNet: 0,
      gsz: '--',
      gszzl: item?.NAVCHGRT || '0',
      gztime: '',
      dwjz: item?.NAV || '--',
      jzrq: item?.PDATE || '',
      gszzlNum: parseFloat(item?.NAVCHGRT) || 0,
      navChgRt: parseFloat(item?.NAVCHGRT) || 0,
    };
  });

  // 第二遍：对缺少估值的基金，尝试移动端 API
  if (missingGZ.length > 0) {
    console.log(`[API] ${missingGZ.length} 只基金无东方财富估值，尝试移动端 API...`);
    await Promise.allSettled(missingGZ.map(async (code) => {
      const gz = await fetchFundGZFromMobileAPI(code);
      if (gz) {
        const idx = codes.indexOf(code);
        if (idx !== -1) {
          // 有实时估值，缓存它
          const gsz = gz.gsz || '--';
          const gszzl = gz.gszzl || '0';
          const gszzlNum = parseFloat(gz.gszzl) || 0;
          estimateCache[code] = { gsz, gszzl, gszzlNum, gztime: gz.gztime || '', date: today };
          result[idx] = {
            code: gz.fundcode || code,
            name: gz.name || result[idx].name,
            fundType: '',
            netValue: parseFloat(gz.dwjz) || result[idx].netValue,
            expectGrowth: gszzl,
            estimateNet: parseFloat(gsz) || 0,
            gsz,
            gszzl,
            gztime: gz.gztime || '',
            dwjz: gz.dwjz || result[idx].dwjz,
            jzrq: gz.jzrq || result[idx].jzrq,
            gszzlNum,
            navChgRt: result[idx].navChgRt,
          };
        }
      }
    }));
  }

  // 对仍然没有估值的基金，使用缓存的估值数据（今天的）
  codes.forEach((code, idx) => {
    if (result[idx].gsz === '--' || !result[idx].gsz) {
      const cached = estimateCache[code];
      if (cached && cached.date === today) {
        console.log(`[API] ${code} 使用缓存估值: gsz=${cached.gsz}, gszzl=${cached.gszzl}`);
        result[idx] = {
          ...result[idx],
          gsz: cached.gsz,
          gszzl: cached.gszzl,
          gszzlNum: cached.gszzlNum,
          estimateNet: parseFloat(cached.gsz) || 0,
          gztime: cached.gztime,
        };
      }
    }
  });

  // 保存估值缓存
  saveFundEstimateCache(estimateCache);

  // 第三遍：通过蛋卷基金历史净值API检测净值是否更新（比东方财富 PDATE 更及时）
  console.log(`[API] 通过蛋卷基金检测净值更新...`);
  const latestNavDates: Record<string, string> = {};
  await Promise.allSettled(codes.map(async (code) => {
    const dj = await fetchLatestNavFromDanjuan(code);
    if (dj && dj.nav > 0) {
      // 记录蛋卷返回的最新净值日期（用于 markUpdatedFlags 判断已更新）
      latestNavDates[code] = dj.jzrq;
      const idx = codes.indexOf(code);
      if (idx !== -1) {
        const current = result[idx];
        const currentJzrq = current.jzrq || '';
        // 蛋卷日期更新 OR 日期相同但净值不同 → 使用蛋卷数据
        const shouldUpdate = dj.jzrq > currentJzrq
          || (dj.jzrq === currentJzrq && Math.abs(dj.nav - (current.netValue || 0)) > 0.0001)
          || (dj.jzrq !== '' && currentJzrq === '');
        if (shouldUpdate) {
          console.log(`[API] 蛋卷基金 ${code}: jzrq=${dj.jzrq} (当前=${currentJzrq}), nav=${dj.nav} (当前=${current.netValue})`);
          result[idx] = {
            ...current,
            netValue: dj.nav,
            dwjz: String(dj.nav),
            jzrq: dj.jzrq,
            ...(dj.gszzl != null ? { navChgRt: dj.gszzl } : {}),
          };
          // 净值更新后，清除该基金的估值缓存（因为已有新净值）
          if (dj.jzrq === today) {
            delete estimateCache[code];
            saveFundEstimateCache(estimateCache);
          }
        }
      }
    }
  }));

  return markUpdatedFlags(result, latestNavDates);
};

// 基金搜索联想
export const fetchFundSearch = async (keyword: string): Promise<FundSearchItem[]> => {
  try {
    const res = await request({
      url: `https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${encodeURIComponent(keyword)}`,
      header: { 'Referer': 'https://fundf10.eastmoney.com/' },
    });
    const datas = res?.Datas ?? res?.data?.Datas ?? [];
    return datas
      .map((item: any) => ({
        code: item.CODE || item._id || '',
        name: item.NAME || '',
        type: item.CATEGORYDESC || '基金',
        typeCode: String(item.CATEGORY || ''),
        pinyin: item.JP || '',
      }))
      .filter((item) => item.code && item.name)
      .slice(0, 20);
  } catch (e) {
    if (process.env.TARO_ENV === 'h5') {
      console.warn('[API] 基金搜索失败，H5 预览使用模拟数据', e);
      const results: FundSearchItem[] = [];
      Object.keys(MOCK_SEARCH_MAP).forEach((key) => {
        if (keyword.includes(key) || key.includes(keyword)) {
          MOCK_SEARCH_MAP[key].forEach((item) => {
            if (!results.find((r) => r.code === item.code)) results.push({ ...item });
          });
        }
      });
      return results;
    }
    console.error('[API] 基金搜索失败', e);
    throw e instanceof Error ? e : new Error('基金搜索失败');
  }
};

// 获取基金历史净值
export const fetchFundHistoryNav = async (code: string): Promise<FundHistoryNav[]> => {
  console.log(`[API] 开始获取基金${code}历史净值`);
  try {
    // 使用蛋卷基金 API（东方财富历史净值接口已失效）
    const res = await request({
      url: `https://danjuanfunds.com/djapi/fund/nav/history/${code}?size=365&page=1`,
      header: { 'Referer': 'https://danjuanfunds.com/' },
    });
    const items = res?.data?.items || [];
    console.log(`[API] 蛋卷基金返回 ${items.length} 条历史净值`);
    if (items.length > 0) {
      return items.map((item: any) => ({
        date: item.date || '',
        nav: parseFloat(item.nav || item.value) || 0,
        accNav: parseFloat(item.value || item.nav) || 0,
        changeRate: parseFloat(item.percentage) || 0,
      }));
    }
  } catch (e) {
    console.error(`[API] 获取基金${code}历史净值失败(蛋卷)`, e);
  }
  // 降级：尝试东方财富旧接口
  try {
    const res = await request({
      url: `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList?FCode=${code}&Range=y&pageIndex=1&pageSize=365&plat=Android&appType=ttjj&product=EFund&Version=1`,
      header: { 'Referer': 'https://fundf10.eastmoney.com/' },
    });
    const datas = res?.Datas ?? res?.data?.Datas ?? [];
    if (datas.length > 0) {
      return datas.map((item: any) => ({
        date: item.PDATE || item.FSRQ || '',
        nav: parseFloat(item.NAV || item.DWJZ) || 0,
        accNav: parseFloat(item.ACCNAV || item.LJJZ) || 0,
        changeRate: parseFloat(item.NAVCHGRT || item.JZZZL) || 0,
      }));
    }
  } catch (e) {
    console.error(`[API] 获取基金${code}历史净值失败(东财)`, e);
  }
  if (process.env.TARO_ENV === 'h5') {
    // 仅 H5 预览环境使用模拟历史数据
    const mock = MOCK_HOT_FUNDS.find((f) => f.code === code);
    return generateMockHistory(mock?.netValue || 1.0);
  }
  throw new Error('历史净值数据获取失败');
};

/**
 * 获取多页历史净值（用于定投回测）
 * 蛋卷接口按页返回，每页约 365 条（约 1.5 年），合并后按日期升序去重
 */
export const fetchFundHistoryNavPages = async (
  code: string,
  pages: number = 2
): Promise<FundHistoryNav[]> => {
  const safePages = Math.min(Math.max(1, Math.round(pages)), 4);
  const pageList = Array.from({ length: safePages }, (_, i) => i + 1);
  const results = await Promise.allSettled(
    pageList.map((page) =>
      request<any>({
        url: `https://danjuanfunds.com/djapi/fund/nav/history/${code}?size=365&page=${page}`,
        header: { Referer: 'https://danjuanfunds.com/' },
        timeout: 15000,
      })
    )
  );

  const merged: FundHistoryNav[] = [];
  results.forEach((r) => {
    if (r.status !== 'fulfilled') return;
    const items = r.value?.data?.items || [];
    items.forEach((item: any) => {
      const date = item.date || '';
      const nav = parseFloat(item.nav || item.value) || 0;
      if (!date || !(nav > 0)) return;
      merged.push({
        date,
        nav,
        accNav: parseFloat(item.value || item.nav) || 0,
        changeRate: parseFloat(item.percentage) || 0,
      });
    });
  });

  if (merged.length > 0) {
    const map: Record<string, FundHistoryNav> = {};
    merged.forEach((item) => {
      map[item.date] = item;
    });
    return Object.values(map).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  // 降级：复用单页接口（含东财/模拟数据降级）
  const fallback = await fetchFundHistoryNav(code);
  return [...fallback].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
};

// 热门基金池（覆盖主流品类，确保涨跌都有代表性）
const HOT_FUND_POOL = [
  // 股票型
  '005827', '110011', '161725', '003095', '001938', '519674', '519772',
  '005595', '519736', '007119', '260108', '163406', '161005', '012414',
  // 指数型
  '510300', '510500', '159915', '510050', '512100', '159949',
  '512480', '159941', '512760', '159869',
  // 混合型
  '005879', '001714', '000961', '163402', '519732',
  // 债券型（低波动）
  '000012', '110003', '006327', '005461',
];

// ============================================================
//  热门涨跌榜
// ============================================================
/** 最近5天日期范围 */
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const lastFiveDays = () => {
  const d = new Date();
  d.setDate(d.getDate() - 4);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// 通过排行榜 API 获取涨跌幅榜（直接返回完整数据，无需二次请求）
const fetchRankFunds = async (type: 'up' | 'down'): Promise<FundEstimate[]> => {
  try {
    const direction = type === 'up' ? 'desc' : 'asc';
    const url = `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNRank?op=ph&dt=0&ft=all&rs=&gs=0&sc=NAVCHGRT&st=${direction}&sd=${lastFiveDays()}&ed=${todayStr()}&qdii=&tabSubtype=,,,,,&pi=1&pn=20&dx=1&v=0.123`;
    const res = await request<any>({ url, header: { Referer: 'https://fundf10.eastmoney.com/' } });

    // 兼容不同的响应结构：res.Datas 或 res.data.Datas
    let datas = res?.Datas ?? res?.data?.Datas;
    if (!datas) {
      console.warn(`[API] 排行榜(${type}) Datas 为空, res keys:`, Object.keys(res || {}));
      if (res?.data) console.warn(`[API] res.data keys:`, Object.keys(res.data));
      return [];
    }
    // Datas 可能是 JSON 字符串，需要解析
    if (typeof datas === 'string') {
      try { datas = JSON.parse(datas); } catch { /* ignore */ }
    }
    if (!Array.isArray(datas)) {
      console.warn(`[API] 排行榜(${type}) Datas 非数组:`, typeof datas, String(datas).substring(0, 200));
      return [];
    }
    if (datas.length > 0) {
      console.log(`[API] 排行榜(${type}) 第1条 keys:`, Object.keys(datas[0]));
      console.log(`[API] 排行榜(${type}) 第1条:`, JSON.stringify(datas[0]).substring(0, 300));
    }
    console.log(`[API] 热门${type === 'up' ? '涨幅' : '跌幅'}榜:`, datas.length, '条');

    const funds = datas.map((item: any) => {
      // 兼容多种可能的字段名
      const code = item.FCODE || item.CODE || item.fcode || '';
      const name = item.SHORTNAME || item.SHORT_NAME || item.NAME || '';
      const nav = parseFloat(item.NAV || item.DWJZ || item.nav || '0');
      const navChgRt = parseFloat(item.NAVCHGRT || item.gszzl || '0');
      const gsz = item.GSZ != null ? String(item.GSZ) : (item.ESTNAV != null ? String(item.ESTNAV) : '');
      const gszzl = item.GSZZL != null ? String(item.GSZZL) : (navChgRt ? String(navChgRt) : '0');
      const gztime = item.GZTIME || item.GZ_TIME || '';
      const pdate = item.PDATE || item.FSRQ || '';

      return {
        code,
        name,
        fundType: '',
        netValue: nav,
        expectGrowth: gszzl,
        estimateNet: parseFloat(gsz) || nav,
        gsz: gsz || '--',
        gszzl,
        gztime,
        dwjz: String(nav || '--'),
        jzrq: pdate,
        gszzlNum: parseFloat(gszzl) || 0,
        navChgRt,
      } as FundEstimate;
    });
    return markUpdatedFlags(funds).slice(0, 10);
  } catch (e) {
    console.error(`[API] 获取排行榜失败(${type})`, e);
    return [];
  }
};

// 获取热门基金涨跌幅榜
export const fetchHotFunds = async (type: 'up' | 'down' = 'up'): Promise<FundEstimate[]> => {
  try {
    console.log(`[API] 开始获取热门${type === 'up' ? '涨幅' : '跌幅'}榜`);
    const funds = await fetchRankFunds(type);
    console.log(`[API] 排行榜返回 ${funds.length} 条数据`);
    if (funds.length > 0) return funds;
    // 降级到本地基金池 — FundMNFInfo 返回的是 API 原始对象，需要映射字段
    console.log(`[API] 排行榜为空，降级到本地基金池(${type})，基金池数量:`, HOT_FUND_POOL.length);
    const infoMap = await fetchFundInfoByCodes(HOT_FUND_POOL);
    console.log(`[API] FundMNFInfo 返回 ${Object.keys(infoMap).length} 只基金`);
    const allFunds = Object.values(infoMap)
      .filter(Boolean)
      .map((item: any) => {
        const gsz = item.GSZ != null ? String(item.GSZ) : String(item.NAV || '');
        const gszzl = item.GSZZL != null ? String(item.GSZZL) : (item.NAVCHGRT || '0');
        return {
          code: item.FCODE || '',
          name: item.SHORTNAME || '',
          fundType: '',
          netValue: parseFloat(item.NAV) || 0,
          expectGrowth: gszzl,
          estimateNet: parseFloat(gsz) || 0,
          gsz,
          gszzl,
          gztime: item.GZTIME || '',
          dwjz: item.NAV || '--',
          jzrq: item.PDATE || '',
          gszzlNum: parseFloat(gszzl) || 0,
          navChgRt: parseFloat(item.NAVCHGRT) || 0,
        } as FundEstimate;
      });
    console.log(`[API] 降级后处理 ${allFunds.length} 只基金`);
    const sorted = allFunds
      .sort((a, b) => type === 'up' ? b.navChgRt - a.navChgRt : a.navChgRt - b.navChgRt)
      .slice(0, 10);
    console.log(`[API] 排序后返回 ${sorted.length} 只基金`);
    return sorted;
  } catch (e) {
    console.error('[API] 获取热门基金失败', e);
    return [];
  }
};

// ============================================================
//  基金涨跌分布
// ============================================================

export interface FundDistribution {
  /** ≤-5% */
  le5: number;
  /** -5~-3% */
  m5m3: number;
  /** -3~-1% */
  m3m1: number;
  /** -1~0% */
  m1_0: number;
  /** 0% */
  zero: number;
  /** 0~1% */
  '0_1': number;
  /** 1~3% */
  '1_3': number;
  /** 3~5% */
  '3_5': number;
  /** ≥5% */
  ge5: number;
  /** 下跌总数 */
  down: number;
  /** 上涨总数 */
  up: number;
  /** 更新时间 */
  updateTime: string;
}

/**
 * 获取基金涨跌分布
 * 数据来源：东方财富基金排名API
 */
export const fetchFundDistribution = async (): Promise<FundDistribution> => {
  const defaultResult: FundDistribution = {
    le5: 0, m5m3: 0, m3m1: 0, m1_0: 0, zero: 0,
    '0_1': 0, '1_3': 0, '3_5': 0, ge5: 0,
    down: 0, up: 0, updateTime: '',
  };

  try {
    console.log('[API] 开始获取基金涨跌分布...');

    // 扩展基金池，覆盖更多基金
    const EXTENDED_FUND_POOL = [
      // 股票型基金
      '005827', '110011', '161725', '003095', '001938', '519674', '519772',
      '005595', '519736', '007119', '260108', '163406', '161005', '012414',
      // 指数型基金
      '510300', '510500', '159915', '510050', '512100', '159949',
      '512480', '159941', '512760', '159869', '515030', '516160',
      '512880', '512800', '512200', '512400', '515220', '515210',
      '515790', '159819', '516110', '159825', '159928', '512690',
      '512170', '512010', '512660', '159995', '159869', '515980',
      // 混合型基金
      '005879', '001714', '000961', '163402', '519732',
      // 债券型基金
      '000012', '110003', '006327', '005461',
    ];

    // 去重
    const uniquePool = [...new Set(EXTENDED_FUND_POOL)];
    console.log('[API] 基金池数量:', uniquePool.length);

    // 批量获取基金数据
    const batchSize = 10;
    const allRates: number[] = [];

    for (let i = 0; i < uniquePool.length; i += batchSize) {
      const batch = uniquePool.slice(i, i + batchSize);
      const codes = batch.join(',');

      try {
        const url = `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=${batch.length}&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Ession=1&Fcodes=${codes}`;
        const res = await request<any>({
          url,
          header: { 'Referer': 'https://fundf10.eastmoney.com/' },
          timeout: 10000,
        });

        const datas = res?.Datas ?? res?.data?.Datas ?? [];
        datas.forEach((item: any) => {
          const rate = parseFloat(item.NAVCHGRT) || 0;
          allRates.push(rate);
        });
      } catch (e) {
        console.error('[API] 批次请求失败:', batch.join(','), e);
      }
    }

    console.log('[API] 基金涨跌分布: 获取', allRates.length, '只基金');

    if (allRates.length === 0) {
      return defaultResult;
    }

    const distribution: FundDistribution = {
      le5: 0, m5m3: 0, m3m1: 0, m1_0: 0, zero: 0,
      '0_1': 0, '1_3': 0, '3_5': 0, ge5: 0,
      down: 0, up: 0, updateTime: '',
    };

    allRates.forEach((rate) => {
      if (rate <= -5) distribution.le5++;
      else if (rate <= -3) distribution.m5m3++;
      else if (rate <= -1) distribution.m3m1++;
      else if (rate < 0) distribution.m1_0++;
      else if (rate === 0) distribution.zero++;
      else if (rate <= 1) distribution['0_1']++;
      else if (rate <= 3) distribution['1_3']++;
      else if (rate <= 5) distribution['3_5']++;
      else distribution.ge5++;
    });

    distribution.down = distribution.le5 + distribution.m5m3 + distribution.m3m1 + distribution.m1_0;
    distribution.up = distribution['0_1'] + distribution['1_3'] + distribution['3_5'] + distribution.ge5;

    const now = new Date();
    distribution.updateTime = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    console.log('[API] 基金涨跌分布结果:', distribution);
    return distribution;
  } catch (e) {
    console.error('[API] 获取基金涨跌分布失败', e);
    return defaultResult;
  }
};

// ============================================================
//  板块总览
// ============================================================

export interface SectorOverview {
  /** 板块代码 */
  code: string;
  /** 板块名称 */
  name: string;
  /** 基金数量 */
  fundCount: number;
  /** 连涨天数 */
  consecutiveDays: number;
  /** 涨跌幅 */
  changeRate: number;
  /** 板块包含的基金代码列表 */
  fundCodes: string[];
}

/**
 * 获取板块总览（按涨幅排序）
 * 数据来源：行业板块代表性基金的平均涨跌幅
 */
export const fetchSectorOverview = async (count: number = 10): Promise<SectorOverview[]> => {
  try {
    console.log('[API] 开始获取板块总览...');

    // 行业板块关键词（用于搜索相关基金）
    const sectorKeywords = [
      { keyword: '半导体', name: '半导体' },
      { keyword: '军工', name: '军工' },
      { keyword: '医疗', name: '医疗' },
      { keyword: '白酒', name: '白酒' },
      { keyword: '证券', name: '证券' },
      { keyword: '银行', name: '银行' },
      { keyword: '房地产', name: '房地产' },
      { keyword: '有色金属', name: '有色金属' },
      { keyword: '煤炭', name: '煤炭' },
      { keyword: '钢铁', name: '钢铁' },
      { keyword: '光伏', name: '光伏' },
      { keyword: '新能源', name: '新能源' },
      { keyword: '游戏', name: '游戏' },
      { keyword: '人工智能', name: '人工智能' },
      { keyword: '汽车', name: '汽车' },
      { keyword: '农业', name: '农业' },
    ];

    // 获取每个板块的代表性ETF和相关基金
    const sectorResults: SectorOverview[] = [];

    for (const sector of sectorKeywords.slice(0, count)) {
      try {
        // 搜索板块相关基金
        const searchRes = await request<any>({
          url: `https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${encodeURIComponent(sector.keyword)}`,
          header: { 'Referer': 'https://fundf10.eastmoney.com/' },
          timeout: 10000,
        });

        const searchDatas = searchRes?.Datas ?? searchRes?.data?.Datas ?? [];
        console.log(`[API] 板块"${sector.keyword}"搜索结果:`, searchDatas.length, '只基金');

        if (searchDatas.length > 0) {
          // 获取前5只基金的涨跌幅数据
          const topFunds = searchDatas.slice(0, 5).map((item: any) => item.CODE || item._id || '');
          const fundsRes = await request<any>({
            url: `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=${topFunds.length}&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Ession=1&Fcodes=${topFunds.join(',')}`,
            header: { 'Referer': 'https://fundf10.eastmoney.com/' },
            timeout: 10000,
          });

          const fundsDatas = fundsRes?.Datas ?? fundsRes?.data?.Datas ?? [];
          if (fundsDatas.length > 0) {
            // 计算平均涨跌幅
            let totalRate = 0;
            let count = 0;
            fundsDatas.forEach((item: any) => {
              const rate = parseFloat(item.NAVCHGRT) || 0;
              totalRate += rate;
              count++;
            });

            const avgRate = count > 0 ? totalRate / count : 0;
            const allFundCodes = searchDatas.map((item: any) => item.CODE || item._id || '').filter(Boolean);

            sectorResults.push({
              code: sector.keyword,
              name: sector.name,
              fundCount: allFundCodes.length,
              consecutiveDays: 0,
              changeRate: avgRate,
              fundCodes: allFundCodes,
            });
          }
        }
      } catch (e) {
        console.warn(`[API] 板块"${sector.keyword}"搜索失败:`, e);
      }
    }

    console.log('[API] 板块总览结果:', JSON.stringify(sectorResults));
    return sectorResults.sort((a, b) => b.changeRate - a.changeRate);
  } catch (e) {
    console.error('[API] 获取板块总览失败', e);
    return [];
  }
};

// ============================================================
//  板块资金流向
// ============================================================

/**
 * 获取行业板块资金流向（按主力净流入排序）
 * @param count 获取数量
 * @param sortField 排序字段：f62=主力净流入，f184=主力净占比
 * @param direction 1=降序，0=升序
 */
export const fetchSectorFlows = async (
  count: number = 20,
  sortField: string = 'f62',
  direction: number = 1,
): Promise<SectorFlow[]> => {
  console.log('[API] 获取板块资金流向... dir=' + direction);
  const url = 'https://push2.eastmoney.com/api/qt/clist/get?fid=' + sortField + '&po=' + direction + '&pz=' + count + '&pn=1&np=1&fltt=2&invt=2&fs=m:90+t:2&fields=f12,f14,f2,f3,f62,f184,f66,f69,f72,f75,f78,f81,f84,f87,f124';

  const mockSectors: SectorFlow[] = [
    { code: 'BK0056', name: '半导体', changeRate: 2.35, mainNetInflow: 1560000000, mainRatio: 35.2, superLargeInflow: 850000000, largeInflow: 420000000, mediumInflow: 180000000, smallInflow: 110000000, price: 856.23 },
    { code: 'BK0425', name: '证券', changeRate: 1.82, mainNetInflow: 1230000000, mainRatio: 28.5, superLargeInflow: 680000000, largeInflow: 340000000, mediumInflow: 130000000, smallInflow: 80000000, price: 145.67 },
    { code: 'BK0057', name: '计算机应用', changeRate: 1.56, mainNetInflow: 980000000, mainRatio: 22.8, superLargeInflow: 520000000, largeInflow: 270000000, mediumInflow: 110000000, smallInflow: 80000000, price: 567.34 },
    { code: 'BK0088', name: '保险', changeRate: 1.23, mainNetInflow: 750000000, mainRatio: 18.6, superLargeInflow: 410000000, largeInflow: 210000000, mediumInflow: 80000000, smallInflow: 50000000, price: 89.45 },
    { code: 'BK0037', name: '银行', changeRate: 0.98, mainNetInflow: 620000000, mainRatio: 15.3, superLargeInflow: 340000000, largeInflow: 170000000, mediumInflow: 60000000, smallInflow: 50000000, price: 56.78 },
    { code: 'BK0060', name: '医疗服务', changeRate: 1.67, mainNetInflow: 580000000, mainRatio: 14.2, superLargeInflow: 320000000, largeInflow: 160000000, mediumInflow: 50000000, smallInflow: 50000000, price: 1234.56 },
    { code: 'BK0063', name: '白酒', changeRate: 1.34, mainNetInflow: 450000000, mainRatio: 11.1, superLargeInflow: 250000000, largeInflow: 120000000, mediumInflow: 40000000, smallInflow: 40000000, price: 2345.67 },
    { code: 'BK0065', name: '新能源', changeRate: 0.87, mainNetInflow: 380000000, mainRatio: 9.3, superLargeInflow: 210000000, largeInflow: 100000000, mediumInflow: 40000000, smallInflow: 30000000, price: 678.90 },
    { code: 'BK0070', name: '光伏', changeRate: 0.76, mainNetInflow: 320000000, mainRatio: 7.8, superLargeInflow: 180000000, largeInflow: 80000000, mediumInflow: 30000000, smallInflow: 30000000, price: 456.78 },
    { code: 'BK0080', name: '锂电池', changeRate: 0.65, mainNetInflow: 280000000, mainRatio: 6.8, superLargeInflow: 150000000, largeInflow: 70000000, mediumInflow: 30000000, smallInflow: 30000000, price: 567.89 },
  ];

  const outflowMock = mockSectors.map(s => ({ ...s, mainNetInflow: -s.mainNetInflow, changeRate: -s.changeRate }));

  try {
    const parsed = await fetchJsonp<any>(url);
    console.log('[API] push2 解析成功, keys:', Object.keys(parsed || {}));
    const diff = parsed?.data?.diff || parsed?.diff || [];
    console.log('[API] push2 数据条数:', diff.length);

    if (diff.length > 0) {
      console.log('[API] 板块第1条:', JSON.stringify(diff[0]).substring(0, 200));
      return diff.map((item: any) => ({
        code: item.f12 || '',
        name: item.f14 || '',
        changeRate: item.f3 || 0,
        mainNetInflow: item.f62 || 0,
        mainRatio: item.f184 || 0,
        superLargeInflow: item.f66 || 0,
        largeInflow: item.f72 || 0,
        mediumInflow: item.f78 || 0,
        smallInflow: item.f84 || 0,
        price: item.f2 || 0,
      }));
    }
    console.warn('[API] 板块资金流向返回空数据，使用模拟数据');
    return direction === 1 ? mockSectors : outflowMock;
  } catch (e) {
    console.error('[API] 获取板块资金流向失败，使用模拟数据:', e);
    return direction === 1 ? mockSectors : outflowMock;
  }
};

// ============================================================
//  大盘资金流向汇总
// ============================================================

export interface MarketFlowSummary {
  /** 机构（超大单净流入） */
  institutional: number;
  /** 主力（超大单+大单净流入） */
  mainForce: number;
  /** 大户（中单净流入） */
  largeRetail: number;
  /** 散户（小单净流入） */
  smallRetail: number;
}

/**
 * 获取大盘资金流向汇总（沪市+深市合计）
 * 数据来源：东方财富 push2 API
 */
export const fetchMarketFlowSummary = async (): Promise<MarketFlowSummary> => {
  try {
    console.log('[API] 开始获取大盘资金流向...');

    // 获取沪市和深市的资金流向数据
    const res = await request<any>({
      url: 'https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f12,f14,f62,f66,f72,f78,f84&secids=1.000001,0.399001',
      header: { 'Referer': 'https://www.eastmoney.com/' },
      timeout: 15000,
    });

    console.log('[API] 大盘资金流向响应:', JSON.stringify(res).substring(0, 300));

    const diff = res?.data?.diff || [];
    if (diff.length === 0) {
      console.warn('[API] 大盘资金流向数据为空');
      throw new Error('empty');
    }

    let institutional = 0, mainForce = 0, largeRetail = 0, smallRetail = 0;
    diff.forEach((item: any) => {
      // f66: 超大单净流入, f72: 大单净流入, f78: 中单净流入, f84: 小单净流入
      const inst = parseFloat(item.f66) || 0;   // 超大单净流入
      const main = parseFloat(item.f72) || 0;   // 大单净流入
      const large = parseFloat(item.f78) || 0;  // 中单净流入
      const small = parseFloat(item.f84) || 0;  // 小单净流入

      institutional += inst;
      mainForce += main;
      largeRetail += large;
      smallRetail += small;

      console.log(`[API] ${item.f14}: 超大单=${inst}, 大单=${main}, 中单=${large}, 小单=${small}`);
    });

    console.log('[API] 大盘资金流向汇总: 机构=', institutional, '主力=', mainForce, '大户=', largeRetail, '散户=', smallRetail);

    return { institutional, mainForce, largeRetail, smallRetail };
  } catch (e) {
    console.error('[API] 获取大盘资金流向失败', e);
    return { institutional: 0, mainForce: 0, largeRetail: 0, smallRetail: 0 };
  }
};

// ============================================================
//  指数详情 & 分时走势
// ============================================================

/**
 * 获取指数详细数据（含成交额、振幅、最高最低等）
 * secid 格式: "1.000001"(上证) "0.399001"(深证) "0.399006"(创业板)
 */
export const fetchIndexDetail = async (secid: string): Promise<IndexData | null> => {
  try {
    const res = await request<any>({
      url: `https://push2.eastmoney.com/api/qt/stock/get?secid=${secid}&fields=f43,f44,f45,f46,f47,f48,f50,f57,f58,f60,f116,f117,f162,f168,f169,f170,f171`,
      header: { Referer: 'https://quote.eastmoney.com/' },
    });
    const d = res?.data;
    if (!d) return null;
    const point = (d.f43 || 0) / 100;
    const preClose = (d.f60 || 0) / 100;
    return {
      name: d.f58 || '',
      code: d.f57 || '',
      point,
      changeRate: d.f170 != null ? d.f170 / 100 : 0,
      changeAmount: d.f169 != null ? d.f169 / 100 : 0,
      volume: d.f47 || 0,      // 成交量（手）
      turnover: d.f48 || 0,    // 成交额（元）
      amplitude: d.f171 != null ? d.f171 / 100 : 0,
      high: (d.f44 || 0) / 100,
      low: (d.f45 || 0) / 100,
      open: (d.f46 || 0) / 100,
      preClose,
    };
  } catch (e) {
    console.error('[API] 获取指数详情失败', secid, e);
    return null;
  }
};

/**
 * 获取指数分时走势（分钟级数据）
 * 返回当天 9:30-15:00 的逐分钟数据
 */
export const fetchIndexTrend = async (secid: string): Promise<IndexTrendPoint[]> => {
  try {
    const res = await request<any>({
      url: `https://push2.eastmoney.com/api/qt/stock/trends2/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f52,f53,f54,f55,f56,f57,f58&iscr=0&ndays=1`,
      header: { Referer: 'https://quote.eastmoney.com/' },
    });
    const trends = res?.data?.trends || [];
    console.log('[API] 指数分时数据:', trends.length, '条');
    return trends.map((item: string) => {
      // 格式: "HH:MM,价格,均价,成交量,成交额, ..."
      const parts = item.split(',');
      return {
        time: parts[0] || '',
        price: parseFloat(parts[1]) || 0,
        avgPrice: parseFloat(parts[2]) || 0,
        volume: parseInt(parts[3]) || 0,
      };
    });
  } catch (e) {
    console.error('[API] 获取指数分时走势失败', secid, e);
    return [];
  }
};

/**
 * 获取指数历史K线（用于日K、周K等）
 * @param secid 指数代码
 * @param klt K线类型: 101=日K 102=周K 103=月K
 * @param limit 获取数量
 */
export const fetchIndexKline = async (secid: string, klt: number = 101, limit: number = 120): Promise<{ date: string; open: number; close: number; high: number; low: number; volume: number }[]> => {
  try {
    const res = await request<any>({
      url: `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57&klt=${klt}&fqt=1&end=20500101&lmt=${limit}`,
      header: { Referer: 'https://quote.eastmoney.com/' },
    });
    const klines = res?.data?.klines || [];
    return klines.map((item: string) => {
      const parts = item.split(',');
      return {
        date: parts[0] || '',
        open: parseFloat(parts[1]) || 0,
        close: parseFloat(parts[2]) || 0,
        high: parseFloat(parts[3]) || 0,
        low: parseFloat(parts[4]) || 0,
        volume: parseInt(parts[5]) || 0,
      };
    });
  } catch (e) {
    console.error('[API] 获取指数K线失败', secid, e);
    return [];
  }
};

// ============================================================
//  重仓股穿透
// ============================================================

const getStockSecId = (stock: any): string => {
  const code = String(stock?.GPDM || '');
  if (!code) return '';
  const market = String(stock?.NEWTEXCH ?? stock?.TEXCH ?? '');
  if (market === '1' || market === '0' || market === '116') {
    return `${market}.${code}`;
  }
  if (market === '5') return `116.${code}`;
  if (/^\d{6}$/.test(code)) {
    return `${code.startsWith('6') ? '1' : '0'}.${code}`;
  }
  return '';
};

/**
 * 获取基金前十大重仓股（含实时行情涨跌）
 * 数据来源：东方财富基金持仓接口 + push2 行情接口
 */
export const fetchFundTopStocks = async (code: string): Promise<FundTopStocks> => {
  const url = `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNInverstPosition?FCODE=${code}&deviceid=1&plat=Android&product=EFund&version=6.2.8`;
  const res = await request<any>({
    url,
    header: { Referer: 'https://fundf10.eastmoney.com/' },
    timeout: 10000,
  });
  const datas = res?.Datas ?? res?.data?.Datas;
  const reportDate = String(res?.Expansion || res?.data?.Expansion || '');
  const rawStocks = Array.isArray(datas?.fundStocks) ? datas.fundStocks : [];
  if (!rawStocks.length) {
    return { reportDate, stocks: [] };
  }

  const secIds: string[] = rawStocks.map((s: any) => getStockSecId(s));
  const stocks: FundTopStock[] = rawStocks.map((s: any, index: number) => ({
    code: String(s.GPDM || ''),
    name: String(s.GPJC || ''),
    weight: parseFloat(s.JZBL) || 0,
    changeRate: null,
    price: null,
    changeType: s.PCTNVCHGTYPE || '',
    changePercent: s.PCTNVCHG != null && s.PCTNVCHG !== '' ? parseFloat(s.PCTNVCHG) : null,
    industry: s.INDEXNAME || '',
    secId: secIds[index],
  }));

  const validSecIds = Array.from(new Set(secIds.filter(Boolean)));
  if (validSecIds.length > 0) {
    try {
      const quoteRes = await request<any>({
        url: `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&invt=2&fields=f12,f13,f14,f2,f3&secids=${validSecIds.join(',')}`,
        header: { Referer: 'https://quote.eastmoney.com/' },
        timeout: 8000,
      });
      const diff = quoteRes?.data?.diff ?? [];
      const quoteMap: Record<string, { price: number | null; rate: number | null }> = {};
      diff.forEach((d: any) => {
        const key = `${d.f13}.${d.f12}`;
        quoteMap[key] = {
          price: typeof d.f2 === 'number' ? d.f2 : null,
          rate: typeof d.f3 === 'number' ? d.f3 : null,
        };
      });
      stocks.forEach((stock) => {
        const quote = stock.secId ? quoteMap[stock.secId] : undefined;
        if (quote) {
          stock.price = quote.price;
          stock.changeRate = quote.rate;
        }
      });
    } catch (e) {
      console.warn('[API] 重仓股实时行情获取失败', e);
    }
  }

  return { reportDate, stocks };
};