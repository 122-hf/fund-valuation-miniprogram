# 基金估值小程序

一款暖色可爱风的基金实时估值微信小程序，提供基金盘中估值、自选管理、持仓收益、定投回测、基金对比与财经要闻等功能，基于 Taro 4 + React 18 + TypeScript 开发。

## 功能特性

- **首页**：大盘指数三列展示、大盘资金流向、基金涨跌分布、行业板块资金流向入口、财经要闻（支持自动刷新与下拉刷新）
- **自选基金**：实时估值、涨跌排序、自定义排序与置顶、自选分组管理、持仓收益统计、涨跌阈值提醒
- **基金详情**：实时估值、当日估值分时走势、估值准确度复盘（晚间净值公布后自动对比偏差）、重仓股穿透（前十大重仓股实时涨跌与估算贡献）、历史净值走势、持仓记录、定投回测入口
- **指数 / 板块详情**：指数分时走势、五项行情数据、板块资金流向排行
- **基金对比**：自选或搜索最多 3 只基金，对比收益率曲线、区间收益、最大回撤、年化波动率
- **定投计算器**：按月定投金额与日期，基于真实历史净值回测累计投入、期末市值、收益率、年化收益与最大回撤，并支持“我的定投计划”
- **财经要闻**：聚合国内国际财经资讯，支持查看详情与转发分享
- **主题系统**：浅色 / 深色 / 跟随系统三种模式，全站 CSS 变量适配

## 技术栈

- Taro 4.1.9 + React 18 + TypeScript + Sass（CSS Modules）
- Zustand 状态管理
- 微信云开发（云函数 `apiProxy` 请求代理兜底、`reminderNotify` 订阅消息定时提醒）
- 数据来源：天天基金网公开估值/净值接口、东方财富行情与资讯接口

## 项目结构

```
├── src/
│   ├── pages/            # 页面：index / watchlist / mine / search / detail / compare / dca ...
│   ├── components/       # 通用组件：IndexCard / MarketOverview / MiniChart / CompareChart ...
│   ├── services/         # 接口封装：fund.ts / news.ts / subscription.ts
│   ├── store/            # Zustand 状态管理
│   ├── utils/            # 请求、主题、存储、持仓、定投、提醒、估值快照等工具
│   ├── styles/           # 主题变量与全局样式
│   └── config/           # 订阅消息等配置
├── cloudfunctions/
│   ├── apiProxy/         # 外部接口代理（域名白名单）
│   └── reminderNotify/   # 涨跌提醒 / 净值更新订阅消息定时推送
├── config/               # Taro 构建配置
└── project.config.json   # 微信开发者工具项目配置
```

## 快速开始

```bash
# 安装依赖
npm install

# 编译微信小程序（产物在 dist/）
npm run build:weapp

# 开发模式（监听文件变化）
npm run dev:weapp
```

编译完成后，使用微信开发者工具导入项目根目录（`miniprogramRoot` 指向 `dist/`）即可预览。

## 上线前配置

1. 在微信公众平台配置 request 合法域名：`fundgz.1234567.com.cn`、`fundmobapi.eastmoney.com`、`push2.eastmoney.com`、`push2his.eastmoney.com`、`np-listapi.eastmoney.com`、`fundsuggest.eastmoney.com`、`danjuanfunds.com` 及资讯原文域名（`finance.eastmoney.com`、`forex.eastmoney.com` 等）。
2. 在 `src/app.tsx` 与 `src/utils/cloudRequest.ts` 中确认云开发环境 ID，并在开发者工具中上传部署 `cloudfunctions/apiProxy` 与 `cloudfunctions/reminderNotify`。
3. 如需微信订阅消息推送，在小程序后台申请模板后填写 `src/config/subscribe.ts` 与 `cloudfunctions/reminderNotify/index.js` 中的模板 ID 与字段 key，创建 `fund_reminders` 集合，并上传 `config.json` 定时触发器。
4. 在微信公众平台填写《用户隐私保护指引》，并设置小程序中文名称与头像。

## 免责声明

本小程序数据均来源于公开渠道，估值数据为盘中估算，与最终公布净值可能存在偏差，仅供学习与参考，不构成任何投资建议。投资有风险，入市需谨慎。
