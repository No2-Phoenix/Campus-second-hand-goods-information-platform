Page({
  data: {
    messageList: [],
    demandMessageList: [],
    goodsMessageList: [],
    hasUnread: false,
    totalUnreadCount: 0,
    hasPendingStatusSync: false
  },

  onLoad() {
    this.checkLoginStatus();
  },

  onShow() {
    this.loadMessageList();
    this.updateUnreadCount();
  },
  
  updateUnreadCount() {
    const unreadCount = wx.getStorageSync('globalUnreadCount') || 0;
    this.setData({
      hasUnread: unreadCount > 0,
      totalUnreadCount: unreadCount
    });
    this.checkPendingStatusSync();
  },

  checkPendingStatusSync() {
    try {
      const pending = wx.getStorageSync('pendingMessageStatusSync') || [];
      this.setData({
        hasPendingStatusSync: Array.isArray(pending) && pending.length > 0
      });
    } catch (e) {
      this.setData({
        hasPendingStatusSync: false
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
    }
  },

  loadMessageList() {
    const currentUser = wx.getStorageSync('currentUser');
    if (!currentUser || !currentUser.id) {
      this.setData({ 
        messageList: [],
        demandMessageList: [],
        goodsMessageList: []
      });
      return;
    }
    
    const app = getApp();
    const messages = wx.getStorageSync('messages') || {};
    const readStatus = wx.getStorageSync('messageReadStatus') || {};
    
    const demandChats = {};
    const goodsChats = {};
    
    const demands = wx.getStorageSync('demands') || [];
    const goods = wx.getStorageSync('goods') || [];
    
    Object.keys(messages).forEach(chatId => {
      const chatMessages = messages[chatId];
      if (chatMessages && chatMessages.length > 0) {
        const parts = chatId.split('-');
        if (parts.length >= 3) {
          const userId1 = parts[0];
          const userId2 = parts[1];
          const targetId = parts.slice(2).join('-');
          
          let otherUserId = null;
          
          if (userId1 === currentUser.id) {
            otherUserId = userId2;
          } else if (userId2 === currentUser.id) {
            otherUserId = userId1;
          }
          
          if (!otherUserId) return;
          
          const users = wx.getStorageSync('users') || [];
          const otherUser = users.find(u => u.id === otherUserId);
          if (!otherUser) return;
          
          const lastMessage = chatMessages[chatMessages.length - 1];
          const isUnread = readStatus[chatId] !== true;
          
          const chatInfo = {
            id: chatId,
            chatKey: otherUserId,
            targetId: targetId,
            otherUserId: otherUserId,
            name: otherUser.nickname,
            avatar: otherUser.avatar,
            lastMessage: lastMessage,
            lastTime: lastMessage?.time ? new Date(lastMessage.time).getTime() : 0,
            isUnread: isUnread,
            isDemand: false,
            sourceTitle: ''
          };
          
          const demand = demands.find(d => d.id === targetId);
          if (demand) {
            chatInfo.isDemand = true;
            chatInfo.sourceTitle = demand.title || '需求帖';
            
            if (!demandChats[otherUserId]) {
              demandChats[otherUserId] = chatInfo;
            } else if (chatInfo.lastTime > demandChats[otherUserId].lastTime) {
              demandChats[otherUserId] = chatInfo;
            }
          } else {
            const good = goods.find(g => g.id === targetId);
            if (good) {
              chatInfo.sourceTitle = good.title || '商品';
            } else {
              chatInfo.sourceTitle = '商品/需求';
            }
            
            if (!goodsChats[otherUserId]) {
              goodsChats[otherUserId] = chatInfo;
            } else if (chatInfo.lastTime > goodsChats[otherUserId].lastTime) {
              goodsChats[otherUserId] = chatInfo;
            }
          }
        }
      }
    });
    
    const demandMessageList = Object.values(demandChats).sort((a, b) => b.lastTime - a.lastTime);
    const goodsMessageList = Object.values(goodsChats).sort((a, b) => b.lastTime - a.lastTime);
    
    const totalUnreadCount = demandMessageList.filter(m => m.isUnread).length + goodsMessageList.filter(m => m.isUnread).length;
    const hasUnread = totalUnreadCount > 0;
    
    this.setData({ 
      messageList: [...demandMessageList, ...goodsMessageList],
      demandMessageList: demandMessageList,
      goodsMessageList: goodsMessageList,
      hasUnread: hasUnread,
      totalUnreadCount: totalUnreadCount
    });
    
    wx.setStorageSync('globalUnreadCount', totalUnreadCount);
    
    if (app.isCloudReady()) {
      this.loadCloudMessages(currentUser.id);
    }
  },
  
  async loadCloudMessages(currentUserId) {
  },

  navigateToChat(e) {
    const chatId = e.currentTarget.dataset.chatid;
    const targetId = e.currentTarget.dataset.targetid || '';
    const isDemand = e.currentTarget.dataset.isdemand || false;
    
    const currentUser = wx.getStorageSync('currentUser');
    const otherUserId = e.currentTarget.dataset.otheruserid;
    
    const users = wx.getStorageSync('users') || [];
    const otherUser = users.find(u => u.id === otherUserId);
    
    wx.showLoading({
      title: '打开中...'
    });

    const readStatus = wx.getStorageSync('messageReadStatus') || {};
    const wasUnread = readStatus[chatId] !== true;
    
    readStatus[chatId] = true;
    wx.setStorageSync('messageReadStatus', readStatus);
    
    if (wasUnread) {
      const globalUnreadCount = wx.getStorageSync('globalUnreadCount') || 0;
      wx.setStorageSync('globalUnreadCount', Math.max(0, globalUnreadCount - 1));
    }

    // 本地状态更新后，记录到待同步队列
    if (currentUser && currentUser.id) {
      const app = getApp();
      if (app && app.recordMessageStatusChange) {
        app.recordMessageStatusChange({
          messageId: chatId,
          userId: currentUser.id,
          status: 'read'
        });
      }
    }
    
    this.loadMessageList();
    this.updateUnreadCount();
    
    if (otherUser) {
      wx.navigateTo({
        url: `/pages/chat/chat?goodsId=${targetId}&sellerId=${otherUserId}&sellerName=${otherUser.nickname}`
      });
    }

    setTimeout(() => {
      wx.hideLoading();
    }, 300);
  },

  handleMarkAllRead() {
    const app = getApp();
    const currentUser = wx.getStorageSync('currentUser');
    const { totalUnreadCount } = this.data;

    if (totalUnreadCount <= 0) {
      wx.showToast({
        title: '暂无未读消息',
        icon: 'none'
      });
      return;
    }

    wx.showModal({
      title: '全部标为已读',
      content: '确定要将所有未读消息标记为已读吗？',
      success: (res) => {
        if (!res.confirm) return;

        wx.showLoading({
          title: '处理中...'
        });

        try {
          const messages = wx.getStorageSync('messages') || {};
          const readStatus = wx.getStorageSync('messageReadStatus') || {};
          const chatIds = Object.keys(messages || {});

          chatIds.forEach(chatId => {
            if (readStatus[chatId] !== true) {
              readStatus[chatId] = true;

              if (currentUser && currentUser.id && app && app.recordMessageStatusChange) {
                app.recordMessageStatusChange({
                  messageId: chatId,
                  userId: currentUser.id,
                  status: 'read'
                });
              }
            }
          });

          wx.setStorageSync('messageReadStatus', readStatus);
          wx.setStorageSync('globalUnreadCount', 0);

          this.loadMessageList();
          this.updateUnreadCount();

          wx.hideLoading();
          wx.showToast({
            title: '已全部标为已读',
            icon: 'success',
            duration: 2000
          });
        } catch (error) {
          wx.hideLoading();
          wx.showToast({
            title: '操作失败，请重试',
            icon: 'none'
          });
        }
      }
    });
  },

  handleRetrySync() {
    const app = getApp();
    if (app && app.syncPendingMessageStatus) {
      wx.showLoading({
        title: '同步中...'
      });
      app.syncPendingMessageStatus()
        .then(() => {
          wx.hideLoading();
          this.checkPendingStatusSync();
          wx.showToast({
            title: '同步完成',
            icon: 'success'
          });
        })
        .catch(() => {
          wx.hideLoading();
          wx.showToast({
            title: '同步失败，请稍后重试',
            icon: 'none'
          });
        });
    }
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    const days = Math.floor(diff / (24 * 60 * 60 * 1000));
    
    if (days === 0) {
      const hours = date.getHours().toString().padStart(2, '0');
      const minutes = date.getMinutes().toString().padStart(2, '0');
      return `${hours}:${minutes}`;
    } else if (days === 1) {
      return '昨天';
    } else if (days < 7) {
      return `${days}天前`;
    } else {
      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const day = date.getDate();
      return `${year}-${month}-${day}`;
    }
  }
});