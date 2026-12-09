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
    isAdminPanel: false,
    resetPasswordDefault: '',
    permissions: null,
    currentPage: 'dashboard',
    users: [],
    filteredUsers: [],
    reports: [],
    filteredReports: [],
    cutis: [],
    filteredCutis: [],
    roles: [],
    rolePresets: {},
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
    importRows: [],
};

// ============================================================
// INITIALIZATION
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
    try {
        if (!checkAdminAuth()) return;

        AdminState.currentUser = typeof Auth !== 'undefined' ? Auth.getUser() : API.getUser();

        // Trust the token-bound profile, never a stale cached identity from another login.
        try {
            const me = await API.auth.me();
            if (me?.data) {
                AdminState.currentUser = me.data;
                API.setUser(me.data);
            }
        } catch { }

        AdminState.isSuperAdmin = AdminState.currentUser?.role === 'super_admin';
        AdminState.isAdminPanel = AdminState.isSuperAdmin || AdminState.currentUser?.dashboard_type === 'admin_panel';

        setCurrentDate();
        setUserInfo();
        applyRoleUI();

        const now = new Date();
        const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const monthInput = document.getElementById('stats-month');
        if (monthInput) monthInput.value = ym;
        const cutiMonthInput = document.getElementById('cuti-month-filter');
        if (cutiMonthInput) cutiMonthInput.value = ym;

        await Promise.allSettled([loadRolePermissions(), loadKoridorList()]);
        syncRoleDropdowns();
        applyRoleUI();

        // Stay on the page from the URL hash so a refresh does not jump back to the dashboard.
        const routablePages = ['dashboard', 'users', 'roles', 'reports', 'cuti-admin', 'stats', 'settings', 'profile'];
        const hashPage = window.location.hash.replace(/^#/, '');
        const initialPage = routablePages.includes(hashPage) ? hashPage : 'dashboard';
        navigateTo(initialPage);

        if (AdminState.currentUser?.must_change_password) {
            showToast('Sandi Anda masih sandi sementara. Wajib menggantinya sekarang di menu Profil & Ubah Sandi.', 'warning', 8000);
            navigateTo('profile');
        }
    } catch (err) {
        console.error('Init error:', err);
        showToast('Gagal memuat dashboard admin', 'error');
    }
});

function checkAdminAuth() {
    if (typeof Auth !== 'undefined' && typeof Auth.checkAuth === 'function') {
        // Any role configured with dashboard_type = admin_panel may open this panel
        const user = Auth.checkAuth('admin_panel');
        return !!user;
    }
    const token = API.getToken();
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
    const roleName = user.role_label || (user.role === 'super_admin' ? 'Super Admin' : 'Admin Operasional');

    const setTxt = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
    };
    setTxt('sidebar-avatar', initial);
    setTxt('topbar-avatar', initial);
    setTxt('sidebar-username', displayName);
    setTxt('sidebar-role', roleName);
    setTxt('welcome-name', displayName);
    setTxt('user-menu-name', displayName);
    setTxt('user-menu-role', roleName);
    applyAvatarPhotos(user);
}

/**
 * Shows the uploaded profile photo in every avatar spot (or the initial letter as fallback)
 */
function applyAvatarPhotos(user) {
    const foto = user?.foto_profil || '';
    [['topbar-avatar-img', 'topbar-avatar'], ['sidebar-avatar-img', 'sidebar-avatar'], ['admin-prof-avatar-img', 'admin-prof-avatar']].forEach(([imgId, spanId]) => {
        const img = document.getElementById(imgId);
        const span = document.getElementById(spanId);
        if (!img || !span) return;
        if (foto) {
            if (img.getAttribute('src') !== foto) img.src = foto;
            img.classList.remove('hidden');
            span.classList.add('hidden');
        } else {
            img.classList.add('hidden');
            span.classList.remove('hidden');
        }
    });
}

// ============================================================
// ACCOUNT MENU (top-right avatar)
// ============================================================
function toggleUserMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('user-menu');
    if (menu) menu.classList.toggle('hidden');
}

function closeUserMenu() {
    const menu = document.getElementById('user-menu');
    if (menu) menu.classList.add('hidden');
}

document.addEventListener('click', (e) => {
    const menu = document.getElementById('user-menu');
    const btn = document.getElementById('topbar-avatar-btn');
    if (!menu || menu.classList.contains('hidden')) return;
    if (menu.contains(e.target) || (btn && btn.contains(e.target))) return;
    closeUserMenu();
});

function resizeImageFile(file, maxSize = 480) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('File gambar tidak valid.'));
            img.onload = () => {
                const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.85));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

