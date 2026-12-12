# ARCH-001 许愿式默认架构

> 由 `wish-default-v1` 生成；A1 可按 WISH 约束调整。
> 默认：模块化单体 + 浏览器原生 ESM + 本地存储 + 无后端。

## 1. 上下文

- 用户：单用户，手机网页；
- 外部系统：无；
- 数据：本地小数据；
- 约束：无登录、无云、无支付、无合规。

## 2. 模块图

```text
app (组装/路由)
 ├── modules/<feature-a>   public/
 ├── modules/<feature-b>   public/
 └── commons/              共享组件/工具/契约
```

- 一个“必须有”的能力 ≈ 一个模块；
- 模块内：`interface/application/domain/infrastructure/public/shared`；
- 模块之间只走 `public/index.js`；跨模块由 `app` 编排。

## 3. 依赖规则

- `app → modules → commons`；
- `modules` 不得反向依赖 `app`；
- `commons` 不依赖任何模块；
- 模块不导入其他模块内部文件；
- 循环依赖禁止。

## 4. 技术默认

| 项 | 默认 |
|---|---|
| 语言 | JavaScript/TypeScript（原生 ESM） |
| 框架 | 无（vanilla ESM）；复杂时 A1 可替换 |
| 渲染 | DOM + 模块化组件 |
| 存储 | localStorage（小数据）/ IndexedDB（较大） |
| 网络 | 无；需要时加 adapter + policy allow |
| 构建 | 无打包器；静态文件即可 |
| 测试 | node:test / 浏览器 DOM 测试 |
| 发布 | 本地 bundle/静态目录 |

## 5. 公共契约

| 契约 | 提供者 | 消费者 | generation |
|---|---|---|---|
| `<module>/public` | <module> | app/其他模块 | 1 |

## 6. ADR

### ADR-001 模块化单体而非微服务
- 背景：单用户、本地、小数据；
- 决定：单体 + 模块边界；
- 后果：简单、低运维；规模变大时再拆；
- 失效条件：多用户/云/高并发。

## 7. 非功能

- 性能 p99 <= 300ms；
- 安全：输入校验、无密钥、依赖审计；
- 可访问性：WCAG-AA（有 UI）；
- 可观测性：本地错误日志，不外发。
