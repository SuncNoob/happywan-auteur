# 运行

## 选哪种方式

按顺序检查，用第一个可用的：

1. **有 `auteur_plan` 等 MCP 工具**：直接调用，见「MCP」。
2. **能运行命令且有 Node 18+**：用命令行，见「命令行」。
3. **都没有**：见「无命令行环境」。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `HAPPYWAN_API_KEY` | 对应接口地址、有 HappyWan 调用权限的 API Key。未设置时依次读 `WUYINGWAN_KEY`（无影 AI 网关的 Key）、`DASHSCOPE_API_KEY` |
| `HAPPYWAN_BASE_URL` | 接口地址的主机部分，默认是无影 AI 网关 `https://wyaigw-route-cn-shanghai.wuyinggw.com`。直接用百炼的 Key 时设为 `https://dashscope.aliyuncs.com`，或该 Key 的业务空间地址 `https://<WorkspaceId>.<地域>.maas.aliyuncs.com` |
| `HAPPYWAN_WORKSPACE_ID`、`HAPPYWAN_REGION` | 没设 `HAPPYWAN_BASE_URL` 时用这两项拼出业务空间地址；地域默认 `cn-beijing` |
| `HAPPYWAN_UPLOAD_BASE_URL` | 本地大文件临时上传所用的地址，默认与接口地址相同。无影 AI 网关没有临时存储：走网关时，视频以及超过 7 MB 的图片和音频都要用公网地址 |

Key、接口地址和模型必须属于同一地域。`plan`、`looks`、`init` 不需要任何环境变量。

## 命令行

脚本是仓库里的 `bin/auteur.mjs`。不用安装，直接从 GitHub 运行；下文把它记作 `auteur`：

```bash
npx -y github:SuncNoob/happywan-auteur <命令>
```

已经把仓库克隆到本地时：

```bash
node <仓库目录>/bin/auteur.mjs <命令>
```

机器访问 GitHub 慢时，只下载两个文件放进同一个目录即可运行：`bin/auteur.mjs` 和 `skills/happywan-auteur/references/looks.json`（可从 `https://cdn.jsdelivr.net/gh/SuncNoob/happywan-auteur@main/` 加上这两个路径下载），然后 `node auteur.mjs <命令>`。

| 命令 | 作用 | 计费 |
| --- | --- | --- |
| `auteur looks` | 列出全部风格；`auteur looks ink-wash` 看一种；加 `--lang en` 出英文 | 否 |
| `auteur init --task reference --look ink-wash` | 打印一张起始导演单 | 否 |
| `auteur plan plan.json` | 检查并显示提示词与请求；加 `--json` 输出给程序读 | 否 |
| `auteur run plan.json --out out/名字` | 提交、等待、保存成片 | **是** |
| `auteur run plan.json --no-wait` | 只提交，立即返回任务 id | **是** |
| `auteur status <task_id> --wait --out out/名字` | 查询任务；成功后保存成片 | 否 |
| `auteur chain <文件夹> --out out/名字` | 按顺序跑多段长片，接力段用上一段的尾帧，可断点续跑 | **是** |

`plan` 和 `run` 的文件名写 `-` 时从标准输入读导演单。`run` 默认每 15 秒查询一次、最多等 30 分钟，可用 `--timeout 分钟数` 调整。

输出目录里的文件：`plan.json`（提交时的导演单）、`prompt.txt`、`request.json`（内嵌的素材数据已省略）、`task.json`（任务 id、状态、用量）、`video.mp4`、`last_frame.jpg`。

成片地址和任务 id 只保留 24 小时，过期后查询结果为 `UNKNOWN`；`run` 和 `status --out` 会立即把成片下载到本地。

## MCP

把脚本注册为 stdio MCP 服务：命令 `npx`，参数 `-y github:SuncNoob/happywan-auteur mcp`（或命令 `node`，参数 `<仓库目录>/bin/auteur.mjs mcp`），并在其环境里设置上面的变量。工具：

