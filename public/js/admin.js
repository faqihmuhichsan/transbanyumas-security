/**
 * Admin & Super Admin Dashboard Logic
 * Security Trans Banyumas
 * Strictly separates Super Admin vs Admin privileges, fixes user deletion,
 * shows full reporter profiles, photo evidence thumbnails + lightbox, GPS Maps links, and Tindak Lanjut.
 */

// ============================================================
// STATE
// ============================================================
const AdminState = {
    currentUser: null,
    isSuperAdmin: false,
    permissions: null,
    currentPage: 'dashboard',
    users: [],
    filteredUsers: [],
    reports: [],
    filteredReports: [],
    auditLogs: [],
    filteredAuditLogs: [],
    selectedReports: new Set(),
    koridorList: [],
    reportsPage: 1,
    reportsPerPage: 15,
    auditPage: 1,
    auditPerPage: 20,
    confirmCallback: null,
    lightboxPhotos: [],
    lightboxIdx: 0,
    lightboxTitle: '',
    currentDetailReport: null,
};

// ============================================================
// INITIALIZATION
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
    try {
        if (!checkAdminAuth()) return;

        AdminState.currentUser = typeof Auth !== 'undefined' ? Auth.getUser() : API.getUser();
        AdminState.isSuperAdmin = AdminState.currentUser?.role === 'super_admin';

        setCurrentDate();
        setUserInfo();
        applyRoleUI();

        const now = new Date();
        const monthInput = document.getElementById('stats-month');
        if (monthInput) {
            monthInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }

        await Promise.allSettled([loadRolePermissions(), loadKoridorList()]);
        applyRoleUI();

        navigateTo('dashboard');
    } catch (err) {
        console.error('Init error:', err);
        showToast('Gagal memuat dashboard admin', 'error');
    }
});

function checkAdminAuth() {
    if (typeof Auth !== 'undefined' && typeof Auth.checkAuth === 'function') {
        const user = Auth.checkAuth(['admin', 'super_admin']);
        return !!user;
    }
    const token = localStorage.getItem('tb_token') || localStorage.getItem('token');
    if (!token) {
        window.location.href = 'index.html';
        return false;
    }
    return true;
}

function setCurrentDate() {
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    const dateStr = now.toLocaleDateString('id-ID', options);
    const el = document.getElementById('current-date');
    if (el) el.textContent = dateStr;
    const welcomeDate = document.getElementById('welcome-date');
    if (welcomeDate) welcomeDate.textContent = dateStr;
}

function setUserInfo() {
    const user = AdminState.currentUser;
    if (!user) return;
    const displayName = user.nama_lengkap || user.nama || user.username || 'Admin';
    const initial = displayName.charAt(0).toUpperCase();
    const roleName = user.role === 'super_admin' ? 'Super Admin' : 'Admin Operasional';

    const setTxt = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
    };
    setTxt('sidebar-avatar', initial);
    setTxt('topbar-avatar', initial);
    setTxt('sidebar-username', displayName);
    setTxt('sidebar-role', roleName);
    setTxt('welcome-name', displayName);
}

/**
 * Differentiates Super Admin vs Admin capabilities across the entire UI
 */
function applyRoleUI() {
    const isSA = AdminState.isSuperAdmin;
    const perms = AdminState.permissions || {};

    // Hide/show Super Admin exclusive elements
    document.querySelectorAll('[data-super-only="true"]').forEach(el => {
        el.classList.toggle('hidden', !isSA);
    });

    // Update role badges & welcome banner color
    const sbBanner = document.getElementById('sidebar-access-banner');
    const sbBadge = document.getElementById('sidebar-role-badge');
    const sbDesc = document.getElementById('sidebar-role-desc');
    const topPill = document.getElementById('topbar-role-pill');
    const welcomeBanner = document.getElementById('welcome-banner');
    const welcomeTag = document.getElementById('welcome-role-tag');
    const panelSub = document.getElementById('sidebar-panel-subtitle');

    if (isSA) {
        if (panelSub) panelSub.textContent = 'Super Admin Console';
        if (sbBanner) sbBanner.className = 'rounded-xl p-2.5 bg-purple-950/80 border border-purple-700/70 text-xs';
        if (sbBadge) { sbBadge.textContent = '👑 SUPER ADMIN'; sbBadge.className = 'font-extrabold text-purple-200 flex items-center gap-1.5'; }
        if (sbDesc) sbDesc.textContent = 'Akses penuh: Kelola User/Role, Audit Log, Rekap & Sistem.';
        if (topPill) {
            topPill.textContent = '👑 Super Admin';
            topPill.className = 'hidden md:inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold border bg-purple-50 text-purple-800 border-purple-200';
        }
        if (welcomeTag) welcomeTag.textContent = '👑 SUPER ADMIN • KONTROL PENUH SISTEM';
        if (welcomeBanner) welcomeBanner.className = 'bg-gradient-to-r from-[#2E1065] via-[#4C1D95] to-blue-800 rounded-2xl p-6 text-white mb-6 shadow-md';
    } else {
        if (panelSub) panelSub.textContent = 'Admin Operasional';
        if (sbBanner) sbBanner.className = 'rounded-xl p-2.5 bg-teal-950/80 border border-teal-700/70 text-xs';
        if (sbBadge) { sbBadge.textContent = '🛡️ ADMIN OPERASIONAL'; sbBadge.className = 'font-extrabold text-teal-200 flex items-center gap-1.5'; }
        if (sbDesc) sbDesc.textContent = 'Monitoring laporan, bukti foto, GPS & daftar security.';
        if (topPill) {
            topPill.textContent = '🛡️ Admin Operasional';
            topPill.className = 'hidden md:inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold border bg-teal-50 text-teal-800 border-teal-200';
        }
        if (welcomeTag) welcomeTag.textContent = '🛡️ ADMIN OPERASIONAL • MONITORING LAPANGAN';
        if (welcomeBanner) welcomeBanner.className = 'bg-gradient-to-r from-[#0F294A] via-teal-800 to-teal-700 rounded-2xl p-6 text-white mb-6 shadow-md';
    }

    // Users page labels
    const navUsersLabel = document.getElementById('nav-users-label');
    const navUsersIcon = document.getElementById('nav-users-icon');
    const usersHeading = document.getElementById('users-page-heading');
    const usersSub = document.getElementById('users-page-sub');
    const adminNotice = document.getElementById('admin-users-notice');
    const usersActionTh = document.getElementById('users-action-th');

    if (isSA) {
        if (navUsersIcon) navUsersIcon.textContent = '👥';
        if (navUsersLabel) navUsersLabel.textContent = 'Kelola User & Role';
        if (usersHeading) usersHeading.textContent = 'Kelola User & Role';
        if (usersSub) usersSub.textContent = 'Tambah, edit, reset password, nonaktifkan, atau hapus akun permanen';
        if (adminNotice) adminNotice.classList.add('hidden');
        if (usersActionTh) usersActionTh.textContent = 'Aksi';
    } else {
        if (navUsersIcon) navUsersIcon.textContent = '👮';
        if (navUsersLabel) navUsersLabel.textContent = 'Data Security (Read-Only)';
        if (usersHeading) usersHeading.textContent = 'Data Petugas Security';
        if (usersSub) usersSub.textContent = 'Daftar anggota security lapangan & kontak WhatsApp (hanya baca)';
        if (adminNotice) adminNotice.classList.remove('hidden');
        if (usersActionTh) usersActionTh.textContent = 'Kontak WA';
    }

    // Export CSV visibility for admin depending on Super Admin's role matrix setting
    const exportBtn = document.getElementById('btn-export-csv');
    if (exportBtn && !isSA && perms.admin && perms.admin.export_reports === false) {
        exportBtn.classList.add('hidden');
    } else if (exportBtn) {
        exportBtn.classList.remove('hidden');
    }
}

// ============================================================
// NAVIGATION
// ============================================================
function navigateTo(page) {
    // Hard guard: prevent Admin from entering Super Admin-only pages
    const superAdminOnlyPages = ['roles', 'audit', 'settings'];
    if (superAdminOnlyPages.includes(page) && !AdminState.isSuperAdmin) {
        showToast('Akses ditolak: Menu tersebut khusus Super Admin!', 'warning');
        page = 'dashboard';
    }

    AdminState.currentPage = page;

    document.querySelectorAll('.page-content').forEach(el => el.classList.add('hidden'));
    const loadingState = document.getElementById('loading-state');
    if (loadingState) loadingState.classList.add('hidden');

    const pageEl = document.getElementById(`page-${page}`);
    if (pageEl) {
        pageEl.classList.remove('hidden');
        pageEl.classList.remove('fade-in');
        void pageEl.offsetWidth;
        pageEl.classList.add('fade-in');
    }

    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.classList.remove('bg-sidebar-active', 'text-white');
        btn.classList.add('text-slate-300');
    });
    const activeBtn = document.querySelector(`[data-nav="${page}"]`);
    if (activeBtn) {
        activeBtn.classList.add('bg-sidebar-active', 'text-white');
        activeBtn.classList.remove('text-slate-300');
    }

    const titles = {
        dashboard: AdminState.isSuperAdmin ? 'Dashboard Super Admin' : 'Dashboard Admin Operasional',
        users: AdminState.isSuperAdmin ? 'Kelola User & Role' : 'Data Petugas Security',
        roles: 'Matriks Hak Akses Role',
        reports: 'Semua Laporan & Bukti Patroli',
        stats: 'Statistik & Rekap Bulanan',
        audit: 'Audit Log Sistem',
        settings: 'Pengaturan & Backup',
    };
    const titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = titles[page] || 'Dashboard';

    closeSidebarMobile();
    loadPageData(page);
}

