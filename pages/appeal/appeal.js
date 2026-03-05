Page({
  data: {
    nickname: '',
    reason: '',
    isLoading: false,
    errorMessage: '',
    submitted: false
  },

  handleNicknameInput(e) {
    this.setData({
      nickname: e.detail.value,
      errorMessage: ''
    });
  },

  handleReasonInput(e) {
    this.setData({
      reason: e.detail.value,
      errorMessage: ''
    });
  },

  validateNickname(nickname) {
    if (!nickname || !nickname.trim()) {
      return { valid: false, message: '请输入用户名' };
    }
    if (nickname.trim().length < 2) {
      return { valid: false, message: '用户名至少2位' };
    }
    return { valid: true, message: '' };
  },

  validateReason(reason) {
    if (!reason.trim()) {
      return { valid: false, message: '请输入申诉理由' };
    }
    if (reason.trim().length < 10) {
      return { valid: false, message: '申诉理由至少10个字符' };
    }
    if (reason.trim().length > 500) {
      return { valid: false, message: '申诉理由不能超过500个字符' };
    }
    return { valid: true, message: '' };
  },

  submitAppeal() {
    const { nickname, reason } = this.data;

    const nicknameValidation = this.validateNickname(nickname);
    if (!nicknameValidation.valid) {
      this.setData({ errorMessage: nicknameValidation.message });
      return;
    }

    const reasonValidation = this.validateReason(reason);
    if (!reasonValidation.valid) {
      this.setData({ errorMessage: reasonValidation.message });
      return;
    }

    const users = wx.getStorageSync('users') || [];
    const user = users.find(u => u.nickname === nickname.trim());

    if (!user) {
      this.setData({ errorMessage: '该用户名不存在' });
      return;
    }

    if (!user.isBanned) {
      this.setData({ errorMessage: '您的账号未被封禁，无需申诉' });
      return;
    }

    this.setData({ isLoading: true });

    setTimeout(() => {
      const appeals = wx.getStorageSync('accountAppeals') || [];

      const existingAppeal = appeals.find(a => a.userId === user.id && a.status === 'pending');
      if (existingAppeal) {
        this.setData({
          isLoading: false,
          errorMessage: '您已有待处理的申诉请求'
        });
        return;
      }

      const newAppeal = {
        id: 'appeal_' + Date.now(),
        userId: user.id,
        nickname: user.nickname,
        reason: reason.trim(),
        banReason: user.banReason || '未说明',
        status: 'pending',
        createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        processedAt: null,
        processedBy: null,
        processedResult: null
      };

      appeals.unshift(newAppeal);
      wx.setStorageSync('accountAppeals', appeals);

      const app = getApp();
      if (app.isCloudReady()) {
        app.uploadToCloud('accountAppeals', newAppeal).catch(e => {
          console.error('[CLOUD] 申诉上传失败:', e);
          app.addToPendingSyncQueue('add', 'accountAppeals', null, newAppeal);
        });
      } else {
        app.addToPendingSyncQueue('add', 'accountAppeals', null, newAppeal);
      }

      const logs = wx.getStorageSync('adminLogs') || [];
      logs.unshift({
        action: `收到账号申诉：${user.nickname}`,
        time: new Date().toLocaleString()
      });
      wx.setStorageSync('adminLogs', logs);

      this.setData({
        isLoading: false,
        submitted: true
      });

      wx.showToast({
        title: '申诉已提交',
        icon: 'success'
      });
    }, 500);
  },

  goToLogin() {
    wx.redirectTo({
      url: '/pages/login/login'
    });
  }
});
