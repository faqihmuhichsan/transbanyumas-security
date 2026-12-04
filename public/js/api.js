/**
 * API Client & Persistent Local Fallback Store (DemoStore)
 * Centralized fetch wrapper with JWT Authorization, seamless SQLite/Express backend sync,
 * and persistent localStorage fallback so every CRUD/Foto/GPS feature works in both Online & Standalone mode.
 * Trans Banyumas Security Patrol System
 */

const DEFAULT_KORIDOR_LIST = [
  'Koridor I (Pasar Pon - Terminal Ajibarang)',
  'Koridor II (Terminal Notog - Terminal Baturaden Bawah)',
  'Koridor III A (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor III B (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor IV (Terminal Bulupitu - Terminal Kejawar RSUD)',
  'Kantor Pusat (Pool Bus & Fasilitas)',
];

const DEFAULT_ROLE_PERMISSIONS = {
  super_admin: {
    label: 'Super Admin',
    description: 'Kontrol penuh atas akun, role, hak akses, semua laporan, audit log, dan konfigurasi sistem.',
    manage_users: true,
    manage_roles: true,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: true,
    export_reports: true,
    view_audit_log: true,
    manage_settings: true,
    backup_database: true,
    submit_patrol: true,
  },
  admin: {
    label: 'Admin / Koordinator Lapangan',
    description: 'Fokus monitoring laporan patroli harian, tindak lanjut temuan, rekap bulanan, dan daftar security (read-only).',
    manage_users: false,
    manage_roles: false,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  },
  security: {
    label: 'Petugas Security',
    description: 'Mengirim laporan patroli lapangan, bukti foto, koordinat GPS, riwayat pribadi, dan rekap shift.',
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: true,
  },
};

