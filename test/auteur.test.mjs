import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  LIMITS, MCP_TOOLS, buildRequest, callTool, chain, chainFiles, clientConfig, draft, generate, getTask, handleMcp,
  loadLooks, looksMarkdown, resolveLook, speechSeconds, starterPlan,
} from "../bin/auteur.mjs";

const root = new URL("..", import.meta.url).pathname;
const codes = (result, level) => result.issues.filter((issue) => issue.level === level).map((issue) => issue.code);
const text = { title: "t", logline: "一只橘猫在屋顶追银杏叶", output: { duration: 5 } };

test("every look is complete in both languages and the generated docs are current", () => {
  const looks = loadLooks();
  assert.ok(looks.length >= 20);
  assert.equal(new Set(looks.map((look) => look.id)).size, looks.length);
  for (const look of looks) {
    for (const field of ["name", "lead", "palette", "light", "texture", "camera", "sound", "fits"])
      assert.ok(look[field]?.length === 2 && look[field].every((value) => value.trim()), `${look.id}.${field}`);
    assert.equal(look.avoid.length, 2, look.id);
    assert.match(look.id, /^[a-z0-9-]+$/);
  }
  const folder = join(root, "skills/happywan-auteur/references");
  assert.equal(readFileSync(join(folder, "looks.md"), "utf8"), looksMarkdown("zh"));
  assert.equal(readFileSync(join(folder, "looks.en.md"), "utf8"), looksMarkdown("en"));
});

test("the bundled examples and starter plans compile without errors", () => {
  for (const file of readdirSync(join(root, "examples")).filter((name) => name.endsWith(".json"))) {
    const result = draft(JSON.parse(readFileSync(join(root, "examples", file), "utf8")), { cwd: join(root, "examples") });
    assert.deepEqual(codes(result, "error"), [], file);
  }
  for (const task of ["text", "frames", "reference", "edit", "extend"])
    assert.deepEqual(codes(draft(starterPlan(task)), "error"), [], task);
});

test("a text plan becomes a four-part prompt and an auto request", () => {
  const result = draft({
    ...text, look: "ink-wash", output: { duration: 10, ratio: "9:16", lastFrame: true },
    world: { scene: "雪后的山寺", subjects: [{ name: "僧人", desc: "灰袍", voice: "低沉" }] },
    shots: [{ len: 4, action: "僧人扫雪", camera: "全景固定" }, { len: 6, action: "抬头看飞鸟", lines: [{ who: "僧人", how: "低声", text: "春天快到了。" }] }],
  });
  assert.equal(result.ok, true);
  assert.match(result.prompt, /^【概要】\n水墨手绘动画，国风写意。一只橘猫/);
  for (const part of ["【整体设定】", "美学：水墨手绘动画", "【分镜】", "镜头2（0:04–0:10）", "僧人（低声）说：「春天快到了。」", "避免：写实照片质感"])
    assert.ok(result.prompt.includes(part), part);
  assert.deepEqual(result.request.parameters, { reference_task_type: "auto", resolution: "720P", ratio: "9:16", duration: 10, audio: true, return_last_frame: true });
  assert.equal(result.request.input.media, undefined);
});

test("media ids become per-kind labels in upload order, and frames are named by role", () => {
  const result = draft({
    logline: "@girl 在 @alley 里撑伞", output: { duration: 5 },
    media: [
      { id: "girl", src: "https://x.test/a.png", use: "女孩外貌", ignore: "原服装" },
      { id: "move", src: "https://x.test/m.mp4", use: "递伞动作" },
      { id: "alley", src: "https://x.test/b.jpg" },
      { id: "voice", src: "https://x.test/v.wav", use: "女孩音色" },
    ],
  });
  assert.equal(result.ok, true);
  assert.ok(result.prompt.includes("@图片1 在 @图片2 里撑伞"));
  assert.ok(result.prompt.includes("- @图片1：女孩外貌；不参考原服装。"));
  assert.ok(result.prompt.includes("- @视频1：递伞动作。") && result.prompt.includes("- @音频1：女孩音色。"));
  assert.deepEqual(result.request.input.media.map((item) => item.type), ["reference_image", "reference_video", "reference_image", "reference_audio"]);
  assert.equal(result.request.parameters.reference_task_type, "reference");
  assert.equal(result.request.parameters.ratio, "adaptive");

  const frames = draft({ logline: "从 @a 到 @b", media: [{ id: "a", src: "a.png", role: "first_frame" }, { id: "b", src: "b.png", role: "last_frame" }] });
  assert.ok(frames.prompt.includes("从 首帧图 到 尾帧图"));
  assert.deepEqual(frames.request.input.media.map((item) => item.type), ["first_frame", "last_frame"]);
  assert.equal(frames.request.parameters.reference_task_type, "auto");

  const english = draft({ lang: "en", look: "noir-mono", logline: "@d walks in", media: [{ id: "d", src: "https://x.test/d.png", use: "the detective's face" }] });
  assert.ok(english.prompt.includes("@Image1 walks in") && english.prompt.includes("- @Image1: the detective's face."));
  assert.ok(english.prompt.startsWith("[Summary]\nBlack-and-white film style"));
});