async function uploadProfilePhoto(input) {
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
        showToast('File harus berupa gambar (JPG/PNG).', 'warning');
        return;
    }
    if (file.size > 8 * 1024 * 1024) {
        showToast('Ukuran foto maksimal 8 MB.', 'warning');
        return;
    }

    try {
        const dataUrl = await resizeImageFile(file);
        const res = await apiCall('PUT', '/api/auth/profile', { foto_profil: dataUrl });
        if (res?.data) {
            API.setUser(res.data);
            AdminState.currentUser = res.data;
            setUserInfo();
            applyRoleUI();
            applyAvatarPhotos(res.data);
        }
        showToast('Foto profil berhasil diperbarui.', 'success');
    } catch (err) {
        showToast(err?.message || 'Gagal memperbarui foto profil.', 'error');
    }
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

    // Hide menus/actions that the current role is not allowed to use
    const myPerms = perms[AdminState.currentUser?.role] || {};
    document.querySelectorAll('[data-perm]').forEach(el => {
        const perm = el.getAttribute('data-perm');
        if (!perm) return;
        el.classList.toggle('hidden', myPerms[perm] === false);
    });

    // Update role badges & welcome banner color
    const sbBanner = document.getElementById('sidebar-access-banner');
    const sbBadge = document.getElementById('sidebar-role-badge');
    const sbDesc = document.getElementById('sidebar-role-desc');
    const topPill = document.getElementById('topbar-role-pill');
    const welcomeBanner = document.getElementById('welcome-banner');
    const welcomeTag = document.getElementById('welcome-role-tag');
    const panelSub = document.getElementById('sidebar-panel-subtitle');

    const roleLabel = (AdminState.currentUser?.role_label || (isSA ? 'Super Admin' : 'Admin Operasional')).toUpperCase();
    if (isSA) {
        if (panelSub) panelSub.textContent = 'Super Admin Console';
        if (sbBanner) sbBanner.className = 'rounded-xl p-2.5 bg-purple-950/80 border border-purple-700/70 text-xs';
        if (sbBadge) { sbBadge.textContent = roleLabel; sbBadge.className = 'font-extrabold text-purple-200 tracking-wide'; }
        if (sbDesc) sbDesc.textContent = 'Akses penuh: user, role, laporan, rekap & konfigurasi sistem.';
        if (topPill) {
            topPill.textContent = AdminState.currentUser?.role_label || 'Super Admin';
            topPill.className = 'hidden md:inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold border bg-purple-50 text-purple-800 border-purple-200';
        }
        if (welcomeTag) welcomeTag.textContent = `${roleLabel} • KONTROL PENUH SISTEM`;
        if (welcomeBanner) welcomeBanner.className = 'bg-gradient-to-r from-[#2E1065] via-[#4C1D95] to-blue-800 rounded-2xl p-6 text-white mb-6 shadow-md';
    } else {
        if (panelSub) panelSub.textContent = AdminState.currentUser?.role_label || 'Admin Operasional';
        if (sbBanner) sbBanner.className = 'rounded-xl p-2.5 bg-teal-950/80 border border-teal-700/70 text-xs';
        if (sbBadge) { sbBadge.textContent = roleLabel; sbBadge.className = 'font-extrabold text-teal-200 tracking-wide'; }
        if (sbDesc) sbDesc.textContent = 'Monitoring laporan, bukti foto, GPS & daftar petugas.';
        if (topPill) {
            topPill.textContent = AdminState.currentUser?.role_label || 'Admin Operasional';
            topPill.className = 'hidden md:inline-flex items-center px-3 py-1 rounded-full text-xs font-extrabold border bg-teal-50 text-teal-800 border-teal-200';
        }
        if (welcomeTag) welcomeTag.textContent = `${roleLabel} • MONITORING LAPANGAN`;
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
        if (navUsersIcon) navUsersIcon.textContent = '';
        if (navUsersLabel) navUsersLabel.textContent = 'Kelola User & Role';
        if (usersHeading) usersHeading.textContent = 'Kelola User & Role';
        if (usersSub) usersSub.textContent = 'Tambah, edit, reset password, nonaktifkan, atau hapus akun permanen';
        if (adminNotice) adminNotice.classList.add('hidden');
        if (usersActionTh) usersActionTh.textContent = 'Aksi';
    } else {
        if (navUsersIcon) navUsersIcon.textContent = '';
        if (navUsersLabel) navUsersLabel.textContent = 'Data Petugas (Read-Only)';
        if (usersHeading) usersHeading.textContent = 'Data Petugas Security';
        if (usersSub) usersSub.textContent = 'Daftar anggota security lapangan & kontak WhatsApp (hanya baca)';
        if (adminNotice) adminNotice.classList.remove('hidden');
        if (usersActionTh) usersActionTh.textContent = 'Kontak WA';
    }

    // Export CSV visibility for admin depending on Super Admin's role matrix setting
    const exportBtn = document.getElementById('btn-export-csv');
    const roleCfg = perms[AdminState.currentUser?.role] || {};
    if (exportBtn && !isSA && roleCfg.export_reports === false) {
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
    const superAdminOnlyPages = ['roles', 'settings'];
    if (superAdminOnlyPages.includes(page) && !AdminState.isSuperAdmin) {
        showToast('Akses ditolak: Menu tersebut khusus Super Admin!', 'warning');
        page = 'dashboard';
    }

    AdminState.currentPage = page;
    if (window.location.hash.replace(/^#/, '') !== page) {
        history.replaceState(null, '', '#' + page);
    }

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
        'cuti-admin': 'Pengajuan Cuti, Izin & Tukar Shift',
        stats: 'Statistik & Rekapitulasi Bulanan',
        settings: 'Pengaturan Sistem & Kebijakan Privasi',
        profile: 'Profil Akun & Ubah Kata Sandi',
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
        case 'roles':
            loadRoles();
            loadRolePermissions().then(loadRolePermissionsUI);
            break;
        case 'reports': loadReports(); break;
        case 'cuti-admin': loadCutis(); break;
        case 'stats': loadStats(); break;
        case 'settings': loadSettings(); break;
        case 'profile': loadAdminProfile(); break;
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
    const toast = document.createElement('div');
    toast.className = `${colors[type] || colors.info} text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 toast-enter`;
    toast.innerHTML = `
        <span class="w-2 h-2 rounded-full bg-white/80 shrink-0"></span>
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
        'Kantor Pusat (Pool Bus)',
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
    syncRoleDropdowns();
}

/**
 * Role dropdowns follow the active role_permissions matrix (dynamic roles).
 */
function syncRoleDropdowns() {
    const map = AdminState.permissions || {};
    const entries = Object.entries(map);

    const filter = document.getElementById('user-role-filter');
    if (filter) {
        filter.innerHTML = '<option value="">Semua Role</option>' +
            entries.map(([key, cfg]) => `<option value="${escapeHtml(key)}">${escapeHtml(cfg.label || key)}</option>`).join('');
    }

    const select = document.getElementById('user-role');
    if (select) {
        const current = select.value;
        select.innerHTML = '<option value="">Pilih Role</option>' +
            entries.map(([key, cfg]) => `<option value="${escapeHtml(key)}">${escapeHtml(cfg.label || key)}</option>`).join('');
        if (current) select.value = current;
    }
}

/**
 * Saran divisi otomatis mengikuti role yang dipilih (tetap bisa diketik manual).
 */
function suggestedDivisiForRole(roleKey) {
    const key = String(roleKey || '').toLowerCase();
    if (key === 'hrd') return 'HRD';
    if (key === 'super_admin') return 'IT / ADMINISTRATOR';
    const cfg = (AdminState.permissions || {})[roleKey];
    if (cfg && cfg.dashboard_type === 'admin_panel') return 'OPERASIONAL';
    return 'SECURITY';
}

function bindDivisiToRole() {
    const select = document.getElementById('user-role');
    const input = document.getElementById('user-divisi');
    if (!select || !input || select.dataset.divisiSync === '1') return;
    select.dataset.divisiSync = '1';
    select.addEventListener('change', () => {
        const isAuto = !input.value.trim() || input.value === input.dataset.autoDivisi;
        if (!isAuto) return;
        const next = suggestedDivisiForRole(select.value);
        input.value = next;
        input.dataset.autoDivisi = next;
    });
}

const PERMISSION_ROWS = [
    { key: 'manage_users', label: 'Kelola User (Tambah / Edit / Reset Password / Hapus Akun)', locked: true, desc: 'Eksklusif Super Admin' },
    { key: 'manage_roles', label: 'Atur Matriks Hak Akses Role', locked: true, desc: 'Eksklusif Super Admin' },
    { key: 'view_audit_log', label: 'Lihat Audit Log Keamanan Sistem', locked: true, desc: 'Eksklusif Super Admin' },
    { key: 'manage_settings', label: 'Kelola Pengaturan Koridor & Sistem', locked: true, desc: 'Eksklusif Super Admin' },
    { key: 'backup_database', label: 'Download Backup Database SQLite', locked: true, desc: 'Eksklusif Super Admin' },
    { key: 'view_all_reports', label: 'Lihat Semua Laporan, Foto Bukti & GPS Koridor' },
    { key: 'verify_reports', label: 'Verifikasi & Tindak Lanjut Temuan Lapangan' },
    { key: 'export_reports', label: 'Export Rekap Laporan CSV / Cetak PDF' },
    { key: 'delete_reports', label: 'Hapus Permanen Laporan Patroli' },
    { key: 'submit_patrol', label: 'Kirim Laporan Patroli Lapangan + Foto + GPS' },
];

function loadRolePermissionsUI() {
    if (!AdminState.isSuperAdmin) return;
    const tbody = document.getElementById('role-permissions-body');
    const head = document.getElementById('role-permissions-head');
    if (!tbody) return;

    const perms = AdminState.permissions || { super_admin: {} };
    const roles = Object.entries(perms);

    if (head) {
        head.innerHTML = `
            <tr class="bg-slate-50 border-b border-slate-200 text-left">
                <th class="px-5 py-3.5 text-xs font-bold text-slate-600 uppercase">Fitur / Hak Akses</th>
                ${roles.map(([key, cfg]) => `<th class="px-4 py-3.5 text-xs font-bold uppercase text-center ${key === 'super_admin' ? 'text-purple-700' : 'text-slate-600'}">${escapeHtml(cfg.label || key)}</th>`).join('')}
            </tr>
        `;
    }

    if (roles.length <= 1) {
        tbody.innerHTML = `<tr><td colspan="2" class="px-4 py-8 text-center text-slate-500 text-sm">Belum ada role operasional. Buat role terlebih dahulu, lalu atur hak aksesnya di sini.</td></tr>`;
        return;
    }

    tbody.innerHTML = PERMISSION_ROWS.map(r => {
        const cells = roles.map(([key, cfg]) => {
            if (key === 'super_admin') {
                const val = !!cfg[r.key];
                return `<td class="px-4 py-3.5 text-center"><span class="inline-flex items-center justify-center px-2.5 py-1 rounded-full text-xs font-bold ${val ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-400'}">${val ? 'Penuh' : '—'}</span></td>`;
            }
            if (r.locked) {
                return '<td class="px-4 py-3.5 text-center"><span class="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-400">—</span></td>';
            }
            const checked = !!cfg[r.key];
            return `<td class="px-4 py-3.5 text-center"><input type="checkbox" data-role="${escapeHtml(key)}" data-perm="${r.key}" ${checked ? 'checked' : ''} class="w-4 h-4 accent-blue-600 cursor-pointer"></td>`;
        }).join('');

        return `
            <tr class="hover:bg-slate-50">
                <td class="px-5 py-3.5">
                    <p class="text-sm font-bold text-slate-900">${r.label}</p>
                    ${r.desc ? `<p class="text-[11px] text-purple-600 font-semibold">${r.desc}</p>` : ''}
                </td>
                ${cells}
            </tr>
        `;
    }).join('');
}

// ============================================================
// DYNAMIC ROLE CRUD (SUPER ADMIN ONLY)
// ============================================================
const ROLE_PERMISSION_CHECKBOXES = [
    'submit_patrol',
    'view_all_reports',
    'verify_reports',
    'approve_cuti',
    'export_reports',
    'delete_reports',
];

function slugifyRole(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_\s-]/g, '')
        .replace(/[\s-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
}

async function loadRoles() {
    if (!AdminState.isSuperAdmin) return;
    const grid = document.getElementById('roles-cards-grid');
    if (!grid) return;

    try {
        const res = await apiCall('GET', '/api/settings/roles');
        AdminState.roles = Array.isArray(res?.data) ? res.data : [];
        AdminState.rolePresets = res?.presets || {};
        renderRoleCards(AdminState.roles);
    } catch (err) {
        grid.innerHTML = `<div class="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm font-semibold text-red-700">Gagal memuat role: ${escapeHtml(err.message || '-')}</div>`;
    }
}

function renderRoleCards(roles) {
    const grid = document.getElementById('roles-cards-grid');
    if (!grid) return;

    if (!Array.isArray(roles) || roles.length === 0) {
        grid.innerHTML = '<div class="bg-white rounded-2xl border border-slate-200 p-6 text-sm text-slate-500">Belum ada role.</div>';
        return;
    }

    grid.innerHTML = roles.map(role => {
        const isSystem = role.key === 'super_admin';
        const perms = ROLE_PERMISSION_CHECKBOXES.filter(k => role[k]);
        return `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col gap-3">
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <p class="font-extrabold text-slate-900 truncate">${escapeHtml(role.label || role.key)}</p>
                        <p class="text-[11px] font-mono text-slate-500 mt-0.5">${escapeHtml(role.key)}</p>
                    </div>
                    <span class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${isSystem ? 'bg-purple-100 text-purple-800' : (role.dashboard_type === 'admin_panel' ? 'bg-teal-100 text-teal-800' : 'bg-blue-100 text-blue-800')}">
                        ${isSystem ? 'Sistem' : (role.dashboard_type === 'admin_panel' ? 'Panel Admin' : 'Lapangan')}
                    </span>
                </div>
                <p class="text-xs text-slate-600 leading-relaxed min-h-[32px]">${escapeHtml(role.description || 'Tanpa deskripsi.')}</p>
                <div class="flex flex-wrap gap-1.5">
                    <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">${role.user_count || 0} akun</span>
                    <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">${perms.length} izin fitur</span>
                </div>
                ${isSystem ? '<p class="text-[11px] text-purple-700 font-semibold">Role sistem terkunci penuh.</p>' : `
                <div class="flex gap-2 pt-1">
                    <button onclick="editRole('${escapeHtml(role.key)}')" class="flex-1 px-3 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors">Edit</button>
                    <button onclick="deleteRole('${escapeHtml(role.key)}')" class="flex-1 px-3 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-colors">Hapus</button>
                </div>`}
            </div>
        `;
    }).join('');
}

function openRoleModal(role = null) {
    if (!AdminState.isSuperAdmin) {
        showToast('Hanya Super Admin yang dapat mengelola role.', 'warning');
        return;
    }
    const form = document.getElementById('role-form');
    if (form) form.reset();

    const isEdit = !!role;
    document.getElementById('role-mode').value = isEdit ? 'edit' : 'create';
    document.getElementById('role-original-key').value = isEdit ? role.key : '';
    document.getElementById('role-modal-title').textContent = isEdit ? `Edit Role: ${role.label || role.key}` : 'Buat Role Baru';
    document.getElementById('role-label').value = isEdit ? (role.label || '') : '';

    const keyInput = document.getElementById('role-key');
    keyInput.value = isEdit ? (role.key || '') : '';
    keyInput.disabled = isEdit;
    keyInput.classList.toggle('bg-slate-100', isEdit);

    document.getElementById('role-desc').value = isEdit ? (role.description || '') : '';
    document.getElementById('role-dashboard-type').value = isEdit ? (role.dashboard_type || 'security_dashboard') : 'security_dashboard';

    ROLE_PERMISSION_CHECKBOXES.forEach(perm => {
        const cb = document.getElementById('role-perm-' + perm);
        if (cb) cb.checked = isEdit ? !!role[perm] : false;
    });

    const presetBar = document.getElementById('role-preset-bar');
    if (presetBar) presetBar.classList.toggle('hidden', isEdit);

    document.getElementById('modal-role').classList.remove('hidden');
}

function closeRoleModal() {
    document.getElementById('modal-role')?.classList.add('hidden');
}

function onRoleLabelInput() {
    if (document.getElementById('role-mode').value !== 'create') return;
    const label = document.getElementById('role-label').value;
    const keyInput = document.getElementById('role-key');
    if (keyInput && !keyInput.dataset.touched) keyInput.value = slugifyRole(label);
}

function applyRoleModalTemplate(name) {
    const presets = AdminState.rolePresets || (typeof ROLE_PRESET_TEMPLATES !== 'undefined' ? ROLE_PRESET_TEMPLATES : {});
    const tpl = name === 'blank' ? null : presets[name];

    document.getElementById('role-label').value = tpl ? (tpl.label || '') : '';
    document.getElementById('role-key').value = tpl ? name : '';
    document.getElementById('role-desc').value = tpl ? (tpl.description || '') : '';
    document.getElementById('role-dashboard-type').value = tpl
        ? (tpl.dashboard_type || 'security_dashboard')
        : 'security_dashboard';

    ROLE_PERMISSION_CHECKBOXES.forEach(perm => {
        const cb = document.getElementById('role-perm-' + perm);
        if (cb) cb.checked = tpl ? !!tpl[perm] : false;
    });
}

function editRole(key) {
    const role = AdminState.roles.find(r => r.key === key);
    if (role) openRoleModal(role);
}

async function saveRole(event) {
    event.preventDefault();
    if (!AdminState.isSuperAdmin) return;

    const mode = document.getElementById('role-mode').value;
    const originalKey = document.getElementById('role-original-key').value;
    const label = document.getElementById('role-label').value.trim();
    const key = slugifyRole(document.getElementById('role-key').value);
    const description = document.getElementById('role-desc').value.trim();
    const dashboardType = document.getElementById('role-dashboard-type').value;

    if (!label || label.length < 2) {
        showToast('Nama role minimal 2 karakter.', 'warning');
        return;
    }
    if (mode === 'create' && !/^[a-z][a-z0-9_]*$/.test(key)) {
        showToast('Kode role harus diawali huruf kecil (huruf kecil, angka, underscore).', 'warning');
        return;
    }

    const permissions = {};
    ROLE_PERMISSION_CHECKBOXES.forEach(perm => {
        permissions[perm] = !!document.getElementById('role-perm-' + perm)?.checked;
    });

    const payload = { label, description, dashboard_type: dashboardType, permissions };
    const btn = document.getElementById('role-submit-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }

    try {
        if (mode === 'edit') {
            await apiCall('PUT', `/api/settings/roles/${encodeURIComponent(originalKey)}`, payload);
            showToast(`Role "${label}" berhasil diperbarui.`, 'success');
        } else {
            await apiCall('POST', '/api/settings/roles', { ...payload, key });
            showToast(`Role "${label}" berhasil dibuat.`, 'success');
        }
        closeRoleModal();
        await Promise.allSettled([loadRoles(), loadRolePermissions()]);
        loadRolePermissionsUI();
        syncRoleDropdowns();
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan role.', 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Simpan Role'; }
    }
}

async function deleteRole(key) {
    if (!AdminState.isSuperAdmin) return;
    const role = AdminState.roles.find(r => r.key === key);
    if (!role) return;

    const confirmed = await showConfirmDialog(
        'Hapus Role',
        `Hapus role "${role.label || key}"? Role yang masih dipakai akun tidak dapat dihapus.`,
        'Hapus Role',
        'bg-red-600 hover:bg-red-700'
    );
    if (!confirmed) return;

    try {
        await apiCall('DELETE', `/api/settings/roles/${encodeURIComponent(key)}`);
        showToast(`Role "${role.label || key}" berhasil dihapus.`, 'success');
        await Promise.allSettled([loadRoles(), loadRolePermissions()]);
        loadRolePermissionsUI();
        syncRoleDropdowns();
    } catch (err) {
        showToast(err.message || 'Gagal menghapus role.', 'error');
    }
}

async function applyRolePresets() {
    if (!AdminState.isSuperAdmin) return;
    try {
        const res = await apiCall('POST', '/api/settings/roles/preset', {});
        showToast(res.message || 'Preset role diterapkan.', 'success');
        await Promise.allSettled([loadRoles(), loadRolePermissions()]);
        loadRolePermissionsUI();
        syncRoleDropdowns();
    } catch (err) {
        showToast(err.message || 'Gagal menerapkan preset role.', 'error');
    }
}

async function resetRoleStructure() {
    if (!AdminState.isSuperAdmin) return;
    const confirmed = await showConfirmDialog(
        'Reset Struktur Role',
        'Reset seluruh role ke kondisi awal Production (hanya Super Admin). Akun non-Super Admin harus sudah dihapus terlebih dahulu.',
        'Reset Role',
        'bg-red-600 hover:bg-red-700'
    );
    if (!confirmed) return;

    try {
        const res = await apiCall('POST', '/api/settings/roles/reset', {});
        showToast(res.message || 'Struktur role direset.', 'success');
        await Promise.allSettled([loadRoles(), loadRolePermissions()]);
        loadRolePermissionsUI();
        syncRoleDropdowns();
    } catch (err) {
        showToast(err.message || 'Gagal mereset role.', 'error');
    }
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
            <span class="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">${photos.length} foto</span>
        </div>
    `;
}

function renderGpsCell(r) {
    if (r.gps_dilewati) {
        return '<span class="text-[11px] font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded-full whitespace-nowrap">Dilewati</span>';
    }
    if (r.gps_lat && Number(r.gps_lat) !== 0 && r.gps_lng && Number(r.gps_lng) !== 0) {
        const lat = Number(r.gps_lat).toFixed(5);
        const lng = Number(r.gps_lng).toFixed(5);
        const mapsUrl = `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}`;
        return `
            <a href="${mapsUrl}" target="_blank" onclick="event.stopPropagation()"
               class="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full whitespace-nowrap transition"
               title="Koordinat: ${lat}, ${lng}">
                Maps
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
            const securityCount = users.filter(u => u.role !== 'super_admin' && AdminState.permissions?.[u.role]?.dashboard_type !== 'admin_panel').length;
            document.getElementById('stat-total-security').textContent = securityCount;
            populatePetugasFilter();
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
                        <p class="text-xs text-slate-500 truncate max-w-[180px]">${escapeHtml(r.titik || '-')}</p>
                    </td>
                    <td class="px-4 py-3">${renderPhotosThumbCell(r)}</td>
                    <td class="px-4 py-3">${renderGpsCell(r)}</td>
                    <td class="px-4 py-3">
                        <span class="px-2.5 py-1 rounded-full text-xs font-bold ${r.status === 'aman' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                            ${r.status === 'aman' ? 'AMAN' : 'TEMUAN'}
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

        // Non Super Admin roles only monitor field officers, never other admin-panel accounts.
        if (!AdminState.isSuperAdmin) {
            AdminState.users = AdminState.users.filter(u => AdminState.permissions?.[u.role]?.dashboard_type !== 'admin_panel');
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
    const isAdminPanel = (u) => u.role === 'super_admin' || AdminState.permissions?.[u.role]?.dashboard_type === 'admin_panel';
    setCnt('count-all-users', users.length);
    setCnt('count-superadmin', users.filter(u => u.role === 'super_admin').length);
    setCnt('count-admin', users.filter(u => u.role !== 'super_admin' && isAdminPanel(u)).length);
    setCnt('count-security', users.filter(u => !isAdminPanel(u)).length);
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
        const roleLabelText = AdminState.permissions?.[u.role]?.label || (u.role === 'super_admin' ? 'Super Admin' : u.role);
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
                <div class="flex flex-wrap items-center justify-center gap-1">
                    <button onclick="editUser('${uid}')" class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold transition-colors">Edit</button>
                    <button onclick="toggleUserActive('${uid}', ${isActive})" ${isSelf ? 'disabled title="Akun sendiri"' : ''} class="px-2.5 py-1.5 rounded-lg ${isSelf ? 'opacity-40 cursor-not-allowed' : (isActive ? 'bg-orange-50 hover:bg-orange-100 text-orange-700' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700')} text-[11px] font-bold transition-colors">
                        ${isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button onclick="deleteUser('${uid}')" ${isSelf ? 'disabled title="Tidak bisa hapus akun sendiri"' : ''} class="px-2.5 py-1.5 rounded-lg ${isSelf ? 'opacity-40 cursor-not-allowed' : 'bg-red-50 hover:bg-red-100 text-red-700'} text-[11px] font-bold transition-colors">Hapus</button>
                </div>
            `;
        } else {
            const waNumber = noHp ? noHp.replace(/^0/, '62').replace(/\D/g, '') : '';
            const waBtn = waNumber
                ? `<a href="https://wa.me/${waNumber}" target="_blank" class="inline-flex items-center px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold">WA Petugas</a>`
                : '';
            const canReset = AdminState.isAdminPanel && u.role !== 'super_admin';
            const detailBtn = canReset
                ? `<button onclick="editUser('${uid}')" class="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-bold transition-colors">Detail &amp; Reset Sandi</button>`
                : '';
            actionCellHtml = `<div class="flex flex-wrap items-center justify-center gap-1">${detailBtn}${waBtn}${!canReset && !waBtn ? '<span class="text-xs text-slate-400">Read-Only</span>' : ''}</div>`;
        }

        return `
            <tr class="border-t border-slate-100 hover:bg-slate-50 transition-colors">
                <td class="px-4 py-3 text-sm text-slate-500">${i + 1}</td>
                <td class="px-4 py-3 text-sm font-bold text-slate-900">${escapeHtml(u.username || '-')} ${isSelf ? '<span class="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded ml-1">Anda</span>' : ''}</td>
                <td class="px-4 py-3 text-sm font-medium text-slate-800">${escapeHtml(nama)}</td>
                <td class="px-4 py-3">
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold ${roleColors[u.role] || 'bg-slate-100 text-slate-700'}">
                        ${escapeHtml(roleLabelText || '-')}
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

async function openUserModal(user = null) {
    const canResetTarget = !!user && canResetUserPassword(user.role);
    if (!AdminState.isSuperAdmin && !canResetTarget) {
        showToast('Hanya Super Admin yang dapat mengelola user/role.', 'warning');
        return;
    }
    AdminState.editingUser = user || null;
    const modal = document.getElementById('modal-user');
    const title = document.getElementById('user-modal-title');
    const passwordField = document.getElementById('password-field');
    const passwordInput = document.getElementById('user-password');
    const usernameInput = document.getElementById('user-username');
    const form = document.getElementById('user-form');

    if (!modal) return;
    if (form) form.reset();
    document.getElementById('user-id').value = '';

    // Make sure the role list is the latest one from the role matrix
    if (!AdminState.permissions || Object.keys(AdminState.permissions).length === 0) await loadRolePermissions();
    syncRoleDropdowns();

    const hint = document.getElementById('no-other-roles-hint');
    if (hint) {
        const customRoles = Object.keys(AdminState.permissions || {}).filter(k => k !== 'super_admin');
        hint.classList.toggle('hidden', customRoles.length > 0);
    }

    const resetSection = document.getElementById('user-reset-section');
    const submitBtn = document.getElementById('user-submit-btn');

    if (user) {
        const limitedView = !AdminState.isSuperAdmin;
        title.textContent = limitedView ? 'Detail Petugas & Reset Sandi' : 'Edit User & Role';
        passwordField.classList.add('hidden');
        passwordInput.removeAttribute('required');
        usernameInput.readOnly = true;
        usernameInput.classList.add('bg-slate-100');
        document.getElementById('user-id').value = user.id || user._id;
        usernameInput.value = user.username || '';
        document.getElementById('user-nama').value = user.nama_lengkap || user.nama || '';
        document.getElementById('user-noid').value = user.no_id_karyawan || '';
        document.getElementById('user-divisi').value = user.divisi || 'SECURITY';
        document.getElementById('user-role').value = user.role || '';
        document.getElementById('user-nohp').value = user.no_hp || user.noHp || '';
        document.getElementById('user-koridor').value = user.koridor_default || user.koridor || '';

        // Non Super Admin may only view the data and reset the password here.
        ['user-nama', 'user-noid', 'user-divisi', 'user-nohp'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.readOnly = limitedView;
        });
        ['user-role', 'user-koridor'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = limitedView;
        });
        if (submitBtn) submitBtn.classList.toggle('hidden', limitedView);

        const showReset = canResetUserPassword(user.role);
        if (resetSection) resetSection.classList.toggle('hidden', !showReset);
        if (showReset) {
            const defEl = document.getElementById('user-reset-default');
            if (defEl) defEl.textContent = 'Memuat…';
            loadResetPasswordDefault().then(def => {
                const el = document.getElementById('user-reset-default');
                if (el) el.textContent = def;
            });
        }
    } else {
        title.textContent = 'Tambah User Baru';
        passwordField.classList.remove('hidden');
        passwordInput.setAttribute('required', 'required');
        usernameInput.readOnly = false;
        usernameInput.classList.remove('bg-slate-100');
        ['user-nama', 'user-noid', 'user-divisi', 'user-nohp'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.readOnly = false;
        });
        ['user-role', 'user-koridor'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = false;
        });
        if (submitBtn) submitBtn.classList.remove('hidden');
        if (resetSection) resetSection.classList.add('hidden');
        const divisiInput = document.getElementById('user-divisi');
        divisiInput.value = '';
        delete divisiInput.dataset.autoDivisi;
    }

    bindDivisiToRole();
    modal.classList.remove('hidden');
}

function closeUserModal() {
    document.getElementById('modal-user')?.classList.add('hidden');
}

function editUser(userId) {
    const user = AdminState.users.find(u => String(u.id || u._id) === String(userId));
    if (!user) {
        showToast('Data user tidak ditemukan. Muat ulang daftar user.', 'warning');
        return;
    }
    openUserModal(user);
}

async function saveUser(event) {
    event.preventDefault();
    if (!AdminState.isSuperAdmin) return;

    const userId = document.getElementById('user-id').value;
    const data = {
        username: document.getElementById('user-username').value.trim(),
        nama_lengkap: document.getElementById('user-nama').value.trim(),
        no_id_karyawan: document.getElementById('user-noid').value.trim(),
        divisi: document.getElementById('user-divisi').value.trim() || suggestedDivisiForRole(document.getElementById('user-role').value),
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
    const target = AdminState.users.find(u => String(u.id || u._id) === String(userId));
    userName = userName || target?.nama_lengkap || target?.username || 'ini';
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

async function resetPasswordFromEditModal() {
    const user = AdminState.editingUser;
    if (!user || !canResetUserPassword(user.role)) return;

    const confirmed = await showConfirmDialog(
        'Reset Sandi Petugas',
        `Sandi akun "${user.username}" akan diganti sandi sementara standar. Data user lain tidak berubah. Lanjutkan?`,
        'Reset Sandi',
        'bg-amber-600 hover:bg-amber-700'
    );
    if (!confirmed) return;

    const btn = document.getElementById('user-reset-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Memproses...'; }

    try {
        const res = await apiCall('PUT', `/api/users/${user.id || user._id}/reset-password`, { use_default_password: true });
        const tempPassword = res?.data?.temporary_password || await loadResetPasswordDefault(true);
        showResetPasswordResult(user.nama_lengkap || user.username, tempPassword);
        await loadUsers();
    } catch (err) {
        showToast(err.message || 'Gagal reset password', 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Reset Sandi ke Sandi Sementara'; }
    }
}

function canResetUserPassword(targetRole) {
    if (AdminState.isSuperAdmin) return true;
    return AdminState.isAdminPanel && targetRole !== 'super_admin';
}

async function loadResetPasswordDefault(force = false) {
    if (AdminState.resetPasswordDefault && !force) return AdminState.resetPasswordDefault;
    try {
        const res = await apiCall('GET', '/api/settings/reset-password');
        AdminState.resetPasswordDefault = res?.data?.default_password || 'Banyumas#2026';
    } catch {
        AdminState.resetPasswordDefault = AdminState.resetPasswordDefault || 'Banyumas#2026';
    }
    return AdminState.resetPasswordDefault;
}

function toggleResetDefaultPassword() {
    const useDefault = !!document.getElementById('reset-use-default')?.checked;
    document.getElementById('reset-manual-fields')?.classList.toggle('hidden', useDefault);
    ['reset-password', 'reset-password-confirm'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = useDefault;
    });
}

async function openResetPasswordModal(userId, userName) {
    if (!AdminState.isAdminPanel && !AdminState.isSuperAdmin) return;
    const target = AdminState.users.find(u => String(u.id) === String(userId));
    if (!canResetUserPassword(target?.role || 'security')) {
        showToast('Hanya Super Admin yang dapat mereset sandi akun Super Admin.', 'warning');
        return;
    }
    document.getElementById('reset-user-id').value = userId;
    document.getElementById('reset-user-name').textContent = userName;
    document.getElementById('reset-password').value = '';
    document.getElementById('reset-password-confirm').value = '';
    const useDefaultEl = document.getElementById('reset-use-default');
    if (useDefaultEl) useDefaultEl.checked = true;
    const defEl = document.getElementById('reset-default-value');
    if (defEl) defEl.textContent = 'Memuat…';
    toggleResetDefaultPassword();
    document.getElementById('modal-reset-password').classList.remove('hidden');
    const def = await loadResetPasswordDefault();
    if (defEl) defEl.textContent = def;
}

function closeResetPasswordModal() {
    document.getElementById('modal-reset-password').classList.add('hidden');
}

function showResetPasswordResult(userName, password) {
    document.getElementById('reset-result-user').textContent = userName || '-';
    document.getElementById('reset-result-password').textContent = password || '-';
    document.getElementById('modal-reset-password-result').classList.remove('hidden');
}

function closeResetPasswordResult() {
    document.getElementById('modal-reset-password-result').classList.add('hidden');
}

async function copyResetResultPassword() {
    const password = document.getElementById('reset-result-password')?.textContent || '';
    if (!password || password === '-') return;
    try {
        await navigator.clipboard.writeText(password);
        showToast('Sandi sementara disalin.', 'success');
    } catch {
        showToast('Gagal menyalin. Catat sandi secara manual.', 'warning');
    }
}

async function submitResetPassword(event) {
    event.preventDefault();
    const userId = document.getElementById('reset-user-id').value;
    const useDefault = !!document.getElementById('reset-use-default')?.checked;
    const password = document.getElementById('reset-password').value;
    const confirmPassword = document.getElementById('reset-password-confirm').value;

    if (!useDefault) {
        if (password !== confirmPassword) {
            showToast('Konfirmasi password tidak cocok', 'warning');
            return;
        }
        if (password.length < 6) {
            showToast('Password minimal 6 karakter', 'warning');
            return;
        }
    }

    try {
        const payload = useDefault ? { use_default_password: true } : { password };
        const res = await apiCall('PUT', `/api/users/${userId}/reset-password`, payload);
        const tempPassword = res?.data?.temporary_password || password || await loadResetPasswordDefault(true);
        const targetName = document.getElementById('reset-user-name')?.textContent || '';
        closeResetPasswordModal();
        showResetPasswordResult(targetName, tempPassword);
        await loadUsers();
    } catch (err) {
        showToast(err.message || 'Gagal reset password', 'error');
    }
}

// ============================================================
// IMPORT USER (CSV)
// ============================================================
const IMPORT_USER_HEADER = 'username,password,nama_lengkap,role,no_id_karyawan,divisi,jabatan,no_hp,koridor_default,shift_default';

function normalizeImportHeader(header) {
    return String(header || '')
        .toLowerCase()
        .replace(/^\uFEFF/, '')
        .replace(/[\s\-]+/g, '_')
        .replace(/[^a-z0-9_]/g, '')
        .replace(/^_+|_+$/g, '');
}

function normalizeRoleText(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

/**
 * HRD may write either the role code ("security") or its name
 * ("Petugas Security") in the CSV. Match both against the role matrix.
 */
function resolveRoleKeyFromInput(value, roleMap) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (roleMap && roleMap[raw]) return raw;

    const wanted = normalizeRoleText(raw);
    if (!wanted) return '';

    for (const [key, cfg] of Object.entries(roleMap || {})) {
        if (normalizeRoleText(key) === wanted) return key;
        if (cfg && normalizeRoleText(cfg.label) === wanted) return key;
    }
    return '';
}

/**
 * Small CSV parser: supports comma or semicolon separators, quoted fields,
 * Excel's "sep=;" hint line, BOM and CRLF line endings.
 */
function parseCsvRows(text) {
    let raw = String(text || '').replace(/^\uFEFF/, '');
    if (!raw.trim()) return [];

    let delimiter = ',';
    const sepHint = raw.match(/^sep=(.)\r?\n/i);
    if (sepHint) {
        delimiter = sepHint[1];
        raw = raw.slice(sepHint[0].length);
    } else {
        const firstLine = raw.split(/\r?\n/)[0] || '';
        const commas = (firstLine.match(/,/g) || []).length;
        const semicolons = (firstLine.match(/;/g) || []).length;
        if (semicolons > commas) delimiter = ';';
    }

    const records = [];
    let field = '';
    let record = [];
    let inQuotes = false;

    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (inQuotes) {
            if (ch === '"') {
                if (raw[i + 1] === '"') { field += '"'; i++; }
                else inQuotes = false;
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === delimiter) {
            record.push(field);
            field = '';
        } else if (ch === '\n') {
            record.push(field);
            field = '';
            records.push(record);
            record = [];
        } else if (ch !== '\r') {
            field += ch;
        }
    }
    if (field.length || record.length) {
        record.push(field);
        records.push(record);
    }

    const rows = records.filter(cells => cells.some(c => String(c).trim() !== ''));
    if (rows.length < 2) return [];

    const headers = rows[0].map(normalizeImportHeader);
    return rows.slice(1).map((cells, index) => {
        const obj = { __line: index + 2 };
        headers.forEach((header, i) => {
            if (header) obj[header] = String(cells[i] ?? '').trim();
        });
        return obj;
    });
}

async function openImportUsersModal() {
    if (!AdminState.isSuperAdmin) {
        showToast('Hanya Super Admin yang dapat mengimpor data user.', 'warning');
        return;
    }

    AdminState.importRows = [];
    const fileInput = document.getElementById('import-user-file');
    if (fileInput) fileInput.value = '';
    const nameEl = document.getElementById('import-user-filename');
    if (nameEl) nameEl.textContent = 'Belum ada file dipilih';
    document.getElementById('import-preview')?.classList.add('hidden');
    const resultEl = document.getElementById('import-result');
    if (resultEl) { resultEl.classList.add('hidden'); resultEl.innerHTML = ''; }
    const progressEl = document.getElementById('import-progress');
    if (progressEl) { progressEl.classList.add('hidden'); progressEl.textContent = ''; }
    const submitBtn = document.getElementById('import-submit-btn');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Import Sekarang'; }

    if (!AdminState.permissions || Object.keys(AdminState.permissions).length === 0) {
        await loadRolePermissions();
    }
    const hint = document.getElementById('import-role-hint');
    if (hint) {
        const map = AdminState.permissions || {};
        const roleKeys = Object.keys(map);
        hint.textContent = roleKeys.length
            ? `Role tersedia: ${roleKeys.map(k => `${k} (${map[k]?.label || k})`).join(', ')}.`
            : 'Belum ada role tambahan — buat role terlebih dahulu di menu Kelola Role.';
    }

    document.getElementById('modal-import-users')?.classList.remove('hidden');
}

function closeImportUsersModal() {
    document.getElementById('modal-import-users')?.classList.add('hidden');
}

async function handleImportUsersFile(input) {
    const file = input?.files?.[0];
    const nameEl = document.getElementById('import-user-filename');
    const previewEl = document.getElementById('import-preview');
    const resultEl = document.getElementById('import-result');
    const progressEl = document.getElementById('import-progress');
    const submitBtn = document.getElementById('import-submit-btn');

    AdminState.importRows = [];
    if (submitBtn) submitBtn.disabled = true;
    if (resultEl) { resultEl.classList.add('hidden'); resultEl.innerHTML = ''; }
    if (progressEl) { progressEl.classList.add('hidden'); progressEl.textContent = ''; }

    if (!file) {
        if (nameEl) nameEl.textContent = 'Belum ada file dipilih';
        if (previewEl) previewEl.classList.add('hidden');
        return;
    }
    if (nameEl) nameEl.textContent = file.name;

    try {
        const parsed = parseCsvRows(await file.text());
        if (!parsed.length) {
            if (previewEl) previewEl.classList.add('hidden');
            showToast('File CSV kosong atau tidak memiliki baris data.', 'warning');
            return;
        }

        if (!AdminState.permissions || Object.keys(AdminState.permissions).length === 0) {
            await loadRolePermissions();
        }
        const roleMap = AdminState.permissions || {};
        const existingUsernames = new Set((AdminState.users || []).map(u => String(u.username || '').toLowerCase()));
        const seen = new Set();

        const rows = parsed.map(r => {
            const roleInput = (r.role || r.kode_role || '').trim();
            const resolvedRole = resolveRoleKeyFromInput(roleInput, roleMap);
            const row = {
                __line: r.__line,
                username: (r.username || '').trim(),
                nama_lengkap: (r.nama_lengkap || r.nama || '').trim(),
                role: resolvedRole || roleInput,
                role_input: roleInput,
                password: (r.password || '').trim(),
                no_id_karyawan: (r.no_id_karyawan || r.id_karyawan || r.noid || '').trim(),
                divisi: (r.divisi || '').trim(),
                jabatan: (r.jabatan || '').trim(),
                no_hp: (r.no_hp || r.nohp || r.hp || r.telepon || '').trim(),
                koridor_default: (r.koridor_default || r.koridor || '').trim(),
                shift_default: (r.shift_default || r.shift || '').trim(),
                error: '',
            };

            if (!row.username) row.error = 'Username wajib diisi.';
            else if (!/^[a-zA-Z0-9_]{3,50}$/.test(row.username)) row.error = 'Username 3-50 karakter (huruf/angka/underscore).';
            else if (!row.nama_lengkap || row.nama_lengkap.length < 2) row.error = 'Nama lengkap wajib diisi.';
            else if (row.nama_lengkap.length > 100) row.error = 'Nama lengkap maksimal 100 karakter.';
            else if (!row.role_input) row.error = 'Role wajib diisi.';
            else if (!resolvedRole) row.error = `Role "${row.role_input}" tidak dikenali (pakai kode atau nama role).`;
            else if (row.password && row.password.length < 6) row.error = 'Password minimal 6 karakter.';
            else if (existingUsernames.has(row.username.toLowerCase())) row.error = 'Username sudah digunakan.';
            else if (seen.has(row.username.toLowerCase())) row.error = 'Username duplikat di dalam file.';

            if (!row.error) seen.add(row.username.toLowerCase());
            return row;
        });

        AdminState.importRows = rows;
        renderImportPreview(rows);
        if (previewEl) previewEl.classList.remove('hidden');
        if (submitBtn) submitBtn.disabled = rows.filter(r => !r.error).length === 0;
    } catch (err) {
        if (previewEl) previewEl.classList.add('hidden');
        showToast(err.message || 'Gagal membaca file CSV.', 'error');
    }
}

function renderImportPreview(rows) {
    const summary = document.getElementById('import-preview-summary');
    const tbody = document.getElementById('import-preview-body');
    if (!tbody) return;

    const valid = rows.filter(r => !r.error).length;
    if (summary) {
        summary.textContent = `${rows.length} baris terbaca — ${valid} siap diimpor, ${rows.length - valid} bermasalah.`;
        summary.className = `text-sm font-bold mb-2 ${valid ? 'text-slate-700' : 'text-red-600'}`;
    }

    tbody.innerHTML = rows.map(r => {
        const status = r.error
            ? `<span class="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">${escapeHtml(r.error)}</span>`
            : '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">Siap</span>';
        return `
            <tr class="border-t border-slate-100">
                <td class="px-3 py-2 text-slate-500">${r.__line}</td>
                <td class="px-3 py-2 font-bold text-slate-800">${escapeHtml(r.username || '-')}</td>
                <td class="px-3 py-2 text-slate-700">${escapeHtml(r.nama_lengkap || '-')}</td>
                <td class="px-3 py-2 text-slate-700">${escapeHtml(r.role || '-')}</td>
                <td class="px-3 py-2">${status}</td>
            </tr>
        `;
    }).join('');
}

function renderImportResult(data) {
    const el = document.getElementById('import-result');
    if (!el) return;

    const created = data?.created || [];
    const skipped = data?.skipped || [];
    const tempPass = data?.temporary_password;

    el.innerHTML = `
        <div class="rounded-xl border ${created.length ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'} p-3.5 text-xs">
            <p class="font-extrabold ${created.length ? 'text-emerald-800' : 'text-amber-800'} mb-1">Hasil Import</p>
            <p class="text-slate-700">${created.length} akun dibuat, ${skipped.length} baris dilewati.</p>
            ${created.some(u => u.must_change_password) && tempPass ? `<p class="mt-1 text-slate-700">Sandi sementara: <span class="font-mono font-bold">${escapeHtml(tempPass)}</span> — petugas wajib menggantinya saat login pertama.</p>` : ''}
        </div>
        ${skipped.length ? `
            <div class="mt-3 border border-slate-200 rounded-xl overflow-hidden">
                <table class="w-full text-xs">
                    <thead class="bg-slate-50">
                        <tr class="text-left">
                            <th class="px-3 py-2 font-bold text-slate-600">Baris</th>
                            <th class="px-3 py-2 font-bold text-slate-600">Username</th>
                            <th class="px-3 py-2 font-bold text-slate-600">Alasan</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${skipped.map(s => `
                            <tr class="border-t border-slate-100">
                                <td class="px-3 py-2 text-slate-500">${s.line}</td>
                                <td class="px-3 py-2 font-bold text-slate-800">${escapeHtml(s.username || '-')}</td>
                                <td class="px-3 py-2 text-red-700">${escapeHtml(s.reason || '-')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        ` : ''}
    `;
    el.classList.remove('hidden');
}

async function submitImportUsers() {
    const rows = (AdminState.importRows || []).filter(r => !r.error);
    if (!rows.length) {
        showToast('Tidak ada baris valid untuk diimpor.', 'warning');
        return;
    }

    const btn = document.getElementById('import-submit-btn');
    const progress = document.getElementById('import-progress');
    if (btn) { btn.disabled = true; btn.textContent = 'Mengimpor...'; }
    if (progress) { progress.classList.remove('hidden'); progress.textContent = `Mengimpor ${rows.length} akun...`; }

    try {
        const res = await apiCall('POST', '/api/users/import', {
            users: rows.map(r => ({
                line: r.__line,
                username: r.username,
                nama_lengkap: r.nama_lengkap,
                role: r.role,
                password: r.password,
                no_id_karyawan: r.no_id_karyawan,
                divisi: r.divisi,
                jabatan: r.jabatan,
                no_hp: r.no_hp,
                koridor_default: r.koridor_default,
                shift_default: r.shift_default,
            })),
        });

        renderImportResult(res?.data || {});
        showToast(res?.message || 'Import selesai.', (res?.data?.created_count || 0) > 0 ? 'success' : 'warning', 9000);

        AdminState.importRows = [];
        document.getElementById('import-preview')?.classList.add('hidden');
        const fileInput = document.getElementById('import-user-file');
        if (fileInput) fileInput.value = '';
        const nameEl = document.getElementById('import-user-filename');
        if (nameEl) nameEl.textContent = 'Belum ada file dipilih';

        await loadUsers();
    } catch (err) {
        showToast(err.message || 'Gagal mengimpor data user.', 'error', 9000);
        if (btn) btn.disabled = false;
    } finally {
        if (progress) progress.classList.add('hidden');
        if (btn) btn.textContent = 'Import Sekarang';
    }
}

function downloadUserImportTemplate() {
    const sample = 'budi.santoso,,Budi Santoso,security,,,,081234567890,Kantor Pusat (Pool Bus),Pagi';
    const blob = new Blob([`\uFEFF${IMPORT_USER_HEADER}\r\n${sample}\r\n`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template-import-user.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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
    const roleKey = AdminState.currentUser?.role;
    return !!(roleKey && AdminState.permissions?.[roleKey]?.delete_reports);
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
    renderReportsPrintDoc();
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
                ? '<span class="block mt-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">TL Selesai</span>'
                : tlStatus === 'proses'
                    ? '<span class="block mt-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">TL Diproses</span>'
                    : '<span class="block mt-1 text-[10px] font-bold text-red-700 bg-red-50 px-1.5 py-0.5 rounded">Belum TL</span>')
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
                    <p class="text-xs text-slate-600 max-w-[190px] truncate">${escapeHtml(r.titik || '-')}</p>
                </td>
                <td class="px-3 py-3">${renderPhotosThumbCell(r)}</td>
                <td class="px-3 py-3">${renderGpsCell(r)}</td>
                <td class="px-3 py-3">
                    <span class="px-2.5 py-1 rounded-full text-xs font-bold ${r.status === 'aman' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                        ${r.status === 'aman' ? 'AMAN' : 'TEMUAN'}
                    </span>
                    ${tlBadge}
                </td>
                <td class="px-3 py-3 no-print" onclick="event.stopPropagation()">
                    <div class="flex items-center justify-center gap-1">
                        <button onclick="showReportDetail('${id}')" class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold transition-colors">Detail</button>
                        <button onclick="shareAdminReportWA('${id}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition-colors">WA</button>
                        ${allowDelete ? `<button onclick="deleteReport('${id}')" class="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold transition-colors">Hapus</button>` : ''}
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
        btn.textContent = `Hapus Terpilih (${AdminState.selectedReports.size})`;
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
                    <span class="absolute bottom-1.5 right-1.5 bg-black/70 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">Foto ${idx + 1}</span>
                </div>
            `).join('')}
           </div>`
        : '<p class="text-xs text-slate-400 italic mt-1">Tidak ada foto bukti terlampir.</p>';

    const statusBadge = r.status === 'aman'
        ? '<span class="px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800">KONDISI AMAN</span>'
        : '<span class="px-3 py-1 rounded-full text-xs font-extrabold bg-red-100 text-red-800">ADA TEMUAN</span>';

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
                        <p class="text-xs text-slate-600 mt-0.5">${formatDateTime(getReportTime(r))} • Shift ${escapeHtml(r.shift || '-')} (${escapeHtml(r.jam_shift || '-')})</p>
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
                    <p class="text-sm font-extrabold text-slate-900 mt-0.5">${escapeHtml(r.titik || '-')}</p>
                </div>
            </div>

            <!-- GPS Evidence Box -->
            <div class="${hasGps ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'} border rounded-xl p-3.5">
                <p class="text-[11px] font-bold uppercase ${hasGps ? 'text-emerald-800' : 'text-amber-800'}">Bukti Kehadiran GPS</p>
                ${hasGps
                    ? `<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                        <div>
                            <p class="text-sm font-extrabold text-slate-900">${Number(r.gps_lat).toFixed(6)}, ${Number(r.gps_lng).toFixed(6)}</p>
                            <p class="text-xs text-slate-600">Akurasi ±${Math.round(r.gps_akurasi || 0)} meter</p>
                        </div>
                        <div class="flex gap-2">
                            <a href="${mapsUrl}" target="_blank" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold">Buka Google Maps</a>
                            <button onclick="navigator.clipboard.writeText('${mapsUrl}').then(() => showToast('Link Maps dicopy!', 'success'))" class="px-3 py-2 bg-white border border-emerald-300 text-emerald-800 rounded-xl text-xs font-bold">📋 Copy Pin</button>
                        </div>
                       </div>`
                    : '<p class="text-xs font-bold text-amber-800 mt-1">⏭️ GPS dilewati oleh petugas saat pengiriman laporan.</p>'
                }
            </div>

            <!-- Items Cek & Catatan -->
            <div>
                <p class="text-xs font-bold text-slate-600 uppercase mb-1.5">Item Pengecekan</p>
                <div class="flex flex-wrap gap-1.5">
                    ${items.length ? items.map(it => `<span class="bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full text-xs font-bold">${escapeHtml(it)}</span>`).join('') : '<span class="text-xs text-slate-400">-</span>'}
                </div>
            </div>

            <div>
                <p class="text-xs font-bold text-slate-600 uppercase mb-1">Catatan Petugas</p>
                <p class="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium">${escapeHtml(r.catatan || r.keterangan || 'Tidak ada catatan')}</p>
            </div>

            <!-- Galeri Foto Bukti -->
            <div>
                <p class="text-xs font-bold text-slate-600 uppercase">Foto Bukti Lapangan (${photos.length} foto - klik untuk perbesar)</p>
                ${photosHtml}
            </div>

            <!-- Verifikasi / Tindak Lanjut -->
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <p class="text-xs font-extrabold text-slate-800 uppercase mb-2">Tindak Lanjut & Verifikasi Pengawas</p>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select id="tl-status-select" class="px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold bg-white">
                        <option value="belum" ${r.tindak_lanjut_status === 'belum' ? 'selected' : ''}>⏳ Belum Ditangani</option>
                        <option value="proses" ${r.tindak_lanjut_status === 'proses' ? 'selected' : ''}>Sedang Diproses</option>
                        <option value="selesai" ${r.tindak_lanjut_status === 'selesai' ? 'selected' : ''}>Selesai Ditindaklanjuti</option>
                    </select>
                    <input type="text" id="tl-catatan-input" value="${escapeHtml(r.tindak_lanjut_catatan || '')}" placeholder="Catatan tindak lanjut..." class="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white">
                </div>
                <div class="flex items-center justify-between mt-2">
                    <p class="text-[11px] text-slate-500">${r.tindak_lanjut_oleh ? `Terakhir diperbarui oleh: ${escapeHtml(r.tindak_lanjut_oleh)}` : 'Belum diverifikasi'}</p>
                    <button onclick="saveTindakLanjut('${rid}')" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold">Simpan Verifikasi</button>
                </div>
            </div>

            <!-- Share Actions -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                <button onclick="shareAdminReportWA('${rid}')" class="px-4 py-3 bg-[#25D366] hover:bg-emerald-500 text-slate-900 rounded-xl text-sm font-extrabold shadow-sm">
                    Share Laporan + Foto + GPS ke WA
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
// CUTI / IZIN / TUKAR SHIFT MANAGEMENT (ADMIN & SUPER ADMIN)
// ============================================================
async function loadCutis() {
    const tbody = document.getElementById('cuti-admin-table-body');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Memuat pengajuan cuti/izin...</td></tr>';

    try {
        const bulan = document.getElementById('cuti-month-filter')?.value || '';
        const res = await apiCall('GET', '/api/cuti', bulan ? { bulan, limit: 200 } : { limit: 200 });
        AdminState.cutis = Array.isArray(res?.data) ? res.data : [];

        const setCnt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setCnt('cuti-stat-total', AdminState.cutis.length);
        setCnt('cuti-stat-pending', AdminState.cutis.filter(c => c.status === 'menunggu').length);
        setCnt('cuti-stat-approved', AdminState.cutis.filter(c => c.status === 'disetujui').length);
        setCnt('cuti-stat-rejected', AdminState.cutis.filter(c => c.status === 'ditolak').length);

        filterCutis();
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" class="px-4 py-8 text-center text-red-500">${escapeHtml(err.message || 'Gagal memuat pengajuan cuti')}</td></tr>`;
    }
}

function filterCutis() {
    const q = (document.getElementById('cuti-search')?.value || '').toLowerCase();
    const jenis = document.getElementById('cuti-jenis-filter')?.value || '';
    const status = document.getElementById('cuti-status-filter')?.value || '';

    AdminState.filteredCutis = AdminState.cutis.filter(c => {
        const matchQ = !q ||
            (c.pemohon_nama || '').toLowerCase().includes(q) ||
            (c.pemohon_no_id || '').toLowerCase().includes(q) ||
            (c.alasan || '').toLowerCase().includes(q);
        const matchJenis = !jenis || c.jenis_permohonan === jenis;
        const matchStatus = !status || c.status === status;
        return matchQ && matchJenis && matchStatus;
    });

    renderCutiTable();
}

function renderCutiTable() {
    const tbody = document.getElementById('cuti-admin-table-body');
    if (!tbody) return;

    if (!AdminState.filteredCutis.length) {
        tbody.innerHTML = '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Belum ada pengajuan cuti / izin sesuai filter</td></tr>';
        return;
    }

    tbody.innerHTML = AdminState.filteredCutis.map((c, i) => {
        const stBadge = c.status === 'disetujui'
            ? '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">Disetujui</span>'
            : c.status === 'ditolak'
                ? '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">Ditolak</span>'
                : '<span class="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">⏳ Menunggu</span>';

        const period = c.tgl_selesai && c.tgl_selesai !== c.tgl_mulai ? `${c.tgl_mulai} s/d ${c.tgl_selesai}` : c.tgl_mulai;
        return `
            <tr class="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onclick="openCutiDetail(${c.id})">
                <td class="px-3 py-3 text-xs text-slate-500">${i + 1}</td>
                <td class="px-3 py-3 text-xs font-medium text-slate-600 whitespace-nowrap">${escapeHtml(c.tgl_pengajuan || '-')}</td>
                <td class="px-3 py-3">
                    <p class="text-sm font-bold text-slate-900">${escapeHtml(c.pemohon_nama || '-')}</p>
                    <p class="text-[11px] text-slate-500">ID: ${escapeHtml(c.pemohon_no_id || '-')} • ${escapeHtml(c.pemohon_divisi || 'SECURITY')}</p>
                </td>
                <td class="px-3 py-3"><span class="bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap">${escapeHtml(c.jenis_permohonan)}</span></td>
                <td class="px-3 py-3 text-xs">
                    <p class="font-bold text-slate-800 whitespace-nowrap">${escapeHtml(period)} (${c.jumlah_hari || 1} hr)</p>
                    <p class="text-blue-700 font-bold whitespace-nowrap">Masuk: ${escapeHtml(c.tgl_masuk || '-')}</p>
                </td>
                <td class="px-3 py-3 text-xs text-slate-700">${c.pengganti_nama ? `${escapeHtml(c.pengganti_nama)}<br><span class="text-[11px] text-slate-400">ID: ${escapeHtml(c.pengganti_no_id || '-')}</span>` : '-'}</td>
                <td class="px-3 py-3">${stBadge}</td>
                <td class="px-3 py-3 text-center no-print" onclick="event.stopPropagation()">
                    <div class="flex items-center justify-center gap-1">
                        <button onclick="openCutiDetail(${c.id})" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold" title="Lihat Surat Resmi & Verifikasi">Surat</button>
                        ${c.status === 'menunggu' ? `
                            <button onclick="updateCutiStatus(${c.id}, 'disetujui')" class="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold" title="Setujui">ACC</button>
                            <button onclick="updateCutiStatus(${c.id}, 'ditolak')" class="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold" title="Tolak">Tolak</button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

function formatTglIndoFormal(iso) {
    if (!iso) return '-';
    try { return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch { return iso; }
}

function openCutiDetail(id) {
    const c = AdminState.cutis.find(x => Number(x.id) === Number(id));
    if (!c) return;

    const modal = document.getElementById('modal-cuti-detail');
    const body = document.getElementById('cuti-detail-content');
    if (!modal || !body) return;

    const check = (j) => c.jenis_permohonan === j ? '☑' : '☐';
    const periodStr = c.tgl_selesai && c.tgl_selesai !== c.tgl_mulai
        ? `${formatTglIndoFormal(c.tgl_mulai)} s/d ${formatTglIndoFormal(c.tgl_selesai)}`
        : formatTglIndoFormal(c.tgl_mulai);

    body.innerHTML = `
        <div class="bg-white text-slate-900 p-5 sm:p-7 border-2 border-slate-800 rounded-xl font-serif text-sm leading-relaxed">
            <div class="flex items-center gap-4 border-b-4 border-double border-slate-900 pb-3 mb-4">
                <img src="assets/img/logo-transbanyumas.png" class="w-14 h-14 object-contain shrink-0">
                <div class="flex-1 text-center">
                    <h2 class="text-base font-extrabold uppercase">PT. BANYUMAS RAYA TRANSPORTASI</h2>
                    <p class="text-xs font-bold italic">"Trans Banyumas"</p>
                    <p class="text-[10px] font-sans">POOL TERPADU : JALAN SULTAN AGUNG NO. 11 KEL. KARANGKLESEM, PURWOKERTO</p>
                    <p class="text-[10px] font-sans">Telp. : 081353297288 • Email : hrbanyumasraya@gmail.com</p>
                </div>
            </div>
            <div class="text-center mb-4">
                <h3 class="font-extrabold text-sm uppercase underline">FORMULIR PERMOHONAN IZIN</h3>
                <p class="font-bold text-xs uppercase">TUKAR LIBUR / TUKAR SHIFT / CUTI / UMUMNYA</p>
            </div>
            <table class="w-full text-xs sm:text-sm mb-3">
                <tr><td class="w-36 py-0.5 font-semibold">Nama</td><td class="w-4">:</td><td class="border-b border-dotted border-slate-500 font-bold">${escapeHtml(c.pemohon_nama)}</td></tr>
                <tr><td class="py-0.5 font-semibold">No. ID</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold">${escapeHtml(c.pemohon_no_id)}</td></tr>
                <tr><td class="py-0.5 font-semibold">Divisi</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold">${escapeHtml(c.pemohon_divisi || 'SECURITY')}</td></tr>
            </table>
            <p class="mb-2 text-xs font-semibold">Dengan ini mengajukan permohonan izin:</p>
            <div class="grid grid-cols-3 gap-2 text-xs font-bold mb-3 px-2 py-2 bg-slate-50 border border-slate-300 rounded">
                <span>${check('Izin')} Izin</span>
                <span>${check('Long Shift')} Long Shift</span>
                <span>${check('Cuti')} Cuti</span>
                <span>${check('Tukar Shift')} Tukar Shift</span>
                <span>${check('Tukar Libur')} Tukar Libur</span>
                <span>${check('Umumnya')} Umumnya</span>
            </div>
            <table class="w-full text-xs sm:text-sm mb-4">
                <tr><td class="w-40 py-1 font-semibold">Tgl Pengajuan</td><td class="w-4">:</td><td class="border-b border-dotted border-slate-500">${formatTglIndoFormal(c.tgl_pengajuan)}</td></tr>
                <tr><td class="py-1 font-semibold">Hari / Tgl Cuti/Izin</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold">${periodStr} (${c.jumlah_hari || 1} Hari)</td></tr>
                <tr><td class="py-1 font-semibold">Tgl Masuk Kembali</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold text-blue-900">${formatTglIndoFormal(c.tgl_masuk)}</td></tr>
                <tr><td class="py-1 font-semibold align-top">Alasan</td><td class="align-top">:</td><td class="border-b border-dotted border-slate-500">${escapeHtml(c.alasan)}</td></tr>
            </table>
            <p class="font-bold text-xs mb-1">Pengganti,</p>
            <table class="w-full text-xs sm:text-sm mb-4">
                <tr><td class="w-40 py-0.5 font-semibold">Nama</td><td class="w-4">:</td><td class="border-b border-dotted border-slate-500">${escapeHtml(c.pengganti_nama || '-')}</td></tr>
                <tr><td class="py-0.5 font-semibold">No. ID</td><td>:</td><td class="border-b border-dotted border-slate-500">${escapeHtml(c.pengganti_no_id || '-')}</td></tr>
                <tr><td class="py-0.5 font-semibold">Divisi</td><td>:</td><td class="border-b border-dotted border-slate-500">${c.pengganti_nama ? escapeHtml(c.pengganti_divisi || 'SECURITY') : '-'}</td></tr>
            </table>
            <p class="text-xs italic bg-slate-50 p-2.5 border border-slate-300 rounded mb-4">
                "Surat ini dibuat dan diajukan sesuai dengan alasan yang saya ajukan apabila saya terbukti bersalah atas pengajuan izin ini, saya siap bertanggung jawab dengan menerima sanksi dari perusahaan."
            </p>
            <p class="text-right text-xs mb-4 font-semibold">${escapeHtml(c.kota_surat || 'Purwokerto')}, ${formatTglIndoFormal(c.tgl_pengajuan)}</p>
            <div class="grid grid-cols-4 gap-2 text-center text-[11px] pt-2">
                <div><p class="font-bold">Pemohon</p><div class="h-10 flex items-center justify-center text-[10px] font-sans text-emerald-700 font-bold">[Digital]</div><p class="font-bold underline">(${escapeHtml(c.pemohon_nama)})</p></div>
                <div><p class="font-bold">Pengganti</p><div class="h-10"></div><p class="font-bold underline">(${escapeHtml(c.pengganti_nama || '............')})</p></div>
                <div><p class="font-bold">Mengetahui</p><div class="h-10 flex items-center justify-center text-[10px] font-sans font-bold ${c.status === 'disetujui' ? 'text-emerald-700' : 'text-slate-400'}">${c.status.toUpperCase()}</div><p class="font-bold">(Kepala Operasional)</p></div>
                <div><p class="font-bold">Menyetujui</p><div class="h-10 flex items-center justify-center text-[10px] font-sans font-bold">${escapeHtml((c.disetujui_oleh || '').split(' (')[0])}</div><p class="font-bold">(HRD)</p></div>
            </div>
        </div>

        <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 no-print font-sans">
            <p class="text-xs font-extrabold text-slate-800 uppercase">Keputusan Kepala Operasional / HRD</p>
            <input type="text" id="cuti-approver-note" value="${escapeHtml(c.catatan_approver || '')}" placeholder="Catatan persetujuan / alasan penolakan (opsional)..." class="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm bg-white">
            <div class="flex flex-wrap gap-2">
                <button onclick="updateCutiStatus(${c.id}, 'disetujui')" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-4 rounded-xl text-xs font-extrabold">Setujui Pengajuan</button>
                <button onclick="updateCutiStatus(${c.id}, 'ditolak')" class="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 px-4 rounded-xl text-xs font-extrabold">Tolak Pengajuan</button>
            </div>
        </div>
    `;

    modal.classList.remove('hidden');
}

function closeCutiDetailModal() {
    document.getElementById('modal-cuti-detail')?.classList.add('hidden');
}

async function updateCutiStatus(id, status) {
    const note = document.getElementById('cuti-approver-note')?.value.trim() || '';
    try {
        await apiCall('PUT', `/api/cuti/${id}/status`, { status, catatan_approver: note });
        showToast(`Pengajuan cuti/izin berhasil di-${status}!`, 'success');
        closeCutiDetailModal();
        await loadCutis();
    } catch (err) {
        showToast(err.message || 'Gagal memperbarui status pengajuan', 'error');
    }
}

function exportCutiCSV() {
    const data = AdminState.filteredCutis.length ? AdminState.filteredCutis : AdminState.cutis;
    if (!data.length) {
        showToast('Tidak ada data cuti untuk di-export.', 'warning');
        return;
    }
    const headers = ['No', 'Tgl Pengajuan', 'Nama Pemohon', 'No ID', 'Divisi', 'Jenis', 'Tgl Mulai', 'Tgl Selesai', 'Tgl Masuk Kembali', 'Hari', 'Alasan', 'Pengganti', 'Status', 'Approver'];
    const rows = data.map((c, i) => [
        i + 1, c.tgl_pengajuan, c.pemohon_nama, c.pemohon_no_id, c.pemohon_divisi,
        c.jenis_permohonan, c.tgl_mulai, c.tgl_selesai, c.tgl_masuk, c.jumlah_hari || 1,
        (c.alasan || '').replace(/"/g, '""'),
        c.pengganti_nama || '-', c.status, c.disetujui_oleh || '-',
    ]);
    downloadCSV(headers, rows, `rekap-cuti-transbanyumas-${formatDateFile(new Date())}.csv`);
    showToast('Rekap Cuti & Izin berhasil di-export CSV!', 'success');
}

// ============================================================
// STATISTICS & PROFESSIONAL UNIFIED REKAP
// ============================================================
async function loadStats() {
    const bulan = document.getElementById('stats-month')?.value;
    if (!bulan) return;

    const [tahun, blnNum] = bulan.split('-');

    try {
        const [statsRes, reportsRes, cutiRekapRes, usersRes] = await Promise.all([
            apiCall('GET', '/api/laporan/stats/monthly', { bulan: blnNum, tahun }),
            apiCall('GET', '/api/laporan', { limit: 200 }),
            apiCall('GET', '/api/cuti/rekap/bulanan', { bulan }),
            apiCall('GET', '/api/users', { limit: 200 }),
        ]);

        const stats = statsRes?.data || {};
        const cutiRekap = cutiRekapRes?.data || {};
        if (usersRes?.data) AdminState.users = usersRes.data;

        document.getElementById('stats-total').textContent = stats.total ?? 0;
        document.getElementById('stats-aman').textContent = stats.aman ?? 0;
        document.getElementById('stats-temuan').textContent = stats.temuan ?? 0;

        const elCutiAcc = document.getElementById('stats-cuti-acc');
        const elCutiHari = document.getElementById('stats-cuti-hari');
        if (elCutiAcc) elCutiAcc.textContent = cutiRekap.disetujui ?? 0;
        if (elCutiHari) elCutiHari.textContent = `${cutiRekap.totalHariDisetujui ?? 0} hari total (${cutiRekap.menunggu ?? 0} menunggu)`;

        const unifiedRows = renderStatsUnifiedTable(stats.perPetugas || stats.byUser || [], cutiRekap.byPemohon || []);
        renderCorridorBreakdown(stats.perKoridor || stats.byKoridor || []);
        renderOfficerBreakdown(stats.perPetugas || stats.byUser || []);

        AdminState.statsPrint = {
            bulan,
            stats,
            cutiRekap,
            rows: unifiedRows || [],
            corridors: stats.perKoridor || stats.byKoridor || [],
        };
        renderStatsPrintDoc();

        const allReports = Array.isArray(reportsRes?.data) ? reportsRes.data : AdminState.reports;
        AdminState.reports = allReports;
        const monthReports = allReports.filter(r => (getReportTime(r) || '').startsWith(bulan));
        renderStatsPhotoGallery(monthReports);
    } catch (err) {
        console.error('Load stats error:', err);
    }
}

function renderStatsUnifiedTable(patrolOfficers, cutiOfficers) {
    const tbody = document.getElementById('stats-unified-table-body');
    if (!tbody) return;

    const map = {};
    // Seed from field officers so even those with 0 findings show cleanly
    AdminState.users.filter(u => u.role !== 'super_admin' && AdminState.permissions?.[u.role]?.dashboard_type !== 'admin_panel').forEach(u => {
        const key = (u.nama_lengkap || u.username).toLowerCase();
        map[key] = {
            nama: u.nama_lengkap || u.username,
            no_id: u.no_id_karyawan || `2156${String(u.id).padStart(4, '0')}`,
            koridor: u.koridor_default || '-',
            patroli_total: 0, patroli_aman: 0, patroli_temuan: 0,
            cuti_acc: 0, cuti_hari: 0,
        };
    });

    patrolOfficers.forEach(p => {
        const name = p.nama_lengkap || p.nama || p.petugas || '-';
        const key = name.toLowerCase();
        if (!map[key]) map[key] = { nama: name, no_id: '-', koridor: '-', patroli_total: 0, patroli_aman: 0, patroli_temuan: 0, cuti_acc: 0, cuti_hari: 0 };
        map[key].patroli_total += (p.total || 0);
        map[key].patroli_aman += (p.aman || 0);
        map[key].patroli_temuan += (p.temuan || 0);
    });

    cutiOfficers.forEach(c => {
        const name = c.pemohon_nama || '-';
        const key = name.toLowerCase();
        if (!map[key]) map[key] = { nama: name, no_id: c.pemohon_no_id || '-', koridor: '-', patroli_total: 0, patroli_aman: 0, patroli_temuan: 0, cuti_acc: 0, cuti_hari: 0 };
        if (c.pemohon_no_id) map[key].no_id = c.pemohon_no_id;
        map[key].cuti_acc += (c.disetujui || 0);
        map[key].cuti_hari += (c.total_hari || 0);
    });

    const rows = Object.values(map);
    if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-slate-400">Belum ada data petugas pada periode ini</td></tr>';
        return [];
    }

    tbody.innerHTML = rows.map((r, i) => `
        <tr class="border-t border-slate-100 hover:bg-slate-50">
            <td class="px-4 py-3 text-xs text-slate-500">${i + 1}</td>
            <td class="px-4 py-3">
                <p class="text-sm font-bold text-slate-900">${escapeHtml(r.nama)}</p>
                <p class="text-[11px] text-slate-500">No. ID: ${escapeHtml(r.no_id)}</p>
            </td>
            <td class="px-4 py-3 text-xs font-semibold text-slate-700">${escapeHtml(r.koridor)}</td>
            <td class="px-4 py-3 text-sm font-extrabold text-center text-slate-900">${r.patroli_total}</td>
            <td class="px-4 py-3 text-xs font-bold text-center">
                <span class="text-emerald-700">${r.patroli_aman}</span> / <span class="text-red-600">${r.patroli_temuan}</span>
            </td>
            <td class="px-4 py-3 text-sm font-bold text-center text-blue-700">${r.cuti_acc}x</td>
            <td class="px-4 py-3 text-sm font-extrabold text-center text-slate-800">${r.cuti_hari} Hari</td>
        </tr>
    `).join('');

    return rows;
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
                        <span class="absolute top-2 right-2 bg-black/70 text-white text-[11px] font-bold px-2 py-0.5 rounded-full">${photos.length} foto</span>
                        <span class="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[11px] font-bold ${r.status === 'aman' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'}">${r.status === 'aman' ? 'Aman' : 'Temuan'}</span>
                       </div>`
                    : `<div class="h-24 bg-slate-100 flex items-center justify-center text-slate-400 text-xs font-semibold">Tanpa Foto</div>`
                }
                <div class="p-3 flex-1 flex flex-col justify-between">
                    <div>
                        <p class="text-xs font-extrabold text-blue-700">${escapeHtml(r.koridor || '-')} • ${escapeHtml(r.shift || '-')}</p>
                        <p class="text-sm font-extrabold text-slate-900 mt-0.5 truncate">${escapeHtml(r.titik || '-')}</p>
                        <p class="text-xs font-semibold text-slate-700 mt-1">Pengirim: ${escapeHtml(reporter)}</p>
                        <p class="text-[11px] text-slate-500 mt-0.5">${formatDateTime(getReportTime(r))}</p>
                    </div>
                    <div class="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <span>${hasGps ? 'GPS Terverifikasi' : 'Tanpa GPS'}</span>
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
                    <span>Aman: ${d.aman || 0}</span>
                    <span>Temuan: ${d.temuan || 0}</span>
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
                        <span>Aman: ${d.aman || 0}</span>
                        <span>Temuan: ${d.temuan || 0}</span>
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
// SETTINGS, PRODUCTION MODE, PRIVACY POLICY & BACKUP (SUPER ADMIN ONLY)
// ============================================================
async function loadSettings() {
    if (!AdminState.isSuperAdmin) return;
    renderKoridorList();

    try {
        const [sysRes, prodRes] = await Promise.all([
            apiCall('GET', '/api/settings/system'),
            apiCall('GET', '/api/settings/production'),
        ]);

        const info = sysRes?.data || {};
        document.getElementById('sys-version').textContent = info.version || '2.1.0-prod';
        const envEl = document.getElementById('sys-env');
        if (envEl) envEl.textContent = (info.node_env || 'production').toUpperCase();
        document.getElementById('sys-database').textContent = info.database || 'SQLite';
        document.getElementById('sys-db-size').textContent = info.dbSize || '-';
        document.getElementById('sys-total-users').textContent = info.totalUsers ?? AdminState.users.length ?? '-';

        const cfg = prodRes?.data || {};
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
        const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };

        setChk('cfg-maintenance', cfg.maintenance_mode);
        setChk('cfg-gps-mandatory', cfg.gps_mandatory !== false);
        setChk('cfg-foto-mandatory', cfg.foto_mandatory !== false);
        setVal('cfg-maintenance-msg', cfg.maintenance_message || '');
        setVal('cfg-retention', cfg.data_retention_days || 365);
        setVal('cfg-session-hours', cfg.session_timeout_hours || 8);
        setVal('cfg-login-max', cfg.login_max_attempts || 25);
        setVal('cfg-company-name', cfg.company_name || 'PT. BANYUMAS RAYA TRANSPORTASI ("Trans Banyumas")');
        setVal('cfg-pool-address', cfg.pool_address || '');
        setVal('cfg-pool-phone', cfg.pool_phone || '');
        setVal('cfg-hr-email', cfg.hr_email || '');
        setVal('cfg-privacy-title', cfg.privacy_policy_title || '');
        setVal('cfg-privacy-text', cfg.privacy_policy_text || '');
        setVal('cfg-max-photos', cfg.max_photos_per_report || 6);
        setVal('cfg-gps-radius', cfg.gps_radius_meters || 200);
        setVal('cfg-cuti-quota', cfg.cuti_quota_yearly || 12);
        setVal('cfg-cuti-max-days', cfg.cuti_max_days || 7);
        setVal('cfg-shift-pagi-mulai', cfg.shift_pagi_mulai || '07:00');
        setVal('cfg-shift-pagi-selesai', cfg.shift_pagi_selesai || '19:00');
        setVal('cfg-shift-malam-mulai', cfg.shift_malam_mulai || '19:00');
        setVal('cfg-shift-malam-selesai', cfg.shift_malam_selesai || '07:00');
        setVal('cfg-wa-koordinator', cfg.wa_koordinator || '');
        setVal('cfg-kota-surat', cfg.kota_surat || 'Purwokerto');
        setVal('cfg-min-password', cfg.min_password_length || 6);
        setVal('cfg-reset-password', cfg.reset_password_default || 'Banyumas#2026');
        AdminState.resetPasswordDefault = cfg.reset_password_default || AdminState.resetPasswordDefault;
        setVal('cfg-default-shift', cfg.default_shift || 'Pagi');
        setChk('cfg-cuti-approval', cfg.cuti_approval_required !== false);

        const updEl = document.getElementById('cfg-privacy-updated');
        if (updEl) updEl.textContent = `Diperbarui: ${cfg.privacy_policy_updated || '-'}`;

        const badge = document.getElementById('prod-env-badge');
        if (badge) {
            if (cfg.maintenance_mode) {
                badge.textContent = 'MAINTENANCE MODE AKTIF';
                badge.className = 'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800 border border-amber-300 self-start';
            } else {
                badge.textContent = 'MODE PRODUCTION AKTIF';
                badge.className = 'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 self-start';
            }
        }
    } catch (e) {
        console.warn('Settings load error:', e);
    }
}

// ============================================================
// PROFIL AKUN & UBAH KATA SANDI (ALL ADMIN PANEL ROLES)
// ============================================================
async function loadAdminProfile() {
    if (!AdminState.currentUser) return;
    let user = AdminState.currentUser;

    try {
        // Always take identity from the authenticated token, never from another cached account.
        const res = await apiCall('GET', '/api/auth/me');
        if (res?.data) {
            user = res.data;
            AdminState.currentUser = user;
            API.setUser(user);
            setUserInfo();
            applyRoleUI();
        }
    } catch { }

    const nama = user.nama_lengkap || user.username || '-';
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };

    setTxt('admin-prof-avatar', nama.charAt(0).toUpperCase());
    applyAvatarPhotos(user);
    setTxt('admin-prof-display-nama', nama);
    setTxt('admin-prof-role-badge', user.role_label || user.role || '-');
    setTxt('admin-prof-meta', `@${user.username || '-'} • No. ID: ${user.no_id_karyawan || '-'} • ${user.divisi || '-'}`);

    setVal('admin-prof-nama', nama);
    setVal('admin-prof-noid', user.no_id_karyawan || '');
    setVal('admin-prof-divisi', user.divisi || '');
    setVal('admin-prof-jabatan', user.jabatan || user.role_label || '');
    setVal('admin-prof-nohp', user.no_hp || '');
    setVal('admin-prof-alamat', user.alamat || '');
}

async function saveAdminProfile(event) {
    event.preventDefault();
    const payload = {
        nama_lengkap: document.getElementById('admin-prof-nama')?.value.trim() || '',
        no_id_karyawan: document.getElementById('admin-prof-noid')?.value.trim() || '',
        divisi: document.getElementById('admin-prof-divisi')?.value.trim() || '',
        jabatan: document.getElementById('admin-prof-jabatan')?.value.trim() || '',
        no_hp: document.getElementById('admin-prof-nohp')?.value.trim() || '',
        alamat: document.getElementById('admin-prof-alamat')?.value.trim() || '',
    };

    if (!payload.nama_lengkap || !payload.no_id_karyawan) {
        showToast('Nama lengkap dan No. ID Karyawan wajib diisi.', 'warning');
        return;
    }

    try {
        const res = await apiCall('PUT', '/api/auth/profile', payload);
        if (res?.data) {
            API.setUser(res.data);
            AdminState.currentUser = res.data;
            setUserInfo();
            applyRoleUI();
        }
        showToast('Profil akun berhasil diperbarui.', 'success');
        await loadAdminProfile();
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan profil.', 'error');
    }
}

async function saveAdminChangePassword(event) {
    event.preventDefault();
    const lama = document.getElementById('admin-pw-lama')?.value || '';
    const baru = document.getElementById('admin-pw-baru')?.value || '';
    const konfirm = document.getElementById('admin-pw-konfirm')?.value || '';

    if (baru !== konfirm) {
        showToast('Konfirmasi password baru tidak cocok.', 'warning');
        return;
    }
    if (baru.length < 6) {
        showToast('Password baru minimal 6 karakter.', 'warning');
        return;
    }

    try {
        await apiCall('PUT', '/api/auth/change-password', { oldPassword: lama, newPassword: baru });
        showToast('Password berhasil diperbarui.', 'success');
        ['admin-pw-lama', 'admin-pw-baru', 'admin-pw-konfirm'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
            resetPasswordField(id);
        });
        const cached = API.getUser();
        if (cached) {
            cached.must_change_password = false;
            API.setUser(cached);
        }
    } catch (err) {
        showToast(err.message || 'Gagal mengganti password.', 'error');
    }
}

async function saveProductionSettings(event) {
    event.preventDefault();
    if (!AdminState.isSuperAdmin) return;

    const resetDefault = document.getElementById('cfg-reset-password')?.value.trim() || '';
    if (resetDefault.length < 6) {
        showToast('Sandi sementara reset minimal 6 karakter.', 'warning');
        return;
    }

    const payload = {
        environment: 'production',
        maintenance_mode: !!document.getElementById('cfg-maintenance')?.checked,
        gps_mandatory: !!document.getElementById('cfg-gps-mandatory')?.checked,
        foto_mandatory: !!document.getElementById('cfg-foto-mandatory')?.checked,
        maintenance_message: document.getElementById('cfg-maintenance-msg')?.value.trim() || '',
        data_retention_days: Number(document.getElementById('cfg-retention')?.value) || 365,
        session_timeout_hours: Number(document.getElementById('cfg-session-hours')?.value) || 8,
        login_max_attempts: Number(document.getElementById('cfg-login-max')?.value) || 25,
        company_name: document.getElementById('cfg-company-name')?.value.trim() || '',
        pool_address: document.getElementById('cfg-pool-address')?.value.trim() || '',
        pool_phone: document.getElementById('cfg-pool-phone')?.value.trim() || '',
        hr_email: document.getElementById('cfg-hr-email')?.value.trim() || '',
        privacy_policy_title: document.getElementById('cfg-privacy-title')?.value.trim() || '',
        privacy_policy_text: document.getElementById('cfg-privacy-text')?.value.trim() || '',
        max_photos_per_report: Number(document.getElementById('cfg-max-photos')?.value) || 6,
        gps_radius_meters: Number(document.getElementById('cfg-gps-radius')?.value) || 200,
        cuti_quota_yearly: Number(document.getElementById('cfg-cuti-quota')?.value) || 12,
        cuti_max_days: Number(document.getElementById('cfg-cuti-max-days')?.value) || 7,
        shift_pagi_mulai: document.getElementById('cfg-shift-pagi-mulai')?.value || '07:00',
        shift_pagi_selesai: document.getElementById('cfg-shift-pagi-selesai')?.value || '19:00',
        shift_malam_mulai: document.getElementById('cfg-shift-malam-mulai')?.value || '19:00',
        shift_malam_selesai: document.getElementById('cfg-shift-malam-selesai')?.value || '07:00',
        wa_koordinator: document.getElementById('cfg-wa-koordinator')?.value.trim() || '',
        kota_surat: document.getElementById('cfg-kota-surat')?.value.trim() || 'Purwokerto',
        min_password_length: Number(document.getElementById('cfg-min-password')?.value) || 6,
        reset_password_default: resetDefault,
        default_shift: document.getElementById('cfg-default-shift')?.value || 'Pagi',
        cuti_approval_required: !!document.getElementById('cfg-cuti-approval')?.checked,
    };

    try {
        await apiCall('PUT', '/api/settings/production', payload);
        showToast('Pengaturan Mode Production & Kebijakan Privasi berhasil disimpan!', 'success');
        await loadSettings();
    } catch (err) {
        showToast(err.message || 'Gagal menyimpan pengaturan production', 'error');
    }
}

async function resetProductionMode() {
    if (!AdminState.isSuperAdmin) return;

    const first = await showConfirmDialog(
        'Reset Awal Mode Production',
        'Tindakan ini menghapus seluruh laporan, foto, cuti, role tambahan, dan akun selain Super Admin. Akun Super Admin yang sedang login tetap dipertahankan.',
        'Lanjutkan',
        'bg-red-600 hover:bg-red-700'
    );
    if (!first) return;

    const phrase = prompt('Ketik RESET untuk mengonfirmasi penghapusan permanen:');
    if (String(phrase || '').trim().toUpperCase() !== 'RESET') {
        showToast('Reset dibatalkan. Konfirmasi tidak cocok.', 'warning');
        return;
    }

    try {
        const res = await apiCall('POST', '/api/settings/reset-production', {});
        showToast(res.message || 'Mode Production berhasil direset.', 'success');
        setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
        showToast(err.message || 'Gagal mereset mode production.', 'error');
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
                mode: 'production',
                users: API.DemoStore.read(API.DemoStore.KEYS.USERS),
                reports: API.DemoStore.read(API.DemoStore.KEYS.REPORTS),
                cutis: API.DemoStore.read(API.DemoStore.KEYS.CUTI),
                productionConfig: API.DemoStore.read(API.DemoStore.KEYS.PROD),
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
    const tbody = document.getElementById('stats-unified-table-body');
    const trs = tbody ? Array.from(tbody.querySelectorAll('tr')) : [];

    if (trs.length && !trs[0].textContent.includes('Belum ada data')) {
        const headers = ['No', 'Nama Petugas & No ID', 'Koridor', 'Total Patroli', 'Aman / Temuan', 'Cuti/Izin Disetujui', 'Total Hari Off'];
        const rows = trs.map(tr => Array.from(tr.querySelectorAll('td')).map(td => td.innerText.replace(/\s+/g, ' ').trim()));
        downloadCSV(headers, rows, `rekap-bulanan-security-${bulan || 'all'}.csv`);
    } else {
        const total = document.getElementById('stats-total')?.textContent || '0';
        const aman = document.getElementById('stats-aman')?.textContent || '0';
        const temuan = document.getElementById('stats-temuan')?.textContent || '0';
        const cutiAcc = document.getElementById('stats-cuti-acc')?.textContent || '0';
        downloadCSV(['Bulan', 'Total Patroli', 'Aman', 'Temuan', 'Cuti/Izin Disetujui'], [[bulan, total, aman, temuan, cutiAcc]], `rekap-bulanan-${bulan || 'all'}.csv`);
    }
    showToast('Rekapitulasi bulanan berhasil di-export CSV!', 'success');
}

function downloadCSV(headers, rows, filename) {
    const BOM = '\uFEFF';
    const csv = BOM + [headers.join(','), ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))].join('\n');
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
    const cutiAcc = document.getElementById('stats-cuti-acc')?.textContent || '0';
    const cutiHari = document.getElementById('stats-cuti-hari')?.textContent || '0 hari';
    const message = `📊 *REKAP BULANAN PATROLI & ABSENSI SECURITY*\n🏢 PT. Banyumas Raya Transportasi ("Trans Banyumas")\n📅 Periode: ${bulan}\n\n📋 Total Laporan Patroli: ${total}\n✅ Kondisi Aman: ${aman}\n⚠️ Temuan Lapangan: ${temuan}\n🗓️ Cuti/Izin Disetujui: ${cutiAcc} (${cutiHari})\n\n_Pool Terpadu Jl. Sultan Agung No. 11 Purwokerto_`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
}

function populatePetugasFilter() {
    const select = document.getElementById('report-petugas-filter');
    if (!select) return;
    const firstOption = select.options && select.options.length > 0 ? select.options[0].cloneNode(true) : null;
    select.innerHTML = '';
    if (firstOption) select.appendChild(firstOption);

    const securityUsers = AdminState.users.filter(u => u.role !== 'super_admin' && AdminState.permissions?.[u.role]?.dashboard_type !== 'admin_panel');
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

// ============================================================
// DOKUMEN RESMI CETAK — LAPORAN & REKAPITULASI BULANAN
// ============================================================
function adminDocPeriode(bulan) {
    if (!bulan) return '-';
    const d = new Date(`${bulan}-01T00:00:00`);
    if (isNaN(d.getTime())) return bulan;
    return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function adminDocKop() {
    const policy = window.APP_POLICY || {};
    return `
        <div class="doc-kop">
            <img src="assets/img/logo-transbanyumas.png" alt="Logo PT. Banyumas Raya Transportasi">
            <div class="doc-kop-text">
                <p class="doc-pt">PT. Banyumas Raya Transportasi</p>
                <p class="doc-pt-sub">"Trans Banyumas"</p>
                <p class="doc-addr">${escapeHtml(policy.pool_address || 'POOL TERPADU : JALAN SULTAN AGUNG NO. 11 KEL. KARANGKLESEM, PURWOKERTO')}</p>
                <p class="doc-addr">Telp. ${escapeHtml(policy.pool_phone || '081353297288')} &bull; Email : ${escapeHtml(policy.hr_email || 'hrbanyumasraya@gmail.com')}</p>
            </div>
        </div>
        <div class="doc-rule"></div>`;
}

function adminDocSign(namaPembuat) {
    const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    return `
        <p class="doc-sign-date">Purwokerto, ${escapeHtml(dicetak)}</p>
        <table class="doc-sign">
            <tr>
                <td>
                    <p>Dibuat oleh,</p>
                    <p>Admin Security</p>
                    <div class="space"></div>
                    <p class="name">${escapeHtml(namaPembuat || 'Admin Security')}</p>
                </td>
                <td>
                    <p>Diperiksa oleh,</p>
                    <p>Kepala Unit Security</p>
                    <div class="space"></div>
                    <p>(...........................................)</p>
                </td>
                <td>
                    <p>Disetujui oleh,</p>
                    <p>HRD / Kepala Operasional</p>
                    <div class="space"></div>
                    <p>(...........................................)</p>
                </td>
            </tr>
        </table>`;
}

function adminDocFooter(text) {
    return `
        <div class="doc-footer">
            <span>${escapeHtml(text)}</span>
            <span>Dokumen dihasilkan otomatis oleh Sistem Patroli Security</span>
        </div>`;
}

function renderStatsPrintDoc() {
    const area = document.getElementById('statsPrintArea');
    if (!area) return;
    const d = AdminState.statsPrint;
    if (!d) { area.innerHTML = ''; return; }

    const { bulan, stats, cutiRekap, rows, corridors } = d;
    const [tahun, bln] = String(bulan || '').split('-');
    const periode = adminDocPeriode(bulan);
    const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const total = stats.total ?? 0;
    const aman = stats.aman ?? 0;
    const temuan = stats.temuan ?? 0;
    const pct = n => total ? `${Math.round((n / total) * 100)}%` : '0%';
    const namaPembuat = AdminState.currentUser?.nama_lengkap || AdminState.currentUser?.username || 'Admin Security';

    const petugasRows = (rows || []).length ? rows.map((r, i) => `
        <tr>
            <td class="c">${i + 1}</td>
            <td>${escapeHtml(r.nama)}</td>
            <td class="c">${escapeHtml(r.no_id)}</td>
            <td>${escapeHtml(r.koridor)}</td>
            <td class="c">${r.patroli_total || 0}</td>
            <td class="c">${r.patroli_aman || 0}</td>
            <td class="c">${r.patroli_temuan || 0}</td>
            <td class="c">${r.cuti_acc || 0}x</td>
            <td class="c">${r.cuti_hari || 0} hari</td>
        </tr>`).join('') : '<tr><td colspan="9" class="doc-empty">Belum ada data petugas pada periode ini.</td></tr>';

    const koridorRows = (corridors || []).length ? corridors.map((c, i) => `
        <tr>
            <td class="c">${i + 1}</td>
            <td>${escapeHtml(c.koridor || c.nama || '-')}</td>
            <td class="c">${c.total || 0}</td>
            <td class="c">${c.aman || 0}</td>
            <td class="c">${c.temuan || 0}</td>
            <td class="c">${(c.total || 0) ? Math.round(((c.aman || 0) / c.total) * 100) : 0}%</td>
        </tr>`).join('') : '<tr><td colspan="6" class="doc-empty">Tidak ada data koridor pada periode ini.</td></tr>';

    area.innerHTML = `
        ${adminDocKop()}
        <div class="doc-title">
            <h1>Laporan Rekapitulasi Bulanan<br>Patroli &amp; Cuti / Izin Security</h1>
            <p>PERIODE ${escapeHtml(String(periode).toUpperCase())}</p>
        </div>
        <table class="doc-meta">
            <tr>
                <td class="lbl">No. Dokumen</td><td class="sep">:</td><td>RKP/SEC/${escapeHtml(tahun || '')}/${escapeHtml(bln || '')}</td>
                <td class="gap"></td>
                <td class="lbl">Tanggal Cetak</td><td class="sep">:</td><td>${escapeHtml(dicetak)}</td>
            </tr>
            <tr>
                <td class="lbl">Unit Kerja</td><td class="sep">:</td><td>Security</td>
                <td class="gap"></td>
                <td class="lbl">Disusun Oleh</td><td class="sep">:</td><td>${escapeHtml(namaPembuat)}</td>
            </tr>
        </table>

        <p class="doc-section">I. Ringkasan Eksekutif</p>
        <table class="doc-table">
            <thead>
                <tr>
                    <th>Total Laporan</th><th>Kondisi Aman</th><th>Temuan</th>
                    <th>Cuti Disetujui</th><th>Total Hari Off</th><th>Menunggu</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td class="c"><b>${total}</b></td>
                    <td class="c"><b>${aman}</b> (${pct(aman)})</td>
                    <td class="c"><b>${temuan}</b> (${pct(temuan)})</td>
                    <td class="c"><b>${cutiRekap.disetujui ?? 0}</b></td>
                    <td class="c"><b>${cutiRekap.totalHariDisetujui ?? 0}</b> hari</td>
                    <td class="c"><b>${cutiRekap.menunggu ?? 0}</b></td>
                </tr>
            </tbody>
        </table>

        <p class="doc-section">II. Rekapitulasi Kinerja Patroli &amp; Cuti/Izin per Petugas</p>
        <table class="doc-table">
            <colgroup>
                <col style="width:4%"><col style="width:22%"><col style="width:11%"><col style="width:15%">
                <col style="width:10%"><col style="width:8%"><col style="width:8%"><col style="width:10%"><col style="width:12%">
            </colgroup>
            <thead>
                <tr>
                    <th>No</th><th>Nama Petugas</th><th>No. ID</th><th>Koridor</th>
                    <th>Total Patroli</th><th>Aman</th><th>Temuan</th><th>Cuti Acc</th><th>Hari Off</th>
                </tr>
            </thead>
            <tbody>${petugasRows}</tbody>
        </table>

        <p class="doc-section">III. Rekapitulasi Patroli per Area / Koridor</p>
        <table class="doc-table">
            <colgroup><col style="width:6%"><col style="width:34%"><col style="width:15%"><col style="width:15%"><col style="width:15%"><col style="width:15%"></colgroup>
            <thead>
                <tr><th>No</th><th>Area / Koridor</th><th>Total Patroli</th><th>Aman</th><th>Temuan</th><th>% Aman</th></tr>
            </thead>
            <tbody>${koridorRows}</tbody>
        </table>
        <p class="doc-note">Rekap dihitung dari laporan patroli dan pengajuan cuti/izin yang tercatat pada sistem untuk periode ${escapeHtml(periode)}.</p>

        ${adminDocSign(namaPembuat)}
        ${adminDocFooter(`Rekapitulasi bulanan Security — ${periode}`)}
    `;
}

function renderReportsPrintDoc() {
    const area = document.getElementById('reportsPrintArea');
    if (!area) return;

    const filterIds = ['report-date-from', 'report-date-to', 'report-koridor-filter', 'report-status-filter', 'report-petugas-filter'];
    const hasFilters = filterIds.some(id => document.getElementById(id)?.value);
    const data = hasFilters ? AdminState.filteredReports : AdminState.reports;
    const list = Array.isArray(data) ? data : [];

    const dateFrom = document.getElementById('report-date-from')?.value || '';
    const dateTo = document.getElementById('report-date-to')?.value || '';
    const labelTgl = v => v ? new Date(`${v}T00:00:00`).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) : '';
    const periode = dateFrom || dateTo
        ? `${labelTgl(dateFrom) || 'Awal'} s/d ${labelTgl(dateTo) || 'Sekarang'}`
        : 'Seluruh data laporan yang tercatat';

    const selText = id => {
        const el = document.getElementById(id);
        return el && el.value ? (el.options[el.selectedIndex]?.textContent || el.value) : '';
    };
    const filterParts = [
        selText('report-koridor-filter'),
        selText('report-status-filter'),
        selText('report-petugas-filter'),
    ].filter(Boolean);

    const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const namaPembuat = AdminState.currentUser?.nama_lengkap || AdminState.currentUser?.username || 'Admin Security';
    const total = list.length;
    const aman = list.filter(r => r.status === 'aman').length;
    const temuan = list.filter(r => r.status === 'temuan').length;
    const gpsOk = list.filter(r => r.gps_lat && Number(r.gps_lat) !== 0 && !r.gps_dilewati).length;
    const dgnFoto = list.filter(r => (getReportPhotos(r) || []).length > 0).length;

    const rows = list.length ? list.map((r, i) => {
        const tl = r.status !== 'temuan' ? '-' : (r.tindak_lanjut_status === 'selesai' ? 'Selesai' : r.tindak_lanjut_status === 'proses' ? 'Diproses' : 'Menunggu');
        const gps = (r.gps_lat && Number(r.gps_lat) !== 0 && !r.gps_dilewati) ? 'Terverifikasi' : (r.gps_dilewati ? 'Dilewati' : 'Tidak ada');
        return `
        <tr>
            <td class="c">${i + 1}</td>
            <td>${escapeHtml(formatDateTime(getReportTime(r)))}</td>
            <td>${escapeHtml(getReportReporter(r))}</td>
            <td>${escapeHtml(r.koridor || '-')}</td>
            <td>${escapeHtml(r.titik || '-')}</td>
            <td class="c">${escapeHtml(r.shift || '-')}</td>
            <td class="c">${r.status === 'aman' ? 'AMAN' : 'TEMUAN'}</td>
            <td>${escapeHtml(r.catatan || '-')}</td>
            <td class="c">${escapeHtml(gps)}</td>
            <td class="c">${tl}</td>
            <td class="c">${(getReportPhotos(r) || []).length}</td>
        </tr>`;
    }).join('') : '<tr><td colspan="11" class="doc-empty">Tidak ada laporan yang sesuai dengan filter.</td></tr>';

    area.innerHTML = `
        ${adminDocKop()}
        <div class="doc-title">
            <h1>Laporan Rekapitulasi Patroli Security</h1>
            <p>PERIODE: ${escapeHtml(periode.toUpperCase())}</p>
        </div>
        <table class="doc-meta">
            <tr>
                <td class="lbl">No. Dokumen</td><td class="sep">:</td><td>LAP/SEC/${escapeHtml(formatDateFile(new Date()))}</td>
                <td class="gap"></td>
                <td class="lbl">Tanggal Cetak</td><td class="sep">:</td><td>${escapeHtml(dicetak)}</td>
            </tr>
            <tr>
                <td class="lbl">Unit Kerja</td><td class="sep">:</td><td>Security</td>
                <td class="gap"></td>
                <td class="lbl">Filter</td><td class="sep">:</td><td>${escapeHtml(filterParts.length ? filterParts.join(' • ') : 'Semua data')}</td>
            </tr>
            <tr>
                <td class="lbl">Disusun Oleh</td><td class="sep">:</td><td>${escapeHtml(namaPembuat)}</td>
                <td class="gap"></td>
                <td class="lbl">Jumlah Laporan</td><td class="sep">:</td><td>${total} laporan</td>
            </tr>
        </table>

        <p class="doc-section">I. Ringkasan</p>
        <table class="doc-table">
            <thead>
                <tr><th>Total Laporan</th><th>Kondisi Aman</th><th>Temuan</th><th>GPS Terverifikasi</th><th>Dengan Foto Bukti</th></tr>
            </thead>
            <tbody>
                <tr>
                    <td class="c"><b>${total}</b></td>
                    <td class="c"><b>${aman}</b></td>
                    <td class="c"><b>${temuan}</b></td>
                    <td class="c"><b>${gpsOk}</b></td>
                    <td class="c"><b>${dgnFoto}</b></td>
                </tr>
            </tbody>
        </table>

        <p class="doc-section">II. Rincian Laporan Patroli</p>
        <table class="doc-table dense">
            <colgroup>
                <col style="width:4%"><col style="width:11%"><col style="width:12%"><col style="width:10%">
                <col style="width:13%"><col style="width:6%"><col style="width:8%"><col style="width:18%"><col style="width:8%"><col style="width:7%"><col style="width:5%">
            </colgroup>
            <thead>
                <tr>
                    <th>No</th><th>Waktu</th><th>Pengirim</th><th>Koridor</th><th>Titik Patroli</th>
                    <th>Shift</th><th>Status</th><th>Catatan / Temuan</th><th>GPS</th><th>TL</th><th>Foto</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>

        ${adminDocSign(namaPembuat)}
        ${adminDocFooter('Rekap seluruh laporan patroli Security')}
    `;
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
