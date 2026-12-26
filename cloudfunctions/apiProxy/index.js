/**
 * 通用 API 代理云函数
 * 前端调用: wx.cloud.callFunction({ name: 'apiProxy', data: { url } })
 */
const cloud = require('wx-server-sdk');
const http = require('http');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

function doGet(url, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const parsed = new URL(url);
    const options = {
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.eastmoney.com/',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    };
    const req = client.get(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
        } else {
          resolve(data);
        }
      });
    });
    req.on('error', (e) => {
      console.error('[Proxy] 请求错误:', e.message);
      reject(new Error(`请求错误: ${e.message}`));
    });
    req.setTimeout(timeout, () => {
      console.error('[Proxy] 请求超时:', url);
      req.destroy();
      reject(new Error('超时'));
    });
  });
}

async function doGetWithRetry(url, maxRetries = 2, delay = 1000) {
  let lastError;
  for (let i = 0; i < maxRetries; i++) {
    try {
      console.log(`[Proxy] 第 ${i + 1} 次请求: ${url}`);
      const result = await doGet(url, i === 0 ? 20000 : 30000);
      console.log(`[Proxy] 请求成功，数据长度: ${result.length}`);
      return result;
    } catch (e) {
      lastError = e;
      console.warn(`[Proxy] 第 ${i + 1} 次请求失败: ${e.message}`);
      if (i < maxRetries - 1) {
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastError || new Error('请求失败');
}

exports.main = async (event) => {
  const { url } = event;
  if (!url) return { code: -1, message: 'url is required' };

  try {
    const parsedUrl = new URL(url);
    const hostname = parsedUrl.hostname;

    // 允许东方财富全部子域名（行情、基金、资讯、原文页等）及蛋卷、天天基金估值域名
    const otherAllowed = ['danjuanfunds.com', '1234567.com.cn'];
    const isAllowed =
      hostname === 'eastmoney.com' ||
      hostname.endsWith('.eastmoney.com') ||
      otherAllowed.some((h) => hostname === h || hostname.endsWith(`.${h}`));

    if (!isAllowed) {
      return { code: -2, message: '域名不在白名单' };
    }

    const text = await doGetWithRetry(url);

    try {
      const m = text.match(/\((\{[\s\S]+\})\)/);
      return { code: 0, data: m ? JSON.parse(m[1]) : JSON.parse(text) };
    } catch {
      return { code: 0, data: text };
    }
  } catch (e) {
    console.error('[Proxy] 最终失败:', e.message);
    return { code: -4, message: e.message || '请求失败' };
  }
};