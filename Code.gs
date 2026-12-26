/**
 * QUỸ ĐỘI CẦU LÔNG: máy chủ trên Google Apps Script, dữ liệu nằm trong chính Google Sheet này.
 * Ai có link web cũng đọc được; chỉ người có mật khẩu admin mới ghi được.
 *
 * Mật khẩu đặt ở: Project Settings (bánh răng) > Script Properties > ADMIN_PASSWORD (tối thiểu 8 ký tự).
 * Đổi mật khẩu thì mọi phiên đăng nhập cũ hết hiệu lực. Không ghi mật khẩu vào file này.
 *
 * Dòng dưới giới hạn script chỉ được chạm vào đúng bảng tính này, không thấy file khác của bạn.
 * @OnlyCurrentDoc
 */
var DAY = 864e5, FAIL_MAX = 20, FAIL_SECONDS = 600, CACHE_SECONDS = 21600, CHUNK = 30000, IMG_MAX = 300000;
var ID = { cfg: /^main$/, mem: /^[a-z0-9]{4,40}$/, pay: /^\d{4}-\d{2}_[a-z0-9]{4,40}$/, led: /^[a-z0-9]{4,40}$/, qr: /^main$/ };
var IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
var HEAD = ['Loại', 'Mã', 'Dữ liệu (không sửa tay)', 'Ghi chú'];

function doGet(e) { return json_(guard_(function () { return read_((e && e.parameter) || {}); })); }
function doPost(e) { return json_(guard_(function () { return post_(e.postData.contents); })); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function guard_(f) {
  try { return f(); } catch (err) { console.error(err); return { ok: false, code: 'server', error: 'Máy chủ đang bận, thử lại sau ít giây.' }; }
}
function prop_(k, v) { var p = PropertiesService.getScriptProperties(); if (v === undefined) return p.getProperty(k) || ''; p.setProperty(k, String(v)); return String(v); }

/* ---- bộ nhớ đệm: mỗi ô tối đa 100 KB nên chia khúc ---- */
function cput_(k, s) {
  var o = {}, n = Math.ceil(s.length / CHUNK);
  for (var i = 0; i < n; i++) o[k + i] = s.substr(i * CHUNK, CHUNK);
  o[k + 'n'] = String(n);
  try { CacheService.getScriptCache().putAll(o, CACHE_SECONDS); } catch (e) { console.warn(e); }
}
function cget_(k) {
  var c = CacheService.getScriptCache(), n = c.get(k + 'n'); if (n === null) return null;
  var ks = []; for (var i = 0; i < +n; i++) ks.push(k + i);
  if (!ks.length) return '';
  var o = c.getAll(ks), s = '';
  for (i = 0; i < ks.length; i++) { if (o[ks[i]] == null) return null; s += o[ks[i]]; }
  return s;
}

/* ---- bảng tính ---- */
function sheet_(name, head) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), s = ss.getSheetByName(name);
  if (!s) { s = ss.insertSheet(name); s.getRange(1, 1, s.getMaxRows(), head.length).setNumberFormat('@'); s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold'); s.setFrozenRows(1); }
  return s;
}
function rows_(s, w) { var n = s.getLastRow() - 1; return n > 0 ? s.getRange(2, 1, n, w).getValues() : []; }
/* ghi đè từ trên xuống rồi mới xóa phần thừa, để đứt giữa chừng cũng không mất sổ */
function save_(s, rows, w) {
  var had = s.getLastRow() - 1, need = rows.length + 1 - s.getMaxRows();
  if (need > 0) s.insertRowsAfter(s.getMaxRows(), need);
  if (rows.length) s.getRange(2, 1, rows.length, w).setNumberFormat('@').setValues(rows);
  if (had > rows.length) s.getRange(rows.length + 2, 1, had - rows.length, w).clearContent();
}
function ver_() { var c = CacheService.getScriptCache(), v = c.get('ver'); if (v === null) { v = prop_('VER') || '0'; c.put('ver', v, CACHE_SECONDS); } return Number(v); }

function state_() {
  var v = ver_(), hit = cget_('st' + v);
  if (hit) return JSON.parse(hit);
  var s = { ok: true, ver: v, cfg: null, mem: [], pay: {}, led: {}, qrv: prop_('QRV') };
  rows_(sheet_('DuLieu', HEAD), 3).forEach(function (r) {
    if (!r[0]) return;
    var d = JSON.parse(r[2]);
    if (r[0] === 'cfg') s.cfg = d;
    else if (r[0] === 'mem') { d.id = String(r[1]); s.mem.push(d); }
    else if (r[0] === 'pay') s.pay[r[1]] = d;
    else if (r[0] === 'led') s.led[r[1]] = d;
  });
  if (ver_() === v) cput_('st' + v, JSON.stringify(s));
  return s;
}
function read_(q) {
  if (q.qr != null) {
    var k = 'qr' + prop_('QRV'), s = cget_(k);
    if (s === null) { s = rows_(sheet_('AnhQR', ['Ảnh QR (không sửa tay)']), 1).map(function (r) { return r[0]; }).join(''); cput_(k, s); }
    return { ok: true, qr: s };
  }
  return q.v !== undefined && q.v === String(ver_()) ? { ok: true, same: true, ver: ver_() } : state_();
}

