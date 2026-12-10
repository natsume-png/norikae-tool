// 公開用の組み立て（scripts/build-site.mjs）の答え合わせ。
// 2026-11-04 に、sw.js の目印（VERSION / PRECACHE）がコメント行にだけ置き換わって本体に残り、
// 裏方（サービスワーカー）が一度も動いてへんかった。二度と起きんように、組み立てた結果を実際に動かして確かめる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { build } from "../scripts/build-site.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = mkdtempSync(join(tmpdir(), "kameari-dist-"));
const r = build(root, dist, { writeRootCopies: false });
process.on("exit", () => rmSync(dist, { recursive: true, force: true }));

// sw.js を、ブラウザの代わりの小さな環境で実際に読み込む（目印が残っていれば ReferenceError で落ちる）
function runSw() {
  const listeners = {};
  const Request = class { constructor(url, init) { this.url = url; this.init = init || {}; } };
  const sandbox = {
    self: { addEventListener: (k, f) => { listeners[k] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } },
    location: { origin: "https://example.test" },
    caches: null, fetch: null, Request, Response: class {}, URL, AbortController, setTimeout, clearTimeout, console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const result = vm.runInContext(readFileSync(join(dist, "sw.js"), "utf8") + "\n;({ VERSION, PRECACHE })", sandbox, { filename: "sw.js" });
  return { listeners, sandbox, ...result };
}

test("組み立て：sw.js に目印が残っておらず、版の印が git のコミットから付く", () => {
  const sw = readFileSync(join(dist, "sw.js"), "utf8");
  assert.ok(!sw.includes("__VERSION__") && !sw.includes("__PRECACHE__"), "目印が残っとる");
  assert.match(sw, new RegExp(`const VERSION = "${r.version}";`));
  assert.ok(r.version.startsWith(r.commit + "-"));
  const v = JSON.parse(readFileSync(join(dist, "version.json"), "utf8"));
  assert.deepEqual(v, { built: r.built, commit: r.commit, version: r.version });
});

test("組み立て：sw.js は読み込みで落ちず、install / activate / fetch の3つを受け持ち、保存一覧のファイルは全部 dist にある", () => {
  const { listeners, VERSION, PRECACHE } = runSw();
  assert.equal(VERSION, r.version);
  assert.deepEqual(Object.keys(listeners).sort(), ["activate", "fetch", "install"]);
  assert.ok(PRECACHE.includes("./") && PRECACHE.includes("./index.html") && PRECACHE.includes("./app.js") && PRECACHE.includes("./engine.js"));
  assert.ok(PRECACHE.includes("./data/holidays.json") && PRECACHE.includes("./data/transfers.json") && PRECACHE.includes("./version.json"));
  assert.ok(PRECACHE.includes("./sounds/dededen.mp3"), "デデデンの曲が保存一覧に無い");
  assert.ok(PRECACHE.includes("./sounds/wafu.mp3"), "和風の曲が保存一覧に無い");
  // 丸い文字のフォント（3つの太さ）。ライセンスの文書は dist に写すが、保存一覧には入れない
  for (const w of ["Medium", "Bold", "ExtraBold"]) assert.ok(PRECACHE.includes(`./fonts/MPLUSRounded1c-${w}.woff2`), `フォント（${w}）が保存一覧に無い`);
  assert.ok(existsSync(join(dist, "fonts/OFL.txt")), "フォントのライセンスの文書が dist に無い");
  // いちばん下の絵と、押すと流れる動画
  assert.ok(PRECACHE.includes("./movies/kobuta-chon.jpg"), "いちばん下の絵が保存一覧に無い");
  assert.ok(PRECACHE.includes("./movies/kobuta-chon.mp4"), "いちばん下の動画が保存一覧に無い");
  for (const u of PRECACHE) {
    const f = u === "./" ? "./index.html" : u;
    assert.ok(existsSync(join(dist, f)), `${u} が dist に無い`);
  }
});

test("組み立て：install は保存一覧を「一時保存を使わず」取りに行き、終わったら新しい裏方にすぐ切り替える", async () => {
  const { listeners, sandbox, PRECACHE } = runSw();
  let added = null, skipped = false, opened = null;
  sandbox.caches = { open: async name => { opened = name; return { addAll: async reqs => { added = reqs; } }; } };
  sandbox.self.skipWaiting = async () => { skipped = true; };
  let waited;
  listeners.install({ waitUntil: p => { waited = p; } });
  await waited;
  assert.equal(opened, "kameari-" + r.version);
  assert.deepEqual(added.map(x => x.url), PRECACHE);
  assert.ok(added.every(x => x.init.cache === "no-cache"));
  assert.ok(skipped);
});

test("組み立て：fetch はネット優先（no-cache）。ネットが落ちたら保存してある版、それも無ければ503", async () => {
  const { listeners, sandbox } = runSw();
  const store = new Map();
  sandbox.caches = { open: async () => ({ put: async (req, res) => { store.set(req.url, res); }, match: async req => store.get(req.url) || undefined }) };
  const respond = async (req, fetchImpl) => {
    sandbox.fetch = fetchImpl;
    let out;
    listeners.fetch({ request: req, respondWith: p => { out = p; } });
    return out;
  };
  const req = { method: "GET", url: "https://example.test/norikae-tool/app.js" };
  const fresh = { ok: true, body: "新", clone() { return this; } };
  let seenInit = null;
  assert.equal(await respond(req, async (q, init) => { seenInit = init; return fresh; }), fresh);
  assert.equal(seenInit.cache, "no-cache");
  // ネットが落ちた → さっき保存した版
  assert.equal(await respond(req, async () => { throw new Error("offline"); }), fresh);
  // 一部だけの応答（206。音などを少しずつ読むとき）は保存しない
  const part = { ok: true, status: 206, clone() { return this; } };
  const reqA = { method: "GET", url: "https://example.test/norikae-tool/sounds/dededen.mp3" };
  assert.equal(await respond(reqA, async () => part), part);
  assert.equal(store.has(reqA.url), false);
  // 保存も無い → 503
  const res = await respond({ method: "GET", url: "https://example.test/norikae-tool/none.json" }, async () => { throw new Error("offline"); });
  assert.ok(res instanceof sandbox.Response);
  // 別のサイトや GET 以外は裏方が触らない
  let touched = false;
  listeners.fetch({ request: { method: "POST", url: "https://example.test/x" }, respondWith: () => { touched = true; } });
  listeners.fetch({ request: { method: "GET", url: "https://other.test/x" }, respondWith: () => { touched = true; } });
  assert.equal(touched, false);
});

test("組み立て：文字のフォントは、保存してあればネットに確かめずにすぐ返す。保存が無ければネットから取って保存する", async () => {
  const { listeners, sandbox } = runSw();
  const store = new Map();
  sandbox.caches = { open: async () => ({ put: async (req, res) => { store.set(req.url, res); }, match: async req => store.get(req.url) || undefined }) };
  const respond = async (req, fetchImpl) => {
    sandbox.fetch = fetchImpl;
    let out;
    listeners.fetch({ request: req, respondWith: p => { out = p; } });
    return out;
  };
  const req = { method: "GET", url: "https://example.test/norikae-tool/fonts/MPLUSRounded1c-Bold.woff2" };
  const font = { ok: true, body: "字", clone() { return this; } };
  let calls = 0;
  assert.equal(await respond(req, async () => { calls++; return font; }), font);   // 1回めはネットから
  assert.equal(calls, 1);
  assert.equal(await respond(req, async () => { calls++; throw new Error("ネットは使わないはず"); }), font);   // 2回めは保存から
  assert.equal(calls, 1);
});

test("組み立て：いちばん下の絵と動画（movies/）も、保存してあればネットに確かめずにすぐ返す", async () => {
  const { listeners, sandbox } = runSw();
  const store = new Map();
  sandbox.caches = { open: async () => ({ put: async (req, res) => { store.set(req.url, res); }, match: async req => store.get(req.url) || undefined }) };
  const respond = async (req, fetchImpl) => {
    sandbox.fetch = fetchImpl;
    let out;
    listeners.fetch({ request: req, respondWith: p => { out = p; } });
    return out;
  };
  for (const name of ["kobuta-chon.mp4", "kobuta-chon.jpg"]) {
    const req = { method: "GET", url: "https://example.test/norikae-tool/movies/" + name };
    const body = { ok: true, status: 200, body: name, clone() { return this; } };
    let calls = 0;
    assert.equal(await respond(req, async () => { calls++; return body; }), body);   // 1回めはネットから
    assert.equal(await respond(req, async () => { calls++; throw new Error("ネットは使わないはず"); }), body);   // 2回めは保存から
    assert.equal(calls, 1);
  }
});

test("組み立て：保存してある動画に「一部だけ読む」要求が来たら、その範囲だけを 206 で返す（iPhone の Safari が動画を住所からじかに流すとき用）", async () => {
  const { listeners, sandbox } = runSw();
  // ブラウザの Response の代わり（中身と、状態の番号と、見出しを覚えるだけ）
  sandbox.Response = class { constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.headers = new Map(Object.entries(init.headers || {})); } };
  const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
  const whole = { ok: true, status: 200, headers: { get: k => (k.toLowerCase() === "content-type" ? "video/mp4" : null) }, arrayBuffer: async () => bytes.buffer.slice(0), clone() { return this; } };
  const url = "https://example.test/norikae-tool/movies/kobuta-chon.mp4";
  sandbox.caches = { open: async () => ({ put: async () => {}, match: async req => (req.url === url ? whole : undefined) }) };
  sandbox.fetch = async () => { throw new Error("ネットは使わないはず"); };
  const ask = async range => {
    let out;
    listeners.fetch({ request: { method: "GET", url, headers: { get: k => (k.toLowerCase() === "range" ? range : null) } }, respondWith: p => { out = p; } });
    return out;
  };
  // 範囲を求めていない要求（画面がふだん出す、丸ごと読む要求）には、丸ごとをそのまま返す
  assert.equal(await ask(null), whole);
  const cut = (r, from, to) => {
    assert.equal(r.status, 206);
    assert.equal(r.headers.get("Content-Range"), `bytes ${from}-${to}/1000`);
    assert.equal(r.headers.get("Content-Length"), String(to - from + 1));
    assert.equal(r.headers.get("Content-Type"), "video/mp4");
    assert.deepEqual([...new Uint8Array(r.body)], [...bytes.subarray(from, to + 1)]);
  };
  cut(await ask("bytes=0-1"), 0, 1);          // Safari が最初に出す「はじめの2バイトだけ」
  cut(await ask("bytes=100-199"), 100, 199);
  cut(await ask("bytes=900-"), 900, 999);     // 900バイトめから最後まで
  cut(await ask("bytes=-50"), 950, 999);      // うしろの50バイト
  cut(await ask("bytes=990-5000"), 990, 999); // 終わりを通りこした求めは、最後までに直す
  const bad = await ask("bytes=2000-");       // 動画より先から、は返せない
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get("Content-Range"), "bytes */1000");
});

