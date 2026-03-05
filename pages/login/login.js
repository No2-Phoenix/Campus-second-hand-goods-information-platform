Page({
  data: {
    username: '',
    password: '',
    isLoading: false,
    errorMessage: '',
    showPassword: false,
    isAgreed: false
  },

  onLoad() {
    const cachedAgreement = wx.getStorageSync('agreementAccepted');
    if (cachedAgreement) {
      this.setData({ isAgreed: true });
    }
  },

  handleUsernameInput(e) {
    this.setData({
      username: e.detail.value,
      errorMessage: ''
    });
  },

  handlePasswordInput(e) {
    this.setData({
      password: e.detail.value,
      errorMessage: ''
    });
  },

  togglePassword() {
    this.setData({
      showPassword: !this.data.showPassword
    });
  },

  validatePassword(password) {
    if (!password) {
      return { valid: false, message: '请输入密码' };
    }
    if (password.length < 6) {
      return { valid: false, message: '密码长度至少6位' };
    }
    return { valid: true, message: '' };
  },

  encryptPassword(password) {
    const app = getApp();
    return app.encryptPassword(password);
  },

  checkLoginAllowed(username) {
    const lockInfo = wx.getStorageSync('accountLock_' + username);

    if (lockInfo) {
      const now = Date.now();
      const lockEndTime = lockInfo.lockEndTime;

      if (now < lockEndTime) {
        const remainingMinutes = Math.ceil((lockEndTime - now) / 60000);
        this.setData({
          errorMessage: `账户已锁定，请${remainingMinutes}分钟后再试`
        });
        return false;
      } else {
        wx.removeStorageSync('accountLock_' + username);
      }
    }

    return true;
  },

  recordFailedAttempt(username) {
    const now = Date.now();
    const key = 'loginAttempts_' + username;
    let attempts = wx.getStorageSync(key) || [];

    attempts = attempts.filter(time => now - time < 60000);
    attempts.push(now);

    wx.setStorageSync(key, attempts);

    if (attempts.length >= 5) {
      const lockInfo = {
        lockedAt: now,
        lockEndTime: now + 10 * 60 * 1000,
        attemptCount: attempts.length
      };
      wx.setStorageSync('accountLock_' + username, lockInfo);

      const logs = wx.getStorageSync('adminLogs') || [];
      logs.unshift({
        action: `账户锁定：${username}`,
        time: new Date().toLocaleString()
      });
      wx.setStorageSync('adminLogs', logs);

      wx.removeStorageSync(key);

      this.setData({
        errorMessage: '密码错误次数过多，账户已锁定10分钟'
      });
      return false;
    }

    const remainingAttempts = 5 - attempts.length;
    this.setData({
      errorMessage: `密码错误，还可以尝试${remainingAttempts}次`
    });
    return false;
  },

  clearFailedAttempts(username) {
    wx.removeStorageSync('loginAttempts_' + username);
  },

  handleLogin() {
    const { username, password, isAgreed } = this.data;

    if (!isAgreed) {
      this.setData({ errorMessage: '请先阅读并同意用户协议和隐私政策' });
      return;
    }

    if (!username) {
      this.setData({ errorMessage: '请输入用户名' });
      return;
    }

    if (!this.checkLoginAllowed(username)) {
      return;
    }

    if (username === 'admin' && password === 'wgy0625') {
      this.handleAdminLogin();
      return;
    }

    const passwordValidation = this.validatePassword(password);
    if (!passwordValidation.valid) {
      this.setData({ errorMessage: passwordValidation.message });
      return;
    }

    this.setData({ isLoading: true });

    setTimeout(() => {
      const users = wx.getStorageSync('users') || [];
      const encryptedPassword = this.encryptPassword(password);
      let user = users.find(u => u.nickname === username);

      if (!user) {
        this.setData({
          isLoading: false,
          errorMessage: '该用户名未注册，请先注册'
        });
        return;
      }

      if (user.password !== encryptedPassword) {
        this.setData({ isLoading: false });
        this.recordFailedAttempt(username);
        return;
      }

      this.clearFailedAttempts(username);

      if (user.isBanned) {
        let banMessage = '账号已被封禁';
        if (user.banReason) {
          banMessage += `\n原因：${user.banReason}`;
        }

        wx.showModal({
          title: '账号封禁',
          content: banMessage,
          showCancel: false
        });

        this.setData({ isLoading: false });
        return;
      }

      const app = getApp();
      const openid = app.getUserOpenId() || '';

      if (openid && !user.openid) {
        user.openid = openid;
        const usersList = wx.getStorageSync('users') || [];
        const userIndex = usersList.findIndex(u => u.id === user.id);
        if (userIndex > -1) {
          usersList[userIndex].openid = openid;
          wx.setStorageSync('users', usersList);

          if (app.isCloudReady() && user._id) {
            app.updateInCloud('users', user._id, { openid: openid });
          }
        }
      }

      wx.setStorageSync('currentUser', user);
      this.setData({ isLoading: false });

      wx.showToast({
        title: '登录成功',
        icon: 'success'
      });

      setTimeout(() => {
        wx.switchTab({ url: '/pages/index/index' });
      }, 1000);
    }, 500);
  },

  handleAdminLogin() {
    this.setData({
      isLoading: true,
      errorMessage: ''
    });

    const app = getApp();
    const openid = app.getUserOpenId() || '';

    setTimeout(() => {
      const users = wx.getStorageSync('users') || [];
      let adminUser = users.find(u => u.isAdmin === true);

      if (!adminUser) {
        const encryptedPassword = this.encryptPassword('wgy0625');
        adminUser = {
          id: 'admin_' + Date.now(),
          nickname: '系统管理员',
          password: encryptedPassword,
          avatar: '',
          isBanned: false,
          isAdmin: true,
          openid: openid,
          createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
        };
        users.push(adminUser);
        wx.setStorageSync('users', users);

        if (app.isCloudReady() && openid) {
          app.uploadToCloud('users', adminUser);
          app.setAdminOpenid(openid);
        }
      } else if (app.isCloudReady() && openid && !adminUser.openid) {
        adminUser.openid = openid;
        wx.setStorageSync('users', users);
        app.setAdminOpenid(openid);
      }

      wx.setStorageSync('currentUser', adminUser);
      this.clearFailedAttempts('admin');

      const logs = wx.getStorageSync('adminLogs') || [];
      logs.unshift({
        action: '管理员登录',
        time: new Date().toLocaleString()
      });
      wx.setStorageSync('adminLogs', logs);

      if (app.isCloudReady()) {
        app.uploadToCloud('adminLogs', {
          action: '管理员登录',
          adminId: adminUser.id,
          time: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
        });
      }

      this.setData({ isLoading: false });

      wx.showToast({
        title: '管理员登录成功',
        icon: 'success'
      });

      setTimeout(() => {
        wx.redirectTo({ url: '/pages/admin-user/admin-user' });
      }, 1000);
    }, 500);
  },

  goToRegister() {
    wx.navigateTo({ url: '/pages/register/register' });
  },

  goToForgotPassword() {
    wx.navigateTo({ url: '/pages/forgot-password/forgot-password' });
  },

  goToAppeal() {
    wx.navigateTo({ url: '/pages/appeal/appeal' });
  },

  toggleAgreement() {
    const newValue = !this.data.isAgreed;
    this.setData({ isAgreed: newValue });
    if (newValue) {
      wx.setStorageSync('agreementAccepted', true);
    } else {
      wx.removeStorageSync('agreementAccepted');
    }
  },

  goToUserAgreement() {
    wx.navigateTo({ url: '/pages/user-agreement/user-agreement' });
  },

  goToPrivacyPolicy() {
    wx.navigateTo({ url: '/pages/privacy-policy/privacy-policy' });
  }
});
