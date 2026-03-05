﻿/**
 * 管理员商品管理服务模块
 * 提供商品 CRUD 操作、权限控制、操作日志等完整功能
 */

class AdminGoodsService {
  constructor() {
    this.collectionName = 'goods';
  }

  /**
   * 验证管理员权限
   */
  static checkAdminPermission() {
    const currentUser = wx.getStorageSync('currentUser');
    
    if (!currentUser) {
      return { authorized: false, error: 'NOT_LOGGED_IN', message: '请先登录' };
    }

    const isAdmin = currentUser.isAdmin === true || currentUser.phone === 'admin';
    
    if (!isAdmin) {
      return { authorized: false, error: 'NO_PERMISSION', message: '无管理员权限' };
    }

    return { authorized: true, user: currentUser };
  }

  /**
   * 记录操作日志
   */
  static logOperation(action, details, operator, targetId = null) {
    const adminLogs = wx.getStorageSync('adminLogs') || [];
    const logEntry = {
      action,
      details,
      operator: operator ? operator.nickname : '系统',
      operatorId: operator ? operator.id : null,
      targetId,
      timestamp: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
      ipAddress: 'client'
    };
    
    adminLogs.unshift(logEntry);
    
    if (adminLogs.length > 500) {
      adminLogs.splice(500);
    }
    
    wx.setStorageSync('adminLogs', adminLogs);
    
    const app = getApp();
    if (app.isCloudReady()) {
      app.uploadToCloud('adminLogs', logEntry).catch(err => {
        console.error('上传日志到云端失败:', err);
      });
    }
    
    return logEntry;
  }

  /**
   * 获取所有商品列表
   */
  async getGoodsList(options = {}) {
    const { keyword = '', status = 'all', page = 1, pageSize = 20 } = options;
    
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const app = getApp();
    const localGoods = wx.getStorageSync('goods') || [];
    let goods = [...localGoods];

    if (app.isCloudReady()) {
      try {
        const cloudGoods = await app.getFromCloud('goods', {}, { orderBy: 'createdAt_desc' });
        if (cloudGoods && cloudGoods.length > 0) {
          const localIds = localGoods.map(g => g.id);
          cloudGoods.forEach(cg => {
            if (!localIds.includes(cg.id)) {
              goods.push(cg);
            }
          });
        }
      } catch (err) {
        console.error('获取云端商品失败:', err);
      }
    }

    if (keyword) {
      const kw = keyword.toLowerCase();
      goods = goods.filter(g => 
        g.title.toLowerCase().includes(kw) ||
        (g.description && g.description.toLowerCase().includes(kw))
      );
    }

    if (status === 'onsale') {
      goods = goods.filter(g => !g.isSold && !g.isAdminDeleted);
    } else if (status === 'sold') {
      goods = goods.filter(g => g.isSold && !g.isAdminDeleted);
    } else if (status === 'deleted') {
      goods = goods.filter(g => g.isAdminDeleted);
    } else if (status === 'all') {
      goods = goods.filter(g => !g.isAdminDeleted);
    }

    const users = wx.getStorageSync('users') || [];
    goods = goods.map(g => {
      const seller = users.find(u => u.id === g.userId);
      return {
        ...g,
        sellerName: seller ? seller.nickname : '未知',
        sellerPhone: seller ? seller.phone : '未知'
      };
    });

    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const paginatedGoods = goods.slice(start, end);

    AdminGoodsService.logOperation(
      '查询商品',
      `查询条件: keyword=${keyword}, status=${status}, page=${page}`,
      permission.user
    );

    return {
      success: true,
      data: paginatedGoods,
      total: goods.length,
      page,
      pageSize
    };
  }

  /**
   * 获取商品详情
   */
  async getGoodsDetail(goodsId) {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const goods = wx.getStorageSync('goods') || [];
    const targetGoods = goods.find(g => g.id === goodsId);

    if (!targetGoods) {
      const app = getApp();
      if (app.isCloudReady()) {
        const cloudGoods = await app.getFromCloud('goods', { id: goodsId });
        if (cloudGoods && cloudGoods.length > 0) {
          AdminGoodsService.logOperation(
            '查看商品详情',
            `商品ID: ${goodsId}`,
            permission.user,
            goodsId
          );
          return { success: true, data: cloudGoods[0] };
        }
      }
      return { success: false, error: 'NOT_FOUND', message: '商品不存在' };
    }

    AdminGoodsService.logOperation(
      '查看商品详情',
      `商品ID: ${goodsId}, 标题: ${targetGoods.title}`,
      permission.user,
      goodsId
    );

    return { success: true, data: targetGoods };
  }