test("rules the API enforces are caught before anything is sent", () => {
  const mixed = draft({ logline: "x", media: [{ id: "a", src: "a.png", role: "first_frame" }, { id: "b", src: "https://x.test/b.png", use: "人物" }] });
  assert.ok(codes(mixed, "error").includes("frames_mixed"));

  const edit = draft({ media: [{ id: "s", src: "https://x.test/s.mp4" }], edits: [{ at: "0–5s", change: "把帽子换成紫色毛线帽", keep: "动作" }], output: { duration: 10, ratio: "16:9" } });
  assert.deepEqual(codes(edit, "error").sort(), ["adaptive_ratio", "edit_duration"]);
  const goodEdit = draft({ media: [{ id: "s", src: "https://x.test/s.mp4" }], edits: [{ at: "0–5s", change: "把帽子换成紫色毛线帽", keep: "动作" }] });
  assert.equal(goodEdit.ok, true);
  assert.deepEqual([goodEdit.request.parameters.reference_task_type, goodEdit.request.parameters.duration, goodEdit.request.parameters.ratio], ["edit", -1, "adaptive"]);
  assert.ok(goodEdit.prompt.startsWith("编辑 @视频1。") && goodEdit.prompt.includes("- 0–5s：把帽子换成紫色毛线帽。保持动作不变。"));

  const extend = draft({ logline: "她推门进屋", media: [{ id: "s", src: "https://x.test/s.mp4" }], extend: { direction: "both", before: 3, after: 5 } });
  assert.equal(extend.request.parameters.reference_task_type, "extend");
  assert.ok(extend.prompt.startsWith("基于 @视频1 进行双向延长，向前延长3秒，向后延长5秒。"));

  assert.ok(codes(draft({ ...text, output: { duration: 46 } }), "error").includes("duration"));
  assert.ok(codes(draft({ ...text, output: { duration: 5.5 } }), "error").includes("duration"));
  assert.ok(codes(draft({ ...text, output: { ratio: "2:1" } }), "error").includes("ratio"));
  assert.ok(codes(draft({ ...text, look: "nope" }), "error").includes("look"));
  assert.ok(codes(draft({ ...text, logline: "参考 @ghost" }), "error").includes("media_ref"));
  assert.ok(codes(draft({ ...text, shots: [{ len: 4, action: "a" }, { len: 4, action: "b" }] }), "error").includes("shots_overflow"));
  const many = Array.from({ length: LIMITS.images + 1 }, (_, index) => ({ id: `i${index}`, src: `https://x.test/${index}.png`, use: "参考" }));
  assert.ok(codes(draft({ logline: "x", media: many }), "error").includes("media_count"));
  assert.ok(codes(draft({ logline: "x", media: [{ id: "a", src: "clip.avi", kind: "video" }] }), "error").includes("media_format"));
});

test("warnings point at prompts that tend to fail", () => {
  assert.equal(speechSeconds([{ text: "一二三四五六七八九十" }, { text: "one two three four five" }]), 2);
  const dense = draft({ ...text, shots: [{ len: 2, action: "她说话", lines: [{ who: "她", text: "这句台词实在太长了两秒钟之内根本不可能清楚说完" }] }, { len: 3, action: "沉默" }] });
  assert.ok(codes(dense, "warn").includes("speech_density"));
  assert.ok(codes(draft({ ...text, logline: "很有电影感的8K画面" }), "warn").includes("vague_words"));
  assert.ok(codes(draft({ logline: "x", media: [{ id: "a", src: "https://x.test/a.png" }] }), "warn").includes("media_unbound"));
  assert.ok(codes(draft({ ...text, output: { duration: 5, audio: false }, shots: [{ len: 5, action: "a", sound: "雨声" }] }), "warn").includes("audio_off"));
  assert.ok(codes(draft({ ...text, output: { duration: 10 }, shots: [{ len: 5, action: "a" }] }), "warn").includes("shots_short"));
});

