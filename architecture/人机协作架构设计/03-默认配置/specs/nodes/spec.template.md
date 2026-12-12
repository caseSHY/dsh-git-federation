# <node-id>

> 由 `wish-default-v1` 生成；public 给 app/其他模块；internal 只给本节点实现者。
> 默认：本地存储、无网络、无登录、单用户。

## Public

### 职责
- <该能力做什么>
- <不做什么>

### 输入
| 名称 | 类型 | 必填 | 约束 |
|---|---|---|---|
| <input> | <type> | 是 | <range> |

### 输出
| 名称 | 类型 | 约束 |
|---|---|---|
| <output> | <type> | <range> |

### 错误
| code | 分类 | 可重试 | 说明 |
|---|---|---|---|
| <MODULE>_INVALID | validation | 否 | 输入非法 |
| <MODULE>_STORAGE | infrastructure | 是 | 本地存储失败 |

### 非功能
- p99 <= 300ms；
- 纯前端、本地存储；
- 无网络、无登录；
- 有 UI 时 a11y AA。

### 示例
Given <输入>
When <动作>
Then <输出>

## Internal

### 约束
- 数据通过本地存储适配器读写；
- 不直接访问 localStorage（走 port/adapter）；
- 不引入网络/支付/登录依赖；
- 不读其他模块内部。

### 不变量
- <invariant 1>
- <invariant 2>
