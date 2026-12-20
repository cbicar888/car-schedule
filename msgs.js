/* 罐頭訊息專區：中／英文分開，點一下複製；管理密碼驗證後可新增、編輯、刪除，資料存在 Apps Script（所有同事共用） */
(function () {
  'use strict';
  var GAS = 'https://script.google.com/macros/s/AKfycbwNxd1BkqOeH5FQOqA3biPO-Dg7O51-Df9LrjE5Xj4eHd9ZUf8hn2x1srfDAPEaw5xvAg/exec';
  try { var pj = window.CBI_priceGas; if (pj && pj.indexOf('/macros/') > 0) GAS = pj; } catch (e) {}
  var root = document.getElementById('msgRoot');
  var SEP = '------------------------------------------';
  var DEFAULT = { cats: [
    { id: 'c1', name: '桃機取車', items: [
      { id: 'i1', title: 'T1 取車', zh: '抵達台灣後，請左轉前往「2號停車場」。\n途中會經過巴士站。\n請在巴士站等候，我們會與您會面。', en: 'After arriving in Taiwan, please turn left and head towards "CAR PARK 2". \nYou will pass the bus stop on the way. \nPlease wait for us at the bus stop and we will meet you.' },
      { id: 'i2', title: 'T2 取車', zh: '抵達台灣後，請朝著B2美食街前進\n我們會在B2美食街與您碰面簽約取車', en: 'After arriving in Taiwan, please head towards B2 Food Street. \nWe will meet you at B2 Food Street to sign the contract and pick up the car.' }
    ] },
    { id: 'c2', name: '桃機還車', items: [
      { id: 'i3', title: 'T1 還車', zh: '還車地點：\nhttps://maps.app.goo.gl/uTat7KpjE688NY3n9\n\n停車後，請拍下停車位號碼並發送給我們，我們會去找您。', en: 'Return location:\nhttps://maps.app.goo.gl/uTat7KpjE688NY3n9\n\nAfter parking, please take a photo of the parking space number and send it to us. We will find you.' },
      { id: 'i4', title: 'T2 還車', zh: '還車地點：\nhttps://maps.app.goo.gl/CeXcX4BedbceJDvNA\n\n停車後，請拍下停車位號碼並發送給我們，我們會去找您。\n如果找不到停車位，可以停在繳費機前面的臨停區，我們會盡速找到您並且完成還車手續', en: 'Return location:\nhttps://maps.app.goo.gl/CeXcX4BedbceJDvNA\n\nAfter parking, please take a picture of the parking space number and send it to us, and we will find you.\nIf you can\'t find a parking space, you can park in the temporary parking area in front of the payment machine, and we will find you as soon as possible and complete the return procedure.' },
      { id: 'i5', title: '機場加油站', zh: '機場附近的自助加油站：\nhttps://maps.app.goo.gl/gDwt6qsXTqxpJiHP7', en: 'Self-service gas stations near the airport:\nhttps://maps.app.goo.gl/gDwt6qsXTqxpJiHP7' }
    ] },
    { id: 'c3', name: '其他', items: [] }
  ] };
  var ALL = '__all';
  var total = function () { return S.data.cats.reduce(function (n, c) { return n + c.items.length; }, 0); };
  var S = { open: {}, data: null, lang: 'zh', cat: '', q: '', edit: false, pwd: '', dirty: false, status: '' };
  try { var l = localStorage.getItem('cbi_msg_lang'); if (l === 'en' || l === 'zh') S.lang = l; } catch (e) {}

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function valid(d) { return d && Array.isArray(d.cats) && d.cats.every(function (c) { return c && Array.isArray(c.items); }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    S.data = clone(DEFAULT);
    render();
    fetch(GAS + (GAS.indexOf('?') < 0 ? '?' : '&') + 'action=getMsgs&_=' + Date.now())
      .then(function (r) { return r.json(); })
      .then(function (d) { if (valid(d) && d.cats.length && !S.edit) { S.data = d; render(); } })
      .catch(function () { S.status = '（離線，顯示預設內容）'; render(); });
  }

  function cats() { return S.data.cats; }
  function curCat() { var c = cats().filter(function (x) { return x.id === S.cat; })[0]; return c || cats()[0]; }

  function render() {
    if (!S.data) return;
    if (S.cat !== ALL && (!S.cat || !cats().some(function (c) { return c.id === S.cat; }))) S.cat = ALL;
    var h = '<div class="m-head"><h2>💬 罐頭訊息</h2>' +
      '<div class="m-seg" role="tablist"><button data-a="lang" data-v="zh" class="' + (S.lang === 'zh' ? 'on' : '') + '">中文</button><button data-a="lang" data-v="en" class="' + (S.lang === 'en' ? 'on' : '') + '">English</button></div>' +
      '<button class="m-edit" data-a="edit">' + (S.edit ? '✖ 結束編輯' : '✏️ 編輯') + '</button></div>';
    h += '<input class="m-search" type="search" placeholder="搜尋訊息…" value="' + esc(S.q) + '" data-a="q">';
    if (S.edit) h += '<div class="m-note">編輯模式：改完請按右下「💾 儲存」，全部同事都會看到。' + (S.dirty ? ' <b>（有未儲存的變更）</b>' : '') + '</div>';
    var q = S.q.trim().toLowerCase();
    if (!q) {
      h += '<div class="m-cats"><button data-a="cat" data-id="' + ALL + '" class="' + (S.cat === ALL ? 'on' : '') + '">全部 <i>' + total() + '</i></button>' + cats().map(function (c) { return '<button data-a="cat" data-id="' + esc(c.id) + '"' + (S.edit ? ' draggable="true"' : '') + ' class="' + (c.id === S.cat ? 'on' : '') + '">' + esc(c.name) + ' <i>' + c.items.length + '</i></button>'; }).join('') +
        (S.edit ? '<button data-a="addcat" class="add">＋ 分類</button>' : '') + '</div>';
    }
    var list = [];
    if (q) cats().forEach(function (c) { c.items.forEach(function (it) { if ((it.title + it.zh + it.en).toLowerCase().indexOf(q) >= 0) list.push({ c: c, it: it }); }); });
    else if (S.cat === ALL) cats().forEach(function (c) { c.items.forEach(function (it) { list.push({ c: c, it: it }); }); });
    else { var c0 = curCat(); if (c0) c0.items.forEach(function (it) { list.push({ c: c0, it: it }); }); }
    if (S.edit && !q && S.cat !== ALL && curCat()) {
      h += '<div class="m-catbar"><input data-a="catname" value="' + esc(curCat().name) + '"><button data-a="catleft" title="分類往前移">◀</button><button data-a="catright" title="分類往後移">▶</button><button data-a="delcat" class="danger">刪除分類</button></div>';
    }
    h += list.map(function (e) { return S.edit ? editCard(e.it) : card(e.c, e.it, q, S.cat === ALL); }).join('');
    if (!list.length) h += '<div class="m-empty">' + (q ? '找不到符合的訊息' : '這個分類還沒有訊息') + '</div>';
    if (S.edit && !q) h += '<button class="m-add" data-a="additem">＋ 新增訊息</button>';
    if (S.edit) h += '<div class="m-savebar"><button data-a="save" class="m-save">💾 儲存</button></div>';
    if (S.status) h += '<div class="m-foot">' + esc(S.status) + '</div>';
    root.innerHTML = h;
  }
  function card(c, it, q, showCat) {
    var en = S.lang === 'en', txt = en ? it.en : it.zh, other = en ? it.zh : it.en;
    // 沒有標題時，用訊息第一行當作標題
    var first = (txt || other || '').split('\n').filter(function (l) { return l.trim(); })[0] || '';
    var title = (it.title || '').trim() || (first.length > 28 ? first.slice(0, 28) + '…' : first) || '（空白）';
    var open = !!q || !!S.open[it.id];
    return '<details class="m-card" data-id="' + esc(it.id) + '"' + (open ? ' open' : '') + '><summary><span class="m-t">' + esc(title) + '</span>' + ((q || showCat) ? '<em>' + esc(c.name) + '</em>' : '') + '<span class="m-arr"></span></summary>' +
      (txt ? '<pre class="m-text">' + esc(txt) + '</pre><button class="m-copy" data-a="copy" data-id="' + esc(it.id) + '">📋 複製' + (en ? '英文' : '中文') + '</button>'
           : '<div class="m-miss">還沒有' + (en ? '英文' : '中文') + '版' + (other ? '（可切換到另一個語言）' : '') + '</div>') + '</details>';
  }
  function editCard(it) {
    return '<section class="m-card edit" data-id="' + esc(it.id) + '"><div class="m-row"><input data-a="f" data-k="title" placeholder="標題" value="' + esc(it.title) + '">' +
      '<button data-a="up" title="上移">↑</button><button data-a="down" title="下移">↓</button><button data-a="delitem" class="danger">刪除</button></div>' +
      '<label>分類（可改選來移動）</label><select data-a="mv">' + cats().map(function (c) { var f = findItem(it.id); return '<option value="' + esc(c.id) + '"' + (f && f.c === c ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select>' +
      '<label>中文</label><textarea data-a="f" data-k="zh" rows="5">' + esc(it.zh) + '</textarea>' +
      '<label>English</label><textarea data-a="f" data-k="en" rows="5">' + esc(it.en) + '</textarea></section>';
  }
  function findItem(id) { var r = null; cats().forEach(function (c) { c.items.forEach(function (it, i) { if (it.id === id) r = { c: c, it: it, i: i }; }); }); return r; }

  function copyText(t, btn) {
    function ok() { if (!btn) return; var o = btn.textContent; btn.textContent = '✅ 已複製'; btn.classList.add('done'); setTimeout(function () { btn.textContent = o; btn.classList.remove('done'); }, 1400); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fb); else fb();
    function fb() { var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { alert('複製失敗，請手動選取'); } ta.remove(); }
  }

  function enterEdit() {
    if (S.edit) { if (S.dirty && !confirm('有未儲存的變更，確定要離開編輯？')) return; S.edit = false; S.dirty = false; S.pwd = ''; load(); return; }
    askPwd(function (p, done) {
      fetch(GAS, { method: 'POST', body: JSON.stringify({ action: 'checkPwd', pwd: p }) }).then(function (r) { return r.json(); }).then(function (r) {
        if (r && r.ok) { S.pwd = p; S.edit = true; done(''); render(); } else done(r && r.msg ? r.msg : '密碼錯誤');
      }).catch(function () { done('連線失敗，請檢查網路'); });
    });
  }
  // 密碼視窗：預設以 ●●● 隱藏，右側 👁️ 可切換顯示
  function askPwd(submit) {
    var dlg = document.createElement('dialog');
    dlg.style.cssText = 'border:0;border-radius:16px;padding:18px;width:min(92vw,340px);box-shadow:0 10px 40px rgba(0,0,0,.3)';
    dlg.innerHTML = '<form method="dialog" style="margin:0"><div style="font-weight:800;margin-bottom:10px">🔒 管理密碼</div>' +
      '<div style="position:relative"><input type="password" autocomplete="current-password" required style="width:100%;padding:10px 44px 10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;font-size:16px;box-sizing:border-box">' +
      '<button type="button" class="eye" aria-label="顯示或隱藏密碼" style="position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;background:none;font-size:20px;cursor:pointer;padding:6px 8px">👁️</button></div>' +
      '<div class="err" style="color:#b91c1c;font-size:13px;min-height:20px;margin:6px 0"></div>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="cancel" style="border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:700;background:#e2e8f0;cursor:pointer">取消</button>' +
      '<button class="ok" style="border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:700;background:#2563eb;color:#fff;cursor:pointer">進入</button></div></form>';
    root.appendChild(dlg);
    var inp = dlg.querySelector('input'), err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok');
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('.eye').onclick = function (e) { var show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; e.currentTarget.textContent = show ? '🙈' : '👁️'; inp.focus(); };
    dlg.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var p = inp.value.trim(); if (!p) return;
      ok.disabled = true; err.textContent = '驗證中…';
      submit(p, function (msg) { if (msg) { err.textContent = msg; ok.disabled = false; } else dlg.close(); });
    };
    dlg.showModal(); inp.focus();
  }
  function save() {
    var d = clone(S.data);
    d.cats.forEach(function (c) { c.items = c.items.filter(function (it) { return (it.title || it.zh || it.en).trim(); }); });
    fetch(GAS, { method: 'POST', body: JSON.stringify({ action: 'saveMsgs', pwd: S.pwd, msgData: d }) }).then(function (r) { return r.json(); }).then(function (r) {
      if (r && r.ok) { S.data = d; S.dirty = false; S.status = ''; alert('✅ 已儲存'); render(); } else alert('❌ ' + ((r && r.msg) || '儲存失敗（Apps Script 可能還沒更新）'));
    }).catch(function () { alert('❌ 連線失敗'); });
  }

  root.addEventListener('click', function (e) {
    var sm = e.target.closest('details.m-card > summary');
    if (sm) { e.preventDefault(); var d = sm.parentNode, id = d.dataset.id; d.open = !d.open; if (d.open) S.open[id] = 1; else delete S.open[id]; return; }
    var b = e.target.closest('button[data-a]'); if (!b) return;
    var a = b.dataset.a;
    if (a === 'lang') { S.lang = b.dataset.v; try { localStorage.setItem('cbi_msg_lang', S.lang); } catch (x) {} render(); }
    else if (a === 'cat') { S.cat = b.dataset.id; render(); }
    else if (a === 'copy') { var f = findItem(b.dataset.id); if (f) copyText(S.lang === 'en' ? f.it.en : f.it.zh, b); }
    else if (a === 'edit') enterEdit();
    else if (a === 'save') save();
    else if (a === 'addcat') { var n = prompt('分類名稱'); if (n && n.trim()) { var c = { id: uid(), name: n.trim(), items: [] }; cats().push(c); S.cat = c.id; S.dirty = true; render(); } }
    else if (a === 'delcat') { var cc = curCat(); if (cc && confirm('刪除「' + cc.name + '」和裡面 ' + cc.items.length + ' 則訊息？')) { S.data.cats = cats().filter(function (x) { return x !== cc; }); S.dirty = true; render(); } }
    else if (a === 'catleft' || a === 'catright') { var ci = cats().indexOf(curCat()), cj = ci + (a === 'catleft' ? -1 : 1); if (ci >= 0 && cj >= 0 && cj < cats().length) { var ct = cats()[cj]; cats()[cj] = cats()[ci]; cats()[ci] = ct; S.dirty = true; render(); } }
    else if (a === 'additem') { var c2 = S.cat === ALL ? cats()[0] : curCat(); if (c2) { c2.items.push({ id: uid(), title: '', zh: '', en: '' }); S.dirty = true; render(); } }
    else if (a === 'delitem') { var id = b.closest('.m-card').dataset.id, f2 = findItem(id); if (f2 && confirm('刪除「' + (f2.it.title || '未命名') + '」？')) { f2.c.items.splice(f2.i, 1); S.dirty = true; render(); } }
    else if (a === 'up' || a === 'down') { var f3 = findItem(b.closest('.m-card').dataset.id), j = f3.i + (a === 'up' ? -1 : 1); if (f3 && j >= 0 && j < f3.c.items.length) { var t = f3.c.items[j]; f3.c.items[j] = f3.it; f3.c.items[f3.i] = t; S.dirty = true; render(); } }
  });
  root.addEventListener('change', function (e) { if (e.target.dataset.a === 'mv') handle(e.target); });
  root.addEventListener('input', function (e) { handle(e.target); });
  function handle(el) {
    var a = el.dataset.a;
    if (a === 'q') { S.q = el.value; var pos = el.selectionStart; render(); var n = root.querySelector('.m-search'); n.focus(); n.setSelectionRange(pos, pos); }
    else if (a === 'f') { var f = findItem(el.closest('.m-card').dataset.id); if (f) { f.it[el.dataset.k] = el.value; if (!S.dirty) { S.dirty = true; var n2 = root.querySelector('.m-note'); if (n2 && n2.innerHTML.indexOf('未儲存') < 0) n2.innerHTML += ' <b>（有未儲存的變更）</b>'; } } }
    else if (a === 'mv') { var f4 = findItem(el.closest('.m-card').dataset.id), dst = cats().filter(function (c) { return c.id === el.value; })[0]; if (f4 && dst && dst !== f4.c) { f4.c.items.splice(f4.i, 1); dst.items.push(f4.it); S.dirty = true; render(); } }
    else if (a === 'catname') { var c = curCat(); if (c) { c.name = el.value; S.dirty = true; } }
  }
  // 電腦版：編輯模式下可直接拖曳分類標籤調整順序
  var dragId = '';
  root.addEventListener('dragstart', function (e) { var b = e.target.closest('.m-cats button[data-id]'); if (b) { dragId = b.dataset.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch (x) {} } });
  root.addEventListener('dragover', function (e) { if (dragId && e.target.closest('.m-cats button[data-id]')) e.preventDefault(); });
  root.addEventListener('drop', function (e) {
    var t = e.target.closest('.m-cats button[data-id]'); if (!dragId || !t || t.dataset.id === dragId) return;
    e.preventDefault();
    var from = cats().filter(function (c) { return c.id === dragId; })[0], to = cats().filter(function (c) { return c.id === t.dataset.id; })[0];
    cats().splice(cats().indexOf(from), 1); cats().splice(cats().indexOf(to), 0, from);
    dragId = ''; S.dirty = true; render();
  });
  root.addEventListener('dragend', function () { dragId = ''; });
  window.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

  var started = false;
  window.CBI_msg = { show: function () { if (!started) { started = true; load(); } else if (!S.edit) load(); } };
})();