function loadPageData(page) {
    switch (page) {
        case 'dashboard': loadDashboard(); break;
        case 'users': loadUsers(); break;
        case 'roles': loadRolePermissionsUI(); break;
        case 'reports': loadReports(); break;
        case 'stats': loadStats(); break;
        case 'audit': loadAuditLogs(); break;
        case 'settings': loadSettings(); break;
    }
}

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('-translate-x-full');
    document.getElementById('sidebar-overlay').classList.toggle('hidden');
}

function closeSidebarMobile() {
    if (window.innerWidth < 1024) {
        document.getElementById('sidebar').classList.add('-translate-x-full');
        document.getElementById('sidebar-overlay').classList.add('hidden');
    }
}

// ============================================================
// TOAST & CONFIRM DIALOG
// ============================================================
function showToast(message, type = 'info', duration = 3200) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors = {
        success: 'bg-emerald-600',
        ok: 'bg-emerald-600',
        error: 'bg-red-600',
        err: 'bg-red-600',
        warning: 'bg-amber-600',
        warn: 'bg-amber-600',
        info: 'bg-blue-600',
    };
    const icons = {
        success: '✅', ok: '✅', error: '❌', err: '❌', warning: '⚠️', warn: '⚠️', info: 'ℹ️',
    };

    const toast = document.createElement('div');
    toast.className = `${colors[type] || colors.info} text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 toast-enter`;
    toast.innerHTML = `
        <span class="text-lg">${icons[type] || icons.info}</span>
        <p class="text-sm font-semibold flex-1">${escapeHtml(message)}</p>
        <button onclick="this.parentElement.remove()" class="text-white/80 hover:text-white font-bold">✕</button>
    `;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.remove('toast-enter');
        toast.classList.add('toast-exit');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

function showConfirmDialog(title, message, btnText = 'Hapus', btnClass = 'bg-red-600 hover:bg-red-700') {
    return new Promise((resolve) => {
        const modal = document.getElementById('modal-confirm');
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        const btn = document.getElementById('confirm-btn');
        btn.textContent = btnText;
        btn.className = `flex-1 px-4 py-2.5 ${btnClass} text-white rounded-xl text-sm font-bold transition-colors`;
        AdminState.confirmCallback = resolve;
        modal?.classList.remove('hidden');
    });
}

function closeConfirmDialog(result) {
    document.getElementById('modal-confirm')?.classList.add('hidden');
    if (AdminState.confirmCallback) {
        AdminState.confirmCallback(result);
        AdminState.confirmCallback = null;
    }
}

// ============================================================
// API HELPER
// ============================================================
async function apiCall(method, url, data = null) {
    if (typeof API !== 'undefined') {
        switch (method.toUpperCase()) {
            case 'GET': return await API.get(url, data);
            case 'POST': return await API.post(url, data);
            case 'PUT': return await API.put(url, data);
            case 'DELETE': return await API.delete(url);
            default: return await API.get(url, data);
        }
    }
    throw new Error('API client tidak tersedia.');
}

// ============================================================
// KORIDOR & PERMISSIONS
// ============================================================
async function loadKoridorList() {
    const defaultKoridors = [
        'Koridor I (Pasar Pon - Terminal Ajibarang)',
        'Koridor II (Terminal Notog - Terminal Baturaden Bawah)',
        'Koridor III A (Terminal Bulupitu - Terminal Kebondalem)',
        'Koridor III B (Terminal Bulupitu - Terminal Kebondalem)',
        'Koridor IV (Terminal Bulupitu - Terminal Kejawar RSUD)',
        'Kantor Pusat (Pool Bus & Fasilitas)',
    ];
    try {
        const result = await apiCall('GET', '/api/settings/koridor');
        AdminState.koridorList = (result && Array.isArray(result.data) && result.data.length > 0)
            ? result.data
            : defaultKoridors;
    } catch {
        AdminState.koridorList = defaultKoridors;
    }
    populateKoridorDropdowns();
}

function populateKoridorDropdowns() {
    const selectors = ['report-koridor-filter', 'user-koridor'];
    selectors.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const firstOption = el.options && el.options.length > 0 ? el.options[0].cloneNode(true) : null;
        el.innerHTML = '';
        if (firstOption) el.appendChild(firstOption);
        AdminState.koridorList.forEach(k => {
            const name = typeof k === 'string' ? k : (k.nama || k);
            const opt = document.createElement('option');
            // For report filter, strip route parentheses so partial match works cleanly
            opt.value = id === 'report-koridor-filter' ? name.split(' (')[0] : name;
            opt.textContent = name;
            el.appendChild(opt);
        });
    });
}

async function loadRolePermissions() {
    try {
        const res = await apiCall('GET', '/api/settings/permissions');
        if (res && res.data) {
            AdminState.permissions = res.data;
        }
    } catch {
        AdminState.permissions = null;
    }
}

function loadRolePermissionsUI() {
    if (!AdminState.isSuperAdmin) return;
    const tbody = document.getElementById('role-permissions-body');
    if (!tbody) return;

    const perms = AdminState.permissions || {
        super_admin: { manage_users: true, manage_roles: true, view_all_reports: true, verify_reports: true, delete_reports: true, export_reports: true, view_audit_log: true, manage_settings: true, backup_database: true },
        admin: { manage_users: false, manage_roles: false, view_all_reports: true, verify_reports: true, delete_reports: false, export_reports: true, view_audit_log: false, manage_settings: false, backup_database: false },
        security: { manage_users: false, manage_roles: false, view_all_reports: false, verify_reports: false, delete_reports: false, export_reports: true, view_audit_log: false, manage_settings: false, backup_database: false, submit_patrol: true },
    };

    const rows = [
        { key: 'manage_users', label: 'Kelola User (Tambah / Edit / Reset Password / Hapus Akun)', locked: true, desc: 'Eksklusif Super Admin' },
        { key: 'manage_roles', label: 'Atur Matriks Hak Akses Role', locked: true, desc: 'Eksklusif Super Admin' },
        { key: 'view_audit_log', label: 'Lihat Audit Log Keamanan Sistem', locked: true, desc: 'Eksklusif Super Admin' },
        { key: 'manage_settings', label: 'Kelola Pengaturan Koridor & Sistem', locked: true, desc: 'Eksklusif Super Admin' },
        { key: 'backup_database', label: 'Download Backup Database SQLite', locked: true, desc: 'Eksklusif Super Admin' },
        { key: 'view_all_reports', label: 'Lihat Semua Laporan, Foto Bukti & GPS Koridor', locked: false, editableAdmin: true },
        { key: 'verify_reports', label: 'Verifikasi & Tindak Lanjut Temuan Lapangan', locked: false, editableAdmin: true },
        { key: 'export_reports', label: 'Export Rekap Laporan CSV / Cetak PDF', locked: false, editableAdmin: true, editableSecurity: true },
        { key: 'delete_reports', label: 'Hapus Permanen Laporan Patroli', locked: false, editableAdmin: true },
        { key: 'submit_patrol', label: 'Kirim Laporan Patroli Lapangan + Foto + GPS', locked: false, editableSecurity: true },
    ];

    tbody.innerHTML = rows.map(r => {
        const saVal = !!perms.super_admin?.[r.key];
        const admVal = !!perms.admin?.[r.key];
        const secVal = !!perms.security?.[r.key];

        return `
            <tr class="hover:bg-slate-50">
                <td class="px-5 py-3.5">
                    <p class="text-sm font-bold text-slate-900">${r.label}</p>
                    ${r.desc ? `<p class="text-[11px] text-purple-600 font-semibold">${r.desc}</p>` : ''}
                </td>
                <td class="px-5 py-3.5 text-center">
                    <span class="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-xs font-bold ${saVal ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-400'}">
                        ${saVal ? '✅ Penuh' : '—'}
                    </span>
                </td>
                <td class="px-5 py-3.5 text-center">
                    ${r.locked
                        ? '<span class="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-red-600">🔒 Dilarang</span>'
                        : `<input type="checkbox" data-role="admin" data-perm="${r.key}" ${admVal ? 'checked' : ''} ${r.editableAdmin ? '' : 'disabled'} class="w-4 h-4 accent-teal-600 cursor-pointer">`
                    }
                </td>
                <td class="px-5 py-3.5 text-center">
                    ${r.locked || !r.editableSecurity
                        ? '<span class="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-400">—</span>'
                        : `<input type="checkbox" data-role="security" data-perm="${r.key}" ${secVal ? 'checked' : ''} class="w-4 h-4 accent-blue-600 cursor-pointer">`
                    }
                </td>
            </tr>
        `;
    }).join('');
}

async function saveRolePermissions() {
    if (!AdminState.isSuperAdmin) return;
    const perms = JSON.parse(JSON.stringify(AdminState.permissions || { admin: {}, security: {}, super_admin: {} }));
    document.querySelectorAll('#role-permissions-body input[type="checkbox"]').forEach(cb => {
        const role = cb.dataset.role;
        const perm = cb.dataset.perm;
        if (!perms[role]) perms[role] = {};
        perms[role][perm] = cb.checked;
    });

    try {
        const res = await apiCall('PUT', '/api/settings/permissions', { permissions: perms });
        AdminState.permissions = res.data || perms;
        showToast('Matriks hak akses role berhasil disimpan!', 'success');
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan hak akses', 'error');
    }
}

