# happywan-auteur

[English](README.md)

面向 [HappyWan](https://www.happywan.cn/) 的「导演单」式视频生成插件：有美术风格、可检查、可复现，任何 Agent 都能用。

一条视频只描述一次，写成一张**导演单**（一个 JSON 文件）：从风格库里选一种美术风格，写清世界设定，逐镜写时间、镜头、声音和台词，并说明每份参考素材用来做什么。运行脚本把它编译成 HappyWan 的提示词和接口请求，并在花钱之前离线检查。同一张导演单永远编译出同一条提示词，所以结果可以复现，也可以一次只改一个决定。

本项目是独立的开源项目，与阿里巴巴及 HappyWan 团队无隶属或背书关系。

## 里面有什么

| 部分 | 作用 |
| --- | --- |
| 风格库 | 24 种美术风格（水墨留白、硬边赛璐璐、羊毛毡定格、港风胶片、黑白高反差、新波普拼贴……）。每种是一份配方：风格词、色彩、光线、质感、镜头、声音、要避免的东西。中英双语。 |
| 导演单 | 一条视频一个 JSON。覆盖 HappyWan 的五种任务：文生视频、首尾帧、参考生视频（最多 50 张图、10 段视频、10 段音频）、视频编辑、视频续写。 |
| `auteur plan` | 离线、免费。编译出提示词和请求，并指出会失败的地方：首尾帧与参考素材混用、编辑任务写了固定时长、分镜超出总时长、台词在镜头时长内说不完、素材没说明用途、笼统词。 |
| `auteur run` | 只提交一次，轮询，保存成片（以及用于接力的尾帧）。超时不会重复提交。 |
| Agent 技能 | `skills/happywan-auteur`：Agent 遵循的流程，以及写法、导演单字段、运行方式三份参考。纯文字说明，能读技能的地方都能装。 |
| MCP 服务 | 同样的四个操作，以 stdio 工具提供。 |

运行脚本只有一个文件、零依赖（`bin/auteur.mjs`，Node 18+）。

## 快速开始

不用安装。先看风格库，再编译自带的示例：

```bash
npx -y github:SuncNoob/happywan-auteur looks
```

```bash
git clone https://github.com/SuncNoob/happywan-auteur && cd happywan-auteur && node bin/auteur.mjs plan examples/rain-alley.json
```

要真正生成，设置一把无影 AI 网关（默认地址）的 Key，并确认它能调用这个模型：

```bash
export HAPPYWAN_API_KEY=<你的 Key>
```

```bash
node bin/auteur.mjs run examples/sheep-moon.json --out out/sheep-moon
```

`run` 按生成的视频秒数计费。`plan`、`looks`、`init` 免费，也不需要 Key。

## 一张导演单

```json
{
  "title": "rooftop-cat",
  "look": { "id": "wool-felt", "strength": "bold" },
  "output": { "duration": 10, "ratio": "9:16" },
  "logline": "一只橘猫在厨房偷鱼被主人抓个正着，最后乖乖把鱼推回盘子",
  "media": [
    { "id": "cat", "src": "refs/cat.png", "use": "橘猫的毛色与体型", "ignore": "原图背景" }
  ],
  "world": { "scene": "傍晚的厨房，窗光照在餐桌上", "avoid": ["背景音乐"] },
  "shots": [
    { "len": 4, "beat": "中速", "action": "@cat 从桌沿跳上餐桌，叼住一条鱼往桌边拖", "camera": "平视全身中景，随鱼向左短距离平移" },
    { "len": 3, "beat": "快", "cut": "视线切", "action": "主人拎着购物袋站在门框里，低头盯着它", "camera": "猫的视线高度仰拍，固定机位", "sound": "{购物袋窸窣一声}，随后一片安静" },
    { "len": 3, "beat": "慢", "action": "橘猫慢慢松口，用前爪把鱼推回盘子中央，端正坐好，朝镜头眨了眨眼", "camera": "对称构图，上半身中近景，固定机位" }
  ]
}
```

编译时 `@cat` 变成 `@图片1`；风格提供「美学」一行以及镜头、声音、避免项的默认值；分镜变成带时间的镜头段落。全部字段见 [plan.md](skills/happywan-auteur/references/plan.md)，完整用法见 [docs/usage.zh-CN.md](docs/usage.zh-CN.md)。

## 装进你的 Agent

| Agent | 做法 |
| --- | --- |
| Claude Code | `/plugin marketplace add SuncNoob/happywan-auteur`，再 `/plugin install happywan-auteur@happywan-auteur`。得到技能、`/auteur` 命令和 MCP 工具。 |
| Codex、Cursor、Cline、Amp 等能读技能的 Agent | `npx --yes skills@latest add SuncNoob/happywan-auteur --skill happywan-auteur --yes` |
| Rakazo | Integrations → **+** → **From GitHub** → 粘贴 `https://github.com/SuncNoob/happywan-auteur` → Preview → 添加技能。见 [用法文档](docs/usage.zh-CN.md#在-rakazo-里用)。 |
| 任意 MCP 客户端 | 注册一个 stdio 服务：命令 `npx`，参数 `-y github:SuncNoob/happywan-auteur mcp`，并在其环境里设置 `HAPPYWAN_API_KEY`。 |
| 其他 | 把 `skills/happywan-auteur/SKILL.md` 和 `references/` 目录交给 Agent。没有命令行时，它按 `run.md` 里的清单手写并自查同样结构的提示词。 |

### 官方 HappyWan 技能

HappyWan 官方发布了两个技能，和本插件配合很好，需从官网单独安装：

```bash
npx --yes skills@latest add "https://www.happywan.cn/" --skill happywan-pe --yes
```

```bash
npx --yes skills@latest add "https://www.happywan.cn/" --skill happywan-clay-render --yes
```

`happywan-pe` 用来打磨提示词措辞，可用在导演单的文字字段上。`happywan-clay-render` 用来制作白模预演视频，把它作为 `reference` 任务里的一份视频素材，`use` 写「动作、站位与运镜」。两者都不是必需的，本仓库也不转载它们。

## 命令

| 命令 | 作用 | 计费 |
| --- | --- | --- |
| `auteur looks [id] [--lang en] [--md]` | 列出风格，或查看一种 | 否 |
| `auteur init [--task T] [--look ID]` | 打印一张起始导演单 | 否 |
| `auteur plan <文件\|-> [--json]` | 检查导演单，显示提示词与请求 | 否 |
| `auteur run <文件\|-> [--out 目录] [--no-wait] [--timeout 分钟]` | 提交、等待、保存成片 | **是** |
| `auteur status <task_id> [--wait] [--out 目录]` | 查询任务，成功后保存成片 | 否 |
| `auteur chain <文件\|文件夹> [--out 目录] [--no-wait] [--parallel N]` | 按顺序跑多段长片；`after:<段名>` 用那一段的尾帧作首帧；可断点续跑 | **是** |
| `auteur mcp` | 以 MCP（stdio）提供工具 | — |

这里的 `auteur` 指 `node bin/auteur.mjs` 或 `npx -y github:SuncNoob/happywan-auteur`。

## 配置

| 变量 | 含义 |
| --- | --- |
| `HAPPYWAN_API_KEY` | 对应接口地址、有模型调用权限的 API Key。未设置时依次读 `WUYINGWAN_KEY`（无影 AI 网关的 Key）、`DASHSCOPE_API_KEY`。 |
| `HAPPYWAN_BASE_URL` | 接口地址的主机部分，默认是无影 AI 网关 `https://wyaigw-route-cn-shanghai.wuyinggw.com`。直接用阿里云百炼的 Key 时设为 `https://dashscope.aliyuncs.com`，Key 只在业务空间地址上可用时设为 `https://<WorkspaceId>.<地域>.maas.aliyuncs.com`。提供相同路径的其他网关也可以。 |
| `HAPPYWAN_WORKSPACE_ID`、`HAPPYWAN_REGION` | 没设接口地址时用它们拼出地址，地域默认 `cn-beijing`。 |
| `HAPPYWAN_UPLOAD_BASE_URL` | 本地大文件临时上传所用的地址，默认与接口地址相同。无影 AI 网关没有临时存储：走网关时，视频以及超过 7 MB 的图片和音频都要填公网地址。 |

Key 只从环境变量读取，不会写进输出目录，报错信息里也会被去掉。

## 哪些验证过，哪些没有

- 导演单编译、各项检查、请求结构、轮询、下载、上传流程和 MCP 服务，都有离线测试覆盖（用本地模拟的接口，`npm test`）。
- 请求结构依据已公开的 HappyWan 接口文档。
- 插件文件通过了 Rakazo 的插件预览解析器和 Claude Code 的 `plugin validate`。
- 2026-12-08 在真实接口上跑通：文生视频导演单（[examples/sheep-moon.json](examples/sheep-moon.json)，`happywan-prime`，5 秒、720P、16:9，带声音并返回尾帧）经默认地址完成提交、轮询和下载，约两分钟出片。成片里的三帧：

  ![羊毛毡小绵羊举起圆饼干和月亮比较的三帧画面](docs/media/sheep-moon.jpg)

- 其余四种任务同一天也在真实接口上跑过，均为 480P、`happywan-prime`，全部一次提交成功：
  - **首尾帧**：本地图片作首帧（随请求内嵌），4 秒。成片第一帧与给定图片一致。
  - **参考**：一张参考图加一段参考音频（均内嵌），9:16，4 秒。角色在新场景里保持了外观。
  - **编辑**：本地原片（临时上传），全片把围巾改色，并在 3–5 秒加一颗流星。其余内容保持不变。
  - **续写**：同一原片向后接 4 秒。成片只有新增的一段，从原片结尾接起。

  上排首尾帧，中排续写，下排编辑：

  ![首尾帧、续写、编辑三条测试成片的画面](docs/media/live-tasks.jpg)

  四条耗时在一到五分钟之间。编辑和续写返回的用量把原片时长也算在内（这里分别是 10 秒和 9 秒）。
- 2026-12-09：无影 AI 网关已支持 `happywan` 和 `happywan-prime`，现在是默认地址。一条 2 秒的文生视频导演单经网关完整跑通（提交、轮询、下载），约一分钟。网关没有临时上传，走网关时本地视频要改用公网地址。
- **尚未在真实接口上跑过：** 用参考视频控制动作或运镜、尾帧以及首尾帧同时使用、向前和双向续写、`.mov` 输出、`chain` 命令（只做过离线测试）、超过 7 MB 的图片或音频，以及业务空间地址（测试用的 Key 在该地址上被拒绝）。

## 开发

```bash
npm test
```

```bash
npm run looks
```

`npm run looks` 从 `looks.json`（风格库的唯一数据源）重新生成 `looks.md` 和 `looks.en.md`，两者过期时测试会失败。新增风格：在 `looks.json` 里加一项，每个字段中英文都要写。

## 许可

Apache-2.0。HappyWan 是其所有者的商标。
