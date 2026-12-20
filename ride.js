/* 雙北機場接送報價：貼上客人填的訊息 → 自動解析 → 小車／大車兩種報價，行李太多時提醒報大車 */
(function () {
  'use strict';
  var root = document.getElementById('rideRoot');
  /* ====== 價格與規則（要調整只改這裡）====== */
  var CARS = [
    { id: 'sedan', name: '豪華轎車（五人座）', short: '轎車', pick: 1200, drop: 1000, icon: '🚗' },
    { id: 'van', name: '豪華商務車（7~9人座）', short: '商務車', pick: 1700, drop: 1500, icon: '🚐' }
  ];
  var FEE = { night: 200, seat: 200, sign: 200, kmRate: 20, kmMin: 10, round: 100 };
  var NIGHT_FROM = 22 * 60, NIGHT_TO = 7 * 60;           // 22:00～07:00（含頭尾）
  // 行李占位點數（大行李箱=1），行李袋=0.2
  var LUG = { large: 1, fat: 1.5, mid: 0.7, small: 0.4, bag: 0.2, petbag: 0.3, petcart: 1 };
  var SEDAN_CAP = 4.4, VAN_CAP = 8, SEDAN_PEOPLE = 4;   // 五人座要扣掉司機，乘客最多 4 人；行李以 Yaris Cross 為基準：約 4 個 30 吋 + 2 個行李袋（Tucson L 後車廂更大，若實際放得下更多，把 SEDAN_CAP 調高）
  var LUG_NAME = { large: '28吋以上', mid: '22~26吋', small: '20吋以下', fat: '胖胖箱', bag: '手提袋', petbag: '寵物外出袋', petcart: '寵物推車/籠' };
  var FORM = '您好～麻煩您提供以下資訊，以便我們為您安排合適的車輛及報價，謝謝！\n\n姓名：\n聯絡電話：\n搭車日期：\n搭車時間（請使用24小時制）：\n上車地址：\n下車地點：\n航班編號：\n乘車人數：\n大人：\n小孩：\n兒童安全座椅／增高墊需求：\n—————————————\n行李數量（請依照種類分開填寫）：\n28吋以上（大型行李箱）：\n22～26吋（中型行李箱）：\n20吋以下（小型行李箱）：\n胖胖箱（加厚／加大型行李箱）：\n手提行李袋：\n寵物外出袋／寵物行李袋：\n寵物推車／寵物運輸籠：\n其他備註或特殊需求：';
  var PRICELIST = '您好～以下為雙北地區機場接送報價，提供您參考😊\n\n【不指定豪華轎車(五人座)】\n・送機：NT$1,000\n・接機：NT$1,200\n【不指定豪華商務車(7~9人座)】\n・送機：NT$1,500\n・接機：NT$1,700\n\n【目前優惠活動】\n來回接送機同時預約，現折 NT$100！\n\n【額外費用說明】\n◆ 夜間加成：22:00～07:00，每趟加收 NT$200。\n◆ 兒童安全座椅／增高墊：每個每趟加收 NT$200。\n◆ 舉牌服務：每趟加收 NT$200。\n◆ 行程加點：依各點之間的距離計費，每公里加收 NT$20；未滿 10 公里以 10 公里計算。\n\n如有預訂需求，歡迎提前與我們聯繫，並提供搭乘日期、時間及接送地點，讓小幫手為您安排車輛！\n\n感謝您的詢問，期待為您服務！';

  var NT = ['台北', '臺北', '新北'];
  // 客人常常只寫行政區、不寫縣市：這些區名單獨出現就算雙北；容易和路名搞混的（中山、信義…）要寫成「○○區」才算
  var BARE = '板橋|三重|中和|永和|新莊|新店|土城|蘆洲|樹林|汐止|鶯歌|三峽|淡水|瑞芳|五股|泰山|林口|深坑|石碇|坪林|三芝|八里|平溪|雙溪|貢寮|萬里|烏來|萬華|士林|北投|內湖|南港|松山|大安|天母|信義區|中正區|大同區|中山區|文山區|金山區|石門區';
  var DIST = BARE;
  var OTHER = /基隆|桃園|新竹|苗栗|台中|臺中|彰化|南投|雲林|嘉義|台南|臺南|高雄|屏東|宜蘭|花蓮|台東|臺東|澎湖|金門|連江/;
  var AIRPORT = /機場|桃機|桃園國際|TPE|Taoyuan|航廈|Terminal/i;

  var S = { text: '', dirs: {}, zoneForce: false, seats: null, sign: false, km: 0, round: null, nightBack: false, p: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return 'NT$' + n.toLocaleString('en-US'); }
  var CN = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
  function num(v) { // 回傳數字；沒有可辨識的數字回傳 null
    v = String(v || '').trim();
    if (!v) return null;
    if (/^(無|无|沒有|没有|不用|不需要|不需|no|none|n\/a|-+|—+|x)$/i.test(v)) return 0;
    var m = v.match(/\d+/); if (m) return parseInt(m[0], 10);
    m = v.match(/[零〇一二兩两三四五六七八九十]+/);
    if (m) { var t = m[0]; if (t === '十') return 10; if (t.length === 2 && t[0] === '十') return 10 + CN[t[1]]; if (t.length === 2 && t[1] === '十') return CN[t[0]] * 10; return CN[t[0]]; }
    return null;
  }
  function parseTime(v, loose) {
    v = String(v || '').trim(); if (!v) return null;
    var pm = /下午|晚上|PM|p\.m/i.test(v), am = /上午|早上|凌晨|AM|a\.m/i.test(v);
    var m = v.match(/(\d{1,2})\s*[:：點点h]\s*(\d{2})?/) || (loose ? v.match(/\b(\d{2})(\d{2})\b/) : null);
    if (!m) return null;
    var h = parseInt(m[1], 10), mi = m[2] ? parseInt(m[2], 10) : 0;
    if (pm && h < 12) h += 12; if (am && h === 12) h = 0;
    if (h > 24 || mi > 59) return null;
    return (h % 24) * 60 + mi;
  }
  function hhmm(t) { return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2); }
  function parseDate(v) { // 支援 2026/12/25、116/1/9（民國）、12/25
    var m = String(v || '').match(/(\d{2,4})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
    if (m) { var y = parseInt(m[1], 10); if (y < 200) y += 1911; return y + '/' + ('0' + m[2]).slice(-2) + '/' + ('0' + m[3]).slice(-2); }
    m = String(v || '').match(/(\d{1,2})\s*[\/月]\s*(\d{1,2})/);
    return m ? ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) : '';
  }
  function finishTrip(t) {
    t.lug = t.lug || {}; t.lugPts = 0; t.lugN = 0;
    Object.keys(t.lug).forEach(function (k) { if (t.lug[k] > 0) { t.lugPts += t.lug[k] * LUG[k]; t.lugN += t.lug[k]; } else delete t.lug[k]; });
    var fa = AIRPORT.test(t.from || ''), ta = AIRPORT.test(t.to || '');
    if (!t.dir) t.dir = fa && !ta ? 'pick' : ta && !fa ? 'drop' : '';
    if (t.dir === 'pick' && t.from && !t.to) { /* 自由格式：只有一個地址 */ }
    t.other = t.addr != null ? t.addr : (t.dir === 'pick' ? t.to : t.dir === 'drop' ? t.from : (t.from || '') + ' ' + (t.to || ''));
    return t;
  }
  // 行李文字：「30x1, 28x2, 26x1, 登機箱x1 (無胖胖箱)」「2件28吋」「28吋×2」「胖胖箱1」都認；「無胖胖箱」不算
  function parseLugText(str) {
    var L = { large: 0, mid: 0, small: 0, fat: 0, bag: 0, petbag: 0, petcart: 0 }, tx = String(str || '');
    tx = tx.replace(/(?:無|沒有|没有|不含|不用)\s*(?:胖胖箱|手提|行李|登機箱|行李袋|背包)[^\s,，、;；)）]{0,3}/g, ' ');
    function size(sz, n) { sz = parseInt(sz, 10); L[sz >= 28 ? 'large' : sz >= 22 ? 'mid' : 'small'] += n; }
    tx = tx.replace(/(\d{2})\s*(?:吋|寸|")?\s*[xX×*]\s*(\d+)/g, function (a, z, n) { size(z, parseInt(n, 10)); return ' '; });
    tx = tx.replace(/(\d+|[一二兩两三四五六七八九十])\s*(?:件|個|个|只|顆|箱)?\s*(\d{2})\s*吋/g, function (a, n, z) { size(z, num(n) || 1); return ' '; });
    tx = tx.replace(/(\d{2})\s*吋/g, function (a, z) { size(z, 1); return ' '; });
    tx = tx.replace(/(?:登機箱|登機行李|carry[- ]?on)\s*[xX×*]?\s*(\d+)?/ig, function (a, n) { L.small += n ? parseInt(n, 10) : 1; return ' '; });
    tx = tx.replace(/胖胖箱\s*[xX×*]?\s*(\d+)?/g, function (a, n) { L.fat += n ? parseInt(n, 10) : 1; return ' '; });
    var bm = tx.match(/(?:手提行李?袋?|行李袋|背包|側背包)\s*[xX×*]\s*(\d+)/) || tx.match(/(\d+|[一二兩两三四五六七八九十])\s*(?:件|個|个)?\s*(?:手提|行李袋|背包|側背包)/);
    if (bm) L.bag += num(bm[1]) || 1; else if (/手提|行李袋|背包/.test(tx)) L.bag += 1;
    if (!L.large && !L.mid && !L.small && !L.fat) { var g = tx.match(/(\d+|[一二兩两三四五六七八九十])\s*(?:件|個|个|只|顆)?\s*(?:大)?行李(?!袋)/); if (g) L.large += num(g[1]) || 0; }
    return L;
  }
  // 表單格式（欄位：內容）
  function parseForm(kv) {
    function get(re) { for (var i = 0; i < kv.length; i++) if (re.test(kv[i][0])) return kv[i][1]; return ''; }
    function getNE(re) { for (var i = 0; i < kv.length; i++) if (re.test(kv[i][0]) && kv[i][1]) return kv[i][1]; return ''; }
    var t = { date: parseDate(getNE(/日期/)) || getNE(/日期/), timeRaw: getNE(/搭車時間|上車時間|接送時間|用車時間|出發時間|^時間|時間/), from: get(/上車(地址|地點)/), to: get(/下車(地址|地點)/), flight: get(/航班/) };
    t.time = parseTime(t.timeRaw, true);
    var total = num(getNE(/乘車人數|乘客|人數/)), adult = num(get(/^大人/)), kid = num(get(/^小孩|^兒童(?!安全)/));
    t.adult = adult; t.kid = kid;
    t.people = total != null && total > 0 ? total : ((adult || 0) + (kid || 0)) || null;
    var seatRaw = get(/安全座椅|增高墊/); t.seatRaw = seatRaw;
    var sn = num(seatRaw); t.seats = sn != null ? sn : (seatRaw ? 1 : 0); t.seatGuess = sn == null && !!seatRaw;
    t.lug = { large: num(get(/28吋|大型行李/)), mid: num(get(/22|中型行李/)), small: num(get(/20吋|小型行李/)), fat: num(get(/胖胖/)), bag: num(get(/手提/)), petbag: num(get(/寵物外出|寵物行李袋/)), petcart: num(get(/寵物推車|運輸籠/)) };
    Object.keys(t.lug).forEach(function (k) { t.lug[k] = t.lug[k] || 0; });
    if (!Object.keys(t.lug).some(function (k) { return t.lug[k] > 0; })) { var lv = getNE(/行李/); if (lv) t.lug = parseLugText(lv); }
    return finishTrip(t);
  }
  // 自由格式：像「送機 116/1/9(六) AM04:15 新北市板橋區…，接2大人+2件28吋行李 ->第一航廈 虎航IT236」
  function parseFree(block) {
    var t = {}, flat = block.replace(/\n/g, ' ');
    var k = flat.match(/(送機|接機|送|接)/); t.dir = k ? (k[1][0] === '送' ? 'drop' : 'pick') : '';
    t.date = parseDate(flat);
    var tm = flat.match(/(?:到達|抵達|落地|起飛|搭機|上車|出發)?\s*時間\s*[:：]?\s*((?:AM|PM|上午|下午|早上|晚上|凌晨)?\s*\d{1,2}\s*[:：點]\s*\d{0,2})/i) || flat.match(/((?:AM|PM|上午|下午|早上|晚上|凌晨)?\s*\d{1,2}\s*[:：點]\s*\d{2})/i);
    t.time = tm ? parseTime(tm[1]) : null; t.timeRaw = tm ? tm[1].trim() : '';
    var ad = flat.match(/(?:[台臺新]北市|[一-龥]{2}[市縣])[^\s，,;；。]*/); t.addr = ad ? ad[0] : '';
    if (!t.addr) { var d2 = flat.match(new RegExp('(?:' + BARE + ')[^\\s，,;；。]*')) || flat.match(/[一-龥]{1,3}[區鄉鎮][^\s，,;；。]*/); t.addr = d2 ? d2[0] : ''; }
    t.flight = ''; var fre = /(?:^|[^A-Za-z0-9])([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{2,4})(?![\d:：])/g, fm;
    while ((fm = fre.exec(flat))) { if (/^(AM|PM)$/i.test(fm[1])) continue; t.flight = fm[1] + fm[2]; break; }
    var ad1 = flat.match(/(\d+|[一二兩两三四五六七八九十]+)\s*(?:位)?\s*大人/), kd = flat.match(/(\d+|[一二兩两三四五六七八九十]+)\s*(?:位)?\s*(?:小孩|兒童|小朋友|嬰兒|幼兒)/), tot = flat.match(/(\d+|[一二兩两三四五六七八九十]+)\s*(?:位|人)(?!民)/);
    t.adult = ad1 ? num(ad1[1]) : null; t.kid = kd ? num(kd[1]) : null;
    t.people = (t.adult != null || t.kid != null) ? (t.adult || 0) + (t.kid || 0) : (tot ? num(tot[1]) : null);
    t.lug = parseLugText(flat);
    var st = flat.match(/(?:安全座椅|兒童座椅|汽座|增高墊)\s*[*xX×]?\s*(\d+)?/); t.seats = st ? (st[1] ? parseInt(st[1], 10) : 1) : 0; t.seatRaw = st ? st[0] : '';
    return finishTrip(t);
  }
  function parse(text) {
    var kv = [];
    text.split(/\r?\n/).forEach(function (ln) { var i = ln.search(/[：:]/); if (i < 0) return; kv.push([ln.slice(0, i).replace(/\s+/g, ''), ln.slice(i + 1).trim()]); });
    var isForm = function (g) { return g.filter(function (x) { return /上車|下車|搭車|搭乘|乘車|乘客|人數|行李|安全座椅|航班/.test(x[0]); }).length >= 3; };
    // 客人常把接機、送機兩張表單一起貼：欄位名稱第二次出現，就當作下一張表單開始
    var groups = [], cur = [], seen = {};
    kv.forEach(function (x) {
      var base = x[0].replace(/[（(].*$/, '');
      if (seen[base] && /日期|姓名|上車|下車|航班|電話/.test(base)) { groups.push(cur); cur = []; seen = {}; }
      seen[base] = 1; cur.push(x);
    });
    groups.push(cur);
    var forms = groups.filter(isForm);
    var out = { mode: '', trips: [], found: 0 };
    if (forms.length) { out.mode = 'form'; out.trips = forms.map(parseForm); out.found = kv.length; return out; }
    var blocks = text.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (blocks.length < 2) { var parts = text.split(/\r?\n(?=\s*(?:送機|接機))/).map(function (x) { return x.trim(); }).filter(Boolean); if (parts.length > 1) blocks = parts; }
    blocks = blocks.filter(function (b) { return /送機|接機|[市縣區]/.test(b); });
    out.mode = 'free'; out.trips = blocks.map(parseFree); out.found = out.trips.length;
    return out;
  }
  function inZone(addr) {
    addr = String(addr || '');
    var hit = NT.some(function (k) { return addr.indexOf(k) >= 0; });
    if (hit) return { ok: true, how: '地址含「台北／新北」' };
    if (OTHER.test(addr)) return { ok: false };
    if (new RegExp('(' + BARE + ')').test(addr)) return { ok: true, how: '依區名判斷' };
    // 容易和路名搞混的區名（中山、信義…）：出現在地址前 6 個字，而且後面不是「路／街／段…」，才當作區名；「中山路」「中山南路」是路，不算
    var head = addr.replace(/^[台臺新]?北?市|^.{2}[市縣]/, '').slice(0, 6), am = head.match(/(中正|大同|中山|信義|文山|金山|石門)(?![東西南北]?(?:路|街|大道|段|巷|橋|村|里))/);
    if (am) return { ok: true, how: '依區名判斷' };
    return { ok: false };
  }
  function isNight(t) { return t != null && (t >= NIGHT_FROM || t <= NIGHT_TO); }
  function dirOf(i, t) { return (S.dirs && S.dirs[i]) || t.dir; }
  // 實際計價的行程：單一行程勾「來回」時，補一趟反方向的回程
  function tripsOf() {
    var P = S.p, ts = P.trips.map(function (t, i) { return Object.assign({}, t, { dir: dirOf(i, t) }); });
    var both = ts.length > 1 && ts.some(function (t) { return t.dir === 'pick'; }) && ts.some(function (t) { return t.dir === 'drop'; });
    S._auto = both; var round = S.round == null ? both : S.round;
    if (round && ts.length === 1 && ts[0].dir) ts.push(Object.assign({}, ts[0], { dir: ts[0].dir === 'pick' ? 'drop' : 'pick', time: null, date: '', back: true }));
    return { trips: ts, round: round };
  }
  function quote(car, T) {
    var groups = [], nT = T.trips.length;
    T.trips.forEach(function (t) {
      var rows = [], lab = t.dir === 'pick' ? '接機' : '送機';
      rows.push([lab, t.dir === 'pick' ? car.pick : car.drop]);
      if (t.back ? S.nightBack : isNight(t.time)) rows.push(['夜間加成' + (t.time != null ? '（' + hhmm(t.time) + '）' : ''), FEE.night]);
      var seats = S.seats != null ? S.seats : (t.seats || 0);
      if (seats > 0) rows.push(['兒童安全座椅／增高墊 ×' + seats, seats * FEE.seat]);
      if (S.sign) rows.push(['舉牌服務', FEE.sign]);
      if (S.km > 0) rows.push(['行程加點 ' + S.km + ' 公里' + (S.km < FEE.kmMin ? '（以' + FEE.kmMin + '公里計）' : ''), Math.max(S.km, FEE.kmMin) * FEE.kmRate]);
      groups.push({ title: nT > 1 ? [t.date, t.time != null ? hhmm(t.time) : '', lab].filter(Boolean).join(' ') : '', rows: rows });
    });
    if (T.round && nT > 1) groups.push({ title: '', rows: [['來回同時預約優惠', -FEE.round]] });
    var total = groups.reduce(function (n, g) { return n + g.rows.reduce(function (m, r) { return m + r[1]; }, 0); }, 0);
    return { groups: groups, total: total };
  }
  function advice(trips) {
    var msgs = [], rec = 'sedan', multi = trips.length > 1;
    trips.forEach(function (t) {
      if (t.back) return;
      var pre = multi ? '【' + (t.dir === 'pick' ? '接機' : '送機') + '】' : '', ppl = t.people || 0;
      if (ppl > SEDAN_PEOPLE) { msgs.push(pre + ppl + ' 位乘客（五人座要扣掉司機，最多坐 4 人），請報商務車'); rec = 'van'; }
      if (t.lugPts > SEDAN_CAP) {
        var big = (t.lug.large || 0) + (t.lug.fat || 0);
        msgs.push(pre + (ppl ? ppl + ' 位乘客' : '') + '帶 ' + t.lugN + ' 件行李' + (big ? '（含 ' + big + ' 件大行李箱）' : '') + '，五人座可能放不下，建議報商務車'); rec = 'van';
      }
      if (t.lugPts > VAN_CAP) msgs.push(pre + '行李量很大，連商務車也可能放不下，請再跟客人確認');
    });
    return { msgs: msgs, rec: rec };
  }
  function copyMsg(car, T, q) {
    var one = T.trips.length === 1, t0 = T.trips[0];
    var head = one ? [t0.date, t0.time != null ? hhmm(t0.time) : '', t0.dir === 'pick' ? '接機' : '送機'].filter(Boolean).join(' ') : '來回接送機';
    var body = q.groups.map(function (g) {
      return (g.title ? '▍' + g.title + '\n' : '') + g.rows.map(function (r) { return '・' + r[0] + '：' + (r[1] < 0 ? '−' : '') + fmt(Math.abs(r[1])); }).join('\n');
    }).join('\n');
    return '您好～以下為' + head + '報價，提供您參考😊\n\n【' + car.name + '】\n' + body + '\n\n合計：' + fmt(q.total) + '\n\n如需預訂，歡迎與我們聯繫！感謝您的詢問，期待為您服務！';
  }

  function render() {
    var P = S.p, h = '';
    h += '<div class="r-head"><h2>🚐 雙北機場接送報價</h2></div>';
    h += '<textarea id="rText" rows="6" placeholder="把客人填好的訊息整段貼在這裡…（表單格式、或像「送機 1/9 AM04:15 板橋…」這種自由寫法都可以）">' + esc(S.text) + '</textarea>';
    h += '<div class="r-tools"><button data-a="clear">🗑 清除</button><button data-a="form">📋 複製客人填寫表單</button><button data-a="list">📋 複製完整報價表</button></div>';
    if (!S.text.trim()) { root.innerHTML = h + '<div class="r-empty">貼上客人的訊息，就會自動算出轎車／商務車兩種報價。</div>'; bindText(); return; }
    if (!P.trips.length) { root.innerHTML = h + '<div class="r-warn">讀不出行程資料。表單請保留「欄位：內容」；自由格式請至少包含「送機／接機」和地址。</div>'; bindText(); return; }
    var T = tripsOf(), multi = P.trips.length > 1;
    P.trips.forEach(function (t, i) {
      var d = T.trips[i], zone = inZone(t.other), ok = zone.ok || S.zoneForce;
      h += '<div class="r-sum">';
      h += '<div class="r-seg"><button data-a="dir" data-i="' + i + '" data-v="pick" class="' + (d.dir === 'pick' ? 'on' : '') + '">接機</button><button data-a="dir" data-i="' + i + '" data-v="drop" class="' + (d.dir === 'drop' ? 'on' : '') + '">送機</button></div>';
      if (!d.dir) h += '<div class="r-warn">看不出哪一邊是機場，請先選「接機」或「送機」</div>';
      var chips = [['日期時間', [t.date, t.time != null ? hhmm(t.time) : t.timeRaw].filter(Boolean).join(' ') || null],
        ['地點', t.addr != null ? (t.addr || null) : ((t.from || '?') + ' → ' + (t.to || '?'))],
        ['人數', t.people ? t.people + ' 人' + (t.adult != null || t.kid != null ? '（大' + (t.adult || 0) + ' 小' + (t.kid || 0) + '）' : '') : null],
        ['行李', t.lugN ? Object.keys(t.lug).map(function (k) { return LUG_NAME[k] + '×' + t.lug[k]; }).join('、') : '無']];
      if (t.flight) chips.push(['航班', t.flight]);
      h += '<dl class="r-dl">' + chips.map(function (c) { return '<div><dt>' + c[0] + '</dt><dd' + (c[1] ? '' : ' class="miss"') + '>' + (c[1] ? esc(c[1]) : '未填') + '</dd></div>'; }).join('') + '</dl>';
      if (!ok) h += '<div class="r-warn" style="margin:10px 0 0">這個地址看起來<b>不在雙北</b>（' + esc((t.other || '').trim() || '沒有地址') + '），不適用這份報價。<button data-a="zone">仍用雙北價格</button></div>';
      else if (zone.how === '依區名判斷') h += '<div class="r-info" style="margin:10px 0 0">雙北地址（依區名判斷）</div>';
      h += '</div>';
    });
    var allOk = P.trips.every(function (t) { return inZone(t.other).ok || S.zoneForce; }), allDir = T.trips.every(function (t) { return t.dir; });
    if (allOk && allDir) {
      var adv = advice(T.trips);
      if (adv.msgs.length) h += '<div class="r-alert">⚠️ ' + adv.msgs.map(esc).join('<br>⚠️ ') + '<div class="r-sub">兩種車款價格都算好了，請選擇要報哪一種。</div></div>';
      var seatsShown = S.seats != null ? S.seats : P.trips[0].seats || 0;
      h += '<div class="r-opts">' +
        '<label class="r-chk"><input type="checkbox" data-a="round"' + (T.round ? ' checked' : '') + '> 來回同時預約（−' + FEE.round + '）</label>' +
        (T.round && P.trips.length === 1 ? '<label class="r-chk"><input type="checkbox" data-a="nightBack"' + (S.nightBack ? ' checked' : '') + '> 回程是夜間</label>' : '') +
        '<label class="r-chk"><input type="checkbox" data-a="sign"' + (S.sign ? ' checked' : '') + '> 舉牌</label>' +
        '<label class="r-num">座椅 <input type="number" min="0" data-a="seats" value="' + seatsShown + '"></label>' +
        '<label class="r-num">加點 <input type="number" min="0" data-a="km" value="' + (S.km || '') + '" placeholder="0"> 公里</label></div>';
      var guess = P.trips.filter(function (t) { return t.seatGuess; })[0];
      if (guess) h += '<div class="r-info">座椅欄寫的是「' + esc(guess.seatRaw) + '」，沒看到數量，先當 1 個，請確認。</div>';
      var noTime = P.trips.some(function (t) { return t.time == null; });
      if (noTime) h += '<div class="r-info">有行程沒讀到搭車時間，夜間加成沒有計入，請自行確認。</div>';
      if (multi && T.round) h += '<div class="r-info">偵測到接機＋送機兩趟，已套用來回優惠；夜間加成依各趟時間分別計算。</div>';
      h += '<div class="r-cars">' + CARS.map(function (car) {
        var q = quote(car, T), rec = adv.rec === car.id && adv.msgs.length;
        return '<section class="r-car' + (rec ? ' rec' : '') + '"><div class="r-ct">' + car.icon + ' ' + car.name + (rec ? '<em>建議</em>' : '') + '</div>' +
          q.groups.map(function (g) { return (g.title ? '<div class="r-gt">' + esc(g.title) + '</div>' : '') + '<ul>' + g.rows.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + (r[1] < 0 ? '−' : '') + fmt(Math.abs(r[1])) + '</b></li>'; }).join('') + '</ul>'; }).join('') +
          '<div class="r-tot"><span>合計</span><b>' + fmt(q.total) + '</b></div>' +
          '<button class="r-copy" data-a="copy" data-id="' + car.id + '">📋 複製' + car.short + '報價</button></section>';
      }).join('') + '</div>';
    }
    root.innerHTML = h; bindText();
  }
  function bindText() {
    var t = document.getElementById('rText'); if (!t) return;
    t.addEventListener('input', function () { S.text = t.value; S.p = parse(S.text); S.dirs = {}; S.zoneForce = false; S.seats = null; S.round = null; S.nightBack = false; S.sign = false; S.km = 0; var pos = t.selectionStart; render(); var n = document.getElementById('rText'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} });
  }
  function copyText(t, btn) {
    function ok() { if (!btn) return; var o = btn.textContent; btn.textContent = '✅ 已複製'; btn.classList.add('done'); setTimeout(function () { btn.textContent = o; btn.classList.remove('done'); }, 1400); }
    function fb() { var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { alert('複製失敗，請手動選取'); } ta.remove(); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fb); else fb();
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]'); if (!b) return; var a = b.dataset.a;
    if (a === 'clear') { S.text = ''; S.p = null; render(); }
    else if (a === 'form') copyText(FORM, b);
    else if (a === 'list') copyText(PRICELIST, b);
    else if (a === 'dir') { S.dirs[b.dataset.i] = b.dataset.v; render(); }
    else if (a === 'zone') { S.zoneForce = true; render(); }
    else if (a === 'copy') { var car = CARS.filter(function (c) { return c.id === b.dataset.id; })[0]; var T = tripsOf(); copyText(copyMsg(car, T, quote(car, T)), b); }
  });
  root.addEventListener('change', function (e) {
    var el = e.target, a = el.dataset.a; if (!a) return;
    if (a === 'round' || a === 'sign' || a === 'nightBack') S[a] = el.checked;
    else if (a === 'seats') S.seats = Math.max(0, parseInt(el.value, 10) || 0);
    else if (a === 'km') S.km = Math.max(0, parseFloat(el.value) || 0);
    else return;
    render();
  });
  window.CBI_ride = { show: function () { if (!root.innerHTML) render(); }, _parse: parse };
})();
