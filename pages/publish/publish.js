Page({
  data: {
    images: [],
    title: '',
    description: '',
    price: '',
    categoryIndex: 0,
    categories: ['数码产品', '服装鞋包', '图书教材', '运动户外', '生活用品', '其他'],
    isLoading: false
  },

  onLoad() {
    this.checkLoginStatus();
    const currentUser = wx.getStorageSync('currentUser');
    this._formUserId = currentUser ? currentUser.id : null;
  },

  onShow() {
    if (!this.checkLoginStatus()) return;
    const currentUser = wx.getStorageSync('currentUser');
    const currentId = currentUser ? currentUser.id : null;
    if (currentId !== this._formUserId) {
      this._formUserId = currentId;
      this.setData({
        images: [],
        title: '',
        description: '',
        price: '',
        categoryIndex: 0
      });
    }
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
      return false;
    }
    
    if (currentUser.isBanned) {
      let banMessage = '账号已被封禁，无法发布商品';
      if (currentUser.banReason) {
        banMessage += `\n原因：${currentUser.banReason}`;
      }
      
      wx.showModal({
        title: '账号封禁',
        content: banMessage,
        showCancel: false
      });
      
      return false;
    }
    
    return true;
  },

  chooseImage() {
    wx.chooseImage({
      count: 9 - this.data.images.length,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.setData({
          images: [...this.data.images, ...res.tempFilePaths]
        });
      }
    });
  },

  deleteImage(e) {
    const index = e.currentTarget.dataset.index;
    const images = this.data.images;
    images.splice(index, 1);
    this.setData({
      images
    });
  },

  handleTitleInput(e) {
    this.setData({
      title: e.detail.value
    });
  },

  handleDescriptionInput(e) {
    this.setData({
      description: e.detail.value
    });
  },

  handlePriceInput(e) {
    this.setData({
      price: e.detail.value
    });
  },

  handleCategoryChange(e) {
    this.setData({
      categoryIndex: e.detail.value
    });
  },

  handlePublish() {
    const { images, title, description, price, categoryIndex, categories } = this.data;
    const currentUser = wx.getStorageSync('currentUser');
    
    if (!images.length) {
      wx.showToast({
        title: '请上传商品图片',
        icon: 'none'
      });
      return;
    }
    
    if (!title) {
      wx.showToast({
        title: '请输入商品标题',
        icon: 'none'
      });
      return;
    }
    
    if (!description) {
      wx.showToast({
        title: '请输入商品描述',
        icon: 'none'
      });
      return;
    }
    
    if (!price) {
      wx.showToast({
        title: '请输入商品价格',
        icon: 'none'
      });
      return;
    }
    
    // 限制每个用户最多发布 20 件在售商品，防止数据库膨胀
    const allGoods = wx.getStorageSync('goods') || [];
    const activeGoods = allGoods.filter(g => g.userId === currentUser.id && !g.isSold);
    if (activeGoods.length >= 20) {
      wx.showToast({ title: '在售商品已达 20 件上限，请先下架部分商品', icon: 'none', duration: 3000 });
      return;
    }

    this.setData({ isLoading: true });
    
    const app = getApp();
    
    const uploadImages = async () => {
      const uploadedImages = [];
      for (let i = 0; i < images.length; i++) {
        const cloudPath = `goods/${currentUser.id}/${Date.now()}_${i}.png`;
        const result = await app.uploadFile(cloudPath, images[i]);
        if (result && result.fileID) {
          uploadedImages.push(result.fileID);
        } else {
          uploadedImages.push(images[i]);
        }
      }
      return uploadedImages;
    };
    
    uploadImages().then(uploadedImageUrls => {
      const goods = wx.getStorageSync('goods') || [];
      
      const newGoods = {
        id: Date.now().toString(),
        title,
        description,
        price: parseFloat(price),
        category: categories[categoryIndex],
        images: uploadedImageUrls,
        userId: currentUser.id,
        userName: currentUser.nickname,
        createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
        isSold: false
      };
      
      goods.unshift(newGoods);
      wx.setStorageSync('goods', goods);
      
      if (app.isCloudReady()) {
        app.uploadToCloud('goods', newGoods);
      }
      
      wx.showToast({
        title: '发布成功',
        icon: 'success'
      });
      
      setTimeout(() => {
        wx.switchTab({
          url: '/pages/index/index'
        });
      }, 1000);
      
      this.setData({ isLoading: false });
    }).catch(err => {
      console.error('图片上传失败:', err);
      wx.showToast({
        title: '图片上传失败',
        icon: 'none'
      });
      this.setData({ isLoading: false });
    });
  }
});