import React from 'react';
import { View, Text } from '@tarojs/components';
import { formatIndexPoint, formatChangeRate, getChangeColorClass } from '@/utils/format';
import { type IndexData } from '@/types/fund';
import styles from './index.module.scss';

interface IndexCardProps {
  data: IndexData;
  onClick?: () => void;
}

const IndexCard: React.FC<IndexCardProps> = ({ data, onClick }) => {
  const colorClass = getChangeColorClass(data.changeRate);
  const rateClass = data.changeRate > 0
    ? styles.rateUp
    : data.changeRate < 0
      ? styles.rateDown
      : styles.rateFlat;
  const dotClass = data.changeRate > 0
    ? styles.dotUp
    : data.changeRate < 0
      ? styles.dotDown
      : styles.dotFlat;
  const arrow = data.changeRate > 0 ? '▲' : data.changeRate < 0 ? '▼' : '';
  const amount = Number.isFinite(data.changeAmount) ? data.changeAmount : 0;
  const amountText = `${amount > 0 ? '+' : ''}${amount.toFixed(2)}`;

  return (
    <View className={styles.indexCard} onClick={onClick}>
      <View className={styles.nameRow}>
        <View className={`${styles.dot} ${dotClass}`} />
        <Text className={styles.indexName}>{data.name}</Text>
      </View>
      <Text key={`point-${data.point}`} className={`${styles.indexPoint} ${colorClass}`}>
        {formatIndexPoint(data.point)}
      </Text>
      <View className={styles.rateRow}>
        <Text key={`rate-${data.changeRate}`} className={`${styles.indexRate} ${rateClass}`}>
          {arrow ? `${arrow} ` : ''}{formatChangeRate(data.changeRate)}
        </Text>
      </View>
      <Text key={`amount-${data.changeAmount}`} className={`${styles.indexAmount} ${colorClass}`}>{amountText}</Text>
    </View>
  );
};

export default IndexCard;
