/**
 * QUỸ ĐỘI CẦU LÔNG: máy chủ trên Azure (Functions + Table Storage), không dùng thư viện ngoài.
 * Ai có link cũng đọc được; chỉ người có mật khẩu admin mới ghi được.
 * Mật khẩu nằm ở biến môi trường ADMIN_PASSWORD của Function App, không nằm trong code.
 */
const crypto = require('crypto');
const DAY = 864e5, FAIL_MAX = 8, FAIL_WINDOW = 10 * 60e3;
const ID = { cfg: /^main$/, mem: /^[a-z0-9]{4,40}$/, pay: /^\d{4}-\d{2}_[a-z0-9]{4,40}$/, qr: /^main$/ };
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const CHUNK = 30000, IMG_MAX = 300000;

function createCore({ data, img }, env = process.env) {
  let ready = null, cache = null;
  const fails = new Map();
  const ensure = () => ready || (ready = Promise.all([data, img].map(t => t.createTable().catch(e => { if (e.statusCode !== 409) throw e; }))).catch(e => { ready = null; throw e; }));
  const orNull = p => p.catch(e => { if (e.statusCode === 404) return null; throw e; });
  const ver = async () => Number(((await orNull(data.getEntity('sys', 'ver'))) || {}).j || 0);

  async function state() {
    await ensure();
    const v = await ver();
    if (cache && cache.ver === v) return cache;
    const s = { ok: true, ver: v, cfg: null, mem: [], pay: {}, qrv: '' };
    for await (const e of data.listEntities()) {
      if (e.partitionKey === 'sys') { if (e.rowKey === 'qrv') s.qrv = String(e.j); continue; }
      const d = JSON.parse(e.j);
      if (e.partitionKey === 'cfg') s.cfg = d;
      else if (e.partitionKey === 'mem') s.mem.push({ ...d, id: e.rowKey });
      else if (e.partitionKey === 'pay') s.pay[e.rowKey] = d;
    }
    return (cache = s);
  }

  async function read(q) {
    if (q.qr != null) {
      await ensure();
      const e = await orNull(img.getEntity('qr', 'main'));
      let s = ''; for (let i = 0; e && i < e.n; i++) s += e['c' + i];
      return { ok: true, qr: s };
    }
    const s = await state();
    return String(q.v || '') === String(s.ver) ? { ok: true, same: true, ver: s.ver } : s;
  }

  /* ---- đăng nhập: vé có hạn 30 ngày, ký bằng khóa suy ra từ mật khẩu nên đổi mật khẩu là vé cũ hết hiệu lực ---- */
  const pw = () => String(env.ADMIN_PASSWORD || '');
  const sha = s => crypto.createHash('sha256').update(String(s)).digest();
  const sign = exp => crypto.createHmac('sha256', crypto.createHash('sha256').update('quy|' + pw() + '|' + (env.AzureWebJobsStorage || '')).digest()).update(String(exp)).digest('hex');
  const valid = t => { const [exp, sig] = String(t || '').split('.'); return pw().length >= 8 && Number(exp) > Date.now() && crypto.timingSafeEqual(sha(sig), sha(sign(exp))); };
  function login(password, ip) {
    if (pw().length < 8) return { ok: false, code: 'setup', error: 'Máy chủ chưa đặt ADMIN_PASSWORD (tối thiểu 8 ký tự).' };
    const now = Date.now(), f = (fails.get(ip) || []).filter(t => now - t < FAIL_WINDOW);
    if (f.length >= FAIL_MAX) return { ok: false, code: 'wait', error: 'Sai quá nhiều lần. Chờ 10 phút rồi thử lại.' };
    if (!crypto.timingSafeEqual(sha(password), sha(pw()))) {
      if (fails.size > 5000) fails.clear();
      fails.set(ip, [...f, now]);
      return { ok: false, code: 'wrong', error: 'Mật khẩu chưa đúng.' };
    }
    fails.delete(ip);
    const exp = now + 30 * DAY;
    return { ok: true, token: exp + '.' + sign(exp) };
  }

  function check(o) {
    if (!o || !ID[o.k] || !ID[o.k].test(String(o.id))) return false;
    if (o.data == null) return o.k !== 'cfg';
    if (o.k === 'qr') return typeof o.data === 'string' && o.data.length <= IMG_MAX && IMG.test(o.data);
    return typeof o.data === 'object' && !Array.isArray(o.data) && JSON.stringify(o.data).length < CHUNK;
  }
  async function write(ops) {
    if (!Array.isArray(ops) || !ops.length || ops.length > 2000 || !ops.every(check)) return { ok: false, code: 'bad', error: 'Dữ liệu không hợp lệ.' };
    await ensure();
    try {
      for (const { k, id, data: d } of ops) {
        if (k === 'qr') {
          if (d == null) await orNull(img.deleteEntity('qr', 'main'));
          else { const e = { partitionKey: 'qr', rowKey: 'main', n: Math.ceil(d.length / CHUNK) }; for (let i = 0; i < e.n; i++) e['c' + i] = d.slice(i * CHUNK, (i + 1) * CHUNK); await img.upsertEntity(e); }
          await data.upsertEntity({ partitionKey: 'sys', rowKey: 'qrv', j: d == null ? '' : sha(d).toString('hex').slice(0, 16) });
        } else if (d == null) await orNull(data.deleteEntity(k, id));
        else await data.upsertEntity({ partitionKey: k, rowKey: id, j: JSON.stringify(d) });
      }
    } finally {
      const v = Math.max(Date.now(), (await ver()) + 1);
      await data.upsertEntity({ partitionKey: 'sys', rowKey: 'ver', j: String(v) });
    }
    return state();
  }

  async function post(raw, ip) {
    let b; try { b = JSON.parse(raw); } catch (e) { b = null; }
    if (!b) return { ok: false, code: 'bad', error: 'Dữ liệu không hợp lệ.' };
    if (b.action === 'login') return login(b.password, ip);
    if (!valid(b.token)) return { ok: false, code: 'auth', error: 'Phiên quản trị đã hết hạn, đăng nhập lại nhé.' };
    if (b.action === 'check') return { ok: true };
    if (b.action === 'write') return write(b.ops);
    return { ok: false, code: 'bad', error: 'Dữ liệu không hợp lệ.' };
  }
  return { read, post };
}
module.exports = { createCore };
