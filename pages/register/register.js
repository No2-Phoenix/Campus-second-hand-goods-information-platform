Page({
  data: {
    nickname: '',
    password: '',
    confirmPassword: '',
    isLoading: false,
    errorMessage: '',
    showPassword: false,
    showConfirmPassword: false,
    isAgreed: false
  },

  onLoad() {
    const cachedAgreement = wx.getStorageSync('agreementAccepted');
    if (cachedAgreement) {
      this.setData({ isAgreed: true });
    }
  },

  handleNicknameInput(e) {
    this.setData({
      nickname: e.detail.value,
      errorMessage: ''
    });
  },

  handlePasswordInput(e) {
    this.setData({
      password: e.detail.value,
      errorMessage: ''
    });
  },

  handleConfirmPasswordInput(e) {
    this.setData({
      confirmPassword: e.detail.value,
      errorMessage: ''
    });
  },

  togglePassword() {
    this.setData({ showPassword: !this.data.showPassword });
  },

  toggleConfirmPassword() {
    this.setData({ showConfirmPassword: !this.data.showConfirmPassword });
  },

  validateNickname(nickname) {
    if (!nickname || nickname.trim().length < 2) {
      return { valid: false, message: '用户名至少2位' };
    }
    if (nickname.length > 20) {
      return { valid: false, message: '用户名不能超过20位' };
    }
    return { valid: true, message: '' };
  },

  validatePassword(password) {
    if (!password) {
      return { valid: false, message: '请输入密码' };
    }
    if (password.length < 6) {
      return { valid: false, message: '密码长度至少6位' };
    }
    if (password.length > 20) {
      return { valid: false, message: '密码长度不能超过20位' };
    }
    return { valid: true, message: '' };
  },

  encryptPassword(password) {
    return getApp().encryptPassword(password);
  },

  handleRegister() {
    const { nickname, password, confirmPassword, isAgreed } = this.data;

    if (!isAgreed) {
      this.setData({ errorMessage: '请先阅读并同意用户协议和隐私政策' });
      return;
    }

    const nicknameValidation = this.validateNickname(nickname);
    if (!nicknameValidation.valid) {
      this.setData({ errorMessage: nicknameValidation.message });
      return;
    }

    const passwordValidation = this.validatePassword(password);
    if (!passwordValidation.valid) {
      this.setData({ errorMessage: passwordValidation.message });
      return;
    }

    if (password !== confirmPassword) {
      this.setData({ errorMessage: '两次密码输入不一致' });
      return;
    }

    const app = getApp();
    const limitInfo = app.getUserLimitInfo();
    if (limitInfo.isFull) {
      this.setData({
        errorMessage: `注册人数已达上限(${limitInfo.max}人)，暂时无法注册`
      });
      return;
    }

    const users = wx.getStorageSync('users') || [];
    if (users.some(u => u.nickname === nickname.trim())) {
      this.setData({ errorMessage: '该用户名已被注册，请换一个' });
      return;
    }

    this.setData({ isLoading: true });

    const uniqueId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    const encryptedPassword = this.encryptPassword(password);

    const newUser = {
      id: uniqueId,
      nickname: nickname.trim(),
      password: encryptedPassword,
      avatar: '',
      isBanned: false,
      isAdmin: false,
      openid: '',
      createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
    };

    users.push(newUser);
    wx.setStorageSync('users', users);
    wx.setStorageSync('currentUser', newUser);

    // 云端同步：不含密码字段
    const cloudUserData = {
      id: newUser.id,
      nickname: newUser.nickname,
      avatar: newUser.avatar,
      isBanned: newUser.isBanned,
      isAdmin: newUser.isAdmin,
      createdAt: newUser.createdAt
    };

    if (app.isCloudReady()) {
      app.uploadToCloud('users', cloudUserData).catch(() => {
        app.addToPendingSyncQueue('add', 'users', null, cloudUserData);
      });
    } else {
      app.addToPendingSyncQueue('add', 'users', null, cloudUserData);
    }

    // 后台补全 openid
    if (app.isCloudReady()) {
      app.getOpenId().then(openid => {
        if (openid) {
          const list = wx.getStorageSync('users') || [];
          const idx = list.findIndex(u => u.id === uniqueId);
          if (idx > -1) {
            list[idx].openid = openid;
            wx.setStorageSync('users', list);
          }
        }
      }).catch(() => {});
    }

    // 生成备用码
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const backcode = [0, 0, 0, 0]
      .map(() => [0, 0, 0, 0].map(() => chars[Math.floor(Math.random() * chars.length)]).join(''))
      .join('-');

    this.setData({ isLoading: false });

    const showBackcodeModal = () => {
      wx.showModal({
        title: '注册成功！请保存备用码',
        content: `备用码：\n${backcode}\n\n忘记密码时可凭此验证身份，请截图保存，切勿告知他人。`,
        showCancel: false,
        confirmText: '我已保存',
        success: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }
      });
    };

    if (app.isCloudReady()) {
      app.uploadToCloud('backcodes', {
        userId: uniqueId,
        code: backcode
      }).then(() => {
        showBackcodeModal();
      }).catch(() => {
        wx.showToast({ title: '注册成功', icon: 'success' });
        setTimeout(() => { wx.switchTab({ url: '/pages/index/index' }); }, 1000);
      });
    } else {
      wx.showToast({ title: '注册成功', icon: 'success' });
      setTimeout(() => { wx.switchTab({ url: '/pages/index/index' }); }, 1000);
    }
  },

  goToLogin() {
    wx.redirectTo({ url: '/pages/login/login' });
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
