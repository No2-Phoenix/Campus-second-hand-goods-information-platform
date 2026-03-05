# 校园二手商品交易平台（微信小程序）

校园二手商品交易微信小程序，支持商品发布、即时聊天、用户管理等核心功能，采用微信云开发（CloudBase）作为后端。

---

## 技术栈

| 层次 | 技术 |
|------|------|
| 前端框架 | 微信原生小程序（WXML / WXSS / JS） |
| 后端 | 微信云开发（CloudBase） |
| 数据库 | 云数据库（NoSQL，文档型） |
| 文件存储 | 云存储（商品图片） |
| 云函数 | Node.js 18（wx-server-sdk） |
| 本地缓存 | `wx.getStorageSync` / `wx.setStorageSync` |

---

## 项目结构

```
campus-market/
├── app.js                        # 全局逻辑：云开发初始化、加密、云端同步队列
├── app.json                      # 页面路由与 tabBar 配置
├── project.config.json           # 微信开发者工具配置（AppID、云环境 ID）
│
├── pages/
│   ├── index/                    # 首页：商品列表、分类筛选、搜索
│   ├── goods-detail/             # 商品详情：图片轮播、联系卖家、收藏
│   ├── publish/                  # 发布商品：多图上传、分类选择、价格
│   ├── my-goods/                 # 我的发布：商品管理、标记已售
│   ├── my-collections/           # 我的收藏
│   ├── chat/                     # 即时聊天：消息气泡、图片发送
│   ├── messages/                 # 消息列表：会话汇总、未读角标
│   ├── my/                       # 个人中心：头像、功能入口
│   ├── login/                    # 登录：用户名 + 密码、防爆破锁定
│   ├── register/                 # 注册：用户名唯一性校验、备用码生成
│   ├── forgot-password/          # 找回密码：备用码验证 → 提交重置申请
│   ├── change-password/          # 修改密码
│   ├── appeal/                   # 封禁申诉
│   ├── feedback/                 # 意见反馈
│   ├── campus-auth/              # 校园认证
│   ├── admin-user/               # 管理员后台：用户管理、封禁、密码重置审批
│   ├── privacy-policy/           # 隐私政策
│   └── user-agreement/           # 用户协议
│
├── cloudfunctions/
│   ├── cleanupUserData/          # 核心云函数（见下方说明）
│   └── getOpenId/                # 获取用户 openid
│
└── utils/
    └── adminGoodsService.js      # 管理员商品操作服务（云端同步）
```

---

## 云函数说明

### `cleanupUserData`

所有需要绕过客户端权限限制的操作均通过此云函数完成（服务端 SDK 拥有管理员权限）。

| `action` 参数 | 功能 |
|---|---|
| `get_all_users` | 读取全量用户列表（绕过「仅创建者可读写」限制），自动过滤 `password` 字段 |
| `get_users_count` | 获取用户总数 |
| `verify_backcode` | 校验用户备用码（`userId` + `code`），用于找回密码流程 |
| `cleanup_expired_data` | 定期清理过期数据（每 24 小时触发一次） |
| `deleteUserData` | 管理员彻底删除用户及其所有关联数据 |

### `getOpenId`

获取当前用户的微信 openid，用于云端身份绑定。

---

## 核心功能

### 用户系统
- **注册**：用户名（2-20位）+ 密码（6位以上），注册时生成唯一备用码（Backup Code）
- **登录**：用户名 + 密码登录；5 次错误后锁定账户 10 分钟
- **找回密码**：输入用户名 + 备用码验证通过后提交重置申请，由管理员审批
- **密码加密**：自定义字符偏移加密（盐值 `campus_market_2024_secure_salt_<envId>`）

### 商品管理
- 发布商品：标题、价格、分类、描述、最多 9 张图片（云存储）
- 商品状态：在售 / 已售
- 分类筛选：数码、服装、书籍、生活用品、其他
- 搜索：实时关键词搜索

### 即时聊天
- 基于 `localStorage` 的会话存储，按 `chatId（buyerId_sellerId_goodsId）` 隔离
- 未读消息角标（tabBar 角标 + 页面内角标）
- 支持图片消息

### 管理员后台
- 用户封禁 / 解封，封禁理由记录
- 密码重置申请审批（重置为默认密码 `123456`）
- 封禁申诉处理
- 管理员操作日志
- 商品审核（管理员删除违规商品）

### 数据架构
本项目采用**本地优先（Local-first）+ 云端同步**的架构：
- 所有数据首先写入 `wx.Storage`（本地持久缓存），保证离线可用
- 同时异步上传至云数据库；上传失败则加入待同步队列，网络恢复后重试
- 用户密码仅存储在本地，不上传云端

---

## 数据库集合（Cloud DB Collections）

| 集合名 | 用途 |
|--------|------|
| `users` | 用户信息（不含密码） |
| `goods` | 商品信息 |
| `messages` | 聊天消息 |
| `backcodes` | 用户备用码（`{ userId, code }`） |
| `passwordResetRequests` | 密码重置申请 |
| `accountAppeals` | 封禁申诉 |
| `feedbacks` | 用户反馈 |
| `adminLogs` | 管理员操作日志 |
| `announcements` | 系统公告 |
| `collections` | 用户收藏 |
| `messageReadStatus` | 消息已读状态 |
| `accountDeleteLogs` | 账号删除日志 |

---

## 本地运行

### 环境要求
- [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)
- 微信小程序 AppID（[注册](https://mp.weixin.qq.com)）
- 开通微信云开发（CloudBase）

### 步骤

1. 克隆仓库：
   ```bash
   git clone https://github.com/<your-username>/campus-market.git
   ```

2. 在微信开发者工具中导入项目目录，填写自己的 AppID。

3. 修改 `app.js` 中的云环境 ID：
   ```js
   envId: 'your-cloud-env-id',
   ```

4. 在微信开发者工具「云开发」控制台完成以下操作：
   - 创建云环境
   - 部署云函数：右键 `cloudfunctions/cleanupUserData` → 「上传并部署：云端安装依赖」
   - 部署云函数：右键 `cloudfunctions/getOpenId` → 「上传并部署：云端安装依赖」
   - 在数据库中将 `users` 集合权限设置为「仅创建者可读写」（其他集合默认即可）

5. 点击「预览」或「真机调试」运行。

### 管理员登录

在登录页输入用户名 `admin`，密码 `wgy0625` 即可进入管理员后台。

---

## 隐私合规说明

本项目针对微信小程序（个人主体）的隐私审核要求做了以下处理：

- **不收集手机号**：注册与登录仅使用用户名 + 密码，不要求手机号
- **不发布 UGC 社交内容**：已移除「求购需求」模块（属于用户自行发布文字内容，被微信归为社交/笔记类目）

---

## License

MIT
