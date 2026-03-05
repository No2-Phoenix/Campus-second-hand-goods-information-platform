Page({
  data: {
    userInfo: {},
    isLoggedIn: false,
    showAvatarModal: false,
    showNicknameModal: false,
    showDeleteModal: false,
    tempAvatar: '',
    tempNickname: '',
    nicknameValidation: {
      valid: false,
      validChars: false,
      lengthValid: false,
      unique: true,
      status: '',
      message: ''
    },
    deletePassword: '',
    deleteConfirmPassword: '',
    deleteErrorMessage: '',
    isDeleting: false,
    unreadMessageCount: 0,
    hasUnreadMessage: false
  },

  onLoad() {
    this.checkLoginStatus();
  },

  onShow() {
    this.checkLoginStatus();
    this.updateUnreadCount();
  },

  updateUnreadCount() {
    const unreadCount = wx.getStorageSync('globalUnreadCount') || 0;
    this.setData({
      unreadMessageCount: unreadCount,
      hasUnreadMessage: unreadCount > 0
    });
  },

  checkLoginStatus() {
    const currentUser = wx.getStorageSync('currentUser');
    if (currentUser) {
      this.setData({
        userInfo: currentUser,
        isLoggedIn: true
      });
    } else {
      this.setData({
        userInfo: {},
        isLoggedIn: false
      });
    }
  },

  handleAvatarClick() {
    if (!this.data.isLoggedIn) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      return;
    }
    this.setData({
      showAvatarModal: true,
      tempAvatar: ''
    });
  },

  closeAvatarModal() {
    this.setData({
      showAvatarModal: false,
      tempAvatar: ''
    });
  },

  chooseAvatar() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFilePaths[0];
        
        wx.getFileInfo({
          filePath: tempFilePath,
          success: (fileInfo) => {
            if (fileInfo.size > 2 * 1024 * 1024) {
              wx.showToast({
                title: '图片不能超过2MB',
                icon: 'none'
              });
              return;
            }
            
            const fileType = tempFilePath.toLowerCase().split('.').pop();
            if (!['jpg', 'jpeg', 'png', 'gif'].includes(fileType)) {
              wx.showToast({
                title: '仅支持JPG/PNG格式',
                icon: 'none'
              });
              return;
            }
            
            this.setData({
              tempAvatar: tempFilePath
            });
          },
          fail: () => {
            wx.showToast({
              title: '图片读取失败',
              icon: 'none'
            });
          }
        });
      }
    });
  },

  saveAvatar() {
    const { tempAvatar, userInfo } = this.data;
    
    if (!tempAvatar) {
      wx.showToast({
        title: '请选择头像图片',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '保存中...'
    });

    try {
      const users = wx.getStorageSync('users') || [];
      const userIndex = users.findIndex(u => u.id === userInfo.id);
      
      if (userIndex > -1) {
        users[userIndex].avatar = tempAvatar;
        wx.setStorageSync('users', users);
        
        const updatedUser = { ...userInfo, avatar: tempAvatar };
        wx.setStorageSync('currentUser', updatedUser);
        
        this.setData({
          userInfo: updatedUser,
          showAvatarModal: false,
          tempAvatar: ''
        });
        
        wx.hideLoading();
        wx.showToast({
          title: '头像保存成功',
          icon: 'success'
        });
      }
    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: '保存失败',
        icon: 'none'
      });
    }
  },

  handleNicknameEdit() {
    if (!this.data.isLoggedIn) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      return;
    }
    
    this.setData({
      showNicknameModal: true,
      tempNickname: this.data.userInfo.nickname || '',
      nicknameValidation: this.validateNickname(this.data.userInfo.nickname || '')
    });
  },

  closeNicknameModal() {
    this.setData({
      showNicknameModal: false,
      tempNickname: '',
      nicknameValidation: {
        valid: false,
        validChars: false,
        lengthValid: false,
        unique: true,
        status: '',
        message: ''
      }
    });
  },

  handleNicknameInput(e) {
    const nickname = e.detail.value;
    const validation = this.validateNickname(nickname);
    
    this.setData({
      tempNickname: nickname,
      nicknameValidation: validation
    });
  },

  validateNickname(nickname) {
    const result = {
      valid: false,
      validChars: false,
      lengthValid: false,
      unique: true,
      status: '',
      message: ''
    };

    if (!nickname) {
      result.status = 'error';
      result.message = '请输入用户名';
      return result;
    }

    const length = nickname.length;
    result.lengthValid = length >= 2 && length <= 20;

    const validPattern = /^[\u4e00-\u9fa5a-zA-Z\-_.]+$/;
    result.validChars = validPattern.test(nickname);

    const users = wx.getStorageSync('users') || [];
    const currentUser = wx.getStorageSync('currentUser');
    const isDuplicate = users.some(u => 
      u.nickname === nickname && u.id !== currentUser?.id
    );
    result.unique = !isDuplicate;

    if (!result.lengthValid) {
      result.status = 'error';
      result.message = '用户名长度需为2-20个字符';
    } else if (!result.validChars) {
      result.status = 'error';
      result.message = '仅支持汉字、英文字母和符号(-_.)';
    } else if (!result.unique) {
      result.status = 'error';
      result.message = '该用户名已被使用';
    } else {
      result.valid = true;
      result.status = 'success';
      result.message = '用户名可用';
    }

    return result;
  },

  saveNickname() {
    const { tempNickname, nicknameValidation, userInfo } = this.data;

    if (!nicknameValidation.valid) {
      wx.showToast({
        title: nicknameValidation.message || '用户名格式不正确',
        icon: 'none'
      });
      return;
    }

    wx.showModal({
      title: '确认修改',
      content: `确定要将用户名修改为"${tempNickname}"吗？`,
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({
            title: '保存中...'
          });

          try {
            const users = wx.getStorageSync('users') || [];
            const userIndex = users.findIndex(u => u.id === userInfo.id);
            
            if (userIndex > -1) {
              users[userIndex].nickname = tempNickname;
              wx.setStorageSync('users', users);
              
              const updatedUser = { ...userInfo, nickname: tempNickname };
              wx.setStorageSync('currentUser', updatedUser);
              
              this.setData({
                userInfo: updatedUser,
                showNicknameModal: false,
                tempNickname: '',
                nicknameValidation: {
                  valid: false,
                  validChars: false,
                  lengthValid: false,
                  unique: true,
                  status: '',
                  message: ''
                }
              });
              
              wx.hideLoading();
              wx.showToast({
                title: '用户名修改成功',
                icon: 'success'
              });
            }
          } catch (error) {
            wx.hideLoading();
            wx.showToast({
              title: '保存失败',
              icon: 'none'
            });
          }
        }
      }
    });
  },

  preventClose() {},

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('currentUser');
          
          wx.showToast({
            title: '已退出登录',
            icon: 'success'
          });
          
          this.checkLoginStatus();
        }
      }
    });
  },

  showNotOpen() {
    wx.showModal({
      title: '提示',
      content: '暂未开放，敬请期待',
      showCancel: false,
      confirmText: '知道了',
      confirmColor: '#667eea'
    });
  },

  showDeleteAccountModal() {
    this.setData({
      showDeleteModal: true,
      deletePassword: '',
      deleteConfirmPassword: '',
      deleteErrorMessage: ''
    });
  },

  closeDeleteModal() {
    this.setData({
      showDeleteModal: false,
      deletePassword: '',
      deleteConfirmPassword: '',
      deleteErrorMessage: ''
    });
  },

  handleDeletePasswordInput(e) {
    this.setData({
      deletePassword: e.detail.value,
      deleteErrorMessage: ''
    });
  },

  handleDeleteConfirmPasswordInput(e) {
    this.setData({
      deleteConfirmPassword: e.detail.value,
      deleteErrorMessage: ''
    });
  },

  encryptPassword(password) {
    const app = getApp();
    return app.encryptPassword(password);
  },

  confirmDeleteAccount() {
    const { deletePassword, deleteConfirmPassword, isDeleting } = this.data;
    
    if (isDeleting) return;
    
    if (!deletePassword) {
      this.setData({ deleteErrorMessage: '请输入密码' });
      return;
    }
    
    if (deletePassword.length < 6) {
      this.setData({ deleteErrorMessage: '密码长度不能少于6位' });
      return;
    }
    
    if (deletePassword !== deleteConfirmPassword) {
      this.setData({ deleteErrorMessage: '两次密码输入不一致' });
      return;
    }

    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) {
      this.setData({ deleteErrorMessage: '请先登录' });
      return;
    }

    const users = wx.getStorageSync('users') || [];
    const userIndex = users.findIndex(u => u.id === currentUser.id);
    
    if (userIndex === -1) {
      this.setData({ deleteErrorMessage: '用户不存在' });
      return;
    }

    const encryptedPassword = this.encryptPassword(deletePassword);
    if (users[userIndex].password !== encryptedPassword) {
      this.setData({ deleteErrorMessage: '密码错误' });
      return;
    }

    this.setData({ isDeleting: true });

    const app = getApp();
    const deleteTime = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
    const userId = currentUser.id;
    const userPhone = currentUser.phone;
    const userNickname = currentUser.nickname;

    const backupData = {
      deletedUser: {
        ...users[userIndex],
        deletedAt: deleteTime,
        deleteReason: '用户自主注销'
      },
      deletedGoods: [],
      deletedDemands: [],
      deletedCollections: [],
      deletedMessages: []
    };

    const goods = wx.getStorageSync('goods') || [];
    const userGoods = goods.filter(g => g.userId === userId);
    backupData.deletedGoods = userGoods;
    
    const demands = wx.getStorageSync('demands') || [];
    const userDemands = demands.filter(d => d.userId === userId);
    backupData.deletedDemands = userDemands;
    
    const collections = wx.getStorageSync('collections') || {};
    const userCollections = collections[userId] || [];
    backupData.deletedCollections = userCollections;
    
    const messages = wx.getStorageSync('messages') || {};
    const userMessageChats = Object.keys(messages).filter(chatId => 
      chatId.includes(userId)
    );
    backupData.deletedMessages = userMessageChats.map(chatId => ({
      chatId: chatId,
      messages: messages[chatId]
    }));

    const deletedGoodsIds = userGoods.map(g => g.id);
    const remainingGoods = goods.filter(g => g.userId !== userId);
    wx.setStorageSync('goods', remainingGoods);
    
    const remainingDemands = demands.filter(d => d.userId !== userId);
    wx.setStorageSync('demands', remainingDemands);
    
    delete collections[userId];
    wx.setStorageSync('collections', collections);
    
    const remainingMessages = { ...messages };
    userMessageChats.forEach(chatId => {
      delete remainingMessages[chatId];
    });
    wx.setStorageSync('messages', remainingMessages);

    const passwordResetRequests = wx.getStorageSync('passwordResetRequests') || [];
    wx.setStorageSync('passwordResetRequests', passwordResetRequests.filter(r => r.userId !== userId));

    const feedbacks = wx.getStorageSync('feedbacks') || [];
    wx.setStorageSync('feedbacks', feedbacks.filter(f => f.userId !== userId));

    const backcodes = wx.getStorageSync('backcodes') || [];
    wx.setStorageSync('backcodes', backcodes.filter(b => b.userId !== userId));

    const accountAppeals = wx.getStorageSync('accountAppeals') || [];
    wx.setStorageSync('accountAppeals', accountAppeals.filter(a => a.userId !== userId));

    users.splice(userIndex, 1);
    wx.setStorageSync('users', users);
    wx.removeStorageSync('currentUser');

    if (app.isCloudReady()) {
      wx.cloud.callFunction({
        name: 'cleanupUserData',
        data: { action: 'delete_user_data', userId: userId }
      }).catch(e => console.error('[CLOUD] 注销账号数据删除失败:', e));
    }

    const accountDeleteLogs = wx.getStorageSync('accountDeleteLogs') || [];
    accountDeleteLogs.unshift({
      action: '账号注销',
      userId: userId,
      userPhone: userPhone,
      userNickname: userNickname,
      deleteTime: deleteTime,
      deletedGoodsCount: deletedGoodsIds.length,
      deletedDemandsCount: userDemands.length,
      deletedCollectionsCount: userCollections.length,
      deletedMessagesCount: userMessageChats.length,
      backupData: backupData,
      operator: userNickname
    });
    wx.setStorageSync('accountDeleteLogs', accountDeleteLogs);

    const adminLogs = wx.getStorageSync('adminLogs') || [];
    adminLogs.unshift({
      action: `用户注销账号：${userNickname}(${userPhone})`,
      details: `删除商品${deletedGoodsIds.length}件、需求${userDemands.length}条、收藏${userCollections.length}条、消息${userMessageChats.length}条`,
      operator: 'system',
      timestamp: deleteTime,
      userId: userId
    });
    wx.setStorageSync('adminLogs', adminLogs);

    if (app.isCloudReady()) {
      app.uploadToCloud('accountDeleteLogs', {
        action: '账号注销',
        userId: userId,
        userPhone: userPhone,
        userNickname: userNickname,
        deleteTime: deleteTime,
        deletedGoodsCount: deletedGoodsIds.length,
        deletedDemandsCount: userDemands.length,
        deletedCollectionsCount: userCollections.length,
        deletedMessagesCount: userMessageChats.length,
        operator: userNickname
      });
    }

    wx.showToast({
      title: '账号已注销',
      icon: 'success'
    });

    setTimeout(() => {
      wx.reLaunch({
        url: '/pages/index/index'
      });
    }, 1500);
  }
});
