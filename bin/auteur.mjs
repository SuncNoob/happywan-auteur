#!/usr/bin/env node
// happywan-auteur: a director's sheet ("plan") in, a checked HappyWan prompt and request out.
// One file, no dependencies, Node 18 or newer. `plan` is offline and free; `run` calls the API.
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

export const VERSION = "0.1.0";

/** Input and output limits from the HappyWan API reference and usage guide. */
export const LIMITS = {
  promptChars: 25_000,
  images: 50,
  videos: 10,
  audios: 10,
  durationMin: 2,
  durationMax: 45,
  bytes: { image: 30 * 1024 * 1024, video: 200 * 1024 * 1024, audio: 15 * 1024 * 1024 },
  /** Speech the guide says fits in one second: Chinese characters, English words. */
  zhCharsPerSecond: 10,
  enWordsPerSecond: 5,
};
export const MODELS = ["happywan", "happywan-prime"];
export const RATIOS = ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"];
export const RESOLUTIONS = ["480P", "720P", "1080P"];
export const TASKS = ["text", "frames", "reference", "edit", "extend"];
const EXTENSIONS = {
  image: ["jpg", "jpeg", "png", "bmp", "webp", "heic", "heif", "tiff", "tif", "gif"],
  video: ["mp4", "mov"],
  audio: ["wav", "mp3"],
};
const MIME = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", bmp: "image/bmp", webp: "image/webp",
  heic: "image/heic", heif: "image/heif", tiff: "image/tiff", tif: "image/tiff", gif: "image/gif",
  wav: "audio/wav", mp3: "audio/mp3", mp4: "video/mp4", mov: "video/quicktime",
};
/** Images and audio up to this size travel inside the request; larger files and all video are uploaded. */
const INLINE_MAX_BYTES = 7 * 1024 * 1024;
/** The Wuying AI gateway serves the same paths as Model Studio; Model Studio itself is the alternative. */
const DEFAULT_BASE_URL = "https://wyaigw-route-cn-shanghai.wuyinggw.com";
const MODEL_STUDIO_URL = "https://dashscope.aliyuncs.com";
const TASK_TYPE = { text: "auto", frames: "auto", reference: "reference", edit: "edit", extend: "extend" };
/** Words the guide says to replace with something visible. */
const VAGUE = /电影感|高级感|大片感|很有张力|氛围感拉满|8K|超写实|照片级|masterpiece|cinematic|ultra[- ]?realistic|photorealistic/gi;

const here = dirname(fileURLToPath(import.meta.url));
const pick = (lang) => (pair) => (Array.isArray(pair) ? pair[lang === "en" ? 1 : 0] : pair);

// ---------------------------------------------------------------- looks

/** The look library sits in the skill folder; a copy beside this file also works. */
const LOOK_FILES = ["../skills/happywan-auteur/references/looks.json", "looks.json"];
let looksCache;
export function loadLooks() {
  if (looksCache) return looksCache;
  const file = LOOK_FILES.map((path) => join(here, path)).find((path) => existsSync(path));
  if (!file) throw new Error("looks.json not found: keep it beside auteur.mjs, or run from the repository.");
  looksCache = JSON.parse(readFileSync(file, "utf8")).looks;
  return looksCache;
}

/** A look in one language. `spec` is an id, or `{ id, strength, accent: { id, on }, ...overrides }`. */
export function resolveLook(spec, lang = "zh") {
  if (!spec) return undefined;
  const t = pick(lang);
  const input = typeof spec === "string" ? { id: spec } : spec;
  const base = input.id ? loadLooks().find((look) => look.id === input.id) : undefined;
  if (input.id && !base) return { unknown: input.id };
  const field = (name) => input[name] ?? (base ? t(base[name]) : undefined);
  const accentBase = input.accent?.id
    ? loadLooks().find((look) => look.id === input.accent.id)
    : undefined;
  if (input.accent?.id && !accentBase) return { unknown: input.accent.id };
  return {
    id: base?.id,
    name: base ? t(base.name) : undefined,
    strength: input.strength ?? "standard",
    lead: field("lead"),
    palette: field("palette"),
    light: field("light"),
    texture: field("texture"),
    camera: field("camera"),
    sound: field("sound"),
    avoid: [...(base ? t(base.avoid) : []), ...(input.avoid ?? [])],
    accent: accentBase ? { lead: t(accentBase.lead), on: input.accent.on } : undefined,
  };
}

export function looksMarkdown(lang = "zh") {
  const t = pick(lang);
  const zh = lang !== "en";
  const rows = loadLooks().map((look) =>
    [
      `## ${t(look.name)} · \`${look.id}\``,
      "",
      `- ${zh ? "风格词" : "Style words"}: ${t(look.lead)}`,
      `- ${zh ? "色彩" : "Palette"}: ${t(look.palette)}`,
      `- ${zh ? "光线" : "Light"}: ${t(look.light)}`,
      `- ${zh ? "质感" : "Texture"}: ${t(look.texture)}`,
      `- ${zh ? "镜头" : "Camera"}: ${t(look.camera)}`,
      `- ${zh ? "声音" : "Sound"}: ${t(look.sound)}`,
      `- ${zh ? "避免" : "Avoid"}: ${t(look.avoid).join(zh ? "、" : ", ")}`,
      `- ${zh ? "适合" : "Fits"}: ${t(look.fits)}`,
    ].join("\n"),
  );
  const head = zh
    ? "# 风格库\n\n由 `looks.json` 生成，请勿手改。在导演单里写 `\"look\": \"<id>\"` 即可套用；每一项都能在导演单里单独覆盖。"
    : "# Look library\n\nGenerated from `looks.json`; do not edit by hand. Use `\"look\": \"<id>\"` in a plan; every field can be overridden there.";
  return `${head}\n\n${rows.join("\n\n")}\n`;
}

// ---------------------------------------------------------------- plan

const isRemote = (src) => /^(https?:\/\/|oss:\/\/|data:)/i.test(src);
/** `after:<segment>` stands for that segment's last frame; `chain` fills it in. */
const afterSegment = (src) => /^after:(.+)$/i.exec(src ?? "")?.[1];

