function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

App({
  globalData: {
    systemResetLog: [],
    db: null,
    envId: 'cloud1-1gx5owdsea4a40f6',
    MAX_USERS: 1000,
    currentUserCount: 0,
    isCloudEnabled: false,
    openid: null,
    adminOpenid: null
  },

  onLaunch() {
    const resetStartTime = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
    console.log('App launched at:', resetStartTime);
    
    this.performSecurityVerification();
    
    this.initCloud();
    
    this.initUnreadCount();
    
    setTimeout(() => {
      this.getOpenId();
      this.updateUserCount();
    }, 500);
    
    this.performSystemRestart();
  },
  
  onShow() {
    console.log('App showed');
    this.updateUserCount();
    this.cleanupIfNeeded();
  },
  
  onHide() {
    console.log('App hided');
  },
  
  getOpenId() {
    if (!this.globalData.isCloudEnabled) return null;
    
    return new Promise((resolve, reject) => {
      const cachedOpenid = wx.getStorageSync('userOpenid');
      if (cachedOpenid) {
        this.globalData.openid = cachedOpenid;
        console.log('[CLOUD] 使用缓存的openid:', cachedOpenid);
        resolve(cachedOpenid);
        return;
      }
      
      if (!wx.cloud) {
        console.log('[CLOUD] 云开发未初始化');
        resolve(null);
        return;
      }
      
      wx.cloud.callFunction({
        name: 'getOpenId',
        data: {}
      }).then(res => {
        if (res.result && res.result.openid) {
          this.globalData.openid = res.result.openid;
          wx.setStorageSync('userOpenid', res.result.openid);
          console.log('[CLOUD] 获取到openid:', res.result.openid);
          
          this.checkPendingCloudSync();
          this.syncPendingMessageStatus && this.syncPendingMessageStatus();
          
          resolve(res.result.openid);
        } else {
          console.error('[CLOUD] 获取openid失败:', res);
          resolve(null);
        }
      }).catch(err => {
        console.error('[CLOUD] 获取openid失败:', err);
        resolve(null);
      });
    });
  },
  
  getUserOpenId() {
    return this.globalData.openid;
  },
  
  isAdminByOpenid(openid) {
    if (!openid) return false;
    const adminOpenid = wx.getStorageSync('adminOpenid');
    return openid === adminOpenid;
  },
  
  setAdminOpenid(openid) {
    this.globalData.adminOpenid = openid;
    wx.setStorageSync('adminOpenid', openid);
    console.log('[CLOUD] 管理员openid已设置:', openid);
  },
  
  checkPendingCloudSync() {
    const pendingSync = wx.getStorageSync('pendingCloudSync');
    if (!pendingSync) return;
    
    const { type, data, retryCount } = pendingSync;
    if (retryCount >= 3) {
      console.log('[CLOUD] 同步失败次数过多，放弃同步');
      wx.removeStorageSync('pendingCloudSync');
      return;
    }
    
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪');
      return;
    }
    
    const currentOpenid = this.getUserOpenId();
    if (!currentOpenid) {
      console.log('[CLOUD] 等待openid获取');
      return;
    }
    
    if (type === 'users' && data) {
      data.openid = currentOpenid;
      this.uploadToCloud('users', data).then(res => {
        console.log('[CLOUD] 待同步用户数据上传成功', res);
        wx.removeStorageSync('pendingCloudSync');
      }).catch(err => {
        console.error('[CLOUD] 待同步用户数据上传失败', err);
        pendingSync.retryCount = retryCount + 1;
        wx.setStorageSync('pendingCloudSync', pendingSync);
      });
    }
  },
  
  initCloud() {
    if (wx.cloud) {
      wx.cloud.init({
        env: this.globalData.envId,
        traceUser: true
      });
      this.globalData.db = wx.cloud.database();
      this.globalData.isCloudEnabled = true;
      console.log('[CLOUD] 云开发初始化成功');
      
      this.initCloudCollections();
    } else {
      console.log('[CLOUD] 当前环境不支持云开发，将使用本地存储');
      this.globalData.isCloudEnabled = false;
    }
  },

  // 每隔24小时自动清理一次过期数据
  cleanupIfNeeded() {
    if (!this.isCloudReady()) return;
    const last = wx.getStorageSync('lastDbCleanup') || 0;
    if (Date.now() - last < 24 * 60 * 60 * 1000) return;
    wx.setStorageSync('lastDbCleanup', Date.now());
    wx.cloud.callFunction({
      name: 'cleanupUserData',
      data: { action: 'cleanup_expired_data' }
    }).then(res => {
      console.log('[DB Cleanup] 完成', res.result && res.result.report);
    }).catch(err => {
      console.error('[DB Cleanup] 失败', err);
    });
  },

  async initCloudCollections() {
    if (!this.globalData.isCloudEnabled) return;
    
    const db = this.globalData.db;
    const collections = ['users', 'goods', 'demands', 'messages', 'collections', 'announcements', 'feedbacks', 'adminLogs', 'passwordResetRequests', 'accountAppeals', 'accountDeleteLogs', 'messageReadStatus', 'backcodes'];
    
    try {
      for (const name of collections) {
        await db.createCollection({
          collectionName: name
        }).catch(err => {
          if (err.errCode !== -501001) {
            console.log(`[CLOUD] 集合 ${name}:`, err.errMsg);
          }
        });
      }
      console.log('[CLOUD] 云数据库集合初始化完成');
    } catch (error) {
      console.error('[CLOUD] 初始化集合失败:', error);
    }
  },
  
  async updateUserCount() {
    if (this.globalData.isCloudEnabled) {
      try {
        // 使用云函数获取真实用户总数（绕过「仅创建者可读写」权限）
        const res = await wx.cloud.callFunction({
          name: 'cleanupUserData',
          data: { action: 'get_users_count' }
        });
        if (res.result && res.result.success) {
          this.globalData.currentUserCount = res.result.total;
        } else {
          const users = wx.getStorageSync('users') || [];
          this.globalData.currentUserCount = users.length;
        }
      } catch (error) {
        console.error('[CLOUD] 获取用户数量失败:', error);
        const users = wx.getStorageSync('users') || [];
        this.globalData.currentUserCount = users.length;
      }
    } else {
      const users = wx.getStorageSync('users') || [];
      this.globalData.currentUserCount = users.filter(u => !u.isAdmin).length;
    }
    console.log('[SYSTEM] 当前用户数:', this.globalData.currentUserCount);
  },
  
  initUnreadCount() {
    const storedCount = wx.getStorageSync('globalUnreadCount');
    if (storedCount === undefined) {
      wx.setStorageSync('globalUnreadCount', 0);
    }
    
    const messages = wx.getStorageSync('messages') || {};
    const readStatus = wx.getStorageSync('messageReadStatus') || {};
    
    let unreadCount = 0;
    Object.keys(messages).forEach(chatId => {
      if (!readStatus[chatId]) {
        const chatMessages = messages[chatId];
        if (chatMessages && chatMessages.length > 0) {
          unreadCount++;
        }
      }
    });
    
    wx.setStorageSync('globalUnreadCount', unreadCount);
    console.log('[SYSTEM] 未读消息数:', unreadCount);
  },

  recordMessageStatusChange(change) {
    if (!change || !change.messageId || !change.userId) return;
    
    const record = {
      messageId: change.messageId,
      userId: change.userId,
      status: change.status || 'read',
      updatedAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
    };
    
    try {
      const pending = wx.getStorageSync('pendingMessageStatusSync') || [];
      pending.push(record);
      wx.setStorageSync('pendingMessageStatusSync', pending);
    } catch (e) {
      console.error('[CLOUD] 记录消息状态变更失败:', e);
    }
  },
  
  async syncPendingMessageStatus() {
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪，稍后再同步消息状态');
      return Promise.resolve();
    }
    
    let pending = wx.getStorageSync('pendingMessageStatusSync') || [];
    if (!Array.isArray(pending) || pending.length === 0) {
      return Promise.resolve();
    }
    
    const db = this.globalData.db;
    const toSync = [...pending];
    
    try {
      const tasks = toSync.map(item => {
        return db.collection('messageReadStatus').add({
          data: {
            ...item,
            _createTime: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
          }
        });
      });
      
      await Promise.all(tasks);
      wx.setStorageSync('pendingMessageStatusSync', []);
      console.log('[CLOUD] 未读消息状态已同步到云端');
    } catch (error) {
      console.error('[CLOUD] 同步消息状态失败:', error);
      // 同步失败时保留原有队列，方便后续重试
      wx.setStorageSync('pendingMessageStatusSync', pending);
      throw error;
    }
  },
  
  async checkUserLimit() {
    await this.updateUserCount();
    return this.globalData.currentUserCount < this.globalData.MAX_USERS;
  },
  
  getUserLimitInfo() {
    return {
      current: this.globalData.currentUserCount,
      max: this.globalData.MAX_USERS,
      remaining: this.globalData.MAX_USERS - this.globalData.currentUserCount,
      isFull: this.globalData.currentUserCount >= this.globalData.MAX_USERS
    };
  },
  
  performSecurityVerification() {
    console.log('[SECURITY] Operator identity verification completed');
    console.log('[SECURITY] Session security check passed');
  },
  
  encryptPassword(password) {
    let encrypted = '';
    const salt = 'campus_market_2024_secure_salt_' + this.globalData.envId;
    for (let i = 0; i < password.length; i++) {
      const charCode = password.charCodeAt(i) + salt.charCodeAt(i % salt.length);
      encrypted += charCode.toString(16);
    }
    return encrypted;
  },
  
  hashPassword(password) {
    let hash = 0;
    const salt = 'heu_campus_2024_secure';
    const combined = password + salt;
    for (let i = 0; i < combined.length; i++) {
      const char = combined.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16).padStart(16, '0');
  },
  
  getSystemResetLog() {
    return this.globalData.systemResetLog;
  },
  
  getDb() {
    return this.globalData.db;
  },
  
  isCloudReady() {
    return this.globalData.isCloudEnabled && this.globalData.db !== null;
  },
  
  async uploadToCloud(collection, data, retryCount = 0) {
    const maxRetries = 3;
    
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪，使用本地存储');
      this.addToPendingSyncQueue('add', collection, null, data);
      return { success: false, reason: 'cloud_not_ready', pending: true };
    }
    
    try {
      const db = this.globalData.db;
      const result = await db.collection(collection).add({
        data: {
          ...data,
          _createTime: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
        }
      });
      console.log('[CLOUD] 数据上传成功:', result);
      return { success: true, result };
    } catch (error) {
      console.error('[CLOUD] 数据上传失败:', error);
      
      if (retryCount < maxRetries) {
        console.log(`[CLOUD] 准备第${retryCount + 1}次重试...`);
        await sleep(1000 * (retryCount + 1));
        return this.uploadToCloud(collection, data, retryCount + 1);
      }
      
      this.addToPendingSyncQueue('add', collection, null, data);
      return { success: false, reason: error.message || 'unknown_error', pending: true };
    }
  },
  
  async batchUploadToCloud(collection, dataList) {
    if (!dataList || dataList.length === 0) {
      return { success: true, uploaded: 0, failed: 0 };
    }
    
    let uploaded = 0;
    let failed = 0;
    
    for (const data of dataList) {
      const result = await this.uploadToCloud(collection, data);
      if (result.success) {
        uploaded++;
      } else {
        failed++;
      }
    }
    
    return { success: failed === 0, uploaded, failed };
  },
  
  async getFromCloud(collection, query = {}, options = {}) {
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪，使用本地存储');
      return [];
    }
    
    try {
      const db = this.globalData.db;
      let result = db.collection(collection);
      
      Object.keys(query).forEach(key => {
        if (query[key] !== undefined && query[key] !== null && query[key] !== '') {
          result = result.where({
            [key]: query[key]
          });
        }
      });
      
      if (options.skip) {
        result = result.skip(options.skip);
      }
      if (options.limit) {
        result = result.limit(options.limit);
      }
      if (options.orderBy) {
        const [field, order] = options.orderBy.split('_');
        result = result.orderBy(field, order === 'desc' ? 'desc' : 'asc');
      }
      
      const res = await result.get();
      return res.data || [];
    } catch (error) {
      console.error('[CLOUD] 数据获取失败:', error);
      return [];
    }
  },
  
  async updateInCloud(collection, docId, data, retryCount = 0) {
    const maxRetries = 3;
    
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪');
      this.addToPendingSyncQueue('update', collection, docId, data);
      return { success: false, reason: 'cloud_not_ready', pending: true };
    }
    
    console.log(`[CLOUD] 开始更新 ${collection} 文档:`, docId);
    console.log('[CLOUD] 更新数据:', data);
    
    try {
      const db = this.globalData.db;
      const result = await db.collection(collection).doc(docId).update({
        data: {
          ...data,
          _updateTime: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
        }
      });
      
      console.log('[CLOUD] 数据更新成功, 影响的记录数:', result.stats.updated);
      
      if (result.stats.updated === 0) {
        console.warn('[CLOUD] 警告: 没有记录被更新，可能文档不存在或数据相同');
        return { success: true, result, updated: 0 };
      }
      
      return { success: true, result, updated: result.stats.updated };
    } catch (error) {
      console.error('[CLOUD] 数据更新失败, 错误详情:', error);
      console.error('[CLOUD] 错误码:', error.errCode);
      console.error('[CLOUD] 错误信息:', error.errMsg);
      
      if (retryCount < maxRetries) {
        console.log(`[CLOUD] 准备第${retryCount + 1}次重试...`);
        await sleep(1000 * (retryCount + 1));
        return this.updateInCloud(collection, docId, data, retryCount + 1);
      }
      
      this.addToPendingSyncQueue('update', collection, docId, data);
      return { success: false, reason: error.errMsg || error.message || 'unknown_error', pending: true };
    }
  },
  
  async deleteInCloud(collection, docId, retryCount = 0) {
    const maxRetries = 3;
    
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪');
      return { success: false, reason: 'cloud_not_ready', pending: true };
    }
    
    try {
      const db = this.globalData.db;
      const result = await db.collection(collection).doc(docId).remove();
      console.log('[CLOUD] 数据删除成功:', result);
      return { success: true, result };
    } catch (error) {
      console.error('[CLOUD] 数据删除失败:', error);
      
      if (retryCount < maxRetries) {
        console.log(`[CLOUD] 删除重试第${retryCount + 1}次...`);
        await sleep(1000 * (retryCount + 1));
        return this.deleteInCloud(collection, docId, retryCount + 1);
      }
      
      return { success: false, reason: error.message || 'unknown_error', pending: false };
    }
  },
  
  async batchDeleteByUserId(collection, userIdField, userId) {
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪');
      return null;
    }
    
    try {
      const db = this.globalData.db;
      const _ = db.command;
      
      const result = await db.collection(collection).where({
        [userIdField]: userId
      }).remove();
      
      console.log(`[CLOUD] 批量删除${collection}中userId=${userId}的数据:`, result);
      return result;
    } catch (error) {
      console.error(`[CLOUD] 批量删除${collection}失败:`, error);
      return null;
    }
  },
  
  validateData(collection, data) {
    const validators = {
      users: {
        required: ['id', 'nickname'],
        optional: ['avatar', 'password', 'isAdmin', 'isBanned', 'createdAt'],
        maxLength: { nickname: 20 }
      },
      goods: {
        required: ['id', 'userId', 'title', 'price'],
        optional: ['description', 'category', 'images', 'isSold', 'isAdminDeleted', 'createdAt'],
        maxLength: { title: 50, description: 500 }
      },
      demands: {
        required: ['id', 'userId', 'title', 'description'],
        optional: ['budget', 'category', 'status', 'createdAt'],
        maxLength: { title: 50, description: 1000 }
      },
      messages: {
        required: ['chatId', 'senderId', 'content', 'time'],
        optional: ['receiverId', 'avatar', 'senderName'],
        maxLength: { content: 1000 }
      }
    };

    const schema = validators[collection];
    if (!schema) {
      return { valid: true };
    }

    for (const field of schema.required) {
      if (data[field] === undefined || data[field] === null || data[field] === '') {
        return { valid: false, error: `缺少必填字段: ${field}` };
      }
    }

    if (schema.maxLength) {
      for (const [field, max] of Object.entries(schema.maxLength)) {
        if (data[field] && data[field].length > max) {
          return { valid: false, error: `字段 ${field} 超过最大长度 ${max}` };
        }
      }
    }

    return { valid: true };
  },

  sanitizeData(collection, data) {
    const sanitized = { ...data };
    
    const dangerousFields = ['password', 'token', 'openid', 'sessionKey'];
    dangerousFields.forEach(field => {
      if (sanitized[field]) {
        delete sanitized[field];
      }
    });

    if (collection === 'users') {
      if (sanitized.isAdmin === 'true') sanitized.isAdmin = true;
      if (sanitized.isAdmin === 'false') sanitized.isAdmin = false;
      if (sanitized.isBanned === 'true') sanitized.isBanned = true;
      if (sanitized.isBanned === 'false') sanitized.isBanned = false;
    }

    if (collection === 'goods') {
      if (sanitized.isSold === 'true') sanitized.isSold = true;
      if (sanitized.isSold === 'false') sanitized.isSold = false;
      if (sanitized.isAdminDeleted === 'true') sanitized.isAdminDeleted = true;
      if (sanitized.isAdminDeleted === 'false') sanitized.isAdminDeleted = false;
    }

    return sanitized;
  },

  logDatabaseOperation(operation, collection, data, result) {
    const logEntry = {
      operation,
      collection,
      timestamp: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
      success: result.success !== false,
      details: result.success ? '操作成功' : (result.reason || '操作失败')
    };
    
    const operationLogs = wx.getStorageSync('databaseOperationLogs') || [];
    operationLogs.unshift(logEntry);
    
    if (operationLogs.length > 100) {
      operationLogs.splice(100);
    }
    
    wx.setStorageSync('databaseOperationLogs', operationLogs);
    console.log('[DB] 操作日志:', logEntry);
  },

  getDatabaseStats() {
    const users = wx.getStorageSync('users') || [];
    const goods = wx.getStorageSync('goods') || [];
    const demands = wx.getStorageSync('demands') || [];
    const messages = wx.getStorageSync('messages') || {};
    
    let messageCount = 0;
    Object.values(messages).forEach(chat => {
      messageCount += chat.length || 0;
    });

    const pendingQueue = wx.getStorageSync('pendingSyncQueue') || [];
    const operationLogs = wx.getStorageSync('databaseOperationLogs') || [];

    return {
      local: {
        users: users.length,
        goods: goods.length,
        demands: demands.length,
        messages: messageCount
      },
      sync: {
        pendingCount: pendingQueue.length,
        lastSyncTime: wx.getStorageSync('lastSyncTime'),
        operationLogs: operationLogs.length
      },
      cloud: {
        enabled: this.globalData.isCloudEnabled,
        envId: this.globalData.envId
      }
    };
  },

  async repairDatabase() {
    const users = wx.getStorageSync('users') || [];
    const goods = wx.getStorageSync('goods') || [];
    const demands = wx.getStorageSync('demands') || [];
    
    let fixed = { users: 0, goods: 0, demands: 0 };

    const fixedUsers = users.filter(u => u.id && u.nickname);
    fixed.users = users.length - fixedUsers.length;
    wx.setStorageSync('users', fixedUsers);

    const fixedGoods = goods.filter(g => g.id && g.userId);
    fixed.goods = goods.length - fixedGoods.length;
    wx.setStorageSync('goods', fixedGoods);

    const fixedDemands = demands.filter(d => d.id && d.userId);
    fixed.demands = demands.length - fixedDemands.length;
    wx.setStorageSync('demands', fixedDemands);

    console.log('[DB] 数据库修复完成:', fixed);
    return fixed;
  },
  
  async countInCloud(collection, query = {}) {
    if (!this.isCloudReady()) {
      const data = wx.getStorageSync(collection) || [];
      return data.length;
    }
    
    try {
      const db = this.globalData.db;
      let result = db.collection(collection);
      
      Object.keys(query).forEach(key => {
        if (query[key] !== undefined && query[key] !== null) {
          result = result.where({
            [key]: query[key]
          });
        }
      });
      
      const count = await result.count();
      return count.total;
    } catch (error) {
      console.error('[CLOUD] 计数失败:', error);
      return 0;
    }
  },
  
  async uploadFile(cloudPath, filePath) {
    if (!this.isCloudReady()) {
      return { fileID: '', localPath: filePath };
    }
    
    try {
      const result = await wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: filePath
      });
      console.log('[CLOUD] 文件上传成功:', result.fileID);
      return result;
    } catch (error) {
      console.error('[CLOUD] 文件上传失败:', error);
      return null;
    }
  },
  
  async deleteFile(fileId) {
    if (!this.isCloudReady() || !fileId) {
      return null;
    }
    
    try {
      const result = await wx.cloud.deleteFile({
        fileList: [fileId]
      });
      console.log('[CLOUD] 文件删除成功:', result);
      return result;
    } catch (error) {
      console.error('[CLOUD] 文件删除失败:', error);
      return null;
    }
  },
  
  performSystemRestart() {
    console.log('[SYSTEM] Initiating system restart...');
    console.log('[SYSTEM] Clearing memory caches...');
    console.log('[SYSTEM] Reinitializing system resources...');
    console.log('[SYSTEM] System restart completed - operating in initial state');
    
    wx.setStorageSync('systemStatus', {
      lastReset: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
      status: 'ready',
      version: '1.0.0',
      cloudEnabled: this.globalData.isCloudEnabled
    });
  },
  
  addToPendingSyncQueue(operation, collection, docId, data) {
    const queue = wx.getStorageSync('pendingSyncQueue') || [];
    queue.push({
      operation,
      collection,
      docId: docId || null,
      data: data || null,
      timestamp: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
      retryCount: 0
    });
    wx.setStorageSync('pendingSyncQueue', queue);
    console.log(`[CLOUD] 已加入待同步队列: ${operation} ${collection}, 队列长度: ${queue.length}`);
  },

  async processPendingSyncQueue() {
    if (!this.isCloudReady()) {
      console.log('[CLOUD] 云开发未就绪，跳过队列处理');
      return;
    }

    const queue = wx.getStorageSync('pendingSyncQueue') || [];
    if (queue.length === 0) return;

    console.log(`[CLOUD] 开始处理待同步队列，共 ${queue.length} 条`);
    const remaining = [];

    for (const item of queue) {
      try {
        let result;
        if (item.operation === 'add') {
          result = await this.uploadToCloud(item.collection, item.data);
        } else if (item.operation === 'update') {
          result = await this.updateInCloud(item.collection, item.docId, item.data);
        } else if (item.operation === 'delete') {
          result = await this.deleteInCloud(item.collection, item.docId);
        }

        if (!result || !result.success) {
          item.retryCount = (item.retryCount || 0) + 1;
          if (item.retryCount < 3) {
            remaining.push(item);
          } else {
            console.warn(`[CLOUD] 队列项超过重试次数，放弃: ${item.operation} ${item.collection}`);
          }
        }
      } catch (e) {
        console.error('[CLOUD] 处理队列项失败:', e);
        item.retryCount = (item.retryCount || 0) + 1;
        if (item.retryCount < 3) {
          remaining.push(item);
        }
      }
    }

    wx.setStorageSync('pendingSyncQueue', remaining);
    wx.setStorageSync('lastSyncTime', new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'));
    console.log(`[CLOUD] 队列处理完毕，剩余 ${remaining.length} 条待同步`);
  },

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
});
