# chatapi.md v2 Design Spec

**Date:** 2026-05-15  
**Status:** Approved  
**Author:** chenzhen48

---

## 1. 核心定位

**Slogan:** *"How much does your AI actually cost?"*

**问题：** 现有 LLM 定价工具（llmpricecheck、artificialanalysis 等）展示的是 $/1M tokens，但普通开发者和业务决策者不知道自己的业务会用多少 token。

**解决方案：** 用场景化输入取代 token 输入——用户描述自己在做什么（"每天处理 1000 条客服对话"），网站自动换算成真实月成本，并横向对比各家模型。

**目标用户：**
- 正在评估或已在使用 LLM API 的开发者
- 需要向老板汇报 AI 成本的工程师
- 选型中的创业公司 CTO

**与竞品的核心差异：** 场景化输入 + 历史价格趋势图，两者结合。

---

## 2. 页面结构

单页设计（index.html），三个垂直区块：

### 区块 1 — 场景计算器（首屏）

**场景选择：** 12 个预设场景卡片
1. 客服机器人（Customer Service Bot）
2. RAG 问答（RAG Q&A）
3. 内容生成（Content Generation）
4. 代码补全（Code Completion）
5. 文档摘要（Document Summarization）
6. 邮件起草（Email Drafting）
7. 情感分析（Sentiment Analysis）
8. 翻译（Translation）
9. 图片描述（Image Captioning，需 Vision）
10. 会议总结（Meeting Summarization）
11. 搜索增强（Search Augmentation）
12. 自定义（Custom — 直接输入 token 数）

**交互流程：**
1. 用户点击一个场景卡片
2. 显示该场景的默认参数说明（如"每次对话约 500 输入 + 200 输出 token，平均 10 轮"）
3. 用户调整唯一业务旋钮（如"每天处理多少条对话"）
4. 实时渲染月成本排行榜（桌面端在输入区右侧，移动端在下方）：
   - 按月成本从低到高排列
   - 每行显示：模型名、提供商、月成本、相较最贵方案的节省百分比
   - 高亮最低成本方案

**月成本计算公式：**
```
月成本 = (每日业务量 × 每单位输入 token × 输入单价 / 1,000,000
        + 每日业务量 × 每单位输出 token × 输出单价 / 1,000,000) × 30
```
例：客服机器人，1000 对话/天，GPT-4o（$2.50 input / $10.00 output）：
`(1000 × 5000 × 2.50 / 1M + 1000 × 2000 × 10.00 / 1M) × 30 = $975/月`

### 区块 2 — 历史价格趋势（第二屏）

**标题：** *"AI is getting 100x cheaper. Here's the proof."*

**内容：**
- 折线图：2023 年初至今，主要模型输入价格（$/1M tokens）历史走势
- 追踪模型：GPT-4、GPT-4o、Claude 3 Opus、Claude 3.5 Sonnet、Gemini 1.5 Pro、DeepSeek V3
- 关键事件标注：GPT-4 降价、Claude 3 发布、DeepSeek 冲击市场等
- 图表可交互（hover 查看精确数值）

**目的：** 视觉冲击强，适合截图传播，适合媒体引用。

### 区块 3 — 完整对比表（第三屏）

- 当前所有主流模型的定价和特性对比
- 支持按"当前场景"排序（联动区块 1 的计算结果）
- 列：Provider、Model、Input $/1M、Output $/1M、Context、Vision、Function Calling 等

---

## 3. 数据架构

### 存储层

| 数据 | 存储方式 | 更新方式 |
|------|---------|---------|
| 当前模型定价 | Cloudflare KV（key: `prices:current`） | Worker Cron 自动更新 |
| 历史价格序列 | Cloudflare KV（key: `prices:history`） | Worker Cron 追加写入 |
| 场景参数 | 静态文件 `data/scenarios.json` | 手动维护（场景几乎不变） |

前端通过 Worker API 读取定价数据：
- `GET /api/prices` → 返回 `prices:current`
- `GET /api/history` → 返回 `prices:history`

### 自动价格更新：Cloudflare Worker Cron

**触发频率：** 每天 02:00 UTC

