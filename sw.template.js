// サービスワーカー（電波が弱くても開けるようにする裏方）。
// このファイルは雛形。scripts/build-site.mjs が下の VERSION と PRECACHE の目印を埋めて sw.js を作る。
// （注意：目印の文字列をこのコメントに書くと、置き換えがコメントに当たってしまうので書かない）
//
// 方針：ネットがつながるときは必ずネットから最新を取る（画面・計算・時刻表がちぐはぐにならんように）。
//      取れへんとき（圏外・電波が弱い）だけ、保存してある版を使う。
const VERSION = "__VERSION__";
const CACHE = "kameari-" + VERSION;
const PRECACHE = __PRECACHE__;
const NET_TIMEOUT_MS = 6000;

// 保存してある丸ごとの応答から、求められた範囲だけを切り出して返す（「一部だけ読む」要求への答え）。範囲を求めていない要求には、丸ごとをそのまま返す。
// iPhone の Safari は、動画を住所からじかに流すとき、「はじめの2バイトだけ」のように少しずつ求めてくる。そこへ丸ごとの応答を返すと流れないので、
// 求められた範囲だけを 206（一部だけの応答）の形にして返す。画面はふだん動画を丸ごと読んでから流すので、これは、それができなかったときの備え
async function partOf(req, res) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((req.headers && req.headers.get && req.headers.get("range")) || "");
  if (!m || (m[1] === "" && m[2] === "")) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);          // 「bytes=-500」は、うしろの500バイト
  const end = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);  // 「bytes=100-」は、100バイトめから最後まで
  if (start >= size || end < start) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  return new Response(buf.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers: {
    "Content-Type": res.headers.get("Content-Type") || "application/octet-stream",
    "Content-Range": "bytes " + start + "-" + end + "/" + size, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" } });
}

self.addEventListener("install", e => {
  // 保存するときもブラウザの一時保存は使わず、サーバーに確かめてから取る
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: "no-cache" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    // 文字のフォントと、いちばん下の絵・動画（movies/）は、保存してあればそれをすぐ使う。
    // フォントは、毎回ネットに確かめると、開くたびに文字の形が一瞬変わって見えるため。
    // 動画は大きい（約1.5MB）ので、押したらすぐ流れるように、また電波の弱いところで待たされないようにするため。
    // どちらも、変わるのは新しい版を公開したときだけで、そのときは保存先ごと新しくなる
    const path = new URL(req.url).pathname;
    if (path.includes("/fonts/") || path.includes("/movies/")) {
      const hit = await c.match(req);
      if (hit) return partOf(req, hit);
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), NET_TIMEOUT_MS);
      const r = await fetch(req, { signal: ctrl.signal, cache: "no-cache" });
      clearTimeout(timer);
      if (r && r.ok && r.status !== 206) c.put(req, r.clone()).catch(() => {});   // 一部だけの応答（206）は保存できへんので保存しない
      return r;
    } catch (err) {
      const cached = await c.match(req, { ignoreSearch: true });
      return cached || new Response("オフラインで、まだ保存されてへんページや。", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  })());
});
