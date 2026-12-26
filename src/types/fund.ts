// 大盘指数数据
export interface IndexData {
  name: string;
  code: string;
  point: number;
  changeRate: number;
  changeAmount: number;
  // 扩展字段（详情页使用）
  volume?: number;      // 成交量（手）
  turnover?: number;    // 成交额（元）
  amplitude?: number;   // 振幅 %
  high?: number;        // 最高
  low?: number;         // 最低
  open?: number;        // 开盘
  preClose?: number;    // 昨收
}

// 指数分时走势数据点
export interface IndexTrendPoint {
  time: string;    // HH:MM
  price: number;   // 点位
  volume: number;  // 成交量
  avgPrice: number; // 均价
}

// 基金实时估值数据
export interface FundEstimate {
  code: string;
  name: string;
  fundType: string;
  netValue: number;        // 上一交易日净值
  expectGrowth: string;     // 估算涨跌幅(%)
  estimateNet: number;      // 估算净值
  gsz: string;              // 估算值
  gszzl: string;            // 估算涨跌幅
  gztime: string;           // 估值更新时间
  dwjz: string;             // 单位净值
  jzrq: string;             // 净值日期
  gszzlNum: number;         // 估算涨跌幅数值
  navChgRt: number;         // 实际净值涨跌幅（盘后用于排序）
  isUpdated?: boolean;      // 晚间净值更新后标记为已更新
}

// 基金搜索结果
export interface FundSearchItem {
  code: string;
  name: string;
  type: string;
  typeCode: string;
  pinyin: string;
}

// 搜索联想结果
export interface FundSuggestItem {
  CODE: string;
  NAME: string;
  FCODE: string;
  INDEXCODE: string;
  INDEXNAME: string;
  STOCKCODE: string;
  STOCKNAME: string;
  FundBaseInfo: {
    NAME: string;
    CODE: string;
    SHORTNAME: string;
    FTYPE: string;
    FTYPENAME: string;
    ISBQD: string;
    ISFOF: string;
    THEME: string;
  };
}

// 基金历史净值
export interface FundHistoryNav {
  date: string;
  nav: number;
  accNav: number;
  changeRate: number;
}

// 排序方式
export type SortType = 'rate_desc' | 'rate_asc' | 'time_desc';

// 涨跌提醒设置
export interface ReminderSetting {
  code: string;
  name: string;
  threshold: number;
  enabled: boolean;
}

// 板块资金流向
export interface SectorFlow {
  code: string;           // 板块代码
  name: string;           // 板块名称
  changeRate: number;     // 涨跌幅 %
  mainNetInflow: number;  // 主力净流入（元）
  mainRatio: number;      // 主力净占比 %
  superLargeInflow: number; // 超大单净流入
  largeInflow: number;    // 大单净流入
  mediumInflow: number;   // 中单净流入
  smallInflow: number;    // 小单净流入
  price: number;          // 最新价
}

// 重仓股
export interface FundTopStock {
  code: string;
  name: string;
  weight: number;               // 占净值比例（%）
  changeRate: number | null;    // 当日涨跌幅（%）
  price: number | null;         // 最新价
  changeType?: string;          // 较上期变动类型：增持/减持/新进等
  changePercent?: number | null;
  industry?: string;
  secId?: string;
}

// 基金重仓股穿透数据
export interface FundTopStocks {
  reportDate: string;           // 报告期
  stocks: FundTopStock[];
}