test("いちばん下の絵と動画：画面が読み込むファイルがあり、動画は大きすぎない", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const app = readFileSync(join(root, "app.js"), "utf8");
  assert.ok(html.includes('src="./movies/kobuta-chon.jpg"'), "index.html が絵を読み込んでいない");
  assert.ok(app.includes('"./movies/kobuta-chon.mp4"'), "app.js が動画を読み込んでいない");
  // 画面は、動画を自分からは流さない（押したときだけ）。iPhone で画面いっぱいに切り替わらないよう playsinline を付ける
  const video = html.match(/<video[^>]*id="chonVideo"[^>]*>/)[0];
  assert.ok(video.includes("playsinline") && !/\b(autoplay|controls|loop|muted)\b/.test(video), video);
  const mp4 = statSync(join(dist, "movies/kobuta-chon.mp4")).size, jpg = statSync(join(dist, "movies/kobuta-chon.jpg")).size;
  // 夏目さんにもらったもとの動画は約10MB。画面用に小さくしたもの（約1.5MB）を入れる。もとの動画をそのまま入れたら気づけるように
  assert.ok(mp4 > 200_000 && mp4 < 3_000_000, `動画の大きさ ${mp4}`);
  assert.ok(jpg > 20_000 && jpg < 400_000, `絵の大きさ ${jpg}`);
  // 動画の入れ物は、目次（moov）が中身（mdat）より前（読み込みながら流せる並び）
  const head = readFileSync(join(dist, "movies/kobuta-chon.mp4")).subarray(0, 4096).toString("latin1");
  assert.ok(head.indexOf("moov") > 0 && (head.indexOf("mdat") < 0 || head.indexOf("moov") < head.indexOf("mdat")), "moov が mdat より後ろ");
});

