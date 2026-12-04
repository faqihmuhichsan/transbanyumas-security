/**
 * Authentication Helper
 * Handles session protection, role redirects, dynamic DemoStore login fallback, and logout
 */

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

  checkAuth(requiredRoles = []) {
    const token = API.getToken();
    const user = API.getUser();

    if (!token || !user) {
      if (!window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
        window.location.href = this.getRedirectUrl('index.html');
      }
      return null;
    }

    if (requiredRoles.length > 0 && !requiredRoles.includes(user.role)) {
      if (user.role === 'security') {
        window.location.href = this.getRedirectUrl('dashboard.html');
      } else {
        window.location.href = this.getRedirectUrl('admin.html');
      }
      return null;
    }

    return user;
  },

  redirectIfAuthenticated() {
    const token = API.getToken();
    const user = API.getUser();

    if (token && user) {
      if (user.role === 'super_admin' || user.role === 'admin') {
        window.location.href = this.getRedirectUrl('admin.html');
      } else {
        window.location.href = this.getRedirectUrl('dashboard.html');
      }
    }
  },

  async login(username, password) {
    try {
      const res = await API.auth.login(username, password);
      const token = res?.data?.token || res?.data?.accessToken;
      if (res && res.success && res.data && token) {
        API.setToken(token);
        if (res.data.refreshToken) API.setRefreshToken(res.data.refreshToken);
        API.setUser(res.data.user);

        const target = (res.data.user.role === 'super_admin' || res.data.user.role === 'admin')
          ? 'admin.html'
          : 'dashboard.html';
        window.location.href = this.getRedirectUrl(target);
        return res;
      }
      throw new Error(res.message || 'Login gagal.');
    } catch (err) {
      // Standalone / Offline Demo Fallback if Node.js server isn't running
      if (err.message && (err.message.includes('backend') || err.message.includes('fetch') || err.message.includes('NetworkError') || err.message.includes('Failed'))) {
        API.DemoStore.init();
        const users = API.DemoStore.read(API.DemoStore.KEYS.USERS, []);
        const uLower = username.toLowerCase().trim();
        const found = users.find(u => u.username.toLowerCase() === uLower);

        if (!found) {
          throw new Error(`Username "${username}" tidak terdaftar. Hubungi Super Admin.`);
        }

        if (found.is_active === 0) {
          throw new Error('Akun Anda dinonaktifkan. Hubungi Super Admin.');
        }

        const shortcutPass = {
          superadmin: ['Admin@TransBms2024', 'superadmin', 'admin'],
          supervisor1: ['Spv@TransBms2024', 'supervisor1'],
          security1: ['Security@123', 'security1', '123456'],
          security2: ['Security@123', 'security2', '123456'],
          security3: ['Security@123', 'security3', '123456'],
        };

        const allowedAliases = shortcutPass[found.username] || [];
        const passMatches = found.password === password || allowedAliases.includes(password);

        if (!passMatches) {
          throw new Error(`Password salah untuk username "${username}".`);
        }

        const { password: _pw, ...safeUser } = found;
        const fakeToken = 'offline-demo-token-' + Date.now();
        API.setToken(fakeToken);
        API.setUser(safeUser);
        API.DemoStore.addAudit(safeUser, 'LOGIN', { username: safeUser.username, role: safeUser.role });

        if (typeof showToast === 'function') {
          showToast(`Selamat datang, ${safeUser.nama_lengkap}!`, 'ok');
        }

        const target = (safeUser.role === 'super_admin' || safeUser.role === 'admin')
          ? 'admin.html'
          : 'dashboard.html';

        setTimeout(() => {
          window.location.href = this.getRedirectUrl(target);
        }, 300);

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
