---
name: happywan-auteur
description: 用 HappyWan 生成或编辑有明确美术风格、可控可复现的视频。Use when the user wants an art-directed video from HappyWan (text, first/last frame, image/video/audio references, video edit or extension) and you can either run commands or hand over a ready prompt. 把想法写成一张「导演单」（JSON），套用风格库里的一种美术风格，离线检查后再提交生成，并按检查清单复看成片。仅咨询价格、配额或接口报错时直接回答，不使用本技能。
license: Apache-2.0
metadata:
  version: 0.1.0
  homepage: https://github.com/SuncNoob/happywan-auteur
---

# HappyWan Auteur · 导演单

把一个想法做成一条**风格明确、每个决定都写在纸面上**的 HappyWan 视频。做法是先写一张导演单（一个 JSON 文件），由 `auteur` 脚本把它编译成提示词和接口请求，并在花钱之前查出会失败的地方。

本技能的文件：

- `references/looks.md`：风格库，24 种美术风格，每种给出风格词、色彩、光线、质感、镜头、声音和要避免的东西（英文版 `references/looks.en.md`，数据源 `references/looks.json`）
- `references/plan.md`：导演单的全部字段、五种任务的写法、与接口参数的对应
- `references/craft.md`：镜头、光影、表演、动作、声音的写法与可用词
- `references/run.md`：怎么运行（命令行、MCP、Rakazo、无命令行环境）、环境变量、超过 45 秒的做法、报错处理

运行脚本 `auteur` 是仓库里的 `bin/auteur.mjs`（零依赖，Node 18+），不随技能文件安装：用 `npx -y github:SuncNoob/happywan-auteur <命令>` 直接运行，其余方式见 `references/run.md`。

## 硬性规则

1. **先 `plan` 后 `run`。** `plan` 离线、免费；`run` 按生成秒数计费。`plan` 有 error 时不得提交。
2. **提交前给用户看三样东西并等到明确同意**：编译出的提示词、生成设置（模型、时长、画幅、分辨率）、所用素材清单。用户已在本轮明确说过「直接生成」时不必再问。
3. **不重复提交。** 任务超时或网络中断时，用 `status <task_id> --wait` 接着等；同一张导演单只在上一次任务确认失败后才再次提交。
4. **不改用户定下的东西。** 用户指定的人物、台词原文、时长、画幅、素材用途照写；只在用户留白的地方做设计。
5. **一种主风格。** `look` 只选一个；需要混搭时用 `accent` 指明另一种风格只用在哪个对象上。
6. 密钥只从环境变量读取，不写进导演单、提示词或聊天。

## 流程

### 1. 确认要拍什么

从用户的话和素材里取出：主体、地点、事件的先后与结果、台词原文、时长、画幅、素材各自的用途。只有缺了下面任一项且无法从上下文判断时才问，一次问完：

- 成片时长（2–45 秒的整数，或交给模型判断）
- 画幅（16:9、9:16、1:1、4:3、3:4、21:9，或跟随素材）
- 每份素材用来参考什么

任务类型按素材判断，不用问：没有素材是 `text`；有首帧或尾帧图是 `frames`；有参考图、参考视频或参考音频是 `reference`；改一段已有视频是 `edit`；把一段视频往前或往后接着拍是 `extend`。

### 2. 选风格

读 `references/looks.md`。用户已说出风格时，选最接近的一种；没说时，按题材从「适合」一栏挑 3 种，各用一句话说明成片会是什么样，让用户选。选定后：

- 整体更浓或更淡：`"look": { "id": "…", "strength": "bold" }`（`subtle`、`standard`、`bold`）
- 改其中一项：在 `look` 里直接写 `palette`、`light`、`texture`、`camera`、`sound` 覆盖
- 局部混搭：`"accent": { "id": "另一种风格", "on": "只用在哪个对象上" }`
- 风格库里没有：不写 `id`，自己填 `lead`（一到三个风格词）和上面几项

### 3. 写导演单

按 `references/plan.md` 的字段写一个 JSON 文件。写法遵守 `references/craft.md`，其中最要紧的五条：

- `logline` 一句话：谁，在哪儿，经历了什么，最后看到什么
- 每个镜头写三件事：在哪儿拍、画面里发生什么、怎么拍；景别跟着对象写（「手部特写」而不是「特写」）
- 动作按先后写出起因、过程和可见的结果；关键的一两个动作详写，其余概括
- 声音写清谁、发出什么、听起来怎样、什么时候；台词中文每秒不超过 10 字，英文每秒不超过 5 词
- 素材用 `@素材id` 引用，并在 `use` 里写清参考什么、`ignore` 里写清不要什么

可先打印一张起始模板再改：`auteur init --task reference --look ink-wash`。

已安装官方技能时配合使用：`happywan-pe` 用来打磨导演单里的文字字段（镜头、表演、声音的措辞）；`happywan-clay-render` 用来先做白模预演，做好的白模视频作为 `reference` 任务里的一份视频素材，`use` 写「动作、站位与运镜」。两者都不是必需的。

### 4. 检查

```bash
auteur plan plan.json
```

- `✗ error`：必须改到没有为止
- `! warn`：逐条处理；确实是有意为之的可以保留，并在给用户的说明里提一句
- 输出里的提示词和请求就是将要提交的内容

### 5. 生成

按硬性规则 2 得到同意后：

```bash
auteur run plan.json --out out/<名字>
```

脚本每 15 秒查询一次，成功后把 `video.mp4`（以及要求返回尾帧时的 `last_frame.jpg`）存进输出目录，同目录还有 `prompt.txt`、`request.json`、`task.json`。生成通常要几分钟。

### 6. 复看与修改

拿到成片后逐项对照导演单：

1. 主体与事件：人物、道具、事件顺序和结尾是否与导演单一致
2. 风格：风格词、色彩、光线、质感是否到位，有没有混入要避免的东西
3. 镜头：景别、运镜、切点是否按分镜发生
4. 声音：台词是否说完、口型是否对上、有没有多余的字幕或配乐
5. 连续性：跨镜头的人物外观、道具归属、位置朝向是否一致

有偏差时**一次只改一处**再生成，改法见 `references/craft.md` 末尾的对照表。只需要改成片中的一小段时，优先用 `edit` 任务改原片，而不是整条重来。

## 没有命令行时

读 `references/run.md` 的「无命令行环境」一节：按 `references/plan.md` 的编译规则手写出同样结构的提示词，逐条自查该节的检查清单，然后把提示词和设置交给当前环境里能调用 HappyWan 的工具，或交给用户。