function mediaKind(item) {
  if (item.kind) return item.kind;
  if (afterSegment(item.src)) return "image";
  const data = /^data:(image|video|audio)\//i.exec(item.src ?? "");
  if (data) return data[1].toLowerCase();
  const ext = extname((item.src ?? "").split(/[?#]/)[0]).slice(1).toLowerCase();
  return Object.keys(EXTENSIONS).find((kind) => EXTENSIONS[kind].includes(ext));
}

function clock(seconds) {
  const whole = Math.floor(seconds);
  const rest = Math.round((seconds - whole) * 10);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}${rest ? `.${rest}` : ""}`;
}

/** Seconds the guide's speech rates need for these lines. */
export function speechSeconds(lines) {
  const text = lines.map((line) => line.text ?? "").join(" ");
  const cjk = (text.match(/[぀-ヿ㐀-鿿가-힯]/g) ?? []).length;
  const words = (text.match(/[A-Za-zÀ-ɏḀ-ỿ]+(?:['’][A-Za-z]+)?/g) ?? []).length;
  return cjk / LIMITS.zhCharsPerSecond + words / LIMITS.enWordsPerSecond;
}

/**
 * Checks a plan and fills in what it leaves open. Returns the normalized plan and every issue
 * found; a plan with an `error` issue is not submitted.
 */
export function normalizePlan(input, options = {}) {
  const issues = [];
  const lang = input.lang === "en" ? "en" : "zh";
  const say = (zh, en) => (lang === "en" ? en : zh);
  const add = (level, code, zh, en) => issues.push({ level, code, message: say(zh, en) });
  const cwd = options.cwd ?? process.cwd();

  // Media: kind, role, API type, and the label the prompt uses for it.
  const counters = { image: 0, video: 0, audio: 0 };
  const ids = new Set();
  const media = (input.media ?? []).map((item, index) => {
    const kind = mediaKind(item);
    const id = item.id ?? `m${index + 1}`;
    if (!/^[A-Za-z][\w-]*$/.test(id))
      add("error", "media_id", `素材 id「${id}」须以字母开头，只含字母、数字、-、_`, `Media id "${id}" must start with a letter and use letters, digits, - or _`);
    if (ids.has(id)) add("error", "media_id", `素材 id「${id}」重复`, `Duplicate media id "${id}"`);
    ids.add(id);
    if (!item.src) add("error", "media_src", `素材「${id}」缺少 src`, `Media "${id}" has no src`);
    if (!kind) {
      add("error", "media_kind", `无法判断素材「${id}」的类型，请写 kind: image / video / audio`, `Cannot tell the kind of media "${id}"; set kind to image, video or audio`);
      return { ...item, id };
    }
    const role = item.role ?? (kind === "video" && (input.edits || input.extend) && !counters.video ? "source" : "reference");
    const frame = role === "first_frame" || role === "last_frame";
    if (frame && kind !== "image")
      add("error", "frame_kind", `首帧、尾帧只能是图片（${id}）`, `First and last frames must be images (${id})`);
    if (role === "source" && kind !== "video")
      add("error", "source_kind", `编辑或续写的原片只能是视频（${id}）`, `The source of an edit or extension must be a video (${id})`);
    const number = frame ? 0 : ++counters[kind];
    const label = frame
      ? say(role === "first_frame" ? "首帧图" : "尾帧图", role === "first_frame" ? "the first-frame image" : "the last-frame image")
      : `@${say({ image: "图片", video: "视频", audio: "音频" }[kind], { image: "Image", video: "Video", audio: "Audio" }[kind])}${number}`;
    const type = frame ? role : `reference_${kind}`;
    if (afterSegment(item.src) && role !== "first_frame")
      add("error", "after_role", `${id}：after: 只能用作首帧（role 为 first_frame）`, `${id}: an after: source can only be the first frame (role first_frame)`);
    if (item.src && !isRemote(item.src) && !afterSegment(item.src)) {
      const path = resolve(cwd, item.src);
      const ext = extname(path).slice(1).toLowerCase();
      if (!EXTENSIONS[kind].includes(ext))
        add("error", "media_format", `${id}：${kind} 只支持 ${EXTENSIONS[kind].join("、")}`, `${id}: ${kind} must be one of ${EXTENSIONS[kind].join(", ")}`);
      if (!existsSync(path)) add("warn", "media_missing", `${id}：找不到文件 ${item.src}，提交时会失败`, `${id}: file ${item.src} not found; a run would fail`);
      else if (statSync(path).size > LIMITS.bytes[kind])
        add("error", "media_size", `${id}：超过 ${LIMITS.bytes[kind] / 1024 / 1024} MB 上限`, `${id}: larger than the ${LIMITS.bytes[kind] / 1024 / 1024} MB limit`);
    }
    return { ...item, id, kind, role, type, label };
  });
  for (const [kind, max] of [["image", LIMITS.images], ["video", LIMITS.videos], ["audio", LIMITS.audios]])
    if (counters[kind] > max) add("error", "media_count", `${kind} 参考最多 ${max} 个，当前 ${counters[kind]} 个`, `At most ${max} ${kind} references; the plan has ${counters[kind]}`);
  for (const role of ["first_frame", "last_frame"])
    if (media.filter((item) => item.role === role).length > 1)
      add("error", "frame_count", `${role} 最多 1 张`, `At most one ${role}`);

  // Task.
  const frames = media.some((item) => item.role === "first_frame" || item.role === "last_frame");
  const task = input.task ?? (frames ? "frames" : input.edits ? "edit" : input.extend ? "extend" : media.length ? "reference" : "text");
  if (!TASKS.includes(task)) add("error", "task", `task 须为 ${TASKS.join(" / ")}`, `task must be one of ${TASKS.join(", ")}`);
  if (!input.task) add("info", "task", `按素材判断为 ${task} 任务`, `Task inferred from the media: ${task}`);
  if (frames && media.some((item) => item.type?.startsWith("reference_")))
    add("error", "frames_mixed", "首帧、尾帧不能与参考素材同时提交。把参考图改成首尾帧之一，或去掉首尾帧改用参考任务", "First and last frames cannot be sent together with reference media. Drop one group");
  if (task === "frames" && !frames) add("error", "frames_missing", "frames 任务需要 role 为 first_frame 或 last_frame 的图片", "A frames task needs an image with role first_frame or last_frame");
  if (task === "text" && media.length) add("error", "text_media", "text 任务不带素材；有素材时用 reference、frames、edit 或 extend", "A text task takes no media; use reference, frames, edit or extend");
  if ((task === "edit" || task === "extend") && !media.some((item) => item.kind === "video"))
    add("error", "source_missing", `${task} 任务需要一段原视频`, `An ${task} task needs a source video`);
  if (task === "reference" && !media.length) add("error", "reference_missing", "reference 任务需要至少一个素材", "A reference task needs at least one media item");

  // Shots and their time ranges.
  let cursor = 0;
  let timed = 0;
  const shots = (input.shots ?? []).map((shot, index) => {
    let range;
    if (Array.isArray(shot.time)) range = [Number(shot.time[0]), Number(shot.time[1])];
    else if (typeof shot.len === "number") range = [cursor, cursor + shot.len];
    if (range) {
      timed++;
      if (!(range[1] > range[0]) || range[0] < 0)
        add("error", "shot_time", `镜头${index + 1} 的时间段无效`, `Shot ${index + 1} has an invalid time range`);
      else if (Math.abs(range[0] - cursor) > 0.05 && index > 0)
        add("warn", "shot_gap", `镜头${index + 1} 从 ${range[0]}s 开始，上一镜结束于 ${cursor}s`, `Shot ${index + 1} starts at ${range[0]}s but the previous one ends at ${cursor}s`);
      cursor = range[1];
      const need = speechSeconds(shot.lines ?? []);
      if (need > range[1] - range[0] + 0.01)
        add("warn", "speech_density", `镜头${index + 1} 的台词约需 ${need.toFixed(1)}s，但只有 ${(range[1] - range[0]).toFixed(1)}s；缩短台词或加长镜头`, `Shot ${index + 1} needs about ${need.toFixed(1)}s of speech in a ${(range[1] - range[0]).toFixed(1)}s shot; shorten the lines or lengthen the shot`);
    }
    if (!shot.action && !shot.camera && !(shot.lines ?? []).length)
      add("warn", "shot_empty", `镜头${index + 1} 没有画面内容`, `Shot ${index + 1} has no content`);
    return { ...shot, range };
  });
  if (timed && timed !== shots.length)
    add("warn", "shot_time", "只有部分镜头写了时间；要么都写，要么都不写", "Only some shots are timed; time all of them or none");

  // Output settings.
  const out = input.output ?? {};
  const fixed = task === "edit";
  let duration = out.duration ?? (fixed ? "auto" : timed === shots.length && timed ? Math.ceil(cursor - 1e-9) : "auto");
  let ratio = out.ratio ?? (task === "text" ? "16:9" : "auto");
  if (fixed && out.duration !== undefined && out.duration !== "auto" && out.duration !== -1)
    add("error", "edit_duration", "视频编辑的时长必须为 auto（成片跟随原片）", "Editing requires duration auto (the result follows the source)");
  if ((task === "edit" || task === "extend") && out.ratio !== undefined && out.ratio !== "auto" && out.ratio !== "adaptive")
    add("error", "adaptive_ratio", `${task} 任务的画幅必须为 auto`, `An ${task} task requires ratio auto`);
  if (duration === -1) duration = "auto";
  if (ratio === "adaptive") ratio = "auto";
  if (duration !== "auto" && !(Number.isInteger(duration) && duration >= LIMITS.durationMin && duration <= LIMITS.durationMax))
    add("error", "duration", `时长须为 ${LIMITS.durationMin}–${LIMITS.durationMax} 的整数秒，或 auto`, `Duration must be a whole number of seconds from ${LIMITS.durationMin} to ${LIMITS.durationMax}, or auto`);
  if (ratio !== "auto" && !RATIOS.includes(ratio)) add("error", "ratio", `画幅须为 ${RATIOS.join("、")} 或 auto`, `Ratio must be one of ${RATIOS.join(", ")} or auto`);
  const resolution = out.resolution ?? "720P";
  if (!RESOLUTIONS.includes(resolution)) add("error", "resolution", `分辨率须为 ${RESOLUTIONS.join("、")}`, `Resolution must be one of ${RESOLUTIONS.join(", ")}`);
  const format = out.format ?? "mp4";
  if (!["mp4", "mov"].includes(format)) add("error", "format", "输出格式须为 mp4 或 mov", "Output format must be mp4 or mov");
  const model = input.model ?? "happywan";
  if (!MODELS.includes(model)) add("warn", "model", `未知模型 ${model}；已知 ${MODELS.join("、")}`, `Unknown model ${model}; known models are ${MODELS.join(", ")}`);
  if (typeof duration === "number" && timed && task !== "extend") {
    if (cursor > duration + 0.05) add("error", "shots_overflow", `分镜到 ${cursor}s 才结束，超过总时长 ${duration}s`, `The shots end at ${cursor}s, past the ${duration}s duration`);
    else if (cursor < duration - 0.5) add("warn", "shots_short", `分镜在 ${cursor}s 结束，总时长为 ${duration}s，后面没有安排`, `The shots end at ${cursor}s but the duration is ${duration}s`);
  }
  if (cursor > LIMITS.durationMax) add("error", "duration", `单次最长 ${LIMITS.durationMax}s；更长的片子拆成多个导演单并用尾帧衔接`, `One generation is at most ${LIMITS.durationMax}s; split longer pieces into plans chained by last frame`);
  const audio = out.audio ?? true;
  if (!audio && shots.some((shot) => (shot.lines ?? []).length || shot.sound))
    add("warn", "audio_off", "已关闭音轨，但分镜里写了台词或声音", "Audio is off but the shots describe lines or sound");
  if (!timed && shots.length && typeof duration === "number") {
    const need = speechSeconds(shots.flatMap((shot) => shot.lines ?? []));
    if (need > duration) add("warn", "speech_density", `全片台词约需 ${need.toFixed(1)}s，超过总时长 ${duration}s`, `The lines need about ${need.toFixed(1)}s, more than the ${duration}s duration`);
  }

  // Look.
  const look = resolveLook(input.look, lang);
  if (look?.unknown) add("error", "look", `没有这个风格：${look.unknown}。用 looks 命令查看全部`, `Unknown look: ${look.unknown}. List them with the looks command`);
  if (!input.logline && !input.prompt && task !== "edit")
    add(media.length ? "warn" : "error", "logline", "缺少 logline：用一句话说清要拍什么", "No logline: say in one sentence what the video shows");
  if (task === "edit" && !(input.edits ?? []).length && !input.prompt)
    add("error", "edits", "编辑任务需要 edits：写清改哪里、改成什么", "An edit task needs edits: where and what to change");

  const plan = {
    ...input, lang, task, model, media, shots,
    look: look?.unknown ? undefined : look,
    output: { duration, ratio, resolution, audio, format, lastFrame: out.lastFrame ?? false, watermark: out.watermark ?? false, subtitles: out.subtitles ?? false },
  };
  return { plan, issues };
}

/** Replaces `@id` with the label the model expects, and reports ids nothing declares. */
function bind(text, plan, issues, used) {
  return String(text).replace(/@([A-Za-z][\w-]*)/g, (whole, id) => {
    const item = plan.media.find((entry) => entry.id === id);
    if (item) {
      used.add(id);
      return item.label;
    }
    if (/^(Image|Video|Audio)\d+$/.test(id)) return whole;
    issues.push({ level: "error", code: "media_ref", message: plan.lang === "en" ? `@${id} is not a declared media id` : `@${id} 不是已声明的素材 id` });
    return whole;
  });
}

function line(entry, lang) {
  const how = entry.how ? (lang === "en" ? ` (${entry.how})` : `（${entry.how}）`) : "";
  const quote = lang === "en" ? `"${entry.text}"` : `「${entry.text}」`;
  if (lang === "en") {
    if (entry.kind === "vo") return `Voice-over${how}: ${quote}`;
    if (entry.kind === "inner") return `${entry.who}, inner monologue, lips closed${how}: ${quote}`;
    return `${entry.who}${how} ${entry.kind === "sing" ? "sings" : "says"}: ${quote}`;
  }
  if (entry.kind === "vo") return `旁白${how}：${quote}`;
  if (entry.kind === "inner") return `${entry.who}内心独白，不对口型${how}：${quote}`;
  return `${entry.who}${how}${entry.kind === "sing" ? "唱" : "说"}：${quote}`;
}

/** The prompt text for a normalized plan. Pushes binding problems onto `issues`. */
export function compilePrompt(plan, issues = []) {
  const en = plan.lang === "en";
  const say = (zh, en_) => (en ? en_ : zh);
  const used = new Set();
  const b = (text) => bind(text, plan, issues, used);
  const stop = say("。", ". ");
  const sentence = (text) => (text ? String(text).trim().replace(/[。.．;；,，\s]+$/u, "") : "");
  const sections = [];
  const look = plan.look;
  const world = plan.world ?? {};

  const bindings = plan.media
    .filter((item) => item.use || item.ignore)
    .map((item) => {
      used.add(item.id);
      const ignore = item.ignore ? say(`；不参考${sentence(b(item.ignore))}`, `; ignore ${sentence(b(item.ignore))}`) : "";
      return `- ${item.label}${say("：", ": ")}${sentence(b(item.use ?? ""))}${ignore}${stop.trim()}`;
    });

  if (plan.prompt) {
    sections.push(b(plan.prompt).trim());
  } else if (plan.task === "edit") {
    const source = plan.media.find((item) => item.role === "source") ?? plan.media.find((item) => item.kind === "video");
    if (source) used.add(source.id);
    sections.push(say(`编辑 ${source?.label ?? "@视频1"}。${plan.logline ? sentence(b(plan.logline)) + "。" : ""}`, `Edit ${source?.label ?? "@Video1"}. ${plan.logline ? sentence(b(plan.logline)) + "." : ""}`).trim());
    if (bindings.length) sections.push(`${say("【参考素材绑定】", "[Reference bindings]")}\n${bindings.join("\n")}`);
    const edits = (plan.edits ?? []).map((edit) => {
      const at = edit.at ? `${edit.at}${say("：", ": ")}` : "";
      const keep = edit.keep ? say(`保持${sentence(b(edit.keep))}不变。`, ` Keep ${sentence(b(edit.keep))} unchanged.`) : "";
      return `- ${at}${sentence(b(edit.change))}${stop.trim()}${keep}`;
    });
    if (edits.length) sections.push(`${say("【修改】", "[Changes]")}\n${edits.join("\n")}`);
    if (look) sections.push(`${say("【目标风格】", "[Target style]")}\n${aesthetic(look, en)}`);
    sections.push(`${say("【保留】", "[Keep]")}\n${sentence(b(plan.keep ?? say("原片其余的画面、人物动作、运镜、切点与声音保持不变", "Everything else in the source stays as it is: picture, performance, camera moves, cut points and sound")))}${stop.trim()}`);
  } else {
    if (plan.task === "extend") {
      const source = plan.media.find((item) => item.role === "source") ?? plan.media.find((item) => item.kind === "video");
      if (source) used.add(source.id);
      const label = source?.label ?? say("@视频1", "@Video1");
      const ext = plan.extend ?? {};
      const direction = ext.direction ?? "backward";
      sections.push(
        direction === "both"
          ? say(`基于 ${label} 进行双向延长，向前延长${ext.before ?? "若干"}秒，向后延长${ext.after ?? "若干"}秒。`, `Extend ${label} in both directions: ${ext.before ?? "some"} seconds before it and ${ext.after ?? "some"} seconds after it.`)
          : direction === "forward"
            ? say(`基于 ${label} 向前延长，新片段的结尾对齐原片开头。`, `Extend ${label} forward in front of it; the new clip ends where the source begins.`)
            : say(`基于 ${label} 向后延长，从原片结尾接着拍。`, `Extend ${label} backward from its end; continue from where the source stops.`),
      );
    }
    const lead = look?.lead && plan.task !== "extend" ? `${sentence(look.lead)}${stop}` : "";
    if (plan.logline) sections.push(`${say("【概要】", "[Summary]")}\n${lead}${sentence(b(plan.logline))}${stop.trim()}`);
    if (bindings.length) sections.push(`${say("【参考素材绑定】", "[Reference bindings]")}\n${bindings.join("\n")}`);

    const setting = [];
    if (world.scene) setting.push(`${say("场景与环境：", "Scene: ")}${sentence(b(world.scene))}${stop.trim()}`);
    if ((world.subjects ?? []).length)
      setting.push(
        `${say("主体：", "Subjects:")}\n${world.subjects
          .map((subject) => {
            const voice = subject.voice ? say(`声音：${sentence(b(subject.voice))}。`, ` Voice: ${sentence(b(subject.voice))}.`) : "";
            return `- ${subject.name}${say("：", ": ")}${sentence(b(subject.desc ?? ""))}${stop.trim()}${voice}`;
          })
          .join("\n")}`,
      );
    if (look) setting.push(`${say("美学：", "Aesthetic: ")}${aesthetic(look, en)}`);
    const control = [];
    const sound = world.sound ?? (plan.output.audio ? look?.sound : undefined);
    const camera = world.camera ?? look?.camera;
    if (sound) control.push(`- ${say("声音基调：", "Sound: ")}${sentence(b(sound))}${stop.trim()}`);
    if (camera) control.push(`- ${say("镜头：", "Camera: ")}${sentence(b(camera))}${stop.trim()}`);
    if (world.consistency) control.push(`- ${say("一致性：", "Consistency: ")}${sentence(b(world.consistency))}${stop.trim()}`);
    const avoid = [...(look?.avoid ?? []), ...(world.avoid ?? []), ...(plan.output.subtitles ? [] : [say("画面字幕与水印", "on-screen subtitles and watermarks")])];
    if (avoid.length) control.push(`- ${say("避免：", "Avoid: ")}${[...new Set(avoid)].map(b).join(say("、", ", "))}${stop.trim()}`);
    if (control.length) setting.push(`${say("全局控制：", "Global controls:")}\n${control.join("\n")}`);
    if (setting.length) sections.push(`${say("【整体设定】", "[Setup]")}\n${setting.join("\n")}`);

    if (plan.shots.length) {
      const shots = plan.shots.map((shot, index) => {
        const time = shot.range ? say(`（${clock(shot.range[0])}–${clock(shot.range[1])}）`, ` (${clock(shot.range[0])}–${clock(shot.range[1])})`) : "";
        const title = shot.title ? ` ${shot.title}` : "";
        const beat = shot.beat ? say(`｜节奏：${shot.beat}`, ` | pace: ${shot.beat}`) : "";
        const rows = [`${say(`镜头${index + 1}`, `Shot ${index + 1}`)}${time}${title}${beat}`];
        const cut = shot.cut ? `${sentence(b(shot.cut))}${stop}` : "";
        if (shot.action || cut) rows.push(`${say("画面：", "Picture: ")}${cut}${sentence(b(shot.action ?? ""))}${shot.action ? stop.trim() : ""}`.trim());
        if (shot.camera) rows.push(`${say("镜头：", "Camera: ")}${sentence(b(shot.camera))}${stop.trim()}`);
        if (shot.sound) rows.push(`${say("声音：", "Sound: ")}${sentence(b(shot.sound))}${stop.trim()}`);
        for (const entry of shot.lines ?? []) rows.push(b(line(entry, plan.lang)));
        return rows.join("\n");
      });
      sections.push(`${say("【分镜】", "[Shots]")}\n${shots.join("\n\n")}`);
    }
  }
  if (plan.notes) sections.push(b(plan.notes).trim());

  const prompt = sections.filter(Boolean).join("\n\n");
  for (const item of plan.media)
    if (!used.has(item.id) && item.type?.startsWith("reference_"))
      issues.push({ level: "warn", code: "media_unbound", message: en ? `${item.id} (${item.label}) is never given a job; add "use" or mention @${item.id}` : `素材 ${item.id}（${item.label}）没有说明用途；补上 use，或在文字里写 @${item.id}` });
  const vague = [...new Set(prompt.match(VAGUE) ?? [])];
  if (vague.length)
    issues.push({ level: "warn", code: "vague_words", message: en ? `Replace vague words with something visible: ${vague.join(", ")}` : `把笼统词换成看得见的画面特征：${vague.join("、")}` });
  if ([...prompt].length > LIMITS.promptChars)
    issues.push({ level: "error", code: "prompt_length", message: en ? `The prompt is ${[...prompt].length} characters; the limit is ${LIMITS.promptChars}` : `提示词 ${[...prompt].length} 字符，上限 ${LIMITS.promptChars}` });
  if (!prompt && !plan.media.length)
    issues.push({ level: "error", code: "empty", message: en ? "Nothing to send: no prompt and no media" : "没有可提交的内容：既无提示词也无素材" });
  return prompt;
}

function aesthetic(look, en) {
  const stop = en ? ". " : "。";
  const parts = [look.lead];
  if (look.palette) parts.push(`${en ? "Palette: " : "色彩："}${look.palette}`);
  if (look.light) parts.push(`${en ? "Light: " : "光线："}${look.light}`);
  if (look.texture) parts.push(`${en ? "Texture: " : "质感："}${look.texture}`);
  if (look.strength === "bold") parts.push(en ? "The style covers characters, props and setting alike" : "人物、道具与场景统一采用这一风格");
  if (look.strength === "subtle") parts.push(en ? "Apply the style lightly over a realistic base" : "风格轻度融入，以写实为基础");
  if (look.accent) parts.push(en ? `Accent: ${look.accent.on ?? "selected details"} use ${look.accent.lead}` : `局部点缀：${look.accent.on ?? "个别细节"}采用${look.accent.lead}`);
  return parts.filter(Boolean).map((part) => String(part).replace(/[。.\s]+$/u, "")).join(stop) + stop.trim();
}

/** The create-task body. `urls` maps media ids to what the API should receive; default is the src. */
export function buildRequest(plan, prompt, urls = {}) {
  const { output } = plan;
  return {
    model: plan.model,
    input: {
      ...(prompt ? { prompt } : {}),
      ...(plan.media.length ? { media: plan.media.map((item) => ({ type: item.type, url: urls[item.id] ?? item.src })) } : {}),
    },
    parameters: {
      reference_task_type: plan.taskType ?? TASK_TYPE[plan.task],
      resolution: output.resolution,
      ratio: output.ratio === "auto" ? "adaptive" : output.ratio,
      duration: output.duration === "auto" ? -1 : output.duration,
      audio: output.audio,
      ...(output.lastFrame ? { return_last_frame: true } : {}),
      ...(output.format !== "mp4" ? { output_format: output.format } : {}),
      ...(output.watermark ? { watermark: true } : {}),
    },
  };
}

/** Everything `plan` shows: the prompt, the request, and what is wrong with it. Offline and free. */
export function draft(input, options) {
  const { plan, issues } = normalizePlan(input, options);
  const prompt = compilePrompt(plan, issues);
  const request = buildRequest(plan, prompt);
  const ok = !issues.some((issue) => issue.level === "error");
  return { ok, plan, prompt, request, issues };
}

// ---------------------------------------------------------------- client

export function clientConfig(env = process.env) {
  // WUYINGWAN_KEY is the gateway key under the name a Wuying setup already gives it.
  const apiKey = env.HAPPYWAN_API_KEY || env.WUYINGWAN_KEY || env.DASHSCOPE_API_KEY;
  const workspace = env.HAPPYWAN_WORKSPACE_ID;
  // A Model Studio key is served at the shared Beijing address or only at its workspace address.
  const raw = env.HAPPYWAN_BASE_URL || (workspace ? `https://${workspace}.${env.HAPPYWAN_REGION || "cn-beijing"}.maas.aliyuncs.com` : DEFAULT_BASE_URL);
  if (!apiKey) throw new Error("Set HAPPYWAN_API_KEY (or WUYINGWAN_KEY, DASHSCOPE_API_KEY) to a key that may call the model.");
  const trim = (url) => url.replace(/\/+$/, "").replace(/\/(compatible-mode\/)?v1$/, "").replace(/\/api$/, "");
  const baseUrl = trim(raw);
  if (!/^https?:\/\/[^/?#@]+$/.test(baseUrl)) throw new Error("HAPPYWAN_BASE_URL must be an http(s) origin, such as https://<workspace>.cn-beijing.maas.aliyuncs.com");
  return { apiKey, baseUrl, uploadBaseUrl: env.HAPPYWAN_UPLOAD_BASE_URL ? trim(env.HAPPYWAN_UPLOAD_BASE_URL) : baseUrl, fetch: globalThis.fetch };
}

async function api(config, path, init = {}) {
  const response = await config.fetch(`${init.base ?? config.baseUrl}${path}`, {
    method: init.body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json", ...init.headers },
    body: init.body ? JSON.stringify(init.body) : undefined,
    redirect: "error",
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = undefined;
  }
  if (!response.ok || !data) {
    const reason = data?.code ? `${data.code}: ${data.message ?? ""}` : text.slice(0, 300);
    const hint = data?.code === "Endpoint.AccessDenied" ? ` This key is not served at this address: for a Model Studio key set HAPPYWAN_BASE_URL to ${MODEL_STUDIO_URL} or its workspace address.` : "";
    throw new Error(`HTTP ${response.status} ${reason}${hint}`.replaceAll(config.apiKey, "***").trim());
  }
  return data;
}

/** Uploads a local file to the account's 48-hour temporary storage and returns its oss:// URL. */
async function uploadTemporary(config, path, model) {
  let policy;
  try {
    ({ data: policy } = await api(config, `/api/v1/uploads?action=getPolicy&model=${encodeURIComponent(model)}`, { base: config.uploadBaseUrl }));
  } catch (error) {
    if (!/^HTTP 404\b/.test(error.message)) throw error;
    // The Wuying AI gateway has no temporary storage.
    throw new Error(`${basename(path)} needs a temporary upload, which this address does not offer. Give a public http(s) URL instead: every video needs one here, and so does an image or audio file over 7 MB.`);
  }
  const key = `${policy.upload_dir}/${Date.now()}-${basename(path).replace(/[^\w.-]/g, "_")}`;
  const form = new FormData();
  form.append("OSSAccessKeyId", policy.oss_access_key_id);
  form.append("Signature", policy.signature);
  form.append("policy", policy.policy);
  form.append("x-oss-object-acl", policy.x_oss_object_acl);
  form.append("x-oss-forbid-overwrite", policy.x_oss_forbid_overwrite);
  form.append("key", key);
  form.append("success_action_status", "200");
  form.append("file", new Blob([readFileSync(path)]), basename(path));
  const response = await config.fetch(policy.upload_host, { method: "POST", body: form });
  if (!response.ok) throw new Error(`Upload of ${basename(path)} failed: HTTP ${response.status}`);
  return `oss://${key}`;
}

/** Turns every media src into something the API accepts. */
export async function resolveMedia(plan, config, options = {}) {
  const urls = {};
  let oss = false;
  for (const item of plan.media) {
    if (isRemote(item.src)) {
      urls[item.id] = item.src;
    } else {
      const path = resolve(options.cwd ?? process.cwd(), item.src);
      const size = statSync(path).size;
      if (item.kind !== "video" && size <= INLINE_MAX_BYTES) {
        const mime = MIME[extname(path).slice(1).toLowerCase()];
        urls[item.id] = `data:${mime};base64,${readFileSync(path).toString("base64")}`;
      } else {
        urls[item.id] = await uploadTemporary(config, path, plan.model);
      }
    }
    oss ||= urls[item.id].startsWith("oss://");
  }
  return { urls, oss };
}

export async function submit(request, config, options = {}) {
  const data = await api(config, "/api/v1/services/aigc/video-generation/video-synthesis", {
    body: request,
    headers: { "X-DashScope-Async": "enable", ...(options.oss ? { "X-DashScope-OssResourceResolve": "enable" } : {}) },
  });
  const id = data.output?.task_id;
  if (!id) throw new Error(`No task id in the reply: ${JSON.stringify(data).slice(0, 300)}`);
  return { taskId: id, status: data.output.task_status, requestId: data.request_id };
}

export async function getTask(taskId, config) {
  if (!/^[A-Za-z0-9-]{1,128}$/.test(taskId)) throw new Error("Invalid task id");
  const data = await api(config, `/api/v1/tasks/${taskId}`);
  const output = data.output ?? {};
  return {
    taskId,
    status: output.task_status,
    videoUrl: output.video_url,
    lastFrameUrl: output.last_frame_url,
    error: output.code ? `${output.code}: ${output.message ?? ""}` : undefined,
    usage: data.usage,
    requestId: data.request_id,
  };
}

const DONE = new Set(["SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"]);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Polls until the task ends or the wait runs out. A task that is still running is returned as it is. */
export async function waitTask(taskId, config, options = {}) {
  const interval = options.intervalMs ?? 15_000;
  const deadline = Date.now() + (options.timeoutMs ?? 30 * 60_000);
  for (;;) {
    const task = await getTask(taskId, config);
    options.onPoll?.(task);
    if (DONE.has(task.status) || Date.now() + interval > deadline) return task;
    await sleep(interval);
  }
}

async function download(url, path, config) {
  // A result URL is signed and public for 24 hours; the API key is never sent to it.
  const response = await config.fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download failed: HTTP ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
  return path;
}

/** Saves a finished task's video (and last frame) into `dir`. */
export async function saveResult(task, dir, config, format = "mp4") {
  mkdirSync(dir, { recursive: true });
  const saved = {};
  if (task.videoUrl) saved.video = await download(task.videoUrl, join(dir, `video.${format}`), config);
  if (task.lastFrameUrl) saved.lastFrame = await download(task.lastFrameUrl, join(dir, "last_frame.jpg"), config);
  return saved;
}

/** Checks, submits, and optionally waits. Throws before spending anything when the plan has errors. */
export async function generate(input, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const result = draft(input, { cwd });
  if (!result.ok) {
    const error = new Error("The plan has errors; nothing was submitted.");
    error.issues = result.issues;
    throw error;
  }
  const waiting = result.plan.media.find((item) => afterSegment(item.src));
  if (waiting) throw new Error(`${waiting.id} continues from segment ${afterSegment(waiting.src)}; run this plan with the chain command.`);
  const config = options.config ?? clientConfig(options.env);
  const { urls, oss } = await resolveMedia(result.plan, config, { cwd });
  const request = buildRequest(result.plan, result.prompt, urls);
  const slug = (input.title ?? "video").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";
  const dir = resolve(options.outBase ?? cwd, options.out ?? join("out", `${slug}-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}`));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "plan.json"), `${JSON.stringify(input, null, 2)}\n`);
  writeFileSync(join(dir, "prompt.txt"), `${result.prompt}\n`);
  writeFileSync(join(dir, "request.json"), `${JSON.stringify(redactMedia(request), null, 2)}\n`);
  const job = await submit(request, config, { oss });
  const record = { ...job, dir, format: result.plan.output.format, issues: result.issues };
  writeFileSync(join(dir, "task.json"), `${JSON.stringify(record, null, 2)}\n`);
  if (options.wait === false) return record;
  return finish(job.taskId, dir, config, { ...options, format: result.plan.output.format });
}

/** Waits for a task and saves what it made. */
export async function finish(taskId, dir, config, options = {}) {
  const task = await waitTask(taskId, config, options);
  const saved = task.status === "SUCCEEDED" && dir ? await saveResult(task, dir, config, options.format) : {};
  const record = { ...task, dir, ...saved };
  if (dir && existsSync(dir)) writeFileSync(join(dir, "task.json"), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

// ---------------------------------------------------------------- chain

/** Plan files in order: files as given, folders expanded to their .json files sorted by name. */
export function chainFiles(paths) {
  return paths.flatMap((path) =>
    statSync(path).isDirectory()
      ? readdirSync(path).filter((name) => name.endsWith(".json")).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((name) => join(path, name))
      : [path],
  );
}

/**
 * Runs a long film as segments. A segment whose first frame is `after:<id>` waits for that
 * segment and starts from its last frame; every other segment is submitted at once, up to
 * `parallel` running together. Progress is kept in `<out>/chain.json`, so a later call picks up
 * where the last one stopped and never submits a segment twice. With `wait: false` it makes one
 * pass (save what finished, submit what is ready) and returns.
 */
export async function chain(files, options = {}) {
  const out = resolve(options.out ?? "out/chain");
  const parallel = options.parallel ?? 4;
  const segments = files.map((file) => {
    const id = basename(file).replace(/\.json$/i, "");
    const { input, cwd } = readPlan(file);
    const after = (input.media ?? []).map((item) => afterSegment(item.src)).find(Boolean);
    return { id, file: resolve(file), input, cwd, after };
  });
  const byId = new Map(segments.map((segment) => [segment.id, segment]));
  const problems = [];
  if (byId.size !== segments.length) problems.push("Two plan files have the same name; segment names must be unique.");
  segments.forEach((segment, index) => {
    if (segment.after && !segments.slice(0, index).some((earlier) => earlier.id === segment.after))
      problems.push(`${segment.id} continues from ${segment.after}, which is not an earlier segment.`);
    const result = draft(segment.input, { cwd: segment.cwd });
    for (const issue of result.issues.filter((entry) => entry.level === "error")) problems.push(`${segment.id}: ${issue.code}: ${issue.message}`);
  });
  if (problems.length) throw new Error(`Nothing was submitted.\n${problems.join("\n")}`);
  // A segment that another continues from must return its last frame.
  const continued = new Set(segments.map((segment) => segment.after).filter(Boolean));

  mkdirSync(out, { recursive: true });
  const statePath = join(out, "chain.json");
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { segments: {} };
  const save = () => writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
  const config = options.config ?? clientConfig(options.env);
  const interval = options.intervalMs ?? 30_000;
  const deadline = Date.now() + (options.timeoutMs ?? 6 * 60 * 60_000);

  for (;;) {
    for (const segment of segments) {
      const entry = state.segments[segment.id];
      if (!entry?.taskId || DONE.has(entry.status)) continue;
      const task = await getTask(entry.taskId, config);
      if (task.status === entry.status && !DONE.has(task.status)) continue;
      const saved = task.status === "SUCCEEDED" ? await saveResult(task, entry.dir, config, segment.input.output?.format ?? "mp4") : {};
      Object.assign(entry, { status: task.status, error: task.error, usage: task.usage, ...saved, finishedAt: DONE.has(task.status) ? new Date().toISOString() : undefined });
      options.onEvent?.(`${segment.id} ${task.status}${task.error ? ` ${task.error}` : ""}`);
      save();
    }
    let running = segments.filter((segment) => ["PENDING", "RUNNING"].includes(state.segments[segment.id]?.status)).length;
    for (const segment of segments) {
      if (state.segments[segment.id] || running >= parallel) continue;
      const before = segment.after ? state.segments[segment.after] : undefined;
      if (segment.after && before?.status !== "SUCCEEDED") {
        if (before && DONE.has(before.status)) {
          state.segments[segment.id] = { status: "BLOCKED", error: `${segment.after} ended ${before.status}` };
          save();
        }
        continue;
      }
      if (before && !before.lastFrame) {
        state.segments[segment.id] = { status: "BLOCKED", error: `${segment.after} returned no last frame` };
        save();
        continue;
      }
      const input = {
        ...segment.input,
        media: (segment.input.media ?? []).map((item) => (afterSegment(item.src) ? { ...item, src: before.lastFrame } : item)),
        ...(continued.has(segment.id) ? { output: { ...segment.input.output, lastFrame: true } } : {}),
      };
      const dir = join(out, segment.id);
      try {
        const job = await generate(input, { config, cwd: segment.cwd, out: dir, wait: false });
        state.segments[segment.id] = { taskId: job.taskId, status: job.status ?? "PENDING", dir, submittedAt: new Date().toISOString() };
        running++;
        options.onEvent?.(`${segment.id} submitted ${job.taskId}`);
      } catch (error) {
        // Throttled requests create no task: leave the segment for the next pass.
        if (/^HTTP 429\b/.test(error.message)) {
          options.onEvent?.(`${segment.id} throttled, will try again`);
          break;
        }
        state.segments[segment.id] = { status: "FAILED", error: error.message };
        options.onEvent?.(`${segment.id} FAILED ${error.message}`);
      }
      save();
    }
    const entries = segments.map((segment) => state.segments[segment.id]);
    const finished = entries.every((entry) => entry && (DONE.has(entry.status) || entry.status === "BLOCKED"));
    if (finished && entries.every((entry) => entry.status === "SUCCEEDED"))
      writeFileSync(join(out, "concat.txt"), entries.map((entry) => `file '${entry.video.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`).join("\n") + "\n");
    if (finished || options.wait === false || Date.now() + interval > deadline)
      return { out, finished, segments: segments.map((segment) => ({ id: segment.id, ...(state.segments[segment.id] ?? { status: segment.after ? "WAITING" : "QUEUED" }) })) };
    await sleep(interval);
  }
}

function redactMedia(request) {
  const media = request.input.media?.map((item) => (item.url.startsWith("data:") ? { ...item, url: `${item.url.slice(0, item.url.indexOf(",") + 1)}…(${item.url.length} chars)` } : item));
  return { ...request, input: { ...request.input, ...(media ? { media } : {}) } };
}

// ---------------------------------------------------------------- command line

const HELP = `happywan-auteur ${VERSION}: director's sheets for HappyWan video

Usage: auteur <command> [options]

  looks [id] [--lang en] [--md]     list the looks, or show one
  init [--task T] [--look ID]       print a starter plan (T: text, frames, reference, edit, extend)
  plan <file|-> [--json]            check a plan and show its prompt and request (offline, free)
  run <file|-> [--out DIR] [--no-wait] [--timeout MIN]
                                    submit a plan, wait, and save the video (billed)
  status <task_id> [--out DIR] [--wait] [--format mov]
                                    check a task; save its video once it has succeeded
  chain <files|folder> [--out DIR] [--no-wait] [--parallel N]
                                    run a long film as segments; a first frame "after:<segment>"
                                    starts from that segment's last frame (billed, resumable)
  mcp                               serve the same tools over MCP (stdio)

Environment for run and status:
  HAPPYWAN_API_KEY       API key for that address (WUYINGWAN_KEY, then DASHSCOPE_API_KEY, when unset)
  HAPPYWAN_BASE_URL      API origin. Default: the Wuying AI gateway, https://wyaigw-route-cn-shanghai.wuyinggw.com
                         For a Model Studio key: https://dashscope.aliyuncs.com, or its workspace
                         address https://<WorkspaceId>.<region>.maas.aliyuncs.com
  HAPPYWAN_WORKSPACE_ID  builds the workspace address with HAPPYWAN_REGION (default cn-beijing)
`;

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (!arg.startsWith("--")) rest.push(arg);
    else if (arg.startsWith("--no-")) flags[arg.slice(5)] = false;
    else if (["out", "lang", "task", "look", "timeout", "format", "interval", "parallel"].includes(arg.slice(2))) flags[arg.slice(2)] = argv[++index];
    else flags[arg.slice(2)] = true;
  }
  return { flags, rest };
}

function readPlan(file) {
  if (!file) throw new Error("Give a plan file, or - to read the plan from standard input.");
  const text = readFileSync(file === "-" ? 0 : file, "utf8");
  return { input: JSON.parse(text), cwd: file === "-" ? process.cwd() : dirname(resolve(file)) };
}

function printIssues(issues, stream = process.stderr) {
  const mark = { error: "✗", warn: "!", info: "·" };
  for (const issue of issues) stream.write(`${mark[issue.level]} ${issue.level} ${issue.code}: ${issue.message}\n`);
}

export function starterPlan(task = "text", look = "soft-natural") {
  const shots = [
    { len: 4, title: "建立", action: "谁在哪儿、正在做什么", camera: "全景，固定机位", sound: "环境声" },
    { len: 6, title: "变化", cut: "硬切", action: "发生了什么变化，按先后顺序写", camera: "中景缓慢推近到近景", lines: [{ who: "角色", how: "轻声", text: "一句台词" }] },
  ];
  const base = { title: "untitled", lang: "zh", model: "happywan", look, logline: "一句话说清：谁，在哪儿，经历了什么，最后看到什么", world: { scene: "地点、时间、天气", subjects: [{ name: "角色", desc: "年龄、外貌、服装", voice: "音色与说话方式" }] } };
  if (task === "frames") return { ...base, output: { duration: 10, ratio: "auto" }, media: [{ id: "start", src: "start.png", role: "first_frame" }, { id: "end", src: "end.png", role: "last_frame" }], shots };
  if (task === "reference") return { ...base, output: { duration: 10, ratio: "16:9" }, media: [{ id: "hero", src: "hero.png", use: "角色的外貌与发型", ignore: "原图的服装和背景" }, { id: "place", src: "place.png", use: "场景布局与建筑质感" }], shots };
  if (task === "edit") return { title: "untitled-edit", lang: "zh", model: "happywan", logline: "把指定时段改成新的内容", media: [{ id: "src", src: "source.mp4", role: "source" }], edits: [{ at: "0–5s", change: "把穿绿色T恤的人的帽子换成紫色毛线帽", keep: "人物动作与台词" }] };
  if (task === "extend") return { title: "untitled-extend", lang: "zh", model: "happywan", logline: "接下来发生什么，最后停在哪个画面", media: [{ id: "src", src: "source.mp4", role: "source" }], extend: { direction: "backward" }, output: { duration: 8 }, shots: [shots[1]] };
  return { ...base, output: { duration: 10, ratio: "16:9" }, shots };
}

async function main(argv) {
  const [command, ...args] = argv;
  const { flags, rest } = parseArgs(args);
  const print = (value) => process.stdout.write(typeof value === "string" ? `${value}\n` : `${JSON.stringify(value, null, 2)}\n`);
  if (!command || command === "help" || flags.help) return print(HELP);
  if (command === "version") return print(VERSION);
  if (command === "looks") {
    const lang = flags.lang ?? "zh";
    if (flags.md) return process.stdout.write(looksMarkdown(lang));
    if (rest[0]) {
      const look = resolveLook(rest[0], lang);
      if (look.unknown) throw new Error(`Unknown look: ${rest[0]}`);
      return print(look);
    }
    for (const look of loadLooks()) print(`${look.id.padEnd(22)} ${pick(lang)(look.name)}  —  ${pick(lang)(look.fits)}`);
    return;
  }
  if (command === "init") return print(starterPlan(flags.task, flags.look));
  if (command === "plan") {
    const { input, cwd } = readPlan(rest[0]);
    const result = draft(input, { cwd });
    if (flags.json) print({ ok: result.ok, issues: result.issues, prompt: result.prompt, request: result.request });
    else {
      print(result.prompt);
      print(`\n--- request (${[...result.prompt].length} chars) ---`);
      print({ ...result.request, input: { ...result.request.input, prompt: "(above)" } });
      printIssues(result.issues);
    }
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (command === "run") {
    const { input, cwd } = readPlan(rest[0]);
    try {
      const record = await generate(input, {
        cwd, out: flags.out, outBase: process.cwd(), wait: flags.wait !== false,
        timeoutMs: flags.timeout ? Number(flags.timeout) * 60_000 : undefined,
        intervalMs: flags.interval ? Number(flags.interval) * 1000 : undefined,
        onPoll: (task) => process.stderr.write(`${new Date().toISOString().slice(11, 19)} ${task.status}\n`),
      });
      print(record);
      if (record.status && !["SUCCEEDED", "PENDING", "RUNNING"].includes(record.status)) process.exitCode = 1;
      if (["PENDING", "RUNNING"].includes(record.status)) process.stderr.write(`Still ${record.status}. Do not submit again; resume with: auteur status ${record.taskId} --wait --out ${record.dir}\n`);
    } catch (error) {
      if (error.issues) printIssues(error.issues);
      throw error;
    }
    return;
  }
  if (command === "status") {
    if (!rest[0]) throw new Error("Give the task id.");
    const config = clientConfig();
    const options = { format: flags.format, timeoutMs: flags.wait ? (flags.timeout ? Number(flags.timeout) * 60_000 : undefined) : 0, onPoll: flags.wait ? (task) => process.stderr.write(`${new Date().toISOString().slice(11, 19)} ${task.status}\n`) : undefined };
    return print(await finish(rest[0], flags.out ? resolve(flags.out) : undefined, config, options));
  }
  if (command === "chain") {
    if (!rest.length) throw new Error("Give the plan files, or a folder of them.");
    const result = await chain(chainFiles(rest), {
      out: flags.out, wait: flags.wait !== false,
      parallel: flags.parallel ? Number(flags.parallel) : undefined,
      intervalMs: flags.interval ? Number(flags.interval) * 1000 : undefined,
      timeoutMs: flags.timeout ? Number(flags.timeout) * 60_000 : undefined,
      onEvent: (line) => process.stderr.write(`${new Date().toISOString().slice(11, 19)} ${line}\n`),
    });
    print(result);
    if (result.segments.some((segment) => ["FAILED", "BLOCKED", "CANCELED", "UNKNOWN"].includes(segment.status))) process.exitCode = 1;
    return;
  }
  if (command === "mcp") return serveMcp();
  throw new Error(`Unknown command: ${command}\n\n${HELP}`);
}

// ---------------------------------------------------------------- MCP (stdio)

const planSchema = { type: "object", description: "A director's sheet. See references/plan.md in the happywan-auteur skill for every field." };
export const MCP_TOOLS = [
  { name: "auteur_looks", description: "List the art-direction looks, or return one look's style words, palette, light, texture, camera, sound and things to avoid.", inputSchema: { type: "object", properties: { id: { type: "string" }, lang: { type: "string", enum: ["zh", "en"] } } } },
  { name: "auteur_plan", description: "Check a director's sheet and return the compiled HappyWan prompt, the API request and every issue found. Offline and free; call it before auteur_generate.", inputSchema: { type: "object", properties: { plan: planSchema, cwd: { type: "string", description: "Folder that relative media paths are resolved from." } }, required: ["plan"] } },
  { name: "auteur_generate", description: "Submit a director's sheet to HappyWan. This is billed by the second of video. Returns a task id at once unless wait is true.", inputSchema: { type: "object", properties: { plan: planSchema, cwd: { type: "string" }, out: { type: "string", description: "Folder to save into." }, wait: { type: "boolean", description: "Wait for the video (minutes). Default false." } }, required: ["plan"] } },
  { name: "auteur_status", description: "Check a HappyWan task. Once it has succeeded and out is given, download the video there.", inputSchema: { type: "object", properties: { task_id: { type: "string" }, out: { type: "string" }, wait: { type: "boolean" } }, required: ["task_id"] } },
];

export async function callTool(name, args = {}) {
  if (name === "auteur_looks") {
    const lang = args.lang ?? "zh";
    if (args.id) return resolveLook(args.id, lang);
    return loadLooks().map((look) => ({ id: look.id, name: pick(lang)(look.name), fits: pick(lang)(look.fits) }));
  }
  if (name === "auteur_plan") {
    const result = draft(args.plan, { cwd: args.cwd });
    return { ok: result.ok, issues: result.issues, prompt: result.prompt, request: result.request };
  }
  if (name === "auteur_generate") {
    try {
      return await generate(args.plan, { cwd: args.cwd, out: args.out, wait: args.wait === true });
    } catch (error) {
      if (error.issues) return { submitted: false, error: error.message, issues: error.issues };
      throw error;
    }
  }
  if (name === "auteur_status") return finish(args.task_id, args.out ? resolve(args.out) : undefined, clientConfig(), { timeoutMs: args.wait ? undefined : 0 });
  throw new Error(`Unknown tool: ${name}`);
}

export async function handleMcp(message) {
  const reply = (result) => ({ jsonrpc: "2.0", id: message.id, result });
  if (message.method === "initialize")
    return reply({ protocolVersion: message.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "happywan-auteur", version: VERSION } });
  if (message.method === "ping") return reply({});
  if (message.method === "tools/list") return reply({ tools: MCP_TOOLS });
  if (message.method === "tools/call") {
    try {
      const value = await callTool(message.params?.name, message.params?.arguments);
      return reply({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });
    } catch (error) {
      return reply({ isError: true, content: [{ type: "text", text: String(error.message ?? error) }] });
    }
  }
  if (message.id === undefined) return undefined;
  return { jsonrpc: "2.0", id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } };
}

function serveMcp() {
  const lines = createInterface({ input: process.stdin });
  lines.on("line", async (text) => {
    if (!text.trim()) return;
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
    }
    const answer = await handleMcp(message);
    if (answer) process.stdout.write(`${JSON.stringify(answer)}\n`);
  });
}

// npx runs this file through a symlink, so compare real paths.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message ?? error}\n`);
    process.exitCode = 1;
  });
