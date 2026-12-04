'use strict';
(() => {
  const VERSION = 'settlement-mobile-v1';
  const $ = (id) => document.getElementById(id);
  const encoder = new TextEncoder();
  let secret = null;
  let generation = 0;
  let workspace = null;
  let peerCatalog = null;
  let peerPage = 0;
  const PEER_PAGE_SIZE = 20;
  function decode(value, length) {
    if (
      typeof value !== 'string' ||
      !/^[A-Za-z0-9_-]+$/.test(value) ||
      value.length % 4 === 1
    )
      throw new Error('格式错误');
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
    const canonical = btoa(raw)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    if (canonical !== value || (length && bytes.length !== length))
      throw new Error('格式错误');
    return bytes;
  }
  function clearData() {
    generation++;
    workspace = null;
    peerCatalog = null;
    peerPage = 0;
    $('peer-platform').value = 'all';
    $('peer-search').value = '';
    $('peer-prev').disabled = true;
    $('peer-next').disabled = true;
    [
      'peer-list',
      'peer-summary',
      'peer-coverage',
      'peer-page',
      'capabilities',
      'workspace-note',
      'quote-note',
      'quote-result',
      'quote-copy-status',
      'inquiry-copy-status',
      'invoice-copy-status',
      'workflow',
      'invoice-state',
      'annual-state',
      'home-money',
      'order-list',
      'order-summary',
      'settlement-state',
      'reconciliation-state',
      'quote-table',
      'quote-error',
      'deal-error',
      'deal-copy-status',
    ].forEach((id) => $(id).replaceChildren());
    $('quote-form').reset();
    $('deal-form').reset();
    $('quote-tier').replaceChildren(new Option('选择档位或手动填写', ''));
    [
      'deal-draft',
      'quote-draft',
      'inquiry-notes',
      'invoice-notes',
      'order-search',
    ].forEach((id) => ($(id).value = ''));
    $('progress-filter').value = '';
    $('order-platform').value = 'all';
    $('quote-filter').value = 'all';
    $('custom-basis-wrap').hidden = true;
    $('lock-button').hidden = true;
    showView('home', { focus: false });
    $('quote-custom').disabled = true;
    $('rows').replaceChildren();
    $('total').textContent = '';
    $('summary').textContent = '';
    $('pin').value = '';
    $('error').textContent = '';
    $('data-panel').hidden = true;
    $('unlock-panel').hidden = false;
    $('unlock-button').disabled = false;
    $('unlock-button').textContent = '进入';
  }
  try {
    if (location.hash) {
      const match = /^#k=([A-Za-z0-9_-]+)$/.exec(location.hash);
      if (!match) throw new Error('链接无效');
      decode(match[1], 32);
      secret = match[1];
    }
  } catch (_) {
    secret = null;
  }
  if (!secret)
    $('error').textContent =
      '此链接缺少有效的访问钥匙，请重新打开完整分享链接。';
  function isUnpaid(status) {
    return status === '未支付' || status === '待付款';
  }
  function platformName(value) {
    return value === 'douyin'
      ? '巨量星图'
      : value === 'xiaohongshu'
        ? '小红书蒲公英'
        : value === 'bilibili'
          ? 'B 站'
          : value;
  }
  function verifiedTime(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
      return value;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return value;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const p = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
  }
  function money(cents) {
    if (cents === null || cents === undefined) return '未核实';
    return (
      '¥' +
      (cents / 100).toLocaleString('zh-CN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  }
  function validate(data) {
    if (!data || !Array.isArray(data.rows) || data.rows.length > 1000)
      throw new Error('数据格式错误');
    let total = 0;
    for (const row of data.rows) {
      if (
        !row ||
        !['platform', 'tail', 'status', 'verified_at'].every(
          (key) => typeof row[key] === 'string' && row[key].length <= 500
        ) ||
        !Number.isSafeInteger(row.amount_cents) ||
        row.amount_cents < 0
      )
        throw new Error('数据格式错误');
      if (isUnpaid(row.status)) total += row.amount_cents;
      if (!Number.isSafeInteger(total)) throw new Error('合计超出范围');
    }
    return total;
  }
  function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  }
  function render(data) {
    const total = validate(data);
    const list = document.createDocumentFragment();
    for (const row of data.rows) {
      const li = document.createElement('li');
      const top = element('div', 'row-top', '');
      top.append(
        element('span', 'platform', platformName(row.platform)),
        element('span', 'amount', money(row.amount_cents))
      );
      li.append(
        top,
        element('p', 'detail', '尾号：' + row.tail),
        element(
          'span',
          'status' + (isUnpaid(row.status) ? ' unpaid' : ''),
          '平台付款：' + row.status
        ),
        element(
          'p',
          'detail',
          '核实时间（北京时间）：' + verifiedTime(row.verified_at)
        )
      );
      list.append(li);
    }
    $('rows').replaceChildren(list);
    $('total').textContent = money(total);
    $('summary').textContent = data.rows.length
      ? '共 ' + data.rows.length + ' 条 · 以各条核实时间为准'
      : '快照中暂无结算明细';
    renderWorkspace(data);
    $('unlock-panel').hidden = true;
    $('data-panel').hidden = false;
    $('lock-button').hidden = false;
    const tab = new URLSearchParams(location.search).get('tab');
    showView(viewNames.includes(tab) ? tab : 'home', { history: 'replace' });
  }
  const viewNames = [
    'home',
    'quote',
    'peers',
    'inquiry',
    'invoice',
    'payment',
    'annual',
    'progress',
  ];
  function closeMenu() {
    $('menu-toggle').setAttribute('aria-expanded', 'false');
    $('navigation').classList.remove('is-open');
  }
  function showView(name, options = {}) {
    if (!viewNames.includes(name)) return;
    closeMenu();
    document
      .querySelectorAll('.view')
      .forEach((el) => (el.hidden = el.id !== 'view-' + name));
    document.querySelectorAll('#navigation button').forEach((el) => {
      if (el.dataset.view === name) {
        el.setAttribute('aria-current', 'page');
        $('current-view').textContent = el.textContent.trim();
      } else el.removeAttribute('aria-current');
    });
    if (options.history) {
      const url = new URL(location.href);
      if (name === 'home') url.searchParams.delete('tab');
      else url.searchParams.set('tab', name);
      if (url.href !== location.href) {
        history[options.history === 'replace' ? 'replaceState' : 'pushState'](
          null,
          '',
          url
        );
      }
    }
    if (options.focus !== false && !$('data-panel').hidden) {
      const heading = $('view-' + name).querySelector('h2');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }
  $('menu-toggle').addEventListener('click', () => {
    const open = $('menu-toggle').getAttribute('aria-expanded') !== 'true';
    $('menu-toggle').setAttribute('aria-expanded', String(open));
    $('navigation').classList.toggle('is-open', open);
  });
  document.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      $('menu-toggle').getAttribute('aria-expanded') === 'true'
    ) {
      closeMenu();
      $('menu-toggle').focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.local-navigation')) closeMenu();
  });
  document
    .querySelectorAll('[data-view]')
    .forEach((el) =>
      el.addEventListener('click', () =>
        showView(el.dataset.view, { history: 'push' })
      )
    );
  window.addEventListener('popstate', () => {
    if ($('data-panel').hidden) return;
    const tab = new URLSearchParams(location.search).get('tab');
    showView(viewNames.includes(tab) ? tab : 'home');
  });
  function revealResult(id) {
    const result = $(id);
    result.tabIndex = -1;
    result.focus({ preventScroll: true });
    result.scrollIntoView({ block: 'start', behavior: 'auto' });
  }
  function records(value) {
    return Array.isArray(value) ? value : [];
  }
  function text(value) {
    return typeof value === 'string' ? value.slice(0, 2000) : '';
  }
  function info(parent, title, detail, status) {
    const item = element('div', 'workflow-item', '');
    item.append(element('h3', '', title));
    if (status) item.append(element('span', 'status', status));
    item.append(element('p', 'muted', detail));
    parent.append(item);
  }
  function metric(title, value, note) {
    const el = element('div', 'capability', '');
    el.append(
      element('h3', '', title),
      element('p', 'result-value', value),
      element('p', 'muted', note)
    );
    return el;
  }
  function label(value) {
    return (
      {
        commercial: '商单',
        incentive: '创作激励',
        private: '私单',
        mixed: '混合单',
        unknown: '待核实',
        stale: '记录已过期',
        observed: '已记录',
        pending: '待核对',
        matched: '已一致',
        scheduled: '已排期',
        failed: '失败',
        available: '可提现',
        unavailable: '暂不可提现',
        withdrawable: '可提现',
        not_observed: '未核实',
        recorded: '已记录',
        missing: '未记录',
        CNY: '元',
        service: '服务状态',
        percent: '比例',
        percentage: '比例',
      }[value] ||
      (typeof value === 'string' && /[\u3400-\u9fff]/.test(value)
        ? value
        : '待核实')
    );
  }
  function renderQuoteTable() {
    $('quote-table').replaceChildren();
    const selected = $('quote-filter').value;
    records(workspace && workspace.quotes).forEach((q, i) => {
      if (selected !== 'all' && q.platform !== selected) return;
      const card = element('div', 'workflow-item', '');
      card.append(
        element('h3', '', platformName(q.platform) + ' · ' + text(q.tier))
      );
      const percent =
          ['percent', 'percentage', '%'].includes(q.unit) ||
          (q.percent !== null && q.percent !== undefined),
        amount = Number.isSafeInteger(q.amount_cents);
      card.append(
        element(
          'p',
          'quote-current',
          amount
            ? money(q.amount_cents)
            : percent
              ? '当期比例 ' +
                (q.percent == null ? '未设置' : q.percent + '%') +
                ' · 次月 ' +
                (q.next_percent == null ? '未设置' : q.next_percent + '%')
              : '服务状态：' +
                (q.platform_status ? label(q.platform_status) : '未设置')
        )
      );
      if (amount)
        card.append(
          element('p', 'detail', '当期报价 · 次月 ' + money(q.next_cents))
        );
      card.append(
        element(
          'p',
          'detail',
          (text(q.platform_status)
            ? '平台：' + label(q.platform_status) + ' · '
            : '') +
            '同步：' +
            label(q.sync_status) +
            ' · ' +
            (q.stale ? '需重新核对' : '以记录时间为准') +
            ' · ' +
            (q.as_of ? verifiedTime(q.as_of) : '未记录时间')
        )
      );
      if (amount) {
        const button = element('button', 'secondary', '带入试算');
        button.type = 'button';
        button.addEventListener('click', () => {
          $('quote-tier').value = String(i);
          $('quote-tier').dispatchEvent(new Event('change'));
          $('quote-price').focus();
        });
        card.append(button);
      }
      $('quote-table').append(card);
    });
    if (!$('quote-table').children.length)
      $('quote-table').append(element('p', 'muted', '没有已记录的报价档位。'));
  }
  $('quote-filter').addEventListener('change', renderQuoteTable);
  function originalStatuses(row) {
    const values = records(row.status_text).filter(
      (value) => typeof value === 'string' && value.trim()
    );
    return values.length ? values.join('；') : '未提供平台原文';
  }
  function relatedRecords(parent, row) {
    for (const [title, field, key] of [
      ['结算', 'settlement_tails', 'settlements'],
      ['提现', 'withdrawal_tails', 'withdrawals'],
    ]) {
      const tails = records(row[field]);
      parent.append(
        element(
          'p',
          'detail',
          '已核关联' +
            title +
            '尾号：' +
            (tails.length ? tails.map(text).join('、') : '未记录关联')
        )
      );
      for (const tail of tails) {
        const candidates = records(workspace[key]).filter(
          (item) => item.platform === row.platform && item.tail === tail
        );
        if (candidates.length !== 1) {
          parent.append(
            element(
              'p',
              'detail',
              title +
                '尾号 ' +
                text(tail) +
                '：' +
                (candidates.length > 1
                  ? '当前快照有同平台同尾号记录，需核对完整编号，未自动归属。'
                  : '当前快照未提供对应详情。')
            )
          );
          continue;
        }
        const item = candidates[0];
        parent.append(
          element(
            'p',
            'detail',
            title +
              '尾号 ' +
              text(tail) +
              ' · 金额 ' +
              money(item.amount_cents) +
              ' · 已付 ' +
              money(item.paid_cents) +
              ' · 平台原文：' +
              originalStatuses(item) +
              ' · 核对时间：' +
              (item.as_of ? verifiedTime(item.as_of) : '未记录')
          )
        );
      }
    }
  }
  function renderOrders() {
    const all = records(workspace && workspace.orders),
      platform = $('order-platform').value,
      query = $('order-search').value.trim().toLowerCase();
    const rows = all.filter(
      (row) =>
        (platform === 'all' || row.platform === platform) &&
        text(row.tail).toLowerCase().includes(query)
    );
    $('order-list').replaceChildren();
    $('order-summary').textContent =
      '已记录 ' +
      all.length +
      ' 笔 · 当前显示 ' +
      rows.length +
      ' 笔；仅代表已录入范围。';
    for (const row of rows) {
      const details = document.createElement('details');
      details.className = 'workflow-item';
      details.append(
        element(
          'summary',
          '',
          platformName(row.platform) +
            ' · 尾号 ' +
            text(row.tail) +
            ' · 成交 ' +
            money(row.deal_cents)
        )
      );
      details.append(
        element(
          'p',
          'muted',
          '分类：' +
            label(row.category) +
            ' · 已收 ' +
            money(row.received_cents) +
            ' · 待收 ' +
            money(row.pending_cents)
        ),
        element(
          'p',
          'muted',
          '付款状态：' +
            (row.payment_unknown ? '待核实' : '按台账记录') +
            '；发布时间：' +
            (text(row.published_on) || '未记录') +
            '；约定付款日：' +
            (text(row.due_on) || '未记录')
        ),
        element(
          'p',
          'detail',
          '核对时间：' + (text(row.as_of) ? verifiedTime(row.as_of) : '未记录')
        )
      );
      relatedRecords(details, row);
      $('order-list').append(details);
    }
    if (!rows.length)
      $('order-list').append(element('p', 'muted', '没有匹配的已记录订单。'));
  }
  $('progress-filter').addEventListener('change', (event) => {
    for (const card of $('capabilities').children) {
      card.hidden =
        Boolean(event.target.value) &&
        card.dataset.status !== event.target.value;
    }
  });

  function peerState(value) {
    const states = {
      not_connected: '尚未接入，无可用同行目录',
      numeric: '已有数值报价',
      matched: '已匹配账号',
      no_access: '无访问权限',
      no_permission: '无访问权限',
      login_expired: '登录已失效',
      rate_limited: '访问受限，待重试',
      source_error: '来源读取失败',
      fetch_failed: '采集失败',
      ready: '已有发布快照',
      source_unavailable: '本次来源不可用，待核',
      retained: '保留历史快照，尚未刷新',
      observed: '已观察',
      found: '已找到',
      not_found: '未找到',
      missing: '未找到',
      unknown: '待核实',
      pending: '待核实',
      unavailable: '暂无可用报价',
      negotiable: '面议',
      success: '已采集',
      complete: '已采集',
      completed: '已采集',
      failed: '采集失败',
      not_attempted: '尚未采集',
      available: '已有记录',
    };
    return (
      states[value] ||
      (typeof value === 'string' && /[\u3400-\u9fff]/.test(value)
        ? value
        : '待核实')
    );
  }
  function peerPriceTable(prices) {
    const table = document.createElement('table');
    table.className = 'peer-prices';
    const head = document.createElement('thead'),
      hr = document.createElement('tr');
    ['报价类型', '价格 / 状态', '观察日期'].forEach((value) =>
      hr.append(element('th', '', value))
    );
    hr.querySelectorAll('th').forEach((cell) => (cell.scope = 'col'));
    head.append(hr);
    table.append(head);
    const body = document.createElement('tbody');
    for (const price of records(prices)) {
      const row = document.createElement('tr');
      row.append(
        element('td', 'peer-price-label', text(price.label)),
        element(
          'td',
          'peer-price-value',
          Number.isSafeInteger(price.amount_cents)
            ? money(price.amount_cents)
            : peerState(price.state)
        ),
        element(
          'td',
          'peer-price-date',
          price.observed_at ? verifiedTime(price.observed_at) : '未记录'
        )
      );
      body.append(row);
    }
    if (!body.children.length) {
      const row = document.createElement('tr'),
        cell = element('td', 'muted', '报价待核实');
      cell.colSpan = 3;
      row.append(cell);
      body.append(row);
    }
    table.append(body);
    return table;
  }
  function renderPeers() {
    const platforms = records(peerCatalog && peerCatalog.platforms),
      selected = $('peer-platform').value,
      term = $('peer-search').value.trim(),
      query = term.toLocaleLowerCase('zh-CN');
    const visible = platforms.filter(
      (item) => selected === 'all' || item.platform === selected
    );
    const rows = visible
      .flatMap((item) => records(item.rows))
      .filter(
        (row) =>
          !query ||
          text(row.name).toLocaleLowerCase('zh-CN').includes(query) ||
          text(row.platform_id) === term
      );
    const pageCount = Math.max(1, Math.ceil(rows.length / PEER_PAGE_SIZE));
    peerPage = Math.max(0, Math.min(peerPage, pageCount - 1));
    $('peer-summary').textContent = '匹配 ' + rows.length + ' 个账号';
    $('peer-coverage').replaceChildren();
    for (const platform of visible)
      $('peer-coverage').append(
        element(
          'p',
          'local-note',
          platformName(platform.platform) +
            '：' +
            peerState(platform.state) +
            '；已观察 ' +
            (platform.observed_count == null
              ? '待核'
              : platform.observed_count) +
            ' / 目录 ' +
            (platform.roster_count == null ? '待核' : platform.roster_count) +
            '；发布 ' +
            (platform.published_at
              ? verifiedTime(platform.published_at)
              : '未记录') +
            '；成功月份 ' +
            (text(platform.latest_success_month) || '未记录')
        )
      );
    if (!visible.length)
      $('peer-coverage').textContent =
        '当前加密快照尚未提供此平台同行目录，不代表没有同行报价。';
    $('peer-list').replaceChildren();
    for (const row of rows.slice(
      peerPage * PEER_PAGE_SIZE,
      (peerPage + 1) * PEER_PAGE_SIZE
    )) {
      const card = element('article', 'card peer-card', '');
      card.dataset.platform = row.platform;
      card.dataset.platformId = text(row.platform_id);
      card.append(
        element('h3', '', text(row.name) || '昵称未记录'),
        element(
          'p',
          'detail',
          platformName(row.platform) + ' · ID：' + text(row.platform_id)
        ),
        element('p', 'detail', '采集状态：' + peerState(row.processing_state)),
        peerPriceTable(row.prices)
      );
      const history = document.createElement('details');
      history.className = 'peer-history';
      const items = records(row.history),
        total = Number.isSafeInteger(row.history_total)
          ? row.history_total
          : items.length;
      history.append(
        element(
          'summary',
          '',
          items.length
            ? '查看已知历史（展示 ' + items.length + ' / ' + total + ' 条）'
            : '暂无已知历史'
        )
      );
      const contents = document.createElement('div');
      history.append(contents);
      history.addEventListener('toggle', () => {
        if (!history.open || contents.childElementCount) return;
        if (!items.length)
          contents.append(
            element('p', 'muted', '没有可展示的历史观察，不推断价格未变。')
          );
        for (const item of items) {
          const section = element('div', 'workflow-item peer-history-item', '');
          section.dataset.observedAt = text(item.observed_at);
          section.append(
            element(
              'p',
              'detail',
              '观察日期：' +
                (item.observed_at ? verifiedTime(item.observed_at) : '未记录') +
                ' · ' +
                ({
                  weiq: 'WEIQ 平台',
                  weiboyi: '微播易',
                  xingtu: '巨量星图',
                  pugongying: '小红书蒲公英',
                }[item.source] ||
                  ([
                    'official_platform_snapshot',
                    'official_snapshot',
                    'platform',
                    'official',
                  ].includes(item.source)
                    ? '平台观察记录'
                    : /[\u3400-\u9fff]/.test(text(item.source))
                      ? text(item.source)
                      : '历史观察记录'))
            ),
            peerPriceTable(item.prices)
          );
          contents.append(section);
        }
      });
      card.append(history);
      $('peer-list').append(card);
    }
    if (!rows.length)
      $('peer-list').append(
        element(
          'p',
          'muted',
          query
            ? '没有匹配记录，请核对昵称或完整平台 ID。'
            : '此平台暂无可展示的已知报价，请查看上方覆盖说明。'
        )
      );
    $('peer-page').textContent = peerPage + 1 + ' / ' + pageCount + ' 页';
    $('peer-summary').textContent +=
      ' · 第 ' + (peerPage + 1) + ' / ' + pageCount + ' 页';
    $('peer-prev').disabled = peerPage === 0;
    $('peer-next').disabled = peerPage >= pageCount - 1;
  }
  $('peer-platform').addEventListener('change', () => {
    peerPage = 0;
    renderPeers();
  });
  $('peer-search').addEventListener('input', () => {
    peerPage = 0;
    renderPeers();
  });
  $('peer-prev').addEventListener('click', () => {
    if (peerPage > 0) {
      peerPage--;
      renderPeers();
      revealResult('peer-summary');
    }
  });
  $('peer-next').addEventListener('click', () => {
    peerPage++;
    renderPeers();
    revealResult('peer-summary');
  });

  function renderWorkspace(data) {
    workspace = data.workspace || {};
    peerCatalog = data.peer_catalog || null;
    peerPage = 0;
    renderPeers();
    if (data.peer_requires_upgrade)
      $('peer-summary').textContent =
        '当前浏览器无法展开目录。请更新浏览器，或打开本页的报价天才原站。';
    const caps = records(data.capabilities || workspace.capabilities);
    $('capabilities').replaceChildren();
    for (const cap of caps) {
      const el = element('div', 'capability', '');
      el.dataset.status = cap.status;
      el.append(
        element('h3', '', text(cap.title)),
        element('span', 'status', text(cap.status)),
        element('p', 'muted', text(cap.detail))
      );
      if (cap.area) el.prepend(element('p', 'detail', label(cap.area)));
      if (cap.next)
        el.append(element('p', 'muted', '下一步：' + text(cap.next)));
      $('capabilities').append(el);
    }
    if (!caps.length)
      $('capabilities').append(
        element('p', 'muted', '当前快照未提供需求验收状态。')
      );
    $('workspace-note').textContent =
      '对照首版需求、验收记录和正式台账；业务信息来自加密快照。能力是否完成，以各项验收状态为准。' +
      (data.assessed_at ? ' 评估时间：' + verifiedTime(data.assessed_at) : '');
    $('quote-note').textContent =
      '平台报价为已记录快照，使用前核对时效；不代表本次已成交。税费口径与返点须按本单确认。';
    $('quote-tier').replaceChildren(new Option('选择档位或手动填写', ''));
    records(workspace.quotes).forEach((q, i) => {
      if (Number.isSafeInteger(q.amount_cents))
        $('quote-tier').append(
          new Option(
            platformName(q.platform) +
              ' · ' +
              text(q.tier) +
              ' · ' +
              money(q.amount_cents),
            String(i)
          )
        );
    });
    renderQuoteTable();
    const wallets = records(workspace.wallets);
    $('home-money').replaceChildren();
    $('home-money').append(
      metric(
        '明确未付款',
        money(validate(data)),
        '当前付款快照中标为未支付 / 待付款的款项'
      )
    );
    const walletDetails = element('details', 'wallet-details', '');
    walletDetails.append(element('summary', '', '上次钱包记录'));
    for (const w of wallets)
      walletDetails.append(
        metric(
          platformName(w.platform) + ' · 上次钱包记录',
          money(w.amount_cents),
          '状态：' +
            (w.status === 'stale'
              ? '已过期，不能据此确认当前可结算额'
              : label(w.status)) +
            ' · ' +
            (w.as_of ? verifiedTime(w.as_of) : '核实时间未记录')
        )
      );
    if (!wallets.length)
      walletDetails.append(
        metric('可结算金额', '待核实', '当前快照未提供可结算余额，不按零元处理')
      );
    $('home-money').append(walletDetails);
    $('workflow').replaceChildren();
    info(
      $('workflow'),
      '询单候选',
      workspace.candidates
        ? '本地候选记录 ' +
            workspace.candidates.count +
            ' 条，尚不代表已成立商单。'
        : '当前快照未提供询单候选。'
    );
    info(
      $('workflow'),
      '后台执行',
      workspace.service
        ? '台账中操作记录 ' +
            workspace.service.operation_count +
            ' 条；不代表当前平台操作已成功。'
        : '当前快照未提供后台状态。',
      workspace.service
        ? workspace.service.paused
          ? '已暂停'
          : '以运行回执核验'
        : '待核实'
    );
    info(
      $('workflow'),
      '跟进方式',
      '先核实合作约定，再关联订单、结算和票据；到账依据付款状态单独确认。'
    );
    $('invoice-state').replaceChildren();
    const inv = workspace.invoices;
    if (inv) {
      info(
        $('invoice-state'),
        inv.year + ' 年已录入开票',
        '开出 ' +
          money(inv.issued_cents) +
          ' · 收到 ' +
          money(inv.received_cents) +
          ' · 差额 ' +
          money(inv.difference_cents)
      );
      info(
        $('invoice-state'),
        '统计覆盖',
        '仅已录入票据，不是税局全量。期间截至 ' +
          (text(inv.through_date) || '未记录') +
          '；开出 ' +
          inv.issued_count +
          ' 张 / 收到 ' +
          inv.received_count +
          ' 张；金额未知 ' +
          inv.issued_unknown_count +
          ' / ' +
          inv.received_unknown_count +
          ' 张。'
      );
    } else info($('invoice-state'), '开票统计', '当前快照未提供开票数据。');
    $('annual-state').replaceChildren();
    const annual = workspace.annual;
    if (annual) {
      info(
        $('annual-state'),
        annual.year + ' 年商单总览',
        '按发布时间归年，仅已记录订单范围；平台收入明细不替代年度订单覆盖。未归年 ' +
          annual.unassigned_count +
          ' 笔。'
      );
      for (const row of records(annual.rows))
        info(
          $('annual-state'),
          platformName(row.platform) + ' · ' + label(row.category),
          row.count +
            ' 笔 · 成交 ' +
            money(row.deal_cents) +
            ' · 已收 ' +
            money(row.received_cents) +
            ' · 待收 ' +
            money(row.pending_cents) +
            ' · 付款待核实 ' +
            row.unknown_payment_count +
            ' 笔'
        );
    }
    if (annual) {
      const missing = ['douyin', 'xiaohongshu', 'bilibili'].filter(
        (platform) =>
          !records(annual.rows).some((row) => row.platform === platform)
      );
      if (missing.length) {
        const note = element(
          'p',
          'muted',
          missing.map(platformName).join('、') +
            '缺少可归年的订单，年度合计仅覆盖已列平台。'
        );
        $('annual-state').append(note);
      }
    }
    $('settlement-state').replaceChildren();
    const statuses = {
      paid: '已付款',
      pending: '处理中 / 待付款',
      partial: '部分付款',
      unknown: '待核实',
    };
    for (const [label, key] of [
      ['结算', 'settlements'],
      ['提现', 'withdrawals'],
    ])
      for (const row of records(workspace[key]))
        info(
          $('settlement-state'),
          label +
            ' · ' +
            platformName(row.platform) +
            ' · 尾号 ' +
            text(row.tail),
          '金额 ' +
            money(row.amount_cents) +
            ' · 已付 ' +
            money(row.paid_cents) +
            '；平台原文：' +
            originalStatuses(row) +
            '；核对时间 ' +
            (row.as_of ? verifiedTime(row.as_of) : '未记录'),
          statuses[row.status] || '待核实'
        );
    if (!$('settlement-state').children.length)
      info(
        $('settlement-state'),
        '暂无补充台账',
        '以上平台付款快照仍保留独立核实时间。'
      );
    $('reconciliation-state').replaceChildren();
    const evidence = workspace.reconciliation;
    if (evidence) {
      const count = (n) => (Number.isSafeInteger(n) ? n + ' 条' : '待核实');
      info(
        $('reconciliation-state'),
        '对账凭据',
        '平台收款记录 ' +
          count(evidence.receipt_count) +
          ' · 交票记录 ' +
          count(evidence.submission_count) +
          ' · 钱包对账期间 ' +
          count(evidence.wallet_window_count) +
          ' · 直收记录 ' +
          count(evidence.direct_receipt_count)
      );
    }
    renderOrders();
  }
  $('order-platform').addEventListener('change', renderOrders);
  $('order-search').addEventListener('input', renderOrders);
  $('quote-tier').addEventListener('change', () => {
    if ($('quote-tier').value === '') return;
    const q = records(workspace && workspace.quotes)[
      Number($('quote-tier').value)
    ];
    if (!q) return;
    $('quote-platform').value =
      { douyin: '抖音', xiaohongshu: '小红书', bilibili: 'B 站' }[q.platform] ||
      '其他 / 私单';
    $('quote-content').value = text(q.tier);
    $('quote-price').value = Number.isSafeInteger(q.amount_cents)
      ? (q.amount_cents / 100).toFixed(2)
      : '';
    $('quote-tax').value = 'unknown';
    $('quote-draft').value = '';
    $('quote-result').textContent = '已载入记录报价；请核对税费和返点后试算。';
  });
  function syncCustomBasis() {
    const custom = $('quote-basis').value === 'custom';
    $('custom-basis-wrap').hidden = !custom;
    $('quote-custom').disabled =
      !custom || $('quote-rebate').value.trim() === '';
  }
  $('quote-basis').addEventListener('change', syncCustomBasis);
  $('quote-rebate').addEventListener('input', syncCustomBasis);
  $('quote-rebate').addEventListener('change', syncCustomBasis);
  function cents(id) {
    const value = $(id).value.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(value))
      throw new Error('金额请填写正数，保留至分。');
    const n = Math.round(Number(value) * 100);
    if (!Number.isSafeInteger(n) || n <= 0 || n > 99999999900)
      throw new Error('金额超出可试算范围。');
    return n;
  }
  $('quote-form').addEventListener('input', () => {
    $('quote-draft').value = '';
    $('quote-copy-status').textContent = '';
    $('quote-result').textContent = '信息已修改，请重新试算。';
  });
  $('deal-form').addEventListener('input', () => {
    $('deal-draft').value = '';
    $('deal-copy-status').textContent = '';
  });
  $('quote-form').addEventListener('submit', (event) => {
    event.preventDefault();
    $('quote-error').textContent = '';
    $('quote-copy-status').textContent = '';
    $('quote-draft').value = '';
    $('quote-result').replaceChildren();
    try {
      const amount = cents('quote-price'),
        rateText = $('quote-rebate').value.trim();
      const rate = rateText === '' ? null : Number(rateText);
      if (
        rate !== null &&
        (!/^\d+(?:\.\d{1,2})?$/.test(rateText) ||
          !Number.isFinite(rate) ||
          rate < 0 ||
          rate > 100)
      )
        throw new Error('返点比例请填写 0–100，保留两位以内小数。');
      const basis =
        rate === null
          ? null
          : $('quote-basis').value === 'custom'
            ? cents('quote-custom')
            : amount;
      const rebate =
        rate === null
          ? null
          : Math.round((basis * Math.round(rate * 100)) / 10000);
      const tax = $('quote-tax').selectedOptions[0].textContent,
        content = $('quote-content').value.trim() || '合作内容待确认';
      $('quote-result').append(
        element('p', 'result-value', money(amount)),
        element('p', 'muted', '报价口径：' + tax),
        element(
          'p',
          'muted',
          rate === null
            ? '未填写返点，本次跳过返点计算。'
            : '返点：' +
                money(basis) +
                ' × ' +
                rate +
                '% = ' +
                money(rebate) +
                '；报价减返点：' +
                money(amount - rebate) +
                '（未扣其他费用，不等于实际到账）'
        )
      );
      $('quote-draft').value =
        '你好，本次' +
        $('quote-platform').value +
        '合作，内容为「' +
        content +
        '」，报价 ' +
        money(amount) +
        '（' +
        tax +
        '）。' +
        (rate === null
          ? '返点安排待沟通。'
          : '返点按 ' +
            money(basis) +
            ' 为基数、' +
            rate +
            '% 计算，金额为 ' +
            money(rebate) +
            '。') +
        '具体交付时间、修改范围及付款安排，我们再一起确认。';
      revealResult('quote-result');
    } catch (error) {
      $('quote-error').textContent = error.message;
    }
  });
  async function copyDraft(id, status) {
    const value = $(id).value.trim();
    if (!value) {
      $(status).textContent = '请先填写或生成内容。';
      return;
    }
    const attempt = generation;
    try {
      await navigator.clipboard.writeText(value);
      if (attempt === generation)
        $(status).textContent = '已复制，可粘贴后发送。';
    } catch (_) {
      if (attempt === generation) {
        $(id).focus();
        $(id).select();
        $(status).textContent = '请使用系统复制操作复制已选中的文字。';
      }
    }
  }
  $('deal-form').addEventListener('submit', (event) => {
    event.preventDefault();
    $('deal-error').textContent = '';
    $('deal-copy-status').textContent = '';
    $('deal-draft').value = '';
    try {
      const mixed = $('deal-type').value === 'mixed',
        platform = $('deal-platform').value;
      if (mixed && platform === 'private')
        throw new Error('混合单请选择实际下单平台。');
      if (!mixed && platform !== 'private')
        throw new Error('纯私单的平台请选择纯私单；有平台款请选混合单。');
      if (
        !mixed &&
        $('deal-platform-amount').value.trim() &&
        Number($('deal-platform-amount').value) !== 0
      )
        throw new Error('纯私单不能填写平台下单额。');
      const direct = cents('deal-direct-amount'),
        platformAmount = mixed ? cents('deal-platform-amount') : 0;
      const rateText = $('deal-rebate').value.trim(),
        rate = rateText === '' ? null : Number(rateText);
      if (
        rate !== null &&
        (!/^\d+(?:\.\d{1,2})?$/.test(rateText) ||
          !Number.isFinite(rate) ||
          rate < 0 ||
          rate > 100)
      )
        throw new Error('返点比例请填写 0–100，保留两位以内小数。');
      const basis = mixed ? platformAmount : direct,
        rebate =
          rate === null
            ? null
            : Math.round((basis * Math.round(rate * 100)) / 10000);
      $('deal-draft').value =
        '商单登记草稿（未入账）\n收款方式：' +
        (mixed ? '混合单 · ' + platformName(platform) : '纯私单') +
        '\n平台下单额：' +
        money(platformAmount) +
        '；直付款：' +
        money(direct) +
        '；合计：' +
        money(direct + platformAmount) +
        '（含税约定金额）\n约定回款日期：' +
        ($('deal-date').value || '待确认') +
        '\n返点：' +
        (rate === null
          ? '未填写，跳过计算'
          : (mixed ? '平台下单额' : '直付款') +
            ' ' +
            money(basis) +
            ' × ' +
            rate +
            '% = ' +
            money(rebate) +
            '，本单仅计一次') +
        '\n请核对合同与实际约定后正式登记；到账尚未确认。';
      revealResult('deal-draft');
    } catch (error) {
      $('deal-error').textContent = error.message;
    }
  });
  $('copy-deal').addEventListener('click', () =>
    copyDraft('deal-draft', 'deal-copy-status')
  );
  $('copy-quote').addEventListener('click', () =>
    copyDraft('quote-draft', 'quote-copy-status')
  );
  $('copy-inquiry').addEventListener('click', () =>
    copyDraft('inquiry-notes', 'inquiry-copy-status')
  );
  $('copy-invoice').addEventListener('click', () =>
    copyDraft('invoice-notes', 'invoice-copy-status')
  );
  $('unlock-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if ($('unlock-button').disabled) return;
    if (!secret) {
      $('error').textContent = '请重新打开包含访问钥匙的完整分享链接。';
      return;
    }
    let pin = $('pin').value;
    if (!/^[0-9]{4}$/.test(pin)) {
      $('error').textContent = '请输入 4 位数字访问密码。';
      return;
    }
    const attempt = ++generation;
    $('error').textContent = '';
    $('pin').value = '';
    $('unlock-button').disabled = true;
    $('unlock-button').textContent = '正在解锁…';
    let plaintext;
    try {
      const response = await fetch('./snapshot.json', {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      });
      if (!response.ok) throw new Error('请求失败');
      const raw = await response.text();
      if (raw.length > 2000000) throw new Error('快照过大');
      const envelope = JSON.parse(raw);
      if (
        !envelope ||
        Object.keys(envelope).sort().join(',') !== 'ct,iv,salt,v' ||
        envelope.v !== 1
      )
        throw new Error('格式错误');
      const salt = decode(envelope.salt, 16),
        iv = decode(envelope.iv, 12),
        ct = decode(envelope.ct);
      if (ct.length < 16) throw new Error('格式错误');
      const material = await crypto.subtle.importKey(
        'raw',
        encoder.encode(VERSION + ':' + secret + ':' + pin),
        'PBKDF2',
        false,
        ['deriveKey']
      );
      pin = '';
      const key = await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
        material,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
      plaintext = new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv,
            additionalData: encoder.encode(VERSION),
            tagLength: 128,
          },
          key,
          ct
        )
      );
      const data = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(plaintext)
      );
      if (data.peer_catalog_gzip && typeof DecompressionStream === 'function') {
        const bytes = decode(data.peer_catalog_gzip);
        const stream = new Blob([bytes])
          .stream()
          .pipeThrough(new DecompressionStream('gzip'));
        const reader = stream.getReader();
        const chunks = [];
        let size = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 12 * 1024 * 1024 || attempt !== generation) {
            await reader.cancel();
            throw new Error('读取已取消');
          }
          chunks.push(value);
        }
        data.peer_catalog = JSON.parse(await new Blob(chunks).text());
      }
      if (data.peer_catalog_gzip && !data.peer_catalog)
        data.peer_requires_upgrade = true;
      delete data.peer_catalog_gzip;
      if (attempt === generation) render(data);
    } catch (_) {
      if (attempt === generation)
        $('error').textContent = '未能解锁，请检查密码和分享链接，或稍后重试。';
    } finally {
      pin = '';
      if (plaintext) plaintext.fill(0);
      if (attempt === generation) {
        $('unlock-button').disabled = false;
        $('unlock-button').textContent = '进入';
      }
    }
  });
  $('lock-button').addEventListener('click', () => {
    clearData();
    $('pin').focus();
  });
  // Prevent back/forward cache from restoring unlocked details.
  window.addEventListener('pagehide', clearData);
})();
