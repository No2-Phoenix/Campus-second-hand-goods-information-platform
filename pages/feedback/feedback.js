Page({
  data: {
    feedbackTypes: [
      { id: 'suggestion', name: '功能建议' },
      { id: 'bug', name: 'Bug报告' },
      { id: 'experience', name: '体验优化' },
      { id: 'other', name: '其他' }
    ],
    selectedType: '',
    description: '',
    images: [],
    isSubmitting: false,
    errors: {
      type: '',
      description: '',
      images: ''
    },
    descriptionLength: 0
  },

  onLoad() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      setTimeout(() => {
        wx.navigateBack();
      }, 1500);
    }
  },

  selectType(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({
      selectedType: type,
      'errors.type': ''
    });
  },

  handleDescriptionInput(e) {
    const value = e.detail.value;
    this.setData({
      description: value,
      descriptionLength: value.length,
      'errors.description': ''
    });
  },

  chooseImage() {
    const { images } = this.data;
    if (images.length >= 3) {
      wx.showToast({
        title: '最多上传3张图片',
        icon: 'none'
      });
      return;
    }

    wx.chooseImage({
      count: 3 - images.length,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const newImages = [...images, ...res.tempFilePaths];
        this.setData({
          images: newImages,
          'errors.images': ''
        });
      }
    });
  },

  removeImage(e) {
    const index = e.currentTarget.dataset.index;
    const { images } = this.data;
    images.splice(index, 1);
    this.setData({ images });
  },

  validateForm() {
    const { selectedType, description, images } = this.data;
    let isValid = true;
    const errors = {
      type: '',
      description: '',
      images: ''
    };

    if (!selectedType) {
      errors.type = '请选择反馈类型';
      isValid = false;
    }

    if (!description) {
      errors.description = '请输入反馈内容';
      isValid = false;
    } else if (description.length < 50) {
      errors.description = '反馈内容至少50字';
      isValid = false;
    } else if (description.length > 500) {
      errors.description = '反馈内容最多500字';
      isValid = false;
    }

    this.setData({ errors });
    return isValid;
  },

  submitFeedback() {
    if (!this.validateForm()) {
      return;
    }

    this.setData({ isSubmitting: true });

    setTimeout(() => {
      try {
        const currentUser = wx.getStorageSync('currentUser');
        const feedbacks = wx.getStorageSync('feedbacks') || [];

        const newFeedback = {
          id: 'fb_' + Date.now(),
          userId: currentUser.id,
          userName: currentUser.nickname || '匿名用户',
          type: this.data.selectedType,
          description: this.data.description,
          images: this.data.images,
          status: 'pending',
          createdAt: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
          handleTime: null,
          handleNote: '',
          handleAdmin: ''
        };

        feedbacks.unshift(newFeedback);
        wx.setStorageSync('feedbacks', feedbacks);

        const app = getApp();
        if (app.isCloudReady()) {
          app.uploadToCloud('feedbacks', newFeedback).catch(e => {
            console.error('[CLOUD] 反馈上传失败:', e);
            app.addToPendingSyncQueue('add', 'feedbacks', null, newFeedback);
          });
        } else {
          app.addToPendingSyncQueue('add', 'feedbacks', null, newFeedback);
        }

        wx.showToast({
          title: '提交成功',
          icon: 'success'
        });

        setTimeout(() => {
          wx.navigateBack();
        }, 1500);

      } catch (error) {
        this.setData({ isSubmitting: false });
        wx.showToast({
          title: '提交失败，请重试',
          icon: 'none'
        });
      }
    }, 500);
  }
});
