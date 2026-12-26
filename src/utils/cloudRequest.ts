/**
 * 云函数请求工具
 * 通过 apiProxy 云函数请求外部 API，绕过小程序域名限制
 * 在云开发环境下使用，非云开发环境自动降级为直接请求
 */
import Taro from '@tarojs/taro';

let useCloud = false;

/** 检测是否可用云开发 */
export const initCloudMode = () => {
  try {
    if (Taro.cloud) {
      useCloud = true;
      console.log('[Cloud] 云函数模式已启用');
    }
  } catch {
    useCloud = false;
  }
};

/**
 * 通过云函数代理请求外部 API
 * @param url 完整的 API URL
 * @param headers 请求头（可选）
 * @returns API 返回的 JSON 数据
 */
export const cloudRequest = <T = any>(
  url: string,
  headers: Record<string, string> = {}
): Promise<T> => {
  // 如果云开发未启用，尝试初始化
  if (!useCloud) {
    try {
      if (Taro.cloud) {
        Taro.cloud.init({ env: 'cloud1-d0gsr6ryke3f766a6', traceUser: true });
        useCloud = true;
        console.log('[Cloud] 云函数模式已自动启用');
      } else {
        throw new Error('Taro.cloud 不存在');
      }
    } catch (e) {
      console.warn('[Cloud] 云开发初始化失败:', e);
      throw new Error('云开发未启用');
    }
  }

  return new Promise((resolve, reject) => {
    console.log('[Cloud] 调用云函数 apiProxy, url:', url);
    Taro.cloud.callFunction({
      name: 'apiProxy',
      data: { url, headers },
      success: (res: any) => {
        console.log('[Cloud] 云函数调用成功:', JSON.stringify(res).substring(0, 200));
        const result = res.result;
        if (result?.code === 0) {
          resolve(result.data as T);
        } else {
          console.error('[Cloud] 云函数返回错误:', result);
          reject(new Error(result?.message || '云函数调用失败'));
        }
      },
      fail: (err) => {
        console.error('[Cloud] 云函数调用失败:', err);
        reject(err);
      },
    });
  });
};

/** 获取当前模式 */
export const isCloudMode = () => useCloud;
