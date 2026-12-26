import { useEffect, useState } from 'react';
import Taro from '@tarojs/taro';
import { useFundStore } from '@/store/fund';
import { type ResolvedTheme } from './chartPalette';

export type { ResolvedTheme } from './chartPalette';

const LIGHT_CHROME = {
  navFront: '#000000',
  navBg: '#fff6ec',
  pageBg: '#fff6ec',
  tabBg: '#fffdf9',
  tabColor: '#b09a8e',
  tabSelected: '#f97316',
  tabBorder: 'white' as const,
};

const DARK_CHROME = {
  navFront: '#ffffff',
  navBg: '#1b1512',
  pageBg: '#1b1512',
  tabBg: '#241c18',
  tabColor: '#b09a8e',
  tabSelected: '#f97316',
  tabBorder: 'black' as const,
};

/** 读取系统主题 */
const getSystemTheme = (): ResolvedTheme => {
  try {
    const info = Taro.getSystemInfoSync();
    return info.theme === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

/** 解析最终主题 */
export const resolveTheme = (mode: 'light' | 'dark' | 'system'): ResolvedTheme => {
  if (mode === 'system') return getSystemTheme();
  return mode;
};

/** TabBar 页面路由（与 app.config.ts 的 tabBar.list 保持一致） */
const TAB_BAR_ROUTES = ['pages/index/index', 'pages/watchlist/index', 'pages/mine/index'];

/** 当前页面是否为 TabBar 页面，非 TabBar 页面调用 setTabBarStyle 会报错 */
const isTabBarPage = (): boolean => {
  try {
    const getPages = (globalThis as any).getCurrentPages;
    if (typeof getPages === 'function') {
      const pages = getPages();
      const current: any = pages[pages.length - 1];
      const route = String(current?.route || current?.__route__ || '').replace(/^\//, '');
      if (route) return TAB_BAR_ROUTES.includes(route);
    }
    const router = Taro.getCurrentInstance()?.router;
    const path = String(router?.path || '').replace(/^\//, '');
    return TAB_BAR_ROUTES.includes(path);
  } catch {
    return false;
  }
};

/** 同步原生导航栏、TabBar、页面背景色 */
export const applyNativeTheme = (theme: ResolvedTheme): void => {
  const c = theme === 'dark' ? DARK_CHROME : LIGHT_CHROME;
  try {
    Taro.setNavigationBarColor({
      frontColor: c.navFront,
      backgroundColor: c.navBg,
      animation: { duration: 0, timingFunc: 'linear' },
      fail: () => {},
    });
  } catch {
    // ignore
  }
  if (isTabBarPage()) {
    try {
      Taro.setTabBarStyle({
        color: c.tabColor,
        selectedColor: c.tabSelected,
        backgroundColor: c.tabBg,
        borderStyle: c.tabBorder,
        fail: () => {},
      });
    } catch {
      // ignore
    }
  }
  try {
    Taro.setBackgroundColor({
      backgroundColor: c.pageBg,
      backgroundColorTop: c.pageBg,
      backgroundColorBottom: c.pageBg,
      fail: () => {},
    });
  } catch {
    // ignore
  }
};

/** 获取当前主题（响应设置变化），并自动同步原生界面颜色 */
export const useTheme = (): ResolvedTheme => {
  const themeMode = useFundStore((s) => s.settings.themeMode);
  const [theme, setTheme] = useState<ResolvedTheme>(() => resolveTheme(themeMode));

  useEffect(() => {
    const apply = () => {
      const next = resolveTheme(themeMode);
      setTheme(next);
      applyNativeTheme(next);
    };
    apply();

    let handler: (() => void) | null = null;
    if (themeMode === 'system') {
      const taroAny = Taro as any;
      if (taroAny.onThemeChange) {
        handler = () => apply();
        taroAny.onThemeChange(handler);
      }
    }
    return () => {
      const taroAny = Taro as any;
      if (handler && taroAny.offThemeChange) {
        taroAny.offThemeChange(handler);
      }
    };
  }, [themeMode]);

  return theme;
};

/** 页面根节点使用的主题 className */
export const useThemeClass = (): string => {
  const theme = useTheme();
  return theme === 'dark' ? 'theme-dark' : '';
};