// ============================================================
// HELPERS FOR REPORT FIELDS (Handles snake_case SQLite + camelCase cleanly)
// ============================================================
function getReportReporter(r) {
    return r.nama_lengkap || r.petugas_nama || r.petugas || r.user?.nama_lengkap || r.user?.nama || r.username || '-';
}

function getReportPhotos(r) {
    const resolve = (u) => (typeof API !== 'undefined' && API.resolveMediaUrl) ? API.resolveMediaUrl(u) : u;
    if (Array.isArray(r.fotos) && r.fotos.length > 0) {
        return r.fotos.map(f => resolve(typeof f === 'string' ? f : (f.file_path || f.url))).filter(Boolean);
    }
    if (r.foto) return [resolve(r.foto)];
    if (r.image) return [resolve(r.image)];
    return [];
}

function getReportTime(r) {
    return r.waktu_patroli || r.created_at || r.tanggal || r.createdAt;
}

function renderPhotosThumbCell(r) {
    const photos = getReportPhotos(r);
    if (!photos.length) {
        return '<span class="text-xs text-slate-400">Tidak ada foto</span>';
    }
    const rId = r.id || r._id;
    const thumbs = photos.slice(0, 2).map((src, i) => `
        <img src="${src}" onclick="event.stopPropagation(); openAdminLightboxByReport('${rId}', ${i})"
             class="w-10 h-10 object-cover rounded-lg border border-slate-200 cursor-pointer hover:scale-105 transition shadow-sm"
             title="Klik perbesar foto ${i + 1}">
    `).join('');
    const extra = photos.length > 2 ? `<span class="text-[11px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">+${photos.length - 2}</span>` : '';
    return `
        <div class="flex items-center gap-1.5">
            ${thumbs}
            ${extra}
            <span class="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">📷 ${photos.length}</span>
        </div>
    `;
}

function renderGpsCell(r) {
    if (r.gps_dilewati) {
        return '<span class="text-[11px] font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded-full whitespace-nowrap">⏭️ Dilewati</span>';
    }
    if (r.gps_lat && Number(r.gps_lat) !== 0 && r.gps_lng && Number(r.gps_lng) !== 0) {
        const lat = Number(r.gps_lat).toFixed(5);
        const lng = Number(r.gps_lng).toFixed(5);
        const mapsUrl = `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}`;
        return `
            <a href="${mapsUrl}" target="_blank" onclick="event.stopPropagation()"
               class="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full whitespace-nowrap transition"
               title="Koordinat: ${lat}, ${lng}">
                🗺️ Maps
            </a>
        `;
    }
    return '<span class="text-xs text-slate-400">-</span>';
}

// ============================================================
// DASHBOARD
// ============================================================
async function loadDashboard() {
    try {
        const [statsResult, usersResult] = await Promise.allSettled([
            apiCall('GET', '/api/laporan/stats/today'),
            apiCall('GET', '/api/users'),
        ]);

        if (statsResult.status === 'fulfilled' && statsResult.value) {
            const stats = statsResult.value.data || statsResult.value;
            document.getElementById('stat-laporan-today').textContent = stats.totalLaporan ?? stats.total_hari_ini ?? stats.total ?? 0;
            document.getElementById('stat-temuan-today').textContent = stats.temuan ?? 0;
            document.getElementById('stat-security-aktif').textContent = stats.securityAktif ?? stats.aktif ?? 0;
        }

        if (usersResult.status === 'fulfilled' && usersResult.value) {
            const users = usersResult.value.data || [];
            AdminState.users = users;
            const securityCount = users.filter(u => u.role === 'security').length;
            document.getElementById('stat-total-security').textContent = securityCount;
            populatePetugasFilter();
            if (AdminState.isSuperAdmin) populateAuditUserFilter();
        }

        await loadRecentReports();
    } catch (err) {
        console.error('Dashboard load error:', err);
        showToast('Gagal memuat data dashboard', 'error');
    }
}

