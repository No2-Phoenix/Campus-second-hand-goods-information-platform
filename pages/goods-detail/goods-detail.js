Page({
  data: {
    goods: {},
    sellerInfo: {},
    isCollected: false,
    isOwner: false
  },

  onLoad(options) {
    const goodsId = options.id;
    this.loadGoodsDetail(goodsId);
    this.checkCollectionStatus(goodsId);
    this.checkIfOwner();
  },

  loadGoodsDetail(goodsId) {
    const app = getApp();
    const localGoods = wx.getStorageSync('goods') || [];
    const localDeleteStatus = wx.getStorageSync('goodsDeleteStatus') || {};
    let targetGoods = localGoods.find(g => g.id === goodsId);
    
    if (targetGoods) {
      if (targetGoods.isAdminDeleted || localDeleteStatus[goodsId]) {
        wx.showToast({
          title: '商品已删除',
          icon: 'none'
        });
        setTimeout(() => {
          wx.navigateBack();
        }, 1500);
        return;
      }
      
      this.setData({ goods: targetGoods });
      this.loadSellerInfo(targetGoods.userId);
    }
    
    if (app.isCloudReady()) {
      app.getFromCloud('goods', { id: goodsId }).then(cloudGoods => {
        if (cloudGoods && cloudGoods.length > 0) {
          const goods = cloudGoods[0];
          
          if (goods.isAdminDeleted) {
            const localDeleteStatus = wx.getStorageSync('goodsDeleteStatus') || {};
            localDeleteStatus[goodsId] = true;
            wx.setStorageSync('goodsDeleteStatus', localDeleteStatus);
            
            wx.showToast({
              title: '商品已删除',
              icon: 'none'
            });
            setTimeout(() => {
              wx.navigateBack();
            }, 1500);
            return;
          }
          
          this.setData({ goods: goods });
          
          const localIndex = localGoods.findIndex(g => g.id === goodsId);
          if (localIndex > -1) {
            localGoods[localIndex] = goods;
          } else {
            localGoods.unshift(goods);
          }
          wx.setStorageSync('goods', localGoods);
          
          this.loadSellerInfo(goods.userId);
        } else {
          if (!targetGoods) {
            wx.showToast({
              title: '商品不存在',
              icon: 'none'
            });
            setTimeout(() => {
              wx.navigateBack();
            }, 1500);
          } else {
            const localDeleteStatus = wx.getStorageSync('goodsDeleteStatus') || {};
            if (localDeleteStatus[goodsId]) {
              wx.showToast({
                title: '商品已删除',
                icon: 'none'
              });
              setTimeout(() => {
                wx.navigateBack();
              }, 1500);
            }
          }
        }
      }).catch(err => {
        console.error('加载商品详情失败:', err);
        if (!targetGoods) {
          wx.showToast({
            title: '商品不存在',
            icon: 'none'
          });
          setTimeout(() => {
            wx.navigateBack();
          }, 1500);
        }
      });
    } else if (!targetGoods) {
      wx.showToast({
        title: '商品不存在',
        icon: 'none'
      });
      setTimeout(() => {
        wx.navigateBack();
      }, 1500);
    }
  },

  loadSellerInfo(userId) {
    const app = getApp();
    const localUsers = wx.getStorageSync('users') || [];
    const seller = localUsers.find(u => u.id === userId);
    
    if (seller) {
      this.setData({ sellerInfo: seller });
    }
    
    if (app.isCloudReady()) {
      app.getFromCloud('users', { id: userId }).then(cloudUsers => {
        if (cloudUsers && cloudUsers.length > 0) {
          const user = cloudUsers[0];
          this.setData({ sellerInfo: user });
          
          const localIndex = localUsers.findIndex(u => u.id === userId);
          if (localIndex > -1) {
            localUsers[localIndex] = user;
          } else {
            localUsers.push(user);
          }
          wx.setStorageSync('users', localUsers);
        }
      }).catch(err => {
        console.error('加载卖家信息失败:', err);
      });
    }
  },

  checkCollectionStatus(goodsId) {
    const currentUser = wx.getStorageSync('currentUser');
    if (currentUser) {
      // 从本地存储获取收藏数据
      const collections = wx.getStorageSync('collections') || {};
      const userCollections = collections[currentUser.id] || [];
      this.setData({
        isCollected: userCollections.includes(goodsId)
      });
    }
  },

  checkIfOwner() {
    const currentUser = wx.getStorageSync('currentUser');
    if (currentUser && this.data.goods.userId) {
      this.setData({
        isOwner: currentUser.id === this.data.goods.userId
      });
    }
  },

  toggleGoodsStatus() {
    const { goods } = this.data;
    
    if (goods.isAdminDeleted) {
      wx.showToast({
        title: '商品已删除，无法操作',
        icon: 'none'
      });
      return;
    }
    
    if (goods.isOffShelf) {
      wx.showToast({
        title: '商品已下架，无法操作',
        icon: 'none'
      });
      return;
    }
    
    const newStatus = !goods.isSold;
    const app = getApp();
    
    wx.showModal({
      title: '确认操作',
      content: newStatus ? '确定要将商品标记为已售空吗？' : '确定要上架该商品吗？',
      success: (res) => {
        if (res.confirm) {
          const allGoods = wx.getStorageSync('goods') || [];
          const goodsIndex = allGoods.findIndex(g => g.id === goods.id);
          
          if (goodsIndex > -1) {
            allGoods[goodsIndex].isSold = newStatus;
            wx.setStorageSync('goods', allGoods);
            
            this.setData({
              'goods.isSold': newStatus
            });
            
            if (app.isCloudReady() && goods._id) {
              app.updateInCloud('goods', goods._id, { isSold: newStatus });
            }
            
            wx.showToast({
              title: newStatus ? '已标记为已售空' : '商品已上架',
              icon: 'success'
            });
          }
        }
      }
    });
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return `${year}-${month}-${day}`;
  },

  handleCollect() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      return;
    }
    
    const app = getApp();
    const goodsId = this.data.goods.id;
    const wasCollected = this.data.isCollected;
    const collections = wx.getStorageSync('collections') || {};
    const userCollections = collections[currentUser.id] || [];

    if (wasCollected) {
      const index = userCollections.indexOf(goodsId);
      if (index > -1) {
        userCollections.splice(index, 1);
      }
      this.setData({ isCollected: false });
      wx.showToast({
        title: '已取消收藏',
        icon: 'success'
      });
    } else {
      userCollections.push(goodsId);
      this.setData({ isCollected: true });
      wx.showToast({
        title: '收藏成功',
        icon: 'success'
      });
    }

    collections[currentUser.id] = userCollections;
    wx.setStorageSync('collections', collections);

    if (app.isCloudReady()) {
      if (wasCollected) {
        wx.cloud.callFunction({
          name: 'cleanupUserData',
          data: { action: 'delete_collection', userId: currentUser.id, goodsId: goodsId }
        }).catch(e => console.error('[CLOUD] 取消收藏失败:', e));
      } else {
        app.uploadToCloud('collections', {
          userId: currentUser.id,
          goodsId: goodsId,
          createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00')
        }).catch(e => {
          app.addToPendingSyncQueue('add', 'collections', null, { userId: currentUser.id, goodsId: goodsId, createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00') });
        });
      }
    }
  },

  handleContact() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      return;
    }

    const { goods, isOwner, sellerInfo } = this.data;
    
    if (goods.isAdminDeleted) {
      wx.showToast({
        title: '商品已删除',
        icon: 'none'
      });
      return;
    }

    if (isOwner) {
      wx.showToast({
        title: '无法联系自己',
        icon: 'none'
      });
      return;
    }

    if (goods.isSold) {
      wx.showToast({
        title: '商品已售出',
        icon: 'none'
      });
      return;
    }

    wx.navigateTo({
      url: `/pages/chat/chat?goodsId=${goods.id}&sellerId=${sellerInfo.id}&sellerName=${sellerInfo.nickname}`
    });
  }
});