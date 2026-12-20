let D = null, EV = [], gStart = null, lastSD = "", quote = "", hasWarn = false, soldOut = false, isAdmin = false, adminPwd = "", multiSel = new Set();
const BUF = 2 * 36e5, DEF_GAS = "https://script.google.com/macros/s/AKfycbwNxd1BkqOeH5FQOqA3biPO-Dg7O51-Df9LrjE5Xj4eHd9ZUf8hn2x1srfDAPEaw5xvAg/exec";
let calStat = "loading", lastSync = 0;   // 日曆同步狀態：loading / ok / fail
const ADDONS = [
  { id: "seat", stock: true, name: "安全座椅", rate: 150, maxDays: 999 },
  { id: "booster", stock: true, name: "增高座椅", rate: 100, maxDays: 999 },
  { id: "pet", stock: true, name: "寵物保潔墊", rate: 100, maxDays: 999 },
  { id: "dashcam", name: "行車紀錄器", rate: 100, maxDays: 999 },
  { id: "safe", name: "安心服務", rate: 500, maxDays: 10, noLux: true }
];
const pad = n => String(n).padStart(2, "0");
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (ds, n) => { let d = new Date(ds + "T12:00:00"); d.setDate(d.getDate() + n); return fmt(d); };
const fmtT = t => { let s = String(t || "0000").replace(":", "").padStart(4, "0"); return `${s.slice(0, 2)}:${s.slice(2, 4)}`; };
const codeOf = c => c[2].split("/")[1] || c[2];
const dayType = ds => D.cny.includes(ds) ? "cny" : D.hol.includes(ds) ? "hol" : ((D.wknd_hol || []).includes(ds) || [0, 5, 6].includes(new Date(ds + "T12:00:00").getDay())) ? "wknd" : "wkdy";
const gasUrl = () => (D?.gas_url && D.gas_url.includes("/macros/")) ? D.gas_url : DEF_GAS;

// 內建中華民國116年（2027年）行政院正式公布假日備援表
const GOV_2027 = [
  { ds: "2027-01-01", desc: "中華民國開國紀念日" },
  { ds: "2027-02-04", desc: "除夕前一日" }, { ds: "2027-02-05", desc: "農曆除夕" }, { ds: "2027-02-06", desc: "春節初一" }, { ds: "2027-02-07", desc: "春節初二" },
  { ds: "2027-02-08", desc: "春節初三" }, { ds: "2027-02-09", desc: "春節補假" }, { ds: "2027-02-10", desc: "春節補假" },
  { ds: "2027-02-27", desc: "周末" }, { ds: "2027-02-28", desc: "和平紀念日" }, { ds: "2027-03-01", desc: "和平紀念日補假" },
  { ds: "2027-04-03", desc: "周末" }, { ds: "2027-04-04", desc: "兒童節" }, { ds: "2027-04-05", desc: "民族掃墓節" }, { ds: "2027-04-06", desc: "兒童節補假" },
  { ds: "2027-04-30", desc: "勞動節補假" }, { ds: "2027-05-01", desc: "勞動節" }, { ds: "2027-05-02", desc: "周末" },
  { ds: "2027-06-09", desc: "端午節" },
  { ds: "2027-09-15", desc: "中秋節" },
  { ds: "2027-09-28", desc: "教師節" },
  { ds: "2027-10-09", desc: "周末" }, { ds: "2027-10-10", desc: "國慶日" }, { ds: "2027-10-11", desc: "國慶日補假" },
  { ds: "2027-10-25", desc: "臺灣光復暨金門古寧頭大捷紀念日" },
  { ds: "2027-12-24", desc: "行憲紀念日補假" }, { ds: "2027-12-25", desc: "行憲紀念日" },
  { ds: "2027-12-31", desc: "開國紀念日補假" }
];

function cnyDisc(days) {
  let now = fmt(new Date()), p = (D.cny_rules?.periods || []).find(x => now >= x.start && now <= x.end);
  let t = p && [...p.tiers].sort((a, b) => b.min_days - a.min_days).find(x => days >= x.min_days);
  let pct = t ? Math.round(t.rate * 100) : 100;
  return t ? { rate: t.rate, label: `${p.label} ${pct % 10 === 0 ? pct / 10 : pct}折` } : { rate: 1, label: "" };
}

function chkHr(ds, ts, lbl) {
  let r = D.cny_rules || {};
  if ((r.closed_dates || []).includes(ds)) return `${lbl} (${ds}) 為門市公休日，全天不營業`;
  let end = (r.early_close_dates || []).includes(ds) ? (r.early_close_time || "17:00") : (dayType(ds) === "wkdy" ? D.hours.weekday[1] : D.hours.weekend_holiday[1]);
  return (ts < "09:00" || ts > end) ? `${lbl} (${ds} ${ts}) 超出當日營業時間 (09:00–${end})` : "";
}

function initAddonBar() {
  if (document.getElementById("addonBar")) return;
  let grid = car.closest(".grid");
  if (!grid) return;
  let box = document.createElement("div");
  box.id = "addonBar";
  box.style.cssText = "margin-top:10px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:13px;";
  box.innerHTML = `<span style="font-weight:700;color:#475569;">➕ 加購項目：</span>` + ADDONS.map(a =>
    `<label id="lbl_addon_${a.id}" style="display:inline-flex;align-items:center;gap:4px;margin:0;cursor:pointer;font-weight:500;color:#1e293b;">
      <input type="checkbox" id="addon_${a.id}" onchange="calc()" style="width:15px;height:15px;cursor:pointer;">
      <span>${a.name} ($${a.rate}/天${a.maxDays < 999 ? `，上限${a.maxDays}天` : ""})</span>
      ${a.stock ? `<input type="number" id="qty_${a.id}" min="1" max="20" value="1" oninput="calc()" style="width:52px;padding:3px 4px;font-size:13px;text-align:center" title="數量">個 <b id="stk_${a.id}" style="font-size:12px"></b>` : ""}
    </label>`
  ).join("");
  grid.parentNode.insertBefore(box, grid.nextSibling);
}

