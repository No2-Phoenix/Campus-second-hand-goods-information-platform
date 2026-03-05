Page({
  data: {
    nickname: '',
    backcode: '',
    reason: '',
    isLoading: false,
    errorMessage: '',
    submitted: false
  },

  handleNicknameInput(e) {
    this.setData({ nickname: e.detail.value, errorMessage: '' });
  },

  handleBackcodeInput(e) {
    this.setData({ backcode: e.detail.value.toUpperCase(), errorMessage: '' });
  },

  handleReasonInput(e) {
    this.setData({ reason: e.detail.value, errorMessage: '' });
  },

  submitRequest() {
    const { nickname, backcode, reason } = this.data;

    if (!nickname || nickname.trim().length < 2) {
      this.setData({ errorMessage: '请输入用户名' });
      return;
    }

    if (!backcode) {
      this.setData({ errorMessage: '请输入备用码' });
      return;
    }

    const users = wx.getStorageSync('users') || [];
    const user = users.find(u => u.nickname === nickname.trim());

    if (!user) {
      this.setData({ errorMessage: '该用户名未注册' });
      return;
    }

    if (user.isAdmin) {
      this.setData({ errorMessage: '管理员账号不支持此操作' });
      return;
    }

    const app = getApp();
    if (!app.isCloudReady()) {
      this.setData({ errorMessage: '网络服务不可用，请稍后重试' });
      return;
    }

    this.setData({ isLoading: true });

    // 通过云函数校验备用码（用 userId 匹配）
    wx.cloud.callFunction({
      name: 'cleanupUserData',
      data: { action: 'verify_backcode', userId: user.id, backcode: backcode }
    }).then(res => {
      if (!res.result || !res.result.success) {
        this.setData({
          isLoading: false,
          errorMessage: (res.result && res.result.error) || '备用码错误'
        });
        return;
      }

      // 验证通过，提交重置请求
      const resetRequests = wx.getStorageSync('passwordResetRequests') || [];

      const existingRequest = resetRequests.find(r => r.userId === user.id && r.status === 'pending');
      if (existingRequest) {
        this.setData({ isLoading: false, errorMessage: '您已有待处理的密码重置请求' });
        return;
      }

      const newRequest = {
        id: 'reset_' + Date.now(),
        userId: user.id,
        nickname: user.nickname,
        reason: reason || '未说明',
        status: 'pending',
        createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        processedAt: null,
        processedBy: null
      };

      resetRequests.unshift(newRequest);
      wx.setStorageSync('passwordResetRequests', resetRequests);

      app.uploadToCloud('passwordResetRequests', newRequest).catch(() => {});

      const logs = wx.getStorageSync('adminLogs') || [];
      logs.unshift({ action: `收到密码重置请求：${user.nickname}`, time: new Date().toLocaleString() });
      wx.setStorageSync('adminLogs', logs);

      this.setData({ isLoading: false, submitted: true });
      wx.showToast({ title: '请求已提交', icon: 'success' });
    }).catch(() => {
      this.setData({ isLoading: false, errorMessage: '验证失败，请检查网络' });
    });
  },

  goToLogin() {
    wx.redirectTo({ url: '/pages/login/login' });
  }
});