| 工具 | 参数 | 计费 |
| --- | --- | --- |
| `auteur_looks` | `id`、`lang` 都可省略 | 否 |
| `auteur_plan` | `plan`（导演单对象）、`cwd`（素材相对路径的起点） | 否 |
| `auteur_generate` | `plan`、`cwd`、`out`、`wait`（默认 `false`，立即返回任务 id） | **是** |
| `auteur_status` | `task_id`、`out`、`wait` | 否 |

导演单有 error 时 `auteur_generate` 返回 `submitted: false` 和问题列表，不会提交。

## 在 Rakazo 里

1. 在 Integrations 里选 **+ → From GitHub**，粘贴 `https://github.com/SuncNoob/happywan-auteur`，Preview 后添加技能。
2. 插件默认走无影 AI 网关，直接读命令行里的 `$WUYINGWAN_KEY`。保管库里已有命令变量 `wuyingwan_key` 就不用再设置；没有时让机器人保存它（调用 `request_secret`，类型为 `command`），填网关的 Key。不要在命令里另设 `HAPPYWAN_API_KEY` 或 `HAPPYWAN_BASE_URL`，它们会盖过网关的默认设置。
3. 机器人的电脑上需要 Node 18+。运行 `npx -y github:SuncNoob/happywan-auteur plan plan.json`；电脑访问 GitHub 慢时，按上面「命令行」一节只下载两个文件再用 `node` 运行。
4. 机器人的单条命令有时长上限，`run` 的等待会被中途截断（任务本身不受影响）。在这里用 `auteur run plan.json --out <目录> --no-wait` 提交并记下任务 id，再每隔 20–30 秒运行一次 `auteur status <task_id> --out <目录>`，直到状态为 `SUCCEEDED` 或 `FAILED`。不要重新提交。长片用 `auteur chain <文件夹> --out <目录> --no-wait`：每次运行只推进一轮（保存完成的段、提交可以开始的段）就返回，每隔 1–2 分钟再运行同一条命令，直到输出里 `finished` 为 `true`。
5. 成片保存在机器人电脑的输出目录里，按平时发送文件的方式交给用户。

## 无命令行环境

没有脚本时由你来做它做的事：

1. 按 `references/plan.md`「编译出的提示词结构」写出提示词：概要以所选风格的风格词开头；素材按图片、视频、音频各自的上传顺序写成 `@图片1`、`@视频1`、`@音频1`；美学一行依次写风格词、色彩、光线、质感；全局控制里写声音、镜头、一致性和避免项。
2. 自查清单，全部通过才交付：
   - 时长是 2–45 的整数或交给模型；编辑任务时长和画幅都跟随原片；续写任务画幅跟随原片
   - 首尾帧没有和参考素材混用
   - 图片不超过 50 张、视频不超过 10 段、音频不超过 10 段
   - 分镜的时间首尾相接，最后一镜结束在总时长上
   - 每镜台词：中文字数 ÷ 10 加英文词数 ÷ 5，不超过这一镜的秒数
   - 每份素材都说了用途；没有「电影感」「8K」这类笼统词
   - 提示词不超过 25000 字符
3. 交付：当前环境有能调用 HappyWan 的生成工具时，把提示词、素材和设置交给它；否则把「提示词正文」和「生成设置」分开给用户，并说明素材的上传顺序。

## 直接调用接口

`auteur plan plan.json --json` 输出的 `request` 就是请求体（本地素材需先换成公网地址或 data URI）：

下面假设已 `export HAPPYWAN_BASE_URL=https://wyaigw-route-cn-shanghai.wuyinggw.com`（默认的无影 AI 网关）：

```bash
curl -X POST "$HAPPYWAN_BASE_URL/api/v1/services/aigc/video-generation/video-synthesis" -H "Authorization: Bearer $HAPPYWAN_API_KEY" -H "Content-Type: application/json" -H "X-DashScope-Async: enable" -d @request.json
```

```bash
curl "$HAPPYWAN_BASE_URL/api/v1/tasks/<task_id>" -H "Authorization: Bearer $HAPPYWAN_API_KEY"
```

