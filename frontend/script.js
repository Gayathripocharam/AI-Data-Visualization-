// ── Config ──
let API_URL = 'http://127.0.0.1:5000/api';
let lineChart, barChart, pieChart, predictionChart;
let activeFilters = { region: 'All', category: 'All', date_from: '', date_to: '' };

// ── Chart.js Defaults ──
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.color = '#6B7DB3';
Chart.defaults.scale.grid.color = 'rgba(255,255,255,0.04)';
Chart.defaults.scale.border = { display: false };
Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(8,10,22,0.95)';
Chart.defaults.plugins.tooltip.titleColor = '#00F0FF';
Chart.defaults.plugins.tooltip.bodyColor = '#C5CEE8';
Chart.defaults.plugins.tooltip.borderColor = 'rgba(0,240,255,0.2)';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.padding = 12;
Chart.defaults.plugins.tooltip.cornerRadius = 10;
Chart.defaults.plugins.legend.labels.usePointStyle = true;
Chart.defaults.plugins.legend.labels.padding = 20;

// ════════════════════════════════════════
//  BOOTSTRAP
// ════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    loadDashboard();
    initFilters();
    initUpload();
    initNavButtons();
    initSettingsModal();
});

// ════════════════════════════════════════
//  BUILD FILTER QUERY STRING
// ════════════════════════════════════════
function filterParams() {
    const p = new URLSearchParams();
    if (activeFilters.region && activeFilters.region !== 'All') p.set('region', activeFilters.region);
    if (activeFilters.category && activeFilters.category !== 'All') p.set('category', activeFilters.category);
    if (activeFilters.date_from) p.set('date_from', activeFilters.date_from);
    if (activeFilters.date_to)   p.set('date_to',   activeFilters.date_to);
    return p.toString() ? '?' + p.toString() : '';
}

// ════════════════════════════════════════
//  LOAD DASHBOARD
// ════════════════════════════════════════
async function loadDashboard() {
    const q = filterParams();
    try {
        const [kpiRes, trendRes, catRes, regRes, tableRes] = await Promise.all([
            fetch(`${API_URL}/kpi${q}`),
            fetch(`${API_URL}/sales-trend${q}`),
            fetch(`${API_URL}/category-sales${q}`),
            fetch(`${API_URL}/region-sales${q}`),
            fetch(`${API_URL}/table${q ? q + '&' : '?'}limit=${getTableLimit()}`)
        ]);

        if (!kpiRes.ok) throw new Error('Backend unavailable');

        const [kpis, salesTrend, categorySales, regionSales, tableData] = await Promise.all([
            kpiRes.json(), trendRes.json(), catRes.json(), regRes.json(), tableRes.json()
        ]);

        updateKPIs(kpis);
        renderCharts({ sales_trend: salesTrend, category_sales: categorySales, region_sales: regionSales });
        renderTable(tableData);
        loadInsights();
        loadPredictions(getForecastPeriods());

    } catch (err) {
        console.error(err);
        showConnectionError();
    }
}

function getTableLimit() {
    return parseInt(document.getElementById('table-limit')?.value || 100);
}

function getForecastPeriods() {
    return parseInt(document.getElementById('forecast-days')?.value || 30);
}

// ════════════════════════════════════════
//  FILTERS
// ════════════════════════════════════════
async function initFilters() {
    try {
        const res  = await fetch(`${API_URL}/filters`);
        const data = await res.json();

        const regionSel   = document.getElementById('filter-region');
        const categorySel = document.getElementById('filter-category');

        (data.regions || []).forEach(r => {
            regionSel.add(new Option(r, r));
        });
        (data.categories || []).forEach(c => {
            categorySel.add(new Option(c, c));
        });

        if (data.date_min) document.getElementById('filter-date-from').min = data.date_min;
        if (data.date_max) document.getElementById('filter-date-to').max   = data.date_max;

    } catch (e) { console.warn('Filter options unavailable'); }

    document.getElementById('filter-apply').addEventListener('click', applyFilters);
    document.getElementById('filter-reset').addEventListener('click', resetFilters);
    document.getElementById('table-limit')?.addEventListener('change', () => loadDashboard());
    document.getElementById('forecast-days')?.addEventListener('change', () => {
        loadPredictions(getForecastPeriods());
    });
}