test("a look can be dialled, overridden and accented", () => {
  const look = resolveLook({ id: "wool-felt", strength: "bold", palette: "只用黑白", accent: { id: "pop-collage", on: "背景海报" }, avoid: ["真人"] });
  assert.equal(look.palette, "只用黑白");
  assert.ok(look.avoid.includes("真人") && look.avoid.includes("写实皮肤"));
  const result = draft({ ...text, look: { id: "wool-felt", strength: "bold", accent: { id: "pop-collage", on: "背景海报" } } });
  assert.ok(result.prompt.includes("人物、道具与场景统一采用这一风格") && result.prompt.includes("局部点缀：背景海报采用新波普艺术"));
});

/** A stand-in for the video API: create, query, temporary upload and the result file. */
async function fakeApi(handler) {
  const calls = [];
  const server = createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      calls.push({ method: request.method, url: request.url, headers: request.headers, body });
      const answer = handler({ method: request.method, url: request.url, headers: request.headers, body }, calls.length);
      response.writeHead(answer.status ?? 200, { "Content-Type": answer.type ?? "application/json" });
      response.end(typeof answer.body === "string" || Buffer.isBuffer(answer.body) ? answer.body : JSON.stringify(answer.body));
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { calls, baseUrl, close: () => new Promise((done) => server.close(done)), config: { apiKey: "sk-test-secret", baseUrl, uploadBaseUrl: baseUrl, fetch } };
}

test("run submits once, polls, and saves the video and last frame", async () => {
  let polls = 0;
  const api = await fakeApi(({ method, url }) => {
    if (method === "POST" && url.endsWith("/video-synthesis")) return { body: { output: { task_id: "task-1", task_status: "PENDING" }, request_id: "r1" } };
    if (url === "/api/v1/tasks/task-1")
      return ++polls < 2
        ? { body: { output: { task_id: "task-1", task_status: "RUNNING" } } }
        : { body: { output: { task_id: "task-1", task_status: "SUCCEEDED", video_url: `${api.baseUrl}/files/v.mp4`, last_frame_url: `${api.baseUrl}/files/f.jpg` }, usage: { duration: 5, SR: 720 } } };
    if (url.startsWith("/files/")) return { type: "application/octet-stream", body: Buffer.from(`bytes of ${url}`) };
    return { status: 404, body: { code: "NotFound", message: "no" } };
  });
  const dir = mkdtempSync(join(tmpdir(), "auteur-"));
  const record = await generate({ ...text, output: { duration: 5, lastFrame: true } }, { config: api.config, out: dir, intervalMs: 5 });
  await api.close();
  assert.equal(record.status, "SUCCEEDED");
  assert.equal(readFileSync(record.video, "utf8"), "bytes of /files/v.mp4");
  assert.equal(readFileSync(record.lastFrame, "utf8"), "bytes of /files/f.jpg");
  const [create, ...rest] = api.calls;
  assert.equal(api.calls.filter((call) => call.method === "POST").length, 1);
  assert.equal(create.headers["x-dashscope-async"], "enable");
  assert.equal(create.headers.authorization, "Bearer sk-test-secret");
  assert.equal(create.headers["x-dashscope-ossresourceresolve"], undefined);
  assert.equal(JSON.parse(create.body).parameters.duration, 5);
  for (const call of rest.filter((entry) => entry.url.startsWith("/files/"))) assert.equal(call.headers.authorization, undefined);
  assert.ok(readFileSync(join(dir, "prompt.txt"), "utf8").includes("橘猫"));
  assert.equal(JSON.parse(readFileSync(join(dir, "task.json"), "utf8")).taskId, "task-1");
});

