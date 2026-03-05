Page({
  data: {
    categories: [
      { name: '数码产品', iconText: '📱' },
      { name: '服装鞋包', iconText: '👕' },
      { name: '图书教材', iconText: '📚' },
      { name: '生活用品', iconText: '🏠' },
      { name: '运动户外', iconText: '⚽' },
      { name: '其他', iconText: '📦' }
    ],
    goods: [],
    searchQuery: '',
    selectedCategory: '',
    selectedPrice: '',
    selectedStatus: '',
    showCategoryPopup: false,
    showPricePopup: false,
    showStatusPopup: false,
    filteredGoods: []
  },
  onLoad() {
    this.setData({
      selectedCategory: ''
    });
    this.loadGoods();
    this.updateFilteredGoods();
  },

  onShow() {
    this.setData({
      selectedCategory: '',
      selectedPrice: '',
      selectedStatus: ''
    });
    this.loadGoods();
    this.updateFilteredGoods();
    this.checkAnnouncement();
  },

  checkAnnouncement() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) return;
    
    if (currentUser.isAdmin) return;
    
    const app = getApp();
    const localAnnouncements = wx.getStorageSync('announcements') || [];
    
    const processAnnouncements = (announcements) => {
      const activeAnnouncement = announcements.find(a => a.status === 'active');
      if (!activeAnnouncement) return;
      
      const dismissedAnnouncements = wx.getStorageSync('dismissedAnnouncements') || [];
      if (dismissedAnnouncements.includes(activeAnnouncement.id)) return;
      
      wx.showModal({
        title: activeAnnouncement.title,
        content: activeAnnouncement.content,
        showCancel: false,
        confirmText: '我知道了',
        success: () => {
          dismissedAnnouncements.push(activeAnnouncement.id);
          wx.setStorageSync('dismissedAnnouncements', dismissedAnnouncements);
        }
      });
    };
    
    if (app.isCloudReady()) {
      app.getFromCloud('announcements', { status: 'active' }).then(cloudAnnouncements => {
        if (cloudAnnouncements && cloudAnnouncements.length > 0) {
          wx.setStorageSync('announcements', cloudAnnouncements);
          processAnnouncements(cloudAnnouncements);
        } else {
          processAnnouncements(localAnnouncements);
        }
      }).catch(err => {
        console.error('加载公告失败:', err);
        processAnnouncements(localAnnouncements);
      });
    } else {
      processAnnouncements(localAnnouncements);
    }
  },

  loadGoods() {
    const app = getApp();
    const localGoods = wx.getStorageSync('goods') || [];

    const filteredLocalGoods = localGoods.filter(g =>
      !g.isAdminDeleted && !g.isSold
    );

    // 立即用本地缓存渲染，防止等待云端时页面空白
    this.setData({ goods: filteredLocalGoods });
    this.updateFilteredGoods();

    if (app.isCloudReady()) {
      app.getFromCloud('goods', {}, { orderBy: 'createdAt_desc' }).then(cloudGoods => {
        // 云端返回后以云端为准（含空数组），覆盖本地缓存
        const filtered = (cloudGoods || []).filter(g => !g.isAdminDeleted && !g.isSold);
        this.setData({ goods: filtered });
        wx.setStorageSync('goods', filtered);
        this.updateFilteredGoods();
      }).catch(err => {
        console.error('加载云端商品失败:', err);
        // 网络失败时保持已渲染的本地缓存不变
      });
    }
  },

  updateFilteredGoods() {
    let result = [...this.data.goods];
    
    // 按分类筛选
    if (this.data.selectedCategory) {
      result = result.filter(item => item.category === this.data.selectedCategory);
    }
    
    // 按价格筛选
    if (this.data.selectedPrice) {
      const [min, max] = this.data.selectedPrice.split('-');
      if (max === '1000+') {
        result = result.filter(item => item.price >= 1000);
      } else if (min && max) {
        result = result.filter(item => item.price >= parseInt(min) && item.price <= parseInt(max));
      }
    }
    
    // 按销售状态筛选
    if (this.data.selectedStatus) {
      if (this.data.selectedStatus === 'onsale') {
        result = result.filter(item => !item.isSold);
      } else if (this.data.selectedStatus === 'sold') {
        result = result.filter(item => item.isSold);
      }
    }
    
    this.setData({ filteredGoods: result });
  },
  showCategoryFilter() {
    this.setData({
      showCategoryPopup: true,
      showPricePopup: false,
      showTimePopup: false
    });
  },
  showPriceFilter() {
    this.setData({
      showPricePopup: true,
      showCategoryPopup: false,
      showTimePopup: false
    });
  },
  showStatusFilter() {
    this.setData({
      showStatusPopup: true,
      showCategoryPopup: false,
      showPricePopup: false
    });
  },
  closeCategoryPopup() {
    this.setData({ showCategoryPopup: false });
  },
  closePricePopup() {
    this.setData({ showPricePopup: false });
  },
  closeStatusPopup() {
    this.setData({ showStatusPopup: false });
  },
  selectCategory(e) {
    const category = e.currentTarget.dataset.category || '';
    this.setData({
      selectedCategory: category,
      showCategoryPopup: false
    });
    this.updateFilteredGoods();
  },
  selectPrice(e) {
    const price = e.currentTarget.dataset.price || '';
    this.setData({
      selectedPrice: price,
      showPricePopup: false
    });
    this.updateFilteredGoods();
  },
  selectStatus(e) {
    const status = e.currentTarget.dataset.status || '';
    this.setData({
      selectedStatus: status,
      showStatusPopup: false
    });
    this.updateFilteredGoods();
    
    let statusText = '全部状态';
    if (status === 'onsale') {
      statusText = '在售';
    } else if (status === 'sold') {
      statusText = '已售空';
    }
    
    wx.showToast({
      title: `已选择：${statusText}`,
      icon: 'success'
    });
  },
  handleSearch() {
    // 实现搜索功能
    const searchQuery = this.data.searchQuery || '';
    if (!searchQuery.trim()) {
      wx.showToast({
        title: '请输入搜索内容',
        icon: 'none'
      });
      return;
    }
    
    // 搜索商品
    let result = [...this.data.goods];
    result = result.filter(item => {
      const title = (item.title || item.name || '').toLowerCase();
      const description = (item.description || '').toLowerCase();
      return title.includes(searchQuery.toLowerCase()) || description.includes(searchQuery.toLowerCase());
    });
    
    this.setData({ filteredGoods: result });
    
    wx.showToast({
      title: `找到${result.length}个商品`,
      icon: 'success'
    });
  },
  handleCategoryClick(e) {
    const category = e.currentTarget.dataset.category;
    this.setData({
      selectedCategory: category,
      showCategoryPopup: false
    });
    this.updateFilteredGoods();
    wx.showToast({
      title: `已选择：${category}`,
      icon: 'success'
    });
  },
  handleSearchInput(e) {
    this.setData({
      searchQuery: e.detail.value
    });
  },
  goGoodsDetail(e) {
    const goodsId = e.currentTarget.dataset.goodsId;
    if (!goodsId) {
      wx.showToast({
        title: '商品信息异常',
        icon: 'none'
      });
      return;
    }
    wx.navigateTo({
      url: `/pages/goods-detail/goods-detail?id=${goodsId}`
    });
  },
  goPublish() {
    wx.navigateTo({ url: '/pages/publish/publish' });
  },
  goMy() {
    wx.switchTab({ url: '/pages/my/my' });
  }
});