function getSelectedAddons(days, isLux, forMulti = false) {
  let hasNormMulti = [...multiSel].some(idx => D?.cars?.[idx] && !D.cars[idx][0].startsWith("豪華"));
  let items = [];
  ADDONS.forEach(a => {
    let chk = document.getElementById(`addon_${a.id}`);
    let lbl = document.getElementById(`lbl_addon_${a.id}`);
    if (!chk) return;
    if (a.noLux && isLux && !hasNormMulti) {
      chk.disabled = true;
      if (lbl) { lbl.style.opacity = "0.45"; lbl.title = "此車型不附安心服務"; }
      return;
    } else if (a.noLux) {
      chk.disabled = false;
      if (lbl) { lbl.style.opacity = "1"; lbl.title = isLux ? "多車報價含一般車系，已解鎖供多車報價使用" : ""; }
    }
    if (chk.checked) {
      if (a.noLux && isLux && !forMulti) return;
      let billDays = Math.min(days, a.maxDays);
      let qty = a.stock ? Math.max(1, Math.floor(Number(document.getElementById(`qty_${a.id}`)?.value) || 1)) : 1;
      let cost = billDays * a.rate * qty;
      items.push({ name: qty > 1 ? `${a.name}×${qty}` : a.name, cost, billDays, noLux: Boolean(a.noLux) });
    }
  });
  return items;
}

function toggleMultiCar(idx, checked) {
  if (checked) multiSel.add(idx);
  else multiSel.delete(idx);
  calc();
}

function clearMultiSel() {
  multiSel.clear();
  document.querySelectorAll(".multi-chk").forEach(el => el.checked = false);
  calc();
}

function updateMultiBar() {
  let bar = document.getElementById("multiQuoteBar");
  if (!bar) {
    bar = document.createElement("span");
    bar.id = "multiQuoteBar";
    bar.style.cssText = "display:none;align-items:center;gap:6px;";
    copyBtn.parentNode.insertBefore(bar, copyBtn.nextSibling);
  }
  if (!multiSel.size) {
    bar.style.display = "none";
    return;
  }
  let combined = new Set([Number(car.value), ...multiSel]);
  bar.style.display = "inline-flex";
  bar.innerHTML = `
    <button type="button" onclick="cpMulti()" style="background:#0f766e;color:#fff;border:none;padding:9px 13px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;">📋 多車報價 (${combined.size}台)</button>
    <button type="button" onclick="clearMultiSel()" style="background:#e2e8f0;color:#334155;border:none;padding:9px 10px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;">清除</button>
  `;
}

function getDepositInfo(c, days) {
  let amount = 0, notes = [];
  if (days === 30) {
    amount = c[9];
    notes.push(`租滿一個月押一個月押金 ($${c[9].toLocaleString()})`);
  }
  if (/alphard/i.test(c[1])) {
    amount = Math.max(amount, 20000);
    notes.push("Alphard 押金 $20,000");
  }
  return { amount, note: notes.join("；") };
}

function calcCarTotal(c, days, cnt, hasCny, disc) {
  if (!hasCny && days === 30 && c[9] > 0) {
    return c[9];
  }
  let normDays = cnt.wkdy + cnt.wknd;
  let longU = !hasCny ? (days >= 7 ? c[8] : days >= 3 ? c[7] : 0) : 0;
  let cnyU = Math.round(c[6] * disc.rate);
  return (longU ? normDays * longU : cnt.wkdy * c[3] + cnt.wknd * c[4]) + cnt.hol * c[5] + cnt.cny * cnyU;
}