/* ---- đăng nhập: vé có hạn 30 ngày ---- */
function hex_(b) { return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
function sha_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); }
function sign_(exp) {
  var k = prop_('SECRET') || prop_('SECRET', Utilities.getUuid() + Utilities.getUuid());
  return hex_(Utilities.computeHmacSha256Signature(String(exp), k + '|' + sha_(prop_('ADMIN_PASSWORD')), Utilities.Charset.UTF_8));
}
function valid_(t) { var p = String(t || '').split('.'); return prop_('ADMIN_PASSWORD').length >= 8 && Number(p[0]) > Date.now() && sha_(p[1]) === sha_(sign_(p[0])); }
function login_(password) {
  var pw = prop_('ADMIN_PASSWORD'), c = CacheService.getScriptCache();
  if (pw.length < 8) return { ok: false, code: 'setup', error: 'Máy chủ chưa đặt ADMIN_PASSWORD (tối thiểu 8 ký tự).' };
  return locked_(function () {
    var f = Number(c.get('fails') || 0);
    if (f >= FAIL_MAX) return { ok: false, code: 'wait', error: 'Sai quá nhiều lần. Chờ 10 phút rồi thử lại.' };
    if (sha_(password) !== sha_(pw)) { c.put('fails', String(f + 1), FAIL_SECONDS); return { ok: false, code: 'wrong', error: 'Mật khẩu chưa đúng.' }; }
    c.remove('fails');
    var exp = Date.now() + 30 * DAY;
    return { ok: true, token: exp + '.' + sign_(exp) };
  });
}
function locked_(f) { var l = LockService.getScriptLock(); l.waitLock(20000); try { return f(); } finally { l.releaseLock(); } }

function check_(o) {
  if (!o || !Object.prototype.hasOwnProperty.call(ID, o.k) || !ID[o.k].test(String(o.id))) return false;
  if (o.data == null) return o.k !== 'cfg';
  if (o.k === 'qr') return typeof o.data === 'string' && o.data.length <= IMG_MAX && IMG.test(o.data);
  return typeof o.data === 'object' && !Array.isArray(o.data) && JSON.stringify(o.data).length < CHUNK;
}
function write_(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 2000 || !ops.every(check_)) return { ok: false, code: 'bad', error: 'Dữ liệu không hợp lệ.' };
  return locked_(function () {
    try {
      var qr = ops.filter(function (o) { return o.k === 'qr'; }).pop(), rest = ops.filter(function (o) { return o.k !== 'qr'; });
      if (rest.length) {
        var s = sheet_('DuLieu', HEAD), m = {}, name = {};
        rows_(s, 3).forEach(function (r) { if (r[0]) m[r[0] + '/' + r[1]] = [r[0], String(r[1]), r[2]]; });
        rest.forEach(function (o) { var k = o.k + '/' + o.id; if (o.data == null) delete m[k]; else m[k] = [o.k, String(o.id), JSON.stringify(o.data)]; });
        var all = Object.keys(m).map(function (k) { return m[k]; });
        all.forEach(function (r) { if (r[0] === 'mem') name[r[1]] = JSON.parse(r[2]).name; });
        all.forEach(function (r) {
          var d = JSON.parse(r[2]);
          r[3] = r[0] === 'mem' ? 'Thành viên: ' + d.name : r[0] === 'pay' ? 'Đóng quỹ ' + d.m + ': ' + (name[d.mid] || '?') + ', ' + d.amt + 'đ' : r[0] === 'led' ? { guest: 'Vãng lai ', 'in': 'Thu khác ', out: 'Chi ' }[d.t] + d.d + ': ' + d.name + ', ' + d.amt + 'đ' + (d.t === 'guest' && !d.paid ? ' (chưa trả)' : '') : 'Cài đặt quỹ';
        });
        save_(s, all, 4);
      }
      if (qr) {
        var a = []; for (var i = 0; qr.data && i < qr.data.length; i += CHUNK) a.push([qr.data.substr(i, CHUNK)]);
        save_(sheet_('AnhQR', ['Ảnh QR (không sửa tay)']), a, 1);
        prop_('QRV', qr.data ? sha_(qr.data).slice(0, 16) : '');
      }
    } finally {
      SpreadsheetApp.flush();
      var v = String(Math.max(Date.now(), Number(prop_('VER') || 0) + 1));
      prop_('VER', v); CacheService.getScriptCache().put('ver', v, CACHE_SECONDS);
    }
    return state_();
  });
}
function post_(raw) {
  var b; try { b = JSON.parse(raw); } catch (e) { b = null; }
  if (!b) return { ok: false, code: 'bad', error: 'Dữ liệu không hợp lệ.' };
  if (b.action === 'login') return login_(b.password);
  if (!valid_(b.token)) return { ok: false, code: 'auth', error: 'Phiên quản trị đã hết hạn, đăng nhập lại nhé.' };
  if (b.action === 'check') return { ok: true };
  if (b.action === 'write') return write_(b.ops);
  return { ok: false, code: 'bad', error: 'Dữ liệu không hợp lệ.' };
}

/** Bấm Run hàm này một lần để cho phép script và tạo sẵn các trang dữ liệu. */
function caiDat() { sheet_('DuLieu', HEAD); sheet_('AnhQR', ['Ảnh QR (không sửa tay)']); console.log(prop_('ADMIN_PASSWORD').length >= 8 ? 'Sẵn sàng.' : 'Đã tạo trang dữ liệu. Còn thiếu ADMIN_PASSWORD trong Script Properties.'); }
