import React from 'react';
import { View, Text, Button } from '@tarojs/components';
import styles from './index.module.scss';

interface EmptyProps {
  text?: string;
  buttonText?: string;
  onButtonClick?: () => void;
}

const Empty: React.FC<EmptyProps> = ({
  text = '暂无数据',
  buttonText,
  onButtonClick,
}) => (
  <View className={styles.empty}>
    <View className={styles.illustration}>
      <View className={`${styles.bar} ${styles.barShort}`} />
      <View className={`${styles.bar} ${styles.barTall}`} />
      <View className={`${styles.bar} ${styles.barMid}`} />
    </View>
    <Text className={styles.text}>{text}</Text>
    {buttonText && onButtonClick && (
      <Button className={styles.button} onClick={onButtonClick}>
        {buttonText}
      </Button>
    )}
  </View>
);

export default Empty;
