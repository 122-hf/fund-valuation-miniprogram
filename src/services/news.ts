import { request } from '@/utils/request';

/** 财经资讯条目 */
export interface FinanceNews {
  code: string;
  title: string;
  summary: string;
  source: string;
  publishTime: string;
  url: string;
  image?: string;
}

const NEWS_API =
  'https://np-listapi.eastmoney.com/comm/web/getNewsByColumns?client=web&biz=web_news_col&column=345&order=1&needInteractData=0&page_index=1&page_size=';

const toTimestamp = (time: string): number => {
  if (!time) return 0;
  const t = new Date(time.replace(/-/g, '/')).getTime();
  return isNaN(t) ? 0 : t;
};

/** 将 "2026-12-25 15:18:48" 格式化为 "2026-12-25 15:18" */
export const formatNewsTime = (time: string): string => (time ? time.slice(0, 16) : '');

/** 获取财经要闻（东方财富聚合各大媒体，包含国内/国际重磅资讯） */
export const fetchFinanceNews = async (limit = 10): Promise<FinanceNews[]> => {
  const res = await request<any>({
    url: `${NEWS_API}${limit}&req_trace=${Date.now()}`,
    header: { Referer: 'https://www.eastmoney.com/' },
    timeout: 12000,
  });

  const list = res?.data?.list || [];
  return list
    .map((item: any) => ({
      code: String(item.code || ''),
      title: item.title || '',
      summary: item.summary || '',
      source: item.mediaName || '东方财富',
      publishTime: item.showTime || '',
      url: item.uniqueUrl || item.url || '',
      image: item.image || '',
    }))
    .filter((item: FinanceNews) => item.code && item.title)
    .sort((a: FinanceNews, b: FinanceNews) => toTimestamp(b.publishTime) - toTimestamp(a.publishTime));
};

const decodeHtml = (text: string): string =>
  text
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ldquo;/gi, '“')
    .replace(/&rdquo;/gi, '”')
    .replace(/&hellip;/gi, '…')
    .replace(/&mdash;/gi, '—')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\u3000/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** 从东方财富文章页 HTML 中提取正文段落 */
const extractArticleParagraphs = (html: string): string[] => {
  const start = html.indexOf('id="ContentBody"');
  if (start < 0) return [];

  let body = html.slice(start);
  // 正文结束边界：广告位、文尾声明，以及部分文章末尾附带的“今日要闻/机构策略”推荐板块
  const endMarkers = [
    'em_handle_adv_close',
    'marketing.dfcfs.cn',
    'id="ad_context3"',
    'class="zwothers"',
    '<!-- 文尾部其它信息 -->',
    '<strong>今日要闻</strong>',
    '<strong>机构策略</strong>',
  ];
  let end = body.length;
  for (const marker of endMarkers) {
    const idx = body.indexOf(marker);
    if (idx > 0 && idx < end) end = idx;
  }
  body = body.slice(0, end);
  body = body
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const paragraphs = body.match(/<p[^>]*>[\s\S]*?<\/p>/gi) || [];
  return paragraphs
    .map((p) => decodeHtml(p))
    .filter((p) => p && p.length > 1 && !/^（文章来源[:：]/.test(p) && !/^文章来源[:：]/.test(p));
};

/** 获取资讯正文段落（失败时返回空数组，由页面降级展示摘要） */
export const fetchNewsContent = async (url: string): Promise<string[]> => {
  if (!url) return [];
  const html = await request<string>({
    url,
    header: { Referer: 'https://www.eastmoney.com/' },
    timeout: 15000,
  });
  if (typeof html !== 'string') return [];
  return extractArticleParagraphs(html);
};

// 当前选中的资讯（用于详情页展示，避免超长 URL 参数）
let selectedNews: FinanceNews | null = null;

export const setSelectedNews = (news: FinanceNews): void => {
  selectedNews = news;
};

export const getSelectedNews = (): FinanceNews | null => selectedNews;