const freePlates = (c, s, e) => (D.fleet?.[codeOf(c)] || []).filter(p => !EV.some(v => v.plate === p && v.s < new Date(+e + BUF) && v.eb > s));
const isSoldOut = (c, s, e) => (D.fleet?.[codeOf(c)] || []).length > 0 && !freePlates(c, s, e).length;
// 加購品庫存（可在管理模式「車牌」分頁修改）：剩餘 = 庫存 − 同時段已租出（含 2 小時整備）
const addonStock = id => (D.addon_stock || { seat: 6, booster: 4, pet: 1 })[id];
const addonLeft = (id, s, e) => {
  let end = new Date(+e + BUF);
  return addonStock(id) - EV.filter(v => v.s < end && v.eb > s).reduce((n, v) => n + ((v.addons || {})[id] || 0), 0);
};
function updateAddonStock(s, e) {
  let warns = [];
  ADDONS.filter(a => a.stock).forEach(a => {
    let el = document.getElementById(`stk_${a.id}`), q = Number(document.getElementById(`qty_${a.id}`)?.value) || 1, chk = document.getElementById(`addon_${a.id}`);
    if (!el) return;
    if (calStat !== "ok") { el.textContent = "(?)"; return; }
    let left = addonLeft(a.id, s, e), low = left < q;
    el.textContent = `(剩 ${left}/${addonStock(a.id)})`;
    el.style.color = low ? "#b91c1c" : "#15803d";
    if (chk?.checked && low) warns.push(`${a.name}此時段僅剩 ${Math.max(left, 0)} 個，不足 ${q} 個`);
  });
  return warns;
}
const FULL_NOTE = "（此時段已租滿，價格僅供參考）";
const calUnsure = () => calStat !== "ok" && !confirm("⚠️ 日曆尚未同步成功，無法確認是否有空車。仍要複製報價嗎？");
const esc = v => String(v ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

function cpMulti() {
  if (!D || !multiSel.size) return;
  let s = new Date(`${sD.value}T${sT.value}`), e = new Date(`${eD.value}T${eT.value}`), hrs = Math.ceil((e - s) / 36e5);
  if (isNaN(hrs) || hrs <= 0) return alert("請先確認取還車時間！");
  if (hasWarn && !confirm("目前試算時間或天數有違反門市規則的警告，確定仍要複製多車報價嗎？")) return;
  if (calUnsure()) return;

  let days = Math.ceil(hrs / 24), cnt = { wkdy: 0, wknd: 0, hol: 0, cny: 0 }, cur = new Date(s);
  for (let i = 0; i < days; i++, cur.setDate(cur.getDate() + 1)) cnt[dayType(fmt(cur))]++;
  let hasCny = cnt.cny > 0, inCny = hasCny || dayType(fmt(e)) === "cny", disc = cnyDisc(cnt.cny);   // 春節折扣級距只看「春節天數」，不是整趟租期

  let sortedIdx = [...new Set([Number(car.value), ...multiSel])].sort((a, b) => a - b);
  let luxNames = sortedIdx.filter(idx => D.cars[idx][0].startsWith("豪華")).map(idx => D.cars[idx][1]);
  let allLuxSel = luxNames.length === sortedIdx.length;
  let lines = sortedIdx.map(idx => {
    let c = D.cars[idx];
    let sum = calcCarTotal(c, days, cnt, hasCny, disc);
    let dep = getDepositInfo(c, days);
    let full = calStat === "ok" && isSoldOut(c, s, e) ? FULL_NOTE : "";
    return `• ${c[1]}：$${sum.toLocaleString()}${dep.amount > 0 ? `（押金：$${dep.amount.toLocaleString()}）` : ""}${full}`;
  });

  let addonLines = getSelectedAddons(days, allLuxSel, true).map(x =>
    `${x.name}：$${x.cost.toLocaleString()}${x.noLux && luxNames.length ? `（${luxNames.join("、")} 不適用）` : ""}`
  );

  let multiQuote = [
    "【租車報價單】",
    `取車：${sD.value} ${sT.value}`,
    `還車：${eD.value} ${eT.value}`,
    `天數：共 ${days} 天`,
    "",
    ...lines,
    ...(addonLines.length ? ["", ...addonLines] : []),
    inCny && D.cny_rules?.notice_text ? `\n${D.cny_rules.notice_text}` : ""
  ].filter(v => v !== false).join("\n").replace(/\n{3,}/g, "\n\n").trim();

  navigator.clipboard.writeText(multiQuote).then(() => {
    let btn = document.querySelector("#multiQuoteBar button");
    if (btn) {
      let o = btn.textContent;
      btn.textContent = "✅ 已複製！";
      setTimeout(() => btn.textContent = o, 1400);
    }
  });
}
function renderPriceTable() {
  const cols = [6, 3, 4, 5, 7, 8, 9];
  let theadRow = tb.parentElement.querySelector("thead tr");
  if (theadRow && !theadRow.querySelector("th.multi-th")) {
    let th = document.createElement("th");
    th.className = "multi-th";
    th.textContent = "報價";
    th.style.width = "42px";
    theadRow.insertBefore(th, theadRow.firstChild);
  }
  tb.innerHTML = D.cars.map((c, i) => `<tr onclick="car.value=${i};calc();scrollTo({top:0,behavior:'smooth'})"><td onclick="event.stopPropagation()" style="text-align:center;"><input type="checkbox" class="multi-chk" ${multiSel.has(i) ? "checked" : ""} onchange="toggleMultiCar(${i}, this.checked)" style="width:16px;height:16px;cursor:pointer;"></td><td>${c[0]}</td><td>${c[1]}</td><td>${c[2]}</td>${cols.map(k => `<td>$${c[k].toLocaleString()}</td>`).join("")}</tr>`).join("");
  updateMultiBar();
}

/* ===== 管理模式：所有修改先放在草稿 draft，按「儲存」通過密碼驗證後才發布 ===== */
let draft = null, savedSnap = "", adTab = "date", brush = "hol", calY = new Date().getFullYear(), calM = new Date().getMonth();
const TYPES = {
  hol: { name: "連假價", short: "連假", key: "hol" },
  wk: { name: "假日價（單日假）", short: "假日", key: "wknd_hol" },
  cny: { name: "春節", short: "春節", key: "cny" },
  closed: { name: "公休", short: "公休", key: "closed_dates" },
  early: { name: "提早打烊", short: "早休", key: "early_close_dates" }
};
const listOf = t => (t === "closed" || t === "early") ? draft.cny_rules[TYPES[t].key] : draft[TYPES[t].key];
const priceTypeOf = ds => ["cny", "hol", "wk"].find(t => listOf(t).includes(ds));
const isDirty = () => draft && JSON.stringify(draft) !== savedSnap;

async function postGas(body) {
  return (await fetch(gasUrl(), { method: "POST", body: JSON.stringify(body) })).json();
}

function toggleAdmin() {
  if (!D) return;
  if (isAdmin) return exitAdmin();
  let dlg = document.createElement("dialog");
  dlg.innerHTML = `<form><div style="font-weight:800;margin-bottom:10px">🔒 管理密碼</div>
    <div style="position:relative"><input type="password" id="ad_pwd" autocomplete="current-password" required style="width:100%;padding-right:44px"><button type="button" id="ad_eye" aria-label="顯示或隱藏密碼" style="position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;background:none;font-size:20px;cursor:pointer;padding:6px 8px">👁️</button></div>
    <div id="ad_err" style="color:#b91c1c;font-size:13px;min-height:20px;margin:6px 0"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn btn-gray">取消</button><button class="btn">進入</button></div></form>`;
  document.getElementById('v-quote').appendChild(dlg);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.querySelector(".btn-gray").onclick = () => dlg.close();
  dlg.querySelector("#ad_eye").onclick = e => { let i = dlg.querySelector("#ad_pwd"), show = i.type === "password"; i.type = show ? "text" : "password"; e.currentTarget.textContent = show ? "🙈" : "👁️"; i.focus(); };
  dlg.querySelector("form").onsubmit = async ev => {
    ev.preventDefault();
    let pwd = ad_pwd.value.trim(), ok = dlg.querySelector("form .btn:last-child");
    ok.disabled = true; ad_err.textContent = "驗證中…";
    try {
      let res = await postGas({ action: "checkPwd", pwd });
      if (res.ok && res.verified) { adminPwd = pwd; dlg.close(); openAdmin(); return; }
      ad_err.textContent = res.ok ? "Apps Script 尚未更新，無法驗證密碼" : (res.msg || "密碼錯誤");
    } catch { ad_err.textContent = "連線失敗，請稍後再試"; }
    ok.disabled = false;
  };
  dlg.showModal();
}

function openAdmin() {
  draft = JSON.parse(JSON.stringify(D));
  draft.cny_rules = draft.cny_rules || {};
  ["hol", "wknd_hol", "cny"].forEach(k => draft[k] = draft[k] || []);
  ["closed_dates", "early_close_dates", "periods"].forEach(k => draft.cny_rules[k] = draft.cny_rules[k] || []);
  draft.fleet = draft.fleet || {};
  draft.addon_stock = Object.assign({ seat: 6, booster: 4, pet: 1 }, draft.addon_stock);
  savedSnap = JSON.stringify(draft);
  isAdmin = true; adTab = "date";
  let t = new Date(sD.value ? sD.value + "T12:00:00" : Date.now()); calY = t.getFullYear(); calM = t.getMonth();
  adminPanel.style.display = "block";
  renderAdmin();
  adminPanel.scrollIntoView({ behavior: "smooth" });
}

function exitAdmin(force) {
  if (force !== true && isDirty() && !confirm("有尚未儲存的修改，確定要放棄嗎？")) return;
  isAdmin = false; draft = null;
  adminPanel.style.display = "none";
  adminPanel.innerHTML = "";
}
window.addEventListener("beforeunload", e => { if (isDirty()) e.preventDefault(); });

function renderAdmin() {
  const tabs = [["date", "📅 假日與營業時間"], ["cny", "🧧 春節優惠"], ["price", "💲 車型價格"], ["fleet", "🚘 車牌"]];
  adminPanel.innerHTML = `<div class="ad-head">🛠 管理模式</div>
    <div class="ad-tabs">${tabs.map(([k, n]) => `<button data-act="tab" data-v="${k}" class="${adTab === k ? "on" : ""}">${n}</button>`).join("")}</div>
    <div class="ad-body">${({ date: dateTab, cny: cnyTab, price: priceTab, fleet: fleetTab })[adTab]()}</div>
    <div class="ad-foot"><span id="ad_state" style="font-size:13px;font-weight:700"></span>
      <span style="display:flex;gap:8px"><button class="btn btn-gray" data-act="cancel">關閉</button><button class="btn btn-green" id="ad_save" data-act="save">💾 儲存並發布</button></span></div>`;
  markDirty();
}
function markDirty() {
  let d = isDirty();
  ad_state.textContent = d ? "● 有尚未儲存的修改" : "目前沒有修改";
  ad_state.style.color = d ? "#b45309" : "#64748b";
  ad_save.disabled = !d; ad_save.style.opacity = d ? 1 : 0.5;
}

/* ---- 假日與營業時間 ---- */
function monthHTML(y, m) {
  let first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  let h = `<div><div class="m-title">${y} 年 ${m + 1} 月</div><div class="m-grid">${["日", "一", "二", "三", "四", "五", "六"].map(w => `<span>${w}</span>`).join("")}${"<span></span>".repeat(first)}`;
  for (let d = 1; d <= n; d++) {
    let ds = `${y}-${pad(m + 1)}-${pad(d)}`, t = priceTypeOf(ds), closed = listOf("closed").includes(ds), early = listOf("early").includes(ds);
    let wk = [0, 5, 6].includes((first + d - 1) % 7);
    let label = closed ? "公休" : [t && TYPES[t].short, early && "早休"].filter(Boolean).join("·");
    h += `<button class="d ${t ? "t-" + t : wk ? "weekend" : ""} ${closed ? "f-closed" : early ? "f-early" : ""}" data-act="day" data-v="${ds}">${d}${label ? `<small>${label}</small>` : ""}</button>`;
  }
  return h + `</div></div>`;
}

// 把連續日期合併成一段，方便檢查
function ranges(list) {
  let out = [];
  [...list].sort().forEach(ds => {
    let last = out[out.length - 1];
    if (last && addDays(last[1], 1) === ds) last[1] = ds; else out.push([ds, ds]);
  });
  return out;
}

function dateTab() {
  let next = new Date(calY, calM + 1, 1), today = fmt(new Date());
  let md = ds => ds.slice(5).replace("-", "/");
  let summary = Object.keys(TYPES).flatMap(t => ranges(listOf(t)).filter(r => r[1] >= today).map(r => ({ t, r })))
    .sort((a, b) => a.r[0].localeCompare(b.r[0]));
  return `<p class="ad-step">① 先選要標記的類型　② 再點月曆上的日期（再點一次可取消）</p>
    <div class="ad-row">${Object.entries(TYPES).map(([k, v]) => `<button class="brush ${brush === k ? "on" : ""}" data-act="brush" data-v="${k}"><i class="t-${k}"></i>${v.name}</button>`).join("")}
      <button class="brush ${brush === "clear" ? "on" : ""}" data-act="brush" data-v="clear">🧽 清除</button></div>
    <div class="ad-row" style="justify-content:space-between">
      <span><button class="btn btn-gray" data-act="month" data-v="-1">◀ 上個月</button> <button class="btn btn-gray" data-act="month" data-v="1">下個月 ▶</button></span>
      <button class="btn" id="ad_gov" data-act="gov">🔄 匯入 ${calY} 年政府行事曆</button>
    </div>
    <div class="months">${monthHTML(calY, calM)}${monthHTML(next.getFullYear(), next.getMonth())}</div>
    <p class="note">灰底是一般週五～週日（自動算假日價），不用另外標。匯入行事曆會覆蓋該年度的連假、假日、春節標記（公休與提早打烊不受影響）。</p>
    <div class="box">
      <div class="ad-row"><label>提早打烊日的打烊時間</label><input type="time" data-f="earlyTime" value="${esc(draft.cny_rules.early_close_time || "17:00")}"></div>
      <label style="margin-bottom:8px">今天以後已標記的日期（按 × 整段移除）</label>
      <div class="ad-row" style="max-height:150px;overflow-y:auto;margin:0">${summary.map(({ t, r }) =>
        `<span class="tagchip t-${t}">${TYPES[t].short} ${r[0].slice(0, 4)}/${md(r[0])}${r[1] !== r[0] ? "～" + md(r[1]) : ""}<button data-act="delrange" data-v="${t}|${r[0]}|${r[1]}">×</button></span>`).join("") || "（尚無）"}</div>
    </div>`;
}

function paint(ds) {
  const drop = t => { let l = listOf(t), i; while ((i = l.indexOf(ds)) >= 0) l.splice(i, 1); };
  if (brush === "clear") return Object.keys(TYPES).forEach(drop);
  let had = listOf(brush).includes(ds);
  (brush === "closed" || brush === "early" ? ["closed", "early"] : ["hol", "wk", "cny"]).forEach(drop);
  if (!had) { listOf(brush).push(ds); listOf(brush).sort(); }
}

async function importGovCal() {
  let yr = String(calY);
  ad_gov.disabled = true; ad_gov.textContent = "抓取中…";
  try {
    let days = null;
    try {
      let r = await fetch(`https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${yr}.json`);
      if (r.ok) {
        let raw = await r.json();
        days = raw.map(x => ({ ds: `${x.date.slice(0, 4)}-${x.date.slice(4, 6)}-${x.date.slice(6, 8)}`, isHol: x.isHoliday, desc: x.description || "" }));
      }
    } catch {}

    if (!days && yr === "2027") {
      let map = Object.fromEntries(GOV_2027.map(x => [x.ds, x.desc]));
      days = [];
      for (let d = new Date("2027-01-01T12:00:00"); d.getFullYear() === 2027; d.setDate(d.getDate() + 1)) {
        let ds = fmt(d), isWknd = [0, 6].includes(d.getDay());
        days.push({ ds, isHol: Boolean(map[ds]) || isWknd, desc: map[ds] || "" });
      }
    }
    if (!days) throw new Error("not found");

    // 偵測「請一休四」橋接日（前後兩天皆為放假日，夾在中間的單一上班日）
    let holMap = new Set(days.filter(d => d.isHol).map(d => d.ds));
    let bridgeSet = new Set();
    days.forEach(d => {
      if (!d.isHol && holMap.has(addDays(d.ds, -1)) && holMap.has(addDays(d.ds, 1))) {
        bridgeSet.add(d.ds);
      }
    });

    // 將連假與「請一休四橋接日」串成完整連續假期區塊
    let blocks = [], cur = [];
    days.forEach(d => {
      if (d.isHol || bridgeSet.has(d.ds)) cur.push(d);
      else if (cur.length) { blocks.push(cur); cur = []; }
    });
    if (cur.length) blocks.push(cur);

    let cnySet = new Set(), holSet = new Set(), wkndHolSet = new Set();
    blocks.forEach(b => {
      if (!b.some(x => x.desc && x.desc !== "周末")) return;
      if (b.some(x => /除夕|春節|初一|初二|初三/.test(x.desc))) {
        cnySet.add(addDays(b[0].ds, -2));
        cnySet.add(addDays(b[0].ds, -1));
        b.forEach(x => cnySet.add(x.ds));
      } else if (b.length === 1 && b[0].ds !== `${yr}-12-31`) {   // 12/31 會接隔年元旦，屬於連假
        // 前後皆間隔 2 天以上的孤島單日假（如週三端午/中秋）：當日與前一天(T-1)歸類為一般假日
        wkndHolSet.add(addDays(b[0].ds, -1));
        wkndHolSet.add(b[0].ds);
      } else {
        // 連續假期 & 請一休四整段串接（含前一天 T-1，如週五～週二 或 週三～週日）：全部歸類為連假
        holSet.add(addDays(b[0].ds, -1));
        b.forEach(x => holSet.add(x.ds));
      }
    });
    let keep = arr => arr.filter(d => !d.startsWith(yr + "-"));
    let merge = (arr, set) => [...new Set([...keep(arr), ...set])].sort();
    draft.hol = merge(draft.hol, holSet);
    draft.wknd_hol = merge(draft.wknd_hol, wkndHolSet);
    draft.cny = merge(draft.cny, cnySet);
    renderAdmin();
    alert(`✅ 已匯入 ${yr} 年行事曆（連假含前 1 天、春節含前 2 天）\n請翻月曆確認，再按「儲存並發布」。`);
  } catch {
    alert(`❌ 尚未取得 ${yr} 年政府行事曆，請直接在月曆上點選。`);
    renderAdmin();
  }
}

/* ---- 春節優惠 ---- */
function cnyTab() {
  let r = draft.cny_rules;
  return `<p class="ad-step">客人在「預訂期間」內詢價，春節日期依租期天數打折（以原價計算）</p>
    ${r.periods.map((p, i) => `<div class="box">
      <div class="ad-row"><label>名稱</label><input type="text" data-f="p.label" data-i="${i}" value="${esc(p.label)}" style="flex:1;min-width:180px">
        <button class="btn btn-gray" data-act="delperiod" data-v="${i}">🗑 刪除此方案</button></div>
      <div class="ad-row"><label>預訂期間</label><input type="date" data-f="p.start" data-i="${i}" value="${p.start}">～<input type="date" data-f="p.end" data-i="${i}" value="${p.end}"></div>
      ${p.tiers.map((t, j) => `<div class="ad-row">租滿 <input type="number" class="w-s" min="1" data-f="t.days" data-i="${i}" data-j="${j}" value="${t.min_days || ""}"> 天，打 <input type="number" class="w-s" min="0.1" max="10" step="0.1" data-f="t.zhe" data-i="${i}" data-j="${j}" value="${t.rate ? +(t.rate * 10).toFixed(2) : ""}"> 折
        <button class="btn btn-gray" data-act="deltier" data-v="${i}|${j}">×</button></div>`).join("")}
      <button class="btn btn-gray" data-act="addtier" data-v="${i}">＋ 新增天數級距</button>
    </div>`).join("")}
    <button class="btn" data-act="addperiod">＋ 新增優惠方案</button>
    <div class="box" style="margin-top:12px"><div class="ad-row" style="margin:0"><label>從這天起，開放春節 1～2 日短租</label><input type="date" data-f="shortDate" value="${r.open_short_date || ""}"></div></div>`;
}

/* ---- 車型價格 ---- */
function priceTab() {
  const cols = [[6, "原價"], [3, "平日"], [4, "假日"], [5, "連假"], [7, "3天起"], [8, "7天起"], [9, "月租"]];
  return `<p class="ad-step">直接修改數字（改過的欄位會變黃色）</p><div class="scroll"><table>
    <thead><tr><th class="sticky">車型</th>${cols.map(c => `<th>${c[1]}</th>`).join("")}</tr></thead>
    <tbody>${draft.cars.map((c, i) => `<tr><td class="sticky">${esc(c[1])}<br><small style="font-weight:400;color:#64748b">${esc(c[2])}</small></td>${cols.map(([k]) =>
      `<td><input type="number" min="0" class="num-in" data-f="price" data-i="${i}" data-j="${k}" value="${c[k]}" style="${D.cars[i] && D.cars[i][k] !== c[k] ? "background:#fef08a" : ""}"></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

/* ---- 車牌 ---- */
function fleetTab() {
  const st = draft.addon_stock;
  return `<div class="box"><label>加購品庫存數量（報價頁會依日曆訂單顯示剩餘）</label><div class="ad-row" style="margin:0">${[["seat", "安全座椅"], ["booster", "增高墊"], ["pet", "寵物保潔墊"]].map(([k, n]) => `${n} <input type="number" min="0" class="w-s" data-f="stock" data-j="${k}" value="${st[k]}">`).join("　")}</div></div>
    <p class="ad-step">車牌要和 Google 日曆標題裡寫的一致，空車才算得準</p><div class="sub-grid">${draft.cars.map(c => {
    let code = codeOf(c), plates = draft.fleet[code] || [];
    return `<div class="box" style="margin:0"><label>${esc(c[1])}（${esc(code)}）${plates.length} 台</label>
      <div class="ad-row">${plates.map(p => `<span class="tagchip" style="border-color:#cbd5e1">${esc(p)}<button data-act="delplate" data-v="${esc(code)}|${esc(p)}">×</button></span>`).join("")}</div>
      <form data-code="${esc(code)}" style="display:flex;gap:6px"><input placeholder="新增車牌" autocomplete="off"><button class="btn" style="white-space:nowrap">新增</button></form></div>`;
  }).join("")}</div>`;
}

/* ---- 事件 ---- */
adminPanel.addEventListener("click", ev => {
  let b = ev.target.closest("[data-act]");
  if (!b || !draft) return;
  let act = b.dataset.act, v = b.dataset.v || "", [x, y, z] = v.split("|"), periods = draft.cny_rules.periods;
  if (act === "cancel") return exitAdmin();
  if (act === "save") return saveAdmin();
  if (act === "gov") return importGovCal();
  if (act === "tab") adTab = v;
  if (act === "brush") brush = v;
  if (act === "month") { let d = new Date(calY, calM + Number(v), 1); calY = d.getFullYear(); calM = d.getMonth(); }
  if (act === "day") paint(v);
  if (act === "delrange") { let l = listOf(x); for (let i = l.length - 1; i >= 0; i--) if (l[i] >= y && l[i] <= z) l.splice(i, 1); }
  if (act === "addperiod") periods.push({ label: "", start: "", end: "", tiers: [{ min_days: 3, rate: 0.9 }] });
  if (act === "delperiod" && confirm("確定刪除這個優惠方案？")) periods.splice(Number(v), 1);
  if (act === "addtier") periods[v].tiers.push({ min_days: 0, rate: 0 });
  if (act === "deltier") periods[x].tiers.splice(Number(y), 1);
  if (act === "delplate" && confirm(`確定移除車牌 ${y}？`)) draft.fleet[x] = draft.fleet[x].filter(p => p !== y);
  renderAdmin();
});

adminPanel.addEventListener("input", ev => {
  let el = ev.target, f = el.dataset.f, i = el.dataset.i, j = el.dataset.j;
  if (!f || !draft) return;
  let r = draft.cny_rules;
  if (f === "earlyTime") r.early_close_time = el.value || "17:00";
  else if (f === "shortDate") r.open_short_date = el.value || r.open_short_date;
  else if (f.startsWith("p.")) r.periods[i][f.slice(2)] = el.value;
  else if (f === "t.days") r.periods[i].tiers[j].min_days = Number(el.value);
  else if (f === "stock") draft.addon_stock[j] = Math.max(0, Math.floor(Number(el.value) || 0));
  else if (f === "t.zhe") r.periods[i].tiers[j].rate = +(Number(el.value) / 10).toFixed(3);
  else if (f === "price" && el.value !== "" && Number(el.value) >= 0) {
    draft.cars[i][j] = Number(el.value);
    el.style.background = D.cars[i][j] !== draft.cars[i][j] ? "#fef08a" : "";
  }
  markDirty();
});
// 價格欄位清空後離開，還原成原本的數字
adminPanel.addEventListener("focusout", ev => {
  let el = ev.target;
  if (draft && el.dataset.f === "price" && el.value === "") el.value = draft.cars[el.dataset.i][el.dataset.j];
});

adminPanel.addEventListener("submit", ev => {
  ev.preventDefault();
  let code = ev.target.dataset.code, p = ev.target.querySelector("input").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!p) return;
  let owner = Object.keys(draft.fleet).find(k => draft.fleet[k].includes(p));
  if (owner) return alert(`車牌 ${p} 已經在 ${owner} 裡了`);
  (draft.fleet[code] = draft.fleet[code] || []).push(p);
  renderAdmin();
});

async function saveAdmin() {
  let bad = draft.cny_rules.periods.findIndex(p => !p.label.trim() || /\|/.test(p.label) || !p.start || !p.end || p.start > p.end || !p.tiers.length
    || p.tiers.some(t => !(t.min_days > 0) || !(t.rate > 0 && t.rate <= 1)));
  if (bad >= 0) { adTab = "cny"; renderAdmin(); return alert(`第 ${bad + 1} 個春節優惠方案沒填完整，請檢查名稱、期間（起日不可晚於迄日）、天數與折數（0.1～10）。`); }

  let next = JSON.parse(JSON.stringify(draft));
  ad_save.disabled = true; ad_save.textContent = "儲存中…";
  try {
    let res = await postGas({ action: "savePrice", pwd: adminPwd, priceData: next });
    if (!res.ok || res.saved !== "price") { alert(res.msg || "❌ 沒有儲存成功"); return renderAdmin(); }
    D = next;
    priceVer.textContent = "● 雲端最新價格";
    exitAdmin(true);
    renderPriceTable();
    calc();
    alert("✅ 已儲存並發布！");
  } catch {
    alert("❌ 連線失敗，請檢查網路或 GAS 部署狀態！");
    renderAdmin();
  }
}

function calc() {
  if (!D) return;
  if (sD.value && sD.value !== lastSD) {
    lastSD = sD.value;
    gStart = new Date(sD.value + "T00:00:00");
  }
  let c = D.cars[car.value], isLux = c[0].startsWith("豪華");
  let s = new Date(`${sD.value}T${sT.value}`), e = new Date(`${eD.value}T${eT.value}`), hrs = Math.ceil((e - s) / 36e5);

  if (isNaN(hrs) || hrs <= 0) {
    desc.textContent = "請確認取還時間（還車需晚於取車）"; det.textContent = ""; tot.textContent = "$0";
    cnyBanner.style.display = warnBox.style.display = copyBtn.style.display = "none"; stockMsg.innerHTML = "";
    updateMultiBar();
    return renderGantt();
  }

  let days = Math.ceil(hrs / 24), cnt = { wkdy: 0, wknd: 0, hol: 0, cny: 0 }, cur = new Date(s);
  for (let i = 0; i < days; i++, cur.setDate(cur.getDate() + 1)) cnt[dayType(fmt(cur))]++;

  let hasCny = cnt.cny > 0, inCny = hasCny || dayType(fmt(e)) === "cny", disc = cnyDisc(cnt.cny);   // 春節折扣級距只看「春節天數」，不是整趟租期
  let r = D.cny_rules, now = fmt(new Date()), ac = r?.periods?.find(p => now >= p.start && now <= p.end);
  if (inCny && r && now < r.open_short_date) {
    cnyBanner.textContent = `${ac ? `🎉 目前適用【${ac.label}】：春節租滿3天起享優惠！` : "📢 春節期間目前僅開放 3 天(含)以上預訂，"}（${r.open_short_date.replace(/-/g, "/")} 起開放 1～2 日短租）`;
    cnyBanner.style.display = "block";
  } else cnyBanner.style.display = "none";

  let isMonthly = !hasCny && days === 30 && c[9] > 0;
  let normDays = cnt.wkdy + cnt.wknd;
  let longU = !hasCny && !isMonthly ? (days >= 7 ? c[8] : days >= 3 ? c[7] : 0) : 0;
  let cnyU = Math.round(c[6] * disc.rate);
  let sum = calcCarTotal(c, days, cnt, hasCny, disc);
  let addons = getSelectedAddons(days, isLux, false);

  let warns = [chkHr(sD.value, sT.value, "取車時間"), chkHr(eD.value, eT.value, "還車時間"), ...updateAddonStock(s, e)].filter(Boolean);
  if (inCny && days < 3 && now < (r?.open_short_date || "2027-02-01"))
    warns.push(`春節期間目前僅開放 3 天(含)以上預訂，${(r?.open_short_date || "2027-02-01").replace(/-/g, "/")} 起才開放 1～2 日單租`);

  let plates = D.fleet?.[codeOf(c)] || [], free = freePlates(c, s, e);
  soldOut = calStat === "ok" && isSoldOut(c, s, e);

  stockMsg.innerHTML = calStat !== "ok"
    ? `<div class="warn">${calStat === "fail" ? "❌ 日曆同步失敗，<strong>無法確認空車</strong>，請重新整理或查看日曆" : "⏳ 日曆同步中，尚未確認空車…"}</div>`
    : plates.length ? (soldOut
    ? `<div class="warn">🚫 <strong>庫存已滿</strong>：${c[1]} 共 ${plates.length} 台於此時段皆已出租（含2小時整備緩衝），請更換車型或調整日期！</div>`
    : `<div class="ok">✅ <strong>尚有空車（剩 ${free.length}/${plates.length} 台）</strong>：可排車牌 ${free.join("、")}</div>`) : "";

  hasWarn = warns.length > 0;
  warnBox.innerHTML = hasWarn ? "⚠️ <strong>提醒事項：</strong><br>• " + warns.join("<br>• ") : "";
  warnBox.style.display = hasWarn ? "block" : "none";
  copyBtn.style.display = "inline-block";

  let parts = isMonthly
    ? [`月租優惠方案 30 天($${c[9].toLocaleString()})`]
    : [
        ...(longU && normDays ? [`${days >= 7 ? "7" : "3"}天起優惠${normDays}天($${longU.toLocaleString()})`] : [
          cnt.wkdy && `平日${cnt.wkdy}天($${c[3].toLocaleString()})`,
          cnt.wknd && `假日${cnt.wknd}天($${c[4].toLocaleString()})`
        ]),
        cnt.hol && `連假${cnt.hol}天($${c[5].toLocaleString()})`,
        cnt.cny && `春節${cnt.cny}天($${cnyU.toLocaleString()}${disc.label ? `・${disc.label}` : ""})`
      ].filter(Boolean);

  let dep = getDepositInfo(c, days);
  let addonHtml = addons.length
    ? `<br><strong style="color:#0f766e">➕ 加購項目：${addons.map(x => `${x.name} $${x.cost.toLocaleString()}`).join("、")}</strong>`
    : "";
  let ins = `限駛${c[10] || (isLux ? 300 : 400)}km/日(超額$${c[11] || (isLux ? 10 : 5)}/km)｜附自負額$${isLux ? "5萬" : "3萬"}丙式車體險${isLux ? "（不附安心服務；本國籍提供吉時保、外籍加購 KLOOK 保險）" : ""}`;

  desc.innerHTML = `${c[1]} ｜ 共 ${days} 天 <small style="font-weight:400;color:#64748b">(總計 ${hrs} 小時)</small>`;
  det.innerHTML = `${parts.join(" ＋ ")}${dep.note ? `<br><strong style="color:#b45309">💰 ${dep.note}</strong>` : ""}${addonHtml}<br><span style="color:#475569">${ins}</span>`;
  let addonSum = addons.reduce((n, x) => n + x.cost, 0), grand = sum + addonSum;
  tot.textContent = `$${grand.toLocaleString()}`;
  quote = [
    "【租車報價單】",
    `車型：${c[1]}${soldOut ? FULL_NOTE : ""}`,
    `取車：${sD.value} ${sT.value}`,
    `還車：${eD.value} ${eT.value}`,
    `天數：共 ${days} 天`,
    addons.length && `租金：$${sum.toLocaleString()}`,
    ...addons.map(x => `${x.name}：$${x.cost.toLocaleString()}`),
    `總金額：$${grand.toLocaleString()}`,
    dep.amount > 0 && `押金：$${dep.amount.toLocaleString()}`,
    inCny && r?.notice_text
  ].filter(Boolean).join("\n");
  updateMultiBar();
  renderGantt();
}

function cp() {
  if (hasWarn && !confirm("目前試算時間或天數有違反門市規則的警告，確定仍要複製報價嗎？")) return;
  if (calUnsure()) return;
  navigator.clipboard.writeText(quote).then(() => { let o = copyBtn.textContent; copyBtn.textContent = "已複製！"; setTimeout(() => copyBtn.textContent = o, 1200); });
}

function renderGantt() {
  if (!D?.fleet) return;
  let dates = [...Array(14)].map((_, i) => { let d = new Date(gStart || new Date()); d.setDate(d.getDate() + i); return d; });
  let wd = ["日", "一", "二", "三", "四", "五", "六"], selP = new Set(D.fleet[codeOf(D.cars[car.value])] || []);
  let rS = new Date(`${sD.value}T${sT.value}`), rE = new Date(`${eD.value}T${eT.value}`), hasR = !isNaN(rS) && !isNaN(rE) && rE > rS;

  let h = `<thead><tr><th class="sticky">車牌 / 車型</th>` + dates.map(d => `<th class="${sD.value && eD.value && fmt(d) >= sD.value && fmt(d) <= eD.value ? 'cell-sel' : ''}">${d.getMonth() + 1}/${d.getDate()}<br>(${wd[d.getDay()]})</th>`).join("") + `</tr></thead><tbody>`;
  D.cars.forEach(c => (D.fleet[codeOf(c)] || []).forEach(p => {
    h += `<tr class="${selP.has(p) ? 'hl' : ''}"><td class="sticky">${p}<br><small style="font-weight:400;color:#64748b">${c[1].replace(/^(TOYOTA|LEXUS|BENZ) /i, "")}</small></td>`;
    dates.forEach(d => {
      let ds = fmt(d), dS = new Date(`${ds}T00:00:00`), dE = new Date(`${ds}T23:59:59`);
      let evs = EV.filter(v => v.plate === p && v.s <= dE && v.eb >= dS), inSel = hasR && ds >= sD.value && ds <= eD.value, selC = inSel ? "cell-sel" : "";
      if (calStat !== "ok") return h += `<td class="${selC}">?</td>`;
      if (!evs.length) return h += `<td class="cell-free ${selC}">空</td>`;

      let wS = inSel ? (rS > dS ? rS : dS) : dS, wE = inSel ? (new Date(+rE + BUF) < dE ? new Date(+rE + BUF) : dE) : dE;
      let busy = evs.some(v => v.s < wE && v.eb > wS);
      let tip = evs.map(x => `已出租 (${x.sD} ${x.sT}~${x.eD} ${x.eT}，整備至 ${x.ebD} ${x.ebT})`).join(" / ");
      let lbl = evs.map(x => x.eD === ds ? `${x.eT}還<br><small>(${x.ebT}可)</small>` : x.ebD === ds ? `整備中<br><small>(${x.ebT}可)</small>` : x.sD === ds ? `${x.sT}取` : "已租").join("<br>");
      h += `<td class="${busy ? 'cell-busy' : 'cell-free'} ${selC}" title="${esc(tip)}">${busy ? lbl : `空<br><small>${lbl}</small>`}</td>`;
    });
    h += `</tr>`;
  }));
  ganttTbl.innerHTML = h + `</tbody>`;
}

const shiftGantt = n => { gStart.setDate(gStart.getDate() + n); renderGantt(); };
const resetGantt = () => { gStart = sD.value ? new Date(sD.value + "T00:00:00") : new Date(); renderGantt(); };

fetch("price.json?v=" + Date.now()).then(r => r.json()).then(async base => {
  D = base;
  try {
    let cloud = await (await fetch(gasUrl() + "?action=getPrice")).json();
    if (cloud && Array.isArray(cloud.cars) && cloud.cars.length) {
      D = cloud;
      priceVer.textContent = "● 雲端最新價格";
    }
  } catch {}

  D.cars.forEach(c => { c[1] = c[1].replace(/\bBenz\b/gi, "BENZ"); });
  initAddonBar();
  D.cars.forEach((c, i) => car.add(new Option(c[1], i)));
  renderPriceTable();

  let t = new Date(), n = new Date(t); n.setDate(t.getDate() + 1);
  sD.value = fmt(t); eD.value = fmt(n); calc();

  await syncCalendar();
});

async function syncCalendar() {
  let aliases = { YS5632: "YC5632", ...(D.plate_alias || {}) };
  try {
    let raw = await (await fetch(gasUrl() + "?action=busy&t=" + Date.now())).json();
    let list = Array.isArray(raw) ? raw : (raw.events || raw.data);
    if (!Array.isArray(list)) throw new Error(raw.error || "資料格式錯誤");
    EV = list.map(v => {
      let c = String(v.customer || ""), rawP = String(v.plate || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), plate = aliases[rawP] || rawP;
      if (/取消|驗車|看診|生日/.test(c) || !plate || !v.startYMD || !v.endYMD) return null;
      let sT = fmtT(v.startTime), eT = fmtT(v.endTime), s = new Date(`${v.startYMD}T${sT}:00`), e = new Date(`${v.endYMD}T${eT}:00`);
      if (isNaN(s) || isNaN(e)) return null;
      let eb = new Date(+e + BUF);
      return { plate, c, s, e, eb, addons: v.addons || {}, sD: v.startYMD, sT, eD: v.endYMD, eT, ebD: fmt(eb), ebT: `${pad(eb.getHours())}:${pad(eb.getMinutes())}` };
    }).filter(Boolean);
    calStat = "ok"; lastSync = Date.now();
    syncStat.textContent = `(已同步 ${EV.length} 筆有效排程)`;
  } catch {
    calStat = "fail";
    syncStat.textContent = "(日曆同步失敗，請檢查 GAS 部署與權限)";
  }
  calc();
}

// 分頁放著沒關時，切回來自動更新空車狀況
document.addEventListener("visibilitychange", () => {
  if (D && document.visibilityState === "visible" && Date.now() - lastSync > 60000) syncCalendar();
});
