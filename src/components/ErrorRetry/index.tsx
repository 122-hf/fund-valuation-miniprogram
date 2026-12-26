import React from 'react';
import { View, Text, Button } from '@tarojs/components';
import styles from './index.module.scss';

interface ErrorRetryProps {
  message?: string;
  onRetry?: () => void;
}

const ErrorRetry: React.FC<ErrorRetryProps> = ({
  message = '加载失败，请检查网络连接',
  onRetry,
}) => (
  <View className={styles.container}>
    <View className={styles.icon}>
      <Text className={styles.iconText}>!</Text>
    </View>
    <Text className={styles.message}>{message}</Text>
    {onRetry && (
      <Button className={styles.retryBtn} onClick={onRetry}>
        重试
      </Button>
    )}
  </View>
);

export default ErrorRetry;
