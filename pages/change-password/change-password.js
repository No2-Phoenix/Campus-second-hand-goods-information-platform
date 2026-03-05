Page({
  data: {
    phone: '',
    originalPassword: '',
    newPassword: '',
    confirmPassword: '',
    showOriginalPassword: false,
    showNewPassword: false,
    showConfirmPassword: false,
    isLoading: false,
    errors: {
      originalPassword: '',
      newPassword: '',
      confirmPassword: ''
    },
    validation: {
      length: false,
      uppercase: false,
      lowercase: false,
      number: false,
      special: false
    }
  },

  onLoad() {
    this.loadCurrentUser();
  },

  loadCurrentUser() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      wx.redirectTo({
        url: '/pages/login/login'
      });
      return;
    }

    this.setData({
      phone: currentUser.phone || ''
    });
  },

  handleOriginalPasswordInput(e) {
    const value = e.detail.value;
    this.setData({
      originalPassword: value,
      'errors.originalPassword': ''
    });
  },

  handleNewPasswordInput(e) {
    const value = e.detail.value;
    this.validateNewPassword(value);
    this.setData({
      newPassword: value,
      'errors.newPassword': ''
    });
  },

  handleConfirmPasswordInput(e) {
    const value = e.detail.value;
    this.setData({
      confirmPassword: value,
      'errors.confirmPassword': ''
    });
  },

  toggleOriginalPassword() {
    this.setData({
      showOriginalPassword: !this.data.showOriginalPassword
    });
  },

  toggleNewPassword() {
    this.setData({
      showNewPassword: !this.data.showNewPassword
    });
  },

  toggleConfirmPassword() {
    this.setData({
      showConfirmPassword: !this.data.showConfirmPassword
    });
  },

  validateNewPassword(password) {
    const validation = {
      length: password.length >= 8,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      number: /[0-9]/.test(password),
      special: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)
    };

    const allValid = validation.length && validation.uppercase && 
                     validation.lowercase && validation.number && validation.special;

    this.setData({
      validation: validation,
      isValidPassword: allValid
    });

    return allValid;
  },

  encryptPassword(password) {
    const app = getApp();
    return app.encryptPassword(password);
  },

  validateForm() {
    const { originalPassword, newPassword, confirmPassword } = this.data;
    let isValid = true;
    const errors = {
      originalPassword: '',
      newPassword: '',
      confirmPassword: ''
    };

    if (!originalPassword) {
      errors.originalPassword = '请输入原密码';
      isValid = false;
    } else {
      const currentUser = wx.getStorageSync('currentUser');
      const users = wx.getStorageSync('users') || [];
      const user = users.find(u => u.id === currentUser.id);
      
      if (user) {
        const encryptedOriginal = this.encryptPassword(originalPassword);
        if (encryptedOriginal !== user.password) {
          errors.originalPassword = '原密码输入错误';
          isValid = false;
        }
      }
    }

    if (!newPassword) {
      errors.newPassword = '请输入新密码';
      isValid = false;
    } else if (!this.validateNewPassword(newPassword)) {
      errors.newPassword = '密码复杂度不足';
      isValid = false;
    }

    if (!confirmPassword) {
      errors.confirmPassword = '请再次输入新密码';
      isValid = false;
    } else if (newPassword !== confirmPassword) {
      errors.confirmPassword = '两次输入的密码不一致';
      isValid = false;
    }

    this.setData({ errors });
    return isValid;
  },

  submitChangePassword() {
    if (!this.validateForm()) {
      return;
    }

    this.setData({ isLoading: true });

    setTimeout(() => {
      try {
        const currentUser = wx.getStorageSync('currentUser');
        const users = wx.getStorageSync('users') || [];
        const userIndex = users.findIndex(u => u.id === currentUser.id);

        if (userIndex > -1) {
          const encryptedNewPassword = this.encryptPassword(this.data.newPassword);
          users[userIndex].password = encryptedNewPassword;
          wx.setStorageSync('users', users);

          wx.showToast({
            title: '密码修改成功',
            icon: 'success'
          });

          setTimeout(() => {
            wx.navigateBack();
          }, 1500);
        } else {
          this.setData({
            isLoading: false,
            'errors.originalPassword': '用户不存在'
          });
        }
      } catch (error) {
        this.setData({ isLoading: false });
        wx.showToast({
          title: '修改失败，请重试',
          icon: 'none'
        });
      }
    }, 500);
  },

  goBack() {
    wx.navigateBack();
  }
});
