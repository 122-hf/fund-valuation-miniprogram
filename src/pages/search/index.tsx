import React, { useState, useRef, useCallback, useEffect } from 'react';
import { View, Text, Input } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import Empty from '@/components/Empty';
import { ListSkeleton } from '@/components/Skeleton';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

const SearchPage: React.FC = () => {
  const themeClass = useThemeClass();
  const {
    searchHistory,
    searchResult,
    searchLoading,
    search,
    clearHistory,
    checkInWatchlist,
    addWatchlist,
    removeWatchlist,
  } = useFundStore();

  const [keyword, setKeyword] = useState('');
  const [showHistory, setShowHistory] = useState(true);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  // 防抖搜索
  const handleInput = useCallback((value: string) => {
    setKeyword(value);
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    if (!value.trim()) {
      setShowHistory(true);
      return;
    }
    setShowHistory(false);
    debounceTimer.current = setTimeout(() => {
      search(value);
    }, 500);
  }, []);

  // 点击搜索历史
  const handleHistoryClick = (kw: string) => {
    setKeyword(kw);
    setShowHistory(false);
    search(kw);
  };

  // 清空搜索历史
  const handleClearHistory = () => {
    Taro.showModal({
      title: '提示',
      content: '确定要清空搜索历史吗？',
      success: (res) => {
        if (res.confirm) {
          clearHistory();
        }
      },
    });
  };

  // 跳转详情
  const goDetail = (code: string) => {
    Taro.navigateTo({ url: `/pages/detail/index?code=${code}` });
  };

  // 切换自选
  const toggleWatchlist = (code: string, name: string, e: any) => {
    e.stopPropagation();
    if (checkInWatchlist(code)) {
      removeWatchlist(code);
    } else {
      addWatchlist(code, name);
    }
  };

  // 清除输入
  const handleClear = () => {
    setKeyword('');
    setShowHistory(true);
  };

  return (
    <View className={`${styles.page} ${themeClass}`}>
      {/* 搜索框 */}
      <View className={styles.searchHeader}>
        <View className={styles.searchBox}>
          <View className={styles.searchIcon} />
          <Input
            className={styles.searchInput}
            type="text"
            value={keyword}
            placeholder="输入基金代码或名称"
            placeholderClass={styles.placeholder}
            onInput={(e) => handleInput(e.detail.value)}
            focus
          />
          {keyword && (
            <Text className={styles.clearBtn} onClick={handleClear}>
              ✕
            </Text>
          )}
        </View>
      </View>

      {/* 搜索历史 */}
      {showHistory && searchHistory.length > 0 && (
        <View className={styles.historySection}>
          <View className={styles.historyHeader}>
            <Text className={styles.historyTitle}>搜索历史</Text>
            <Text className={styles.clearHistory} onClick={handleClearHistory}>
              清空
            </Text>
          </View>
          <View className={styles.historyTags}>
            {searchHistory.map((item, index) => (
              <View
                key={`${item.keyword}-${index}`}
                className={styles.historyTag}
                onClick={() => handleHistoryClick(item.keyword)}
              >
                <Text className={styles.historyTagText}>{item.keyword}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* 搜索结果 */}
      {searchLoading ? (
        <ListSkeleton count={6} />
      ) : !showHistory && searchResult.length === 0 && keyword.trim() ? (
        <Empty text="未找到相关基金" />
      ) : (
        <View className={styles.resultList}>
          {searchResult.map((item) => {
            const isAdded = checkInWatchlist(item.code);
            return (
              <View
                key={item.code}
                className={styles.resultItem}
                onClick={() => goDetail(item.code)}
              >
                <View className={styles.resultLeft}>
                  <View className={styles.resultRow}>
                    <Text className={styles.resultName}>{item.name}</Text>
                    <Text className={styles.resultType}>{item.type}</Text>
                  </View>
                  <Text className={styles.resultCode}>{item.code}</Text>
                </View>
                <View
                  className={`${styles.watchlistBtn} ${isAdded ? styles.added : ''}`}
                  onClick={(e) => toggleWatchlist(item.code, item.name, e)}
                >
                  <Text className={styles.watchlistBtnText}>
                    {isAdded ? '已添加' : '+ 自选'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* 合规提示 */}
      <View className={styles.disclaimer}>
        <Text className={styles.disclaimerText}>
          估值为盘中估算值，仅供参考，不构成任何投资建议
        </Text>
      </View>
    </View>
  );
};

export default SearchPage;
