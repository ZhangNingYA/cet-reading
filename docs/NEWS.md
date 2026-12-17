# News 采集与阅读

News 使用独立文章表和独立采集进程。试卷、做题记录及已有精读缓存保留原有 ID、数据和调用方式。

## 六级文章基准

选文参考 `data/papers/cet6` 中已导入的 46 套真题。统计结果显示，仔细阅读每篇约 424–455 词，通常分成 4–13 段。长篇阅读每篇约 1150–1250 词，通常分成 11–18 段。两类文章的句子平均长度大多落在 16–28 词，较长句主要用于从句、让步、因果、定义和限定。

真题文章的共同结构是围绕一个明确问题或观点展开，再用研究、数据、案例、历史变化、专家观点或生活场景推进。文章会组织转折、因果、比较或递进，结尾回到主旨、影响或可讨论的后果。主题集中在科普、环境、健康、心理、教育、学习、科技的社会影响、职场、生活方式、文化、人物和历史变化。

因此，News 优先选择完整的说明文、议论文以及人物或文化特写。即时快讯、公告、实时播报、事件汇编、品牌推广、单纯的政治动态和专名密集的技术稿件不适合作为日常精读。正文读取后会把段落数、句子数、平均句长、长句比例和逻辑连接词数量交给选文模型，服务器也会拦截段落过少、句子过少、平均句长明显偏离或超长句过于集中的文章。

前端按采集日期归档（例如 `26/10/9`），日期下面显示每天 06:00、11:00、15:00 三组，每组目标一篇；尚未到点显示「待更新」。文章的真实发布日期单独保留。

北京时间（Asia/Shanghai）每日 06:00、11:00、15:00 各抓取一篇。优先选择 420–800 词的日常精读材料，辅助材料不超过 1200 词，挑战材料不超过 1600 词，连续批次避免堆叠长文、政治评论和高密度技术文章，每组三篇尽量覆盖科普、文化、职场、生活或人物主题。文章会标记为「日常精读」「辅助阅读」或「进阶挑战」，超过 1800 词的新文章不再收录。热点、AI、重大科技进展、国际重大事件、公共健康、气候灾害和高影响力政策报道仍可选，但必须服从学习可读性和主题轮换。TIME、BBC、The Guardian、Newsweek、The Conversation 等来源按批次轮换，避免连续使用单一来源。AI 通过服务器提供的 `read_article` 和 `search_news` 工具读取真实正文、搜索 Google News RSS 的媒体报道，再按难度和事件证据选取。没有合格来源时保留审计原因，不用旧闻或模型创作凑数；列表不向读者展示内部缺额提示。

每次读取来源政策并核验原站正文，跳过特殊限制及授权不明的转载稿。TIME 按单用户学习用途保存全文，许可入口为 [PARS International](https://www.parsintl.com/publications/time/)。BBC、The Guardian、Newsweek 和 The Conversation 使用摘录模式，只保存原文连续重点段落并保留原文链接、署名和日期。The Conversation 的转载规则见 [Republishing guidelines](https://theconversation.com/global/republishing-guidelines)。

保留标题、署名、来源、原文与许可链接。正文保留文字（普通链接转为文字），不引入图片和视频。精读是用户点击后的独立 AI 辅助说明，并非来源提供的译文。摘录文章保留连续原文段落，不拼接句子。

热点优先 24 小时，最大 48 小时，实际事件/新进展也必须在前 48 小时，热度依据至少两家不同媒体的同事件报道，证据真实 ID/URL/时间留档。政府机构、大学及 EurekAlert 新闻稿只作事实参考，不计入独立媒体数量；同一出版集团的网站合并计数。AI 判断相关性及难度，服务器验证时间、来源、完整正文读取、证据 ID、配额及重复内容；这些规则无法完全代替人工编辑，可检查批次审计。

## 操作

服务器 `.env` 使用现有 `AI_API_URL`、`AI_API_KEY`，`NEWS_MODEL` 为空时沿用 `AI_MODEL`。句子分析模型不受 News 配置影响。新增：

```dotenv
NEWS_ENABLED=true
NEWS_MODEL=
NEWS_MAX_ROUNDS=10
```

首次补跑使用服务器命令，不开放公网采集接口：

```sh
docker compose run --rm --no-deps news node apps/worker/dist/news-service.js --slot 2026-10-09/6
docker compose up -d --no-deps --force-recreate news
docker compose logs --tail 80 news
```

`--slot YYYY-MM-DD/6|11|15` 按该时间点前已发表的候选补跑，真实生成时间单独保留。同一批次完成/不足后不会重复生成，失败最多重试 3 次。数据库 advisory lock 防止多个实例同时选取；事务同时保存文章、切句及批次结果。文章 URL/正文哈希去重，近 180 篇事件去重；保留快照，不自动覆写已缓存的原文。

人工复核不足批次后，可在同一命令后追加 `--supplement` 重新检索缺少的类别；只新增缺额，保留已发表原文、ID、缓存及此前审计，不自动对不足批次重复调用模型。自动失败最多尝试 3 次；服务器端显式人工补齐允许再次执行，不因以前的自动次数永久封锁缺额，完成的批次仍不可重复执行。

启用后每 15 秒检查北京时间每日 06:00、11:00、15:00 批次；服务重启会补跑当日漏过的批次。失败重试间隔 2 分钟，单次 AI 选择上限 12 分钟；网络读取限制时间、大小和来源域名。不补跑以前日期，历史补跑需显式命令。采集进程与精读 Worker 分离，避免占用分析任务队列。

## 数据与接口

- `news_batches`：时段、状态、重试数、原因、真实开始/完成时间、模型及工具检索审计。
- `news_articles`：完整段落、原站/许可、日期/难度/字数/话题、学习定位及原因、事件及热点证据、选取理由、正文哈希。
- `sentences.article_id`：与试卷句子互斥的归属，复用既有 `sentence_analyses` / `analysis_jobs` 缓存和质量校验。
- `GET /api/news` / `?before=ISO时间`：文章摘要与批次状态分页。
- `GET /api/news/:id`：原文、出处和对应稳定句子 ID。
- `GET /api/news/:id/analyses?mode=intensive`：只读取已有缓存。
- `POST /api/sentences/:id/analyze?mode=intensive`：点击后生成；`regenerate=true` 手动重新生成。

采集和文章打开期间不生成词义、翻译、语法或句型。News 无做题模式。

实际选择提示词保存在 `packages/contracts/src/news.ts` 的 `NEWS_SELECTOR_PROMPT`。工具调用遵循 [OpenAI function calling 文档](https://developers.openai.com/api/docs/guides/function-calling)，当前 CPA 已验证支持 Chat Completions 的函数工具调用。
