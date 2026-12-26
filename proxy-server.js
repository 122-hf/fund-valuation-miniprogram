/**
 * CORS 代理服务器
 * 用于 H5 预览模式下中转外部 API 请求，绕过浏览器 CORS 限制
 * 启动方式: node proxy-server.js
 */
const http = require('http');
const https = require('https');
const url = require('url');

const PORT = 3002;

// 需要代理的域名白名单
const ALLOWED_HOSTS = [
  'fundgz.1234567.com.cn',
  'push2.eastmoney.com',
  'fundsuggest.eastmoney.com',
  'api.fund.eastmoney.com',
  'fundf10.eastmoney.com',
];

function proxyRequest(targetUrl, reqHeaders = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const protocol = parsed.protocol === 'https:' ? https : http;

    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: 'GET',
      timeout: 15000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': '*/*',
        'Accept-Encoding': 'identity',
        ...reqHeaders,
      },
    };

    const proxyReq = protocol.request(options, (proxyRes) => {
      const chunks = [];
      proxyRes.on('data', (chunk) => chunks.push(chunk));
      proxyRes.on('end', () => {
        resolve({
          statusCode: proxyRes.statusCode,
          headers: proxyRes.headers,
          body: Buffer.concat(chunks),
        });
      });
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      reject(new Error('请求超时'));
    });

    proxyReq.on('error', (err) => {
      reject(err);
    });

    proxyReq.end();
  });
}

const server = http.createServer(async (req, res) => {
  // CORS 预检
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Referer');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const target = parsedUrl.query.url;
  const referer = parsedUrl.query.referer || '';

  if (!target) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '缺少 url 参数' }));
    return;
  }

  // 校验域名白名单
  try {
    const targetHost = new URL(target).hostname;
    if (!ALLOWED_HOSTS.some((h) => targetHost.includes(h))) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: '不在代理白名单中' }));
      return;
    }
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: '无效的 URL' }));
    return;
  }

  try {
    const extraHeaders = {};
    if (referer) extraHeaders['Referer'] = referer;

    const result = await proxyRequest(target, extraHeaders);

    // 获取 Content-Type，保持原始
    const contentType = result.headers['content-type'] || 'text/plain; charset=utf-8';

    res.writeHead(result.statusCode, {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
    });
    res.end(result.body);
  } catch (err) {
    console.error(`[Proxy] 代理请求失败: ${err.message}`);
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[Proxy] CORS 代理服务器已启动: http://127.0.0.1:${PORT}`);
  console.log(`[Proxy] 使用方式: http://127.0.0.1:${PORT}/?url=<目标URL>`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`[Proxy] 端口 ${PORT} 已被占用，尝试关闭并重启...`);
    const net = require('net');
    const client = new net.Socket();
    client.connect(PORT, '127.0.0.1', () => {
      client.destroy();
      server.close();
      server.listen(PORT, '127.0.0.1');
    });
    client.on('error', () => {
      server.listen(PORT, '127.0.0.1');
    });
  }
});