async function loadRecentReports() {
    const tbody = document.getElementById('recent-reports-body');
    if (!tbody) return;

    try {
        const result = await apiCall('GET', '/api/laporan', { limit: 15 });
        const reports = result?.data || [];
        AdminState.reports = reports;

        if (!reports.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">Belum ada laporan patroli hari ini</td></tr>';
            return;
        }

        tbody.innerHTML = reports.slice(0, 10).map(r => {
            const id = r.id || r._id;
            const reporter = getReportReporter(r);
            return `
                <tr class="border-t border-slate-100 hover:bg-slate-50 transition-colors cursor-pointer" onclick="showReportDetail('${id}')">
                    <td class="px-4 py-3 text-xs font-medium text-slate-600 whitespace-nowrap">${formatDateTime(getReportTime(r))}</td>
                    <td class="px-4 py-3">
                        <p class="text-sm font-bold text-slate-900">${escapeHtml(reporter)}</p>
                        <p class="text-[11px] text-slate-500">@${escapeHtml(r.username || r.petugas_username || '-')}</p>
                    </td>
                    <td class="px-4 py-3">
                        <p class="text-sm font-semibold text-slate-800">${escapeHtml(r.koridor || '-')}</p>
                        <p class="text-xs text-slate-500 truncate max-w-[180px]">📍 ${escapeHtml(r.titik || '-')}</p>
                    </td>
                    <td class="px-4 py-3">${renderPhotosThumbCell(r)}</td>
                    <td class="px-4 py-3">${renderGpsCell(r)}</td>
                    <td class="px-4 py-3">
                        <span class="px-2.5 py-1 rounded-full text-xs font-bold ${r.status === 'aman' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                            ${r.status === 'aman' ? '✅ Aman' : '⚠️ Temuan'}
                        </span>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (err) {
        tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-8 text-center text-red-500">Gagal memuat laporan</td></tr>';
    }
}

// ============================================================
// USER MANAGEMENT
// ============================================================
async function loadUsers() {
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Memuat data user...</td></tr>';

    try {
        const result = await apiCall('GET', '/api/users', { limit: 200 });
        AdminState.users = Array.isArray(result?.data) ? result.data : [];

        // If role is Admin (not Super Admin), ensure strictly only security accounts shown
        if (!AdminState.isSuperAdmin) {
            AdminState.users = AdminState.users.filter(u => u.role === 'security');
        }

        updateUsersSummary();
        filterUsers();
        populatePetugasFilter();
    } catch (err) {
        console.error('Load users error:', err);
        tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-red-500">Gagal memuat data user</td></tr>';
        showToast(err.message || 'Gagal memuat data user', 'error');
    }
}

function updateUsersSummary() {
    const users = AdminState.users;
    const setCnt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setCnt('count-all-users', users.length);
    setCnt('count-superadmin', users.filter(u => u.role === 'super_admin').length);
    setCnt('count-admin', users.filter(u => u.role === 'admin').length);
    setCnt('count-security', users.filter(u => u.role === 'security').length);
}

function filterUsers() {
    const searchTerm = (document.getElementById('user-search')?.value || '').toLowerCase();
    const roleFilter = AdminState.isSuperAdmin ? (document.getElementById('user-role-filter')?.value || '') : '';

    AdminState.filteredUsers = AdminState.users.filter(u => {
        const nama = (u.nama_lengkap || u.nama || '').toLowerCase();
        const matchSearch = !searchTerm || (u.username || '').toLowerCase().includes(searchTerm) || nama.includes(searchTerm);
        const matchRole = !roleFilter || u.role === roleFilter;
        return matchSearch && matchRole;
    });

    renderUsersTable();
}

function renderUsersTable() {
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    if (AdminState.filteredUsers.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Tidak ada user ditemukan</td></tr>';
        return;
    }

    const myId = AdminState.currentUser?.id;

    tbody.innerHTML = AdminState.filteredUsers.map((u, i) => {
        const isActive = u.is_active !== 0 && u.isActive !== false && u.status !== 'nonaktif';
        const roleLabels = { super_admin: '👑 Super Admin', admin: '🛡️ Admin', security: '👮 Security' };
        const roleColors = {
            super_admin: 'bg-purple-100 text-purple-800',
            admin: 'bg-teal-100 text-teal-800',
            security: 'bg-blue-100 text-blue-800',
        };
        const nama = u.nama_lengkap || u.nama || '-';
        const noHp = u.no_hp || u.noHp || '';
        const koridor = u.koridor_default || u.koridor || '-';
        const uid = u.id || u._id;
        const isSelf = myId && String(uid) === String(myId);

        let actionCellHtml = '';
        if (AdminState.isSuperAdmin) {
            actionCellHtml = `
                <div class="flex items-center justify-center gap-1">
                    <button onclick='editUser(${JSON.stringify(u).replace(/'/g, "&#39;")})' class="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors" title="Edit User / Role">
                        ✏️
                    </button>
                    <button onclick="openResetPasswordModal('${uid}', '${escapeHtml(nama)}')" class="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600 transition-colors" title="Reset Password">
                        🔑
                    </button>
                    <button onclick="toggleUserActive('${uid}', ${isActive})" ${isSelf ? 'disabled title="Akun sendiri"' : `title="${isActive ? 'Nonaktifkan' : 'Aktifkan'}"`} class="p-1.5 rounded-lg ${isSelf ? 'opacity-30 cursor-not-allowed' : (isActive ? 'hover:bg-orange-50 text-orange-600' : 'hover:bg-emerald-50 text-emerald-600')} transition-colors">
                        ${isActive ? '🚫' : '✅'}
                    </button>
                    <button onclick="deleteUser('${uid}', '${escapeHtml(nama)}')" ${isSelf ? 'disabled title="Tidak bisa hapus akun sendiri"' : 'title="Hapus Akun Permanen"'} class="p-1.5 rounded-lg ${isSelf ? 'opacity-30 cursor-not-allowed' : 'hover:bg-red-50 text-red-600'} transition-colors">
                        🗑️
                    </button>
                </div>
            `;
        } else {
            const waNumber = noHp ? noHp.replace(/^0/, '62').replace(/\D/g, '') : '';
            actionCellHtml = waNumber
                ? `<a href="https://wa.me/${waNumber}" target="_blank" class="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold">💬 WA Petugas</a>`
                : '<span class="text-xs text-slate-400">Read-Only</span>';
        }

        return `
            <tr class="border-t border-slate-100 hover:bg-slate-50 transition-colors">
                <td class="px-4 py-3 text-sm text-slate-500">${i + 1}</td>
                <td class="px-4 py-3 text-sm font-bold text-slate-900">${escapeHtml(u.username || '-')} ${isSelf ? '<span class="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded ml-1">Anda</span>' : ''}</td>
                <td class="px-4 py-3 text-sm font-medium text-slate-800">${escapeHtml(nama)}</td>
                <td class="px-4 py-3">
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold ${roleColors[u.role] || 'bg-slate-100 text-slate-700'}">
                        ${roleLabels[u.role] || u.role || '-'}
                    </span>
                </td>
                <td class="px-4 py-3 text-sm text-slate-600">${escapeHtml(noHp || '-')}</td>
                <td class="px-4 py-3 text-sm text-slate-600">${escapeHtml(koridor)}</td>
                <td class="px-4 py-3">
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold ${isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                        ${isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>
                <td class="px-4 py-3 text-center">${actionCellHtml}</td>
            </tr>
        `;
    }).join('');
}

function openUserModal(user = null) {
    if (!AdminState.isSuperAdmin) {
        showToast('Hanya Super Admin yang dapat mengelola user/role.', 'warning');
        return;
    }
    const modal = document.getElementById('modal-user');
    const title = document.getElementById('user-modal-title');
    const passwordField = document.getElementById('password-field');
    const passwordInput = document.getElementById('user-password');
    const usernameInput = document.getElementById('user-username');
    const form = document.getElementById('user-form');

    if (!modal) return;
    if (form) form.reset();
    document.getElementById('user-id').value = '';

    if (user) {
        title.textContent = 'Edit User & Role';
        passwordField.classList.add('hidden');
        passwordInput.removeAttribute('required');
        usernameInput.readOnly = true;
        usernameInput.classList.add('bg-slate-100');
        document.getElementById('user-id').value = user.id || user._id;
        usernameInput.value = user.username || '';
        document.getElementById('user-nama').value = user.nama_lengkap || user.nama || '';
        document.getElementById('user-role').value = user.role || '';
        document.getElementById('user-nohp').value = user.no_hp || user.noHp || '';
        document.getElementById('user-koridor').value = user.koridor_default || user.koridor || '';
    } else {
        title.textContent = 'Tambah User Baru';
        passwordField.classList.remove('hidden');
        passwordInput.setAttribute('required', 'required');
        usernameInput.readOnly = false;
        usernameInput.classList.remove('bg-slate-100');
    }

    modal.classList.remove('hidden');
}

function closeUserModal() {
    document.getElementById('modal-user')?.classList.add('hidden');
}

function editUser(user) {
    openUserModal(user);
}

async function saveUser(event) {
    event.preventDefault();
    if (!AdminState.isSuperAdmin) return;

    const userId = document.getElementById('user-id').value;
    const data = {
        username: document.getElementById('user-username').value.trim(),
        nama_lengkap: document.getElementById('user-nama').value.trim(),
        role: document.getElementById('user-role').value,
        no_hp: document.getElementById('user-nohp').value.trim(),
        koridor_default: document.getElementById('user-koridor').value,
    };

    if (!data.username || !data.nama_lengkap || !data.role) {
        showToast('Lengkapi semua field yang wajib diisi', 'warning');
        return;
    }

    const submitBtn = document.getElementById('user-submit-btn');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Menyimpan...';
    }

    try {
        if (userId) {
            await apiCall('PUT', `/api/users/${userId}`, data);
            showToast('Data user & role berhasil diperbarui!', 'success');
        } else {
            const password = document.getElementById('user-password').value;
            if (!password || password.length < 6) {
                showToast('Password minimal 6 karakter', 'warning');
                return;
            }
            data.password = password;
            await apiCall('POST', '/api/users', data);
            showToast('User baru berhasil ditambahkan!', 'success');
        }

        closeUserModal();
        await loadUsers();
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan user', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Simpan';
        }
    }
}

async function toggleUserActive(userId, currentlyActive) {
    if (!AdminState.isSuperAdmin) return;
    const action = currentlyActive ? 'menonaktifkan' : 'mengaktifkan';
    const confirmed = await showConfirmDialog(
        `${currentlyActive ? 'Nonaktifkan' : 'Aktifkan'} Akun`,
        `Apakah Anda yakin ingin ${action} akun ini?`,
        currentlyActive ? 'Nonaktifkan' : 'Aktifkan',
        currentlyActive ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
    );
    if (!confirmed) return;

    try {
        await apiCall('PUT', `/api/users/${userId}/toggle-active`);
        showToast(`Akun berhasil di${currentlyActive ? 'nonaktifkan' : 'aktifkan'}`, 'success');
        await loadUsers();
    } catch (err) {
        showToast(err.message || `Gagal ${action} user`, 'error');
    }
}

async function deleteUser(userId, userName) {
    if (!AdminState.isSuperAdmin) {
        showToast('Hanya Super Admin yang berhak menghapus user/role!', 'warning');
        return;
    }
    const confirmed = await showConfirmDialog(
        'Hapus User Permanen',
        `Apakah Anda yakin ingin menghapus akun "${userName}" secara permanen? Riwayat laporan lama akan tetap tersimpan.`,
        'Hapus Permanen',
        'bg-red-600 hover:bg-red-700'
    );
    if (!confirmed) return;

    try {
        const res = await apiCall('DELETE', `/api/users/${userId}`);
        showToast(res.message || 'User berhasil dihapus permanen!', 'success');
        await loadUsers();
    } catch (err) {
        showToast(err.message || 'Gagal menghapus user', 'error');
    }
}

function openResetPasswordModal(userId, userName) {
    if (!AdminState.isSuperAdmin) return;
    document.getElementById('reset-user-id').value = userId;
    document.getElementById('reset-user-name').textContent = userName;
    document.getElementById('reset-password').value = '';
    document.getElementById('reset-password-confirm').value = '';
    document.getElementById('modal-reset-password').classList.remove('hidden');
}

function closeResetPasswordModal() {
    document.getElementById('modal-reset-password').classList.add('hidden');
}

async function submitResetPassword(event) {
    event.preventDefault();
    const userId = document.getElementById('reset-user-id').value;
    const password = document.getElementById('reset-password').value;
    const confirmPassword = document.getElementById('reset-password-confirm').value;

    if (password !== confirmPassword) {
        showToast('Konfirmasi password tidak cocok', 'warning');
        return;
    }
    if (password.length < 6) {
        showToast('Password minimal 6 karakter', 'warning');
        return;
    }

    try {
        await apiCall('PUT', `/api/users/${userId}/reset-password`, { password });
        showToast('Password berhasil direset!', 'success');
        closeResetPasswordModal();
    } catch (err) {
        showToast(err.message || 'Gagal reset password', 'error');
    }
}

// ============================================================
// REPORTS (ALL REPORTS WITH PHOTO EVIDENCE, SENDER & GPS)
// ============================================================
async function loadReports() {
    const tbody = document.getElementById('reports-table-body');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-slate-400">Memuat laporan...</td></tr>';

    try {
        const result = await apiCall('GET', '/api/laporan', { limit: 200 });
        AdminState.reports = Array.isArray(result?.data) ? result.data : [];

        if (AdminState.users.length === 0) {
            try {
                const uRes = await apiCall('GET', '/api/users');
                AdminState.users = uRes?.data || [];
                populatePetugasFilter();
            } catch { /* ignore */ }
        }

        AdminState.selectedReports.clear();
        updateDeleteSelectedButton();
        filterReports();
    } catch (err) {
        console.error('Load reports error:', err);
        tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-red-500">Gagal memuat laporan</td></tr>';
        showToast('Gagal memuat data laporan', 'error');
    }
}

function canDeleteReports() {
    if (AdminState.isSuperAdmin) return true;
    return !!(AdminState.permissions?.admin?.delete_reports);
}

function filterReports() {
    const koridor = document.getElementById('report-koridor-filter')?.value || '';
    const status = document.getElementById('report-status-filter')?.value || '';
    const petugas = document.getElementById('report-petugas-filter')?.value || '';
    const dateFrom = document.getElementById('report-date-from')?.value || '';
    const dateTo = document.getElementById('report-date-to')?.value || '';

    AdminState.filteredReports = AdminState.reports.filter(r => {
        let match = true;
        if (koridor) match = match && (r.koridor || '').includes(koridor);
        if (status) match = match && r.status === status;
        if (petugas) {
            const reporter = getReportReporter(r);
            match = match && (
                String(r.user_id || '') === String(petugas) ||
                r.username === petugas ||
                r.petugas_username === petugas ||
                reporter === petugas
            );
        }
        const rDate = (getReportTime(r) || '').substring(0, 10);
        if (dateFrom) match = match && rDate >= dateFrom;
        if (dateTo) match = match && rDate <= dateTo;
        return match;
    });

    AdminState.reportsPage = 1;
    renderReportsTable();
}

function renderReportsTable() {
    const tbody = document.getElementById('reports-table-body');
    if (!tbody) return;

    const data = AdminState.filteredReports;
    const page = AdminState.reportsPage;
    const perPage = AdminState.reportsPerPage;
    const start = (page - 1) * perPage;
    const end = start + perPage;
    const pageData = data.slice(start, end);
    const allowDelete = canDeleteReports();

    if (pageData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="px-4 py-8 text-center text-slate-400">Tidak ada laporan ditemukan</td></tr>';
        updateReportsPagination(0, 0, 0);
        return;
    }

    tbody.innerHTML = pageData.map((r, i) => {
        const id = String(r.id || r._id);
        const isSelected = AdminState.selectedReports.has(id);
        const reporter = getReportReporter(r);
        const tlStatus = r.tindak_lanjut_status || 'belum';
        const tlBadge = r.status === 'temuan'
            ? (tlStatus === 'selesai'
                ? '<span class="block mt-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">✔️ Selesai TL</span>'
                : tlStatus === 'proses'
                    ? '<span class="block mt-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">🔧 Diproses</span>'
                    : '<span class="block mt-1 text-[10px] font-bold text-red-700 bg-red-50 px-1.5 py-0.5 rounded">⏳ Belum TL</span>')
            : '';

        return `
            <tr class="border-t border-slate-100 hover:bg-slate-50 transition-colors cursor-pointer ${isSelected ? 'bg-blue-50' : ''}" onclick="showReportDetail('${id}')">
                <td class="px-3 py-3 no-print" onclick="event.stopPropagation()">
                    ${allowDelete ? `<input type="checkbox" class="report-checkbox rounded" value="${id}" ${isSelected ? 'checked' : ''} onchange="toggleReportSelect('${id}')">` : '—'}
                </td>
                <td class="px-3 py-3 text-xs font-semibold text-slate-500">${start + i + 1}</td>
                <td class="px-3 py-3 text-xs font-medium text-slate-600 whitespace-nowrap">${formatDateTime(getReportTime(r))}</td>
                <td class="px-3 py-3">
                    <p class="text-sm font-bold text-slate-900">${escapeHtml(reporter)}</p>
                    <p class="text-[11px] text-slate-500">@${escapeHtml(r.username || r.petugas_username || '-')}</p>
                </td>
                <td class="px-3 py-3">
                    <p class="text-xs font-bold text-slate-800">${escapeHtml(r.koridor || '-')} • ${escapeHtml(r.shift || '-')}</p>
                    <p class="text-xs text-slate-600 max-w-[190px] truncate">📍 ${escapeHtml(r.titik || '-')}</p>
                </td>
                <td class="px-3 py-3">${renderPhotosThumbCell(r)}</td>
                <td class="px-3 py-3">${renderGpsCell(r)}</td>
                <td class="px-3 py-3">
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold ${r.status === 'aman' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                        ${r.status === 'aman' ? '✅ Aman' : '⚠️ Temuan'}
                    </span>
                    ${tlBadge}
                </td>
                <td class="px-3 py-3 no-print" onclick="event.stopPropagation()">
                    <div class="flex items-center justify-center gap-1">
                        <button onclick="showReportDetail('${id}')" class="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors" title="Lihat Detail & Foto Bukti">👁️</button>
                        <button onclick="shareAdminReportWA('${id}')" class="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600 transition-colors" title="Share WA">📲</button>
                        ${allowDelete ? `<button onclick="deleteReport('${id}')" class="p-1.5 rounded-lg hover:bg-red-50 text-red-600 transition-colors" title="Hapus Laporan">🗑️</button>` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    updateReportsPagination(data.length, start + 1, Math.min(end, data.length));
}

function updateReportsPagination(total, from, to) {
    const info = document.getElementById('reports-pagination-info');
    const buttons = document.getElementById('reports-pagination-buttons');
    if (info) info.textContent = total > 0 ? `Menampilkan ${from}-${to} dari ${total} laporan` : 'Tidak ada laporan';

    if (buttons) {
        const totalPages = Math.ceil(total / AdminState.reportsPerPage);
        let html = '';
        if (totalPages > 1) {
            html += `<button onclick="changeReportsPage(${AdminState.reportsPage - 1})" class="px-3 py-1.5 rounded-lg text-sm ${AdminState.reportsPage === 1 ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-slate-100'}" ${AdminState.reportsPage === 1 ? 'disabled' : ''}>&laquo;</button>`;
            for (let i = Math.max(1, AdminState.reportsPage - 2); i <= Math.min(totalPages, AdminState.reportsPage + 2); i++) {
                html += `<button onclick="changeReportsPage(${i})" class="px-3 py-1.5 rounded-lg text-sm font-bold ${i === AdminState.reportsPage ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-100'}">${i}</button>`;
            }
            html += `<button onclick="changeReportsPage(${AdminState.reportsPage + 1})" class="px-3 py-1.5 rounded-lg text-sm ${AdminState.reportsPage === totalPages ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-slate-100'}" ${AdminState.reportsPage === totalPages ? 'disabled' : ''}>&raquo;</button>`;
        }
        buttons.innerHTML = html;
    }
}

function changeReportsPage(page) {
    const totalPages = Math.ceil(AdminState.filteredReports.length / AdminState.reportsPerPage);
    if (page < 1 || page > totalPages) return;
    AdminState.reportsPage = page;
    renderReportsTable();
}

function toggleReportSelect(id) {
    if (AdminState.selectedReports.has(id)) AdminState.selectedReports.delete(id);
    else AdminState.selectedReports.add(id);
    updateDeleteSelectedButton();
}

function toggleSelectAllReports() {
    const selectAll = document.getElementById('select-all-reports');
    document.querySelectorAll('.report-checkbox').forEach(cb => {
        cb.checked = !!selectAll?.checked;
        if (selectAll?.checked) AdminState.selectedReports.add(cb.value);
        else AdminState.selectedReports.delete(cb.value);
    });
    updateDeleteSelectedButton();
}

function updateDeleteSelectedButton() {
    const btn = document.getElementById('btn-delete-selected');
    if (!btn) return;
    if (canDeleteReports() && AdminState.selectedReports.size > 0) {
        btn.classList.remove('hidden');
        btn.classList.add('flex');
        btn.textContent = `🗑️ Hapus Terpilih (${AdminState.selectedReports.size})`;
    } else {
        btn.classList.add('hidden');
        btn.classList.remove('flex');
    }
}

async function deleteSelectedReports() {
    if (!canDeleteReports() || AdminState.selectedReports.size === 0) return;
    const confirmed = await showConfirmDialog('Hapus Laporan Terpilih', `Hapus ${AdminState.selectedReports.size} laporan secara permanen?`);
    if (!confirmed) return;

    let ok = 0;
    for (const id of Array.from(AdminState.selectedReports)) {
        try {
            await apiCall('DELETE', `/api/laporan/${id}`);
            ok++;
        } catch { /* ignore */ }
    }
    AdminState.selectedReports.clear();
    showToast(`${ok} laporan berhasil dihapus`, 'success');
    await loadReports();
}

async function deleteReport(id) {
    if (!canDeleteReports()) {
        showToast('Hanya Super Admin yang berhak menghapus laporan.', 'warning');
        return;
    }
    const confirmed = await showConfirmDialog('Hapus Laporan', 'Apakah Anda yakin ingin menghapus laporan ini secara permanen?');
    if (!confirmed) return;

    try {
        await apiCall('DELETE', `/api/laporan/${id}`);
        showToast('Laporan berhasil dihapus', 'success');
        await loadReports();
    } catch (err) {
        showToast(err.message || 'Gagal menghapus laporan', 'error');
    }
}

// ============================================================
// REPORT DETAIL MODAL (WITH PHOTO GALLERY, REPORTER, GPS & TINDAK LANJUT)
// ============================================================
async function showReportDetail(id) {
    const modal = document.getElementById('modal-report-detail');
    const content = document.getElementById('report-detail-content');
    if (!modal || !content) return;

    modal.classList.remove('hidden');
    content.innerHTML = '<div class="text-center py-8 text-slate-400">Memuat detail laporan...</div>';

    try {
        let report = AdminState.reports.find(r => String(r.id || r._id) === String(id));
        if (!report) {
            const res = await apiCall('GET', `/api/laporan/${id}`);
            report = res?.data || res;
        }
        AdminState.currentDetailReport = report;
        renderReportDetail(report);
    } catch (err) {
        content.innerHTML = '<p class="text-red-500 text-center py-8 font-bold">Gagal memuat detail laporan</p>';
    }
}

function renderReportDetail(r) {
    const content = document.getElementById('report-detail-content');
    if (!content || !r) return;

    const reporter = getReportReporter(r);
    const username = r.username || r.petugas_username || '-';
    const phone = r.no_hp_petugas || '';
    const waNumber = phone ? phone.replace(/^0/, '62').replace(/\D/g, '') : '';
    const photos = getReportPhotos(r);
    const rid = r.id || r._id;

    let items = [];
    try {
        items = Array.isArray(r.items_cek) ? r.items_cek : JSON.parse(r.items_cek || '[]');
    } catch {
        items = r.items_cek ? [String(r.items_cek)] : [];
    }

    const hasGps = r.gps_lat && Number(r.gps_lat) !== 0 && !r.gps_dilewati;
    const mapsUrl = hasGps ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '';

    const photosHtml = photos.length > 0
        ? `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-2">
            ${photos.map((src, idx) => `
                <div class="relative group cursor-pointer" onclick="openAdminLightboxByReport('${rid}', ${idx})">
                    <img src="${src}" alt="Bukti ${idx + 1}" class="w-full h-32 object-cover rounded-xl border border-slate-200 shadow-sm group-hover:opacity-90 transition">
                    <span class="absolute bottom-1.5 right-1.5 bg-black/70 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">🔍 Foto ${idx + 1}</span>
                </div>
            `).join('')}
           </div>`
        : '<p class="text-xs text-slate-400 italic mt-1">Tidak ada foto bukti terlampir.</p>';

    const statusBadge = r.status === 'aman'
        ? '<span class="px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800">✅ KONDISI AMAN</span>'
        : '<span class="px-3 py-1 rounded-full text-xs font-extrabold bg-red-100 text-red-800">⚠️ ADA TEMUAN</span>';

    content.innerHTML = `
        <div class="space-y-4">
            <!-- Top Badges -->
            <div class="flex flex-wrap items-center justify-between gap-2">
                ${statusBadge}
                <div class="flex gap-2">
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">Kondisi: ${escapeHtml(r.kondisi || 'Baik')}</span>
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">Prioritas: ${escapeHtml(r.prioritas || 'Sedang')}</span>
                </div>
            </div>

            <!-- Pengirim / Petugas Box -->
            <div class="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                    <div class="w-11 h-11 rounded-full bg-blue-600 text-white flex items-center justify-center font-extrabold text-base shrink-0">
                        ${escapeHtml(reporter.charAt(0).toUpperCase())}
                    </div>
                    <div>
                        <p class="text-[11px] font-bold text-blue-700 uppercase">Pengirim Laporan Patroli</p>
                        <p class="text-sm font-extrabold text-slate-900">${escapeHtml(reporter)} <span class="text-xs font-normal text-slate-500">(@${escapeHtml(username)})</span></p>
                        <p class="text-xs text-slate-600 mt-0.5">🕒 ${formatDateTime(getReportTime(r))} • Shift ${escapeHtml(r.shift || '-')} (${escapeHtml(r.jam_shift || '-')})</p>
                    </div>
                </div>
                ${waNumber ? `<a href="https://wa.me/${waNumber}" target="_blank" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold whitespace-nowrap text-center">💬 Chat WA Petugas</a>` : ''}
            </div>

            <!-- Koridor & Titik -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <p class="text-[11px] font-bold text-slate-500 uppercase">Koridor / Area</p>
                    <p class="text-sm font-extrabold text-slate-900 mt-0.5">${escapeHtml(r.koridor || '-')}</p>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <p class="text-[11px] font-bold text-slate-500 uppercase">Titik Pengecekan</p>
                    <p class="text-sm font-extrabold text-slate-900 mt-0.5">📍 ${escapeHtml(r.titik || '-')}</p>
                </div>
            </div>

            <!-- GPS Evidence Box -->
            <div class="${hasGps ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'} border rounded-xl p-3.5">
                <p class="text-[11px] font-bold uppercase ${hasGps ? 'text-emerald-800' : 'text-amber-800'}">📍 Bukti Kehadiran GPS</p>
                ${hasGps
                    ? `<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                        <div>
                            <p class="text-sm font-extrabold text-slate-900">${Number(r.gps_lat).toFixed(6)}, ${Number(r.gps_lng).toFixed(6)}</p>
                            <p class="text-xs text-slate-600">Akurasi ±${Math.round(r.gps_akurasi || 0)} meter</p>
                        </div>
                        <div class="flex gap-2">
                            <a href="${mapsUrl}" target="_blank" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold">🗺️ Buka Google Maps</a>
                            <button onclick="navigator.clipboard.writeText('${mapsUrl}').then(() => showToast('Link Maps dicopy!', 'success'))" class="px-3 py-2 bg-white border border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold">📋 Copy Pin</button>
                        </div>
                       </div>`
                    : '<p class="text-xs font-bold text-amber-800 mt-1">⏭️ GPS dilewati oleh petugas saat pengiriman laporan.</p>'
                }
            </div>

            <!-- Items Cek & Catatan -->
            <div>
                <p class="text-xs font-bold text-slate-600 uppercase mb-1.5">🔍 Item Pengecekan</p>
                <div class="flex flex-wrap gap-1.5">
                    ${items.length ? items.map(it => `<span class="bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full text-xs font-bold">✅ ${escapeHtml(it)}</span>`).join('') : '<span class="text-xs text-slate-400">-</span>'}
                </div>
            </div>

            <div>
                <p class="text-xs font-bold text-slate-600 uppercase mb-1">📝 Catatan Petugas</p>
                <p class="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium">${escapeHtml(r.catatan || r.keterangan || 'Tidak ada catatan')}</p>
            </div>

            <!-- Galeri Foto Bukti -->
            <div>
                <p class="text-xs font-bold text-slate-600 uppercase">📷 Foto Bukti Lapangan (${photos.length} foto - klik untuk perbesar)</p>
                ${photosHtml}
            </div>

            <!-- Verifikasi / Tindak Lanjut -->
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <p class="text-xs font-extrabold text-slate-800 uppercase mb-2">🔧 Tindak Lanjut & Verifikasi Pengawas</p>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select id="tl-status-select" class="px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold bg-white">
                        <option value="belum" ${r.tindak_lanjut_status === 'belum' ? 'selected' : ''}>⏳ Belum Ditangani</option>
                        <option value="proses" ${r.tindak_lanjut_status === 'proses' ? 'selected' : ''}>🔧 Sedang Diproses</option>
                        <option value="selesai" ${r.tindak_lanjut_status === 'selesai' ? 'selected' : ''}>✅ Selesai Ditindaklanjuti</option>
                    </select>
                    <input type="text" id="tl-catatan-input" value="${escapeHtml(r.tindak_lanjut_catatan || '')}" placeholder="Catatan tindak lanjut..." class="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white">
                </div>
                <div class="flex items-center justify-between mt-2">
                    <p class="text-[11px] text-slate-500">${r.tindak_lanjut_oleh ? `Terakhir diperbarui oleh: ${escapeHtml(r.tindak_lanjut_oleh)}` : 'Belum diverifikasi'}</p>
                    <button onclick="saveTindakLanjut('${rid}')" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold">💾 Simpan Verifikasi</button>
                </div>
            </div>

            <!-- Share Actions -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                <button onclick="shareAdminReportWA('${rid}')" class="px-4 py-3 bg-[#25D366] hover:bg-emerald-500 text-slate-900 rounded-xl text-sm font-extrabold shadow-sm">
                    📲 Share Laporan + Foto + GPS ke WA
                </button>
                <button onclick="closeReportDetailModal()" class="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-bold">
                    Tutup
                </button>
            </div>
        </div>
    `;
}

async function saveTindakLanjut(id) {
    const status = document.getElementById('tl-status-select')?.value || 'selesai';
    const catatan = document.getElementById('tl-catatan-input')?.value.trim() || '';
    try {
        await apiCall('PUT', `/api/laporan/${id}/tindak-lanjut`, { status, catatan });
        showToast('Status tindak lanjut berhasil disimpan!', 'success');
        await loadReports();
        showReportDetail(id);
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan tindak lanjut', 'error');
    }
}

function closeReportDetailModal() {
    document.getElementById('modal-report-detail')?.classList.add('hidden');
}

// ============================================================
// LIGHTBOX & WHATSAPP SHARING WITH PHOTO FILES FOR ADMIN
// ============================================================
function openAdminLightboxByReport(id, idx = 0) {
    const r = AdminState.reports.find(x => String(x.id || x._id) === String(id)) || AdminState.currentDetailReport;
    if (!r) return;
    const photos = getReportPhotos(r);
    if (!photos.length) return;
    AdminState.lightboxPhotos = photos;
    AdminState.lightboxIdx = idx;
    AdminState.lightboxTitle = `${getReportReporter(r)} • ${r.koridor || ''}`;
    renderAdminLightbox();
    document.getElementById('admin-lightbox')?.classList.remove('hidden');
}

function renderAdminLightbox() {
    const photos = AdminState.lightboxPhotos;
    if (!photos.length) return;
    document.getElementById('admin-lightbox-img').src = photos[AdminState.lightboxIdx];
    document.getElementById('admin-lightbox-counter').textContent = `${AdminState.lightboxIdx + 1} / ${photos.length}`;
    document.getElementById('admin-lightbox-caption').textContent = `${AdminState.lightboxTitle} • Foto ${AdminState.lightboxIdx + 1}`;
}

function nextAdminFoto() {
    if (!AdminState.lightboxPhotos.length) return;
    AdminState.lightboxIdx = (AdminState.lightboxIdx + 1) % AdminState.lightboxPhotos.length;
    renderAdminLightbox();
}

function prevAdminFoto() {
    if (!AdminState.lightboxPhotos.length) return;
    AdminState.lightboxIdx = (AdminState.lightboxIdx - 1 + AdminState.lightboxPhotos.length) % AdminState.lightboxPhotos.length;
    renderAdminLightbox();
}

function closeAdminLightbox() {
    document.getElementById('admin-lightbox')?.classList.add('hidden');
}

function downloadAdminFoto() {
    if (!AdminState.lightboxPhotos.length) return;
    const a = document.createElement('a');
    a.href = AdminState.lightboxPhotos[AdminState.lightboxIdx];
    a.download = `bukti-patroli-${AdminState.lightboxIdx + 1}.jpg`;
    a.click();
}

async function shareAdminReportWA(id) {
    const r = AdminState.reports.find(x => String(x.id || x._id) === String(id)) || AdminState.currentDetailReport;
    if (!r) return;

    const reporter = getReportReporter(r);
    const hasGps = r.gps_lat && Number(r.gps_lat) !== 0 && !r.gps_dilewati;
    const gpsLink = hasGps ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '-';
    const photos = getReportPhotos(r);

    const text = `🛡️ *TRANS BANYUMAS - LAPORAN PATROLI*
━━━━━━━━━━━━━━
👤 *Petugas:* ${reporter} (@${r.username || '-'})
🛡️ *Koridor:* ${r.koridor || '-'} (${r.shift || '-'})
📍 *Titik:* ${r.titik || '-'}
🕒 *Waktu:* ${formatDateTime(getReportTime(r))}
🗺️ *GPS Maps:* ${gpsLink}
✅ *Status:* ${r.status === 'aman' ? 'AMAN ✅' : 'TEMUAN ⚠️'}
📝 *Catatan:* ${r.catatan || '-'}
📷 *Foto Bukti:* ${photos.length} foto
━━━━━━━━━━━━━━`;

    try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }

    if (photos.length && navigator.canShare) {
        try {
            const files = [];
            for (let i = 0; i < photos.length; i++) {
                const res = await fetch(photos[i]);
                const blob = await res.blob();
                files.push(new File([blob], `bukti-patroli-${i + 1}.jpg`, { type: blob.type || 'image/jpeg' }));
            }
            if (navigator.canShare({ files })) {
                await navigator.share({ title: 'Laporan Patroli Trans Banyumas', text, files });
                return;
            }
        } catch (err) {
            if (err.name === 'AbortError') return;
        }
    }

    // Desktop fallback: download photos + open WhatsApp Web
    if (photos.length > 0) {
        showToast('Teks dicopy! Membuka WhatsApp & mengunduh foto bukti untuk dilampirkan...', 'info', 4500);
        const a = document.createElement('a');
        a.href = photos[0];
        a.download = `bukti-patroli-${ridSafe(r.id)}.jpg`;
        a.click();
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}

function ridSafe(id) { return String(id || Date.now()).replace(/[^a-zA-Z0-9]/g, ''); }

// ============================================================
// STATISTICS & REKAP GALERI
// ============================================================
async function loadStats() {
    const bulan = document.getElementById('stats-month')?.value;
    if (!bulan) return;

    const [tahun, blnNum] = bulan.split('-');

    try {
        const [statsRes, reportsRes] = await Promise.all([
            apiCall('GET', '/api/laporan/stats/monthly', { bulan: blnNum, tahun }),
            apiCall('GET', '/api/laporan', { limit: 200 }),
        ]);

        const stats = statsRes?.data || {};
        document.getElementById('stats-total').textContent = stats.total ?? 0;
        document.getElementById('stats-aman').textContent = stats.aman ?? 0;
        document.getElementById('stats-temuan').textContent = stats.temuan ?? 0;

        renderCorridorBreakdown(stats.perKoridor || stats.byKoridor || []);
        renderOfficerBreakdown(stats.perPetugas || stats.byUser || []);

        const allReports = Array.isArray(reportsRes?.data) ? reportsRes.data : AdminState.reports;
        AdminState.reports = allReports;
        const monthReports = allReports.filter(r => (getReportTime(r) || '').startsWith(bulan));
        renderStatsPhotoGallery(monthReports);
    } catch (err) {
        console.error('Load stats error:', err);
    }
}

function renderStatsPhotoGallery(reports) {
    const box = document.getElementById('stats-photo-gallery');
    if (!box) return;
    if (!reports.length) {
        box.innerHTML = '<p class="text-slate-400 text-sm col-span-full text-center py-6">Belum ada laporan pada bulan ini</p>';
        return;
    }

    box.innerHTML = reports.map(r => {
        const id = r.id || r._id;
        const reporter = getReportReporter(r);
        const photos = getReportPhotos(r);
        const cover = photos[0];
        const hasGps = r.gps_lat && Number(r.gps_lat) !== 0 && !r.gps_dilewati;

        return `
            <div onclick="showReportDetail('${id}')" class="border border-slate-200 rounded-2xl overflow-hidden bg-white hover:shadow-md transition cursor-pointer flex flex-col">
                ${cover
                    ? `<div class="relative h-36 bg-slate-100">
                        <img src="${cover}" class="w-full h-full object-cover">
                        <span class="absolute top-2 right-2 bg-black/70 text-white text-[11px] font-bold px-2 py-0.5 rounded-full">📷 ${photos.length} foto</span>
                        <span class="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[11px] font-bold ${r.status === 'aman' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}">${r.status === 'aman' ? '✅ Aman' : '⚠️ Temuan'}</span>
                       </div>`
                    : `<div class="h-24 bg-slate-100 flex items-center justify-center text-slate-400 text-xs font-semibold">Tanpa Foto</div>`
                }
                <div class="p-3 flex-1 flex flex-col justify-between">
                    <div>
                        <p class="text-xs font-extrabold text-blue-700">${escapeHtml(r.koridor || '-')} • ${escapeHtml(r.shift || '-')}</p>
                        <p class="text-sm font-extrabold text-slate-900 mt-0.5 truncate">📍 ${escapeHtml(r.titik || '-')}</p>
                        <p class="text-xs font-semibold text-slate-700 mt-1">👤 Pengirim: ${escapeHtml(reporter)}</p>
                        <p class="text-[11px] text-slate-500 mt-0.5">🕒 ${formatDateTime(getReportTime(r))}</p>
                    </div>
                    <div class="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <span>${hasGps ? '🗺️ GPS Terverifikasi' : '⏭️ Tanpa GPS'}</span>
                        <span class="font-bold text-primary">Lihat Detail →</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function renderCorridorBreakdown(data) {
    const container = document.getElementById('stats-corridor-breakdown');
    if (!container) return;
    if (!Array.isArray(data) || data.length === 0) {
        container.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Tidak ada data koridor bulan ini</p>';
        return;
    }

    const maxTotal = Math.max(...data.map(d => d.total || 0), 1);
    container.innerHTML = data.map(d => {
        const pct = Math.round(((d.total || 0) / maxTotal) * 100);
        return `
            <div class="p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div class="flex items-center justify-between mb-2">
                    <span class="text-sm font-bold text-slate-800">${escapeHtml(d.koridor || d.nama || '-')}</span>
                    <span class="text-sm font-extrabold text-slate-900">${d.total || 0}</span>
                </div>
                <div class="w-full bg-slate-200 rounded-full h-2 mb-1.5">
                    <div class="h-2 rounded-full bg-primary transition-all" style="width: ${pct}%"></div>
                </div>
                <div class="flex gap-3 text-xs font-semibold text-slate-600">
                    <span>✅ Aman: ${d.aman || 0}</span>
                    <span>⚠️ Temuan: ${d.temuan || 0}</span>
                </div>
            </div>
        `;
    }).join('');
}

function renderOfficerBreakdown(data) {
    const container = document.getElementById('stats-officer-breakdown');
    if (!container) return;
    if (!Array.isArray(data) || data.length === 0) {
        container.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Tidak ada data pengirim bulan ini</p>';
        return;
    }

    const maxTotal = Math.max(...data.map(d => d.total || 0), 1);
    container.innerHTML = data.map(d => {
        const pct = Math.round(((d.total || 0) / maxTotal) * 100);
        const name = d.nama_lengkap || d.nama || d.petugas || '-';
        const initial = name.charAt(0).toUpperCase();
        return `
            <div class="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div class="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex-shrink-0 flex items-center justify-center text-sm font-extrabold">${initial}</div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between mb-1">
                        <span class="text-sm font-bold text-slate-800 truncate">${escapeHtml(name)}</span>
                        <span class="text-sm font-extrabold text-slate-900">${d.total || 0}</span>
                    </div>
                    <div class="w-full bg-slate-200 rounded-full h-1.5">
                        <div class="h-1.5 rounded-full bg-emerald-500 transition-all" style="width: ${pct}%"></div>
                    </div>
                    <div class="flex gap-3 text-xs font-semibold text-slate-600 mt-1">
                        <span>✅ Aman: ${d.aman || 0}</span>
                        <span>⚠️ Temuan: ${d.temuan || 0}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// ============================================================
// AUDIT LOG (SUPER ADMIN ONLY)
// ============================================================
async function loadAuditLogs() {
    if (!AdminState.isSuperAdmin) return;
    const tbody = document.getElementById('audit-table-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">Memuat log...</td></tr>';

    try {
        const result = await apiCall('GET', '/api/audit-log', { limit: 200 });
        AdminState.auditLogs = Array.isArray(result?.data) ? result.data : [];
        populateAuditUserFilter();
        filterAuditLogs();
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-8 text-center text-red-500">${escapeHtml(err.message || 'Gagal memuat audit log')}</td></tr>`;
    }
}

function filterAuditLogs() {
    const user = document.getElementById('audit-user-filter')?.value || '';
    const action = document.getElementById('audit-action-filter')?.value || '';
    const dateFrom = document.getElementById('audit-date-from')?.value || '';
    const dateTo = document.getElementById('audit-date-to')?.value || '';

    AdminState.filteredAuditLogs = AdminState.auditLogs.filter(log => {
        let match = true;
        if (user) match = match && ((log.username || '') === user || String(log.user_id || '') === user);
        if (action) match = match && (log.action || '').toLowerCase().includes(action.toLowerCase());
        const logDate = (log.created_at || log.createdAt || '').substring(0, 10);
        if (dateFrom) match = match && logDate >= dateFrom;
        if (dateTo) match = match && logDate <= dateTo;
        return match;
    });

    AdminState.auditPage = 1;
    renderAuditTable();
}

function renderAuditTable() {
    const tbody = document.getElementById('audit-table-body');
    if (!tbody) return;

    const data = AdminState.filteredAuditLogs;
    const page = AdminState.auditPage;
    const perPage = AdminState.auditPerPage;
    const start = (page - 1) * perPage;
    const end = start + perPage;
    const pageData = data.slice(start, end);

    if (pageData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">Tidak ada log ditemukan</td></tr>';
        return;
    }

    tbody.innerHTML = pageData.map(log => `
        <tr class="border-t border-slate-100 hover:bg-slate-50">
            <td class="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">${formatDateTime(log.created_at || log.createdAt)}</td>
            <td class="px-4 py-3 text-sm font-bold text-slate-800">${escapeHtml(log.username || '-')}</td>
            <td class="px-4 py-3"><span class="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-800">${escapeHtml(log.action || '-')}</span></td>
            <td class="px-4 py-3 text-xs text-slate-600 max-w-xs truncate font-mono">${escapeHtml(log.detail || '-')}</td>
            <td class="px-4 py-3 text-xs text-slate-500 font-mono">${escapeHtml(log.ip_address || '-')}</td>
        </tr>
    `).join('');

    const info = document.getElementById('audit-pagination-info');
    if (info) info.textContent = `Menampilkan ${start + 1}-${Math.min(end, data.length)} dari ${data.length} log`;
}

// ============================================================
// SETTINGS & BACKUP (SUPER ADMIN ONLY)
// ============================================================
async function loadSettings() {
    if (!AdminState.isSuperAdmin) return;
    renderKoridorList();
    try {
        const result = await apiCall('GET', '/api/settings/system');
        const info = result?.data || {};
        document.getElementById('sys-version').textContent = info.version || '2.0.0';
        document.getElementById('sys-database').textContent = info.database || 'SQLite';
        document.getElementById('sys-db-size').textContent = info.dbSize || '-';
        document.getElementById('sys-total-users').textContent = info.totalUsers ?? AdminState.users.length ?? '-';
    } catch {
        document.getElementById('sys-total-users').textContent = AdminState.users.length || '-';
    }
}

function renderKoridorList() {
    const container = document.getElementById('koridor-list');
    if (!container) return;
    if (!AdminState.koridorList.length) {
        container.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Belum ada koridor</p>';
        return;
    }

    container.innerHTML = AdminState.koridorList.map((k, i) => {
        const name = typeof k === 'string' ? k : k.nama;
        return `
            <div class="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                <div class="flex items-center gap-3">
                    <span class="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-extrabold">${i + 1}</span>
                    <span class="text-sm font-bold text-slate-800">${escapeHtml(name)}</span>
                </div>
                <button onclick="removeKoridor(${i})" class="p-1.5 rounded-lg hover:bg-red-100 text-red-500 transition-colors" title="Hapus Koridor">✕</button>
            </div>
        `;
    }).join('');
}

async function addKoridor() {
    const name = prompt('Masukkan nama koridor baru:');
    if (!name || !name.trim()) return;
    try {
        await apiCall('POST', '/api/settings/koridor', { nama: name.trim() });
        AdminState.koridorList.push(name.trim());
        renderKoridorList();
        populateKoridorDropdowns();
        showToast('Koridor berhasil ditambahkan', 'success');
    } catch (e) {
        showToast(e.message || 'Gagal menambah koridor', 'error');
    }
}

async function removeKoridor(index) {
    const name = AdminState.koridorList[index];
    const confirmed = await showConfirmDialog('Hapus Koridor', `Hapus koridor "${name}"?`);
    if (!confirmed) return;

    try {
        await apiCall('DELETE', `/api/settings/koridor/${encodeURIComponent(name)}`);
        AdminState.koridorList.splice(index, 1);
        renderKoridorList();
        populateKoridorDropdowns();
        showToast('Koridor berhasil dihapus', 'success');
    } catch (e) {
        showToast(e.message || 'Gagal menghapus koridor', 'error');
    }
}

async function backupDatabase() {
    try {
        const token = API.getToken();
        if (token && token.startsWith('offline-demo-token-')) {
            const payload = {
                exportedAt: new Date().toISOString(),
                users: API.DemoStore.read(API.DemoStore.KEYS.USERS),
                reports: API.DemoStore.read(API.DemoStore.KEYS.REPORTS),
                auditLogs: API.DemoStore.read(API.DemoStore.KEYS.AUDIT),
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup-security-transbanyumas-${formatDateFile(new Date())}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showToast('Backup JSON berhasil didownload!', 'success');
            return;
        }

        const response = await fetch(`${API.baseUrl}/api/settings/backup`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!response.ok) throw new Error('Backup gagal');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup-security-transbanyumas-${formatDateFile(new Date())}.db`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Backup database SQLite berhasil didownload!', 'success');
    } catch (err) {
        showToast(err.message || 'Gagal membackup database', 'error');
    }
}

// ============================================================
// EXPORTS & FILTER HELPERS
// ============================================================
function exportReportsCSV() {
    const data = AdminState.filteredReports.length > 0 ? AdminState.filteredReports : AdminState.reports;
    if (data.length === 0) {
        showToast('Tidak ada data untuk di-export', 'warning');
        return;
    }

    const headers = ['No', 'Waktu Patroli', 'Pengirim', 'Username', 'Koridor', 'Shift', 'Titik', 'Status', 'Foto Bukti', 'Link Google Maps', 'Catatan'];
    const rows = data.map((r, i) => {
        const photos = getReportPhotos(r);
        const mapsUrl = (r.gps_lat && Number(r.gps_lat) !== 0 && !r.gps_dilewati) ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '-';
        return [
            i + 1,
            formatDateTime(getReportTime(r)),
            getReportReporter(r),
            r.username || r.petugas_username || '-',
            r.koridor || '-',
            r.shift || '-',
            r.titik || '-',
            r.status || '-',
            `${photos.length} foto`,
            mapsUrl,
            (r.catatan || r.keterangan || '-').replace(/"/g, '""'),
        ];
    });

    downloadCSV(headers, rows, `laporan-patroli-${formatDateFile(new Date())}.csv`);
    showToast('Data laporan berhasil di-export CSV!', 'success');
}

function exportStatsCSV() {
    const bulan = document.getElementById('stats-month')?.value || '';
    const total = document.getElementById('stats-total')?.textContent || '0';
    const aman = document.getElementById('stats-aman')?.textContent || '0';
    const temuan = document.getElementById('stats-temuan')?.textContent || '0';
    downloadCSV(['Bulan', 'Total Laporan', 'Aman', 'Temuan'], [[bulan, total, aman, temuan]], `statistik-${bulan || 'all'}.csv`);
    showToast('Statistik berhasil di-export!', 'success');
}

function downloadCSV(headers, rows, filename) {
    const BOM = '\uFEFF';
    const csv = BOM + [headers.join(','), ...rows.map(row => row.map(cell => `"${cell}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function shareStatsWA() {
    const bulan = document.getElementById('stats-month')?.value || '';
    const total = document.getElementById('stats-total')?.textContent || '0';
    const aman = document.getElementById('stats-aman')?.textContent || '0';
    const temuan = document.getElementById('stats-temuan')?.textContent || '0';
    const message = `📊 *REKAP PATROLI KEAMANAN*\n🏢 PT Trans Banyumas\n📅 Periode: ${bulan}\n\n📋 Total Laporan: ${total}\n✅ Aman: ${aman}\n⚠️ Temuan: ${temuan}\n\n_Panel Admin Security Trans Banyumas_`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
}

function populatePetugasFilter() {
    const select = document.getElementById('report-petugas-filter');
    if (!select) return;
    const firstOption = select.options && select.options.length > 0 ? select.options[0].cloneNode(true) : null;
    select.innerHTML = '';
    if (firstOption) select.appendChild(firstOption);

    const securityUsers = AdminState.users.filter(u => u.role === 'security');
    securityUsers.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.id || u._id || u.username;
        opt.textContent = u.nama_lengkap || u.nama || u.username;
        select.appendChild(opt);
    });
}

function populateAuditUserFilter() {
    const select = document.getElementById('audit-user-filter');
    if (!select) return;
    const firstOption = select.options && select.options.length > 0 ? select.options[0].cloneNode(true) : null;
    select.innerHTML = '';
    if (firstOption) select.appendChild(firstOption);

    AdminState.users.forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.username || u.id || u._id;
        opt.textContent = `${u.nama_lengkap || u.nama || u.username} (${u.role})`;
        select.appendChild(opt);
    });
}

function formatDateTime(dateStr) {
    if (!dateStr) return '-';
    try {
        const date = new Date(dateStr);
        if (isNaN(date.getTime())) return dateStr;
        return date.toLocaleDateString('id-ID', {
            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
        });
    } catch { return dateStr; }
}

function formatDateFile(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(str);
    return div.innerHTML;
}

function handleLogout() {
    if (typeof Auth !== 'undefined' && typeof Auth.logout === 'function') Auth.logout();
    else { API.clearSession(); window.location.href = 'index.html'; }
}
