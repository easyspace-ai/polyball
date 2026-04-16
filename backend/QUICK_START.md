# Polyball 快速启动指南

## 当前状态

### 已完成

1. ✅ **后端账号模型** (`backend/models/account.go`)
   - Account 结构体定义
   - AES-GCM 加密存储私钥
   - GORM 自动迁移

2. ✅ **后端账号接口** (`backend/api/account.go`)
   - POST /api/account - 创建账号
   - GET /api/account - 获取账号列表
   - GET /api/account/:id/credentials - 获取 API Credentials

3. ⚠️ **CLOB 客户端** (`backend/polymarket/clob_client.go`)
   - 基础框架已创建
   - CreateApiKey 和 SignOrder 需要完善实现

### 需要完成

1. **修复编译错误**
   - 检查并修复所有导入问题
   - 确保 go.mod 依赖正确

2. **完善 CLOB 客户端**
   - 实现完整的 EIP-712 签名
   - 测试 API Key 获取

3. **自动交易引擎**
   - 整合 CLOB 客户端
   - 实现自动开仓/平仓逻辑

4. **前端账号管理**
   - 创建账户管理 UI
   - 集成 useAccount hook

## 快速启动步骤

### 1. 安装依赖

```bash
cd backend
go mod tidy

cd ../frontend
npm install
```

### 2. 编译后端

```bash
cd backend
go build ./...
```

### 3. 启动后端

```bash
cd backend
go run main.go
```

后端将在 `http://localhost:6666` 启动

### 4. 启动前端

```bash
cd frontend
npm run dev
```

前端将在 `http://localhost:5173` 启动

## API 测试

### 创建账号

```bash
curl -X POST http://localhost:6666/api/account \
  -H "Content-Type: application/json" \
  -d '{
    "name": "测试账号",
    "privateKey": "0x...（64位十六进制）",
    "proxyAddress": "0x..."
  }'
```

### 获取账号列表

```bash
curl http://localhost:6666/api/account
```

### 获取 API Credentials

```bash
curl http://localhost:6666/api/account/1/credentials
```

## 注意事项

1. **私钥安全**：私钥在数据库中使用 AES-GCM 加密存储，加密密钥默认基于机器信息生成。生产环境应设置 `ACCOUNT_ENCRYPTION_KEY` 环境变量。

2. **API Key 获取**：创建账号后，后端会自动异步调用 Polymarket API 获取 API Key。这个过程可能需要几秒钟。

3. **代理配置**：如果需要通过代理访问 Polymarket，在 `backend/.env` 中设置 `HTTP_PROXY_URL`。

## 问题排查

### 编译错误

如果遇到编译错误，尝试：
```bash
cd backend
go clean -cache
go mod tidy
go build ./...
```

### 运行时错误

检查日志输出，常见问题：
- 数据库权限问题：确保 `data/` 目录可写
- 端口占用：确保 6666 端口未被占用
- 代理问题：检查 `.env` 中的代理配置

## 下一步

1. 完成 CLOB 客户端的 EIP-712 签名实现
2. 实现自动交易引擎
3. 创建前端账号管理 UI
4. 编写测试用例
5. 部署到生产环境