function applyFilters() {
    activeFilters.region    = document.getElementById('filter-region').value;
    activeFilters.category  = document.getElementById('filter-category').value;
    activeFilters.date_from = document.getElementById('filter-date-from').value;
    activeFilters.date_to   = document.getElementById('filter-date-to').value;
    renderFilterTags();
    loadDashboard();
}

function resetFilters() {
    activeFilters = { region: 'All', category: 'All', date_from: '', date_to: '' };
    document.getElementById('filter-region').value    = 'All';
    document.getElementById('filter-category').value  = 'All';
    document.getElementById('filter-date-from').value = '';
    document.getElementById('filter-date-to').value   = '';
    document.getElementById('filter-tags').innerHTML  = '';
    loadDashboard();
}

function renderFilterTags() {
    const container = document.getElementById('filter-tags');
    container.innerHTML = '';
    const labels = {
        region:    activeFilters.region !== 'All' ? `Region: ${activeFilters.region}` : null,
        category:  activeFilters.category !== 'All' ? `Category: ${activeFilters.category}` : null,
        date_from: activeFilters.date_from ? `From: ${activeFilters.date_from}` : null,
        date_to:   activeFilters.date_to   ? `To: ${activeFilters.date_to}`     : null,
    };
    Object.entries(labels).forEach(([key, label]) => {
        if (!label) return;
        const tag = document.createElement('span');
        tag.className = 'filter-tag';
        tag.innerHTML = `${label} <button onclick="clearFilter('${key}')">×</button>`;
        container.appendChild(tag);
    });
}

function clearFilter(key) {
    if (key === 'region')    { activeFilters.region = 'All';    document.getElementById('filter-region').value = 'All'; }
    if (key === 'category')  { activeFilters.category = 'All';  document.getElementById('filter-category').value = 'All'; }
    if (key === 'date_from') { activeFilters.date_from = '';    document.getElementById('filter-date-from').value = ''; }
    if (key === 'date_to')   { activeFilters.date_to = '';      document.getElementById('filter-date-to').value = ''; }
    renderFilterTags();
    loadDashboard();
}

// ════════════════════════════════════════
//  KPIs
// ════════════════════════════════════════
function updateKPIs(kpis) {
    if (!kpis || !kpis.total_sales) return;
    animateCounter(document.getElementById('kpi-total-sales'), kpis.total_sales, true);
    animateCounter(document.getElementById('kpi-total-profit'), kpis.total_profit, true);
    animateCounter(document.getElementById('kpi-total-orders'), kpis.total_orders, false);

    const marginEl = document.getElementById('kpi-margin');
    if (marginEl) marginEl.textContent = `${kpis.profit_margin ?? 0}%`;

    const badge = document.getElementById('kpi-growth-badge');
    if (badge && kpis.growth_percent !== undefined) {
        const g   = kpis.growth_percent;
        const cls = g >= 0 ? 'positive' : 'negative';
        const ico = g >= 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
        badge.className = `kpi-trend ${cls}`;
        badge.innerHTML = `<i class="fa-solid ${ico}"></i> ${Math.abs(g)}%`;
    }
}