test("遅れの情報を X で見るボタン：6つのタブの一覧のすぐ上にあり、決めた公式アカウントの投稿だけを新しい順でさがす行き先になっている", () => {
  // 夏目さん 2026-12-11：「ClaudeがXを読むのでなく、ユーザーにXを読ませればいい」。アプリは X を読まない（リンクを開くだけ）。
  // アカウントの名前は、2026-12-10〜11 に各社のページと X のプロフィールで確かめたもの（CLAUDE.md）
  const html = readFileSync(join(root, "index.html"), "utf8");
  const JR = ["JRE_F_Joban", "JRE_F_Tokaido", "JRE_F_Sobu", "C_line_info"], KQ = ["keiseirailway", "keikyu_official"];
  const want = { pIki: JR, pKaeri: JR, pShimbashi: JR, pHomeShimbashi: JR, pAoto: KQ, pHome: KQ };
  for (const [id, accounts] of Object.entries(want)) {
    const sec = html.match(new RegExp(`<section id="${id}"[\\s\\S]*?</section>`))[0];
    const links = sec.match(/<a class="xbtn"[^>]*>/g) || [];
    assert.equal(links.length, 1, `${id} のボタンの数`);
    // ボタンのすぐ次が一覧（一覧のすぐ上に置く）
    assert.match(sec, /<a class="xbtn"[^>]*>.*<\/a>\s*<div class="list"/, `${id}：ボタンのすぐ下が一覧になっていない`);
    const href = links[0].match(/href="([^"]+)"/)[1].replace(/&amp;/g, "&");
    const u = new URL(href);
    assert.equal(u.origin + u.pathname, "https://x.com/search", id);
    assert.equal(u.searchParams.get("f"), "live", `${id}：新しい順（f=live）になっていない`);
    assert.equal(u.searchParams.get("q"), accounts.map(a => "from:" + a).join(" OR "), id);
    // 別のアプリを開くリンクなので、もとの画面の情報を渡さない
    assert.ok(links[0].includes('target="_blank"') && links[0].includes('rel="noopener noreferrer"'), links[0]);
  }
  // アプリは X からデータを取らない（読むのは使う人）。X や Twitter のサーバーへ fetch するコードが無いこと
  for (const f of ["app.js", "engine.js", "sw.template.js"]) {
    assert.ok(!/(x\.com|twitter\.com|twimg\.com)/.test(readFileSync(join(root, f), "utf8")), `${f} に X のアドレスがある`);
  }
});

