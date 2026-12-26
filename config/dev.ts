import type { UserConfigExport } from '@tarojs/cli';
export default {
  logger: {
    quiet: false,
    stats: true,
  },
  mini: {},
  h5: {
    devServer: {
      open: false,
      proxy: {
        // 大盘指数 API 代理
        '/api-proxy/eastmoney/qt': {
          target: 'https://push2.eastmoney.com',
          changeOrigin: true,
          pathRewrite: { '^/api-proxy/eastmoney/qt': '/api/qt' },
          secure: false,
        },
        // 基金搜索 API 代理
        '/api-proxy/eastmoney/fundsearch': {
          target: 'https://fundsuggest.eastmoney.com',
          changeOrigin: true,
          pathRewrite: { '^/api-proxy/eastmoney/fundsearch': '/FundSearch/api' },
          secure: false,
        },
        // 基金历史净值 API 代理
        '/api-proxy/eastmoney/fundhistory': {
          target: 'https://api.fund.eastmoney.com',
          changeOrigin: true,
          pathRewrite: { '^/api-proxy/eastmoney/fundhistory': '' },
          secure: false,
          headers: { Referer: 'https://fundf10.eastmoney.com/' },
        },
        // 基金实时估值 JSONP 代理
        '/api-proxy/fundgz': {
          target: 'https://fundgz.1234567.com.cn',
          changeOrigin: true,
          pathRewrite: { '^/api-proxy/fundgz': '/js' },
          secure: false,
        },
      },
    },
  },
} satisfies UserConfigExport<'webpack5'>;
