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
  // 行李占位點數（大行李箱=1）；五人座可放約 3 點，商務車約 8 點
  var LUG = { large: 1, fat: 1.5, mid: 0.7, small: 0.4, bag: 0.2, petbag: 0.3, petcart: 1 };
  var SEDAN_CAP = 3, VAN_CAP = 8, SEDAN_PEOPLE = 4;
  var LUG_NAME = { large: '28吋以上', mid: '22~26吋', small: '20吋以下', fat: '胖胖箱', bag: '手提袋', petbag: '寵物外出袋', petcart: '寵物推車/籠' };
  var FORM = '您好～麻煩您提供以下資訊，以便我們為您安排合適的車輛及報價，謝謝！\n\n姓名：\n聯絡電話：\n搭車日期：\n搭車時間（請使用24小時制）：\n上車地址：\n下車地點：\n航班編號：\n乘車人數：\n大人：\n小孩：\n兒童安全座椅／增高墊需求：\n—————————————\n行李數量（請依照種類分開填寫）：\n28吋以上（大型行李箱）：\n22～26吋（中型行李箱）：\n20吋以下（小型行李箱）：\n胖胖箱（加厚／加大型行李箱）：\n手提行李袋：\n寵物外出袋／寵物行李袋：\n寵物推車／寵物運輸籠：\n其他備註或特殊需求：';
  var PRICELIST = '您好～以下為雙北地區機場接送報價，提供您參考😊\n\n【不指定豪華轎車(五人座)】\n・送機：NT$1,000\n・接機：NT$1,200\n【不指定豪華商務車(7~9人座)】\n・送機：NT$1,500\n・接機：NT$1,700\n\n【目前優惠活動】\n來回接送機同時預約，現折 NT$100！\n\n【額外費用說明】\n◆ 夜間加成：22:00～07:00，每趟加收 NT$200。\n◆ 兒童安全座椅／增高墊：每個每趟加收 NT$200。\n◆ 舉牌服務：每趟加收 NT$200。\n◆ 行程加點：依各點之間的距離計費，每公里加收 NT$20；未滿 10 公里以 10 公里計算。\n\n如有預訂需求，歡迎提前與我們聯繫，並提供搭乘日期、時間及接送地點，讓小幫手為您安排車輛！\n\n感謝您的詢問，期待為您服務！';

  var NT = ['台北', '臺北', '新北'];
  var DIST = '中正|大同|中山|松山|大安|萬華|信義|士林|北投|內湖|南港|文山|板橋|三重|中和|永和|新莊|新店|土城|蘆洲|樹林|汐止|鶯歌|三峽|淡水|瑞芳|五股|泰山|林口|深坑|石碇|坪林|三芝|石門|八里|平溪|雙溪|貢寮|金山|萬里|烏來';
  var OTHER = /基隆|桃園|新竹|苗栗|台中|臺中|彰化|南投|雲林|嘉義|台南|臺南|高雄|屏東|宜蘭|花蓮|台東|臺東|澎湖|金門|連江/;
  var AIRPORT = /機場|桃機|桃園國際|TPE|Taoyuan|航廈|Terminal/i;

  var S = { text: '', dir: '', zoneForce: false, seats: null, sign: false, km: 0, round: false, nightBack: false, p: null };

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
  function parseTime(v) {
    v = String(v || '').trim(); if (!v) return null;
    var pm = /下午|晚上|PM|p\.m/i.test(v), am = /上午|早上|凌晨|AM|a\.m/i.test(v);
    var m = v.match(/(\d{1,2})\s*[:：點点h]\s*(\d{2})?/) || v.match(/\b(\d{2})(\d{2})\b/);
    if (!m) return null;
    var h = parseInt(m[1], 10), mi = m[2] ? parseInt(m[2], 10) : 0;
    if (pm && h < 12) h += 12; if (am && h === 12) h = 0;
    if (h > 24 || mi > 59) return null;
    return (h % 24) * 60 + mi;
  }
  function hhmm(t) { return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2); }

  function parse(text) {
    var kv = [];
    text.split(/\r?\n/).forEach(function (ln) {
      var i = ln.search(/[：:]/); if (i < 0) return;
      kv.push([ln.slice(0, i).replace(/\s+/g, ''), ln.slice(i + 1).trim()]);
    });
    function get(re) { for (var i = 0; i < kv.length; i++) if (re.test(kv[i][0])) return kv[i][1]; return ''; }
    var p = {
      name: get(/^姓名|^Name/i), phone: get(/電話|手機|Phone/i), date: get(/日期/), timeRaw: get(/搭車時間|上車時間|^時間/),
      from: get(/上車(地址|地點)/), to: get(/下車(地址|地點)/), flight: get(/航班/), note: get(/備註|特殊需求/)
    };
    p.time = parseTime(p.timeRaw);
    var total = num(get(/乘車人數|人數/)), adult = num(get(/^大人/)), kid = num(get(/^小孩|^兒童(?!安全)/));
    p.adult = adult; p.kid = kid;
    p.people = total != null && total > 0 ? total : ((adult || 0) + (kid || 0)) || null;
    var seatRaw = get(/安全座椅|增高墊/); p.seatRaw = seatRaw;
    var sn = num(seatRaw); p.seats = sn != null ? sn : (seatRaw ? 1 : 0); p.seatGuess = sn == null && !!seatRaw;
    var lug = { large: num(get(/28吋|大型行李/)), mid: num(get(/22|中型行李/)), small: num(get(/20吋|小型行李/)), fat: num(get(/胖胖/)), bag: num(get(/手提/)), petbag: num(get(/寵物外出|寵物行李袋/)), petcart: num(get(/寵物推車|運輸籠/)) };
    p.lug = {}; p.lugPts = 0; p.lugN = 0;
    Object.keys(lug).forEach(function (k) { var n = lug[k] || 0; if (n > 0) { p.lug[k] = n; p.lugPts += n * LUG[k]; p.lugN += n; } });
    var fa = AIRPORT.test(p.from), ta = AIRPORT.test(p.to);
    p.dir = fa && !ta ? 'pick' : ta && !fa ? 'drop' : '';
    p.other = p.dir === 'pick' ? p.to : p.dir === 'drop' ? p.from : (p.from + ' ' + p.to);
    p.found = kv.length;
    return p;
  }
  function inZone(addr) { // 回傳 {ok, how}
    addr = String(addr || '');
    var hit = NT.some(function (k) { return addr.indexOf(k) >= 0; });
    if (hit) return { ok: true, how: '地址含「台北／新北」' };
    if (OTHER.test(addr)) return { ok: false };
    if (new RegExp('(' + DIST + ')(區|区)').test(addr)) return { ok: true, how: '依區名判斷' };
    return { ok: false };
  }
  function isNight(t) { return t != null && (t >= NIGHT_FROM || t <= NIGHT_TO); }

  function quote(car, p) {
    var dir = S.dir || p.dir, base = dir === 'pick' ? car.pick : car.drop, rows = [], trips = S.round ? 2 : 1;
    var lab = dir === 'pick' ? '接機' : '送機', lab2 = dir === 'pick' ? '送機' : '接機';
    rows.push([lab, base]);
    if (S.round) rows.push([lab2, dir === 'pick' ? car.drop : car.pick]);
    if (isNight(p.time)) rows.push(['夜間加成（' + hhmm(p.time) + '）', FEE.night]);
    if (S.round && S.nightBack) rows.push(['回程夜間加成', FEE.night]);
    var seats = S.seats != null ? S.seats : p.seats;
    if (seats > 0) rows.push(['兒童安全座椅／增高墊 ×' + seats + (trips > 1 ? ' ×2趟' : ''), seats * FEE.seat * trips]);
    if (S.sign) rows.push(['舉牌服務' + (trips > 1 ? ' ×2趟' : ''), FEE.sign * trips]);
    if (S.km > 0) rows.push(['行程加點 ' + S.km + ' 公里' + (S.km < FEE.kmMin ? '（以' + FEE.kmMin + '公里計）' : '') + (trips > 1 ? ' ×2趟' : ''), Math.max(S.km, FEE.kmMin) * FEE.kmRate * trips]);
    if (S.round) rows.push(['來回同時預約優惠', -FEE.round]);
    var total = rows.reduce(function (n, r) { return n + r[1]; }, 0);
    return { rows: rows, total: total };
  }
  function advice(p) {
    var msgs = [], vanOnly = false;
    var ppl = p.people || 0;
    if (ppl >= 6) { msgs.push(ppl + ' 位乘客，五人座坐不下，請報商務車'); vanOnly = true; }
    else if (ppl > SEDAN_PEOPLE) msgs.push(ppl + ' 位乘客加上行李，五人座會很擠，建議報商務車');
    if (p.lugPts > SEDAN_CAP) {
      var big = (p.lug.large || 0) + (p.lug.fat || 0);
      msgs.push((ppl ? ppl + ' 位乘客' : '') + '帶 ' + p.lugN + ' 件行李' + (big ? '（含 ' + big + ' 件大行李箱）' : '') + '，五人座可能放不下，建議報商務車');
    }
    if (p.lugPts > VAN_CAP) msgs.push('行李量很大，連商務車也可能放不下，請再跟客人確認');
    return { msgs: msgs, rec: (vanOnly || p.lugPts > SEDAN_CAP || ppl > SEDAN_PEOPLE) ? 'van' : 'sedan', vanOnly: vanOnly };
  }
  function copyMsg(car, p, q) {
    var dir = S.dir || p.dir, head = S.round ? '來回接送機' : (dir === 'pick' ? '接機' : '送機');
    var when = [p.date, p.time != null ? hhmm(p.time) : ''].filter(Boolean).join(' ');
    var t = '您好～以下為' + (when ? when + ' ' : '') + head + '報價，提供您參考😊\n\n【' + car.name + '】\n' +
      q.rows.map(function (r) { return '・' + r[0] + '：' + (r[1] < 0 ? '−' : '') + fmt(Math.abs(r[1])); }).join('\n') +
      '\n\n合計：' + fmt(q.total) + '\n\n如需預訂，歡迎與我們聯繫！感謝您的詢問，期待為您服務！';
    return t;
  }

  function render() {
    var p = S.p, h = '';
    h += '<div class="r-head"><h2>🚐 雙北機場接送報價</h2></div>';
    h += '<textarea id="rText" rows="6" placeholder="把客人填好的訊息整段貼在這裡…">' + esc(S.text) + '</textarea>';
    h += '<div class="r-tools"><button data-a="clear">🗑 清除</button><button data-a="form">📋 複製客人填寫表單</button><button data-a="list">📋 複製完整報價表</button></div>';
    if (!S.text.trim()) { root.innerHTML = h + '<div class="r-empty">貼上客人的填寫內容，就會自動算出轎車／商務車兩種報價。</div>'; bindText(); return; }
    var dir = S.dir || p.dir;
    var zone = inZone(p.other), okZone = zone.ok || S.zoneForce;
    // 解析摘要
    h += '<div class="r-sum">';
    h += '<div class="r-seg"><button data-a="dir" data-v="pick" class="' + (dir === 'pick' ? 'on' : '') + '">接機</button><button data-a="dir" data-v="drop" class="' + (dir === 'drop' ? 'on' : '') + '">送機</button></div>';
    if (!dir) h += '<div class="r-warn">看不出哪一邊是機場，請先選「接機」或「送機」</div>';
    var chips = [];
    chips.push(['日期時間', [p.date, p.time != null ? hhmm(p.time) : p.timeRaw].filter(Boolean).join(' ') || null]);
    chips.push(['地點', (p.from || '?') + ' → ' + (p.to || '?')]);
    chips.push(['人數', p.people ? p.people + ' 人' + (p.adult != null || p.kid != null ? '（大' + (p.adult || 0) + ' 小' + (p.kid || 0) + '）' : '') : null]);
    chips.push(['行李', p.lugN ? Object.keys(p.lug).map(function (k) { return LUG_NAME[k] + '×' + p.lug[k]; }).join('、') : (p.found ? '無' : null)]);
    if (p.flight) chips.push(['航班', p.flight]);
    h += '<dl class="r-dl">' + chips.map(function (c) { return '<div><dt>' + c[0] + '</dt><dd' + (c[1] ? '' : ' class="miss"') + '>' + (c[1] ? esc(c[1]) : '未填') + '</dd></div>'; }).join('') + '</dl></div>';
    if (!p.found) { root.innerHTML = h + '<div class="r-warn">沒有讀到「欄位：內容」格式的資料，請確認貼的是客人填好的表單。</div>'; bindText(); return; }
    // 區域
    if (!okZone) {
      h += '<div class="r-warn">這個地址看起來<b>不在雙北</b>（' + esc(p.other.trim() || '沒有地址') + '），不適用這份報價。<button data-a="zone">仍用雙北價格</button></div>';
    } else {
      if (zone.ok && zone.how === '依區名判斷') h += '<div class="r-info">雙北地址（依區名判斷）：' + esc(p.other.trim()) + '</div>';
      var adv = advice(p);
      if (adv.msgs.length) h += '<div class="r-alert">⚠️ ' + adv.msgs.map(esc).join('<br>⚠️ ') + '<div class="r-sub">兩種車款價格都算好了，請選擇要報哪一種。</div></div>';
      // 選項
      var seats = S.seats != null ? S.seats : p.seats;
      h += '<div class="r-opts">' +
        '<label class="r-chk"><input type="checkbox" data-a="round"' + (S.round ? ' checked' : '') + '> 來回同時預約（−' + FEE.round + '）</label>' +
        (S.round ? '<label class="r-chk"><input type="checkbox" data-a="nightBack"' + (S.nightBack ? ' checked' : '') + '> 回程是夜間</label>' : '') +
        '<label class="r-chk"><input type="checkbox" data-a="sign"' + (S.sign ? ' checked' : '') + '> 舉牌</label>' +
        '<label class="r-num">座椅 <input type="number" min="0" data-a="seats" value="' + seats + '"></label>' +
        '<label class="r-num">加點 <input type="number" min="0" data-a="km" value="' + (S.km || '') + '" placeholder="0"> 公里</label></div>';
      if (p.seatGuess) h += '<div class="r-info">座椅欄寫的是「' + esc(p.seatRaw) + '」，沒看到數量，先當 1 個，請確認。</div>';
      if (isNight(p.time)) h += '<div class="r-info">🌙 搭車時間 ' + hhmm(p.time) + ' 屬夜間（22:00～07:00），已加收夜間加成。</div>';
      else if (p.time == null) h += '<div class="r-info">沒有讀到搭車時間，夜間加成沒有計入，請自行確認。</div>';
      h += '<div class="r-cars">' + CARS.map(function (car) {
        var q = quote(car, p), rec = adv.rec === car.id && adv.msgs.length;
        return '<section class="r-car' + (rec ? ' rec' : '') + '"><div class="r-ct">' + car.icon + ' ' + car.name + (rec ? '<em>建議</em>' : '') + '</div>' +
          '<ul>' + q.rows.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + (r[1] < 0 ? '−' : '') + fmt(Math.abs(r[1])) + '</b></li>'; }).join('') + '</ul>' +
          '<div class="r-tot"><span>合計</span><b>' + fmt(q.total) + '</b></div>' +
          '<button class="r-copy" data-a="copy" data-id="' + car.id + '">📋 複製' + car.short + '報價</button></section>';
      }).join('') + '</div>';
    }
    root.innerHTML = h; bindText();
  }
  function bindText() {
    var t = document.getElementById('rText'); if (!t) return;
    t.addEventListener('input', function () { S.text = t.value; S.p = parse(S.text); S.dir = ''; S.zoneForce = false; S.seats = null; S.round = false; S.nightBack = false; S.sign = false; S.km = 0; var pos = t.selectionStart; render(); var n = document.getElementById('rText'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} });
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
    else if (a === 'dir') { S.dir = b.dataset.v; render(); }
    else if (a === 'zone') { S.zoneForce = true; render(); }
    else if (a === 'copy') { var car = CARS.filter(function (c) { return c.id === b.dataset.id; })[0]; copyText(copyMsg(car, S.p, quote(car, S.p)), b); }
  });
  root.addEventListener('change', function (e) {
    var el = e.target, a = el.dataset.a; if (!a) return;
    if (a === 'round' || a === 'sign' || a === 'nightBack') S[a] = el.checked;
    else if (a === 'seats') S.seats = Math.max(0, parseInt(el.value, 10) || 0);
    else if (a === 'km') S.km = Math.max(0, parseFloat(el.value) || 0);
    else return;
    render();
  });
  window.CBI_ride = { show: function () { if (!root.innerHTML) render(); }, _parse: parse, _inZone: inZone };
})();
