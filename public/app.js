(function () {
  "use strict";

  const ICONS = {
    Beer: `<svg viewBox="0 0 48 48" fill="none"><path d="M12 14h18v24a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V14Z" stroke="var(--amber-bright)" stroke-width="2"/><path d="M30 18h4a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-4" stroke="var(--amber-bright)" stroke-width="2"/><path d="M12 14c0-2 1.5-4 6-4s6 2 6 4" stroke="var(--amber-bright)" stroke-width="2"/></svg>`,
    Wine: `<svg viewBox="0 0 48 48" fill="none"><path d="M16 6h16l-2 14a6 6 0 0 1-12 0L16 6Z" stroke="var(--amber-bright)" stroke-width="2"/><line x1="24" y1="26" x2="24" y2="38" stroke="var(--amber-bright)" stroke-width="2"/><line x1="16" y1="40" x2="32" y2="40" stroke="var(--amber-bright)" stroke-width="2"/></svg>`,
    Other: `<svg viewBox="0 0 48 48" fill="none"><rect x="16" y="16" width="16" height="24" rx="2" stroke="var(--amber-bright)" stroke-width="2"/><path d="M20 16v-5a4 4 0 0 1 8 0v5" stroke="var(--amber-bright)" stroke-width="2"/></svg>`,
  };
  ICONS.Whisky = ICONS.Other; ICONS.Rum = ICONS.Other; ICONS.Vodka = ICONS.Other;
  const CATEGORY_ORDER = ["Whisky", "Rum", "Vodka", "Beer", "Wine", "Other"];

  const root = document.getElementById('root');

  function todayStr(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function fmtDateLabel(iso){ const d=new Date(iso+'T00:00:00'); return d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); }
  function money(n){ n=Number(n)||0; return '₹'+n.toLocaleString('en-IN',{maximumFractionDigits:0}); }

  // ---------- API helper ----------
  async function api(path, opts = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    const token = localStorage.getItem('cl_token');
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch('/api' + path, Object.assign({}, opts, { headers }));
    if (res.status === 401) { logout(); throw new Error('Session expired'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }
  function logout() {
    localStorage.removeItem('cl_token');
    localStorage.removeItem('cl_role');
    localStorage.removeItem('cl_barId');
    localStorage.removeItem('cl_barName');
    state.role = null; state.barId = null; state.barName = null;
    renderBarGate();
  }

  const state = {
    role: localStorage.getItem('cl_role') || null,
    barId: localStorage.getItem('cl_barId') || null,
    barName: localStorage.getItem('cl_barName') || null,
    brands: [], date: todayStr(), day: null, page: 'p1',
    activeCategory: null, expandedBrand: null, searchTerm: '', summaryOpen: false, pendingDirty: false,
  };

  // ================= AUTH SCREENS =================
  async function renderBarGate() {
    root.innerHTML = `<div class="loading">Loading bars…</div>`;
    let bars = [];
    try { bars = await api('/bars'); } catch (e) { /* server may be starting up */ }
    drawBarGate(bars);
  }

  function drawBarGate(bars, mode = 'list') {
    if (mode === 'create') { drawCreateBar(); return; }
    root.innerHTML = `
      <div class="center-screen">
        <div class="title"><div class="mark">Counter Ledger</div><div class="sub">Sign in to a bar / outlet</div></div>
        <div class="bar-list">
          ${bars.length ? bars.map(b => `
            <div class="bar-item">
              <h3>${b.name}</h3>
              <div class="btns">
                <button class="btn-outline" data-id="${b.id}" data-role="cashier">Cashier login</button>
                <button class="btn-outline" data-id="${b.id}" data-role="admin">Admin login</button>
              </div>
            </div>`).join('') : `<div class="empty-note">No bars yet — create the first one below.</div>`}
        </div>
        <button class="link-btn" id="show-create">+ Create a new bar</button>
      </div>`;
    document.querySelectorAll('.btn-outline').forEach(btn => {
      btn.onclick = () => drawPinPrompt(btn.getAttribute('data-id'), bars.find(x => x.id === btn.getAttribute('data-id')).name, btn.getAttribute('data-role'));
    });
    document.getElementById('show-create').onclick = () => drawCreateBar();
  }

  function drawPinPrompt(barId, barName, role) {
    root.innerHTML = `
      <div class="center-screen">
        <div class="title"><div class="mark">Counter Ledger</div><div class="sub">${role === 'admin' ? 'Admin' : 'Cashier'} sign-in · ${barName}</div></div>
        <form class="card-form" id="pin-form">
          <h3>Enter PIN</h3>
          <input type="password" inputmode="numeric" id="pin-input" placeholder="PIN" autofocus>
          <button class="btn-primary" type="submit">Sign in</button>
          <div class="error-text" id="pin-error"></div>
          <button type="button" class="link-btn" id="back-to-list">← back</button>
        </form>
      </div>`;
    document.getElementById('back-to-list').onclick = () => renderBarGate();
    document.getElementById('pin-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const pin = document.getElementById('pin-input').value;
      const errEl = document.getElementById('pin-error');
      errEl.textContent = '';
      try {
        const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ barId, role, pin }) });
        localStorage.setItem('cl_token', data.token);
        localStorage.setItem('cl_role', data.role);
        localStorage.setItem('cl_barId', barId);
        localStorage.setItem('cl_barName', data.barName);
        state.role = data.role; state.barId = barId; state.barName = data.barName;
        boot();
      } catch (e) { errEl.textContent = e.message; }
    };
  }

  function drawCreateBar() {
    root.innerHTML = `
      <div class="center-screen">
        <div class="title"><div class="mark">Counter Ledger</div><div class="sub">Set up a new bar / outlet</div></div>
        <form class="card-form" id="create-form">
          <h3>New bar</h3>
          <input type="text" id="cb-name" placeholder="Bar / outlet name" required>
          <input type="password" inputmode="numeric" id="cb-admin-pin" placeholder="Admin PIN (4+ digits)" required>
          <input type="password" inputmode="numeric" id="cb-cashier-pin" placeholder="Cashier PIN (4+ digits)" required>
          <button class="btn-primary" type="submit">Create bar</button>
          <div class="error-text" id="cb-error"></div>
          <button type="button" class="link-btn" id="back-to-list2">← back</button>
        </form>
      </div>`;
    document.getElementById('back-to-list2').onclick = () => renderBarGate();
    document.getElementById('create-form').onsubmit = async (ev) => {
      ev.preventDefault();
      const errEl = document.getElementById('cb-error');
      errEl.textContent = '';
      try {
        await api('/bars', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('cb-name').value.trim(),
            adminPin: document.getElementById('cb-admin-pin').value,
            cashierPin: document.getElementById('cb-cashier-pin').value,
          }),
        });
        renderBarGate();
      } catch (e) { errEl.textContent = e.message; }
    };
  }

  // ================= SHARED CHROME =================
  function topbarHtml() {
    const roleLabel = state.role === 'cashier' ? 'Cashier' : 'Admin';
    return `<div class="topbar">
      <div class="mark">Counter Ledger</div>
      <div class="pill-group">
        <div class="role-pill">${state.barName || ''}</div>
        <div class="role-pill">${roleLabel} <button id="logout-btn">sign out</button></div>
      </div>
    </div>`;
  }
  function attachTopbar() {
    const el = document.getElementById('logout-btn');
    if (el) el.onclick = () => logout();
  }

  function catCount(cat) { return state.brands.filter(b => (b.category || 'Other') === cat).length; }
  function soldOf(brandId) { return Number(state.day.entries[brandId]) || 0; }
  function dayTotals() {
    let bottles = 0, amount = 0;
    state.brands.forEach(b => { const s = soldOf(b.id); bottles += s; amount += s * (Number(b.rate) || 0); });
    return { bottles, amount };
  }

  // ================= CASHIER =================
  async function renderCashier() {
    root.innerHTML = `<div id="root-inner">${topbarHtml()}<div class="loading">Loading today's sheet…</div></div>`;
    attachTopbar();
    state.day = await api('/day/' + state.date);
    drawP1();
  }

  function drawP1() {
    const cats = CATEGORY_ORDER.filter(c => catCount(c) > 0);
    const term = state.searchTerm.trim().toLowerCase();
    const matches = term ? state.brands.filter(b => b.name.toLowerCase().includes(term)) : [];
    root.innerHTML = `
      <div id="root-inner">
        ${topbarHtml()}
        <div class="main">
          <div class="date-strip"><span>${fmtDateLabel(state.date)}</span><input type="date" id="date-input" value="${state.date}"></div>
          <div class="search-wrap"><input type="text" id="search-input" placeholder="Search a brand…" value="${state.searchTerm}"></div>
          ${term ? `
            <div class="search-results">
              ${matches.length ? matches.map(b => `
                <div class="search-result-row" data-id="${b.id}" data-cat="${b.category || 'Other'}">
                  <div><div>${b.name} <span style="color:var(--text-dim); font-family:var(--font-mono); font-size:11px;">${b.size}ml</span></div><div class="cat">${b.category || 'Other'}</div></div>
                  <div class="cnt">${soldOf(b.id)} sold</div>
                </div>`).join('') : `<div class="empty-note">No brand matches "${state.searchTerm}"</div>`}
            </div>` : `
            <div class="cat-grid">
              ${cats.length ? cats.map(c => `
                <div class="cat-card" data-cat="${c}">${ICONS[c] || ICONS.Other}<div class="lbl">${c}</div><div class="cnt">${catCount(c)} brands</div></div>`).join('')
                : `<div class="empty-note">No brands set up yet. Ask your admin to add some under "Manage brands".</div>`}
            </div>`}
        </div>
        ${bottomBarHtml()}
      </div>`;
    attachTopbar();
    document.getElementById('date-input').onchange = async (ev) => { state.date = ev.target.value; await renderCashier(); };
    document.getElementById('search-input').oninput = (ev) => { state.searchTerm = ev.target.value; drawP1(); };
    document.querySelectorAll('.cat-card').forEach(c => { c.onclick = () => { state.activeCategory = c.getAttribute('data-cat'); state.expandedBrand = null; state.page = 'p2'; drawP2(); }; });
    document.querySelectorAll('.search-result-row').forEach(r => {
      r.onclick = () => { state.activeCategory = r.getAttribute('data-cat'); state.expandedBrand = r.getAttribute('data-id'); state.pendingDirty = false; state.searchTerm = ''; state.page = 'p2'; drawP2(); };
    });
    wireBottomBar();
  }

  function drawP2() {
    const items = state.brands.filter(b => (b.category || 'Other') === state.activeCategory);
    root.innerHTML = `
      <div id="root-inner">
        ${topbarHtml()}
        <div class="main">
          <div class="p2-head"><button class="back-btn" id="back-btn">←</button><div class="p2-title">${state.activeCategory}</div></div>
          ${items.map(b => brandItemHtml(b)).join('')}
        </div>
        ${bottomBarHtml()}
      </div>`;
    attachTopbar();
    document.getElementById('back-btn').onclick = () => { state.page = 'p1'; drawP1(); };
    wireP2Events();
    wireBottomBar();
  }

  function brandItemHtml(b) {
    const sold = soldOf(b.id);
    if (state.expandedBrand === b.id) {
      return `
        <div class="stepper-card" data-id="${b.id}">
          <div class="nm"><span>${b.name}</span><span class="size">${b.size} ml · ${money(b.rate)}</span></div>
          <div class="stepper-row">
            <button class="step-btn minus" data-act="minus">−</button>
            <div class="step-count">${sold}</div>
            <button class="step-btn plus" data-act="plus">+</button>
          </div>
          <div class="stepper-amt">${sold} sold · ${money(sold * (Number(b.rate) || 0))}</div>
          <button class="submit-btn" id="submit-btn" ${state.pendingDirty ? '' : 'disabled'}>${state.pendingDirty ? 'Submit' : 'Saved'}</button>
        </div>`;
    }
    return `<div class="brand-row" data-id="${b.id}"><div class="nm">${b.name}<span class="size">${b.size}ml</span></div>${sold > 0 ? `<div class="badge">${sold}</div>` : `<div style="color:var(--text-dim); font-size:12px;">tap to log</div>`}</div>`;
  }

  function wireP2Events() {
    document.querySelectorAll('.brand-row').forEach(row => { row.onclick = () => { state.expandedBrand = row.getAttribute('data-id'); state.pendingDirty = false; drawP2(); }; });
    const card = document.querySelector('.stepper-card');
    if (card) {
      const id = card.getAttribute('data-id');
      card.querySelectorAll('.step-btn').forEach(btn => {
        btn.onclick = () => {
          let cur = soldOf(id);
          cur = btn.getAttribute('data-act') === 'plus' ? cur + 1 : Math.max(0, cur - 1);
          state.day.entries[id] = cur;
          state.pendingDirty = true;
          drawP2();
        };
      });
      const submitBtn = document.getElementById('submit-btn');
      if (submitBtn) {
        submitBtn.onclick = async () => {
          submitBtn.disabled = true; submitBtn.textContent = 'Saving…';
          try {
            await api(`/day/${state.date}/entry`, { method: 'POST', body: JSON.stringify({ brandId: id, sold: soldOf(id) }) });
            state.pendingDirty = false;
          } catch (e) { alert('Could not save: ' + e.message); }
          drawP2();
        };
      }
    }
  }

  function bottomBarHtml() {
    const t = dayTotals();
    const c = state.day.collections;
    return `
      <div class="summary-bar">
        <div class="summary-collapsed" id="summary-toggle">
          <div class="tot">${t.bottles} sold today <span class="amt">${money(t.amount)}</span></div>
          <div class="chevron">${state.summaryOpen ? 'hide cash entry ▲' : 'cash entry ▼'}</div>
        </div>
        ${state.summaryOpen ? `
        <div class="summary-expand">
          <div class="collections">
            <div class="f"><label>Cash</label><input type="number" inputmode="decimal" id="col-cash" value="${c.cash || ''}" placeholder="0"></div>
            <div class="f"><label>Food a/c</label><input type="number" inputmode="decimal" id="col-food" value="${c.food || ''}" placeholder="0"></div>
            <div class="f"><label>Other</label><input type="number" inputmode="decimal" id="col-other" value="${c.other || ''}" placeholder="0"></div>
          </div>
          <div class="save-note">Saved automatically when you leave a field</div>
        </div>` : ''}
      </div>`;
  }
  function wireBottomBar() {
    const t = document.getElementById('summary-toggle');
    if (t) t.onclick = () => { state.summaryOpen = !state.summaryOpen; (state.page === 'p1' ? drawP1 : drawP2)(); };
    ['cash', 'food', 'other'].forEach(k => {
      const el = document.getElementById('col-' + k);
      if (el) el.onchange = async (ev) => {
        state.day.collections[k] = ev.target.value;
        try { await api(`/day/${state.date}/collections`, { method: 'POST', body: JSON.stringify(state.day.collections) }); } catch (e) { alert('Could not save: ' + e.message); }
      };
    });
  }

  // ================= ADMIN =================
  let adminTab = 'overview';
  async function renderAdmin() {
    root.innerHTML = `<div id="root-inner">${topbarHtml()}<div class="loading">Pulling the books…</div></div>`;
    attachTopbar();
    await drawAdmin();
  }
  async function drawAdmin() {
    const tabsHtml = `<div class="admin-tabs">
      <button class="admin-tab ${adminTab === 'overview' ? 'active' : ''}" data-tab="overview">Overview</button>
      <button class="admin-tab ${adminTab === 'brands' ? 'active' : ''}" data-tab="brands">Manage brands</button>
    </div>`;

    if (adminTab === 'brands') {
      root.innerHTML = `<div id="root-inner">${topbarHtml()}<div class="main">${tabsHtml}${manageBrandsHtml()}</div></div>`;
      attachTopbar(); wireAdminTabs(); wireManageBrands();
      return;
    }

    const history = await api('/history?limit=60');
    if (!history.length) {
      root.innerHTML = `<div id="root-inner">${topbarHtml()}<div class="main">${tabsHtml}<div class="empty-note">No sheets saved yet. Once the cashier logs a sale, it will show up here.</div></div></div>`;
      attachTopbar(); wireAdminTabs();
      return;
    }
    if (!history.find(h => h.date === state.date)) state.date = history[0].date;
    const day = await api('/day/' + state.date);
    const maxAmt = Math.max(1, ...history.map(r => r.amount));

    let bottles = 0, amount = 0;
    const rows = state.brands.map(b => {
      const sold = Number(day.entries[b.id]) || 0;
      if (sold <= 0) return null;
      const amt = sold * (Number(b.rate) || 0);
      bottles += sold; amount += amt;
      return { name: b.name, size: b.size, sold, amt };
    }).filter(Boolean).sort((a, b) => b.amt - a.amt);

    const c = day.collections || { cash: 0, food: 0, other: 0 };
    const cashTotal = (Number(c.cash) || 0) + (Number(c.food) || 0) + (Number(c.other) || 0);
    const variance = cashTotal - amount;

    root.innerHTML = `
      <div id="root-inner">
        ${topbarHtml()}
        <div class="main">
          ${tabsHtml}
          <div class="date-strip"><span>Viewing</span><input type="date" id="date-input" value="${state.date}"></div>
          <div class="kpi-grid">
            <div class="kpi-card"><div class="lbl">Sales amount</div><div class="val">${money(amount)}</div><div class="sub">${bottles} bottles sold</div></div>
            <div class="kpi-card"><div class="lbl">Cash collected</div><div class="val">${money(cashTotal)}</div><div class="sub">Cash ${money(c.cash)} · Food ${money(c.food)} · Other ${money(c.other)}</div></div>
          </div>
          <div class="kpi-card" style="margin-bottom:16px;">
            <div class="lbl">Variance (collected vs. sold)</div>
            <div class="val" style="color:${variance < 0 ? 'var(--red)' : 'var(--green)'};">${variance >= 0 ? '+' : ''}${money(variance)}</div>
            <div class="sub">Positive means more cash was collected than the computed sales amount</div>
          </div>
          <h2 class="page-title">Brand-wise breakdown</h2>
          ${rows.length ? `<table class="ledger"><thead><tr><th>Brand</th><th>Size</th><th>Sold</th><th>Amount</th></tr></thead><tbody>
            ${rows.map(r => `<tr><td>${r.name}</td><td>${r.size} ml</td><td>${r.sold}</td><td>${money(r.amt)}</td></tr>`).join('')}
          </tbody></table>` : `<div class="empty-note">Nothing recorded for this date.</div>`}
          <h2 class="page-title" style="margin-top:22px;">Last ${history.length} days</h2>
          <div class="history-list">
            ${history.map(r => `<div class="history-row" data-date="${r.date}"><div><div class="d">${fmtDateLabel(r.date)}</div><div class="bar-track"><div class="bar-fill" style="width:${Math.round(r.amount / maxAmt * 100)}%;"></div></div></div><div class="a">${money(r.amount)}</div></div>`).join('')}
          </div>
        </div>
      </div>`;
    attachTopbar(); wireAdminTabs();
    document.getElementById('date-input').onchange = async (ev) => { state.date = ev.target.value; await drawAdmin(); };
    document.querySelectorAll('.history-row').forEach(row => { row.onclick = async () => { state.date = row.getAttribute('data-date'); await drawAdmin(); }; });
  }
  function wireAdminTabs() {
    document.querySelectorAll('.admin-tab').forEach(t => { t.onclick = async () => { adminTab = t.getAttribute('data-tab'); await drawAdmin(); }; });
  }

  function manageBrandsHtml() {
    return `
      <h2 class="page-title">Brands &amp; rates</h2>
      ${state.brands.map(b => `
        <div class="manage-row" data-id="${b.id}">
          <div class="mnm">${b.name}<span class="cat">${b.category || 'Other'} · ${b.size}ml</span></div>
          <input type="number" class="rate-input" data-id="${b.id}" value="${b.rate || 0}">
          <button class="del" data-id="${b.id}">remove</button>
        </div>`).join('')}
      <h2 class="page-title" style="margin-top:20px;">Add a brand</h2>
      <div class="add-brand-form">
        <input type="text" id="nb-name" placeholder="Brand name">
        <input type="text" id="nb-size" placeholder="Size (ml)" value="750">
        <select id="nb-cat">${CATEGORY_ORDER.map(c => `<option value="${c}">${c}</option>`).join('')}</select>
        <input type="number" id="nb-rate" placeholder="Rate ₹">
        <button id="nb-add">+ Add brand</button>
      </div>`;
  }
  function wireManageBrands() {
    document.querySelectorAll('.rate-input').forEach(inp => {
      inp.onchange = async () => {
        try { await api('/brands/' + inp.getAttribute('data-id'), { method: 'PATCH', body: JSON.stringify({ rate: Number(inp.value) || 0 }) }); state.brands = await api('/brands'); }
        catch (e) { alert(e.message); }
      };
    });
    document.querySelectorAll('.del').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Remove this brand from the list?')) return;
        try { await api('/brands/' + btn.getAttribute('data-id'), { method: 'DELETE' }); state.brands = await api('/brands'); await drawAdmin(); }
        catch (e) { alert(e.message); }
      };
    });
    document.getElementById('nb-add').onclick = async () => {
      const name = document.getElementById('nb-name').value.trim();
      if (!name) return;
      try {
        await api('/brands', { method: 'POST', body: JSON.stringify({
          name, size: document.getElementById('nb-size').value || '750',
          category: document.getElementById('nb-cat').value, rate: Number(document.getElementById('nb-rate').value) || 0,
        }) });
        state.brands = await api('/brands');
        await drawAdmin();
      } catch (e) { alert(e.message); }
    };
  }

  // ================= BOOT =================
  async function boot() {
    if (!state.role || !state.barId) { renderBarGate(); return; }
    root.innerHTML = `<div class="loading">Opening the ledger…</div>`;
    try {
      state.brands = await api('/brands');
    } catch (e) { renderBarGate(); return; }
    if (state.role === 'cashier') await renderCashier();
    else await renderAdmin();
  }

  boot();
})();