## 超过 45 秒的片子

一次生成最长 45 秒。更长的片子每段写一张导演单，放进同一个文件夹，文件名按播放顺序排（`01.json`、`02.json`……），再用 `auteur chain <文件夹> --out out/<片名>` 一起跑：

- **只在真正连着的地方接力。** 下一段开头就是上一段最后那个画面接着拍（同一个镜头、车还在原处）时，下一段的首帧写 `{ "id": "prev", "src": "after:01", "role": "first_frame" }`（`01` 是上一段的文件名）。chain 会等上一段完成，自动要它返回尾帧，再用这张尾帧作首帧提交。段落交界本来就是切镜时不要接力：在导演单里写清这一段开始时的状态（人物、车辆位置和朝向、光线），带参考图提交，这样的段会同时跑。接力的段只能一段等一段，所以接力链越短，整部片子越快。
- 接力段是首帧任务，不能同时带参考图，人物、车辆和画面上的文字只靠首帧和 `world.subjects` 的文字保持，连着接越多段越容易走样。每隔几段放一段带参考图的重新定住外观；个别画面文字出错时，用 `edit` 任务只改那一处。
- 进度记在 `<输出目录>/chain.json`。同一条命令再运行一次会从上次停下的地方继续，已提交的段不会再提交。默认最多同时跑 4 段，用 `--parallel` 调整；网关限流时那一段留到下一轮再提交。
- 全部成功后输出目录里有 `concat.txt`，可以直接拼接：`ffmpeg -f concat -safe 0 -i concat.txt -c copy film.mp4`。
- **续写**：用 `extend` 任务以上一段成片为原片往后接；可以同时带人物参考图。单向续写只输出新增的一段，最后把各段按顺序拼接。
- 每段结尾停在一个稳定的画面上（人物站定、镜头落幅），下一段更容易接。

## 报错处理

| 现象 | 原因与处理 |
| --- | --- |
| `HTTP 401 InvalidApiKey` | Key 不对，或 Key 与接口地址不在同一地域 |
| 默认地址上报 `HTTP 401` | 这不是无影 AI 网关的 Key。用百炼的 Key 时设 `HAPPYWAN_BASE_URL=https://dashscope.aliyuncs.com` |
| `HTTP 403 Endpoint.AccessDenied` | 这把百炼 Key 不在当前地址上提供服务。把 `HAPPYWAN_BASE_URL` 在 `https://dashscope.aliyuncs.com` 和业务空间地址之间换一下 |
| `… needs a temporary upload, which this address does not offer` | 网关没有临时存储。把文件放到公网地址，在导演单的 `src` 里填这个地址，不要改走别的接口 |
| `HTTP 401 NOT AUTHORIZED`、`HTTP 404` | 接口地址里的 WorkspaceId 不对，或该空间没有这个模型 |
| `HTTP 403 AccessDenied`，提示无模型权限 | 这把 Key 没有被授权调用所选模型。请账号所有者在控制台给 Key 加上该模型，不要换用别的 Key |
| `HTTP 403 Arrearage` | 账号欠费 |
| `HTTP 429 Throttling` | 限流。等一会儿再查或再提交，不要循环重试 |
| `HTTP 400 InvalidParameter` | 按消息改导演单；常见的是首尾帧与参考素材混用、编辑任务的时长或画幅不是 `auto` |
| `DataInspectionFailed` | 提示词或素材没通过内容审核。改写被拒的内容，不要原样重试 |
| `InvalidFile.*`、`InvalidURL` | 素材格式、大小、时长或地址不符合规格；公网地址必须能被直接下载 |
| 任务 `FAILED` | 看 `task.json` 里的 `error`，改后再提交 |
| `run` 等到超时仍是 `RUNNING` | 任务还在跑。用 `auteur status <task_id> --wait --out <目录>` 接着等，**不要重新提交** |
| 任务 `UNKNOWN` | 任务 id 超过 24 小时，结果已过期 |
