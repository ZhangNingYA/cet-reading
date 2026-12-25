# CET Reading

英语四级、六级和考研英语阅读服务。项目从 `tend` 独立出来，专注于试卷元数据、逐句精读、做题记录、按需 AI 生成和结果缓存。

## 项目目标

- 用户先阅读原文，主动点击后才生成精读。
- 每句话的结果独立缓存，后续访问直接读取数据库。
- 精读结果使用结构化 JSON，支持翻译、句型、语法结构、重点单词与词组，以及原文点击高亮。
- 精读面板可重新生成当前句子；新结果校验成功后更新缓存，失败保留旧结果。旧缓存仍可查看，通过重新生成补充重点词汇。
- 做题模式与精读模式分开；只有精读模式可以创建 AI 任务，客观题由 API 判分，主观题保存作答。
- CET4、CET6 和考研共用一套数据模型，通过试卷元数据区分。
- 当前已导入 82 套用户提供的真实试卷（四级 32 套、六级 46 套、考研 4 套），可精读和做题。原文、题目、选项和原题图表依据本地 PDF 核对，保留全部非听力内容；重复阅读章节按原件说明显示提示和对应入口。目录与内容说明见 [试卷数据说明](data/README.md)。
- 有随卷答案时逐题核对；没有答案页时，客观题参考答案依据原文整理，提交后明确标为非官方参考答案；写作与翻译保存作答供自行核对。精读中的选词填空按参考答案补全，原题空格仍保留在做题模式。
- 每天北京时间 06:00、11:00、15:00 各抓取一篇主流英文新闻，支持列表阅读、逐句精读和按需 AI 分析。AI 与重大报道优先，采集配置与人工补跑见 [News 文档](docs/NEWS.md)。
- 前端、API 和生成 Worker 可以在 Azure Ubuntu 服务器上使用 Docker 运行。

详细范围见 [项目目标](docs/PROJECT_GOAL.md) 和 [架构说明](docs/ARCHITECTURE.md)。

## 新增试卷

把手动下载的 PDF 放入 `data/inbox/`，告诉 Codex“处理新增试卷”即可。执行者按照 [试卷导入流程](docs/PAPER_IMPORT_WORKFLOW.md) 完成分类、原件归档、非听力内容校对、数据库新增、检查和上线验证；项目 [AGENTS.md](AGENTS.md) 会引导后续执行者读取该规范。

## 本地启动