test("a chain submits free segments at once, continues from last frames, and resumes without resubmitting", async () => {
  const dir = mkdtempSync(join(tmpdir(), "auteur-"));
  const plans = join(dir, "plans");
  mkdirSync(plans);
  const write = (name, plan) => writeFileSync(join(plans, `${name}.json`), JSON.stringify(plan));
  write("s1", { ...text, logline: "车库，夜" });
  write("s2", { title: "s2", logline: "接着开出车库", media: [{ id: "start", src: "after:s1", role: "first_frame" }], output: { duration: 5, ratio: "auto" } });
  write("s10", { ...text, logline: "山路，黎明" });
  const created = [];
  const finishedTasks = new Set();
  const api = await fakeApi(({ method, url, body }) => {
    if (method === "POST" && url.endsWith("/video-synthesis")) {
      const id = `task-${created.length + 1}`;
      created.push({ id, body: JSON.parse(body) });
      return { body: { output: { task_id: id, task_status: "PENDING" } } };
    }
    const id = url.split("/").at(-1);
    if (url.startsWith("/api/v1/tasks/"))
      return finishedTasks.has(id)
        ? { body: { output: { task_id: id, task_status: "SUCCEEDED", video_url: `${api.baseUrl}/files/${id}.mp4`, last_frame_url: `${api.baseUrl}/files/${id}.jpg` } } }
        : { body: { output: { task_id: id, task_status: "RUNNING" } } };
    if (url.startsWith("/files/")) return { type: "application/octet-stream", body: Buffer.from(`frame of ${id}`) };
    return { status: 404, body: {} };
  });
  const files = chainFiles([plans]);
  assert.deepEqual(files.map((file) => file.split(/[\\/]/).at(-1)), ["s1.json", "s2.json", "s10.json"]);
  const out = join(dir, "out");
  let pass = await chain(files, { config: api.config, out, wait: false });
  assert.deepEqual(pass.segments.map((segment) => segment.status), ["PENDING", "WAITING", "PENDING"]);
  assert.equal(created.length, 2);
  assert.equal(created[0].body.parameters.return_last_frame, true);
  assert.equal(created[1].body.parameters.return_last_frame, undefined);
  pass = await chain(files, { config: api.config, out, wait: false });
  assert.equal(created.length, 2, "a running segment is not submitted again");
  finishedTasks.add("task-1");
  pass = await chain(files, { config: api.config, out, wait: false });
  assert.equal(created.length, 3);
  const media = created[2].body.input.media;
  assert.equal(media[0].type, "first_frame");
  assert.equal(media[0].url, `data:image/jpeg;base64,${Buffer.from("frame of task-1.jpg").toString("base64")}`);
  finishedTasks.add("task-2").add("task-3");
  pass = await chain(files, { config: api.config, out, intervalMs: 5 });
  await api.close();
  assert.ok(pass.finished);
  assert.deepEqual(pass.segments.map((segment) => segment.status), ["SUCCEEDED", "SUCCEEDED", "SUCCEEDED"]);
  assert.equal(readFileSync(join(out, "concat.txt"), "utf8").split("\n").filter(Boolean).length, 3);
  write("s3", { title: "s3", logline: "x", media: [{ id: "start", src: "after:missing", role: "first_frame" }] });
  await assert.rejects(chain(chainFiles([plans]), { config: api.config, out, wait: false }), /Nothing was submitted[\s\S]*not an earlier segment/);
  assert.ok(codes(draft({ ...text, media: [{ id: "x", src: "after:s1" }] }), "error").includes("after_role"));
});

test("local images are inlined, local video is uploaded, and the request says so", async () => {
  const dir = mkdtempSync(join(tmpdir(), "auteur-"));
  writeFileSync(join(dir, "hero.png"), Buffer.from([137, 80, 78, 71]));
  writeFileSync(join(dir, "move.mp4"), Buffer.from("fake video"));
  const api = await fakeApi(({ method, url }) => {
    if (url.startsWith("/api/v1/uploads?action=getPolicy&model=happywan")) return { body: { data: { policy: "p", signature: "s", upload_dir: "dashscope-instant/u/1", upload_host: `${api.baseUrl}/oss`, oss_access_key_id: "ak", x_oss_object_acl: "private", x_oss_forbid_overwrite: "true" } } };
    if (method === "POST" && url === "/oss") return { body: "" , type: "text/plain" };
    if (method === "POST") return { body: { output: { task_id: "task-2", task_status: "PENDING" } } };
    return { status: 404, body: {} };
  });
  const record = await generate({ logline: "@hero 做 @move 的动作", media: [{ id: "hero", src: "hero.png", use: "人物" }, { id: "move", src: "move.mp4", use: "动作" }] }, { config: api.config, cwd: dir, out: join(dir, "out"), wait: false });
  await api.close();
  assert.equal(record.taskId, "task-2");
  const upload = api.calls.find((call) => call.url === "/oss");
  assert.match(upload.headers["content-type"], /^multipart\/form-data/);
  assert.ok(upload.body.includes("dashscope-instant/u/1/") && upload.body.includes("fake video"));
  const create = api.calls.at(-1);
  assert.equal(create.headers["x-dashscope-ossresourceresolve"], "enable");
  const media = JSON.parse(create.body).input.media;
  assert.equal(media[0].url, "data:image/png;base64,iVBORw==");
  assert.match(media[1].url, /^oss:\/\/dashscope-instant\/u\/1\/\d+-move\.mp4$/);
  assert.ok(!readFileSync(join(dir, "out", "request.json"), "utf8").includes("iVBORw=="));
});

