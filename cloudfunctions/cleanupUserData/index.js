exports.main = async (event, context) => {
  const cloud = require('wx-server-sdk');
  cloud.init({
    env: cloud.DYNAMIC_CURRENT_ENV
  });

  const db = cloud.database();
  const _ = db.command;

  const { targetUserId, action } = event;

  if (action === 'admin_delete_goods') {
    const { goodsDbId, goodsId } = event;
    try {
      if (goodsDbId) {
        await db.collection('goods').doc(goodsDbId).remove();
      } else if (goodsId) {
        await db.collection('goods').where({ id: goodsId }).remove();
      } else {
        return { success: false, error: '缺少商品ID参数' };
      }
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'admin_delete_demand') {
    const { demandDbId, demandId } = event;
    try {
      if (demandDbId) {
        await db.collection('demands').doc(demandDbId).remove();
      } else if (demandId) {
        await db.collection('demands').where({ id: demandId }).remove();
      } else {
        return { success: false, error: '缺少需求ID参数' };
      }
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'get_messages_for_chat') {
    const { chatId } = event;
    try {
      if (!chatId) return { success: false, error: '缺少chatId' };
      const result = await db.collection('messages').where({ chatId }).orderBy('time', 'asc').get();
      return { success: true, data: result.data };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'get_received_messages') {
    const { userId } = event;
    try {
      if (!userId) return { success: false, error: '缺少userId' };
      const result = await db.collection('messages').where({ receiverId: userId }).orderBy('time', 'asc').get();
      return { success: true, data: result.data };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'update_user_ban_status') {
    const { userId, banFields } = event;
    try {
      if (!userId || !banFields) {
        return { success: false, error: '缺少必要参数' };
      }
      await db.collection('users').where({ id: userId }).update({ data: banFields });
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'delete_collection') {
    const { userId, goodsId } = event;
    try {
      if (!userId || !goodsId) {
        return { success: false, error: '缺少必要参数' };
      }
      await db.collection('collections').where({ userId: userId, goodsId: goodsId }).remove();
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'delete_user_data') {
    const { userId } = event;
    try {
      if (!userId) {
        return { success: false, error: '缺少userId' };
      }

      const wxContext = cloud.getWXContext();
      const callerOpenid = wxContext ? wxContext.OPENID : null;

      // 辅助：先 get 再逐条 doc.remove，绕过「仅创建者可读写」权限限制
      const removeByQuery = async (collectionName, query) => {
        const res = await db.collection(collectionName).where(query).get().catch(() => ({ data: [] }));
        for (const item of res.data) {
          await db.collection(collectionName).doc(item._id).remove().catch(() => {});
        }
      };

      await db.collection('goods').where({ userId: userId }).remove();
      await db.collection('demands').where({ userId: userId }).remove();

      // collections: 仅创建者可读写，逐条删除
      await removeByQuery('collections', { userId: userId });

      // 先按自定义 id 字段删除
      await db.collection('users').where({ id: userId }).remove();

      // 再按 _openid 删除，防止 id 字段不匹配时记录残留
      if (callerOpenid) {
        await db.collection('users').where({ _openid: callerOpenid }).remove().catch(() => {});
      }

      // 删除该用户的备用码
      await db.collection('backcodes').where({ userId: userId }).remove().catch(() => {});

      // passwordResetRequests: 仅创建者可读写，逐条删除
      await removeByQuery('passwordResetRequests', { userId: userId });

      // feedbacks: 仅创建者可读写，逐条删除
      await removeByQuery('feedbacks', { userId: userId });

      // accountAppeals: 仅创建者可读写，逐条删除
      await removeByQuery('accountAppeals', { userId: userId });

      // messages：仅当聊天对方也已注销时才删除该会话，逐条删除
      const msgResult = await db.collection('messages')
        .where(_.or([{ senderId: userId }, { receiverId: userId }]))
        .get().catch(() => ({ data: [] }));
      if (msgResult.data && msgResult.data.length > 0) {
        const chatIds = [...new Set(msgResult.data.map(m => m.chatId).filter(Boolean))];
        for (const chatId of chatIds) {
          const chatMsgs = msgResult.data.filter(m => m.chatId === chatId);
          const firstMsg = chatMsgs[0];
          if (!firstMsg) continue;
          const otherUserId = firstMsg.senderId === userId ? firstMsg.receiverId : firstMsg.senderId;
          if (!otherUserId) continue;
          const otherExists = await db.collection('users')
            .where({ id: otherUserId })
            .count()
            .catch(() => ({ total: 1 }));
          if (otherExists.total === 0) {
            // 仅创建者可读写，逐条删除
            for (const msg of chatMsgs) {
              await db.collection('messages').doc(msg._id).remove().catch(() => {});
            }
          }
        }
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'verify_backcode') {
    const { userId, backcode } = event;
    try {
      if (!userId || !backcode) return { success: false, error: '缺少参数' };

      const result = await db.collection('backcodes')
        .where({ userId: userId, code: backcode })
        .limit(1)
        .get();

      if (!result.data || result.data.length === 0) {
        return { success: false, error: '备用码错误，请检查后重试' };
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'cleanup_expired_data') {
    // ISO 时间戳转换（与 app 存储格式保持一致，含 +08:00 偏移）
    const makeIso = (ms) => new Date(ms + 28800000).toISOString().replace('Z', '+08:00');
    const now = Date.now();
    const report = {};

    // 1. 删除 90 天前的聊天消息
    report.messages = await db.collection('messages')
      .where({ time: _.lt(makeIso(now - 90 * 24 * 60 * 60 * 1000)) })
      .remove().catch(e => ({ error: e.message }));

    // 2. 删除 30 天前已处理的密码重置请求
    report.passwordRequests = await db.collection('passwordResetRequests')
      .where({
        status: _.in(['approved', 'rejected']),
        processedAt: _.and(_.neq(null), _.lt(makeIso(now - 30 * 24 * 60 * 60 * 1000)))
      })
      .remove().catch(e => ({ error: e.message }));

    // 3. 删除 60 天前的反馈记录
    report.feedbacks = await db.collection('feedbacks')
      .where({ createdAt: _.lt(makeIso(now - 60 * 24 * 60 * 60 * 1000)) })
      .remove().catch(e => ({ error: e.message }));

    // 4. 删除 60 天前已售出的商品
    report.soldGoods = await db.collection('goods')
      .where({ status: 'sold', createdAt: _.lt(makeIso(now - 60 * 24 * 60 * 60 * 1000)) })
      .remove().catch(e => ({ error: e.message }));

    // 5. 删除 60 天前已关闭的需求帖
    report.closedDemands = await db.collection('demands')
      .where({ status: 'closed', createdAt: _.lt(makeIso(now - 60 * 24 * 60 * 60 * 1000)) })
      .remove().catch(e => ({ error: e.message }));

    return { success: true, report };
  }

  if (action === 'cleanup_deleted_users') {
    try {
      const deletedUsers = await db.collection('accountDeleteLogs').get();
      
      if (!deletedUsers.data || deletedUsers.data.length === 0) {
        return {
          success: true,
          message: '没有找到已注销用户记录',
          deletedCount: 0
        };
      }
      
      let totalGoodsDeleted = 0;
      let totalDemandsDeleted = 0;
      let totalCollectionsDeleted = 0;
      
      for (const log of deletedUsers.data) {
        const userId = log.userId;
        
        const goodsResult = await db.collection('goods').where({
          userId: userId
        }).remove();
        
        const demandsResult = await db.collection('demands').where({
          userId: userId
        }).remove();
        
        const collectionsResult = await db.collection('collections').where({
          userId: userId
        }).remove();
        
        totalGoodsDeleted += goodsResult.deleted || 0;
        totalDemandsDeleted += demandsResult.deleted || 0;
        totalCollectionsDeleted += collectionsResult.deleted || 0;
      }
      
      return {
        success: true,
        message: '清理完成',
        deletedGoodsCount: totalGoodsDeleted,
        deletedDemandsCount: totalDemandsDeleted,
        deletedCollectionsCount: totalCollectionsDeleted
      };
      
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  if (action === 'get_all_users') {
    try {
      // 服务端 SDK 绕过「仅创建者可读写」权限，读取所有用户记录
      const result = await db.collection('users').limit(1000).get();
      const users = (result.data || []).map(u => {
        // 不下发密码字段
        const { password, ...safe } = u;
        return safe;
      });
      return { success: true, data: users };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'get_users_count') {
    try {
      const result = await db.collection('users').count();
      return { success: true, total: result.total };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  if (action === 'cleanup_orphan_data') {
    try {
      const users = await db.collection('users').get();
      const userIds = users.data.map(u => u.id);
      
      const allGoods = await db.collection('goods').get();
      const orphanGoods = allGoods.data.filter(g => !userIds.includes(g.userId));
      
      let deletedGoodsCount = 0;
      for (const goods of orphanGoods) {
        await db.collection('goods').doc(goods._id).remove();
        deletedGoodsCount++;
      }
      
      const allDemands = await db.collection('demands').get();
      const orphanDemands = allDemands.data.filter(d => !userIds.includes(d.userId));
      
      let deletedDemandsCount = 0;
      for (const demand of orphanDemands) {
        await db.collection('demands').doc(demand._id).remove();
        deletedDemandsCount++;
      }
      
      return {
        success: true,
        message: '孤立数据清理完成',
        deletedGoodsCount: deletedGoodsCount,
        deletedDemandsCount: deletedDemandsCount,
        totalUsers: userIds.length
      };
      
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  return {
    success: false,
    error: '未知操作'
  };
};
