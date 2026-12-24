# @cqut-openproject/cas-sdk

<div align="center">
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-7+-3178c6.svg?style=flat" alt="TypeScript 7 及以上"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-22.24.0%20%2F%2024.24.0-green.svg?style=flat" alt="Node.js 22 和 24 的最低版本分别为 22.24.0 和 24.24.0"></a>
  <a href="https://pnpm.io/"><img src="https://img.shields.io/badge/pnpm-10+-orange.svg?style=flat" alt="pnpm 10 及以上"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat" alt="MIT 许可证"></a>
</div>

零运行时依赖的重庆理工大学统一身份认证（UIS / CAS）TypeScript 与 JavaScript 客户端 SDK。

> [!CAUTION]
> 登录时会向 UIS 发送学校账号与密码。SDK 不持久化凭据，请勿将账号、密码、Cookie 或 Ticket 写入日志。

## 选择入口

SDK 提供三个导出入口，均包含 ESM、CommonJS 与 TypeScript 类型声明。

| 入口                                 | 用途                                          | 已验证运行时                          |
| ------------------------------------ | --------------------------------------------- | ------------------------------------- |
| `@cqut-openproject/cas-sdk`          | 完整登录流程、Ticket 获取与验证、分步会话 API | Node.js 22 / 24（Edge 与 Bun 待验证） |
| `@cqut-openproject/cas-sdk/identity` | 在后端校验账号密码，返回最小化身份与限流结果  | Node.js 22 / 24（服务端）             |
| `@cqut-openproject/cas-sdk/crypto`   | 独立 RSA PKCS#1 v1.5 密码加密                 | Node.js 22 / 24、现代浏览器           |

核心约束：

- **零运行时依赖**：基于原生 `BigInt` 实现密码加密，内置 CAS XML 解析器。
- **响应边界**：JSON 与 XML 响应流读取上限为 64 KiB；XML 解析拒绝 DTD 与自定义实体，并严格校验 CAS 结构。
- **重试策略**：仅初始化 GET（`fetchLoginPage`）会在网络错误或 5xx 响应时重试一次；凭据提交与票据操作不会重试。
- **会话隔离**：`CasClient` 只保存配置，每次登录创建独立 Cookie 容器。

## 安装

使用 Node.js 22 或 24 的项目需分别升级到至少 22.24.0 或 24.24.0。当前源码和后续构建产物采用这一要求，已发布的版本标签保留原有要求。

### 从 GitHub 安装

GitHub Actions 会将构建产物发布到 `release` 分支，并为每个版本创建不可变的 `vX.Y.Z` 产物标签。

```bash
# 安装 release 分支的最新构建
pnpm add github:CQUT-OpenProject/CAS-SDK#release

# 或锁定具体版本
pnpm add github:CQUT-OpenProject/CAS-SDK#v2.1.0

# 使用 npm 安装
npm install github:CQUT-OpenProject/CAS-SDK#release
```

### 从 GitHub Packages 安装

在项目 `.npmrc` 或用户级 `~/.npmrc` 中添加源配置：

```ini
@cqut-openproject:registry=https://npm.pkg.github.com
```

然后安装依赖：

```bash
pnpm add @cqut-openproject/cas-sdk
# 或
npm install @cqut-openproject/cas-sdk
```

## 快速开始

### 登录并获取 Ticket

```ts
import { createCasClient } from "@cqut-openproject/cas-sdk";

const client = createCasClient();

using result = await client.login({
  account: "<student-id>",
  password: "<password>",
  serviceUrl: "https://service.example.com/callback",
});

// 将 result.ticket 交给目标服务兑换，避免输出到日志。
```

- 默认返回 `CasTicketResult`（`kind: "ticket"`），包含 `ticket`。
- 传入 `validate: true` 时返回 `CasValidatedResult`（`kind: "validated"`），可从 `result.validation.user` 读取身份；此时不包含已兑换的 `ticket`。
- 登录结果持有独立 Cookie 会话。请使用 `using` 或在 `finally` 中调用 `result.dispose()`；无需释放 `client`。`dispose()` 仅清理本地引用，不保证远端登出或内存安全擦除。
- 单次登录默认超时 30 秒，可通过 `timeoutMs` 或 `signal` 调整。

### 使用 Result 模式安全登录

需要以返回值而非异常接收已知 `CasError` 时，使用 `safeLogin`：

```ts
import { createCasClient, isCasErrorOfKind } from "@cqut-openproject/cas-sdk";

const client = createCasClient();

const result = await client.safeLogin({
  account: "<student-id>",
  password: "<password>",
  serviceUrl: "https://service.example.com/callback",
});

if (result.ok) {
  using session = result.data;
  // 使用 session.ticket；离开作用域时清理本地会话。
} else if (isCasErrorOfKind(result.error, "AUTH_FAILED")) {
  console.error("账号或密码错误");
} else {
  console.error("登录失败:", result.error.message);
}
```