需要 Node.js 22+、Docker 和 Docker Compose。

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run dev:api
```

另开终端启动前端：

```bash
npm run dev:web
```

修改 `data/papers/<考试>/<年月>/*.json` 后运行 `npm run seed:generate`，同步生成初始化与部署 SQL；脚本递归读取子目录，自动检查会验证数据文件和 SQL 一致。已有数据库也需要应用 `db/migrations/009_seed_papers.sql`；生产部署会自动执行。

如果需要运行生成 Worker：

```bash
npm run dev:worker
```

默认开启 `AI_DRY_RUN=true`，Worker 会生成可验证的演示结果。接入真实模型时，填写 `.env` 中的 `AI_API_URL`、`AI_API_KEY` 和 `AI_MODEL`，并关闭 `AI_DRY_RUN`。

需要为指定试卷按顺序补齐 AI 精读时，可重复运行批处理工具：

```bash
npm run ai-reading
```

这是日常使用的快捷命令，不带参数会打开交互菜单：选择已发布试卷编号，确认后开始处理；再选择是否只查看计划。需要脚本化运行或直接指定试卷 ID 时，可以使用完整命令：

快捷命令会优先使用本地依赖；如果本地没有安装 `tsx`，会自动切换到 Docker Worker（需要 Docker 和已启动的 PostgreSQL）。

```bash
npm run analyze-paper --workspace apps/worker -- --paper cet4-2023-12-3 --dry-run
npm run analyze-paper --workspace apps/worker -- --paper cet4-2023-12-3

# 每次最多同时生成两句（默认值）；临时上游失败会退避后持续重试
npm run analyze-paper --workspace apps/worker -- --paper cet4-2023-12-3 --concurrency 2
```

先用 `--dry-run` 查看句子总数和有效缓存数；正式运行需设置 `AI_DRY_RUN=false` 及 AI 接口配置。工具逐句输出 JSONL 进度，跳过有效缓存，成功结果使用与用户点击相同的模型、提示词、校验和缓存键保存。执行期间会暂停公开精读的新 AI 请求和 Worker 领取新任务，已开始的公开请求先完成；中断后重新运行即可从缓存续跑。临时网络或上游限流失败会退避后持续重试，非重试类错误会停止并释放暂停锁，不覆盖其他试卷或清理旧缓存。

上游网络、HTTP/2 流或临时服务错误会先自动重试：单次模型请求的重试间隔逐步增加，常驻 Worker 对同一任务最多尝试 3 次；仍失败的任务会进入失败隔离并释放 Worker 槽位，不会无限循环。用户再次点击时可以创建新一轮高优先级任务。认证错误、结果校验错误等非临时错误不会盲目重复调用。

常驻 Worker 会自动把已发布试卷中没有有效精读缓存的句子放入低优先级队列，也会补齐仔细阅读的题干/选项、段落匹配题干和阅读题的“做题精读”；所有缺少有效缓存的内容都会持续扫描，后台失败任务会自动再试一次，之后保留在管理页等待人工处理。用户点击产生的任务优先级更高，会优先于后台补齐任务领取；活动队列最多 8 条，后台补齐目标默认也是 8 条（包含运行中任务），Worker 默认使用 4 路并发，并在正文句子、题目文本和做题精读间轮换分配后台容量。队列已满时，用户任务可以替换一条尚未开始的后台任务；正在运行的任务不会被强制中断。同优先级下，新任务会排在已经重试过的任务前面。可通过服务器 `.env` 调整 `BACKFILL_ENABLED`、`BACKFILL_INTERVAL_MS`、`BACKFILL_TARGET`、`WORKER_CONCURRENCY` 和 `ANALYSIS_MAX_ATTEMPTS`。部署后通常只需要让 Compose 的 `worker` 常驻运行；`npm run ai-reading` 仍保留给需要指定试卷的手动批处理，不要与常驻 Worker 同时运行。

后台扫描分别保存正文、题面和做题精读的游标；某一类扫描结束后会等待其他类别完成，缓存页之间也会等待，避免空队列持续占满 CPU。整轮没有新增任务时，等待从 `BACKFILL_INTERVAL_MS` 开始逐次翻倍，最多 5 分钟，再从头检查新增内容或失效缓存；有任务入队后恢复正常间隔。管理员优先任务和运行配置仍最多每 3 秒检查一次，暂停 / 恢复或修改配置会重置扫描等待。Worker 日志中的 `backfill_scan_complete` 会记录本轮入队数量和下次扫描间隔。

### 后台队列控制台

`/admin/analysis` 只保留「AI 请求」和「精读进度」两个入口。默认显示进行中的请求，可按精读类型查看失败任务或最近 24 小时的完成记录；失败任务支持单条重试或按当前类型分批重试，遵守队列容量且不会中断正在生成的任务。进度列表保留文章、题面和做题精读三个计数，支持搜索、筛选和直接打开对应试卷。点击未完成的顶层进度即可优先生成该类精读；点「按部分选择」可进一步选择阅读篇目等部分。选择会持久保存，Worker 按队列容量持续分批排队，复用有效缓存；每次新选择允许重试此前的失败，选择后再次失败则等待人工处理。切换或取消优先不打断正在生成的任务，未开始的普通后台任务可让出队列空位。顶部可暂停 / 恢复自动生成，以及设置同时生成数量（1–4）；暂停时保留优先选择并等待恢复，用户主动精读仍可使用。页面每 10 秒刷新当前视图，只有进入进度页才读取全部进度，各部分进度按需展开。运行配置、优先选择和审计记录保存在数据库中。

页面和对应的 `/api/admin/analysis*` 接口默认关闭。确认已通过内网、VPN 或反向代理限制访问后，在服务器 `.env` 中显式设置 `ADMIN_ENABLED=true`，再重新部署或重启 API；当前版本暂不提供密码认证，不应直接暴露到公网。页面中的进度统计和队列候选会沿用共享章节规则，不把“查看第 1 套”的隐藏句子计入统计或后台补齐。

### 朋友审批中心

审批模块与 CET 阅读数据分开，使用 `approval_*` 表。小程序通过 `wx.login` 获取一次性 code，API 调用微信 `jscode2session` 换取用户身份，再签发带过期时间的会话令牌。生产环境需要在服务器 `.env` 中配置 `APPROVAL_WECHAT_APP_ID`、`APPROVAL_WECHAT_APP_SECRET` 和随机的 `APPROVAL_SESSION_SECRET`；`APPROVAL_DEV_AUTH` 只用于本地联调，不能在公网开启。

当前流程是：申请人指定执行人与好友审批人 → 审批或驳回补充 → 执行人提交文字/图片结果 → 审批人点评打分。审批人与执行人分开，已批准但超时未提交结果的任务自动记 0 分；未批准就到期不计分。图片使用对象存储，并按每次提交的事件保留材料。

数据库结构、评分日期口径、兼容表和迁移验证见 [审批数据库约定](docs/APPROVAL_DATABASE.md)。最终评分统一写入 `approval_task_scores`，每日趋势通过只读视图汇总，同一天多条任务不会相互覆盖。

个人资料通过 `GET/PATCH /api/approval/me` 读取、更新；保存时传 `displayName`，可同时传 `avatarBase64`（PNG/JPEG/WebP，最多256KB）。头像保存在数据库的 `approval_user_avatars` 表中，通过返回的 `avatarUrl` 读取，不依赖客户端临时文件。

当前小程序 AppID 为 `wx546aacf16a7aab65`。服务器 `.env` 配置完成后，在后端仓库运行 `npm run check:approval-config -- wx546aacf16a7aab65`；该检查只输出非敏感配置摘要，会验证 AppID、AppSecret、会话密钥、图片存储和 `APPROVAL_DEV_AUTH=false`。

每日模板支持 `GET/POST /api/approval/templates` 和 `PATCH /api/approval/templates/:id`。管理页使用 `includeInactive=true` 查看停用模板；新建审批只展示启用模板。停用模板保留已有审批历史，只有模板所有者可以修改。

审批历史使用 `GET /api/approval/requests`，支持 `view=all/sent/handled/pending`、`status`、标题搜索 `q`、`limit`（1到50）和不透明的 `cursor`。返回 `requests`、`hasMore` 和 `nextCursor`；记录按更新时间、ID排序，仅返回发起人或流程参与人有权查看的审批。详情返回 `actions`，供客户端展示当前用户可执行的操作。

账号功能的集成检查使用独立空测试库，命令为 `TEST_DATABASE_URL=postgres://.../approval_account_test_name node --import tsx scripts/test-approval-account.mjs`。脚本校验测试库名称后才建表，覆盖资料和头像持久化、模板权限与停用、审批流程权限、历史筛选和分页；不接受生产数据库地址。

## 服务

[单句精读 API](docs/SENTENCE_API.md) 支持按新闻日期、四六级卷次和篇次取句，并提供上下句链接。

- Web：Astro 静态前端，Docker 入口默认 `http://localhost:8081`；开发服务器默认 `http://localhost:4321`
- API：Fastify，默认 `http://localhost:3000`
- 数据库：PostgreSQL，默认 `localhost:5432`
- Worker：从数据库任务表领取句子生成任务

也可以直接启动完整的 Docker 服务：

```bash
docker compose up --build
```

此时 Web 入口为 `http://localhost:8081`，它会通过同一入口代理 `/api` 到 API 服务。

## 自动检查和部署

项目的 GitHub Actions 会在 Pull request 中执行检查和构建；推送到 `main` 后，会先通过检查，再由 GitHub 构建测试并发布镜像，Azure 自托管 runner 拉取镜像并更新有变化的服务，最后验证公开站点和 API。配置和服务器 runner 说明见 [CI/CD 文档](docs/CI_CD.md)。

## 当前边界

当前提供 82 套用户上传的四级、六级及考研真题，均可精读和做题。先前的模拟卷、演示数据和外部试卷记录已清理。后台第二阶段已提供试卷优先级、拖拽排序、按错误类型重试、P50/P90 图表、Worker 心跳、Prompt 编辑和配置审计；审批中心已完成基础会话认证和审批流程 API，附件对象存储、好友关系管理和更细的限流仍属于后续迭代。
