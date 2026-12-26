/**
 * 涨跌提醒订阅消息云函数
 *
 * 功能：
 * 1. 小程序端 action=save/remove：保存/删除用户的订阅提醒到云数据库集合 fund_reminders
 * 2. 定时触发器：检查提醒条件，盘中估算涨跌幅达到阈值或晚间净值公布时发送微信订阅消息
 *
 * 使用前请完成：
 * 1. 在小程序管理后台「功能 → 订阅消息」申请模板，把模板 ID 与模板字段名填入下方 TEMPLATES
 *    （前端 src/config/subscribe.ts 里同步填写相同的模板 ID）
 * 2. 在云开发控制台创建集合 fund_reminders（首次调用也会自动尝试创建）
 * 3. 在微信开发者工具中右键本云函数 →「上传并部署：云端安装依赖」，再右键「上传触发器」
 */
const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const COLLECTION = 'fund_reminders';

// ============ 订阅消息模板配置（请按实际申请的模板修改） ============
// fields 的 value 是你申请模板中的字段 key（如 thing1 / amount2 / time3），需与模板一致
const TEMPLATES = {
  // 盘中涨跌阈值提醒
  threshold: {
    id: '',
    page: 'pages/detail/index',
    fields: {
      fundName: 'thing1',
      rate: 'amount2',
      threshold: 'amount3',
      time: 'time4',
    },
  },
  // 晚间净值更新提醒
  navUpdated: {
    id: '',
    page: 'pages/detail/index',
    fields: {
      fundName: 'thing1',
      nav: 'amount2',
      rate: 'amount3',
      date: 'date4',
    },
  },
};

function getBeijingDateStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${m}-${day}`;
}

function truncate(str, max) {
  const s = String(str == null ? '' : str);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function httpsGet(url, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Referer: 'https://fundf10.eastmoney.com/',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => resolve(data));
      }
    );
    req.on('error', reject);
    req.setTimeout(timeout, () => {
      req.destroy();
      reject(new Error('请求超时'));
    });
  });
}

async function fetchFundQuote(code) {
  const url = `https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo?pageIndex=1&pageSize=1&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=1&Ession=1&Fcodes=${code}`;
  const text = await httpsGet(url);
  const json = JSON.parse(text);
  const datas = (json && (json.Datas || (json.data && json.data.Datas))) || [];
  const item = datas[0];
  if (!item) return null;
  return {
    name: item.SHORTNAME || '',
    gszzl: item.GSZZL != null && item.GSZZL !== '' ? parseFloat(item.GSZZL) : null,
    gztime: item.GZTIME || '',
    nav: parseFloat(item.NAV) || 0,
    navChgRt: parseFloat(item.NAVCHGRT) || 0,
    pdate: item.PDATE || '',
  };
}

async function ensureCollection() {
  try {
    await db.createCollection(COLLECTION);
  } catch (e) {
    // 集合已存在时忽略
  }
}

async function saveReminder(event, openid) {
  if (!openid) return { code: -1, message: '缺少用户标识' };
  const code = String(event.code || '');
  const threshold = Number(event.threshold);
  if (!code || !(threshold > 0)) return { code: -1, message: '参数错误' };

  await ensureCollection();
  const data = {
    code,
    name: String(event.name || ''),
    threshold,
    templateIds: Array.isArray(event.templateIds) ? event.templateIds : [],
    lastSentKey: '',
    updatedAt: Date.now(),
  };
  const existed = await db.collection(COLLECTION).where({ _openid: openid, code }).get();
  if (existed.data && existed.data.length > 0) {
    await db.collection(COLLECTION).doc(existed.data[0]._id).update({ data });
  } else {
    await db.collection(COLLECTION).add({ data: { ...data, _openid: openid } });
  }
  return { code: 0 };
}

async function removeReminder(event, openid) {
  if (!openid) return { code: -1, message: '缺少用户标识' };
  const code = String(event.code || '');
  if (!code) return { code: -1, message: '参数错误' };
  try {
    await db.collection(COLLECTION).where({ _openid: openid, code }).remove();
  } catch (e) {
    // 集合不存在时无需处理
  }
  return { code: 0 };
}

function decideSend(item, quote, today) {
  // 晚间净值已公布（净值日期为今天）
  if (quote.pdate === today && quote.nav > 0) {
    return {
      kind: 'navUpdated',
      data: {
        code: item.code,
        name: item.name || quote.name,
        nav: quote.nav,
        rate: quote.navChgRt,
        date: today,
      },
    };
  }
  // 盘中估算涨跌幅达到阈值
  if (quote.gszzl != null && Math.abs(quote.gszzl) >= item.threshold) {
    return {
      kind: 'threshold',
      data: {
        code: item.code,
        name: item.name || quote.name,
        rate: quote.gszzl,
        threshold: item.threshold,
        time: quote.gztime || today,
      },
    };
  }
  return null;
}

function buildTemplateData(kind, data) {
  const tpl = TEMPLATES[kind];
  const f = tpl.fields || {};
  const result = {};
  const put = (key, value) => {
    if (key) result[key] = { value: String(value) };
  };
  const signedRate = `${Number(data.rate) > 0 ? '+' : ''}${Number(data.rate).toFixed(2)}%`;
  if (kind === 'threshold') {
    put(f.fundName, truncate(data.name, 20));
    put(f.rate, signedRate);
    put(f.threshold, `±${data.threshold}%`);
    put(f.time, data.time);
  } else {
    put(f.fundName, truncate(data.name, 20));
    put(f.nav, Number(data.nav).toFixed(4));
    put(f.rate, signedRate);
    put(f.date, data.date);
  }
  return result;
}

async function runTimerCheck() {
  await ensureCollection();
  const today = getBeijingDateStr();

  // 分页读取全部订阅记录
  let all = [];
  let skip = 0;
  for (let i = 0; i < 20; i += 1) {
    const res = await db.collection(COLLECTION).skip(skip).limit(100).get();
    const list = res.data || [];
    all = all.concat(list);
    if (list.length < 100) break;
    skip += 100;
  }

  let checked = 0;
  let sent = 0;
  for (const item of all) {
    checked += 1;
    try {
      const quote = await fetchFundQuote(item.code);
      if (!quote) continue;
      const decision = decideSend(item, quote, today);
      if (!decision) continue;

      const tpl = TEMPLATES[decision.kind];
      if (!tpl || !tpl.id) continue;
      if (!Array.isArray(item.templateIds) || !item.templateIds.includes(tpl.id)) continue;

      const sentKey =
        decision.kind === 'navUpdated'
          ? `nav_${today}`
          : `${today}_${decision.data.rate >= 0 ? 'up' : 'down'}`;
      if (item.lastSentKey === sentKey) continue;

      await cloud.openapi.subscribeMessage.send({
        touser: item._openid,
        templateId: tpl.id,
        page: `${tpl.page}?code=${item.code}`,
        data: buildTemplateData(decision.kind, decision.data),
      });
      sent += 1;
      // 一次性订阅发送成功后授权即被消耗，移除云端记录；用户再次开启提醒时会重新授权
      await db.collection(COLLECTION).doc(item._id).remove();
    } catch (e) {
      console.error('[ReminderNotify] 处理提醒失败', item && item.code, e && e.message);
    }
  }

  return { code: 0, checked, sent };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (event && event.action === 'save') return saveReminder(event, OPENID);
  if (event && event.action === 'remove') return removeReminder(event, OPENID);
  return runTimerCheck();
};
