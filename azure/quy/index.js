/* https://<tên-app>.azurewebsites.net/api/quy */
const { tableClient } = require('../tables');
const { createCore } = require('../core');
const CONN = process.env.AzureWebJobsStorage;
let core = null;
const getCore = () => core || (core = createCore({ data: tableClient(CONN, 'QuyCauLong'), img: tableClient(CONN, 'QuyCauLongAnh') }));
const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};
module.exports = async function (context, req) {
  if (req.method === 'OPTIONS') { context.res = { status: 204, headers: HEADERS }; return; }
  let out;
  try {
    if (req.method === 'GET') out = await getCore().read(req.query || {});
    else {
      let raw = req.rawBody;
      if (raw == null) raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
      // Azure tự nối IP thật vào cuối x-forwarded-for; phần đầu có thể bị giả
      const ip = String((req.headers || {})['x-forwarded-for'] || '').split(',').pop().trim().replace(/:\d+$/, '');
      out = await getCore().post(String(raw), ip);
    }
  } catch (e) { context.log.error(e); out = { ok: false, code: 'server', error: 'Máy chủ đang trục trặc, thử lại sau ít phút.' }; }
  context.res = { status: 200, headers: HEADERS, body: JSON.stringify(out) };
};