**执行流程：**
1. 遍历硬编码的 7 个提供商定价页面
2. `fetch()` 抓取 HTML
3. 调用 Claude API（Haiku，成本低）传入 HTML，提取结构化价格数据
4. 校验返回的 JSON 格式是否符合 schema
5. 与 KV 中现有数据对比
6. 若有变化：更新 `prices:current`，向 `prices:history` 追加新数据点
7. 可选：价格变动时通过 webhook 发送通知

**目标页面：**
- OpenAI：`platform.openai.com/docs/pricing`
- Anthropic：`anthropic.com/pricing`
- Google：`ai.google.dev/pricing`
- DeepSeek：`platform.deepseek.com/api-docs`
- Alibaba/Qwen：`bailian.console.aliyun.com`
- Mistral：`mistral.ai/products/la-plateforme`
- xAI：`x.ai/api`

**Claude 提取 Prompt 结构：**
```
从以下 HTML 中提取 LLM API 定价信息，返回 JSON 数组，
每项包含 model、inputPer1M、outputPer1M 字段（数字，单位美元）。
如果无法确定某字段，设为 null。只返回 JSON，不要解释。

HTML:
{html_content}
```

### 数据结构（KV 中存储的格式）

**prices:current**
```json
{
  "updatedAt": "2026-05-15T02:00:00Z",
  "models": [
    {
      "provider": "OpenAI",
      "model": "GPT-4o",
      "inputPer1M": 2.50,
      "outputPer1M": 10.00,
      "contextK": 128,
      "vision": true,
      "functionCalling": true,
      "streaming": true,
      "jsonMode": true,
      "openAICompatible": true
    }
  ]
}
```

**prices:history**
```json
[
  {
    "model": "GPT-4",
    "provider": "OpenAI",
    "points": [
      { "date": "2023-03-01", "inputPer1M": 30.00, "outputPer1M": 60.00 },
      { "date": "2024-01-01", "inputPer1M": 10.00, "outputPer1M": 30.00 },
      { "date": "2025-05-01", "inputPer1M": 2.50, "outputPer1M": 10.00 }
    ]
  }
]
```

**data/scenarios.json（静态文件）**
```json
[
  {
    "id": "customer-service",
    "label": "客服机器人",
    "labelEn": "Customer Service Bot",
    "unit": "对话/天",
    "defaultVolume": 1000,
    "inputTokensPerUnit": 5000,
    "outputTokensPerUnit": 2000,
    "requiresVision": false,
    "description": "假设每次对话 10 轮，每轮 500 输入 + 200 输出 token"
  }
]
```

---

## 4. 技术栈

| 层 | 技术 | 说明 |
|----|------|------|
| 前端 | HTML + CSS + Vanilla JS | 保持现有技术栈，无框架 |
| 图表 | Chart.js（CDN） | 渲染历史趋势折线图 |
| 静态托管 | Cloudflare Pages | git push 自动部署 |
| 价格 API | Cloudflare Workers | 提供 `/api/prices` 和 `/api/history` 端点 |
| 数据存储 | Cloudflare KV | 存储当前定价与历史序列 |
| 价格抓取 | Workers Cron Trigger（每日） | 定时触发抓取 + AI 解析 |
| AI 解析 | Claude Haiku API | 从 HTML 中提取结构化定价数据，成本极低 |

无用户账号体系，无自建数据库，全部基于 Cloudflare 生态。

---

## 5. 传播机制

1. **截图传播：** 历史趋势图视觉冲击强，"AI 两年降价 100 倍"适合被科技媒体引用
2. **对话货币：** "你们的 AI 成本算过吗？去 chatapi.md 算一下" 可自然出现在技术讨论中
3. **数据权威性：** 数据保持最新 → 被反复链接 → SEO 权重积累
4. **域名记忆点：** chatapi.md 极易记忆，开发者一听就懂

**冷启动策略：**
- Hacker News（Show HN）
- 历史趋势图单独发 X/Twitter（不带链接先测传播）
- Product Hunt

---

## 6. MVP 范围

**包含：**
- 12 个场景 + 自定义输入
- 月成本排行计算
- 历史价格趋势图（Chart.js）
- 完整对比表（从现有代码迁移）
- Cloudflare Worker：`/api/prices` 和 `/api/history` 端点
- Cloudflare Worker Cron：每日自动抓取 + Claude Haiku 解析定价
- 响应式设计

**不包含（后续迭代）：**
- 可分享的计算结果 URL
- 用户保存历史记录
- 多语言