function animateCounter(el, target, isCurrency) {
    if (!el) return;
    const dur = 900, start = performance.now();
    const tick = (now) => {
        const p = Math.min((now - start) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        const val  = target * ease;
        el.textContent = isCurrency
            ? '$' + val.toLocaleString(undefined, { maximumFractionDigits: 0 })
            : Math.round(val).toLocaleString();
        if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

// ════════════════════════════════════════
//  CHARTS
// ════════════════════════════════════════
function renderCharts({ sales_trend, category_sales, region_sales }) {
    if (lineChart) lineChart.destroy();
    if (barChart)  barChart.destroy();
    if (pieChart)  pieChart.destroy();

    // Line Chart
    const ctxL = document.getElementById('lineChart').getContext('2d');
    const gradL = ctxL.createLinearGradient(0, 0, 0, 340);
    gradL.addColorStop(0, 'rgba(0,240,255,0.30)');
    gradL.addColorStop(1, 'rgba(0,240,255,0.00)');

    lineChart = new Chart(ctxL, {
        type: 'line',
        data: {
            labels: sales_trend.map(d => d.month),
            datasets: [{
                label: 'Revenue ($)', data: sales_trend.map(d => d.sales),
                borderColor: '#00F0FF', backgroundColor: gradL, borderWidth: 2.5,
                tension: 0.45, fill: true,
                pointBackgroundColor: '#00F0FF', pointBorderColor: '#05070F',
                pointBorderWidth: 2, pointRadius: 4, pointHoverRadius: 7
            }]
        },
        options: chartOptions({ currency: true })
    });

    // Bar Chart
    const colors = ['rgba(0,240,255,0.85)', 'rgba(123,47,255,0.85)', 'rgba(0,255,157,0.85)'];
    barChart = new Chart(document.getElementById('barChart').getContext('2d'), {
        type: 'bar',
        data: {
            labels: category_sales.map(d => d.category),
            datasets: [{
                label: 'Sales ($)', data: category_sales.map(d => d.sales),
                backgroundColor: colors, borderRadius: 8, borderSkipped: false
            }]
        },
        options: chartOptions({ currency: true, legend: false })
    });

    // Doughnut
    const regionColors = ['#00F0FF', '#7B2FFF', '#00FF9D', '#FFB800'];
    pieChart = new Chart(document.getElementById('pieChart').getContext('2d'), {
        type: 'doughnut',
        data: {
            labels: region_sales.map(d => d.region),
            datasets: [{
                data: region_sales.map(d => d.sales),
                backgroundColor: regionColors.map(c => c + 'CC'),
                borderColor: regionColors, borderWidth: 1.5, hoverOffset: 8
            }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            cutout: '72%', animation: { duration: 900 },
            plugins: {
                legend: { position: 'right', labels: { color: '#C5CEE8', padding: 16, font: { size: 12 } } },
                tooltip: { callbacks: { label: ctx => ` ${ctx.label}: $${ctx.raw.toLocaleString()}` } }
            }
        }
    });
}

function chartOptions({ currency = true, legend = false } = {}) {
    return {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 900, easing: 'easeInOutQuart' },
        plugins: {
            legend: { display: legend },
            tooltip: { callbacks: { label: ctx => ` $${(ctx.raw || 0).toLocaleString()}` } }
        },
        scales: {
            y: { beginAtZero: false, ticks: { callback: v => '$' + (v / 1000).toFixed(0) + 'k' } },
            x: { grid: { display: false } }
        }
    };
}

// ════════════════════════════════════════
//  INSIGHTS
// ════════════════════════════════════════
async function loadInsights() {
    const container = document.getElementById('insights-container');
    container.innerHTML = `<div class="insight-item loading"><span class="loading-dots">Analyzing data<span>.</span><span>.</span><span>.</span></span></div>`;
    try {
        const q   = filterParams();
        const res = await fetch(`${API_URL}/insights${q}`);
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
            container.innerHTML = data.map(ins => `<div class="insight-item">${ins}</div>`).join('');
        } else {
            container.innerHTML = `<div class="insight-item empty-state"><i class="fa-solid fa-circle-info"></i>No insights for current filters.</div>`;
        }
    } catch {
        container.innerHTML = `<div class="insight-item" style="color:var(--danger)">Backend offline.</div>`;
    }
}

// ════════════════════════════════════════
//  PREDICTION + ML INFO
// ════════════════════════════════════════
async function loadPredictions(periods) {
    if (predictionChart) predictionChart.destroy();
    try {
        const res  = await fetch(`${API_URL}/prediction?days=${periods * 30}`);
        const data = await res.json();
        renderPredictionChart(data);
        // Update ML info strip
        if (data.model_info) {
            const mi = data.model_info;
            document.getElementById('ml-model-type').textContent = mi.type || 'Linear Regression';
            document.getElementById('ml-r2').textContent         = mi.r2_score ?? '—';
            document.getElementById('ml-mae').textContent        = mi.mae ?? '—';
            document.getElementById('ml-trained-on').textContent = mi.trained_on ?? '—';
        }
    } catch (e) { console.error(e); }
}

function renderPredictionChart(data) {
    if (!data?.dates?.length) return;
    if (predictionChart) predictionChart.destroy();

    const ctx = document.getElementById('predictionChart').getContext('2d');
    const gA  = ctx.createLinearGradient(0, 0, 0, 220);
    gA.addColorStop(0, 'rgba(0,240,255,0.15)'); gA.addColorStop(1, 'rgba(0,240,255,0)');
    const gP  = ctx.createLinearGradient(0, 0, 0, 220);
    gP.addColorStop(0, 'rgba(123,47,255,0.15)'); gP.addColorStop(1, 'rgba(123,47,255,0)');

    predictionChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: data.dates,
            datasets: [
                { label: 'Actual', data: data.actual, borderColor: '#00F0FF', backgroundColor: gA,
                  borderWidth: 2.5, tension: 0.45, fill: true, pointRadius: 3, pointHoverRadius: 6,
                  pointBackgroundColor: '#00F0FF', pointBorderColor: '#05070F', pointBorderWidth: 2 },
                { label: 'Predicted', data: data.predicted, borderColor: '#7B2FFF', backgroundColor: gP,
                  borderDash: [6, 4], borderWidth: 2.5, tension: 0.45, fill: true,
                  pointRadius: 3, pointHoverRadius: 6, pointBackgroundColor: '#7B2FFF' }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            animation: { duration: 900 },
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top', labels: { color: '#C5CEE8', font: { size: 12 } } },
                tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: $${(ctx.raw || 0).toLocaleString()}` } }
            },
            scales: {
                y: { ticks: { callback: v => '$' + (v / 1000).toFixed(0) + 'k' } },
                x: { grid: { display: false } }
            }
        }
    });
}

// ════════════════════════════════════════
//  DATA TABLE
// ════════════════════════════════════════
function renderTable(data) {
    const tbody   = document.getElementById('table-body');
    const countEl = document.getElementById('record-count');
    const subtitle = document.getElementById('table-subtitle');

    if (!data || data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="table-loading"><div class="empty-state"><i class="fa-solid fa-table"></i>No records for current filters.</div></td></tr>`;
        return;
    }

    if (countEl) countEl.textContent = `${data.length.toLocaleString()} records`;
    if (subtitle) subtitle.textContent = `Showing ${data.length} records · Filtered by current selection`;

    tbody.innerHTML = data.map(row => {
        const profit     = row.Profit ?? 0;
        const profitCls  = profit >= 0 ? 'profit-positive' : 'profit-negative';
        const profitSign = profit >= 0 ? '+' : '';
        return `<tr>
            <td>${row.Date || '—'}</td>
            <td>${row.Category || '—'}</td>
            <td>${row['Sub-Category'] || '—'}</td>
            <td>${row.Region || '—'}</td>
            <td>$${(row.Sales || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td class="${profitCls}">${profitSign}$${Math.abs(profit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td>${row.Quantity ?? '—'}</td>
        </tr>`;
    }).join('');
}

// ════════════════════════════════════════
//  CSV UPLOAD
// ════════════════════════════════════════
function initUpload() {
    document.getElementById('upload-menu').addEventListener('click', e => {
        e.preventDefault();
        const area = document.getElementById('upload-area');
        area.style.display = area.style.display === 'none' ? 'block' : 'none';
        document.getElementById('upload-menu').classList.toggle('active');
    });

    document.getElementById('upload-btn').addEventListener('click', async () => {
        const fileInput = document.getElementById('csv-file');
        const statusEl  = document.getElementById('upload-status');

        if (!fileInput.files.length) {
            statusEl.innerHTML = `<span class="upload-error">⚠ Please select a CSV file</span>`;
            return;
        }

        const file = fileInput.files[0];
        if (!file.name.toLowerCase().endsWith('.csv')) {
            statusEl.innerHTML = `<span class="upload-error">⚠ Only CSV files are supported</span>`;
            return;
        }

        statusEl.innerHTML = `<span style="color:var(--primary);font-size:12px;"><span class="upload-spinner"></span>Processing...</span>`;

        const formData = new FormData();
        formData.append('file', file);

        try {
            const res  = await fetch(`${API_URL}/upload`, { method: 'POST', body: formData });
            const data = await res.json();

            if (res.ok) {
                statusEl.innerHTML = `<span class="upload-success"><i class="fa-solid fa-check"></i> ${data.rows?.toLocaleString()} rows loaded!</span>`;
                showToast(`<i class="fa-solid fa-check"></i> Dataset uploaded — ${data.rows?.toLocaleString()} records`);
                await initFilters();
                setTimeout(() => loadDashboard(), 400);
            } else {
                statusEl.innerHTML = `<span class="upload-error">✗ ${data.error || 'Upload failed'}</span>`;
            }
        } catch {
            statusEl.innerHTML = `<span class="upload-error">✗ Cannot reach backend</span>`;
        }
    });
}

// ════════════════════════════════════════
//  ERROR STATE
// ════════════════════════════════════════
function showConnectionError() {
    ['kpi-total-sales','kpi-total-profit','kpi-total-orders','kpi-margin'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = 'N/A';
    });
    document.getElementById('table-body').innerHTML =
        `<tr><td colspan="7" class="table-loading" style="color:var(--danger)">⚠ Cannot connect to backend. Start Flask: <code>python app.py</code></td></tr>`;
    document.getElementById('insights-container').innerHTML =
        `<div class="insight-item" style="color:var(--danger)">Backend offline.</div>`;
}

// ════════════════════════════════════════
//  NAV BUTTONS
// ════════════════════════════════════════
function initNavButtons() {
    function closeAllDropdowns() {
        document.querySelectorAll('.dropdown-panel').forEach(p => p.classList.remove('open'));
    }

    document.addEventListener('click', closeAllDropdowns);
    document.querySelectorAll('.dropdown-panel').forEach(p => p.addEventListener('click', e => e.stopPropagation()));

    // Notifications
    const notifBtn   = document.getElementById('notif-btn');
    const notifPanel = document.getElementById('notif-panel');
    notifBtn?.addEventListener('click', e => {
        e.stopPropagation();
        const open = notifPanel.classList.contains('open');
        closeAllDropdowns();
        if (!open) notifPanel.classList.add('open');
    });
    notifPanel?.addEventListener('click', e => e.stopPropagation());

    document.getElementById('notif-clear')?.addEventListener('click', () => {
        document.querySelectorAll('.notif-item.unread').forEach(i => i.classList.remove('unread'));
        document.getElementById('notif-dot').style.display = 'none';
        showToast('<i class="fa-solid fa-check"></i> All notifications marked as read');
    });

    // Settings
    document.getElementById('settings-btn')?.addEventListener('click', openSettings);

    // Profile
    const profileBtn   = document.getElementById('profile-btn');
    const profilePanel = document.getElementById('profile-panel');
    profileBtn?.addEventListener('click', e => {
        e.stopPropagation();
        const open = profilePanel.classList.contains('open');
        closeAllDropdowns();
        if (!open) profilePanel.classList.add('open');
    });
    profilePanel?.addEventListener('click', e => e.stopPropagation());

    document.getElementById('open-settings-from-profile')?.addEventListener('click', e => {
        e.preventDefault(); closeAllDropdowns(); openSettings();
    });

    document.querySelectorAll('.dropdown-item:not(.danger):not(#open-settings-from-profile)').forEach(item => {
        item.addEventListener('click', e => {
            e.preventDefault();
            showToast(`<i class="fa-solid fa-circle-info"></i> "${item.textContent.trim()}" — coming soon`);
        });
    });

    document.querySelector('.dropdown-item.danger')?.addEventListener('click', e => {
        e.preventDefault(); closeAllDropdowns();
        showToast('<i class="fa-solid fa-right-from-bracket"></i> Signed out');
    });

    // Sidebar user popup
    const sidebarBtn   = document.getElementById('sidebar-user-btn');
    const sidebarPopup = document.getElementById('sidebar-user-popup');
    sidebarBtn?.addEventListener('click', e => {
        e.stopPropagation();
        closeAllDropdowns();
        sidebarPopup.classList.toggle('open');
    });
    sidebarPopup?.addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', () => sidebarPopup?.classList.remove('open'));

    document.getElementById('sidebar-open-settings')?.addEventListener('click', e => {
        e.preventDefault(); sidebarPopup?.classList.remove('open'); openSettings();
    });
    ['sidebar-my-profile','sidebar-change-password'].forEach(id => {
        document.getElementById(id)?.addEventListener('click', e => {
            e.preventDefault(); sidebarPopup?.classList.remove('open');
            showToast(`<i class="fa-solid fa-circle-info"></i> "${document.getElementById(id).textContent.trim()}" — coming soon`);
        });
    });
    document.getElementById('sidebar-sign-out')?.addEventListener('click', e => {
        e.preventDefault(); sidebarPopup?.classList.remove('open');
        showToast('<i class="fa-solid fa-right-from-bracket"></i> Signed out');
    });
}

// ════════════════════════════════════════
//  SETTINGS MODAL
// ════════════════════════════════════════
function openSettings() {
    document.getElementById('settings-overlay').classList.add('open');
    document.body.style.overflow = 'hidden';
}
function closeSettings() {
    document.getElementById('settings-overlay').classList.remove('open');
    document.body.style.overflow = '';
}

function initSettingsModal() {
    document.getElementById('settings-close')?.addEventListener('click', closeSettings);
    document.getElementById('settings-overlay')?.addEventListener('click', e => {
        if (e.target === document.getElementById('settings-overlay')) closeSettings();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSettings(); });

    const colorMap = { cyan:'#00F0FF', purple:'#7B2FFF', green:'#00FF9D', amber:'#FFB800', pink:'#FF2D78' };
    document.querySelectorAll('.swatch').forEach(s => {
        s.addEventListener('click', () => {
            document.querySelectorAll('.swatch').forEach(x => x.classList.remove('active'));
            s.classList.add('active');
            document.documentElement.style.setProperty('--primary', colorMap[s.dataset.color] || '#00F0FF');
        });
    });

    document.getElementById('sidebar-width-select')?.addEventListener('change', e => {
        const sb = document.querySelector('.sidebar');
        if (sb) { sb.style.width = e.target.value + 'px'; sb.style.minWidth = e.target.value + 'px'; }
    });

    document.getElementById('toggle-orbs')?.addEventListener('change', e => {
        document.querySelectorAll('.bg-orb').forEach(o => o.style.display = e.target.checked ? 'block' : 'none');
    });

    document.getElementById('default-forecast-select')?.addEventListener('change', e => {
        const el = document.getElementById('forecast-days');
        if (el) { el.value = e.target.value; loadPredictions(parseInt(e.target.value)); }
    });

    document.getElementById('settings-save')?.addEventListener('click', () => {
        const apiInput = document.getElementById('api-url-input')?.value;
        if (apiInput) API_URL = apiInput.replace(/\/$/, '');
        closeSettings();
        showToast('<i class="fa-solid fa-floppy-disk"></i> Settings saved');
    });

    document.getElementById('settings-reset')?.addEventListener('click', () => {
        document.documentElement.style.setProperty('--primary', '#00F0FF');
        document.querySelectorAll('.swatch').forEach(s => s.classList.remove('active'));
        document.querySelector('.swatch[data-color="cyan"]')?.classList.add('active');
        showToast('<i class="fa-solid fa-rotate-left"></i> Settings reset');
    });
}

// ════════════════════════════════════════
//  TOAST
// ════════════════════════════════════════
let toastTimer;
function showToast(msg) {
    let t = document.getElementById('global-toast');
    if (!t) {
        t = document.createElement('div');
        t.id = 'global-toast';
        t.className = 'toast';
        document.body.appendChild(t);
    }
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}
