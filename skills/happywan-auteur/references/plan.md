# 导演单（plan）字段

导演单是一个 JSON 文件。`auteur plan` 把它编译成提示词和接口请求；`auteur run` 提交它。下面是全部字段，除标注「必填」的以外都可省略。

## 顶层

| 字段 | 取值 | 说明 |
| --- | --- | --- |
| `title` | 字符串 | 输出目录名的来源 |
| `lang` | `zh`（默认）、`en` | 提示词骨架和风格库文字的语言。台词按你写的原文输出 |
| `model` | `happywan`（默认）、`happywan-prime` | prime 完成更快，能力相同 |
| `task` | `text`、`frames`、`reference`、`edit`、`extend` | 省略时按素材判断 |
| `look` | 风格 id，或对象 | 见下 |
| `logline` | 字符串，`edit` 以外必填 | 一句话概要 |
| `output` | 对象 | 见下 |
| `media` | 数组 | 见下 |
| `world` | 对象 | 贯穿全片的设定 |
| `shots` | 数组 | 分镜 |
| `edits` | 数组，`edit` 任务必填 | 逐条修改 |
| `keep` | 字符串 | `edit` 任务里全片保留什么；默认保留其余画面、动作、运镜、切点与声音 |
| `extend` | 对象 | 续写方向 |
| `notes` | 字符串 | 原样追加到提示词末尾 |
| `prompt` | 字符串 | 写了它就不再编译，直接用它作提示词（仍会替换 `@id` 并做检查） |

## output

| 字段 | 取值 | 默认 |
| --- | --- | --- |
| `duration` | 2–45 的整数，或 `"auto"` | 分镜都写了时间时取分镜总长，否则 `auto` |
| `ratio` | `16:9`、`4:3`、`1:1`、`3:4`、`9:16`、`21:9`，或 `"auto"` | `text` 任务 `16:9`，其余 `auto`（跟随素材） |
| `resolution` | `480P`、`720P`、`1080P` | `720P` |
| `audio` | 布尔 | `true` |
| `format` | `mp4`、`mov` | `mp4` |
| `lastFrame` | 布尔 | `false`。为 `true` 时另存一张尾帧图，用来接下一段 |
| `watermark` | 布尔 | `false` |
| `subtitles` | 布尔 | `false`。为 `false` 时提示词里自动加上「避免画面字幕与水印」 |

## look

写风格 id 的字符串，或写对象：

```json
{
  "id": "wool-felt",
  "strength": "bold",
  "palette": "只用奶油白和砖红",
  "accent": { "id": "pop-collage", "on": "墙上的海报" },
  "avoid": ["真人面孔"]
}
```

`strength`：`subtle`（轻度融入，以写实为基础）、`standard`、`bold`（人物、道具、场景都用这一风格）。`lead`、`palette`、`light`、`texture`、`camera`、`sound` 任一项写了就覆盖风格库的对应项。不写 `id` 时这几项全由你提供。

风格的 `camera` 和 `sound` 只是全片默认值：`world.camera`、`world.sound` 写了就以它们为准，单个镜头里的 `camera`、`sound` 再细化。

## media

每个元素：

| 字段 | 说明 |
| --- | --- |
| `id` | 字母开头的短名，文字里用 `@id` 引用 |
| `src` | 本地路径（相对导演单所在目录）、`http(s)://` 地址、`oss://` 地址或 data URI；在 `chain` 里，首帧可写 `after:<段名>`，表示用那一段的尾帧 |
| `kind` | `image`、`video`、`audio`；能从扩展名看出时不用写 |
| `role` | `reference`（默认）、`first_frame`、`last_frame`、`source`（被编辑或被续写的原片） |
| `use` | 这份素材参考什么、用在谁身上、用在哪些镜头 |
| `ignore` | 这份素材里不要沿用什么 |

编译时 `@id` 会换成模型认识的编号：图片、视频、音频各自按在 `media` 里出现的顺序编号，即 `@图片1`、`@视频1`、`@音频1`（英文为 `@Image1`、`@Video1`、`@Audio1`）。首帧图和尾帧图不参与编号，文字里显示为「首帧图」「尾帧图」。

规格上限：图片最多 50 张，单张不超过 30 MB，边长 240–8000 像素；视频最多 10 段，每段 2–45 秒且合计不超过 45 秒，单段不超过 200 MB，24–60 fps，MP4 或 MOV；音频最多 10 段，每段 2–45 秒且合计不超过 45 秒，单段不超过 15 MB，WAV 或 MP3。脚本检查数量、格式和文件大小；时长、帧率和像素尺寸请自行确认。

本地文件的传法：7 MB 以内的图片和音频直接随请求发送；更大的文件和所有本地视频需要临时上传，只有直接用百炼时才有（保存 48 小时）。默认的无影 AI 网关没有临时存储，走网关时，视频以及超过 7 MB 的图片和音频都要放到自己的对象存储并填公网地址。

## world

| 字段 | 说明 |
| --- | --- |
| `scene` | 地点、时间、天气、空间关系 |
| `subjects` | 数组，每项 `name`、`desc`（身份、外貌、服装、道具）、`voice`（性别年龄、音色、语种口音） |
| `sound` | 全片的声音基调：环境音、配乐、主次关系 |
| `camera` | 全片的镜头要求：一镜到底、固定机位、手持为主等 |
| `consistency` | 跨镜头必须一致的东西 |
| `avoid` | 数组，全片不要出现的画面、声音或效果 |

## shots

每个元素是一个镜头：

