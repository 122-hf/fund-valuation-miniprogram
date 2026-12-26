import React, { useEffect, useState } from 'react';
import { View, Text } from '@tarojs/components';
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro';
import {
  fetchNewsContent,
  fetchFinanceNews,
  getSelectedNews,
  type FinanceNews,
} from '@/services/news';
import { useThemeClass } from '@/utils/theme';
import styles from './index.module.scss';

const NewsDetailPage: React.FC = () => {
  const { params } = useRouter();
  const themeClass = useThemeClass();
  const [news, setNews] = useState<FinanceNews | null>(null);
  const [paragraphs, setParagraphs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const selected = getSelectedNews();
      let target: FinanceNews | null = null;
      if (selected && (!params.code || selected.code === params.code)) {
        target = selected;
      } else if (params.code) {
        // 转发/深链进入时从最新资讯列表中按 code 找回该条资讯
        try {
          const list = await fetchFinanceNews(50);
          target = list.find((item) => item.code === params.code) || null;
        } catch (e) {
          console.error('[NewsDetail] 重新获取资讯失败', e);
        }
      }
      if (cancelled) return;
      if (!target) {
        setLoading(false);
        return;
      }
      setNews(target);
      try {
        const data = await fetchNewsContent(target.url);
        if (!cancelled) setParagraphs(data);
      } catch (e) {
        console.error('[NewsDetail] 正文加载失败', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [params.code]);

  useShareAppMessage(() => ({
    title: news?.title || '财经要闻',
    path: `/pages/news-detail/index?code=${encodeURIComponent(news?.code || params.code || '')}`,
  }));

  const copyLink = () => {
    if (!news?.url) {
      Taro.showToast({ title: '暂无原文链接', icon: 'none' });
      return;
    }
    Taro.setClipboardData({ data: news.url });
  };

  const goBack = () => {
    Taro.navigateBack();
  };

  if (!news) {
    return (
      <View className={`${styles.page} ${themeClass}`}>
        <View className={styles.empty}>
          <Text className={styles.emptyText}>资讯内容已失效，请返回重试</Text>
          <View className={styles.backBtn} onClick={goBack}>
            <Text className={styles.backBtnText}>返回</Text>
          </View>
        </View>
      </View>
    );
  }

  const usingSummary = !loading && paragraphs.length === 0 && !!news.summary;
  const content = paragraphs.length > 0 ? paragraphs : (news.summary ? [news.summary] : []);

  return (
    <View className={`${styles.page} ${themeClass}`}>
      {/* 标题与来源 */}
      <View className={styles.headerCard}>
        <View className={styles.metaRow}>
          <Text className={styles.sourceTag}>{news.source}</Text>
          <Text className={styles.publishTime}>{news.publishTime}</Text>
        </View>
        <Text className={styles.title}>{news.title}</Text>
      </View>

      {/* 正文 */}
      <View className={styles.contentCard}>
        {loading ? (
          <View className={styles.loadingWrap}>
            <Text className={styles.loadingText}>正文加载中...</Text>
          </View>
        ) : content.length > 0 ? (
          content.map((p, idx) => (
            <Text key={idx} className={idx === 0 ? styles.lead : styles.paragraph}>
              {p}
            </Text>
          ))
        ) : (
          <Text className={styles.paragraph}>暂无正文内容，可复制原文链接查看完整报道</Text>
        )}
        {usingSummary && (
          <Text className={styles.summaryNote}>以上为资讯摘要，完整内容请复制原文链接查看</Text>
        )}
      </View>

      {/* 来源信息与操作 */}
      <View className={styles.footerCard}>
        <View className={styles.sourceRow}>
          <Text className={styles.sourceLabel}>内容来源</Text>
          <Text className={styles.sourceValue}>{news.source}</Text>
        </View>
        <View className={styles.sourceRow}>
          <Text className={styles.sourceLabel}>发布时间</Text>
          <Text className={styles.sourceValue}>{news.publishTime}</Text>
        </View>
        <View className={styles.copyBtn} onClick={copyLink}>
          <Text className={styles.copyBtnText}>复制原文链接</Text>
        </View>
      </View>

      <View className={styles.disclaimer}>
        <Text className={styles.disclaimerText}>
          资讯内容来源于公开渠道，仅供参考，不构成投资建议
        </Text>
      </View>
    </View>
  );
};

export default NewsDetailPage;
