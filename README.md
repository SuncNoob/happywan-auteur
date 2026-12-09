# happywan-auteur

[简体中文](README.zh-CN.md)

Art-directed, checkable video generation for [HappyWan](https://www.happywan.cn/), packaged as a plugin any agent can use.

You describe a video once, as a **director's sheet** (a JSON plan): a look from the library, the world, the shots with their timing, camera, sound and lines, and what each reference file is for. The runner compiles it into a HappyWan prompt and API request, and checks it offline before anything is billed. The same plan always compiles to the same prompt, so a result can be reproduced and changed one decision at a time.

This is an independent open-source project. It is not affiliated with or endorsed by Alibaba or the HappyWan team.

## What is in the box

| Part | What it does |
| --- | --- |
| Look library | 24 art directions (ink wash, hard-edge cel, wool-felt stop motion, Hong Kong neon film, noir, neo-pop collage, …). Each is a recipe: style words, palette, light, texture, camera, sound, and things to avoid. In Chinese and English. |
| Director's sheet | One JSON file per video. Covers all five HappyWan tasks: text, first/last frame, reference (up to 50 images, 10 videos, 10 audio clips), video edit, and video extension. |
| `auteur plan` | Offline and free. Compiles the prompt and request and reports what would fail: frames mixed with references, an edit with a fixed duration, shots that overrun, lines too long for their shot, media nobody assigned a job, vague words. |
| `auteur run` | Submits once, polls, and saves the video (and the last frame for chaining). Never resubmits on a timeout. |
| Agent skill | `skills/happywan-auteur`: the workflow an agent follows, plus references for craft, plan fields and running. Instructions only, so it installs anywhere skills are read. |
| MCP server | The same four operations as tools over stdio. |

The runner is one file with no dependencies (`bin/auteur.mjs`, Node 18+).

## Quick start

No install is needed. Look at the library and compile the bundled example:

```bash
npx -y github:SuncNoob/happywan-auteur looks --lang en
```

```bash
git clone https://github.com/SuncNoob/happywan-auteur && cd happywan-auteur && node bin/auteur.mjs plan examples/rain-alley.json
```

To generate, set a key for the Wuying AI gateway (the default address) that may call the model:

```bash
export HAPPYWAN_API_KEY=<your key>
```

```bash
node bin/auteur.mjs run examples/sheep-moon.json --out out/sheep-moon
```

`run` is billed by the second of video. `plan`, `looks` and `init` are free and need no key.

## A director's sheet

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

`@cat` becomes `@图片1` in the prompt, the look contributes the aesthetic line and its defaults for camera, sound and things to avoid, and the shots become timed storyboard entries. Prompts are written in Chinese by default; set `"lang": "en"` for English. Every field is documented in [plan.md](skills/happywan-auteur/references/plan.md) (Chinese) and in [docs/usage.md](docs/usage.md).

## Install in your agent

| Agent | How |
| --- | --- |
| Claude Code | `/plugin marketplace add SuncNoob/happywan-auteur`, then `/plugin install happywan-auteur@happywan-auteur`. Adds the skill, the `/auteur` command and the MCP tools. |
| Codex, Cursor, Cline, Amp and other agents that read skills | `npx --yes skills@latest add SuncNoob/happywan-auteur --skill happywan-auteur --yes` |
| Rakazo | Integrations → **+** → **From GitHub** → paste `https://github.com/SuncNoob/happywan-auteur` → Preview → add the skills. See [docs/usage.md](docs/usage.md#rakazo). |
| Any MCP client | Register a stdio server: command `npx`, arguments `-y github:SuncNoob/happywan-auteur mcp`, with `HAPPYWAN_API_KEY` in its environment. |
| Anything else | Give the agent `skills/happywan-auteur/SKILL.md` and the `references/` folder. Without a shell it writes the same prompt by hand and checks it against the list in `run.md`. |

### The official HappyWan skills

HappyWan publishes two skills of its own, which pair well with this plugin and are installed separately from its site:

```bash
npx --yes skills@latest add "https://www.happywan.cn/" --skill happywan-pe --yes
```

```bash
npx --yes skills@latest add "https://www.happywan.cn/" --skill happywan-clay-render --yes
```

`happywan-pe` polishes prompt wording; use it on the text fields of a plan. `happywan-clay-render` builds a whitebox previsualization video; feed that video to a `reference` plan with `use` set to the motion, blocking and camera. Neither is required, and neither is redistributed here.

## Commands

| Command | Does | Billed |
| --- | --- | --- |
| `auteur looks [id] [--lang en] [--md]` | List the looks or show one | no |
| `auteur init [--task T] [--look ID]` | Print a starter plan | no |
| `auteur plan <file\|-> [--json]` | Check a plan; show its prompt and request | no |
| `auteur run <file\|-> [--out DIR] [--no-wait] [--timeout MIN]` | Submit, wait, save the video | **yes** |
| `auteur status <task_id> [--wait] [--out DIR]` | Check a task; save the video once it succeeded | no |
| `auteur chain <files\|folder> [--out DIR] [--no-wait] [--parallel N]` | Run a long film part by part; `after:<part>` starts from that part's last frame; resumable | **yes** |
| `auteur mcp` | Serve the tools over MCP (stdio) | — |

`auteur` here is `node bin/auteur.mjs` or `npx -y github:SuncNoob/happywan-auteur`.

## Configuration

| Variable | Meaning |
| --- | --- |
| `HAPPYWAN_API_KEY` | API key for that address that may call the model. When it is not set, `WUYINGWAN_KEY` (a Wuying AI gateway key) and then `DASHSCOPE_API_KEY` are read. |
| `HAPPYWAN_BASE_URL` | Origin of the API. Defaults to the Wuying AI gateway, `https://wyaigw-route-cn-shanghai.wuyinggw.com`. For a Model Studio key use `https://dashscope.aliyuncs.com`, or its workspace address `https://<WorkspaceId>.<region>.maas.aliyuncs.com` when the key is served only there. Any gateway that serves the same paths works. |
| `HAPPYWAN_WORKSPACE_ID`, `HAPPYWAN_REGION` | Used to build the address when no base URL is set. Region defaults to `cn-beijing`. |
| `HAPPYWAN_UPLOAD_BASE_URL` | Origin used for temporary uploads of large local files. Defaults to the base URL. The Wuying AI gateway has no temporary storage: there, give every video, and any image or audio file over 7 MB, as a public URL. |

The key is read from the environment only. It is never written to the output folder, and it is removed from error messages.

## What has and has not been verified

- The plan compiler, the checks, the request shape, polling, downloads, the upload flow and the MCP server are covered by offline tests against a local stand-in for the API (`npm test`).
- The request shape follows the published HappyWan API reference.
- The plugin files pass Rakazo's plugin preview parser and Claude Code's `plugin validate`.
- Run against the live API on 2026-12-08: a text plan ([examples/sheep-moon.json](examples/sheep-moon.json), `happywan-prime`, 5 seconds, 720P, 16:9, with sound and a returned last frame) was submitted, polled and downloaded through the default address. It finished in about two minutes. Three frames from the result:

  ![Three frames of a wool-felt lamb holding a round biscuit up to the moon](docs/media/sheep-moon.jpg)

- The other four tasks were run live the same day, each at 480P with `happywan-prime`, and all succeeded on the first submission:
  - **frames**: a local image as the first frame (sent inline), 4 seconds. The first frame of the result matched the given image.
  - **reference**: one reference image and one reference audio clip (both inline), 9:16, 4 seconds. The character kept its look in a new setting.
  - **edit**: a local source video (temporary upload), a scarf recoloured for the whole clip and a meteor added at 3–5 s. Everything else stayed as it was.
  - **extend**: the same source extended backward by 4 seconds. The result is only the new clip and starts where the source ends.

  Top row frames, middle row extend, bottom row edit:

  ![Frames from the frames, extend and edit test results](docs/media/live-tasks.jpg)

  These took between one and five minutes. For edit and extend, the reported usage counts the source video as well as the output (10 s and 9 s here).
- 2026-12-09: the Wuying AI gateway accepts `happywan` and `happywan-prime`, and is now the default address. A 2-second text plan ran through it end to end (submit, poll, download) in about a minute. The gateway has no temporary upload, so local videos need public URLs there.
- **Not yet run live:** reference video as a motion or camera reference, last frame and first+last frame together, forward and two-way extension, `.mov` output, the `chain` command (tested offline only), files above 7 MB for inline kinds, and a workspace address (the test key was refused there).

## Develop

```bash
npm test
```

```bash
npm run looks
```

`npm run looks` regenerates `looks.md` and `looks.en.md` from `looks.json`, the single source for the library. A test fails when they are out of date. To add a look, add an entry to `looks.json` with every field in both languages.

## License

Apache-2.0. HappyWan is a trademark of its owner.
