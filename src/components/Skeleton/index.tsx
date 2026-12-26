import React from 'react';
import { View } from '@tarojs/components';
import styles from './index.module.scss';

// 首页骨架屏
export const HomeSkeleton: React.FC = () => (
  <View className={styles.skeleton}>
    {/* 大盘指数骨架 */}
    <View className={styles.indexBar}>
      {[1, 2, 3].map((i) => (
        <View key={i} className={styles.indexCard}>
          <View className={`${styles.block} ${styles.blockSmall}`} />
          <View className={`${styles.block} ${styles.blockLarge}`} />
          <View className={`${styles.block} ${styles.blockMedium}`} />
        </View>
      ))}
    </View>
    {/* 列表骨架 */}
    {[1, 2, 3, 4, 5].map((i) => (
      <View key={i} className={styles.listItem}>
        <View className={styles.listLeft}>
          <View className={`${styles.block} ${styles.blockTitle}`} />
          <View className={`${styles.block} ${styles.blockSubtitle}`} />
        </View>
        <View className={styles.listRight}>
          <View className={`${styles.block} ${styles.blockRate}`} />
          <View className={`${styles.block} ${styles.blockValue}`} />
        </View>
      </View>
    ))}
  </View>
);

// 列表项骨架
export const ListSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <View className={styles.skeleton}>
    {[...Array(count)].map((_, i) => (
      <View key={i} className={styles.listItem}>
        <View className={styles.listLeft}>
          <View className={`${styles.block} ${styles.blockTitle}`} />
          <View className={`${styles.block} ${styles.blockSubtitle}`} />
        </View>
        <View className={styles.listRight}>
          <View className={`${styles.block} ${styles.blockRate}`} />
          <View className={`${styles.block} ${styles.blockValue}`} />
        </View>
      </View>
    ))}
  </View>
);
