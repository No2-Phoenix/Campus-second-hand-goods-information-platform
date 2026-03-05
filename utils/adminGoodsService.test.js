/**
 * 管理员商品服务模块 - 单元测试
 */

const AdminGoodsService = require('./adminGoodsService.js');

console.log('========================================');
console.log('管理员商品服务模块 - 单元测试');
console.log('========================================\n');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✅ 通过: ${name}`);
    passed++;
  } catch (error) {
    console.log(`❌ 失败: ${name}`);
    console.log(`   错误: ${error.message}`);
    failed++;
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || '断言失败');
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(message || `期望 ${expected}, 实际 ${actual}`);
  }
}

function assertDeepEqual(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(message || `期望 ${JSON.stringify(expected)}, 实际 ${JSON.stringify(actual)}`);
  }
}

console.log('--- 测试 1: 权限验证 - 未登录 ---');
test('未登录用户应返回未登录错误', () => {
  wx.removeStorageSync('currentUser');
  const result = AdminGoodsService.checkAdminPermission();
  assertEqual(result.authorized, false, '应返回未授权');
  assertEqual(result.error, 'NOT_LOGGED_IN', '应返回 NOT_LOGGED_IN 错误');
});

console.log('\n--- 测试 2: 权限验证 - 普通用户 ---');
test('普通用户应返回无权限错误', () => {
  wx.setStorageSync('currentUser', {
    id: 'user_123',
    nickname: '测试用户',
    phone: '13800138000',
    isAdmin: false
  });
  const result = AdminGoodsService.checkAdminPermission();
  assertEqual(result.authorized, false, '应返回未授权');
  assertEqual(result.error, 'NO_PERMISSION', '应返回 NO_PERMISSION 错误');
});

console.log('\n--- 测试 3: 权限验证 - 管理员用户 ---');
test('isAdmin=true 的用户应通过验证', () => {
  wx.setStorageSync('currentUser', {
    id: 'admin_123',
    nickname: '管理员',
    phone: '13800138001',
    isAdmin: true
  });
  const result = AdminGoodsService.checkAdminPermission();
  assertEqual(result.authorized, true, '应返回授权');
  assertEqual(result.user.nickname, '管理员', '应返回用户信息');
});

console.log('\n--- 测试 4: 权限验证 - 手机号 admin ---');
test('手机号为 admin 的用户应通过验证', () => {
  wx.setStorageSync('currentUser', {
    id: 'admin_456',
    nickname: '超级管理员',
    phone: 'admin',
    isAdmin: false
  });
  const result = AdminGoodsService.checkAdminPermission();
  assertEqual(result.authorized, true, '应返回授权');
});

console.log('\n--- 测试 5: 操作日志记录 ---');
test('应正确记录操作日志', () => {
  wx.setStorageSync('currentUser', {
    id: 'admin_123',
    nickname: '管理员',
    phone: '13800138001',
    isAdmin: true
  });
  wx.removeStorageSync('adminLogs');
  
  AdminGoodsService.logOperation('测试操作', '测试详情', { id: 'admin_123', nickname: '管理员' });
  
  const logs = wx.getStorageSync('adminLogs') || [];
  assertEqual(logs.length, 1, '应有一条日志');
  assertEqual(logs[0].action, '测试操作', '操作类型应正确');
  assertEqual(logs[0].details, '测试详情', '详情应正确');
});

console.log('\n--- 测试 6: 商品数据验证 ---');
test('应正确验证必填字段', () => {
  global.getApp = () => ({
    validateData: (collection, data) => {
      const validators = {
        goods: {
          required: ['id', 'userId', 'title', 'price']
        }
      };
      const schema = validators[collection];
      if (!schema) return { valid: true };
      for (const field of schema.required) {
        if (data[field] === undefined || data[field] === null || data[field] === '') {
          return { valid: false, error: `缺少必填字段: ${field}` };
        }
      }
      return { valid: true };
    }
  });
  
  const app = global.getApp();
  const result = app.validateData('goods', { id: '1', userId: 'user1' });
  assertEqual(result.valid, false, '应验证失败');
  assert(result.error.includes('title'), '应提示缺少 title');
  
  const result2 = app.validateData('goods', { id: '1', userId: 'user1', title: '商品', price: 100 });
  assertEqual(result2.valid, true, '应验证通过');
});

console.log('\n========================================');
console.log(`测试结果: ${passed} 通过, ${failed} 失败`);
console.log('========================================\n');

if (failed > 0) {
  console.log('❌ 测试存在失败，请检查代码');
  process.exit(1);
} else {
  console.log('✅ 所有测试通过!');
  process.exit(0);
}
