Page({
  data: {
    messages: [],
    inputValue: '',
    lastMessageId: '',
    goodsId: '',
    sellerId: '',
    sellerName: '',
    currentUser: {},
    isSending: false
  },

  onLoad(options) {
    const { goodsId, sellerId, sellerName } = options;
    this.setData({
      goodsId,
      sellerId,
      sellerName,
      currentUser: wx.getStorageSync('currentUser') || {}
    });
    
    wx.setNavigationBarTitle({
      title: sellerName
    });
    
    this.loadMessages();
  },
  
  onShow() {
    this.updateUnreadBadge();
  },
  
  updateUnreadBadge() {
    const pages = getCurrentPages();
    pages.forEach(page => {
      if (page.route === 'pages/my/my' || page.route === 'pages/messages/messages') {
        if (page.updateUnreadCount) {
          page.updateUnreadCount();
        }
      }
    });
  },

  loadMessages() {
    const app = getApp();
    const { goodsId, sellerId, currentUser } = this.data;
    if (!currentUser.id) return;
    
    const messages = wx.getStorageSync('messages') || {};
    const chatId = this.getChatId(currentUser.id, sellerId, goodsId);
    let chatMessages = messages[chatId] || [];
    
    const readStatus = wx.getStorageSync('messageReadStatus') || {};
    if (!readStatus[chatId]) {
      readStatus[chatId] = true;
      wx.setStorageSync('messageReadStatus', readStatus);
      
      const globalUnreadCount = wx.getStorageSync('globalUnreadCount') || 0;
      wx.setStorageSync('globalUnreadCount', Math.max(0, globalUnreadCount - 1));

      if (app && app.recordMessageStatusChange) {
        app.recordMessageStatusChange({
          messageId: chatId,
          userId: currentUser.id,
          status: 'read'
        });
      }
    }
    
    chatMessages = chatMessages.map(msg => ({
      ...msg,
      isMine: msg.senderId === currentUser.id
    }));
    
    this.setData({
      messages: chatMessages,
      lastMessageId: chatMessages.length > 0 ? `message-${chatMessages.length - 1}` : ''
    });
    
    if (app.isCloudReady()) {
      wx.cloud.callFunction({
        name: 'cleanupUserData',
        data: { action: 'get_messages_for_chat', chatId: chatId }
      }).then(res => {
        const cloudMessages = (res.result && res.result.success) ? res.result.data : [];
        if (cloudMessages && cloudMessages.length > 0) {
          const mergedMessages = [...chatMessages];
          cloudMessages.forEach(cloudMsg => {
            const exists = mergedMessages.some(m =>
              m.content === cloudMsg.content && m.time === cloudMsg.time
            );
            if (!exists) {
              mergedMessages.push({
                ...cloudMsg,
                isMine: cloudMsg.senderId === currentUser.id
              });
            }
          });

          mergedMessages.sort((a, b) => new Date(a.time) - new Date(b.time));

          messages[chatId] = mergedMessages;
          wx.setStorageSync('messages', messages);

          this.setData({
            messages: mergedMessages,
            lastMessageId: mergedMessages.length > 0 ? `message-${mergedMessages.length - 1}` : ''
          });
        }
      }).catch(err => {
        console.error('加载消息失败:', err);
      });
    }
  },

  getChatId(userId1, userId2, goodsId) {
    // 生成唯一的聊天ID
    const ids = [userId1, userId2].sort();
    return `${ids[0]}-${ids[1]}-${goodsId}`;
  },

  handleInput(e) {
    this.setData({
      inputValue: e.detail.value
    });
  },

  handleSend() {
    if (this.data.isSending) {
      return;
    }
    
    const { inputValue, goodsId, sellerId, currentUser, messages } = this.data;
    
    if (!inputValue || !inputValue.trim()) {
      wx.showToast({
        title: '消息内容不能为空',
        icon: 'none'
      });
      return;
    }
    
    if (!currentUser.id) {
      wx.showToast({
        title: '请先登录',
        icon: 'none'
      });
      return;
    }
    
    this.setData({
      isSending: true
    });
    
    const newMessage = {
      content: inputValue.trim(),
      time: new Date(Date.now() + 28800000).toISOString().replace('Z', '+08:00'),
      isMine: true,
      avatar: currentUser.avatar,
      senderName: currentUser.nickname,
      senderId: currentUser.id
    };
    
    const updatedMessages = [...messages, newMessage];
    this.setData({
      messages: updatedMessages,
      inputValue: '',
      lastMessageId: `message-${updatedMessages.length - 1}`
    });
    
    this.saveMessageToStorage(newMessage);
    
    this.setData({
      isSending: false
    });
  },

  saveMessageToStorage(message) {
    const app = getApp();
    const { goodsId, sellerId, currentUser, sellerName } = this.data;
    if (!currentUser.id) return;
    
    try {
      const messages = wx.getStorageSync('messages') || {};
      const chatId = this.getChatId(currentUser.id, sellerId, goodsId);
      const chatMessages = messages[chatId] || [];
      
      const exists = chatMessages.some(msg => 
        msg.content === message.content && 
        msg.time === message.time && 
        msg.isMine === message.isMine
      );
      
      if (!exists) {
        chatMessages.push(message);

        // 本地每个聊天最多保留 200 条，防止 localStorage 过大
        const MAX_LOCAL = 200;
        messages[chatId] = chatMessages.length > MAX_LOCAL
          ? chatMessages.slice(-MAX_LOCAL)
          : chatMessages;

        wx.setStorageSync('messages', messages);
        
        const readStatus = wx.getStorageSync('messageReadStatus') || {};
        if (!readStatus[chatId]) {
          const unreadCount = wx.getStorageSync('globalUnreadCount') || 0;
          wx.setStorageSync('globalUnreadCount', unreadCount + 1);
          
          const pages = getCurrentPages();
          pages.forEach(page => {
            if (page.route === 'pages/my/my' || page.route === 'pages/messages/messages') {
              if (page.updateUnreadCount) {
                page.updateUnreadCount();
              }
            }
          });
        }
        
        if (app.isCloudReady()) {
          app.uploadToCloud('messages', {
            chatId: chatId,
            senderId: currentUser.id,
            receiverId: sellerId,
            senderName: currentUser.nickname,
            receiverName: sellerName,
            content: message.content,
            time: message.time,
            avatar: message.avatar,
            goodsId: goodsId
          });
        }
      }
    } catch (error) {
      console.error('保存消息失败:', error);
    }
  },

  formatTime(timestamp) {
    const date = new Date(timestamp);
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  }
});