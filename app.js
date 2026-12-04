'use strict';
(() => {
  const VERSION = 'settlement-mobile-v1';
  const $ = id => document.getElementById(id);
  const encoder = new TextEncoder();
  let secret = null;
  let generation = 0;
  function decode(value, length) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) throw new Error('格式错误');
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0));
    const canonical = btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (canonical !== value || (length && bytes.length !== length)) throw new Error('格式错误');
    return bytes;
  }
  function clearData() {
    generation++;
    $('rows').replaceChildren(); $('total').textContent = ''; $('summary').textContent = '';
    $('pin').value = ''; $('error').textContent = '';
    $('data-panel').hidden = true; $('unlock-panel').hidden = false;
    $('unlock-button').disabled = false; $('unlock-button').textContent = '查看';
  }
  try {
    if (location.hash) {
      const match = /^#k=([A-Za-z0-9_-]+)$/.exec(location.hash);
      if (!match) throw new Error('链接无效');
      decode(match[1], 32); secret = match[1];
    }
  } catch (_) { secret = null; }
  if (!secret) $('error').textContent = '此链接缺少有效的访问钥匙，请重新打开完整分享链接。';
  function isUnpaid(status) { return status === '未支付' || status === '待付款'; }
  function platformName(value) { return value === 'douyin' ? '巨量星图' : value === 'xiaohongshu' ? '小红书蒲公英' : value; }
  function verifiedTime(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return value;
    const parts = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).formatToParts(date);
    const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
  }
  function money(cents) { return '¥' + (cents / 100).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2}); }
  function validate(data) {
    if (!data || !Array.isArray(data.rows) || data.rows.length > 1000) throw new Error('数据格式错误');
    let total = 0;
    for (const row of data.rows) {
      if (!row || !['platform','tail','status','verified_at'].every(key => typeof row[key] === 'string' && row[key].length <= 500) || !Number.isSafeInteger(row.amount_cents) || row.amount_cents < 0) throw new Error('数据格式错误');
      if (isUnpaid(row.status)) total += row.amount_cents;
      if (!Number.isSafeInteger(total)) throw new Error('合计超出范围');
    }
    return total;
  }
  function element(tag, className, text) { const el = document.createElement(tag); el.className = className; el.textContent = text; return el; }
  function render(data) {
    const total = validate(data);
    const list = document.createDocumentFragment();
    for (const row of data.rows) {
      const li = document.createElement('li');
      const top = element('div', 'row-top', '');
      top.append(element('span', 'platform', platformName(row.platform)), element('span', 'amount', money(row.amount_cents)));
      li.append(top, element('p', 'detail', '尾号：' + row.tail), element('span', 'status' + (isUnpaid(row.status) ? ' unpaid' : ''), '平台付款：' + row.status), element('p', 'detail', '核实时间（北京时间）：' + verifiedTime(row.verified_at)));
      list.append(li);
    }
    $('rows').replaceChildren(list); $('total').textContent = money(total);
    $('summary').textContent = data.rows.length ? '共 ' + data.rows.length + ' 条 · 以各条核实时间为准' : '快照中暂无结算明细';
    $('unlock-panel').hidden = true; $('data-panel').hidden = false; $('lock-button').focus();
  }
  $('unlock-form').addEventListener('submit', async event => {
    event.preventDefault();
    if ($('unlock-button').disabled) return;
    if (!secret) { $('error').textContent = '请重新打开包含访问钥匙的完整分享链接。'; return; }
    let pin = $('pin').value;
    if (!/^[0-9]{4}$/.test(pin)) { $('error').textContent = '请输入 4 位数字访问密码。'; return; }
    const attempt = ++generation;
    $('error').textContent = ''; $('pin').value = '';
    $('unlock-button').disabled = true; $('unlock-button').textContent = '正在解锁…';
    let plaintext;
    try {
      const response = await fetch('./snapshot.json', {cache:'no-store', credentials:'omit', redirect:'error'});
      if (!response.ok) throw new Error('请求失败');
      const raw = await response.text();
      if (raw.length > 2000000) throw new Error('快照过大');
      const envelope = JSON.parse(raw);
      if (!envelope || Object.keys(envelope).sort().join(',') !== 'ct,iv,salt,v' || envelope.v !== 1) throw new Error('格式错误');
      const salt = decode(envelope.salt,16), iv = decode(envelope.iv,12), ct = decode(envelope.ct);
      if (ct.length < 16) throw new Error('格式错误');
      const material = await crypto.subtle.importKey('raw', encoder.encode(VERSION + ':' + secret + ':' + pin), 'PBKDF2', false, ['deriveKey']);
      pin = '';
      const key = await crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:600000, hash:'SHA-256'}, material, {name:'AES-GCM',length:256}, false, ['decrypt']);
      plaintext = new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(VERSION),tagLength:128},key,ct));
      const data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(plaintext));
      if (attempt === generation) render(data);
    } catch (_) {
      if (attempt === generation) $('error').textContent = '未能解锁，请检查密码和分享链接，或稍后重试。';
    } finally {
      pin = ''; if (plaintext) plaintext.fill(0);
      if (attempt === generation) { $('unlock-button').disabled = false; $('unlock-button').textContent = '查看'; }
    }
  });
  $('lock-button').addEventListener('click', () => { clearData(); $('pin').focus(); });
  // Prevent back/forward cache from restoring unlocked details.
  window.addEventListener('pagehide', clearData);
})();