test("画面の言葉：丸い文字のフォントに、画面のファイル（index.html・app.js・engine.js）の文字が全部入っている", () => {
  // 入っていない文字があっても表示は崩れない（その文字だけ端末の文字で出る）が、画面の言葉を書きかえたのに
  // フォントを作り直し忘れた、を防ぐ。落ちたら python3 scripts/make-fonts.py を動かす。
  // 時刻表（data/）の文字は、週1チェックで増えることがあるので、ここでは調べない（組み立てのときに知らせるだけ）
  const have = new Set(readFileSync(join(root, "fonts/chars.txt"), "utf8"));
  const miss = new Set();
  for (const f of ["index.html", "app.js", "engine.js"]) for (const c of readFileSync(join(root, f), "utf8")) {
    const cp = c.codePointAt(0);
    if (cp > 0x20 && !have.has(c) && !(cp >= 0x1f000 && cp <= 0x1faff)) miss.add(c);
  }
  assert.deepEqual([...miss], [], "フォントに無い文字がある。python3 scripts/make-fonts.py で作り直す");
  assert.ok(Array.isArray(r.missingChars));
});

test("組み立て：index.html と app.js の読み込み先に版の印（?v=）が付く", () => {
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const app = readFileSync(join(dist, "app.js"), "utf8");
  assert.ok(html.includes(`src="./app.js?v=${r.version}"`), "app.js に版の印が無い");
  assert.ok(html.includes(`href="./styles.css?v=${r.version}"`), "styles.css に版の印が無い");
  assert.ok(app.includes(`from "./engine.js?v=${r.version}"`), "engine.js に版の印が無い");
  // 元の index.html / app.js（手元で試す用）は印なしのまま
  assert.ok(readFileSync(join(root, "index.html"), "utf8").includes('src="./app.js"'));
  assert.ok(readFileSync(join(root, "app.js"), "utf8").includes('from "./engine.js"'));
});
