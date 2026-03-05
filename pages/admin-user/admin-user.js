Page({
  data: {
    currentTab: 'users',
    users: [],
    filteredUsers: [],
    bannedUsers: [],
    announcements: [],
    adminLogs: [],
    banLogs: [],
    passwordResetRequests: [],
    accountAppeals: [],
    feedbacks: [],
    filteredFeedbacks: [],
    filterFeedbackType: '',
    filterFeedbackStatus: '',
    searchKeyword: '',
    showBanModal: false,
    showClearModal: false,
    targetUser: {},
    banReason: '',
    unbanTime: '',
    isUnban: false,
    clearWarning: '',
    clearType: '',
    showAnnounceModal: false,
    announceTitle: '',
    announceContent: '',
    showEditModal: false,
    editingAnnounce: null,
    editingTitle: '',
    editingContent: '',
    showFeedbackModal: false,
    currentFeedback: null,
    handleStatus: 'processing',
    handleNote: '',
    goods: [],
    filteredGoods: [],
    selectedGoods: [],
    goodsSearchKeyword: '',
    statusFilterOptions: ['全部', '在售', '已售', '已删除'],
    statusFilterIndex: 0,
    demands: [],
    filteredDemands: [],
    selectedDemands: [],
    demandSearchKeyword: '',
    deletedAccounts: [],
    showDeleteAccountModal: false,
    targetDeleteUser: {},
    syncStatus: {
      syncing: false,
      lastSyncTime: null,
      pendingCount: 0
    }
  },

  onLoad() {
    this.checkAdminPermission();
    this.loadUsers();
    this.loadAnnouncements();
    this.loadAdminLogs();
    this.loadPasswordResetRequests();
    this.loadAccountAppeals();
    this.loadFeedbacks();
    this.loadGoodsList();
    this.loadDemandsList();
    this.loadDeletedAccounts();
    this.updateSyncStatus();
  },

  onShow() {
    this.loadUsers();
    if (this.data.currentTab === 'goods') {
      this.loadGoodsList();
    }
    if (this.data.currentTab === 'demands') {
      this.loadDemandsList();
    }
    if (this.data.currentTab === 'delete') {
      this.loadDeletedAccounts();
    }
    this.updateSyncStatus();
  },

  updateSyncStatus() {
    const pendingQueue = wx.getStorageSync('pendingSyncQueue') || [];
    this.setData({
      'syncStatus.pendingCount': pendingQueue.length,
      'syncStatus.lastSyncTime': wx.getStorageSync('lastSyncTime') || null
    });
  },

  async syncAllData() {
    const app = getApp();
    if (!app.isCloudReady()) {
      wx.showToast({
        title: '云端未就绪',
        icon: 'none'
      });
      return;
    }

    this.setData({ 'syncStatus.syncing': true });
    wx.showLoading({ title: '同步中...' });

    try {
      await app.processPendingSyncQueue();
      
      const users = wx.getStorageSync('users') || [];
      const goods = wx.getStorageSync('goods') || [];
      const demands = wx.getStorageSync('demands') || [];
      
      await app.batchUploadToCloud('users', users);
      await app.batchUploadToCloud('goods', goods);
      await app.batchUploadToCloud('demands', demands);
      
      wx.setStorageSync('lastSyncTime', new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'));
      
      this.updateSyncStatus();
      
      wx.hideLoading();
      wx.showToast({
        title: '同步完成',
        icon: 'success'
      });
    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: '同步失败',
        icon: 'none'
      });
      console.error('同步失败:', error);
    } finally {
      this.setData({ 'syncStatus.syncing': false });
    }
  },

  async loadDeletedAccounts() {
    const deletedAccounts = wx.getStorageSync('accountDeleteLogs') || [];
    this.setData({
      deletedAccounts: deletedAccounts,
      pendingDeleteRequests: wx.getStorageSync('pendingDeleteRequests') || []
    });

    const app = getApp();
    if (app.isCloudReady()) {
      try {
        const cloudLogs = await app.getFromCloud('accountDeleteLogs', {}, { orderBy: 'deleteTime_desc' });
        if (cloudLogs && cloudLogs.length > 0) {
          wx.setStorageSync('accountDeleteLogs', cloudLogs);
          this.setData({ deletedAccounts: cloudLogs });
        }
      } catch (e) {
        console.error('[CLOUD] 获取注销账号日志失败:', e);
      }
    }
  },

  showDeleteAccountModal(e) {
    const user = e.currentTarget.dataset.user;
    this.setData({
      showDeleteAccountModal: true,
      targetDeleteUser: user
    });
  },

  closeDeleteAccountModal() {
    this.setData({
      showDeleteAccountModal: false,
      targetDeleteUser: {}
    });
  },

  confirmDeleteAccount() {
    const { targetDeleteUser } = this.data;
    const that = this;

    wx.showModal({
      title: '确认删除',
      content: `确定要彻底删除用户 "${targetDeleteUser.nickname}" 的所有数据吗？此操作不可恢复！`,
      success(res) {
        if (res.confirm) {
          that.executeDeleteAccount(targetDeleteUser);
        }
      }
    });
  },

  async executeDeleteAccount(user) {
    const app = getApp();
    const currentUser = wx.getStorageSync('currentUser');

    wx.showLoading({
      title: '删除中...'
    });

    try {
      const users = wx.getStorageSync('users') || [];
      const userIndex = users.findIndex(u => u.id === user.id);

      if (userIndex > -1) {
        users.splice(userIndex, 1);
        wx.setStorageSync('users', users);
      }

      const goods = wx.getStorageSync('goods') || [];
      const userGoods = goods.filter(g => g.userId === user.id);
      const remainingGoods = goods.filter(g => g.userId !== user.id);
      wx.setStorageSync('goods', remainingGoods);

      const demands = wx.getStorageSync('demands') || [];
      const userDemands = demands.filter(d => d.userId === user.id);
      const remainingDemands = demands.filter(d => d.userId !== user.id);
      wx.setStorageSync('demands', remainingDemands);

      if (app.isCloudReady() && user._id) {
        await app.deleteInCloud('users', user._id);
        
        for (const g of userGoods) {
          if (g._id) {
            await app.deleteInCloud('goods', g._id);
          }
        }
        
        for (const d of userDemands) {
          if (d._id) {
            await app.deleteInCloud('demands', d._id);
          }
        }
      }

      const adminLogs = wx.getStorageSync('adminLogs') || [];
      adminLogs.unshift({
        action: `彻底删除用户：${user.nickname}`,
        details: `删除商品${userGoods.length}件、需求${userDemands.length}条`,
        operator: currentUser ? currentUser.nickname : '管理员',
        time: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        targetId: user.id
      });
      wx.setStorageSync('adminLogs', adminLogs);

      this.loadDeletedAccounts();
      this.loadUsers();

      wx.hideLoading();
      wx.showToast({
        title: '删除成功',
        icon: 'success'
      });

      this.closeDeleteAccountModal();
    } catch (error) {
      wx.hideLoading();
      console.error('删除用户失败:', error);
      wx.showToast({
        title: '删除失败',
        icon: 'none'
      });
    }
  },

  async permanentlyDeleteGoods(goodsId) {
    const app = getApp();
    const goods = wx.getStorageSync('goods') || [];
    const goodsIndex = goods.findIndex(g => g.id === goodsId);

    if (goodsIndex === -1) {
      wx.showToast({
        title: '商品不存在',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '彻底删除中...'
    });

    try {
      const deletedGoods = goods[goodsIndex];
      goods.splice(goodsIndex, 1);
      wx.setStorageSync('goods', goods);

      if (app.isCloudReady() && deletedGoods._id) {
        const result = await app.deleteInCloud('goods', deletedGoods._id);
        if (!result.success) {
          console.warn('云端删除失败，已加入队列');
        }
      }

      this.loadGoodsList();

      wx.hideLoading();
      wx.showToast({
        title: '彻底删除成功',
        icon: 'success'
      });
    } catch (error) {
      wx.hideLoading();
      console.error('彻底删除商品失败:', error);
      wx.showToast({
        title: '删除失败',
        icon: 'none'
      });
    }
  },

  checkAdminPermission() {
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

    const isAdmin = currentUser.isAdmin === true;
    
    if (!isAdmin) {
      wx.showToast({
        title: '无权限访问',
        icon: 'none'
      });
      wx.redirectTo({
        url: '/pages/index/index'
      });
      return;
    }
  },

  loadUsers() {
    const localUsers = wx.getStorageSync('users') || [];
    const bannedUsers = localUsers.filter(u => u.isBanned === true);
    this.setData({
      users: localUsers,
      filteredUsers: localUsers,
      bannedUsers
    });

    // 通过云函数获取所有用户（绕过「仅创建者可读写」权限限制）
    const app = getApp();
    if (!app.isCloudReady()) return;

    wx.cloud.callFunction({
      name: 'cleanupUserData',
      data: { action: 'get_all_users' }
    }).then(res => {
      if (!res.result || !res.result.success) return;
      const cloudUsers = res.result.data || [];
      // 回调时重新读取最新本地数据，避免 stale closure 覆盖中间的密码修改
      const freshLocalUsers = wx.getStorageSync('users') || [];
      const freshLocalIds = new Set(freshLocalUsers.map(u => u.id));
      // 本地已有的保持不变（含 password 等完整字段），云端独有的追加
      const merged = [
        ...freshLocalUsers,
        ...cloudUsers.filter(u => u.id && !freshLocalIds.has(u.id))
      ];
      // 同步到本地 storage，方便后续操作
      wx.setStorageSync('users', merged);
      const allBanned = merged.filter(u => u.isBanned === true);
      this.setData({
        users: merged,
        filteredUsers: merged,
        bannedUsers: allBanned
      });
    }).catch(() => {});
  },

  loadGoodsList() {
    const app = getApp();
    const localGoods = wx.getStorageSync('goods') || [];
    const users = wx.getStorageSync('users') || [];
    
    const loadAndProcessGoods = (goodsData) => {
      const goodsWithSeller = goodsData.map(g => {
        const seller = users.find(u => u.id === g.userId);
        return {
          ...g,
          sellerName: seller ? seller.nickname : '未知'
        };
      });
      
      this.setData({
        goods: goodsWithSeller,
        filteredGoods: goodsWithSeller
      });
      
      this.filterGoods();
    };
    
    if (app.isCloudReady()) {
      app.getFromCloud('goods', {}, { orderBy: 'createdAt_desc' }).then(cloudGoods => {
        if (cloudGoods && cloudGoods.length > 0) {
          wx.setStorageSync('goods', cloudGoods);
          loadAndProcessGoods(cloudGoods);
        } else {
          loadAndProcessGoods(localGoods);
        }
      }).catch(err => {
        console.error('加载云端商品失败:', err);
        loadAndProcessGoods(localGoods);
      });
    } else {
      loadAndProcessGoods(localGoods);
    }
  },

  onGoodsSearch(e) {
    this.setData({ goodsSearchKeyword: e.detail.value });
    this.filterGoods();
  },

  onStatusFilterChange(e) {
    this.setData({ statusFilterIndex: e.detail.value });
    this.filterGoods();
  },

  filterGoods() {
    const { goods, goodsSearchKeyword, statusFilterOptions } = this.data;
    const statusFilterIndex = this.data.statusFilterIndex !== undefined ? this.data.statusFilterIndex : 0;
    let filtered = [...goods];
    
    if (goodsSearchKeyword) {
      const keyword = goodsSearchKeyword.toLowerCase();
      filtered = filtered.filter(g => 
        g.title.toLowerCase().includes(keyword) ||
        g.description.toLowerCase().includes(keyword)
      );
    }
    
    const status = statusFilterOptions[statusFilterIndex];
    if (status === '在售') {
      filtered = filtered.filter(g => !g.isSold && !g.isAdminDeleted);
    } else if (status === '已售') {
      filtered = filtered.filter(g => g.isSold && !g.isAdminDeleted);
    } else if (status === '已删除') {
      filtered = filtered.filter(g => g.isAdminDeleted);
    } else if (status === '全部') {
      filtered = filtered.filter(g => !g.isAdminDeleted);
    }
    
    this.setData({ filteredGoods: filtered });
  },

  toggleGoodsSelect(e) {
    const goodsId = e.currentTarget.dataset.id;
    const { selectedGoods } = this.data;
    const index = selectedGoods.indexOf(goodsId);
    
    if (index > -1) {
      selectedGoods.splice(index, 1);
    } else {
      selectedGoods.push(goodsId);
    }
    
    this.setData({ selectedGoods });
  },

  clearGoodsSelection() {
    this.setData({ selectedGoods: [] });
  },

  confirmDeleteGoods(e) {
    const goodsId = e.currentTarget.dataset.id;
    const that = this;
    
    wx.showModal({
      title: '确认删除',
      content: '确定要删除该商品吗？此操作不可撤销',
      success(res) {
        if (res.confirm) {
          that.deleteGoods(goodsId, '管理员删除');
        }
      }
    });
  },

  async deleteGoods(goodsId, reason) {
    const app = getApp();
    const currentUser = wx.getStorageSync('currentUser');
    
    const goods = wx.getStorageSync('goods') || [];
    const goodsIndex = goods.findIndex(g => g.id === goodsId);
    
    if (goodsIndex === -1) {
      wx.showToast({
        title: '商品不存在或已删除',
        icon: 'none',
        duration: 3000
      });
      return;
    }

    wx.showLoading({
      title: '删除中...'
    });

    const deletedGoods = { ...goods[goodsIndex] };
    const now = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');

    try {
      goods[goodsIndex].isAdminDeleted = true;
      goods[goodsIndex].deletedAt = now;
      goods[goodsIndex].deleteReason = reason;
      goods[goodsIndex].deletedBy = currentUser ? currentUser.nickname : '管理员';
      wx.setStorageSync('goods', goods);
      
      const backupData = wx.getStorageSync('goodsDeleteBackup') || [];
      backupData.unshift({
        ...deletedGoods,
        deletedAt: now,
        deleteReason: reason,
        deletedBy: currentUser ? currentUser.nickname : '管理员'
      });
      wx.setStorageSync('goodsDeleteBackup', backupData.slice(0, 100));
      
      const adminLogs = wx.getStorageSync('adminLogs') || [];
      adminLogs.unshift({
        action: '商品删除',
        targetId: goodsId,
        targetTitle: deletedGoods.title,
        reason: reason,
        operator: currentUser ? currentUser.nickname : '管理员',
        time: now
      });
      wx.setStorageSync('adminLogs', adminLogs);
      
      if (app.isCloudReady() && (deletedGoods._id || deletedGoods.id)) {
        try {
          const funcResult = await wx.cloud.callFunction({
            name: 'cleanupUserData',
            data: {
              action: 'admin_delete_goods',
              goodsDbId: deletedGoods._id || null,
              goodsId: deletedGoods.id || null
            }
          });
          const cloudResult = funcResult.result || { success: false };

          if (!cloudResult.success) {
            console.error('[CLOUD] 云函数删除商品失败:', cloudResult.error);
            wx.showModal({
              title: '云端删除失败',
              content: '本地已删除该商品，但云端删除失败，普通用户可能仍可见。是否重试？',
              success: (res) => {
                if (res.confirm) {
                  wx.cloud.callFunction({
                    name: 'cleanupUserData',
                    data: {
                      action: 'admin_delete_goods',
                      goodsDbId: deletedGoods._id || null,
                      goodsId: deletedGoods.id || null
                    }
                  });
                }
              }
            });
          }
        } catch (cloudErr) {
          console.error('[CLOUD] 调用云函数失败:', cloudErr);
        }

        await app.uploadToCloud('adminLogs', {
          action: '商品删除',
          targetId: goodsId,
          targetTitle: deletedGoods.title,
          reason: reason,
          operator: currentUser ? currentUser.nickname : '管理员',
          time: now
        });
      }
      
      this.loadGoodsList();
      
      wx.hideLoading();
      wx.showToast({
        title: '删除成功',
        icon: 'success',
        duration: 2000
      });
    } catch (error) {
      wx.hideLoading();
      console.error('删除商品失败:', error);
      wx.showToast({
        title: error && error.message ? error.message : '删除失败，请重试',
        icon: 'none',
        duration: 3000
      });
    }
  },

  batchDeleteGoods() {
    const { selectedGoods } = this.data;
    const that = this;
    
    wx.showModal({
      title: '批量删除',
      content: `确定要删除选中的 ${selectedGoods.length} 个商品吗？此操作不可恢复！`,
      success(res) {
        if (res.confirm) {
          selectedGoods.forEach(goodsId => {
            that.deleteGoods(goodsId, '管理员批量删除');
          });
          that.setData({ selectedGoods: [] });
        }
      }
    });
  },

  loadDemandsList() {
    const app = getApp();
    const localDemands = wx.getStorageSync('demands') || [];
    const users = wx.getStorageSync('users') || [];

    const processDemandsData = (demandsData) => {
      const demandsWithUser = demandsData.map(d => {
        const poster = users.find(u => u.id === d.userId);
        return {
          ...d,
          posterName: poster ? poster.nickname : (d.userName || '未知')
        };
      });
      this.setData({
        demands: demandsWithUser,
        filteredDemands: demandsWithUser
      });
      this.filterDemands();
    };

    if (app.isCloudReady()) {
      app.getFromCloud('demands', {}, { orderBy: 'createdAt_desc' }).then(cloudDemands => {
        if (cloudDemands && cloudDemands.length > 0) {
          wx.setStorageSync('demands', cloudDemands);
          processDemandsData(cloudDemands);
        } else {
          processDemandsData(localDemands);
        }
      }).catch(err => {
        console.error('加载云端需求失败:', err);
        processDemandsData(localDemands);
      });
    } else {
      processDemandsData(localDemands);
    }
  },

  onDemandSearch(e) {
    this.setData({ demandSearchKeyword: e.detail.value });
    this.filterDemands();
  },

  filterDemands() {
    const { demands, demandSearchKeyword } = this.data;
    let filtered = demands.filter(d => !d.isAdminDeleted);

    if (demandSearchKeyword) {
      const keyword = demandSearchKeyword.toLowerCase();
      filtered = filtered.filter(d =>
        (d.title && d.title.toLowerCase().includes(keyword)) ||
        (d.description && d.description.toLowerCase().includes(keyword)) ||
        (d.posterName && d.posterName.toLowerCase().includes(keyword))
      );
    }

    this.setData({ filteredDemands: filtered });
  },

  toggleDemandSelect(e) {
    const demandId = e.currentTarget.dataset.id;
    const { selectedDemands } = this.data;
    const index = selectedDemands.indexOf(demandId);
    if (index > -1) {
      selectedDemands.splice(index, 1);
    } else {
      selectedDemands.push(demandId);
    }
    this.setData({ selectedDemands });
  },

  clearDemandSelection() {
    this.setData({ selectedDemands: [] });
  },

  confirmDeleteDemand(e) {
    const demandId = e.currentTarget.dataset.id;
    const that = this;
    wx.showModal({
      title: '确认删除',
      content: '确定要删除该需求帖吗？此操作不可撤销',
      success(res) {
        if (res.confirm) {
          that.deleteDemand(demandId, '管理员删除');
        }
      }
    });
  },

  async deleteDemand(demandId, reason) {
    const app = getApp();
    const currentUser = wx.getStorageSync('currentUser');

    const demands = wx.getStorageSync('demands') || [];
    const demandIndex = demands.findIndex(d => d.id === demandId);

    if (demandIndex === -1) {
      wx.showToast({ title: '需求不存在或已删除', icon: 'none', duration: 3000 });
      return;
    }

    wx.showLoading({ title: '删除中...' });

    const deletedDemand = { ...demands[demandIndex] };
    const now = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');

    try {
      demands[demandIndex].isAdminDeleted = true;
      demands[demandIndex].deletedAt = now;
      demands[demandIndex].deleteReason = reason;
      demands[demandIndex].deletedBy = currentUser ? currentUser.nickname : '管理员';
      wx.setStorageSync('demands', demands);

      const adminLogs = wx.getStorageSync('adminLogs') || [];
      adminLogs.unshift({
        action: '需求删除',
        targetId: demandId,
        targetTitle: deletedDemand.title,
        reason: reason,
        operator: currentUser ? currentUser.nickname : '管理员',
        time: now
      });
      wx.setStorageSync('adminLogs', adminLogs);

      if (app.isCloudReady() && (deletedDemand._id || deletedDemand.id)) {
        try {
          const funcResult = await wx.cloud.callFunction({
            name: 'cleanupUserData',
            data: {
              action: 'admin_delete_demand',
              demandDbId: deletedDemand._id || null,
              demandId: deletedDemand.id || null
            }
          });
          const cloudResult = funcResult.result || { success: false };
          if (!cloudResult.success) {
            console.error('[CLOUD] 云函数删除需求失败:', cloudResult.error);
          }
        } catch (cloudErr) {
          console.error('[CLOUD] 调用云函数失败:', cloudErr);
        }

        await app.uploadToCloud('adminLogs', {
          action: '需求删除',
          targetId: demandId,
          targetTitle: deletedDemand.title,
          reason: reason,
          operator: currentUser ? currentUser.nickname : '管理员',
          time: now
        });
      }

      this.loadDemandsList();

      wx.hideLoading();
      wx.showToast({ title: '删除成功', icon: 'success', duration: 2000 });
    } catch (error) {
      wx.hideLoading();
      console.error('删除需求失败:', error);
      wx.showToast({
        title: error && error.message ? error.message : '删除失败，请重试',
        icon: 'none',
        duration: 3000
      });
    }
  },

  batchDeleteDemands() {
    const { selectedDemands } = this.data;
    const that = this;
    wx.showModal({
      title: '批量删除',
      content: `确定要删除选中的 ${selectedDemands.length} 个需求帖吗？此操作不可恢复！`,
      success(res) {
        if (res.confirm) {
          selectedDemands.forEach(demandId => {
            that.deleteDemand(demandId, '管理员批量删除');
          });
          that.setData({ selectedDemands: [] });
        }
      }
    });
  },

  async loadAnnouncements() {
    const localAnnouncements = wx.getStorageSync('announcements') || [];
    this.setData({ announcements: localAnnouncements });

    const app = getApp();
    if (app.isCloudReady()) {
      try {
        const cloudAnnouncements = await app.getFromCloud('announcements', {}, { orderBy: 'createdAt_desc' });
        if (cloudAnnouncements && cloudAnnouncements.length > 0) {
          // Merge cloud _id back into local records so updateInCloud works later
          const merged = [...localAnnouncements];
          cloudAnnouncements.forEach(ca => {
            const idx = merged.findIndex(a => a.id === ca.id);
            if (idx > -1) {
              merged[idx]._id = ca._id;
            } else {
              merged.push(ca);
            }
          });
          wx.setStorageSync('announcements', merged);
          this.setData({ announcements: merged });
        }
      } catch (e) {
        console.error('[CLOUD] 获取公告失败:', e);
      }
    }
  },

  async loadAdminLogs() {
    const app = getApp();
    const localLogs = wx.getStorageSync('adminLogs') || [];
    this.setData({ adminLogs: localLogs });

    if (app.isCloudReady()) {
      try {
        const cloudLogs = await app.getFromCloud('adminLogs', {}, { orderBy: 'time_desc' });
        if (cloudLogs && cloudLogs.length > 0) {
          wx.setStorageSync('adminLogs', cloudLogs);
          this.setData({ adminLogs: cloudLogs });
        }
      } catch (e) {
        console.error('[CLOUD] 获取管理员日志失败:', e);
      }
    }
  },

  loadBanLogs() {
    const localLogs = wx.getStorageSync('banLogs') || [];
    this.setData({ banLogs: localLogs });
  },

  async loadPasswordResetRequests() {
    const app = getApp();
    const localRequests = wx.getStorageSync('passwordResetRequests') || [];
    this.setData({ passwordResetRequests: localRequests });

    if (app.isCloudReady()) {
      try {
        const cloudRequests = await app.getFromCloud('passwordResetRequests', {}, { orderBy: 'createdAt_desc' });
        if (cloudRequests && cloudRequests.length > 0) {
          wx.setStorageSync('passwordResetRequests', cloudRequests);
          this.setData({ passwordResetRequests: cloudRequests });
        }
      } catch (e) {
        console.error('[CLOUD] 获取密码重置请求失败:', e);
      }
    }
  },

  async loadAccountAppeals() {
    const app = getApp();
    const localAppeals = wx.getStorageSync('accountAppeals') || [];
    this.setData({ accountAppeals: localAppeals });

    if (app.isCloudReady()) {
      try {
        const cloudAppeals = await app.getFromCloud('accountAppeals', {}, { orderBy: 'createdAt_desc' });
        if (cloudAppeals && cloudAppeals.length > 0) {
          wx.setStorageSync('accountAppeals', cloudAppeals);
          this.setData({ accountAppeals: cloudAppeals });
        }
      } catch (e) {
        console.error('[CLOUD] 获取申诉列表失败:', e);
      }
    }
  },

  async loadFeedbacks() {
    const app = getApp();
    const localFeedbacks = wx.getStorageSync('feedbacks') || [];
    this.setData({ feedbacks: localFeedbacks });
    this.applyFeedbackFilters();

    if (app.isCloudReady()) {
      try {
        const cloudFeedbacks = await app.getFromCloud('feedbacks', {}, { orderBy: 'createdAt_desc' });
        if (cloudFeedbacks && cloudFeedbacks.length > 0) {
          wx.setStorageSync('feedbacks', cloudFeedbacks);
          this.setData({ feedbacks: cloudFeedbacks });
          this.applyFeedbackFilters();
        }
      } catch (e) {
        console.error('[CLOUD] 获取反馈列表失败:', e);
      }
    }
  },

  async cleanupDeletedUserData() {
    wx.showLoading({ title: '清理中...' });
    
    const app = getApp();
    
    if (!app.isCloudReady()) {
      wx.hideLoading();
      wx.showToast({
        title: '云开发未启用',
        icon: 'none'
      });
      return;
    }
    
    try {
      const result = await wx.cloud.callFunction({
        name: 'cleanupUserData',
        data: {
          action: 'cleanup_deleted_users'
        }
      });
      
      wx.hideLoading();
      
      if (result.result && result.result.success) {
        wx.showModal({
          title: '清理完成',
          content: `已删除商品：${result.result.deletedGoodsCount}条\n已删除需求：${result.result.deletedDemandsCount}条\n已删除收藏：${result.result.deletedCollectionsCount}条`,
          showCancel: false
        });
        
        this.loadUsers();
      } else {
        wx.showToast({
          title: result.result.error || '清理失败',
          icon: 'none'
        });
      }
    } catch (error) {
      wx.hideLoading();
      console.error('清理失败:', error);
      wx.showToast({
        title: '清理失败',
        icon: 'none'
      });
    }
  },

  async cleanupOrphanData() {
    wx.showLoading({ title: '清理中...' });
    
    const app = getApp();
    
    if (!app.isCloudReady()) {
      wx.hideLoading();
      wx.showToast({
        title: '云开发未启用',
        icon: 'none'
      });
      return;
    }
    
    try {
      const result = await wx.cloud.callFunction({
        name: 'cleanupUserData',
        data: {
          action: 'cleanup_orphan_data'
        }
      });
      
      wx.hideLoading();
      
      if (result.result && result.result.success) {
        wx.showModal({
          title: '清理完成',
          content: `当前用户数：${result.result.totalUsers}\n已删除孤立商品：${result.result.deletedGoodsCount}条\n已删除孤立需求：${result.result.deletedDemandsCount}条`,
          showCancel: false
        });
      } else {
        wx.showToast({
          title: result.result.error || '清理失败',
          icon: 'none'
        });
      }
    } catch (error) {
      wx.hideLoading();
      console.error('清理失败:', error);
      wx.showToast({
        title: '清理失败',
        icon: 'none'
      });
    }
  },

  applyFeedbackFilters() {
    const { feedbacks, filterFeedbackType, filterFeedbackStatus } = this.data;
    let filtered = [...feedbacks];

    if (filterFeedbackType) {
      filtered = filtered.filter(f => f.type === filterFeedbackType);
    }

    if (filterFeedbackStatus !== '') {
      filtered = filtered.filter(f => f.status === filterFeedbackStatus);
    }

    this.setData({ filteredFeedbacks: filtered });
  },

  showFeedbackTypeFilter() {
    const types = [
      { id: '', name: '全部类型' },
      { id: 'suggestion', name: '功能建议' },
      { id: 'bug', name: 'Bug报告' },
      { id: 'experience', name: '体验优化' },
      { id: 'other', name: '其他' }
    ];

    wx.showActionSheet({
      itemList: types.map(t => t.name),
      success: (res) => {
        this.setData({
          filterFeedbackType: types[res.tapIndex].id
        });
        this.applyFeedbackFilters();
      }
    });
  },

  showFeedbackStatusFilter() {
    const statuses = [
      { id: '', name: '全部状态' },
      { id: 'pending', name: '待处理' },
      { id: 'processing', name: '处理中' },
      { id: 'resolved', name: '已解决' },
      { id: 'closed', name: '已关闭' }
    ];

    wx.showActionSheet({
      itemList: statuses.map(s => s.name),
      success: (res) => {
        this.setData({
          filterFeedbackStatus: statuses[res.tapIndex].id
        });
        this.applyFeedbackFilters();
      }
    });
  },

  showFeedbackDetail(e) {
    const feedback = e.currentTarget.dataset.feedback;
    this.setData({
      currentFeedback: feedback,
      showFeedbackModal: true,
      handleStatus: feedback.status || 'processing',
      handleNote: feedback.handleNote || ''
    });
  },

  showHandleModal(e) {
    const feedback = e.currentTarget.dataset.feedback;
    this.setData({
      currentFeedback: feedback,
      showFeedbackModal: true,
      handleStatus: 'processing',
      handleNote: ''
    });
  },

  closeFeedbackModal() {
    this.setData({
      showFeedbackModal: false,
      currentFeedback: null,
      handleStatus: 'processing',
      handleNote: ''
    });
  },

  setHandleStatus(e) {
    const status = e.currentTarget.dataset.status;
    this.setData({ handleStatus: status });
  },

  handleNoteInput(e) {
    this.setData({ handleNote: e.detail.value });
  },

  confirmHandleFeedback() {
    const { currentFeedback, handleStatus, handleNote } = this.data;
    if (!currentFeedback) return;

    const currentUser = wx.getStorageSync('currentUser');
    const feedbacks = wx.getStorageSync('feedbacks') || [];
    const index = feedbacks.findIndex(f => f.id === currentFeedback.id);

    if (index > -1) {
      feedbacks[index].status = handleStatus;
      feedbacks[index].handleNote = handleNote;
      feedbacks[index].handleTime = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
      feedbacks[index].handleAdmin = currentUser.nickname || '管理员';

      wx.setStorageSync('feedbacks', feedbacks);

      const app = getApp();
      if (app.isCloudReady() && currentFeedback._id) {
        app.updateInCloud('feedbacks', currentFeedback._id, {
          status: handleStatus,
          handleNote: handleNote,
          handleTime: feedbacks[index].handleTime,
          handleAdmin: feedbacks[index].handleAdmin
        });
      }

      const logs = wx.getStorageSync('adminLogs') || [];
      logs.unshift({
        action: `处理反馈：${currentFeedback.userName} - ${handleStatus === 'processing' ? '处理中' : (handleStatus === 'resolved' ? '已解决' : '已关闭')}`,
        time: new Date().toLocaleString()
      });
      wx.setStorageSync('adminLogs', logs);

      wx.showToast({
        title: '处理成功',
        icon: 'success'
      });

      this.closeFeedbackModal();
      this.loadFeedbacks();
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ currentTab: tab });
    
    if (tab === 'reset') {
      this.loadPasswordResetRequests();
    }
    
    if (tab === 'appeal') {
      this.loadAccountAppeals();
    }
    
    if (tab === 'goods') {
      this.loadGoodsList();
    }

    if (tab === 'demands') {
      this.loadDemandsList();
    }

    if (tab === 'logs') {
      this.loadAdminLogs();
      this.loadBanLogs();
    }

    if (tab === 'delete') {
      this.loadDeletedAccounts();
    }
  },

  handleSearch(e) {
    const keyword = e.detail.value.trim().toLowerCase();
    this.setData({ searchKeyword: keyword });
    
    if (keyword === '') {
      this.setData({ filteredUsers: this.data.users });
    } else {
      const filtered = this.data.users.filter(u =>
        u.nickname.toLowerCase().includes(keyword)
      );
      this.setData({ filteredUsers: filtered });
    }
  },

  formatTime(timeStr) {
    if (!timeStr) return '未知';
    const date = new Date(timeStr);
    return date.toLocaleString('zh-CN');
  },

  getStatusText(status) {
    const statusMap = {
      'active': '发布中',
      'stopped': '已停止',
      'deleted': '已删除'
    };
    return statusMap[status] || '未知';
  },

  getStatusClass(status) {
    const classMap = {
      'active': 'status-active',
      'stopped': 'status-stopped',
      'deleted': 'status-deleted'
    };
    return classMap[status] || '';
  },

  handleLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出管理员账号吗？',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('currentUser');
          this.logAdminAction('管理员退出登录');
          wx.redirectTo({
            url: '/pages/login/login'
          });
        }
      }
    });
  },

  logAdminAction(action) {
    const currentUser = wx.getStorageSync('currentUser');
    const logEntry = {
      action: action,
      adminName: currentUser.nickname || '管理员',
      time: new Date().toLocaleString()
    };

    const logs = wx.getStorageSync('adminLogs') || [];
    logs.unshift(logEntry);
    wx.setStorageSync('adminLogs', logs);
    this.setData({ adminLogs: logs });

    const app = getApp();
    if (app.isCloudReady()) {
      app.uploadToCloud('adminLogs', logEntry).catch(e => {
        console.error('[CLOUD] adminLogs 上传失败:', e);
        app.addToPendingSyncQueue('add', 'adminLogs', null, logEntry);
      });
    } else {
      app.addToPendingSyncQueue('add', 'adminLogs', null, logEntry);
    }
  },

  handleBan(e) {
    const user = e.currentTarget.dataset.user;
    this.setData({
      showBanModal: true,
      targetUser: user,
      isUnban: user.isBanned || false,
      banReason: '',
      unbanTime: ''
    });
  },

  handleUnban(e) {
    const user = e.currentTarget.dataset.user;
    this.setData({
      showBanModal: true,
      targetUser: user,
      isUnban: true,
      banReason: '',
      unbanTime: ''
    });
  },

  closeBanModal() {
    this.setData({
      showBanModal: false,
      targetUser: {},
      banReason: '',
      unbanTime: '',
      isUnban: false
    });
  },

  preventClose() {},

  handleReasonInput(e) {
    this.setData({
      banReason: e.detail.value
    });
  },

  handleUnbanTimeChange(e) {
    this.setData({
      unbanTime: e.detail.value
    });
  },

  confirmBan() {
    const { targetUser, isUnban, banReason, unbanTime } = this.data;
    const currentUser = wx.getStorageSync('currentUser');

    if (!isUnban && !banReason.trim()) {
      wx.showToast({
        title: '请输入封禁原因',
        icon: 'none'
      });
      return;
    }

    wx.showModal({
      title: '确认操作',
      content: isUnban 
        ? `确定要解封用户 "${targetUser.nickname}" 吗？`
        : `确定要封禁用户 "${targetUser.nickname}" 吗？`,
      success: (res) => {
        if (res.confirm) {
          this.executeBan(targetUser, isUnban, banReason, unbanTime, currentUser);
        }
      }
    });
  },

  executeBan(targetUser, isUnban, banReason, unbanTime, currentUser) {
    wx.showLoading({
      title: isUnban ? '解封中...' : '封禁中...'
    });

    try {
      const users = wx.getStorageSync('users') || [];
      const userIndex = users.findIndex(u => u.id === targetUser.id);
      
      if (userIndex > -1) {
        if (isUnban) {
          users[userIndex].isBanned = false;
          users[userIndex].banExpireTime = null;
        } else {
          users[userIndex].isBanned = true;
          users[userIndex].banReason = banReason;
          users[userIndex].banTime = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
          users[userIndex].banExpireTime = unbanTime ? unbanTime : null;
          users[userIndex].banAdminId = currentUser.id;
        }
        
        wx.setStorageSync('users', users);

        const app = getApp();
        if (app.isCloudReady()) {
          const banFields = isUnban
            ? { isBanned: false, banExpireTime: null }
            : { isBanned: true, banReason: banReason, banTime: users[userIndex].banTime, banExpireTime: unbanTime || null, banAdminId: currentUser.id };
          wx.cloud.callFunction({
            name: 'cleanupUserData',
            data: { action: 'update_user_ban_status', userId: targetUser.id, banFields }
          }).catch(e => console.error('[CLOUD] 同步封禁状态失败:', e));
        }

        const banLogs = wx.getStorageSync('banLogs') || [];
        const newLog = {
          action: isUnban
            ? `解封用户：${targetUser.nickname}`
            : `封禁用户：${targetUser.nickname}`,
          reason: banReason || '无',
          adminName: currentUser.nickname || '管理员',
          adminId: currentUser.id,
          targetName: targetUser.nickname,
          targetUserId: targetUser.id,
          time: new Date().toLocaleString(),
          type: isUnban ? 'unban' : 'ban'
        };

        banLogs.unshift(newLog);
        wx.setStorageSync('banLogs', banLogs);

        if (!isUnban) {
          this.offlineUserGoods(targetUser.id, currentUser.id, currentUser.nickname, banReason);
        }
        
        this.logAdminAction(isUnban ? `解封用户：${targetUser.nickname}` : `封禁用户：${targetUser.nickname}`);
        
        if (currentUser.id === targetUser.id) {
          wx.removeStorageSync('currentUser');
          wx.showToast({
            title: '操作成功，已退出登录',
            icon: 'success'
          });
          setTimeout(() => {
            wx.redirectTo({
              url: '/pages/login/login'
            });
          }, 1500);
        } else {
          wx.showToast({
            title: isUnban ? '解封成功' : '封禁成功',
            icon: 'success'
          });
        }
        
        this.setData({
          showBanModal: false,
          targetUser: {},
          banReason: '',
          unbanTime: '',
          isUnban: false
        });
        
        this.loadUsers();
        this.setData({ banLogs });
      }
      
      wx.hideLoading();
    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      });
    }
  },

  offlineUserGoods(userId, adminId, adminName, banReason, retryCount = 0) {
    const maxRetries = 3;
    
    try {
      const users = wx.getStorageSync('users') || [];
      const targetUser = users.find(u => u.id === userId);
      const targetUserName = targetUser ? targetUser.nickname : '未知用户';
      
      const goods = wx.getStorageSync('goods') || [];
      const userGoods = goods.filter(g => g.userId === userId && !g.isSold);
      const offlineCount = userGoods.length;
      
      const updatedGoods = goods.map(g => {
        if (g.userId === userId && !g.isSold) {
          return {
            ...g,
            isSold: true,
            offlineReason: banReason || '账号被封禁',
            offlineTime: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
            offlineBy: adminId
          };
        }
        return g;
      });
      
      wx.setStorageSync('goods', updatedGoods);
      
      const offlineLogs = wx.getStorageSync('offlineLogs') || [];
      offlineLogs.unshift({
        adminId: adminId,
        adminName: adminName || '管理员',
        targetUserId: userId,
        targetUserName: targetUserName,
        goodsCount: offlineCount,
        offlineTime: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        reason: banReason || '账号被封禁',
        status: 'success'
      });
      wx.setStorageSync('offlineLogs', offlineLogs);
      
      this.sendBanNotification(userId, offlineCount, banReason);
      
      wx.showToast({
        title: `已下架 ${offlineCount} 件商品`,
        icon: 'success'
      });
      
    } catch (error) {
      console.error('商品下架失败:', error);
      if (retryCount < maxRetries) {
        setTimeout(() => {
          this.offlineUserGoods(userId, adminId, adminName, banReason, retryCount + 1);
        }, 1000);
      } else {
        const offlineLogs = wx.getStorageSync('offlineLogs') || [];
        offlineLogs.unshift({
          adminId: adminId,
          adminName: adminName || '管理员',
          targetUserId: userId,
          targetUserName: userId,
          goodsCount: 0,
          offlineTime: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
          reason: banReason || '账号被封禁',
          status: 'failed',
          error: error.message || '未知错误'
        });
        wx.setStorageSync('offlineLogs', offlineLogs);
        
        wx.showToast({
          title: '商品下架失败，请重试',
          icon: 'none'
        });
      }
    }
  },

  sendBanNotification(userId, goodsCount, reason) {
    try {
      const users = wx.getStorageSync('users') || [];
      const user = users.find(u => u.id === userId);
      
      if (!user) return;
      
      const messages = wx.getStorageSync('messages') || [];
      const newMessage = {
        id: 'msg_' + Date.now(),
        fromUserId: 'system',
        fromUserName: '系统通知',
        toUserId: userId,
        toUserName: user.nickname,
        title: '账号封禁通知',
        content: `您的账号因 "${reason || '违规操作'}" 被封禁，${goodsCount > 0 ? `同时下架了您发布的 ${goodsCount} 件商品` : '您暂无发布商品'}。如有异议，请通过账号申诉功能申请解封。`,
        createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        isRead: false,
        type: 'system'
      };
      
      messages.unshift(newMessage);
      wx.setStorageSync('messages', messages);
    } catch (error) {
      console.error('发送封禁通知失败:', error);
    }
  },

  encryptPassword(password) {
    let encrypted = '';
    const salt = 'campus_market_2024';
    for (let i = 0; i < password.length; i++) {
      const charCode = password.charCodeAt(i) + salt.charCodeAt(i % salt.length);
      encrypted += charCode.toString(16);
    }
    return encrypted;
  },

  processResetRequest(e) {
    const request = e.currentTarget.dataset.request;
    
    wx.showModal({
      title: '处理密码重置',
      content: `确定要将用户 "${request.nickname}" 的密码重置为 "123456" 吗？`,
      success: (res) => {
        if (res.confirm) {
          this.executePasswordReset(request);
        }
      }
    });
  },

  executePasswordReset(request) {
    wx.showLoading({
      title: '处理中...'
    });

    try {
      const users = wx.getStorageSync('users') || [];
      const userIndex = users.findIndex(u => u.id === request.userId);
      
      if (userIndex > -1) {
        const defaultPassword = '123456';
        users[userIndex].password = this.encryptPassword(defaultPassword);
        wx.setStorageSync('users', users);
      }
      
      const resetRequests = wx.getStorageSync('passwordResetRequests') || [];
      const requestIndex = resetRequests.findIndex(r => r.id === request.id);

      if (requestIndex > -1) {
        resetRequests[requestIndex].status = 'completed';
        resetRequests[requestIndex].processedAt = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
        resetRequests[requestIndex].processedBy = wx.getStorageSync('currentUser').nickname || '管理员';
        wx.setStorageSync('passwordResetRequests', resetRequests);

        const app = getApp();
        if (app.isCloudReady()) {
          if (request._id) {
            app.updateInCloud('passwordResetRequests', request._id, {
              status: 'completed',
              processedAt: resetRequests[requestIndex].processedAt,
              processedBy: resetRequests[requestIndex].processedBy
            });
          } else {
            app.uploadToCloud('passwordResetRequests', resetRequests[requestIndex]).catch(e => {
              app.addToPendingSyncQueue('add', 'passwordResetRequests', null, resetRequests[requestIndex]);
            });
          }
        }
      }

      this.logAdminAction(`密码重置：${request.nickname}`);
      
      wx.hideLoading();
      wx.showToast({
        title: '密码已重置',
        icon: 'success'
      });
      
      this.loadPasswordResetRequests();
    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      });
    }
  },

  rejectResetRequest(e) {
    const request = e.currentTarget.dataset.request;
    
    wx.showModal({
      title: '拒绝请求',
      content: `确定要拒绝用户 "${request.nickname}" 的密码重置请求吗？`,
      success: (res) => {
        if (res.confirm) {
          this.executeRejectRequest(request);
        }
      }
    });
  },

  executeRejectRequest(request) {
    try {
      const resetRequests = wx.getStorageSync('passwordResetRequests') || [];
      const requestIndex = resetRequests.findIndex(r => r.id === request.id);
      
      if (requestIndex > -1) {
        resetRequests[requestIndex].status = 'rejected';
        resetRequests[requestIndex].processedAt = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
        resetRequests[requestIndex].processedBy = wx.getStorageSync('currentUser').nickname || '管理员';
        wx.setStorageSync('passwordResetRequests', resetRequests);

        const app = getApp();
        if (app.isCloudReady()) {
          if (request._id) {
            app.updateInCloud('passwordResetRequests', request._id, {
              status: 'rejected',
              processedAt: resetRequests[requestIndex].processedAt,
              processedBy: resetRequests[requestIndex].processedBy
            });
          } else {
            app.uploadToCloud('passwordResetRequests', resetRequests[requestIndex]).catch(e => {
              app.addToPendingSyncQueue('add', 'passwordResetRequests', null, resetRequests[requestIndex]);
            });
          }
        }
      }
      
      this.logAdminAction(`拒绝密码重置请求：${request.nickname}`);
      
      wx.showToast({
        title: '已拒绝',
        icon: 'success'
      });
      
      this.loadPasswordResetRequests();
    } catch (error) {
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      });
    }
  },

  approveAppeal(e) {
    const appeal = e.currentTarget.dataset.appeal;
    
    wx.showModal({
      title: '通过申诉',
      content: `确定要通过 "${appeal.nickname}" 的申诉并解禁账号吗？`,
      success: (res) => {
        if (res.confirm) {
          this.executeApproveAppeal(appeal);
        }
      }
    });
  },

  executeApproveAppeal(appeal) {
    try {
      const users = wx.getStorageSync('users') || [];
      const userIndex = users.findIndex(u => u.id === appeal.userId);
      
      if (userIndex > -1) {
        users[userIndex].isBanned = false;
        users[userIndex].banReason = null;
        users[userIndex].banTime = null;
        wx.setStorageSync('users', users);
      }
      
      const accountAppeals = wx.getStorageSync('accountAppeals') || [];
      const appealIndex = accountAppeals.findIndex(a => a.id === appeal.id);
      
      if (appealIndex > -1) {
        accountAppeals[appealIndex].status = 'approved';
        accountAppeals[appealIndex].processedAt = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
        accountAppeals[appealIndex].processedBy = wx.getStorageSync('currentUser').nickname || '管理员';
        accountAppeals[appealIndex].processedResult = '账号已解禁';
        wx.setStorageSync('accountAppeals', accountAppeals);

        const app = getApp();
        if (app.isCloudReady() && appeal._id) {
          app.updateInCloud('accountAppeals', appeal._id, {
            status: 'approved',
            processedAt: accountAppeals[appealIndex].processedAt,
            processedBy: accountAppeals[appealIndex].processedBy,
            processedResult: '账号已解禁'
          });
        }
      }

      this.logAdminAction(`通过申诉解禁账号：${appeal.nickname}`);

      wx.showToast({
        title: '已通过申诉',
        icon: 'success'
      });
      
      this.loadAccountAppeals();
      this.loadUsers();
    } catch (error) {
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      });
    }
  },

  rejectAppeal(e) {
    const appeal = e.currentTarget.dataset.appeal;
    
    wx.showModal({
      title: '拒绝申诉',
      content: `确定要拒绝 "${appeal.nickname}" 的申诉吗？`,
      success: (res) => {
        if (res.confirm) {
          this.executeRejectAppeal(appeal);
        }
      }
    });
  },

  executeRejectAppeal(appeal) {
    try {
      const accountAppeals = wx.getStorageSync('accountAppeals') || [];
      const appealIndex = accountAppeals.findIndex(a => a.id === appeal.id);
      
      if (appealIndex > -1) {
        accountAppeals[appealIndex].status = 'rejected';
        accountAppeals[appealIndex].processedAt = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
        accountAppeals[appealIndex].processedBy = wx.getStorageSync('currentUser').nickname || '管理员';
        accountAppeals[appealIndex].processedResult = '申诉被拒绝';
        wx.setStorageSync('accountAppeals', accountAppeals);

        const app = getApp();
        if (app.isCloudReady() && appeal._id) {
          app.updateInCloud('accountAppeals', appeal._id, {
            status: 'rejected',
            processedAt: accountAppeals[appealIndex].processedAt,
            processedBy: accountAppeals[appealIndex].processedBy,
            processedResult: '申诉被拒绝'
          });
        }
      }
      
      this.logAdminAction(`拒绝申诉：${appeal.nickname}`);
      
      wx.showToast({
        title: '已拒绝',
        icon: 'success'
      });
      
      this.loadAccountAppeals();
    } catch (error) {
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      });
    }
  },

  showAnnounceModal() {
    this.setData({
      showAnnounceModal: true,
      announceTitle: '',
      announceContent: ''
    });
  },

  closeAnnounceModal() {
    this.setData({
      showAnnounceModal: false,
      announceTitle: '',
      announceContent: ''
    });
  },

  handleAnnounceTitle(e) {
    this.setData({ announceTitle: e.detail.value });
  },

  handleAnnounceContent(e) {
    this.setData({ announceContent: e.detail.value });
  },

  publishAnnounce() {
    const { announceTitle, announceContent } = this.data;
    
    if (!announceTitle.trim()) {
      wx.showToast({
        title: '请输入公告标题',
        icon: 'none'
      });
      return;
    }
    
    if (!announceContent.trim()) {
      wx.showToast({
        title: '请输入公告内容',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '发布中...'
    });

    try {
      const announcements = wx.getStorageSync('announcements') || [];
      const newAnnounce = {
        id: 'announce_' + Date.now(),
        title: announceTitle.trim(),
        content: announceContent.trim(),
        status: 'active',
        createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        adminId: wx.getStorageSync('currentUser').id
      };
      
      announcements.unshift(newAnnounce);
      wx.setStorageSync('announcements', announcements);

      const app = getApp();
      if (app.isCloudReady()) {
        app.uploadToCloud('announcements', newAnnounce).then(res => {
          if (res && res.success && res.result && res.result._id) {
            const stored = wx.getStorageSync('announcements') || [];
            const idx = stored.findIndex(a => a.id === newAnnounce.id);
            if (idx > -1) {
              stored[idx]._id = res.result._id;
              wx.setStorageSync('announcements', stored);
            }
          }
        }).catch(e => {
          app.addToPendingSyncQueue('add', 'announcements', null, newAnnounce);
        });
      } else {
        app.addToPendingSyncQueue('add', 'announcements', null, newAnnounce);
      }

      this.logAdminAction(`发布公告：${announceTitle}`);
      
      wx.hideLoading();
      wx.showToast({
        title: '发布成功',
        icon: 'success'
      });
      
      this.setData({
        showAnnounceModal: false,
        announceTitle: '',
        announceContent: ''
      });
      
      this.loadAnnouncements();
    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: '发布失败',
        icon: 'none'
      });
    }
  },

  editAnnounce(e) {
    const announce = e.currentTarget.dataset.announce;
    this.setData({
      showEditModal: true,
      editingAnnounce: announce,
      editingTitle: announce.title,
      editingContent: announce.content
    });
  },

  closeEditModal() {
    this.setData({
      showEditModal: false,
      editingAnnounce: null,
      editingTitle: '',
      editingContent: ''
    });
  },

  handleEditingTitle(e) {
    this.setData({ editingTitle: e.detail.value });
  },

  handleEditingContent(e) {
    this.setData({ editingContent: e.detail.value });
  },

  saveAnnounce() {
    const { editingAnnounce, editingTitle, editingContent } = this.data;
    
    if (!editingTitle.trim()) {
      wx.showToast({
        title: '请输入公告标题',
        icon: 'none'
      });
      return;
    }
    
    if (!editingContent.trim()) {
      wx.showToast({
        title: '请输入公告内容',
        icon: 'none'
      });
      return;
    }

    try {
      const announcements = wx.getStorageSync('announcements') || [];
      const announceIndex = announcements.findIndex(a => a.id === editingAnnounce.id);
      
      if (announceIndex > -1) {
        announcements[announceIndex].title = editingTitle.trim();
        announcements[announceIndex].content = editingContent.trim();
        wx.setStorageSync('announcements', announcements);

        const app = getApp();
        if (app.isCloudReady()) {
          if (editingAnnounce._id) {
            app.updateInCloud('announcements', editingAnnounce._id, {
              title: editingTitle.trim(),
              content: editingContent.trim()
            });
          } else {
            app.uploadToCloud('announcements', announcements[announceIndex]).then(res => {
              if (res && res.success && res.result && res.result._id) {
                const stored = wx.getStorageSync('announcements') || [];
                const idx = stored.findIndex(a => a.id === editingAnnounce.id);
                if (idx > -1) { stored[idx]._id = res.result._id; wx.setStorageSync('announcements', stored); }
              }
            }).catch(e => {
              app.addToPendingSyncQueue('add', 'announcements', null, announcements[announceIndex]);
            });
          }
        }

        this.logAdminAction(`编辑公告：${editingTitle}`);
        
        wx.showToast({
          title: '保存成功',
          icon: 'success'
        });
        
        this.setData({
          showEditModal: false,
          editingAnnounce: null,
          editingTitle: '',
          editingContent: ''
        });
        
        this.loadAnnouncements();
      }
    } catch (error) {
      wx.showToast({
        title: '保存失败',
        icon: 'none'
      });
    }
  },

  changeAnnounceStatus(e) {
    const { id, status } = e.currentTarget.dataset;
    const announce = this.data.announcements.find(a => a.id === id);
    
    let confirmContent = '';
    let newStatus = '';
    
    if (status === 'stopped') {
      confirmContent = '确定要停止此公告吗？停止后用户将看不到该公告。';
      newStatus = 'stopped';
    } else if (status === 'active') {
      confirmContent = '确定要重新发布此公告吗？';
      newStatus = 'active';
    } else if (status === 'deleted') {
      confirmContent = '确定要删除此公告吗？删除后无法恢复。';
      newStatus = 'deleted';
    }
    
    wx.showModal({
      title: '确认操作',
      content: confirmContent,
      success: (res) => {
        if (res.confirm) {
          this.executeStatusChange(id, newStatus, announce.title);
        }
      }
    });
  },

  executeStatusChange(id, newStatus, title) {
    try {
      const announcements = wx.getStorageSync('announcements') || [];
      const announceIndex = announcements.findIndex(a => a.id === id);
      
      if (announceIndex > -1) {
        announcements[announceIndex].status = newStatus;
        wx.setStorageSync('announcements', announcements);

        const app = getApp();
        if (app.isCloudReady()) {
          const announce = announcements[announceIndex];
          if (announce._id) {
            app.updateInCloud('announcements', announce._id, { status: newStatus });
          }
        }

        const statusText = newStatus === 'active' ? '发布' : (newStatus === 'stopped' ? '停止' : '删除');
        this.logAdminAction(`${statusText}公告：${title}`);
        
        wx.showToast({
          title: '操作成功',
          icon: 'success'
        });
        
        this.loadAnnouncements();
      }
    } catch (error) {
      wx.showToast({
        title: '操作失败',
        icon: 'none'
      });
    }
  },

  deleteAnnounce(e) {
    const { id } = e.currentTarget.dataset;
    this.changeAnnounceStatus({ currentTarget: { dataset: { id, status: 'deleted' } } });
  },

  clearAdminData() {
    this.setData({
      showClearModal: true,
      clearWarning: '确定要清理所有管理员数据吗？这将清除管理员账户和权限配置。',
      clearType: 'admin'
    });
  },

  clearAllData() {
    this.setData({
      showClearModal: true,
      clearWarning: '⚠️ 警告：这将清除所有数据，包括用户信息、商品数据、消息记录等。此操作不可恢复！',
      clearType: 'all'
    });
  },

  closeClearModal() {
    this.setData({
      showClearModal: false,
      clearWarning: '',
      clearType: ''
    });
  },

  confirmClear() {
    const { clearType } = this.data;
    
    wx.showLoading({
      title: '清理中...'
    });

    try {
      if (clearType === 'admin') {
        const users = wx.getStorageSync('users') || [];
        const newUsers = users.filter(u => !u.isAdmin);
        wx.setStorageSync('users', newUsers);
        
        this.logAdminAction('清理管理员数据');
        
        wx.showToast({
          title: '管理员数据已清理',
          icon: 'success'
        });
      } else if (clearType === 'all') {
        wx.clearStorageSync();
        
        this.logAdminAction('清空所有数据');
        
        wx.showToast({
          title: '所有数据已清理',
          icon: 'success'
        });
        
        setTimeout(() => {
          wx.redirectTo({
            url: '/pages/login/login'
          });
        }, 1500);
      }
      
      this.setData({
        showClearModal: false,
        clearWarning: '',
        clearType: ''
      });
      
      this.loadUsers();
      this.loadBanLogs();
      
    } catch (error) {
      wx.hideLoading();
      wx.showToast({
        title: '清理失败',
        icon: 'none'
      });
    }
  },

  clearLogs() {
    wx.showModal({
      title: '清空日志',
      content: '确定要清空所有操作日志吗？',
      success: (res) => {
        if (res.confirm) {
          wx.setStorageSync('adminLogs', []);
          wx.setStorageSync('banLogs', []);
          this.loadAdminLogs();
          this.loadBanLogs();
          wx.showToast({
            title: '日志已清空',
            icon: 'success'
          });
        }
      }
    });
  }
});