  /**
   * 创建商品
   */
  async createGoods(goodsData) {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const app = getApp();
    const goods = wx.getStorageSync('goods') || [];
    
    const validation = app.validateData ? app.validateData('goods', goodsData) : { valid: true };
    if (!validation.valid) {
      return { success: false, error: 'VALIDATION_ERROR', message: validation.error };
    }

    const now = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
    const newGoods = {
      ...goodsData,
      id: 'goods_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
      isAdminDeleted: false,
      isSold: false,
      isOffShelf: false,
      createdAt: now,
      updatedAt: now,
      createdBy: permission.user.id,
      createdByName: permission.user.nickname
    };

    goods.unshift(newGoods);
    wx.setStorageSync('goods', goods);

    if (app.isCloudReady()) {
      const sanitizedData = app.sanitizeData ? app.sanitizeData('goods', newGoods) : newGoods;
      await app.uploadToCloud('goods', sanitizedData);
    }

    AdminGoodsService.logOperation(
      '创建商品',
      `商品ID: ${newGoods.id}, 标题: ${newGoods.title}`,
      permission.user,
      newGoods.id
    );

    return { success: true, data: newGoods, message: '商品创建成功' };
  }

  /**
   * 更新商品
   */
  async updateGoods(goodsId, updateData) {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const app = getApp();
    const goods = wx.getStorageSync('goods') || [];
    const goodsIndex = goods.findIndex(g => g.id === goodsId);

    if (goodsIndex === -1) {
      return { success: false, error: 'NOT_FOUND', message: '商品不存在' };
    }

    const oldGoods = { ...goods[goodsIndex] };
    const now = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');
    
    goods[goodsIndex] = {
      ...goods[goodsIndex],
      ...updateData,
      updatedAt: now,
      updatedBy: permission.user.id,
      updatedByName: permission.user.nickname
    };

    wx.setStorageSync('goods', goods);

    if (app.isCloudReady() && goods[goodsIndex]._id) {
      const sanitizedData = app.sanitizeData ? app.sanitizeData('goods', updateData) : updateData;
      await app.updateInCloud('goods', goods[goodsIndex]._id, {
        ...sanitizedData,
        updatedAt: now,
        updatedBy: permission.user.id
      });
    }

    AdminGoodsService.logOperation(
      '更新商品',
      `商品ID: ${goodsId}, 标题: ${oldGoods.title} → ${goods[goodsIndex].title}`,
      permission.user,
      goodsId
    );

    return { success: true, data: goods[goodsIndex], message: '商品更新成功' };
  }

  /**
   * 逻辑删除商品
   */
  async deleteGoods(goodsId, reason = '管理员删除') {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const app = getApp();
    const goods = wx.getStorageSync('goods') || [];
    const goodsIndex = goods.findIndex(g => g.id === goodsId);

    if (goodsIndex === -1) {
      return { success: false, error: 'NOT_FOUND', message: '商品不存在' };
    }

    const deletedGoods = { ...goods[goodsIndex] };
    const now = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');

    goods[goodsIndex].isAdminDeleted = true;
    goods[goodsIndex].deletedAt = now;
    goods[goodsIndex].deleteReason = reason;
    goods[goodsIndex].deletedBy = permission.user.nickname;
    goods[goodsIndex].deletedById = permission.user.id;

    wx.setStorageSync('goods', goods);

    const backupData = wx.getStorageSync('goodsDeleteBackup') || [];
    backupData.unshift({
      ...deletedGoods,
      deletedAt: now,
      deleteReason: reason,
      deletedBy: permission.user.nickname
    });
    wx.setStorageSync('goodsDeleteBackup', backupData.slice(0, 100));

    if (app.isCloudReady() && deletedGoods._id) {
      const result = await app.updateInCloud('goods', deletedGoods._id, {
        isAdminDeleted: true,
        deletedAt: now,
        deleteReason: reason,
        deletedBy: permission.user.nickname,
        deletedById: permission.user.id
      });

      if (!result.success) {
        console.warn('云端同步失败，已加入队列');
      }
    }

    AdminGoodsService.logOperation(
      '逻辑删除商品',
      `商品ID: ${goodsId}, 标题: ${deletedGoods.title}, 原因: ${reason}`,
      permission.user,
      goodsId
    );

    return { success: true, message: '商品已标记为删除' };
  }