test("a plan with errors is never submitted, and API errors do not leak the key", async () => {
  const api = await fakeApi(() => ({ status: 403, body: { code: "AccessDenied", message: "key sk-test-secret has no access to model" } }));
  await assert.rejects(generate({ ...text, output: { duration: 99 } }, { config: api.config }), /nothing was submitted/);
  assert.equal(api.calls.length, 0);
  await assert.rejects(getTask("task-1", api.config), (error) => /HTTP 403 AccessDenied/.test(error.message) && !error.message.includes("sk-test-secret"));
  await assert.rejects(getTask("../evil", api.config), /Invalid task id/);
  await api.close();
});

test("the client is configured from the environment", () => {
  assert.equal(clientConfig({ HAPPYWAN_API_KEY: "k", HAPPYWAN_WORKSPACE_ID: "ws-1" }).baseUrl, "https://ws-1.cn-beijing.maas.aliyuncs.com");
  assert.equal(clientConfig({ DASHSCOPE_API_KEY: "k", HAPPYWAN_BASE_URL: "https://gw.example.com/compatible-mode/v1/" }).baseUrl, "https://gw.example.com");
  assert.throws(() => clientConfig({ HAPPYWAN_BASE_URL: "https://x.test" }), /HAPPYWAN_API_KEY/);
  assert.equal(clientConfig({ HAPPYWAN_API_KEY: "k" }).baseUrl, "https://wyaigw-route-cn-shanghai.wuyinggw.com");
  assert.equal(clientConfig({ WUYINGWAN_KEY: "gw", DASHSCOPE_API_KEY: "ms" }).apiKey, "gw");
  assert.equal(clientConfig({ HAPPYWAN_API_KEY: "k", WUYINGWAN_KEY: "gw" }).apiKey, "k");
  assert.equal(clientConfig({ HAPPYWAN_API_KEY: "k", HAPPYWAN_BASE_URL: "https://wyaigw-route-cn-shanghai.wuyinggw.com/v1" }).baseUrl, "https://wyaigw-route-cn-shanghai.wuyinggw.com");
  assert.throws(() => clientConfig({ HAPPYWAN_API_KEY: "k", HAPPYWAN_BASE_URL: "https://user:pw@x.test" }), /origin/);
});

test("the MCP server lists and calls the tools", async () => {
  const init = await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(init.result.serverInfo.name, "happywan-auteur");
  assert.equal(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }), undefined);
  const list = await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(list.result.tools.map((tool) => tool.name), MCP_TOOLS.map((tool) => tool.name));
  const call = await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "auteur_plan", arguments: { plan: text } } });
  assert.equal(JSON.parse(call.result.content[0].text).ok, true);
  assert.equal((await callTool("auteur_looks", { id: "ink-wash", lang: "en" })).name, "Ink wash");
  const bad = await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nope" } });
  assert.equal(bad.result.isError, true);
  const blocked = await callTool("auteur_generate", { plan: { ...text, output: { duration: 99 } } });
  assert.equal(blocked.submitted, false);
});

test("every plan shown in the docs compiles without errors", () => {
  let plans = 0;
  for (const file of ["README.md", "README.zh-CN.md", "docs/usage.md", "docs/usage.zh-CN.md"]) {
    for (const [, block] of readFileSync(join(root, file), "utf8").matchAll(/```json\n([\s\S]*?)```/g)) {
      const plan = JSON.parse(block);
      if (!plan.logline && !plan.edits) continue;
      plans++;
      assert.deepEqual(codes(draft(plan, { cwd: root }), "error"), [], `${file}: ${plan.logline ?? plan.title}`);
    }
  }
  assert.ok(plans >= 10);
});

test("an address without temporary storage asks for a public URL instead", async () => {
  const dir = mkdtempSync(join(tmpdir(), "auteur-"));
  writeFileSync(join(dir, "move.mp4"), Buffer.from("fake video"));
  const api = await fakeApi(({ url }) => (url.startsWith("/api/v1/uploads") ? { status: 404, body: "", type: "text/plain" } : { body: { output: { task_id: "t", task_status: "PENDING" } } }));
  await assert.rejects(
    generate({ logline: "@move", media: [{ id: "move", src: "move.mp4", use: "动作" }] }, { config: api.config, cwd: dir, out: join(dir, "out"), wait: false }),
    /move\.mp4 needs a temporary upload.*public http\(s\) URL/,
  );
  assert.equal(api.calls.filter((call) => call.url.endsWith("/video-synthesis")).length, 0);
  await api.close();
});