| 字段 | 说明 |
| --- | --- |
| `len` 或 `time` | `len` 是这一镜的秒数；`time` 是 `[开始, 结束]`。要么每镜都写，要么都不写 |
| `title` | 镜头小标题 |
| `beat` | 节奏说明，如「快」「顿」「先压后放」 |
| `cut` | 与上一镜怎么接：硬切、动作切、遮挡转场等，写在这一镜 |
| `action` | 画面里谁做了什么，按先后写 |
| `camera` | 机位、景别、运镜的起幅与落幅、景深 |
| `sound` | 这一镜的音效、环境声、配乐变化。音效可用 `{…}` 包起来 |
| `lines` | 数组，每项 `who`、`how`（语气、语速、音量）、`text`（原文）、`kind` |

`lines[].kind`：`sync`（默认，画面里开口说）、`inner`（内心独白，不对口型）、`vo`（旁白，不需要 `who`）、`sing`（唱）。

## 五种任务

### text：文生视频

不带 `media`。`logline`、`world`、`shots` 写全即可。

### frames：首帧、尾帧

`media` 里只放 `role` 为 `first_frame`、`last_frame` 的图片，各最多一张。**不能和参考素材一起提交。** 画幅建议 `auto`，跟随帧图。两张图画幅不同时以第一张为准。

```json
{ "media": [{ "id": "a", "src": "start.png", "role": "first_frame" }, { "id": "b", "src": "end.png", "role": "last_frame" }] }
```

### reference：参考生视频

图片、视频、音频任意组合。每份素材都要在 `use` 里说清职责。常见用法：

| 想参考什么 | `use` 怎么写 |
| --- | --- |
| 人物或物品外观 | 「女主的外貌与发型」，`ignore`「原图的服装和背景」 |
| 图里的局部 | 「图中左二穿衬衫的老人」「人物身上的外套」 |
| 场景 | 「巷子的布局与建筑质感，全片适用」 |
| 动作、表情、运镜、剪辑节奏 | 「镜头2 里递伞的动作」，`ignore`「视频里的人物、场景和原声」 |
| 白模预演 | 「动作、站位与运镜」，并写明白模里各色人偶对应谁 |
| 色彩、光影、画风、材质、字体 | 「全片的色彩与光影」「披肩的材质、纹理和颜色」 |
| 宫格关键帧 | 「四格依次作为镜头1到镜头4的关键帧，严格对齐」 |
| 故事板、漫画 | 「提供镜头顺序和大致构图，不采用线稿画风和文字标注」 |
| 商品详情图、说明书、海报 | 「产品外观与全部卖点」「安装步骤与零件」 |
| 音色、台词、音效、配乐 | 「女孩的说话音色，不使用原台词」「全片的背景音乐」（配乐时长要与成片相同） |
| 多段视频中间补齐 | 每段写「第 N 段」，`logline` 写清每处接缝缺什么 |

白模和音频驱动的任务，时长建议 `auto`。

### edit：编辑视频

原片的 `role` 写 `source`。时长和画幅必须是 `auto`，成片跟随原片（可能短 0.2 秒以内）。`edits` 每项：

| 字段 | 说明 |
| --- | --- |
| `at` | 改哪里：时间段（`0–5s`、`20s`）、镜头（`镜头3`）或事件（`男人站起身时`） |
| `change` | 改成什么。指明被改对象的唯一特征（「戴眼镜男人的蓝色鸭舌帽」），用到参考图时写清取图里的什么 |
| `keep` | 这一条里什么不动 |

可改的东西：增删换人物或物体、换背景、改颜色材质、加特效、改风格（可只改某个对象或某个时段）、改表情动作、修画质或上色、改运镜和景别、增删台词、增删配乐。几项可以写在同一张导演单里一次完成。

### extend：续写

原片的 `role` 写 `source`，画幅必须是 `auto`。

```json
{ "extend": { "direction": "backward" }, "output": { "duration": 8 } }
```

`direction`：`backward`（从原片结尾往后接，默认）、`forward`（接在原片前面）、`both`（两头都接，写 `before`、`after` 秒数）。单向续写只输出新增的那一段，`duration` 是新增的秒数；双向续写输出包含原片的完整片段，`duration` 是总长。`logline` 和 `shots` 写新增部分发生什么。

编辑和续写任务返回的用量（`task.json` 里的 `usage.duration`）包含原片时长。

## 编译出的提示词结构

```text
【概要】        风格词 + logline
【参考素材绑定】 每份素材一行：编号、参考什么、不参考什么
【整体设定】    场景与环境 / 主体 / 美学 / 全局控制（声音、镜头、一致性、避免）
【分镜】        镜头N（起–止）标题｜节奏 / 画面 / 镜头 / 声音 / 台词
```

`edit` 任务是「编辑 @视频1 + 参考素材绑定 + 修改 + 目标风格 + 保留」；`extend` 任务在最前面加一句续写方向。

## 与接口参数的对应

| 导演单 | 请求体 |
| --- | --- |
| `model` | `model` |
| 编译出的提示词 | `input.prompt` |
| `media[]` | `input.media[]`，`type` 为 `first_frame`、`last_frame`、`reference_image`、`reference_video`、`reference_audio` |
| `task` | `parameters.reference_task_type`：`text` 和 `frames` 为 `auto`，其余同名 |
| `output.duration` | `parameters.duration`，`auto` 为 `-1` |
| `output.ratio` | `parameters.ratio`，`auto` 为 `adaptive` |
| `output.resolution`、`audio`、`watermark` | 同名 |
| `output.lastFrame` | `parameters.return_last_frame` |
| `output.format` | `parameters.output_format` |

需要强制指定任务类型时，在顶层写 `"taskType": "reference"` 等值，它会原样作为 `reference_task_type`。
