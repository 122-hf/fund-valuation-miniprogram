import Taro from '@tarojs/taro';
import { cloudRequest } from './cloudRequest';

// 请求配置
interface RequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  data?: Record<string, any>;
  header?: Record<string, string>;
  timeout?: number;
  retries?: number;
}

// 基础请求函数（自动降级：直连失败 → 云函数代理）
export const request = <T = any>(options: RequestOptions): Promise<T> => {
  const {
    url,
    method = 'GET',
    data = {},
    header = {},
    timeout = 8000,
    retries = 0,
  } = options;

  // 直连请求（超时上限 10 秒，失败尽快转云函数兜底）
  const directRequest = (): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const attempt = (remaining: number) => {
        try {
          Taro.request({
            url,
            method,
            data,
            header,
            timeout: Math.min(timeout, 10000),
            success: (res) => {
              if (res.statusCode >= 200 && res.statusCode < 300) {
                resolve(res.data as T);
              } else {
                if (remaining > 0) {
                  attempt(remaining - 1);
                } else {
                  reject(new Error(`请求失败: ${res.statusCode}`));
                }
              }
            },
            fail: (err) => {
              if (remaining > 0) {
                attempt(remaining - 1);
              } else {
                reject(new Error(err.errMsg || '网络请求失败'));
              }
            },
          });
        } catch (e) {
          if (remaining > 0) {
            attempt(remaining - 1);
          } else {
            reject(new Error(e instanceof Error ? e.message : '网络请求异常'));
          }
        }
      };
      attempt(retries);
    });
  };

  // 云函数代理请求（带超时保护）
  const cloudProxyRequest = (): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('云函数调用超时'));
      }, 15000);

      cloudRequest<T>(url, header)
        .then((res) => {
          clearTimeout(timer);
          resolve(res);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });
  };

  // 自动降级：先直连，失败后尝试云函数
  return directRequest().catch((directErr) => {
    console.warn(`[Request] 直连失败: ${url}`, directErr.message);
    // 无论是否启用云函数模式，都尝试使用云函数代理
    return cloudProxyRequest().catch((cloudErr) => {
      console.error(`[Request] 云函数也失败: ${url}`, cloudErr.message);
      throw new Error(`网络请求失败: ${directErr.message}`);
    });
  });
};

// JSONP 解析工具（用于基金估值接口，支持云函数降级）
export const fetchJsonp = <T = any>(url: string): Promise<T> => {
  const directFetch = (): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      try {
        Taro.request({
          url,
          method: 'GET',
          header: { 'Accept': '*/*' },
          timeout: 8000,
          success: (res) => {
            try {
              let text = res.data as string;
              if (typeof text !== 'string') {
                resolve(text as T);
                return;
              }
              const match = text.match(/\((\{.+\})\)/);
              if (match && match[1]) {
                resolve(JSON.parse(match[1]) as T);
              } else {
                reject(new Error('JSONP 解析失败'));
              }
            } catch (e) {
              reject(new Error('JSONP 数据解析异常'));
            }
          },
          fail: (err) => {
            reject(new Error(err.errMsg || 'JSONP 请求失败'));
          },
        });
      } catch (e) {
        reject(new Error(e instanceof Error ? e.message : 'JSONP 请求异常'));
      }
    });
  };

  return directFetch().catch((directErr) => {
    console.warn(`[FetchJsonp] 直连失败，尝试云函数: ${url}`, directErr.message);
    return cloudRequest<T>(url).catch((cloudErr) => {
      console.error(`[FetchJsonp] 云函数也失败: ${url}`, cloudErr.message);
      throw new Error(`网络请求失败: ${directErr.message}`);
    });
  });
};

// 批量请求并发控制
export const batchRequest = async <T>(
  tasks: (() => Promise<T>)[],
  concurrency = 3,
): Promise<T[]> => {
  const results: T[] = new Array(tasks.length);
  let index = 0;

  const worker = async () => {
    while (index < tasks.length) {
      const i = index++;
      results[i] = await tasks[i]();
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
};
