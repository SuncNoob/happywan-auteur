# 用法

[English](usage.md)

本文从零开始讲完整用法。字段的权威说明在 [plan.md](../skills/happywan-auteur/references/plan.md)，写法要点在 [craft.md](../skills/happywan-auteur/references/craft.md)，风格库在 [looks.md](../skills/happywan-auteur/references/looks.md)。

下文的 `auteur` 指下面任一种写法：

```bash
npx -y github:SuncNoob/happywan-auteur <命令>
```

```bash
node bin/auteur.mjs <命令>
```

## 目录

- [三个概念](#三个概念)
- [准备](#准备)
- [第一条视频](#第一条视频)
- [使用风格库](#使用风格库)
- [五种任务](#五种任务)
- [检查项一览](#检查项一览)
- [超过 45 秒的片子](#超过-45-秒的片子)
- [配合官方技能](#配合官方技能)
- [在各种 Agent 里用](#在各种-agent-里用)
- [在 Rakazo 里用](#在-rakazo-里用)
- [输出目录](#输出目录)
- [排错](#排错)

## 三个概念

1. **风格（look）**：一份美术配方，包含风格词、色彩、光线、质感，以及镜头、声音和避免项的默认值。风格库有 24 种，也可以自己写。
2. **导演单（plan）**：一个 JSON 文件，写下这条视频的全部决定。它是唯一的输入。
3. **检查（plan 命令）**：把导演单编译成提示词和接口请求，并在提交前找出问题。离线、免费、结果确定。

流程永远是：写导演单 → `auteur plan` → 看提示词、修问题 → `auteur run`。

## 准备

- Node.js 18 或更新版本。
- 一把能调用 HappyWan 的 API Key，与所用的接口地址对应。
- 接口地址。默认是无影 AI 网关 `https://wyaigw-route-cn-shanghai.wuyinggw.com`，配网关的 Key。想直接用阿里云百炼的 Key，就设 `HAPPYWAN_BASE_URL=https://dashscope.aliyuncs.com`；如果报 `Endpoint.AccessDenied`，改用这把 Key 的业务空间地址 `https://<WorkspaceId>.<地域>.maas.aliyuncs.com`。百炼的 Key 需要在可用模型里加上 `happywan`（或 `happywan-prime`），Key、地址和模型必须在同一地域。

```bash
export HAPPYWAN_API_KEY=<你的 Key>
```

已经有 `WUYINGWAN_KEY`（无影 AI 网关的 Key）时不用再设 `HAPPYWAN_API_KEY`，插件会直接读它。

用其他网关时，把 `HAPPYWAN_BASE_URL` 换成它的地址即可，只要它提供 `/api/v1/services/aigc/video-generation/video-synthesis` 和 `/api/v1/tasks/<id>` 这两个路径。

只做检查（`plan`、`looks`、`init`）不需要 Key。

## 第一条视频

**1. 打印一张起始导演单并保存**

```bash
auteur init --task text --look watercolor-fairytale > plan.json
```

**2. 把占位文字改成你的内容。** 一个完整的例子见 [examples/rain-alley.json](../examples/rain-alley.json)：30 秒、三个镜头的水彩童话短片。

**3. 检查**

```bash
auteur plan plan.json
```

输出分三段：编译出的提示词、将要提交的请求、问题列表。问题有三级：

- `✗ error`：不改掉就不能提交
- `! warn`：大概率影响效果，逐条看
- `· info`：脚本替你做的推断，例如任务类型

**4. 生成**

```bash
auteur run plan.json --out out/rain-alley
```

脚本每 15 秒打印一次任务状态，成功后在 `out/rain-alley/` 里得到 `video.mp4`。这一步按视频秒数计费。

**5. 复看，然后一次改一处。** 对照导演单逐项看：主体与事件、风格、镜头、声音、连续性。哪里不对就改导演单里对应的那一个字段，再 `plan`、再 `run`。常见问题改哪里，见 [craft.md 的对照表](../skills/happywan-auteur/references/craft.md#复看后怎么改)。

## 使用风格库

列出全部风格，或查看一种：

```bash
auteur looks
```

```bash
auteur looks hk-neon
```

在导演单里的四种用法：

```json
{ "look": "hk-neon" }
```

```json
{ "look": { "id": "hk-neon", "strength": "bold" } }
```

```json
{ "look": { "id": "wool-felt", "palette": "只用奶油白和砖红", "accent": { "id": "pop-collage", "on": "墙上的海报" } } }
```

```json
{ "look": { "lead": "蒸汽波拼贴动画", "palette": "粉紫与青绿", "light": "平光", "texture": "低像素与扫描线", "avoid": ["写实皮肤"] } }
```

- `strength`：`subtle` 表示在写实基础上轻度融入；`bold` 表示人物、道具、场景都用这一风格。成片风格不够明显时先调它。
- 写了 `palette`、`light`、`texture`、`camera`、`sound` 中的任一项，就覆盖风格库里的对应项。
- `accent` 用来混搭：主风格只有一个，另一种风格只落在 `on` 指定的对象上。这样两种风格不会搅在一起。
- 不写 `id` 就是完全自定义。`lead` 写一到三个风格词，放在提示词最前面。

风格只决定「怎么看起来、听起来」。`world.camera`、`world.sound` 写了就以它们为准，单个镜头里的 `camera`、`sound` 再细化。

### 24 种风格

| id | 名称 | 适合 |
| --- | --- | --- |
| `ink-wash` | 水墨留白 | 山水意境、武侠独行、诗词与节气 |
| `guofeng-flat` | 国风平涂 | 神话人物、国潮广告、武戏高光 |
| `cel-hardedge` | 硬边赛璐璐 | 角色 PV、游戏宣传、热血打斗 |
| `retro-shoujo` | 古早少女漫 | 情感短片、回忆段落、哥特童话 |
| `watercolor-fairytale` | 水彩童话 | 治愈故事、儿童内容、品牌温情片 |
| `wool-felt` | 羊毛毡定格 | 拟人小动物、睡前故事、节日短片 |
| `brick-miniature` | 积木微缩 | 产品趣味演示、科普步骤、城市微缩 |
| `paper-cut` | 剪纸皮影 | 节庆、民间故事、非遗题材 |
| `pop-collage` | 新波普拼贴 | 潮牌广告、音乐短片、年轻化产品 |
| `oil-impasto` | 油画厚涂 | 情绪风景、艺术短片、香氛与酒类 |
| `toon-3d` | 电影级3D动画 | 家庭向故事、吉祥物、品牌角色 |
| `aaa-render` | 3A游戏渲染 | 史诗预告、奇幻与科幻战斗 |
| `hk-neon` | 港风胶片 | 都市情绪片、夜市与茶餐厅、怀旧广告 |
| `noir-mono` | 黑白高反差 | 悬疑、侦探、对峙与独白 |
| `ccd-flash` | CCD直闪抓拍 | 派对、街拍、青春记录 |
| `dv-home` | DV家庭影像 | 家庭回忆、童年片段、伪纪录 |
| `soft-natural` | 自然光写实 | 生活化文戏、家庭与情感、纪实广告 |
| `cold-minimal` | 冷峻极简 | 科技产品、建筑空间、悬疑开场 |
| `dream-haze` | 轻盈梦幻 | 美妆与香氛、婚礼、梦境段落 |
| `cyber-rain` | 赛博雨夜 | 科幻短片、电竞与硬件广告、追逐戏 |
| `tilt-shift` | 移轴微缩 | 城市宣传、物流与园区、活动全景 |
| `macro-product` | 微距产品 | 数码、腕表、美妆与饮品 |
| `wuxia-realism` | 写实武侠 | 一对一打戏、追逐、江湖对峙 |
| `vlog-phone` | 手机Vlog | 生活记录、探店、好物分享 |

每种风格的完整配方见 [looks.md](../skills/happywan-auteur/references/looks.md)。

## 五种任务

任务类型按素材自动判断，也可以用 `task` 字段写明。

### text：只有文字

不写 `media`。见 [examples/rain-alley.json](../examples/rain-alley.json)。画幅默认 16:9。

### frames：首帧、尾帧

```json
{
  "title": "bloom",
  "look": "macro-product",
  "output": { "duration": 6 },
  "logline": "香水瓶从 @start 的合盖状态缓缓旋开，喷出一道细雾，停在 @end 的画面",
  "media": [
    { "id": "start", "src": "frames/closed.png", "role": "first_frame" },
    { "id": "end", "src": "frames/open.png", "role": "last_frame" }
  ],
  "shots": [
    { "len": 6, "action": "瓶盖顺时针旋开并抬起，一道细雾从喷嘴斜向右上方散开，雾里有一线逆光", "camera": "微距固定机位，浅景深", "sound": "{一声清脆的金属咔嗒}，随后是极轻的喷雾声" }
  ]
}
```

要点：首帧、尾帧各最多一张；只给其中一张也可以；**不能再带参考素材**；画幅默认跟随帧图。文字里的 `@start`、`@end` 会显示为「首帧图」「尾帧图」。

### reference：参考生视频

图片、视频、音频可以任意组合，总数上限为 50 张图、10 段视频、10 段音频。

```json
{
  "title": "umbrella",
  "look": "soft-natural",
  "output": { "duration": 10, "ratio": "9:16" },
  "logline": "雨天的花店门口，店员把伞递给没带伞的顾客",
  "media": [
    { "id": "clerk", "src": "refs/clerk.png", "use": "店员的外貌与发型", "ignore": "原图的服装和背景" },
    { "id": "shop", "src": "refs/shop.jpg", "use": "花店门口的布局与招牌位置，全片适用", "ignore": "原图中的行人" },
    { "id": "pass", "src": "https://example.com/pass.mp4", "use": "镜头2 里递伞的动作", "ignore": "视频里的人物、场景和原声" },
    { "id": "voice", "src": "refs/voice.wav", "use": "店员的说话音色", "ignore": "原台词" }
  ],
  "world": { "avoid": ["背景音乐"] },
  "shots": [
    { "len": 4, "action": "顾客站在 @shop 的屋檐下看着雨，店员 @clerk 从店里探出身", "camera": "平视中景，固定机位", "sound": "雨打在遮阳棚上的密集声" },
    { "len": 6, "cut": "动作切", "action": "店员把一把透明雨伞递过去，顾客愣了一下，接过伞并点头", "camera": "双人近景，浅景深", "lines": [{ "who": "店员", "how": "轻声，语速舒缓", "text": "拿着吧，明天再还。" }] }
  ]
}
```

编译后素材按类型各自编号：`@clerk` 是 `@图片1`，`@shop` 是 `@图片2`，`@pass` 是 `@视频1`，`@voice` 是 `@音频1`。每份素材的 `use` 都会出现在「参考素材绑定」里。

各类参考的 `use` 写法见 [plan.md 的对照表](../skills/happywan-auteur/references/plan.md#reference参考生视频)。包括：人物与场景、图里的局部、动作与运镜、白模预演、色彩光影与画风、宫格关键帧、故事板、商品详情图与说明书、音色与配乐、多段视频中间补齐。

本地文件怎么传：7 MB 以内的图片和音频随请求内嵌发送；更大的文件和本地视频需要临时上传，只有直接用百炼时才有（48 小时后自动删除）。**无影 AI 网关没有临时存储**，走网关时，视频以及超过 7 MB 的图片和音频都要先放到自己的对象存储，在 `src` 里填公网地址。

### edit：编辑已有视频

```json
{
  "title": "hat-swap",
  "logline": "只换帽子，其余不动",
  "media": [
    { "id": "src", "src": "https://example.com/source.mp4", "role": "source" },
    { "id": "hat", "src": "refs/hat.png", "use": "紫色毛线帽的款式与颜色" }
  ],
  "edits": [
    { "at": "镜头2", "change": "把戴眼镜男人的蓝色鸭舌帽换成 @hat 中的紫色毛线帽", "keep": "他的动作与台词" },
    { "at": "8–13s", "change": "运镜改为缓慢环绕这位男人" }
  ]
}
```

要点：

- 原片的 `role` 写 `source`。时长和画幅不用写，脚本会设为跟随原片；写了固定值会报错。
- `at` 可以是时间段、镜头号或事件。
- `change` 里用唯一特征指明被改的对象；用到参考图时写清取图里的什么。
- 默认保留原片其余的画面、动作、运镜、切点与声音；要改保留范围就写顶层的 `keep`。
- 想整体换风格：加上 `look`，它会作为「目标风格」写进提示词；只换某个对象或某个时段的风格，就写在对应的 `change` 里。

更多例子见 [examples/edit-style.json](../examples/edit-style.json)。

### extend：续写

```json
{
  "title": "walk-home",
  "logline": "女孩抱着小橘猫站起身，沿巷子走向亮着暖灯的家门，推门进屋",
  "media": [{ "id": "src", "src": "out/rain-alley/video.mp4", "role": "source" }],
  "extend": { "direction": "backward" },
  "output": { "duration": 8 }
}
```

- `backward`：从原片结尾往后接（默认）。`forward`：接在原片前面。`both`：两头都接，写 `before` 和 `after` 的秒数。
- 单向续写只输出新增的那一段，`duration` 是新增的秒数，只按新增部分计费。双向续写输出包含原片的完整片段，`duration` 是总长，按完整片段计费。
- 画幅跟随原片，不用写。
- 可以同时带人物参考图，帮助新片段里的人物保持一致。

## 检查项一览

`auteur plan` 会报出下面这些问题。`--json` 输出里每条都有 `level`、`code`、`message`。

### error：必须修

| code | 含义 |
| --- | --- |
| `duration`、`ratio`、`resolution`、`format` | 取值不在允许范围内 |
| `frames_mixed` | 首尾帧和参考素材同时出现 |
| `frames_missing`、`text_media`、`source_missing`、`reference_missing` | 素材与任务类型对不上 |
| `edit_duration`、`adaptive_ratio` | 编辑或续写任务写了固定时长或固定画幅 |
| `media_count`、`frame_count` | 素材数量超限 |
| `media_format`、`media_size` | 本地素材格式不支持，或超过大小上限 |
| `media_id`、`media_src`、`media_kind` | 素材的 id、路径或类型有问题 |
| `media_ref` | 文字里的 `@某某` 不是已声明的素材 id |
| `shot_time`、`shots_overflow` | 镜头时间段无效，或分镜超出总时长 |
| `look` | 风格 id 不存在 |
| `logline`、`edits`、`empty` | 缺少必须的内容 |
| `prompt_length` | 提示词超过 25000 字符 |

### warn：逐条看

| code | 含义 | 通常怎么改 |
| --- | --- | --- |
| `speech_density` | 台词在镜头时长内说不完（中文 10 字/秒，英文 5 词/秒） | 缩短台词或加长镜头 |
| `shots_short` | 分镜提前结束，后面的时间没有安排 | 加一个镜头，或缩短总时长 |
| `shot_gap` | 相邻镜头的时间没接上 | 对齐时间 |
| `media_unbound` | 有素材没说明用途 | 补 `use`，或在文字里用 `@id` 引用 |
| `media_missing` | 本地素材文件找不到 | 改路径；路径相对于导演单所在目录 |
| `vague_words` | 用了「电影感」「8K」之类的笼统词 | 换成具体的画面特征 |
| `audio_off` | 关了音轨却写了台词或声音 | 打开音轨或删掉声音描述 |
| `shot_empty` | 某个镜头没有内容 | 补上 `action` |
| `model` | 模型名不认识 | 确认拼写 |

## 超过 45 秒的片子

一次生成最长 45 秒。更长的片子每段写一张导演单，放进同一个文件夹，文件名按播放顺序排（`01.json`、`02.json`……），用 `chain` 一起跑：

```bash
auteur chain plans --out out/film
```

**尾帧接力。** 下一段开头就是上一段最后那个画面接着拍时，下一段的首帧写成 `after:` 加上一段的文件名，chain 会等上一段完成、取它的尾帧作首帧：

```json
{ "media": [{ "id": "prev", "src": "after:01", "role": "first_frame" }] }
```

段落交界本来就是切镜时不要接力：写清这一段开始时的状态，带参考图提交，这些段会同时跑。接力的段只能一段等一段，接力链越短，整部片子越快。首尾帧不能和参考素材一起用，接力段的人物外观只靠首帧和 `world.subjects` 的文字保持，所以每隔几段放一段带参考图的重新定住外观。每一段用同一个 `look` 和同样的 `world`。

chain 把进度记在输出目录的 `chain.json`，再运行一次同一条命令会接着上次继续，不会重复提交；加 `--no-wait` 时只推进一轮就返回，适合单条命令有时长上限的机器人。全部成功后用输出目录里的 `concat.txt` 拼接：`ffmpeg -f concat -safe 0 -i concat.txt -c copy film.mp4`。

**续写。** 用 `extend` 任务以上一段成片为原片往后接，可以带人物参考图。单向续写只输出新增的一段，最后把各段按顺序拼起来（例如用 ffmpeg 的 concat）。

两种接法都一样：每段结尾停在稳定的画面上（人物站定、镜头落幅），下一段更容易接上。

## 配合官方技能

HappyWan 官方的两个技能从官网安装：

```bash
npx --yes skills@latest add "https://www.happywan.cn/" --skill happywan-pe --yes
```

```bash
npx --yes skills@latest add "https://www.happywan.cn/" --skill happywan-clay-render --yes
```

- **happywan-pe**（提示词优化）：导演单负责结构和检查，`happywan-pe` 擅长措辞。让 Agent 用它打磨 `action`、`camera`、`sound`、`lines[].how` 这些文字字段，再回到 `auteur plan` 检查。
- **happywan-clay-render**（白模预演）：需要精确控制站位、走位和运镜时，先让 Agent 用它做一段白模视频，再写一张 `reference` 导演单：白模视频的 `use` 写「动作、站位与运镜」，并说明白模里各种颜色的人偶对应谁；人物和场景另给参考图；时长建议 `auto`。

## 在各种 Agent 里用

### Claude Code

```text
/plugin marketplace add SuncNoob/happywan-auteur
/plugin install happywan-auteur@happywan-auteur
```

之后可以直接说需求，或用命令：

```text
/auteur 拍一条 15 秒竖屏的羊毛毡定格动画：小绵羊在天文台等月亮，等不到就拿圆饼干当月亮
```

Agent 会选风格、写导演单、运行检查，把提示词和设置给你确认后再生成。MCP 工具（`auteur_looks`、`auteur_plan`、`auteur_generate`、`auteur_status`）随插件一起启用；它们读取启动 Claude Code 时的环境变量。

### Codex、Cursor、Cline、Amp 等

```bash
npx --yes skills@latest add SuncNoob/happywan-auteur --skill happywan-auteur --yes
```

技能装好后，Agent 通过 `npx -y github:SuncNoob/happywan-auteur` 运行脚本。

### 任意 MCP 客户端

注册一个 stdio 服务：

```json
{
  "mcpServers": {
    "happywan-auteur": {
      "command": "npx",
      "args": ["-y", "github:SuncNoob/happywan-auteur", "mcp"],
      "env": { "HAPPYWAN_API_KEY": "<你的 Key>" }
    }
  }
}
```

| 工具 | 作用 | 计费 |
| --- | --- | --- |
| `auteur_looks` | 列出风格或返回一种 | 否 |
| `auteur_plan` | 检查导演单，返回提示词、请求和问题 | 否 |
| `auteur_generate` | 提交导演单，默认立即返回任务 id | **是** |
| `auteur_status` | 查询任务；给了 `out` 且已成功时下载成片 | 否 |

### 没有命令行的 Agent

把 `SKILL.md` 和 `references/` 交给它即可。它会按 `run.md` 的「无命令行环境」一节手写同样结构的提示词并逐条自查，然后把「提示词正文」和「生成设置」交给你，或交给环境里能调用 HappyWan 的工具。

## 在 Rakazo 里用

**1. 安装插件。** 打开 **Integrations**，选 **+ → From GitHub**，粘贴 `https://github.com/SuncNoob/happywan-auteur`，点 **Preview**。预览里会有两项技能：`happywan-auteur`（含五份参考文件）和 `/auteur` 命令，没有被跳过的部分。添加后所有机器人都能用。

**2. 给机器人网关的 Key。** 插件默认走无影 AI 网关，直接读命令行里的 `$WUYINGWAN_KEY`。保管库里已有命令变量 `wuyingwan_key` 就不用再做什么。没有时对机器人说：

```text
请保存一个命令变量：wuyingwan_key
```

它会弹出一张受保护的卡片，填入网关的 Key，值不会出现在对话和模型输入里。不要给机器人另设 `HAPPYWAN_API_KEY` 或 `HAPPYWAN_BASE_URL`，它们会盖过网关的默认设置。

**3. 确认机器人的电脑有 Node 18+。** 没有就让它装一个。电脑访问 GitHub 慢时，让它只下载两个文件放进同一个目录：

```text
https://cdn.jsdelivr.net/gh/SuncNoob/happywan-auteur@main/bin/auteur.mjs
https://cdn.jsdelivr.net/gh/SuncNoob/happywan-auteur@main/skills/happywan-auteur/references/looks.json
```

然后用 `node auteur.mjs <命令>` 运行。

**4. 开始用。**

```text
/auteur 用港风胶片的风格拍一条 20 秒横屏短片：夜里的茶餐厅，两个人为最后一份西多士僵持
```

机器人会先给出提示词、设置和素材清单，等你同意后才提交。成片保存在它电脑的输出目录里，再作为文件发给你。

机器人的单条命令有时长上限，`run` 的等待会被中途截断，任务本身不受影响。技能里已写明这种情况下用 `run --no-wait` 提交、再用 `status` 查询，不重新提交。

给机器人写固定指令时，建议加上这几条，让它按步骤执行：

```text
做视频时使用 happywan-auteur 技能。
1. 每次都先运行 auteur plan，有 error 不得提交。
2. 提交前把提示词、模型、时长、画幅、分辨率发给我，等我回复「生成」。
3. 用 auteur run --no-wait 提交，再用 auteur status <任务id> --out <目录> 每 30 秒查一次，不得重新提交。长片用 auteur chain <文件夹> --out <目录> --no-wait，每 1–2 分钟运行一次，直到 finished 为 true。
4. 失败时把 task.json 里的 error 原文发给我，然后停止。
```

## 输出目录

`auteur run plan.json --out out/名字` 之后：

| 文件 | 内容 |
| --- | --- |
| `plan.json` | 提交时的导演单，原样保存 |
| `prompt.txt` | 编译出的提示词 |
| `request.json` | 请求体；内嵌的素材数据已省略 |
| `task.json` | 任务 id、状态、用量、检查时的问题列表 |
| `video.mp4` | 成片（`format` 为 `mov` 时是 `video.mov`） |
| `last_frame.jpg` | 尾帧，仅当 `output.lastFrame` 为 `true` |

不写 `--out` 时目录是 `out/<title>-<时间>`。把整个目录留着，就能复现这条视频或在它的基础上改。

成片地址和任务 id 在服务端只保留 24 小时，所以脚本在成功后立即下载。

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| `Set HAPPYWAN_API_KEY …` | 没设置 Key |
| 默认地址上报 `HTTP 401` | 这不是无影 AI 网关的 Key。用百炼的 Key 时，设 `HAPPYWAN_BASE_URL=https://dashscope.aliyuncs.com` |
| `HTTP 403 Endpoint.AccessDenied` | 这把百炼 Key 不在当前地址上提供服务。把 `HAPPYWAN_BASE_URL` 在 `https://dashscope.aliyuncs.com` 和业务空间地址之间换一下 |
| `… needs a temporary upload, which this address does not offer` | 网关没有临时存储。把文件放到公网地址，在 `src` 里填这个地址 |
| `HTTP 401 InvalidApiKey` | Key 不对，或 Key 和地址不在同一地域 |
| `HTTP 401 NOT AUTHORIZED`、`HTTP 404` | WorkspaceId 不对，或该空间没有这个模型 |
| `HTTP 403 AccessDenied`，提示无模型权限 | 这把 Key 没有被授权调用所选模型。在控制台把模型加进 Key 的可用模型 |
| `HTTP 403 Arrearage` | 账号欠费 |
| `HTTP 429 Throttling` | 限流，等一会儿 |
| `HTTP 400 InvalidParameter` | 按消息改导演单 |
| `DataInspectionFailed` | 提示词或素材没通过内容审核，改写后再试 |
| `InvalidFile.*`、`InvalidURL` | 素材不符合规格，或公网地址无法直接下载 |
| 任务 `FAILED` | 看 `task.json` 的 `error` |
| 等到超时还是 `RUNNING` | 用 `auteur status <task_id> --wait --out <目录>` 接着等，不要重新提交 |
| 任务 `UNKNOWN` | 任务 id 已超过 24 小时 |
| `looks.json not found` | 单独下载脚本时，把 `looks.json` 放在它旁边 |
