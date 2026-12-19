(function () {
  'use strict';

  var API_URL = 'https://script.google.com/macros/s/AKfycbwNxd1BkqOeH5FQOqA3biPO-Dg7O51-Df9LrjE5Xj4eHd9ZUf8hn2x1srfDAPEaw5xvAg/exec';
  var STAFF = ['小陳', '小慈', '子綾', '泰宏', '阿潤', '阿紘', '姵蓉', '校長', 'Mandy', 'Maggie'];
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  var app = document.getElementById('app');
  var refreshBtn = document.getElementById('refreshBtn');
  var segWrap = document.getElementById('segWrap');
  var segBtns = Array.prototype.slice.call(document.querySelectorAll('.seg-btn'));
  var segThumb = document.getElementById('segThumb');
  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab-btn[data-tab]'));
  var toastEl = document.getElementById('toast');

  var now0 = new Date();
  var state = {
    tab: 'daily',
    offset: 1,
    events: null,
    dotS: {}, dotE: {},
    calYear: now0.getFullYear(),
    calMonth: now0.getMonth(),
    calSel: null,
    currentT: null,
    accOpen: false,
    assignments: {},
    loading: false,
    query: '',
    allEvents: null,
    allLoading: false,
    allError: false,
    lastLoad: 0
  };
  var reqId = 0;
  var toastTimer = null;

  /* ---------- 員工通行碼 ---------- */
  var PIN = '';
  try { PIN = localStorage.getItem('cbi_pin') || ''; } catch (e) {}
  function apiUrl(query) {
    var q = [query, PIN ? 'pin=' + encodeURIComponent(PIN) : ''].filter(Boolean).join('&');
    return API_URL + (q ? '?' + q : '');
  }
  function askPin() {
    var v = window.prompt('請輸入員工通行碼：');
    if (!v || !v.trim()) return false;
    PIN = v.trim();
    try { localStorage.setItem('cbi_pin', PIN); } catch (e) {}
    return true;
  }

  /* ---------- 工具 ---------- */
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function str(v) { return v == null ? '' : String(v).trim(); }
  // 姓名斷詞（不分大小寫、忽略標點與順序），用來判斷兩段文字是不是同一個名字的不同拼法
  function nameTokens(s) {
    return String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }
  function isDupName(inner, outer) {
    var it = nameTokens(inner), ot = nameTokens(outer);
    return it.length > 0 && it.every(function (t) { return ot.indexOf(t) !== -1; });
  }
  // 括號外若是車行／平台名稱（整個英文單字比對，避免 Oscar、Carter 這類人名誤判）
  var VENDOR_RE = /\b(?:car|rental|rent|trip|klook|kkday|agency|travel)s?\b/i;
  // 清理姓名，只留下真正來取車的客人：
  //   無括號                          → 原文（去頭尾空白）
  //   括號外是車行（Car/Rental/Trip…）→ 回傳括號內  例：Trip Car Rental（ANDREI KUVSHINOV） → ANDREI KUVSHINOV
  //   其他（重複姓名）                → 回傳括號外  例：NG SAY WENG（SAY WENG NG） → NG SAY WENG
  function formatGuestName(rawName) {
    var s = str(rawName);
    if (!s) return '';
    var m = s.match(/^([^（(]*)[（(]([^）)]*)[）)]/);
    if (!m) return s.replace(/\s+/g, ' ').trim();
    var outside = m[1].replace(/\s+/g, ' ').trim();
    var inside = m[2].replace(/\s+/g, ' ').trim();
    var pick = (outside && VENDOR_RE.test(outside)) ? (inside || outside) : (outside || inside);
    return pick;
  }
  function nameDisplay(e) {
    var g = formatGuestName(e.guestName), c = formatGuestName(e.customer);
    if (c && !isDupName(c, g) && !isDupName(g, c)) return g ? g + '（' + c + '）' : c;
    return g || c;
  }
  function rowName(e) { return formatGuestName(e.guestName) || formatGuestName(e.customer); }
  function visitBadgeHTML(e) {
    var cnt = Number(e && e.visitCount);
    if (cnt >= 2) {
      return '<span class="visit-badge old">舊客·' + cnt + '次</span>';
    }
    return '<span class="visit-badge new">新客</span>';
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseYMD(s) {
    var p = String(s).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function addDays(s, n) { var d = parseYMD(s); d.setDate(d.getDate() + n); return ymd(d); }
  function todayYMD() { return ymd(new Date()); }
  function mdLabel(s) { var p = String(s).split('-'); return Number(p[1]) + '/' + Number(p[2]); }
  function headerFor(T) {
    var d = parseYMD(T);
    return (d.getMonth() + 1) + '/' + d.getDate() + '（' + WEEK[d.getDay()] + '）當日行程';
  }
  function timeKey(t) { return String(t || '').replace(/[^\d]/g, ''); }

  /* ---------- 指派（雲端同步） ---------- */
  var pending = {};
  var failed = {};
  var syncCount = 0;
  var syncHideTimer = null;
  var syncBadge = document.getElementById('syncBadge');

  function normStaff(v) {
    var arr = [];
    if (Array.isArray(v)) arr = v;
    else if (typeof v === 'string') arr = v.split(/[、,，]/);
    return arr.map(function (s) { return String(s).trim(); }).filter(Boolean);
  }
  function getAssign(key) { return normStaff(state.assignments[key]); }
  function setAssign(key, arr) { state.assignments[key] = arr.slice(); }

  function showSync(kind, text) {
    clearTimeout(syncHideTimer);
    syncBadge.className = 'sync-badge show ' + kind;
    syncBadge.textContent = text;
    if (kind === 'ok') {
      syncHideTimer = setTimeout(function () { syncBadge.classList.remove('show'); }, 1600);
    }
  }

  function postAssign(key, arr) {
    pending[key] = (pending[key] || 0) + 1;
    syncCount++;
    delete failed[key];
    showSync('busy', '同步中...');

    fetch(API_URL, { method: 'POST', body: JSON.stringify({ key: key, staff: arr, pin: PIN }) })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.ok) throw new Error((data && (data.error || data.msg)) || '儲存失敗');
      })
      .catch(function (err) {
        failed[key] = arr;
        if (err && err.message === 'AUTH') askPin();
      })
      .then(function () {
        pending[key]--;
        if (!pending[key]) delete pending[key];
        syncCount--;
        if (syncCount === 0) {
          if (Object.keys(failed).length) showSync('err', '同步失敗，點此重試');
          else showSync('ok', '已同步 ✓');
        }
      });
  }

  syncBadge.addEventListener('click', function () {
    if (!syncBadge.classList.contains('err')) return;
    Object.keys(failed).forEach(function (k) { postAssign(k, failed[k]); });
  });

  function syncIfChanged() {
    if (!sheetKey) return;
    var cur = sheetSel.join('\u0001');
    if (cur === sheetSynced) return;
    sheetSynced = cur;
    postAssign(sheetKey, sheetSel.slice());
  }
  function updateAssignBtns(key) {
    var names = getAssign(key);
    Array.prototype.forEach.call(document.querySelectorAll('.assign-btn'), function (b) {
      if (b.dataset.key === key) {
        b.textContent = names.length ? names.join('、') : '+ 指派';
        b.classList.toggle('has', names.length > 0);
      }
    });
  }

  /* ---------- 日期分類計算 ---------- */
  function computeDay(T) {
    var evs = state.events || [];
    var tasks = [];
    evs.forEach(function (e) {
      if (e.startYMD === T) tasks.push({ type: '交車', time: str(e.startTime), loc: str(e.pickupLoc), ev: e });
      if (e.endYMD === T) tasks.push({ type: '還車', time: str(e.endTime), loc: str(e.returnLoc), ev: e });
    });
    tasks.sort(function (a, b) {
      var x = timeKey(a.time), y = timeKey(b.time);
      return x < y ? -1 : x > y ? 1 : 0;
    });

    var next = addDays(T, 1), seen = {}, wash = [];
    evs.forEach(function (e) {
      var p = str(e.plate);
      if (e.startYMD === next && p && !seen[p]) { seen[p] = 1; wash.push(p); }
    });

    var rent = evs.filter(function (e) { return e.startYMD < T && e.endYMD > T; })
      .sort(function (a, b) { return (Number(a.endMs) || 0) - (Number(b.endMs) || 0); });

    return { tasks: tasks, wash: wash, rent: rent };
  }

  function buildDots() {
    state.dotS = {}; state.dotE = {};
    (state.events || []).forEach(function (e) {
      if (e.startYMD) state.dotS[e.startYMD] = true;
      if (e.endYMD) state.dotE[e.endYMD] = true;
    });
  }

  function buildCopyText(T) {
    var d = computeDay(T);
    var lines = [headerFor(T)];
    d.tasks.forEach(function (t) {
      var names = getAssign(t.ev.id + '_' + t.type);
      lines.push(t.time + ' ' + t.loc + t.type + ' ' + str(t.ev.plate) + (names.length ? ' -' + names.join('、') : ''));
    });
    lines.push('洗/ ' + (d.wash.length ? d.wash.join('/ ') : '無'));
    return lines.join('\n');
  }

  /* ---------- 詳細資訊卡 ---------- */
  var CHEV = '<svg class="row-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  function insClass(s) {
    if (s.indexOf('✅') !== -1) return 'ok';
    if (s.indexOf('❌') !== -1) return 'bad';
    if (s.indexOf('⚠') !== -1) return 'warn';
    return '';
  }

  function infoGridHTML(x) {
    var name = nameDisplay(x), nat = str(x.nationality), oid = str(x.orderId), ins = str(x.insurance);
    if (!name && !nat && !oid && !ins && x.visitCount == null) return '';
    var dash = '<span class="info-value dim">—</span>';
    var natHTML = nat ? '<span class="nat-badge">' + esc(nat) + '</span>' : dash;
    var insHTML = ins ? '<span class="pill ' + insClass(ins) + '">' + esc(ins) + '</span>' : dash;
    var nameCellHTML = name
      ? '<div class="name-wrap"><span class="info-value">' + esc(name) + '</span>' + visitBadgeHTML(x) + '</div>'
      : '<div class="name-wrap">' + dash + visitBadgeHTML(x) + '</div>';
    return '<div class="info-grid">' +
      '<div class="info-cell"><div class="info-label">姓名</div>' + nameCellHTML + '</div>' +
      '<div class="info-cell"><div class="info-label">國籍</div>' + natHTML + '</div>' +
      '<div class="info-cell"><div class="info-label">訂單編號</div>' + (oid ? '<div class="info-value mono">' + esc(oid) + '</div>' : dash) + '</div>' +
      '<div class="info-cell"><div class="info-label">平台保險</div>' + insHTML + '</div>' +
    '</div>';
  }

  /* ---------- 桃機航廈罐頭訊息 ---------- */
  var termMsgs = {};
  var TERM_SEP = '------------------------------------------';
  var TERM_TEXT = {
    pick: {
      T1: '抵達台灣後，請左轉前往「2號停車場」。\n途中會經過巴士站。\n請在巴士站等候，我們會與您會面。',
      T2: '抵達台灣後，請朝著B2美食街前進\n我們會在B2美食街與您碰面簽約取車'
    },
    ret: {
      T1: '還車地點：\nhttps://maps.app.goo.gl/uTat7KpjE688NY3n9\n\n停車後，請拍下停車位號碼並發送給我們，我們會去找您。',
      T2: '還車地點：\nhttps://maps.app.goo.gl/CeXcX4BedbceJDvNA\n\n停車後，請拍下停車位號碼並發送給我們，我們會去找您。\n如果找不到停車位，可以停在繳費機前面的臨停區，我們會盡速找到您並且完成還車手續'
    },
    fuel: '機場附近的自助加油站：\nhttps://maps.app.goo.gl/gDwt6qsXTqxpJiHP7'
  };
  var TERM_TEXT_EN = {
    pick: {
      T1: 'After arriving in Taiwan, please turn left and head towards "CAR PARK 2". \nYou will pass the bus stop on the way. \nPlease wait for us at the bus stop and we will meet you.',
      T2: 'After arriving in Taiwan, please head towards B2 Food Street. \nWe will meet you at B2 Food Street to sign the contract and pick up the car.'
    },
    ret: {
      T1: 'Return location:\nhttps://maps.app.goo.gl/uTat7KpjE688NY3n9\n\nAfter parking, please take a photo of the parking space number and send it to us. We will find you.',
      T2: 'Return location:\nhttps://maps.app.goo.gl/CeXcX4BedbceJDvNA\n\nAfter parking, please take a picture of the parking space number and send it to us, and we will find you.\nIf you can\'t find a parking space, you can park in the temporary parking area in front of the payment machine, and we will find you as soon as possible and complete the return procedure.'
    },
    fuel: 'Self-service gas stations near the airport:\nhttps://maps.app.goo.gl/gDwt6qsXTqxpJiHP7'
  };
  // 國籍非 台灣/香港/澳門/中國 → 英文版；沒有國籍資料時維持中文
  function isEnglishGuest(x) {
    var n = str(x.nationality).trim();
    if (!n || n === '未標示') return false;
    var m = n.match(/^([A-Za-z]{2})\b/);
    if (m) return ['TW', 'HK', 'MO', 'CN'].indexOf(m[1].toUpperCase()) < 0;
    if (/台灣|臺灣|香港|澳門|澳门|中國|中国|Taiwan|Hong\s*Kong|Macao|Macau|China/i.test(n)) return false;
    return true;
  }
  function isAirport(loc) { return /桃機|桃園|機場|TPE/i.test(str(loc)); }
  // 航廈：優先用 Apps Script 解析好的 arrTerm / depTerm，沒有時再從航班文字找 T1/T2
  function termOf(x, which) {
    var v = str(which === 'arr' ? x.arrTerm : x.depTerm);
    if (!v) {
      var m = str(which === 'arr' ? x.arrFlight : x.depFlight).match(/(?:^|[^A-Za-z])T\s*([12])(?!\d)/i);
      v = m ? 'T' + m[1] : '';
    }
    if (!v) { // 還沒更新 Apps Script 時，直接從資訊卡文字找：「抵達：CX494，T1 12:15」
      var re = which === 'arr' ? /抵達|來程|去程/ : /回程|返程|離境|離開|出境|回國|起飛/;
      var fl = str(which === 'arr' ? x.arrFlight : x.depFlight).match(/[A-Za-z]{2}\s*\d{2,4}/);
      var lines = str(x.description).split('\n').filter(function (l) { return re.test(l); });
      var ln = (fl && lines.filter(function (l) { return l.replace(/\s+/g, '').toUpperCase().indexOf(fl[0].replace(/\s+/g, '').toUpperCase()) >= 0; })[0]) || lines[0] || '';
      var m2 = ln.match(/(?:^|[^A-Za-z])T\s*([12])(?!\d)/i) || ln.match(/第?\s*([12一二])\s*航[廈厦站]/) || ln.match(/Terminal\s*([12])/i);
      v = m2 ? 'T' + ({ '一': '1', '二': '2' }[m2[1]] || m2[1]) : '';
    }
    return v === 'T1' || v === 'T2' ? v : '';
  }
  function airportInfo(x) {
    var pa = isAirport(x.pickupLoc), ra = isAirport(x.returnLoc);
    if (!pa && !ra) return null;
    var pt = pa ? termOf(x, 'arr') : '', rt = ra ? termOf(x, 'dep') : '';
    var parts = [], en = isEnglishGuest(x), T = en ? TERM_TEXT_EN : TERM_TEXT;
    if (pt) parts.push(T.pick[pt]);
    if (rt) parts.push(T.ret[rt]);
    return {
      pa: pa, ra: ra, pt: pt, rt: rt, en: en,
      missing: [pa && !pt ? '取車' : '', ra && !rt ? '還車' : ''].filter(Boolean),
      text: parts.length ? parts.concat([T.fuel]).join('\n' + TERM_SEP + '\n') : ''
    };
  }
  function airportHTML(x) {
    var info = airportInfo(x);
    if (!info) return '';
    var id = str(x.id) || (str(x.plate) + str(x.startYMD));
    termMsgs[id] = info.text;
    var badges = (info.pa ? '<span>取車</span>' + (info.pt ? '<span class="term-badge">' + info.pt + '</span>' : '<span class="term-miss">未標示航廈</span>') : '') +
                 (info.ra ? '<span>還車</span>' + (info.rt ? '<span class="term-badge">' + info.rt + '</span>' : '<span class="term-miss">未標示航廈</span>') : '');
    var head = '<span>✈️ 桃機航廈</span>' + badges + '<span class="term-badge">' + (info.en ? 'EN 英文版' : '中文版') + '</span>';
    if (!info.text) {
      return '<div class="term-card"><div class="term-head">' + head + '</div>' +
        '<div style="font-size:13px;color:var(--text)">航班資訊裡沒有標註 T1 / T2，請在航班號碼旁補上（例如「UO112 T1」），就會自動產生訊息。</div></div>';
    }
    return '<details class="term-card"><summary class="term-head">' + head + '<span class="term-more">點開看訊息</span></summary>' +
      '<pre class="term-msg">' + esc(info.text) + '</pre><button class="term-copy" type="button" data-id="' + esc(id) + '">📋 複製航廈訊息</button></details>';
  }

  // 還沒更新 Apps Script 時，從資訊卡文字補抓航班：「抵達台灣7C6151，T1 11:00」「離開台灣BX576，T2 17:40」
  function descFlight(x, which) {
    var re = which === 'arr' ? /(?:抵達航班|來程航班|去程航班|抵達|來程|去程)(?:台灣|臺灣)?[：:\s]*([A-Za-z]{2}\s*\d{2,4})(?:[^\S\n]*[(（]?(?:T\s*[12]|第?\s*[12一二]\s*航[廈厦站]|Terminal\s*[12])[)）]?)?(?:[^\S\n]*(\d{1,2}[:：]\d{2}))?/i
                            : /(?:回程航班|返程航班|離境航班|回程|返程|離境|離開|出境|回國)(?:台灣|臺灣)?[：:\s]*([A-Za-z]{2}\s*\d{2,4})(?:[^\S\n]*[(（]?(?:T\s*[12]|第?\s*[12一二]\s*航[廈厦站]|Terminal\s*[12])[)）]?)?(?:[^\S\n]*(\d{1,2}[:：]\d{2}))?/i;
    var m = str(x.description).match(re);
    return m ? m[1].replace(/\s+/g, '').toUpperCase() + (m[2] ? ' ' + m[2].replace('：', ':') : '') : '';
  }

  function flightHTML(x, mode) {
    var arr = str(x.arrFlight) || descFlight(x, 'arr'), dep = str(x.depFlight) || descFlight(x, 'dep'), code = str(x.flightCode);
    var items = [];
    if (mode === 'rent') {
      if (arr) items.push({ cls: 'arr', title: '🛬 抵達航班', text: arr, term: termOf(x, 'arr') });
      if (dep) items.push({ cls: 'dep', title: '🛫 回程航班', text: dep, term: termOf(x, 'dep') });
    } else if (mode === '交車') {
      if (arr) items.push({ cls: 'arr', title: '🛬 抵達航班', text: arr, term: termOf(x, 'arr') });
    } else {
      if (dep) items.push({ cls: 'dep', title: '🛫 回程航班', text: dep, term: termOf(x, 'dep') });
    }
    if (!items.length) return '';
    return items.map(function (it, i) {
      var m = it.text.match(/([A-Za-z]{2})\s*(\d{2,4})/), c = m ? (m[1] + m[2]).toUpperCase() : (i === 0 ? code : '');
      var link = c
        ? '<a class="flight-link" href="https://www.google.com/search?q=' + encodeURIComponent(c) +
          '" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">查即時動態 ↗</a>'
        : '';
      return '<div class="flight-card ' + it.cls + '">' +
        '<div class="flight-body"><div class="flight-title">' + it.title + (it.term ? '<span class="term-badge">' + it.term + '</span>' : '') + '</div>' +
        '<div class="flight-text">' + esc(it.text) + '</div></div>' + link + '</div>';
    }).join('');
  }

  function detailHTML(x, mode) {
    var phone = str(x.phone);
    var tel = phone.replace(/[^\d+]/g, '');
    var desc = str(x.description);
    return '<div class="detail"><div class="detail-inner"><div class="detail-card">' +
      infoGridHTML(x) +
      flightHTML(x, mode) +
      airportHTML(x) +
      (tel ? '<a class="call-btn" href="tel:' + esc(tel) + '">📞 撥打電話：' + esc(phone) + '</a>' : '') +
      '<div class="desc' + (desc ? '' : ' none') + '">' + (desc ? esc(desc) : '無詳細備註') + '</div>' +
    '</div></div></div>';
  }

  /* ---------- 列表項目 ---------- */
  function taskHTML(t) {
    var e = t.ev;
    var isDeliver = t.type === '交車';
    var key = e.id + '_' + t.type;
    var names = getAssign(key);
    var title = t.time + ' ' + t.loc + t.type + ' ' + str(e.plate);
    return '<div class="item"><div class="task row" role="button" tabindex="0" aria-expanded="false">' +
      '<span class="tag ' + (isDeliver ? 'deliver' : 'return') + '">' + esc(t.type) + '</span>' +
      '<div class="task-main">' +
        '<div class="task-top"><span class="task-time">' + esc(t.time) + '</span>' +
                   (rowName(e) ? '<span class="task-cust">' + esc(rowName(e)) + '</span>' : '') + '</div>' +

        '<div class="task-sub"><span class="task-loc">' + esc(t.loc) + '</span><span class="task-plate">' + esc(str(e.plate)) + '</span></div>' +
      '</div>' +
      '<button class="assign-btn' + (names.length ? ' has' : '') + '" type="button" data-key="' + esc(key) + '" data-title="' + esc(title) + '">' +
        (names.length ? esc(names.join('、')) : '+ 指派') + '</button>' +
      CHEV +
    '</div>' + detailHTML(e, t.type) + '</div>';
  }

  function rentHTML(r) {
    return '<div class="rent">' +
      '<div class="rent-head row" role="button" tabindex="0" aria-expanded="false">' +
        '<div class="rent-info">' +
          '<div class="rent-plate">' + esc(str(r.plate)) + '</div>' +
          '<div class="rent-row"><span class="k out">取車</span><span class="v">' + esc(mdLabel(r.startYMD) + ' ' + str(r.startTime) + ' ' + str(r.pickupLoc) + '出') + '</span></div>' +
          '<div class="rent-row"><span class="k in">還車</span><span class="v">' + esc(mdLabel(r.endYMD) + ' ' + str(r.endTime) + ' ' + str(r.returnLoc) + '還') + '</span></div>' +
        '</div>' + CHEV +
      '</div>' + detailHTML(r, 'rent') +
    '</div>';
  }

  function dayViewHTML(T) {
    state.currentT = T;
    var d = computeDay(T);
    var html = '<div class="daily-layout">';
    html += '<section class="card card-pad header-card fade-in">' +
      '<div><div class="header-label">調度日期<span id="holSlot">' + holPillHTML(T) + '</span></div><div class="header-date">' + esc(headerFor(T)) + '</div></div>' +
      '<button class="copy-btn" id="dCopyBtn" type="button">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>' +
        '<span id="copyLabel">複製清單</span></button>' +
    '</section>';

    html += '<div class="daily-main">';

    html += '<section class="card fade-in daily-list">' +
      '<div class="section-title"><span>📋 交車 / 還車行程</span><span class="count">' + d.tasks.length + ' 筆</span></div>' +
      (d.tasks.length ? d.tasks.map(taskHTML).join('') : '<div class="empty">無交還車行程</div>') + '</section>';

    html += '</div><div class="daily-side">';
    html += '<section class="card card-pad fade-in daily-wash">' +
      '<div class="wash-head"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c3 4 6 6.5 6 10a6 6 0 0 1-12 0c0-3.5 3-6 6-10z"/></svg>洗車清單</div>' +
      (d.wash.length
        ? '<div class="badges">' + d.wash.map(function (p) { return '<span class="badge">' + esc(p) + '</span>'; }).join('') + '</div>'
        : '<div class="wash-empty">無需洗車</div>') +
    '</section>';

    html += '<section class="card fade-in daily-rent">' +
      '<button class="acc-btn" type="button" aria-expanded="' + state.accOpen + '">' +
        '<span class="acc-title">租賃中車輛（共 ' + d.rent.length + ' 台）</span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>' +
      '</button>' +
      '<div class="acc-body' + (state.accOpen ? ' open' : '') + '"><div class="acc-inner">' +
        (d.rent.length ? d.rent.map(rentHTML).join('') : '<div class="empty">目前無租賃中車輛</div>') +
      '</div></div>' +
    '</section>';

    return html + '</div></div>';
  }

    /* ---------- 國定假日（行政院人事行政總處辦公日曆）---------- */
  // 保底資料（2026、2027）：API 還沒載入或離線時也能立刻顯示
  var HOL_FALLBACK = {
    2026: [['01-01', '01-01', '元旦'], ['02-14', '02-22', '春節'], ['02-27', '03-01', '和平紀念日'],
           ['04-03', '04-06', '兒童節／清明節'], ['05-01', '05-03', '勞動節'], ['06-19', '06-21', '端午節'],
           ['09-25', '09-28', '中秋節／教師節'], ['10-09', '10-11', '國慶日'], ['10-24', '10-26', '光復節'],
           ['12-25', '12-27', '行憲紀念日']],
    2027: [['01-01', '01-03', '元旦'], ['02-04', '02-10', '春節'], ['02-27', '03-01', '和平紀念日'],
           ['04-03', '04-06', '兒童節／清明節'], ['04-30', '05-02', '勞動節'], ['06-09', '06-09', '端午節'],
           ['09-15', '09-15', '中秋節'], ['09-28', '09-28', '教師節'], ['10-09', '10-11', '國慶日'],
           ['10-23', '10-25', '光復節'], ['12-24', '12-26', '行憲紀念日'], ['12-31', '12-31', '2028元旦補假']]
  };
  var holApi = function (y) { return 'https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/' + y + '.json'; };
  var holMaps = {};   // 年份 → { 'YYYY-MM-DD': 假日名稱 }（記憶體快取，同年只請求一次）
  var holState = {};  // 年份 → { s: 'loading' | 'ok' | 'fail', t: 時間 }
  var HOL_GENERIC = /^(補假|調整放假|彈性放假|補休)$/;

  Object.keys(HOL_FALLBACK).forEach(function (y) {
    var map = {};
    HOL_FALLBACK[y].forEach(function (r) {
      var a = parseYMD(y + '-' + r[0]), b = parseYMD(y + '-' + r[1]);
      for (var d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) map[ymd(d)] = r[2];
    });
    holMaps[y] = map;
  });

  function holidayName(s) {
    var m = holMaps[String(s).slice(0, 4)];
    return (m && m[s]) || '';
  }
  function holPillHTML(T) {
    var n = holidayName(T);
    return n ? '<span class="hol-pill">' + esc(n) + '</span>' : '';
  }
  function refreshHolPill() {
    var el = document.getElementById('holSlot');
    if (el && state.currentT) el.innerHTML = holPillHTML(state.currentT);
  }

  // 連假中的某一天要顯示什麼名稱：自己的備註優先；補假這類泛稱就掛上最近的節日名
  function holRunName(run, i) {
    var own = run[i].n, best = '';
    for (var k = 0; k < run.length && !best; k++) {
      var a = run[i - k], b = run[i + k];
      if (a && a.n && !HOL_GENERIC.test(a.n)) best = a.n;
      else if (b && b.n && !HOL_GENERIC.test(b.n)) best = b.n;
    }
    if (!own) return best || run.filter(function (r) { return r.n; })[0].n;
    if (HOL_GENERIC.test(own)) return best ? best + '（' + own + '）' : own;
    return own;
  }

  // 解析整年資料：isHoliday 為 true 且「這段連續休假」裡至少有一天有節日名稱，才算國定假日／連假
  // （單純的週六日、沒有任何節日名稱的連續假日不標示；連假中沒備註的週六日會跟著標示）
  function parseHolidayData(arr) {
    if (!Array.isArray(arr)) return null;
    var days = [];
    arr.forEach(function (x) {
      if (!x) return;
      var d = String(x.date == null ? '' : x.date).replace(/\D/g, '');   // 支援 20260101 與 2026-01-01
      if (d.length !== 8) return;
      days.push({ d: d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8), h: x.isHoliday === true, n: str(x.description) });
    });
    days.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });

    var map = {}, run = [];
    function flush() {
      if (run.some(function (r) { return r.n; })) run.forEach(function (r, i) { map[r.d] = holRunName(run, i); });
      run = [];
    }
    days.forEach(function (x) {
      if (x.h && run.length && addDays(run[run.length - 1].d, 1) === x.d) run.push(x);
      else { flush(); if (x.h) run.push(x); }
    });
    flush();
    return map;
  }

  function ensureHolidays(year) {
    var st = holState[year];
    if (st && (st.s === 'loading' || st.s === 'ok' || (st.s === 'fail' && Date.now() - st.t < 30000))) return;
    holState[year] = { s: 'loading', t: Date.now() };
    fetch(holApi(year))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (arr) {
        var map = parseHolidayData(arr);
        if (!map || !Object.keys(map).length) throw new Error('empty');
        holMaps[year] = map;
        holState[year] = { s: 'ok', t: Date.now() };
        if (state.tab === 'cal' && !state.query.trim() && year === state.calYear) renderCal();
        refreshHolPill();
      })
      .catch(function () { holState[year] = { s: 'fail', t: Date.now() }; });   // 失敗就繼續用保底資料
  }

  /* ---------- 月曆 ---------- */
  function calHTML() {
    var y = state.calYear, m = state.calMonth, today = todayYMD();
    var first = new Date(y, m, 1).getDay();
    var n = new Date(y, m + 1, 0).getDate();
    var h = '<div class="cal-head"><div class="cal-title">' + y + '年' + (m + 1) + '月</div>' +
      '<div class="cal-actions">' +
        '<button class="cal-today" type="button" data-act="today">今天</button>' +
        '<button class="cal-nav" type="button" data-dir="-1" aria-label="上個月"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>' +
        '<button class="cal-nav" type="button" data-dir="1" aria-label="下個月"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>' +
      '</div></div>';
    h += '<div class="cal-week">' + WEEK.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>';
    h += '<div class="cal-grid">';
    for (var i = 0; i < first; i++) h += '<span class="day empty"></span>';
    for (var d = 1; d <= n; d++) {
      var s = y + '-' + pad2(m + 1) + '-' + pad2(d);
      var hn = holidayName(s);
      var cls = 'day' + (hn ? ' holiday' : '') + (s === today ? ' today' : '') + (s === state.calSel ? ' sel' : '');
      h += '<button class="' + cls + '" type="button" data-ymd="' + s + '"' +
        (hn ? ' title="' + esc(hn) + '" aria-label="' + (m + 1) + '月' + d + '日 ' + esc(hn) + '"' : '') + '>' +
        '<span class="num">' + d + '</span>' +
        '<span class="dots">' + (state.dotS[s] ? '<i class="dot b"></i>' : '') + (state.dotE[s] ? '<i class="dot o"></i>' : '') + '</span>' +
      '</button>';
    }
    h += '</div>';
    h += '<div class="cal-legend"><span><i class="dot b"></i>交車</span><span><i class="dot o"></i>還車</span><span><i class="hol-box"></i>國定假日</span></div>';
    return h;
  }

  function renderCal() {
    var el = document.getElementById('cal');
    if (el) el.innerHTML = calHTML();
    ensureHolidays(state.calYear);   // 開啟月曆或切換年份時，自動抓該年度行事曆
  }
  function renderDayPane() {
    var el = document.getElementById('dayPane');
    if (el) el.innerHTML = dayViewHTML(state.calSel);
  }

  /* ---------- 主繪製 ---------- */
  function renderLoading() {
    app.innerHTML = '<div class="loading"><div class="spinner"></div><div>讀取中…</div></div>';
  }
  function renderError(msg) {
    app.innerHTML = '<div class="card error fade-in"><p>' + esc(msg || '載入失敗，請稍後再試') +
      '</p><button class="retry" type="button">重新載入</button></div>';
  }

  function render() {
    if (state.query.trim()) { renderSearch(); return; }
    if (!state.events) return;
    if (state.tab === 'daily') {
      var T = addDays(todayYMD(), state.offset);
      app.innerHTML = dayViewHTML(T);
    } else {
      if (!state.calSel) state.calSel = todayYMD();
      app.innerHTML = '<section class="card cal fade-in" id="cal">' + calHTML() + '</section><div id="dayPane">' + dayViewHTML(state.calSel) + '</div>';
      ensureHolidays(state.calYear);
    }
  }

  function updateSegment() {
    segBtns.forEach(function (b) { b.setAttribute('aria-selected', String(Number(b.dataset.offset) === state.offset)); });
    segThumb.style.transform = 'translateX(' + (state.offset * 100) + '%)';
  }
  function updateTabs() {
    tabBtns.forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === state.tab)); });
    segWrap.style.display = (state.tab === 'daily' && !state.query.trim()) ? '' : 'none';
  }

  /* ---------- 載入資料 ---------- */
  // 標記「取消」的訂單不列入交還車、洗車、租賃中（歷史搜尋仍查得到）
  function notCancelled(e) {
    return !e.cancelled && !/取消/.test([e.plate, e.pickupLoc, e.customer].join(' '));
  }

  function load(silent) {
    var myId = ++reqId;
    refreshBtn.classList.add('spinning');
    state.loading = true;
    var quiet = silent && state.events;
    if (!quiet && !state.query.trim()) renderLoading();

    fetch(apiUrl(''))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (myId !== reqId) return;
        if (!data || !Array.isArray(data.events)) throw new Error(data && data.error ? data.error : '資料格式錯誤');
        state.events = data.events.filter(notCancelled);

        var cloud = (data.assignments && typeof data.assignments === 'object') ? data.assignments : {};
        var merged = {};
        Object.keys(cloud).forEach(function (k) { merged[k] = normStaff(cloud[k]); });
        Object.keys(pending).forEach(function (k) { merged[k] = state.assignments[k] || []; });
        Object.keys(failed).forEach(function (k) { merged[k] = failed[k]; });
        state.assignments = merged;

        state.lastLoad = Date.now();
        buildDots();
        render();
      })
      .catch(function (err) {
        if (myId !== reqId) return;
        if (err && err.message === 'AUTH') {
          if (askPin()) setTimeout(function () { load(silent); }, 0);
          else renderError('需要員工通行碼才能查看');
          return;
        }
        if (quiet || state.query.trim()) showToast('更新失敗');
        else renderError('載入失敗：' + (err && err.message ? err.message : '網路異常'));
      })
      .then(function () {
        if (myId === reqId) { refreshBtn.classList.remove('spinning'); state.loading = false; }
      });
  }

  /* ---------- 複製 ---------- */
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return ok;
  }

  function copyPlain(text, btn) {
    if (!text) return;
    function success() {
      showToast('已複製航廈訊息');
      if (btn) { var o = btn.textContent; btn.classList.add('done'); btn.textContent = '✅ 已複製！'; setTimeout(function () { btn.classList.remove('done'); btn.textContent = o; }, 1600); }
    }
    function fail() { showToast('複製失敗，請手動選取'); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(success, function () { fallbackCopy(text) ? success() : fail(); });
    else fallbackCopy(text) ? success() : fail();
  }

  function onCopy(btn) {
    if (!state.currentT) return;
    var text = buildCopyText(state.currentT);
    var label = btn.querySelector('#copyLabel');

    function success() {
      showToast('已複製！');
      btn.classList.add('done');
      if (label) label.textContent = '已複製！';
      setTimeout(function () {
        btn.classList.remove('done');
        if (label) label.textContent = '複製清單';
      }, 1800);
    }
    function fail() { showToast('複製失敗，請手動選取'); }

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(success, function () { fallbackCopy(text) ? success() : fail(); });
    } else {
      fallbackCopy(text) ? success() : fail();
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  /* ---------- 指派選單 ---------- */
  var sheet = document.getElementById('sheet');
  var sheetBackdrop = document.getElementById('sheetBackdrop');
  var sheetChips = document.getElementById('sheetChips');
  var sheetSub = document.getElementById('sheetSub');
  var customInput = document.getElementById('customInput');
  var sheetKey = null, sheetSel = [], sheetSynced = '';

  function renderSheet() {
    var names = STAFF.slice();
    sheetSel.forEach(function (n) { if (names.indexOf(n) === -1) names.push(n); });
    sheetChips.innerHTML = names.map(function (n) {
      var on = sheetSel.indexOf(n) !== -1;
      return '<button class="chip' + (on ? ' on' : '') + '" type="button" data-name="' + esc(n) + '" aria-pressed="' + on + '">' +
        (on ? '✓ ' : '') + esc(n) + '</button>';
    }).join('');
  }
  function persistSheet() {
    sheetSel = STAFF.filter(function (n) { return sheetSel.indexOf(n) !== -1; })
      .concat(sheetSel.filter(function (n) { return STAFF.indexOf(n) === -1; }));
    setAssign(sheetKey, sheetSel);
    updateAssignBtns(sheetKey);
    renderSheet();
  }
  function openSheet(key, title) {
    sheetKey = key;
    sheetSel = getAssign(key);
    sheetSynced = sheetSel.join('\u0001');
    sheetSub.textContent = title || '';
    customInput.value = '';
    renderSheet();
    sheetBackdrop.classList.add('show');
    sheet.classList.add('show');
  }
  function closeSheet() {
    syncIfChanged();
    sheet.classList.remove('show');
    sheetBackdrop.classList.remove('show');
    customInput.blur();
    sheetKey = null;
  }
  function addCustom() {
    var v = customInput.value.trim();
    if (!v || !sheetKey) return;
    if (sheetSel.indexOf(v) === -1) sheetSel.push(v);
    customInput.value = '';
    persistSheet();
  }

  sheetChips.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip');
    if (!chip || !sheetKey) return;
    var n = chip.dataset.name, i = sheetSel.indexOf(n);
    if (i === -1) sheetSel.push(n); else sheetSel.splice(i, 1);
    persistSheet();
  });
  document.getElementById('customAdd').addEventListener('click', addCustom);
  customInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); addCustom(); }
  });
  document.getElementById('sheetClear').addEventListener('click', function () {
    if (!sheetKey) return;
    sheetSel = [];
    persistSheet();
    syncIfChanged();
  });
  document.getElementById('sheetDone').addEventListener('click', closeSheet);
  document.getElementById('sheetClose').addEventListener('click', closeSheet);
  sheetBackdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheetKey) closeSheet(); });

  /* ---------- 事件委派 ---------- */
  function toggleRow(row) {
    var open = row.getAttribute('aria-expanded') !== 'true';
    row.setAttribute('aria-expanded', String(open));
    var detail = row.nextElementSibling;
    if (detail && detail.classList.contains('detail')) detail.classList.toggle('open', open);
  }

  app.addEventListener('click', function (e) {
    var t = e.target;

    var ab = t.closest('.assign-btn');
    if (ab) { openSheet(ab.dataset.key, ab.dataset.title); return; }

    var tcb = t.closest('.term-copy');
    if (tcb) { copyPlain(termMsgs[tcb.dataset.id] || '', tcb); return; }

    var cb = t.closest('.copy-btn');
    if (cb) { onCopy(cb); return; }

    var rt = t.closest('.retry');
    if (rt) { load(); return; }

    var acc = t.closest('.acc-btn');
    if (acc) {
      state.accOpen = !state.accOpen;
      acc.setAttribute('aria-expanded', String(state.accOpen));
      var body = acc.nextElementSibling;
      if (body) body.classList.toggle('open', state.accOpen);
      return;
    }

    var day = t.closest('.day[data-ymd]');
    if (day) {
      state.calSel = day.dataset.ymd;
      renderCal();
      renderDayPane();
      return;
    }

    var nav = t.closest('.cal-nav');
    if (nav) {
      var m = state.calMonth + Number(nav.dataset.dir), y = state.calYear;
      if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
      state.calMonth = m; state.calYear = y;
      renderCal();
      return;
    }

    if (t.closest('.cal-today')) {
      var n = new Date();
      state.calYear = n.getFullYear(); state.calMonth = n.getMonth(); state.calSel = ymd(n);
      renderCal();
      renderDayPane();
      return;
    }

    var row = t.closest('.row');
    if (row && app.contains(row)) toggleRow(row);
  });

  app.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var row = e.target.closest && e.target.closest('.row');
    if (row && e.target === row) { e.preventDefault(); toggleRow(row); }
  });

  segBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var o = Number(b.dataset.offset);
      if (o === state.offset) return;
      state.offset = o;
      updateSegment();
      render();
    });
  });

  tabBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var hadQuery = !!state.query.trim();
      if (hadQuery) clearSearch();
      if (b.dataset.tab === state.tab) {
        if (!hadQuery) window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      state.tab = b.dataset.tab;
      updateTabs();
      render();
      window.scrollTo(0, 0);
    });
  });

  refreshBtn.addEventListener('click', function () {
    load();
    if (state.allEvents || state.query.trim()) {
      state.allEvents = null;
      if (state.query.trim()) loadAll();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.events && Date.now() - state.lastLoad > 60 * 1000) load(true);
  });

  /* ---------- 2023 至今全歷史搜尋 ---------- */
  var RESULT_LIMIT = 100;
  var searchBox = document.getElementById('searchBox');
  var searchInput = document.getElementById('searchInput');
  var searchClearBtn = document.getElementById('searchClear');
  var searchStatus = document.getElementById('searchStatus');
  var searchTimer = null;
  var allReq = 0;

  function showSearchStatus(kind) {
    searchStatus.className = 'search-status' + (kind ? ' show ' + kind : '');
    if (kind === 'loading') searchStatus.innerHTML = '<span class="mini-spin"></span><span>正在載入 2023 年至今完整歷史紀錄...</span>';
    else if (kind === 'err') searchStatus.textContent = '載入歷史紀錄失敗，點此重試';
    else searchStatus.textContent = '';
  }

  function loadAll() {
    var my = ++allReq;
    state.allLoading = true;
    state.allError = false;
    showSearchStatus('loading');

    fetch(apiUrl('mode=all'))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (my !== allReq) return;
        if (!data || !Array.isArray(data.events)) throw new Error(data && data.error ? data.error : '資料格式錯誤');
        state.allEvents = data.events;
        var pm = {};
        data.events.forEach(function (e) {
          var k = phoneKey(e.phone);
          if (k) (pm[k] = pm[k] || []).push(e);
        });
        state.phoneMap = pm;
        state.allLoading = false;
        showSearchStatus('');
        clearTimeout(searchTimer);
        if (state.query.trim()) render();
      })
      .catch(function (err) {
        if (my !== allReq) return;
        if (err && err.message === 'AUTH' && askPin()) { loadAll(); return; }
        state.allLoading = false;
        state.allError = true;
        showSearchStatus('err');
        clearTimeout(searchTimer);
        if (state.query.trim()) render();
      });
  }

  function ensureAll() {
    if (state.allEvents || state.allLoading) return;
    loadAll();
  }

  function phoneKey(p) {
    var d = String(p == null ? '' : p).replace(/\D/g, '');
    return d.length >= 9 ? d.slice(-9) : '';
  }

  function hayOf(e) {
    if (e._h === undefined) {
      var h = [e.guestName, e.customer, e.phone, e.plate, e.orderId, e.description].map(str).join('\n').toLowerCase();
      e._h = h;
      e._hc = h.replace(/[\s\-\/]/g, '');
    }
  }

  function searchEvents(q) {
    var ql = q.toLowerCase();
    var tokens = ql.split(/[\s\/\-]+/).filter(Boolean);
    if (!tokens.length) return [];
    var qc = ql.replace(/[\s\-\/]/g, '');

    var direct = state.allEvents.filter(function (e) {
      hayOf(e);
      return tokens.every(function (t) { return e._h.indexOf(t) !== -1; }) ||
        (qc && e._hc.indexOf(qc) !== -1);
    });

    var seen = new Set(direct);
    var items = direct.map(function (e) { return { e: e, rel: false }; });

    var keys = {};
    direct.forEach(function (e) { var k = phoneKey(e.phone); if (k) keys[k] = true; });
    var pmap = state.phoneMap || {};
    Object.keys(keys).forEach(function (k) {
      (pmap[k] || []).forEach(function (e) {
        if (!seen.has(e)) { seen.add(e); items.push({ e: e, rel: true }); }
      });
    });

    items.sort(function (a, b) {
      var A = str(a.e.startYMD), B = str(b.e.startYMD);
      if (A !== B) return A < B ? 1 : -1;
      var ta = timeKey(a.e.startTime), tb = timeKey(b.e.startTime);
      return ta < tb ? 1 : ta > tb ? -1 : 0;
    });
    return items;
  }

  function histHTML(e, rel) {
    var guest = nameDisplay(e);
    return '<div class="rent hist">' +
      '<div class="rent-head row" role="button" tabindex="0" aria-expanded="false">' +
        '<div class="rent-info">' +
          '<div class="hist-top"><span class="hist-range">' + esc(str(e.startYMD)) + ' ～ ' + esc(str(e.endYMD)) + '</span>' +
            (rel ? '<span class="rel-tag">🔗 同號碼關聯紀錄</span>' : '') + '</div>' +
          '<div class="hist-line"><span class="hist-plate">' + esc(str(e.plate)) + '</span>' +
            (guest ? '<span class="hist-guest">' + esc(guest) + '</span>' : '') + '</div>' +
          '<div class="rent-row"><span class="k out">取車</span><span class="v">' + esc(str(e.pickupLoc) || '—') + '</span></div>' +
          '<div class="rent-row"><span class="k in">還車</span><span class="v">' + esc(str(e.returnLoc) || '—') + '</span></div>' +
        '</div>' + CHEV +
      '</div>' + detailHTML(e, 'rent') +
    '</div>';
  }

  function renderSearch() {
    if (!state.allEvents) {
      if (state.allError) {
        app.innerHTML = '<div class="card error fade-in"><p>載入 2023 年至今歷史紀錄失敗</p><button class="retry-all" type="button">重新載入</button></div>';
      } else {
        app.innerHTML = '<div class="loading"><div class="spinner"></div><div>正在載入 2023 年至今完整歷史紀錄...</div></div>';
      }
      return;
    }
    var res = searchEvents(state.query.trim());
    var n = res.length;
    var relN = res.filter(function (it) { return it.rel; }).length;
    var html = '<div class="search-count">共找到 ' + n + ' 筆承租紀錄（2023至今）' +
      (relN ? '，其中 ' + relN + ' 筆為同號碼關聯' : '') + '</div>';
    if (n) {
      html += '<section class="card fade-in">' +
        res.slice(0, RESULT_LIMIT).map(function (it) { return histHTML(it.e, it.rel); }).join('') + '</section>';
      if (n > RESULT_LIMIT) html += '<div class="search-note">僅顯示最新 ' + RESULT_LIMIT + ' 筆，請輸入更精確的關鍵字</div>';
    } else {
      html += '<section class="card fade-in"><div class="empty">找不到符合的紀錄</div></section>';
    }
    app.innerHTML = html;
  }

  function clearSearch() {
    searchInput.value = '';
    state.query = '';
    searchBox.classList.remove('has');
    updateTabs();
    searchInput.blur();
    if (!state.events) {
      if (!state.loading) load(); else renderLoading();
    } else {
      render();
    }
  }

  function onQueryChange() {
    var v = searchInput.value;
    state.query = v;
    searchBox.classList.toggle('has', v.length > 0);
    updateTabs();
    if (v.trim()) ensureAll();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      if (!state.query.trim() && !state.events) {
        if (!state.loading) load(); else renderLoading();
      } else {
        render();
      }
    }, 120);
  }

  searchInput.addEventListener('focus', ensureAll);
  searchInput.addEventListener('input', function (e) {
    if (e.isComposing) { searchBox.classList.toggle('has', searchInput.value.length > 0); return; }
    onQueryChange();
  });
  searchInput.addEventListener('compositionend', onQueryChange);
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); searchInput.blur(); }
  });
  searchClearBtn.addEventListener('click', clearSearch);
  searchStatus.addEventListener('click', function () {
    if (searchStatus.classList.contains('err')) loadAll();
  });
  app.addEventListener('click', function (e) {
    if (e.target.closest('.retry-all')) loadAll();
  });

  /* ---------- 啟動（由主分頁列呼叫；第一次開啟才載入資料） ---------- */
  var started = false;
  window.CBI_dispatch = {
    show: function (tab) {
      if (!started) {
        started = true;
        state.tab = tab;
        updateSegment();
        updateTabs();
        load();
        return;
      }
      if (state.query.trim()) clearSearch();
      if (tab !== state.tab) { state.tab = tab; updateTabs(); render(); }
      else if (state.events && Date.now() - state.lastLoad > 60 * 1000) load(true);
    }
  };
})();
