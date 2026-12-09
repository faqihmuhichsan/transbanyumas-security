/**
 * Authentication Helper (Production Mode)
 * Strict password enforcement, Maintenance Mode check, dynamic role routing & session guard
 */

// A session ends after one hour without user activity.
const IDLE_TIMEOUT_MS = 60 * 60 * 1000;

const Auth = {
  getRedirectUrl(target) {
    const pathname = window.location.pathname;
    if (pathname.includes('/public/')) {
      return pathname.substring(0, pathname.lastIndexOf('/') + 1) + target;
    }
    return target;
  },

  getUser() {
    return API.getUser();
  },

  isAdminPanelUser(user) {
    if (!user) return false;
    if (user.role === 'super_admin' || user.dashboard_type === 'admin_panel') return true;
    if (!user.dashboard_type && user.role === 'admin') return true;
    return false;
  },

  getTargetPage(user) {
    return this.isAdminPanelUser(user) ? 'admin.html' : 'dashboard.html';
  },

  checkAuth(requiredScope = []) {
    const token = API.getToken();
    const user = API.getUser();

    if (!token || !user) {
      if (!window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
        window.location.href = this.getRedirectUrl('index.html');
      }
      return null;
    }

    // Support both legacy role arrays (e.g. ['admin', 'super_admin']) and scope string ('admin_panel')
    const requiresAdminPanel = requiredScope === 'admin_panel' ||
      (Array.isArray(requiredScope) &&
        requiredScope.length > 0 &&
        requiredScope.includes('super_admin') &&
        requiredScope.includes('admin') &&
        !requiredScope.includes('security'));

    if (requiresAdminPanel && !this.isAdminPanelUser(user)) {
      window.location.href = this.getRedirectUrl('dashboard.html');
      return null;
    }

    // A saved session that stayed idle for one hour is no longer valid.
    const lastActive = API.getLastActivity();
    if (lastActive && Date.now() - lastActive > IDLE_TIMEOUT_MS) {
      API.clearSession();
      if (!window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
        window.location.href = this.getRedirectUrl('index.html');
      }
      return null;
    }
    API.touchActivity();

    return user;
  },

  // Reset the idle timer on any real user action, and log out after one hour.
  startIdleGuard() {
    if (this._idleGuardOn) return;
    this._idleGuardOn = true;

    let lastWrite = 0;
    const mark = () => {
      const now = Date.now();
      if (now - lastWrite < 10000) return;
      lastWrite = now;
      API.touchActivity();
    };
    ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'visibilitychange']
      .forEach(ev => window.addEventListener(ev, mark, { passive: true }));

    setInterval(() => {
      if (!API.getToken()) return;
      const lastActive = API.getLastActivity();
      if (lastActive && Date.now() - lastActive > IDLE_TIMEOUT_MS) {
        API.clearSession();
        window.location.href = this.getRedirectUrl('index.html');
      }
    }, 30000);
  },

  redirectIfAuthenticated() {
    const token = API.getToken();
    const user = API.getUser();

    if (token && user) {
      const lastActive = API.getLastActivity();
      if (lastActive && Date.now() - lastActive > IDLE_TIMEOUT_MS) {
        API.clearSession();
        return;
      }
      window.location.href = this.getRedirectUrl(this.getTargetPage(user));
    }
  },

  async login(username, password) {
    try {
      const res = await API.auth.login(username, password);
      const token = res?.data?.token || res?.data?.accessToken;
      if (res && res.success && res.data && token) {
        // Purge any previous user's session before writing the fresh account
        API.clearSession();
        API.setToken(token);
        if (res.data.refreshToken) API.setRefreshToken(res.data.refreshToken);
        API.setUser(res.data.user);
        API.touchActivity();

        window.location.href = this.getRedirectUrl(this.getTargetPage(res.data.user));
        return res;
      }
      throw new Error(res.message || 'Login gagal.');
    } catch (err) {
      // Offline fallback ONLY if backend is genuinely unreachable (no HTTP status)
      const isOfflineNetwork = !err.status && (
        err.isNetworkError ||
        (err.message && err.message.includes('Koneksi ke server gagal'))
      );

      if (isOfflineNetwork) {
        API.DemoStore.init();
        const cfg = API.DemoStore.read(API.DemoStore.KEYS.PROD, {});
        const users = API.DemoStore.read(API.DemoStore.KEYS.USERS, []);
        const uLower = username.toLowerCase().trim();
        const found = users.find(u => u.username.toLowerCase() === uLower);

        if (!found) {
          throw new Error(`Username "${username}" tidak terdaftar. Dalam mode Production awal, hanya akun Super Admin yang tersedia dan akun lainnya dibuat oleh Super Admin.`);
        }

        if (cfg.maintenance_mode && found.role !== 'super_admin') {
          throw new Error(cfg.maintenance_message || 'Sistem sedang dalam pemeliharaan terjadwal.');
        }

        if (found.is_active === 0) {
          throw new Error('Akun Anda telah dinonaktifkan. Hubungi Super Admin.');
        }

        if (found.password !== password) {
          throw new Error(`Password salah untuk username "${username}".`);
        }

        const safeUser = API.DemoStore.enrichUser(found);
        const fakeToken = 'offline-demo-token-' + Date.now();
        API.clearSession();
        API.setToken(fakeToken);
        API.setUser(safeUser);
        API.DemoStore.addAudit(safeUser, 'LOGIN', { username: safeUser.username, role: safeUser.role }, 'users', safeUser.id);

        if (typeof showToast === 'function') {
          showToast(`Login berhasil! Selamat datang, ${safeUser.nama_lengkap}.`, 'ok');
        }

        setTimeout(() => {
          window.location.href = this.getRedirectUrl(this.getTargetPage(safeUser));
        }, 250);

        return { success: true, data: { user: safeUser, token: fakeToken } };
      }
      throw err;
    }
  },

  logout() {
    const user = API.getUser();
    const tok = API.getToken();
    if (tok && tok.startsWith('offline-demo-token-') && user) {
      API.DemoStore.addAudit(user, 'LOGOUT', { username: user.username });
    }
    API.clearSession();
    window.location.href = this.getRedirectUrl('index.html');
  },
};

window.Auth = Auth;

// Keep the idle guard running on every signed-in page.
if (API.getToken()) Auth.startIdleGuard();