`safeLogin` 仅将 `CasError` 转换为 `{ ok: false, error }`；未知程序异常仍会抛出。

### 常用选项与分步 API

`CasClient` 支持配置 `uisBaseUrl`（默认 `https://uis.cqut.edu.cn`）、`applicationCode`（默认 `officeHallApplicationCode`）、`fetcher`、`cookieJarFactory`、`publicKey` 和 `defaultHeaders`。定制 Cookie 存储时，请确保 `cookieJarFactory` 每次调用都返回独立实例。

`login` 与 `safeLogin` 还支持 `verifyCode`、`universityId`（默认 `"100005"`）和 `loginType`（默认 `"login"`）。

如需自行编排步骤，可依次调用 `fetchLoginPage`、`doLogin`、`acquireServiceTicket` 和 `validateServiceTicket`。分步方法要求调用方传入 `{ cookieJar }` 并自行负责清理。

## 在后端验证身份

如果只需要在后端用学号和密码确认用户身份、不部署完整认证服务，使用 `@cqut-openproject/cas-sdk/identity`。它在 `login({ validate: true })` 的基础上补充了：

- 账号规范化（去除首尾空格并转为小写）与长度检查（账号上限 128，密码上限 256）
- CAS 返回用户与登录账号的一致性核对
- 统一错误分类与默认中文提示
- 发起请求前的账号与来源限流
- 验证结束后自动释放会话
- 最小化身份字段（不返回姓名或内部令牌）

会话签发由上层认证框架负责。

```ts
import {
  createCampusVerifier,
  describeCampusVerifyError,
} from "@cqut-openproject/cas-sdk/identity";

const verifier = createCampusVerifier({
  // 可选：无需数据库即可派生稳定的假名 sub；secret 至少 32 字节
  subject: {
    secret: process.env.CAMPUS_SUBJECT_SECRET!,
    namespace: "my-app",
  },
});

const result = await verifier.verify({
  account,
  password,
  clientKey: request.ip,
});

if (result.ok) {
  // result.data: { schoolUid, school: "cqut", studentStatus: "active", sub? }
} else {
  // result.error.code / result.error.retryable / result.error.retryAfterMs?
  showError(describeCampusVerifyError(result.error));
}
```

| `code`                 | 含义                           | 可重试 |
| ---------------------- | ------------------------------ | ------ |
| `invalid_input`        | 账号或密码为空，或超出长度限制 | 否     |
| `invalid_credentials`  | 账号或密码错误                 | 否     |
| `captcha_required`     | UIS 要求验证码                 | 否     |
| `identity_mismatch`    | CAS 返回的用户与登录账号不一致 | 否     |
| `rate_limited`         | 触发限流，附带 `retryAfterMs`  | 是     |
| `upstream_unavailable` | UIS 不可用、网络错误或超时     | 是     |
| `protocol_error`       | UIS 响应异常或 Ticket 校验失败 | 是     |
| `aborted`              | 调用方通过 `signal` 取消       | 否     |

使用前注意：

