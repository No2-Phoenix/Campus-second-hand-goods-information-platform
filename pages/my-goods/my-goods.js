Page({
  data: {
    activeTab: 'selling',
    goods: [],
    filteredGoods: []
  },

  onLoad() {
    this.checkLoginStatus();
    this.loadMyGoods();
  },

  onShow() {
    this.loadMyGoods();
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

  loadMyGoods() {
    const app = getApp();
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) return;
    
    const localGoods = wx.getStorageSync('goods') || [];
    const myGoods = localGoods.filter(g => 
      g.userId === currentUser.id && !g.isAdminDeleted
    );
    
    this.setData({ goods: myGoods });
    this.filterGoods();
    
    if (app.isCloudReady()) {
      app.getFromCloud('goods', { userId: currentUser.id }).then(cloudGoods => {
        if (cloudGoods && cloudGoods.length > 0) {
          const allGoods = [...localGoods];
          cloudGoods.forEach(cg => {
            const index = allGoods.findIndex(g => g.id === cg.id);
            if (index > -1) {
              allGoods[index] = cg;
            } else {
              allGoods.push(cg);
            }
          });
          wx.setStorageSync('goods', allGoods);
          
          const myCloudGoods = allGoods.filter(g => 
            g.userId === currentUser.id && !g.isAdminDeleted
          );
          this.setData({ goods: myCloudGoods });
          this.filterGoods();
        }
      }).catch(err => {
        console.error('加载我的商品失败:', err);
      });
    }
  },

  filterGoods() {
    const { goods, activeTab } = this.data;
    let filteredGoods;
    
    if (activeTab === 'selling') {
      filteredGoods = goods.filter(g => !g.isSold && !g.isAdminDeleted);
    } else {
      filteredGoods = goods.filter(g => g.isSold && !g.isAdminDeleted);
    }
    
    this.setData({ filteredGoods });
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
    this.filterGoods();
  },

  navigateToDetail(e) {
    const goodsId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/goods-detail/goods-detail?id=${goodsId}`
    });
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return `${year}-${month}-${day}`;
  }
});