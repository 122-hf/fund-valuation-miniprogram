import React from 'react';
import { View, Text } from '@tarojs/components';
import { formatChangeRate, getChangeColorClass } from '@/utils/format';
import { type FundEstimate } from '@/types/fund';
import styles from './index.module.scss';

interface FundItemProps {
  data: FundEstimate;
  onClick?: () => void;
  showTime?: boolean;
  compact?: boolean;
}

const FundItem: React.FC<FundItemProps> = ({ data, onClick, showTime = false, compact = false }) => {
  const rateNum = data.gszzlNum || parseFloat(data.gszzl) || 0;
  const colorClass = getChangeColorClass(rateNum);

  return (
    <View className={styles.fundItem} onClick={onClick}>
      <View className={styles.left}>
        <View className={styles.nameRow}>
          <Text className={styles.fundName}>{data.name || `基金${data.code}`}</Text>
          {data.isUpdated && (
            <Text className={styles.updatedTag}>已更新</Text>
          )}
        </View>
        <Text className={styles.fundCode}>{data.code}</Text>
        {showTime && data.gztime && (
          <Text className={styles.updateTime}>更新于 {data.gztime}</Text>
        )}
      </View>
      <View className={styles.right}>
        <Text className={`${styles.changeRate} ${colorClass} ${compact ? styles.changeRateCompact : ''}`}>
          {formatChangeRate(rateNum)}
        </Text>
        {!compact && (
          <Text className={styles.netValue}>
            估算 {data.gsz || '--'}
          </Text>
        )}
      </View>
    </View>
  );
};

export default FundItem;
