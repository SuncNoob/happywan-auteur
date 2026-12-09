# Usage

[简体中文](usage.zh-CN.md)

This guide covers everything from a first video to long pieces and agent setup. The skill's own references are written in Chinese: [plan.md](../skills/happywan-auteur/references/plan.md) (every field), [craft.md](../skills/happywan-auteur/references/craft.md) (how to write shots, performance, action and sound) and the look library, which also exists in English as [looks.en.md](../skills/happywan-auteur/references/looks.en.md).

`auteur` below means either of these:

```bash
npx -y github:SuncNoob/happywan-auteur <command>
```

```bash
node bin/auteur.mjs <command>
```

## Three ideas

1. A **look** is an art-direction recipe: style words, palette, light and texture, plus defaults for camera, sound and things to avoid. The library has 24; you can also write your own.
2. A **plan** (director's sheet) is one JSON file that holds every decision about one video. It is the only input.
3. **`auteur plan`** compiles the plan into a prompt and an API request and finds problems before you submit. It is offline, free and deterministic.

The loop is always: write the plan, run `auteur plan`, read the prompt and fix the issues, then `auteur run`.

## Setup

- Node.js 18 or newer.
- An API key that may call HappyWan, for the address you use.
- The API address. The default is the Wuying AI gateway, `https://wyaigw-route-cn-shanghai.wuyinggw.com`, with the gateway's key. To use a Model Studio key directly instead, set `HAPPYWAN_BASE_URL=https://dashscope.aliyuncs.com`; if that gives `Endpoint.AccessDenied`, use the key's workspace address `https://<WorkspaceId>.<region>.maas.aliyuncs.com`. A Model Studio key needs `happywan` (or `happywan-prime`) in its list of models, and the key, address and model must be in the same region.

```bash
export HAPPYWAN_API_KEY=<your key>
```

With `WUYINGWAN_KEY` (a Wuying AI gateway key) already set, `HAPPYWAN_API_KEY` is not needed: the plugin reads it directly. Another gateway works too, as long as it serves `/api/v1/services/aigc/video-generation/video-synthesis` and `/api/v1/tasks/<id>`. Checking (`plan`, `looks`, `init`) needs no key.

## A first video

```bash
auteur init --task text --look watercolor-fairytale > plan.json
```

Replace the placeholder text with your own. [examples/rain-alley.json](../examples/rain-alley.json) is a finished 30-second, three-shot example.

```bash
auteur plan plan.json
```

The output has three parts: the compiled prompt, the request, and the issues. `✗ error` must be fixed before anything can be submitted; `! warn` is likely to hurt the result; `· info` is something the runner inferred for you.

```bash
auteur run plan.json --out out/rain-alley
```

The runner prints the task status every 15 seconds and saves `video.mp4` when it succeeds. This step is billed by the second of video.

Then review the video against the plan (subjects and events, look, camera, sound, continuity) and change one field at a time.

## Looks

```bash
auteur looks --lang en
```

```bash
auteur looks hk-neon --lang en
```

Four ways to use one in a plan:

```json
{ "look": "hk-neon" }
```

```json
{ "look": { "id": "hk-neon", "strength": "bold" } }
```

```json
{ "look": { "id": "wool-felt", "palette": "cream white and brick red only", "accent": { "id": "pop-collage", "on": "the posters on the wall" } } }
```

```json
{ "look": { "lead": "Vaporwave collage animation", "palette": "pink-violet and teal", "light": "flat light", "texture": "low-resolution pixels and scanlines", "avoid": ["realistic skin"] } }
```

- `strength`: `subtle` applies the style lightly over a realistic base; `bold` applies it to characters, props and setting alike. Raise it first when the style does not come through.
- Any of `palette`, `light`, `texture`, `camera`, `sound` you write replaces that part of the library entry.
- `accent` is how to mix: there is one main look, and the second look lands only on what `on` names.
- Leave out `id` for a fully custom look. `lead` is one to three style words and opens the prompt.

The look's `camera` and `sound` are defaults for the whole piece. `world.camera` and `world.sound` replace them, and each shot refines further.

## The five tasks

The task is inferred from the media; set `task` to be explicit.

### text

No `media`. The ratio defaults to 16:9.

### frames

```json
{
  "lang": "en",
  "look": "macro-product",
  "output": { "duration": 6 },
  "logline": "A perfume bottle opens from @start, releases a thin mist, and settles on @end",
  "media": [
    { "id": "start", "src": "frames/closed.png", "role": "first_frame" },
    { "id": "end", "src": "frames/open.png", "role": "last_frame" }
  ],
  "shots": [
    { "len": 6, "action": "The cap turns clockwise and lifts; a thin mist leaves the nozzle up and to the right, caught by a line of backlight", "camera": "Locked-off macro, shallow depth of field", "sound": "{one crisp metal click}, then a very quiet spray" }
  ]
}
```

At most one first frame and one last frame; either alone is fine. **Frames cannot be combined with reference media.** The ratio follows the frame image.

### reference

Any mix of images, videos and audio, up to 50 images, 10 videos and 10 audio clips.

```json
{
  "lang": "en",
  "look": "soft-natural",
  "output": { "duration": 10, "ratio": "9:16" },
  "logline": "Outside a flower shop in the rain, the clerk hands an umbrella to a customer who has none",
  "media": [
    { "id": "clerk", "src": "refs/clerk.png", "use": "the clerk's face and hair", "ignore": "the clothes and background in the image" },
    { "id": "shop", "src": "refs/shop.jpg", "use": "the layout of the shop front, for the whole piece", "ignore": "the passers-by" },
    { "id": "pass", "src": "https://example.com/pass.mp4", "use": "the handing-over motion in shot 2", "ignore": "the people, setting and sound of the video" },
    { "id": "voice", "src": "refs/voice.wav", "use": "the clerk's voice", "ignore": "the original words" }
  ],
  "world": { "avoid": ["background music"] },
  "shots": [
    { "len": 4, "action": "The customer stands under the awning of @shop watching the rain; the clerk @clerk leans out of the door", "camera": "Eye-level medium shot, locked off", "sound": "dense rain on the awning" },
    { "len": 6, "cut": "Cut on action", "action": "The clerk holds out a clear umbrella; the customer hesitates, takes it and nods", "camera": "Two-shot close-up, shallow depth of field", "lines": [{ "who": "The clerk", "how": "quietly, unhurried", "text": "Take it. Bring it back tomorrow." }] }
  ]
}
```

Media are numbered per kind in the order they appear: `@clerk` is `@Image1`, `@shop` is `@Image2`, `@pass` is `@Video1`, `@voice` is `@Audio1`. Give every item a `use`; say what to leave out in `ignore`.

What a reference can carry: a subject or a detail of one, a setting, motion, expression, camera movement or editing rhythm, a whitebox previsualization, colour, light, style, material or lettering, a grid of keyframes, a storyboard, a product page or manual, a voice, a line reading, a sound effect or music, and several clips to bridge.

Local files: images and audio up to 7 MB travel inside the request. Larger files and local video need a temporary upload, which only Model Studio offers (deleted after 48 hours). **The Wuying AI gateway has no temporary storage**, so on the gateway put every video, and any image or audio file over 7 MB, at a public URL and give that URL in `src`.

### edit

```json
{
  "lang": "en",
  "logline": "Change only the hat",
  "media": [
    { "id": "src", "src": "https://example.com/source.mp4", "role": "source" },
    { "id": "hat", "src": "refs/hat.png", "use": "the cut and colour of the purple knitted hat" }
  ],
  "edits": [
    { "at": "Shot 2", "change": "Replace the blue cap on the man with glasses with the purple knitted hat from @hat", "keep": "his movement and lines" },
    { "at": "8–13s", "change": "Change the camera move to a slow orbit around him" }
  ]
}
```

- The source video has `role: "source"`. Leave duration and ratio out: the result follows the source, and a fixed value is an error.
- `at` is a time range, a shot number or an event.
- In `change`, identify the thing to change by a feature only it has.
- Everything else in the source is kept by default; write a top-level `keep` to change that.
- Add `look` to restyle the whole clip.

### extend

```json
{
  "lang": "en",
  "logline": "She stands up with the kitten, walks down the alley to a lit doorway and goes in",
  "media": [{ "id": "src", "src": "out/rain-alley/video.mp4", "role": "source" }],
  "extend": { "direction": "backward" },
  "output": { "duration": 8 }
}
```

`backward` continues from the end of the source (the default), `forward` adds in front of it, and `both` does each (give `before` and `after` in seconds). A one-way extension returns only the new clip, and `duration` is its length. A two-way extension returns the whole piece including the source.

## Plan fields in brief

| Field | Values |
| --- | --- |
| `title` | Names the output folder |
| `lang` | `zh` (default) or `en`: language of the prompt scaffold and look text |
| `model` | `happywan` (default) or `happywan-prime` |
| `task` | `text`, `frames`, `reference`, `edit`, `extend`; inferred when omitted |
| `look` | A look id, or an object as shown above |
| `logline` | One sentence: who, where, what happens, what we see last |
| `output.duration` | Whole seconds from 2 to 45, or `"auto"` |
| `output.ratio` | `16:9`, `4:3`, `1:1`, `3:4`, `9:16`, `21:9`, or `"auto"` |
| `output.resolution` | `480P`, `720P` (default), `1080P` |
| `output.audio`, `format`, `lastFrame`, `watermark`, `subtitles` | `true`; `mp4` or `mov`; then three booleans, all `false` by default |
| `media[]` | `id`, `src`, `kind`, `role` (`reference`, `first_frame`, `last_frame`, `source`), `use`, `ignore` |
| `world` | `scene`, `subjects[]` (`name`, `desc`, `voice`), `sound`, `camera`, `consistency`, `avoid[]` |
| `shots[]` | `len` or `time: [start, end]`, `title`, `beat`, `cut`, `action`, `camera`, `sound`, `lines[]` |
| `shots[].lines[]` | `who`, `how`, `text`, `kind` (`sync`, `inner`, `vo`, `sing`) |
| `edits[]` | `at`, `change`, `keep` |
| `extend` | `direction`, `before`, `after` |
| `notes` | Appended to the prompt as written |
| `prompt` | Use this text instead of compiling one; `@id` is still replaced and checks still run |

## Checks

`auteur plan --json` returns each issue with `level`, `code` and `message`.

Errors, which block submission: `duration`, `ratio`, `resolution`, `format`, `frames_mixed`, `frames_missing`, `text_media`, `source_missing`, `reference_missing`, `edit_duration`, `adaptive_ratio`, `media_count`, `frame_count`, `media_format`, `media_size`, `media_id`, `media_src`, `media_kind`, `media_ref`, `shot_time`, `shots_overflow`, `look`, `logline`, `edits`, `empty`, `prompt_length`.

| Warning | Meaning | Usual fix |
| --- | --- | --- |
| `speech_density` | The lines do not fit the shot (10 Chinese characters or 5 English words a second) | Shorten the lines or lengthen the shot |
| `shots_short` | The shots end before the duration | Add a shot or shorten the duration |
| `shot_gap` | Neighbouring shots do not meet in time | Align them |
| `media_unbound` | A media item has no stated job | Add `use`, or mention `@id` |
| `media_missing` | A local file was not found | Fix the path; it is relative to the plan file |
| `vague_words` | Words such as "cinematic" or "8K" | Describe something visible instead |
| `audio_off` | Audio is off but the shots describe sound | Turn audio on or drop the sound |
| `shot_empty` | A shot has no content | Add `action` |
| `model` | Unknown model name | Check the spelling |

## Longer than 45 seconds

One generation is at most 45 seconds. Write one plan per part, put them in one folder named in playing order (`01.json`, `02.json`, …), and run them together:

```bash
auteur chain plans --out out/film
```

**Chain by last frame.** When a part opens on the very frame the previous one ends on, make its first frame `after:` plus the previous file's name. `chain` waits for that part, asks it for its last frame, and starts the next part from it:

```json
{ "media": [{ "id": "prev", "src": "after:01", "role": "first_frame" }] }
```

Where the story cuts between parts anyway, do not chain: describe the opening state in the plan and keep the reference images, and those parts run at the same time. Chained parts run one after another, so the shorter the chains, the sooner the film is done. Frames cannot be combined with references, so a chained part holds characters only through its first frame and the text in `world.subjects`; put a part with references every few parts to pin the look again. Use the same `look` and `world` in every part.

`chain` keeps its progress in `chain.json` in the output folder: running the same command again carries on and never submits a part twice. With `--no-wait` it makes one pass and returns, which suits agents with a time limit per command. When every part has succeeded, join them with the `concat.txt` it writes: `ffmpeg -f concat -safe 0 -i concat.txt -c copy film.mp4`.

**Extend.** Use an `extend` plan with the previous result as the source; it can carry character reference images. A one-way extension returns only the new clip, so join the parts afterwards.

Either way, end each part on a settled frame.

## Agents

### Claude Code

```text
/plugin marketplace add SuncNoob/happywan-auteur
/plugin install happywan-auteur@happywan-auteur
```

Then ask in plain words, or use `/auteur <what to make>`. The agent picks a look, writes the plan, runs the checks, and shows you the prompt and settings before it submits. The MCP tools start with the plugin and read the environment Claude Code was started in.

### Codex, Cursor, Cline, Amp and others

```bash
npx --yes skills@latest add SuncNoob/happywan-auteur --skill happywan-auteur --yes
```

### Any MCP client

```json
{
  "mcpServers": {
    "happywan-auteur": {
      "command": "npx",
      "args": ["-y", "github:SuncNoob/happywan-auteur", "mcp"],
      "env": { "HAPPYWAN_API_KEY": "<your key>" }
    }
  }
}
```

Tools: `auteur_looks`, `auteur_plan` (free), `auteur_generate` (billed; returns a task id at once unless `wait` is true), `auteur_status`.

### Rakazo

1. Open **Integrations**, choose **+ → From GitHub**, paste `https://github.com/SuncNoob/happywan-auteur` and choose **Preview**. The preview lists two skills, `happywan-auteur` with its reference files and the `/auteur` command, and nothing skipped.
2. The plugin uses the Wuying AI gateway by default and reads the gateway key from `$WUYINGWAN_KEY`. If the vault already has a command variable `wuyingwan_key`, nothing else is needed. Otherwise ask the bot to save one under that name; it shows a protected card for the gateway key. Don't set `HAPPYWAN_API_KEY` or `HAPPYWAN_BASE_URL` for the bot: they override the gateway defaults.
3. The bot's computer needs Node 18+. Where GitHub is slow, have it download `bin/auteur.mjs` and `skills/happywan-auteur/references/looks.json` from `https://cdn.jsdelivr.net/gh/SuncNoob/happywan-auteur@main/` into one folder and run `node auteur.mjs <command>`.
4. Ask with `/auteur <what to make>`. The bot shows the prompt, settings and media list first and submits after you agree.
5. A bot's single command has a time limit, so the wait inside `run` gets cut off while the task itself carries on. The skill tells the bot to submit with `run --no-wait` and then check with `status`, never to submit again.

### Agents without a shell

Give the agent `SKILL.md` and the `references/` folder. It writes the same prompt structure by hand, checks it against the list in `run.md`, and hands you the prompt and the settings separately.

## Output folder

| File | Contents |
| --- | --- |
| `plan.json` | The plan as submitted |
| `prompt.txt` | The compiled prompt |
| `request.json` | The request body, with inlined media data left out |
| `task.json` | Task id, status, usage and the issues found at check time |
| `video.mp4` | The result (`video.mov` when `format` is `mov`) |
| `last_frame.jpg` | Only when `output.lastFrame` is true |

Result URLs and task ids last 24 hours on the service, so the runner downloads as soon as a task succeeds.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `HTTP 401 InvalidApiKey` | Wrong key, or key and address in different regions |
| `HTTP 401` on the default address | The key is not a Wuying AI gateway key. For a Model Studio key, set `HAPPYWAN_BASE_URL=https://dashscope.aliyuncs.com` |
| `HTTP 403 Endpoint.AccessDenied` | The Model Studio key is not served at this address; switch `HAPPYWAN_BASE_URL` between `https://dashscope.aliyuncs.com` and the workspace address |
| `… needs a temporary upload, which this address does not offer` | The gateway has no temporary storage. Put the file at a public URL and use that as `src` |
| `HTTP 401 NOT AUTHORIZED`, `HTTP 404` | Wrong WorkspaceId, or the workspace does not have the model |
| `HTTP 403 AccessDenied` about model access | The key is not allowed to call the model; add the model to the key in the console |
| `HTTP 403 Arrearage` | The account is overdue |
| `HTTP 429 Throttling` | Rate limited; wait |
| `HTTP 400 InvalidParameter` | Follow the message and fix the plan |
| `DataInspectionFailed` | The prompt or media did not pass content review; rewrite before retrying |
| `InvalidFile.*`, `InvalidURL` | Media outside the limits, or a URL that cannot be downloaded directly |
| Task `FAILED` | Read `error` in `task.json` |
| Still `RUNNING` at the timeout | Continue with `auteur status <task_id> --wait --out <dir>`; do not submit again |
| Task `UNKNOWN` | The task id is older than 24 hours |
| `looks.json not found` | When you download the script alone, keep `looks.json` beside it |
