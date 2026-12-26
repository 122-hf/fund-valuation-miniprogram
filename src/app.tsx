import { useEffect } from 'react';
import { useDidShow, useDidHide } from '@tarojs/taro';
import Taro from '@tarojs/taro';
import { initCloudMode } from './utils/cloudRequest';
// 全局样式
import './app.scss';

// 生产环境关闭调试日志，减少性能开销与信息暴露（保留 warn/error 便于排查）
if (process.env.NODE_ENV === 'production') {
  console.log = () => {};
}

function App(props) {
  useEffect(() => {
    // 启用云开发，通过云函数代理请求外部API
    try {
      if (Taro.cloud) {
        Taro.cloud.init({ env: 'cloud1-d0gsr6ryke3f766a6', traceUser: true });
        initCloudMode();
        console.log('[App] 云开发已启用');
      } else {
        console.log('[App] Taro.cloud 不可用，使用直连模式');
      }
    } catch (e) {
      console.warn('[App] 云开发初始化失败:', e);
    }

    // 检测小程序新版本，提示用户重启更新
    try {
      const updateManager = (Taro as any).getUpdateManager?.();
      if (updateManager) {
        updateManager.onUpdateReady(() => {
          Taro.showModal({
            title: '更新提示',
            content: '新版本已经准备好，是否重启应用？',
            success: (res) => {
              if (res.confirm) updateManager.applyUpdate();
            },
          });
        });
        updateManager.onUpdateFailed(() => {});
      }
    } catch (e) {
      console.warn('[App] 检查更新失败:', e);
    }
  }, []);

  useDidShow(() => {});
  useDidHide(() => {});

  return props.children;
}

export default App;
