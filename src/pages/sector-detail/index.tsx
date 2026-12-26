import React, { useState, useEffect } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { useRouter } from '@tarojs/taro';
import { request } from '@/utils/request';
import { formatChangeRate, getChangeColorClass } from '@/utils/format';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

interface FundItem {
  code: string;
  name: string;
  nav: number;
  navChangeRate: number;
  estimateNav: number;
  estimateRate: number;
  updateTime: string;
}

const SectorDetailPage: React.FC = () => {
  const themeClass = useThemeClass();
  const router = useRouter();
  const [funds, setFunds] = useState<FundItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sectorName, setSectorName] = useState('');

  useEffect(() => {
    const name = decodeURIComponent(router.params.name || '');
    const codes = router.params.codes || '';
    setSectorName(name);
    if (codes) {
      loadFundData(codes.split(','));
    }
  }, []);

  const loadFundData = async (codes: string[]) => {
    try {
      setLoading(true);
      const codesStr = codes.join(',');
      const res = await request<any>({
        url: `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=${codes.length}&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Ession=1&Fcodes=${codesStr}`,
        header: { 'Referer': 'https://fundf10.eastmoney.com/' },
        timeout: 15000,
      });

      const datas = res?.Datas ?? res?.data?.Datas ?? [];
      if (datas.length > 0) {
        const fundList = datas.map((item: any) => ({
          code: item.FCODE || '',
          name: item.SHORTNAME || '',
          nav: parseFloat(item.NAV) || 0,
          navChangeRate: parseFloat(item.NAVCHGRT) || 0,
          estimateNav: parseFloat(item.GSZ) || 0,
          estimateRate: parseFloat(item.GSZZL) || 0,
          updateTime: item.GZTIME || '',
        }));
        setFunds(fundList);
      }
    } catch (e) {
      console.error('[SectorDetail] 加载基金数据失败', e);
    } finally {
      setLoading(false);
    }
  };

  const goDetail = (code: string) => {
    Taro.navigateTo({ url: `/pages/detail/index?code=${code}` });
  };

  return (
    <View className={`${styles.page} ${themeClass}`}>
      <View className={styles.header}>
        <Text className={styles.title}>{sectorName}</Text>
        <Text className={styles.subtitle}>共 {funds.length} 只基金</Text>
      </View>

      {loading ? (
        <View className={styles.loading}>加载中...</View>
      ) : funds.length === 0 ? (
        <View className={styles.emptyWrap}>
          <Text className={styles.emptyText}>暂无基金数据</Text>
        </View>
      ) : (
        <View className={styles.list}>
          {funds.map((fund) => (
            <View key={fund.code} className={styles.item} onClick={() => goDetail(fund.code)}>
              <View className={styles.left}>
                <Text className={styles.fundName}>{fund.name}</Text>
                <Text className={styles.fundCode}>{fund.code}</Text>
              </View>
              <View className={styles.right}>
                <View className={styles.navInfo}>
                  <Text className={styles.navLabel}>净值</Text>
                  <Text className={styles.navValue}>{fund.nav.toFixed(4)}</Text>
                  <Text className={`${styles.navChange} ${getChangeColorClass(fund.navChangeRate)}`}>
                    {formatChangeRate(fund.navChangeRate)}
                  </Text>
                </View>
                <View className={styles.estimateInfo}>
                  <Text className={styles.navLabel}>估算</Text>
                  <Text className={styles.estimateValue}>{fund.estimateNav.toFixed(4)}</Text>
                  <Text className={`${styles.navChange} ${getChangeColorClass(fund.estimateRate)}`}>
                    {formatChangeRate(fund.estimateRate)}
                  </Text>
                </View>
                {fund.updateTime && (
                  <Text className={styles.updateTime}>更新于 {fund.updateTime}</Text>
                )}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

export default SectorDetailPage;
