Page({
  data: {
    collectedGoods: []
  },

  onLoad() {
    this.checkLoginStatus();
    this.loadCollections();
  },

  onShow() {
    this.loadCollections();
  },

  checkLoginStatus() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      
      setTimeout(() => {
        wx.redirectTo({
          url: '/pages/login/login'
        });
      }, 1000);
    }
  },

  loadCollections() {
    const app = getApp();
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) return;
    
    const collections = wx.getStorageSync('collections') || {};
    const userCollections = collections[currentUser.id] || [];
    
    const goods = wx.getStorageSync('goods') || [];
    const collectedGoods = goods.filter(g => userCollections.includes(g.id));
    
    this.setData({ collectedGoods });
    
    if (app.isCloudReady()) {
      app.getFromCloud('goods').then(cloudGoods => {
        if (cloudGoods && cloudGoods.length > 0) {
          const allGoods = [...goods];
          cloudGoods.forEach(cg => {
            const index = allGoods.findIndex(g => g.id === cg.id);
            if (index > -1) {
              allGoods[index] = cg;
            } else {
              allGoods.push(cg);
            }
          });
          wx.setStorageSync('goods', allGoods);
          
          const cloudCollectedGoods = allGoods.filter(g => userCollections.includes(g.id));
          this.setData({ collectedGoods: cloudCollectedGoods });
        }
      }).catch(err => {
        console.error('加载收藏商品失败:', err);
      });
    }
  },

  handleDelete(e) {
    const app = getApp();
    const goodsId = e.currentTarget.dataset.id;
    const currentUser = wx.getStorageSync('currentUser');
    
    if (!currentUser) return;
    
    const collections = wx.getStorageSync('collections') || {};
    const userCollections = collections[currentUser.id] || [];
    
    const index = userCollections.indexOf(goodsId);
    if (index > -1) {
      userCollections.splice(index, 1);
    }
    
    collections[currentUser.id] = userCollections;
    wx.setStorageSync('collections', collections);
    
    if (app.isCloudReady()) {
      wx.cloud.callFunction({
        name: 'cleanupUserData',
        data: { action: 'delete_collection', userId: currentUser.id, goodsId: goodsId }
      }).catch(e => console.error('[CLOUD] 取消收藏失败:', e));
    }
    
    wx.showToast({
      title: '已取消收藏',
      icon: 'success'
    });
    
    this.loadCollections();
  },

  navigateToDetail(e) {
    const goodsId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/goods-detail/goods-detail?id=${goodsId}`
    });
  }
});