  /**
   * 彻底删除商品
   */
  async permanentlyDeleteGoods(goodsId) {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const app = getApp();
    const goods = wx.getStorageSync('goods') || [];
    const goodsIndex = goods.findIndex(g => g.id === goodsId);

    if (goodsIndex === -1) {
      return { success: false, error: 'NOT_FOUND', message: '商品不存在' };
    }

    const deletedGoods = { ...goods[goodsIndex] };
    goods.splice(goodsIndex, 1);
    wx.setStorageSync('goods', goods);

    if (app.isCloudReady() && deletedGoods._id) {
      const result = await app.deleteInCloud('goods', deletedGoods._id);
      if (!result.success) {
        console.warn('云端删除失败，已加入队列');
      }
    }

    AdminGoodsService.logOperation(
      '彻底删除商品',
      `商品ID: ${goodsId}, 标题: ${deletedGoods.title}`,
      permission.user,
      goodsId
    );

    return { success: true, message: '商品已彻底删除' };
  }

  /**
   * 批量删除商品
   */
  async batchDeleteGoods(goodsIds, reason = '管理员批量删除') {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const results = {
      success: [],
      failed: []
    };

    for (const goodsId of goodsIds) {
      const result = await this.deleteGoods(goodsId, reason);
      if (result.success) {
        results.success.push(goodsId);
      } else {
        results.failed.push({ id: goodsId, error: result.message });
      }
    }

    AdminGoodsService.logOperation(
      '批量删除商品',
      `成功: ${results.success.length}个, 失败: ${results.failed.length}个`,
      permission.user
    );

    return {
      success: results.failed.length === 0,
      message: `成功删除 ${results.success.length} 个商品${results.failed.length > 0 ? `，失败 ${results.failed.length} 个` : ''}`,
      results
    };
  }

  /**
   * 恢复已删除商品
   */
  async restoreGoods(goodsId) {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const app = getApp();
    const goods = wx.getStorageSync('goods') || [];
    const goodsIndex = goods.findIndex(g => g.id === goodsId);

    if (goodsIndex === -1) {
      return { success: false, error: 'NOT_FOUND', message: '商品不存在' };
    }

    const restoredGoods = { ...goods[goodsIndex] };
    const now = new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00');

    goods[goodsIndex].isAdminDeleted = false;
    goods[goodsIndex].deletedAt = null;
    goods[goodsIndex].deleteReason = null;
    goods[goodsIndex].deletedBy = null;
    goods[goodsIndex].restoredAt = now;
    goods[goodsIndex].restoredBy = permission.user.nickname;

    wx.setStorageSync('goods', goods);

    if (app.isCloudReady() && goods[goodsIndex]._id) {
      await app.updateInCloud('goods', goods[goodsIndex]._id, {
        isAdminDeleted: false,
        restoredAt: now,
        restoredBy: permission.user.nickname
      });
    }

    AdminGoodsService.logOperation(
      '恢复商品',
      `商品ID: ${goodsId}, 标题: ${restoredGoods.title}`,
      permission.user,
      goodsId
    );

    return { success: true, data: goods[goodsIndex], message: '商品已恢复' };
  }

  /**
   * 获取商品操作统计
   */
  async getGoodsStats() {
    const permission = AdminGoodsService.checkAdminPermission();
    if (!permission.authorized) {
      return { success: false, error: permission.error, message: permission.message };
    }

    const goods = wx.getStorageSync('goods') || [];
    
    const stats = {
      total: goods.length,
      onSale: goods.filter(g => !g.isSold && !g.isAdminDeleted).length,
      sold: goods.filter(g => g.isSold && !g.isAdminDeleted).length,
      deleted: goods.filter(g => g.isAdminDeleted).length,
      offShelf: goods.filter(g => g.isOffShelf).length
    };

    const backupData = wx.getStorageSync('goodsDeleteBackup') || [];
    stats.deletedHistoryCount = backupData.length;

    AdminGoodsService.logOperation(
      '查看商品统计',
      `总商品: ${stats.total}, 在售: ${stats.onSale}, 已售: ${stats.sold}, 已删除: ${stats.deleted}`,
      permission.user
    );

    return { success: true, data: stats };
  }
}

module.exports = AdminGoodsService;