- **异常边界**：`verify()` 默认超时 20 秒，并将预期认证失败返回为 `{ ok: false }`。配置错误（`CONFIGURATION_ERROR`、`CRYPTO_ERROR`）、限流器异常与未知错误会直接抛出。
- **限流作用域**：默认 `MemoryRateLimiter` 每 15 分钟允许每个账号 5 次、每个 `clientKey` 20 次，验证成功后会重置对应账号计数。该实现仅在单进程内生效；多实例部署时请实现 `RateLimiter` 并接入共享存储。
- **身份字段与 `sub`**：`studentStatus: "active"` 仅表示 UIS 接受了该账号登录，不代表当前在籍状态。`sub` 由 `secret`、`namespace`（默认 `"default"`）和规范化 `schoolUid` 经 HMAC-SHA256 派生；更换 `secret` 或修改 `namespace` 会改变所有用户的 `sub`。`sub` 与 CQUT-Auth 的 Subject ID 不兼容，迁移时请按 `schoolUid` 映射。
- **凭据接触范围**：使用该入口时，业务后端会直接接触学校密码。如需多应用单点登录、统一授权或审计能力，请部署 [CQUT-Auth](https://github.com/CQUT-OpenProject/CQUT-Auth)。

## 独立加密

`@cqut-openproject/cas-sdk/crypto` 不依赖会话与网络模块，可在 Node.js 和现代浏览器中单独使用。

```ts
import { getSecretParam } from "@cqut-openproject/cas-sdk/crypto";

const secretParam = getSecretParam("MyPassword123");
```

## 自定义网络层

通过 `fetcher` 选项替换默认 HTTP 实现。自定义 `Fetcher` 必须满足以下契约：

- 每次只发送单跳请求，不自动跟随重定向（`redirect: "manual"`）。
- 响应 `signal` 取消信号。
- 保留每个独立的 `Set-Cookie` 响应头。
- 返回包含流式 `body`（`ReadableStream<Uint8Array> | null`）的响应对象。

### Undici（强制 IPv4）

```ts
import { CasClient } from "@cqut-openproject/cas-sdk";
import { Agent, fetch as undiciFetch } from "undici";
import dns from "node:dns";

const ipv4Dispatcher = new Agent({
  connect: {
    lookup: (hostname, _options, callback) => {
      dns.lookup(hostname, { family: 4, all: false }, callback);
    },
  },
});

const client = new CasClient({
  fetcher: async (req) =>
    undiciFetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      redirect: req.redirect,
      signal: req.signal,
      dispatcher: ipv4Dispatcher,
    }),
});
```

### Axios

```ts
import { CasClient } from "@cqut-openproject/cas-sdk";
import axios from "axios";
import { Readable } from "node:stream";

const client = new CasClient({
  fetcher: async (req) => {
    const res = await axios.request({
      url: req.url,
      method: req.method,
      headers: req.headers,
      data: req.body,
      signal: req.signal,
      maxRedirects: 0,
      validateStatus: () => true,
      responseType: "stream",
    });

    return {
      status: res.status,
      headers: res.headers as Record<string, string | string[] | undefined>,
      url: req.url,
      body: Readable.toWeb(res.data) as ReadableStream<Uint8Array>,
    };
  },
});
```

## 错误处理

所有已知错误均为 `CasError` 实例，可通过 `error.kind` 或 `isCasErrorOfKind` 区分类型。

```ts
import { createCasClient, isCasErrorOfKind } from "@cqut-openproject/cas-sdk";

const client = createCasClient();

try {
  using result = await client.login({
    account: "<student-id>",
    password: "<password>",
    serviceUrl: "https://service.example.com/callback",
  });
  // 使用 result.ticket
} catch (error) {
  if (isCasErrorOfKind(error, "AUTH_FAILED")) {
    console.error("账号或密码错误");
  } else if (isCasErrorOfKind(error, "CAPTCHA_REQUIRED")) {
    console.error("UIS 要求验证码");
  } else if (isCasErrorOfKind(error, "TIMEOUT")) {
    console.error("认证超时");
  } else {
    throw error;
  }
}
```

| `kind`                | 含义                                          |
| --------------------- | --------------------------------------------- |
| `AUTH_FAILED`         | 账号或密码被 UIS 拒绝                         |
| `CAPTCHA_REQUIRED`    | UIS 要求完成验证码校验                        |
| `VALIDATION_FAILED`   | Ticket 校验未通过或响应不符合预期             |
| `NETWORK_ERROR`       | 网络连接失败或响应流读取失败                  |
| `TIMEOUT`             | 超出 `timeoutMs` 限制                         |
| `ABORTED`             | 调用方通过 `signal` 取消                      |
| `UPSTREAM_ERROR`      | UIS 返回 5xx 服务端错误                       |
| `PROTOCOL_ERROR`      | 重定向、响应状态码、JSON 或响应体超出约定     |
| `CONFIGURATION_ERROR` | URL、超时、限流、`subject` 或运行环境配置无效 |
| `CRYPTO_ERROR`        | RSA 公钥或加密输入无效                        |

## 参与开发

仓库使用 [Vite+](https://viteplus.dev) 统一管理 Node.js、pnpm、检查、测试与构建工具链。`.node-version` 固定开发使用的 Node.js 版本；`engines.node` 声明下游运行时支持范围。

```bash
vp env current        # 查看当前解析的 Node.js 与 pnpm 版本
vp env install        # 安装 .node-version 与 packageManager 声明的环境
vp install            # 按锁文件安装依赖
vp check              # 运行 Oxfmt、Oxlint 与 TypeScript 检查
vp test               # 运行全部 Vitest 测试
vp run build          # 构建 ESM、CommonJS 与类型声明
vp run check:package  # 验证打包产物与分支/标签消费方式
```

常用补充命令：

- 运行单个测试文件：`vp test src/crypto/crypto.test.ts`
- 提交前完整验证：`vp run verify`（依次执行 `vp check`、`vp test`、`vp run build` 与 `vp run check:package`）
- 启用仓库 staged 检查：`vp hooks enable`

构建输出位于 `dist/`，请勿提交到源码分支。开发和发布构建使用 Node.js 24.24.0，CI 分别验证 22.24.0 和 24.24.0。

## 许可证

基于 [MIT](./LICENSE) 协议开源。
