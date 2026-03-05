Page({
  data: {
    school: '',
    studentId: '',
    realName: '',
    studentCard: '',
    isLoading: false,
    isAuthenticated: false
  },

  onLoad() {
    this.checkLoginStatus();
    this.checkAuthStatus();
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

  checkAuthStatus() {
    const currentUser = wx.getStorageSync('currentUser');
    if (currentUser) {
      this.setData({
        isAuthenticated: currentUser.isCampusAuth || false
      });
    }
  },

  handleSchoolInput(e) {
    this.setData({
      school: e.detail.value
    });
  },

  handleStudentIdInput(e) {
    this.setData({
      studentId: e.detail.value
    });
  },

  handleRealNameInput(e) {
    this.setData({
      realName: e.detail.value
    });
  },

  chooseStudentCard() {
    wx.chooseImage({
      count: 1,
      sizeType: ['original', 'compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.setData({
          studentCard: res.tempFilePaths[0]
        });
      }
    });
  },

  deleteStudentCard() {
    this.setData({
      studentCard: ''
    });
  },

  handleAuth() {
    const { school, studentId, realName, studentCard } = this.data;
    const currentUser = wx.getStorageSync('currentUser');
    
    if (!school) {
      wx.showToast({
        title: '请输入学校名称',
        icon: 'none'
      });
      return;
    }
    
    if (!studentId) {
      wx.showToast({
        title: '请输入学号',
        icon: 'none'
      });
      return;
    }
    
    if (!realName) {
      wx.showToast({
        title: '请输入真实姓名',
        icon: 'none'
      });
      return;
    }
    
    if (!studentCard) {
      wx.showToast({
        title: '请上传学生证照片',
        icon: 'none'
      });
      return;
    }
    
    this.setData({ isLoading: true });
    
    // 模拟认证请求
    setTimeout(() => {
      // 从本地存储获取用户数据
      const users = wx.getStorageSync('users') || [];
      const userIndex = users.findIndex(u => u.id === currentUser.id);
      
      if (userIndex > -1) {
        // 更新用户认证状态
        users[userIndex].isCampusAuth = true;
        users[userIndex].school = school;
        users[userIndex].studentId = studentId;
        users[userIndex].realName = realName;
        
        // 保存用户数据
        wx.setStorageSync('users', users);
        
        // 更新当前用户状态
        wx.setStorageSync('currentUser', users[userIndex]);
        
        this.setData({
          isAuthenticated: true,
          isLoading: false
        });
        
        wx.showToast({
          title: '认证成功',
          icon: 'success'
        });
      }
    }, 1000);
  }
});