const DemoStore = {
  KEYS: {
    USERS: 'tb_demo_users_v2',
    REPORTS: 'tb_demo_reports_v2',
    AUDIT: 'tb_demo_audit_v2',
    KORIDOR: 'tb_demo_koridors_v2',
    PERMS: 'tb_demo_permissions_v2',
  },

  init() {
    if (!localStorage.getItem(this.KEYS.USERS)) {
      const seedUsers = [
        { id: 1, username: 'superadmin', password: 'Admin@TransBms2024', nama_lengkap: 'Super Administrator Trans Banyumas', role: 'super_admin', no_hp: '081122334455', koridor_default: 'Kantor Pusat', is_active: 1, created_at: '2026-01-01T07:00:00.000Z' },
        { id: 2, username: 'supervisor1', password: 'Spv@TransBms2024', nama_lengkap: 'Agus Setiawan (Koordinator Security)', role: 'admin', no_hp: '081298765432', koridor_default: 'Kantor Pusat', is_active: 1, created_at: '2026-01-01T07:00:00.000Z' },
        { id: 3, username: 'security1', password: 'Security@123', nama_lengkap: 'Bayu Prasetyo', role: 'security', no_hp: '085712345678', koridor_default: 'Koridor I', is_active: 1, created_at: '2026-01-01T07:00:00.000Z' },
        { id: 4, username: 'security2', password: 'Security@123', nama_lengkap: 'Adi Nugroho', role: 'security', no_hp: '085887654321', koridor_default: 'Koridor II', is_active: 1, created_at: '2026-01-01T07:00:00.000Z' },
        { id: 5, username: 'security3', password: 'Security@123', nama_lengkap: 'Rian Hidayat', role: 'security', no_hp: '082134567890', koridor_default: 'Koridor III A', is_active: 1, created_at: '2026-01-01T07:00:00.000Z' },
      ];
      localStorage.setItem(this.KEYS.USERS, JSON.stringify(seedUsers));
    }

    if (!localStorage.getItem(this.KEYS.REPORTS)) {
      const nowIso = new Date().toISOString();
      const seedReports = [
        {
          id: 101,
          user_id: 3,
          petugas_nama: 'Bayu Prasetyo',
          nama_lengkap: 'Bayu Prasetyo',
          username: 'security1',
          no_hp_petugas: '085712345678',
          koridor: 'Koridor I',
          shift: 'Pagi',
          jam_shift: '07:00 - 19:00',
          titik: 'Halte Pasar Pon & Pos Jaga Utama',
          items_cek: ['Start Poin Koridor', 'Pos Jaga', 'Gerbang / Pintu', 'CCTV'],
          status: 'aman',
          kondisi: 'Baik',
          prioritas: 'Rendah',
          catatan: 'Situasi halte Pasar Pon dan keberangkatan armada BRT Trans Banyumas terpantau aman tertib.',
          gps_lat: -7.423921,
          gps_lng: 109.230184,
          gps_akurasi: 12,
          gps_dilewati: 0,
          tindak_lanjut_status: 'belum',
          tindak_lanjut_catatan: '',
          fotos: [{ file_path: 'assets/img/logo-transbanyumas.png', original_name: 'bukti-koridor-1.png' }],
          waktu_patroli: nowIso,
          created_at: nowIso,
        },
        {
          id: 102,
          user_id: 4,
          petugas_nama: 'Adi Nugroho',
          nama_lengkap: 'Adi Nugroho',
          username: 'security2',
          no_hp_petugas: '085887654321',
          koridor: 'Koridor II',
          shift: 'Pagi',
          jam_shift: '07:00 - 19:00',
          titik: 'Shelter Terminal Notog Sisi Selatan',
          items_cek: ['Pos Jaga', 'Lampu', 'CCTV', 'Kebersihan'],
          status: 'temuan',
          kondisi: 'Rusak',
          prioritas: 'Tinggi',
          catatan: 'Lampu penerangan shelter sisi selatan berkedip redup, perlu penggantian teknisi sebelum shift malam.',
          gps_lat: -7.468512,
          gps_lng: 109.208914,
          gps_akurasi: 18,
          gps_dilewati: 0,
          tindak_lanjut_status: 'proses',
          tindak_lanjut_catatan: 'Sudah diteruskan ke tim teknisi pool untuk pengecekan.',
          tindak_lanjut_oleh: 'Agus Setiawan (Koordinator Security)',
          fotos: [{ file_path: 'assets/img/logo-transbanyumas.png', original_name: 'bukti-lampu-notog.png' }],
          waktu_patroli: nowIso,
          created_at: nowIso,
        },
      ];
      localStorage.setItem(this.KEYS.REPORTS, JSON.stringify(seedReports));
    }

    if (!localStorage.getItem(this.KEYS.AUDIT)) {
      const nowIso = new Date().toISOString();
      const seedAudit = [
        { id: 1, user_id: 1, username: 'superadmin', action: 'LOGIN', detail: '{"status":"success","mode":"demo"}', ip_address: '127.0.0.1', created_at: nowIso },
        { id: 2, user_id: 3, username: 'security1', action: 'CREATE_LAPORAN', detail: '{"koridor":"Koridor I","status":"aman"}', ip_address: '127.0.0.1', created_at: nowIso },
      ];
      localStorage.setItem(this.KEYS.AUDIT, JSON.stringify(seedAudit));
    }

    if (!localStorage.getItem(this.KEYS.KORIDOR)) {
      localStorage.setItem(this.KEYS.KORIDOR, JSON.stringify(DEFAULT_KORIDOR_LIST));
    }

    if (!localStorage.getItem(this.KEYS.PERMS)) {
      localStorage.setItem(this.KEYS.PERMS, JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
    }
  },

  read(key, fallback = []) {
    this.init();
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
    } catch {
      return fallback;
    }
  },

  write(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      console.warn('[DemoStore Quota]:', e.message);
      return false;
    }
  },

  addAudit(user, action, detail = {}) {
    const logs = this.read(this.KEYS.AUDIT, []);
    const nextId = logs.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
    logs.unshift({
      id: nextId,
      user_id: user?.id || null,
      username: user?.username || 'system',
      nama_lengkap: user?.nama_lengkap || user?.username || '-',
      action,
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
      ip_address: '127.0.0.1',
      created_at: new Date().toISOString(),
    });
    this.write(this.KEYS.AUDIT, logs.slice(0, 300));
  },

  async handleUpload(formData) {
    const files = formData instanceof FormData ? formData.getAll('photos') : [];
    const results = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const dataUrl = await new Promise((resolve) => {
        if (typeof f === 'string') return resolve(f);
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            // Keep compact data URL so localStorage never overflows across reports
            const maxW = 640;
            let w = img.width;
            let h = img.height;
            if (w > maxW) {
              h = Math.round((h * maxW) / w);
              w = maxW;
            }
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(c.toDataURL('image/jpeg', 0.65));
          };
          img.onerror = () => resolve(ev.target.result);
          img.src = ev.target.result;
        };
        reader.onerror = () => resolve('assets/img/logo-transbanyumas.png');
        reader.readAsDataURL(f);
      });

      results.push({
        file_path: dataUrl,
        original_name: f.name || `patroli_${Date.now()}_${i}.jpg`,
        file_size: f.size || 0,
      });
    }

    return { success: true, data: results };
  },

  handleRequest(endpoint, options = {}, currentUser = null) {
    this.init();
    const [pathOnly, queryStr] = endpoint.split('?');
    const params = new URLSearchParams(queryStr || '');
    const method = (options.method || 'GET').toUpperCase();
    let body = {};
    if (options.body && typeof options.body === 'string') {
      try { body = JSON.parse(options.body); } catch { body = {}; }
    }

    const user = currentUser || API.getUser() || { id: 1, username: 'superadmin', role: 'super_admin', nama_lengkap: 'Super Admin' };

    // Auth /me
    if (pathOnly.endsWith('/api/auth/me')) {
      return { success: true, data: user };
    }

    // Auth change password
    if (pathOnly.endsWith('/api/auth/change-password') && method === 'PUT') {
      const users = this.read(this.KEYS.USERS, []);
      const idx = users.findIndex(u => u.id === user.id || u.username === user.username);
      if (idx === -1) throw new Error('User tidak ditemukan.');
      const oldPass = body.password_lama || body.oldPassword;
      const newPass = body.password_baru || body.newPassword;
      if (users[idx].password && oldPass !== users[idx].password) {
        throw new Error('Password lama tidak cocok.');
      }
      if (!newPass || newPass.length < 6) {
        throw new Error('Password baru minimal 6 karakter.');
      }
      users[idx].password = newPass;
      this.write(this.KEYS.USERS, users);
      this.addAudit(user, 'CHANGE_PASSWORD', { username: user.username });
      return { success: true, message: 'Password berhasil diubah.' };
    }

    // Upload photos
    if (pathOnly.endsWith('/api/upload') && method === 'POST') {
      return this.handleUpload(options.body);
    }

    // Settings: Koridor
    if (pathOnly.startsWith('/api/settings/koridor')) {
      if (method === 'GET') {
        return { success: true, data: this.read(this.KEYS.KORIDOR, DEFAULT_KORIDOR_LIST) };
      }
      if (user.role !== 'super_admin') {
        throw new Error('Akses ditolak. Hanya Super Admin yang dapat mengubah data koridor.');
      }
      const list = this.read(this.KEYS.KORIDOR, DEFAULT_KORIDOR_LIST);
      if (method === 'POST') {
        if (body.nama && !list.includes(body.nama)) list.push(body.nama);
        this.write(this.KEYS.KORIDOR, list);
        this.addAudit(user, 'UPDATE_SETTING', { add_koridor: body.nama });
        return { success: true, message: 'Koridor ditambahkan.', data: list };
      }
      if (method === 'DELETE') {
        const target = decodeURIComponent(pathOnly.split('/').pop() || '');
        const next = list.filter(k => k !== target);
        this.write(this.KEYS.KORIDOR, next);
        this.addAudit(user, 'UPDATE_SETTING', { delete_koridor: target });
        return { success: true, message: 'Koridor dihapus.', data: next };
      }
    }

    // Settings: Role Permissions
    if (pathOnly.startsWith('/api/settings/permissions')) {
      if (method === 'GET') {
        return { success: true, data: this.read(this.KEYS.PERMS, DEFAULT_ROLE_PERMISSIONS) };
      }
      if (method === 'PUT') {
        if (user.role !== 'super_admin') {
          throw new Error('Akses ditolak. Hanya Super Admin yang dapat mengubah hak akses role.');
        }
        const curr = this.read(this.KEYS.PERMS, DEFAULT_ROLE_PERMISSIONS);
        const incoming = body.permissions || body;
        const updated = {
          ...curr,
          admin: { ...curr.admin, ...(incoming.admin || {}), manage_users: false, manage_roles: false },
          security: { ...curr.security, ...(incoming.security || {}), manage_users: false, manage_roles: false },
          super_admin: DEFAULT_ROLE_PERMISSIONS.super_admin,
        };
        this.write(this.KEYS.PERMS, updated);
        this.addAudit(user, 'UPDATE_ROLE_PERMISSIONS', { updated: true });
        return { success: true, message: 'Hak akses role berhasil diperbarui.', data: updated };
      }
    }

    // Settings: System info
    if (pathOnly.endsWith('/api/settings/system')) {
      if (user.role !== 'super_admin') {
        throw new Error('Akses ditolak. Khusus Super Admin.');
      }
      const users = this.read(this.KEYS.USERS, []);
      const reports = this.read(this.KEYS.REPORTS, []);
      return {
        success: true,
        data: {
          version: '2.0.0',
          database: 'LocalStorage Sync (Mode Standalone)',
          dbSize: `${Math.round(JSON.stringify(reports).length / 1024)} KB`,
          totalUsers: users.length,
          totalLaporan: reports.length,
        },
      };
    }

    // Audit Log (Super Admin ONLY)
    if (pathOnly.startsWith('/api/audit-log')) {
      if (user.role !== 'super_admin') {
        throw new Error('Akses ditolak. Audit Log hanya dapat diakses oleh Super Admin.');
      }
      let logs = this.read(this.KEYS.AUDIT, []);
      const uFilter = params.get('user');
      const aFilter = params.get('aksi') || params.get('action');
      if (uFilter) logs = logs.filter(l => l.username === uFilter || String(l.user_id) === uFilter);
      if (aFilter) logs = logs.filter(l => (l.action || '').toLowerCase().includes(aFilter.toLowerCase()));
      return { success: true, data: logs, total: logs.length, totalPages: 1 };
    }

    // Users Management
    if (pathOnly.startsWith('/api/users')) {
      let users = this.read(this.KEYS.USERS, []);

      if (method === 'GET') {
        if (user.role === 'security') {
          throw new Error('Akses ditolak.');
        }
        // Admin ONLY sees security officers (read-only)
        let list = user.role === 'admin' ? users.filter(u => u.role === 'security') : users;
        const roleFilter = params.get('role');
        const search = (params.get('search') || '').toLowerCase();
        if (roleFilter) list = list.filter(u => u.role === roleFilter);
        if (search) list = list.filter(u => u.username.toLowerCase().includes(search) || u.nama_lengkap.toLowerCase().includes(search));

        const safeList = list.map(({ password, ...rest }) => rest);
        return { success: true, data: safeList, total: safeList.length, totalPages: 1 };
      }

      // All write actions on users strictly require super_admin!
      if (user.role !== 'super_admin') {
        throw new Error('Akses ditolak. Hanya Super Admin yang berhak menambah, mengubah, atau menghapus user/role.');
      }

      const idMatch = pathOnly.match(/\/api\/users\/(\d+)/);
      const targetId = idMatch ? parseInt(idMatch[1], 10) : null;

      if (method === 'POST') {
        if (!body.username || !body.password || !(body.nama_lengkap || body.nama)) {
          throw new Error('Username, nama lengkap, dan password wajib diisi.');
        }
        if (users.some(u => u.username.toLowerCase() === body.username.toLowerCase().trim())) {
          throw new Error('Username sudah digunakan.');
        }
        const nextId = users.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
        const newUser = {
          id: nextId,
          username: body.username.trim(),
          password: body.password,
          nama_lengkap: (body.nama_lengkap || body.nama).trim(),
          role: body.role || 'security',
          no_hp: (body.no_hp || body.noHp || '').trim() || null,
          koridor_default: body.koridor_default || body.koridor || null,
          is_active: 1,
          created_at: new Date().toISOString(),
        };
        users.push(newUser);
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'CREATE_USER', { username: newUser.username, role: newUser.role });
        const { password, ...safeUser } = newUser;
        return { success: true, message: 'User berhasil dibuat.', data: safeUser };
      }

      if (pathOnly.endsWith('/reset-password') && method === 'PUT' && targetId) {
        const idx = users.findIndex(u => u.id === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');
        const newPass = body.password_baru || body.password;
        if (!newPass || newPass.length < 6) throw new Error('Password baru minimal 6 karakter.');
        users[idx].password = newPass;
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'RESET_PASSWORD', { username: users[idx].username });
        return { success: true, message: 'Password berhasil direset.' };
      }

      if (pathOnly.endsWith('/toggle-active') && method === 'PUT' && targetId) {
        if (targetId === user.id) throw new Error('Tidak dapat menonaktifkan akun sendiri.');
        const idx = users.findIndex(u => u.id === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');
        if (users[idx].role === 'super_admin' && users[idx].is_active === 1 && users.filter(x => x.role === 'super_admin' && x.is_active === 1).length <= 1) {
          throw new Error('Tidak dapat menonaktifkan Super Admin terakhir.');
        }
        users[idx].is_active = users[idx].is_active ? 0 : 1;
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, users[idx].is_active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', { username: users[idx].username });
        return { success: true, message: users[idx].is_active ? 'User diaktifkan.' : 'User dinonaktifkan.', data: users[idx] };
      }

      if (method === 'PUT' && targetId) {
        const idx = users.findIndex(u => u.id === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');
        if (users[idx].role === 'super_admin' && body.role && body.role !== 'super_admin' && users.filter(x => x.role === 'super_admin' && x.is_active === 1).length <= 1) {
          throw new Error('Tidak dapat menurunkan role Super Admin terakhir.');
        }
        users[idx] = {
          ...users[idx],
          nama_lengkap: (body.nama_lengkap || body.nama || users[idx].nama_lengkap).trim(),
          role: body.role || users[idx].role,
          no_hp: (body.no_hp ?? body.noHp ?? users[idx].no_hp) || null,
          koridor_default: (body.koridor_default ?? body.koridor ?? users[idx].koridor_default) || null,
          updated_at: new Date().toISOString(),
        };
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'UPDATE_USER', { username: users[idx].username, role: users[idx].role });
        const { password, ...safeUser } = users[idx];
        return { success: true, message: 'User berhasil diperbarui.', data: safeUser };
      }

      if (method === 'DELETE' && targetId) {
        if (targetId === user.id) throw new Error('Tidak dapat menghapus akun sendiri.');
        const targetUser = users.find(u => u.id === targetId);
        if (!targetUser) throw new Error('User tidak ditemukan.');
        if (targetUser.role === 'super_admin' && users.filter(x => x.role === 'super_admin' && x.is_active === 1).length <= 1) {
          throw new Error('Tidak dapat menghapus satu-satunya Super Admin aktif.');
        }
        users = users.filter(u => u.id !== targetId);
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'DELETE_USER', { username: targetUser.username, role: targetUser.role });
        return { success: true, message: `User "${targetUser.username}" berhasil dihapus.` };
      }
    }

    // Laporan stats today
    if (pathOnly.endsWith('/api/laporan/stats/today')) {
      const reports = this.read(this.KEYS.REPORTS, []);
      const users = this.read(this.KEYS.USERS, []);
      const today = new Date().toISOString().slice(0, 10);
      const korFilter = params.get('koridor');
      const todayReports = reports.filter(r => {
        const dt = (r.waktu_patroli || r.created_at || '').slice(0, 10);
        return dt === today && (!korFilter || r.koridor === korFilter);
      });
      const aman = todayReports.filter(r => r.status === 'aman').length;
      const temuan = todayReports.filter(r => r.status === 'temuan').length;
      const securityAktif = users.filter(u => u.role === 'security' && u.is_active !== 0).length;

      return {
        success: true,
        data: {
          totalLaporan: todayReports.length,
          total_hari_ini: todayReports.length,
          total: todayReports.length,
          aman,
          temuan,
          securityAktif,
          aktif: securityAktif,
        },
      };
    }

    // Laporan stats monthly
    if (pathOnly.endsWith('/api/laporan/stats/monthly')) {
      const reports = this.read(this.KEYS.REPORTS, []);
      const bulanParam = params.get('bulan') || '';
      const tahunParam = params.get('tahun') || '';
      let ym = new Date().toISOString().slice(0, 7);
      if (bulanParam.includes('-')) {
        ym = bulanParam;
      } else if (bulanParam && tahunParam) {
        ym = `${tahunParam}-${String(bulanParam).padStart(2, '0')}`;
      }

      const monthReports = reports.filter(r => (r.waktu_patroli || r.created_at || '').startsWith(ym));
      const aman = monthReports.filter(r => r.status === 'aman').length;
      const temuan = monthReports.filter(r => r.status === 'temuan').length;

      const korMap = {};
      const userMap = {};
      monthReports.forEach(r => {
        const k = r.koridor || 'Lainnya';
        if (!korMap[k]) korMap[k] = { koridor: k, total: 0, aman: 0, temuan: 0 };
        korMap[k].total++;
        if (r.status === 'aman') korMap[k].aman++;
        else korMap[k].temuan++;

        const p = r.nama_lengkap || r.petugas_nama || r.username || 'Petugas';
        if (!userMap[p]) userMap[p] = { nama_lengkap: p, username: r.username || '-', total: 0, aman: 0, temuan: 0 };
        userMap[p].total++;
        if (r.status === 'aman') userMap[p].aman++;
        else userMap[p].temuan++;
      });

      const byKoridor = Object.values(korMap);
      const byUser = Object.values(userMap).sort((a, b) => b.total - a.total);

      return {
        success: true,
        data: {
          total: monthReports.length,
          aman,
          temuan,
          byKoridor,
          perKoridor: byKoridor,
          byUser,
          perPetugas: byUser,
        },
      };
    }

    // Laporan CRUD & Tindak Lanjut
    if (pathOnly.startsWith('/api/laporan')) {
      let reports = this.read(this.KEYS.REPORTS, []);
      const idMatch = pathOnly.match(/\/api\/laporan\/(\d+)/);
      const targetId = idMatch ? parseInt(idMatch[1], 10) : null;

      if (pathOnly.endsWith('/tindak-lanjut') && method === 'PUT' && targetId) {
        if (user.role === 'security') throw new Error('Akses ditolak.');
        const idx = reports.findIndex(r => r.id === targetId);
        if (idx === -1) throw new Error('Laporan tidak ditemukan.');
        reports[idx].tindak_lanjut_status = body.status || 'selesai';
        reports[idx].tindak_lanjut_catatan = body.catatan || '';
        reports[idx].tindak_lanjut_oleh = `${user.nama_lengkap || user.username} (${user.role})`;
        reports[idx].tindak_lanjut_at = new Date().toISOString();
        this.write(this.KEYS.REPORTS, reports);
        this.addAudit(user, 'UPDATE_LAPORAN', { id: targetId, tindak_lanjut_status: reports[idx].tindak_lanjut_status });
        return { success: true, message: 'Tindak lanjut laporan disimpan.', data: reports[idx] };
      }

      if (method === 'GET' && targetId) {
        const rep = reports.find(r => r.id === targetId);
        if (!rep) throw new Error('Laporan tidak ditemukan.');
        if (user.role === 'security' && rep.user_id !== user.id && rep.username !== user.username) {
          throw new Error('Akses ditolak.');
        }
        return { success: true, data: rep };
      }

      if (method === 'GET') {
        let list = reports.slice();
        if (user.role === 'security') {
          const reqUid = params.get('user_id');
          if (reqUid) {
            list = list.filter(r => String(r.user_id) === String(reqUid) || r.username === user.username);
          }
        }
        const kor = params.get('koridor');
        const st = params.get('status');
        const uid = params.get('user_id') || params.get('petugas');
        const tglDari = params.get('tanggal_mulai') || params.get('tanggalDari');
        const tglSampai = params.get('tanggal_selesai') || params.get('tanggalSampai');
        const search = (params.get('search') || '').toLowerCase();

        if (kor) list = list.filter(r => (r.koridor || '').includes(kor));
        if (st) list = list.filter(r => r.status === st);
        if (uid) list = list.filter(r => String(r.user_id) === String(uid) || r.username === uid || r.nama_lengkap === uid);
        if (tglDari) list = list.filter(r => (r.waktu_patroli || '').slice(0, 10) >= tglDari);
        if (tglSampai) list = list.filter(r => (r.waktu_patroli || '').slice(0, 10) <= tglSampai);
        if (search) {
          list = list.filter(r =>
            (r.titik || '').toLowerCase().includes(search) ||
            (r.catatan || '').toLowerCase().includes(search) ||
            (r.nama_lengkap || '').toLowerCase().includes(search) ||
            (r.username || '').toLowerCase().includes(search)
          );
        }

        return { success: true, data: list, total: list.length, totalPages: 1 };
      }

      if (method === 'POST') {
        const nextId = reports.reduce((m, x) => Math.max(m, Number(x.id) || 0), 100) + 1;
        const nowIso = new Date().toISOString();
        const fotosFormatted = (body.fotos || []).map((f, idx) =>
          typeof f === 'string'
            ? { file_path: f, original_name: `foto-${idx + 1}.jpg` }
            : { file_path: f.file_path || f.url, original_name: f.original_name || `foto-${idx + 1}.jpg` }
        );
        const newRep = {
          id: nextId,
          user_id: user.id,
          petugas_nama: user.nama_lengkap || user.nama || user.username,
          nama_lengkap: user.nama_lengkap || user.nama || user.username,
          username: user.username,
          no_hp_petugas: user.no_hp || '',
          koridor: body.koridor,
          shift: body.shift,
          jam_shift: body.jam_shift || '',
          titik: body.titik,
          items_cek: body.items_cek || [],
          status: body.status || 'aman',
          kondisi: body.kondisi || 'Baik',
          prioritas: body.prioritas || 'Sedang',
          catatan: body.catatan || '',
          gps_lat: body.gps_lat ? Number(body.gps_lat) : null,
          gps_lng: body.gps_lng ? Number(body.gps_lng) : null,
          gps_akurasi: body.gps_akurasi ? Number(body.gps_akurasi) : null,
          gps_dilewati: body.gps_dilewati ? 1 : 0,
          tindak_lanjut_status: 'belum',
          tindak_lanjut_catatan: '',
          fotos: fotosFormatted,
          jumlah_foto: fotosFormatted.length,
          waktu_patroli: body.waktu_patroli || nowIso,
          created_at: nowIso,
        };
        reports.unshift(newRep);
        if (!this.write(this.KEYS.REPORTS, reports)) {
          // If quota full due to photos, trim older base64 images cleanly
          reports = reports.map((r, i) => i > 10 ? { ...r, fotos: [] } : r);
          this.write(this.KEYS.REPORTS, reports);
        }
        this.addAudit(user, 'CREATE_LAPORAN', { koridor: newRep.koridor, titik: newRep.titik, status: newRep.status });
        return { success: true, message: 'Laporan berhasil disimpan.', data: newRep };
      }

      if (method === 'DELETE' && targetId) {
        const perms = this.read(this.KEYS.PERMS, DEFAULT_ROLE_PERMISSIONS);
        const canDelete = user.role === 'super_admin' || (user.role === 'admin' && perms.admin?.delete_reports);
        if (!canDelete) {
          throw new Error('Akses ditolak. Hanya Super Admin yang dapat menghapus laporan.');
        }
        const rep = reports.find(r => r.id === targetId);
        reports = reports.filter(r => r.id !== targetId);
        this.write(this.KEYS.REPORTS, reports);
        this.addAudit(user, 'DELETE_LAPORAN', { id: targetId, titik: rep?.titik });
        return { success: true, message: 'Laporan berhasil dihapus.' };
      }
    }

    return { success: true, message: 'Berhasil' };
  },
};

const API = {
  baseUrl: (function () {
    if (typeof window === 'undefined') return 'http://localhost:3000';
    if (window.location.protocol === 'file:' || (window.location.port !== '3000' && window.location.port !== '')) {
      return 'http://localhost:3000';
    }
    return window.location.origin;
  })(),

  DemoStore,

  resolveMediaUrl(p) {
    if (!p) return '';
    if (p.startsWith('data:') || p.startsWith('http://') || p.startsWith('https://') || p.startsWith('assets/')) return p;
    if (p.startsWith('/uploads/')) return `${this.baseUrl}${p}`;
    return p;
  },

  getToken() {
    return localStorage.getItem('tb_token') || localStorage.getItem('token');
  },

  setToken(token) {
    if (token) {
      localStorage.setItem('tb_token', token);
      localStorage.setItem('token', token);
    } else {
      localStorage.removeItem('tb_token');
      localStorage.removeItem('token');
    }
  },

  getRefreshToken() {
    return localStorage.getItem('tb_refresh_token');
  },

  setRefreshToken(token) {
    if (token) localStorage.setItem('tb_refresh_token', token);
    else localStorage.removeItem('tb_refresh_token');
  },

  getUser() {
    try {
      const u = localStorage.getItem('tb_user') || localStorage.getItem('user');
      return JSON.parse(u || 'null');
    } catch {
      return null;
    }
  },

  setUser(user) {
    if (user) {
      const s = JSON.stringify(user);
      localStorage.setItem('tb_user', s);
      localStorage.setItem('user', s);
    } else {
      localStorage.removeItem('tb_user');
      localStorage.removeItem('user');
    }
  },

  clearSession() {
    localStorage.removeItem('tb_token');
    localStorage.removeItem('token');
    localStorage.removeItem('tb_refresh_token');
    localStorage.removeItem('tb_user');
    localStorage.removeItem('user');
  },

  get(endpoint, params = null) {
    let url = endpoint;
    if (params) {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== '') query.append(k, v);
      });
      const qs = query.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }
    return this.request(url, { method: 'GET' });
  },

  post(endpoint, data = null) {
    return this.request(endpoint, {
      method: 'POST',
      body: data instanceof FormData ? data : JSON.stringify(data),
    });
  },

  put(endpoint, data = null) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  async request(endpoint, options = {}) {
    const token = this.getToken();
    const isOfflineDemo = token && token.startsWith('offline-demo-token-');

    if (isOfflineDemo && !endpoint.includes('/api/auth/login')) {
      return DemoStore.handleRequest(endpoint, options, this.getUser());
    }

    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    const headers = options.headers || {};

    if (token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    if (!(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      if (response.status === 401) {
        if (isOfflineDemo) {
          return DemoStore.handleRequest(endpoint, options, this.getUser());
        }
        const refreshed = await this.tryRefreshToken();
        if (refreshed) {
          headers['Authorization'] = `Bearer ${this.getToken()}`;
          return fetch(url, { ...options, headers }).then(res => res.json());
        }
        if (endpoint.includes('/api/auth/login')) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.message || 'Username atau password salah.');
        }
        throw new Error('Sesi Anda telah berakhir. Silakan login kembali.');
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data.message || `Request failed with status ${response.status}`);
        err.status = response.status;
        throw err;
      }
      return data;
    } catch (err) {
      // Network unreachable -> fall back cleanly to persistent DemoStore for non-login calls
      const isNetworkError = err.name === 'TypeError' ||
        (err.message && (err.message.includes('fetch') || err.message.includes('NetworkError') || err.message.includes('Failed')));

      if (isNetworkError && !endpoint.includes('/api/auth/login')) {
        return DemoStore.handleRequest(endpoint, options, this.getUser());
      }

      if (isNetworkError) {
        throw new Error('Koneksi ke backend gagal. Jalankan "npm start" di terminal.');
      }
      throw err;
    }
  },

  async tryRefreshToken() {
    const refresh = this.getRefreshToken();
    if (!refresh) return false;

    try {
      const res = await fetch(`${this.baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refresh }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      const newTok = data?.data?.accessToken || data?.data?.token;
      if (data.success && newTok) {
        this.setToken(newTok);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  // Auth endpoints
  auth: {
    login(username, password) {
      return API.request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
    },
    me() {
      return API.request('/api/auth/me');
    },
    changePassword(oldPassword, newPassword) {
      return API.request('/api/auth/change-password', {
        method: 'PUT',
        body: JSON.stringify({
          oldPassword,
          newPassword,
          password_lama: oldPassword,
          password_baru: newPassword,
          konfirmasi_password: newPassword,
        }),
      });
    },
  },

  // Laporan endpoints
  laporan: {
    getAll(params = {}) {
      return API.get('/api/laporan', params);
    },
    getById(id) {
      return API.request(`/api/laporan/${id}`);
    },
    create(data) {
      return API.request('/api/laporan', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    updateTindakLanjut(id, data) {
      return API.request(`/api/laporan/${id}/tindak-lanjut`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    },
    delete(id) {
      return API.request(`/api/laporan/${id}`, {
        method: 'DELETE',
      });
    },
    getStatsToday(koridor) {
      const qs = koridor ? `?koridor=${encodeURIComponent(koridor)}` : '';
      return API.request(`/api/laporan/stats/today${qs}`);
    },
    getStatsMonthly(bulan, tahun, koridor) {
      return API.get('/api/laporan/stats/monthly', { bulan, tahun, koridor });
    },
    getCSVUrl(params = {}) {
      const query = new URLSearchParams();
      Object.keys(params).forEach(k => {
        if (params[k]) query.append(k, params[k]);
      });
      return `${API.baseUrl}/api/laporan/export/csv?${query.toString()}`;
    },
  },

  // Upload endpoints
  upload: {
    photos(formData) {
      return API.request('/api/upload', {
        method: 'POST',
        body: formData,
      });
    },
  },

  // Users management
  users: {
    getAll(params = {}) {
      return API.get('/api/users', params);
    },
    getById(id) {
      return API.request(`/api/users/${id}`);
    },
    create(data) {
      return API.request('/api/users', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    update(id, data) {
      return API.request(`/api/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    },
    resetPassword(id, password) {
      return API.request(`/api/users/${id}/reset-password`, {
        method: 'PUT',
        body: JSON.stringify({ password, password_baru: password }),
      });
    },
    toggleActive(id) {
      return API.request(`/api/users/${id}/toggle-active`, {
        method: 'PUT',
      });
    },
    delete(id) {
      return API.request(`/api/users/${id}`, {
        method: 'DELETE',
      });
    },
  },

  // Audit Log
  audit: {
    getAll(params = {}) {
      return API.get('/api/audit-log', params);
    },
  },

  // Settings & Role Permissions
  settings: {
    getKoridors() {
      return API.get('/api/settings/koridor');
    },
    addKoridor(nama) {
      return API.post('/api/settings/koridor', { nama });
    },
    deleteKoridor(nama) {
      return API.delete(`/api/settings/koridor/${encodeURIComponent(nama)}`);
    },
    getPermissions() {
      return API.get('/api/settings/permissions');
    },
    updatePermissions(permissions) {
      return API.put('/api/settings/permissions', { permissions });
    },
    getSystemInfo() {
      return API.get('/api/settings/system');
    },
  },
};

window.API = API;
window.DemoStore = DemoStore;
