// 見た目を確かめる道具（画面の写真を撮る・横にはみ出す所を探す・前の版と部品の位置をくらべる）。
// 要るもの：Playwright（ブラウザを動かす道具。Claude Code の cloud 環境には入っている。package.json には入れていない）。
// 先に、別の端末で `node scripts/serve.mjs 8080` を動かしておく。
//
//   node scripts/look.cjs shots <出すフォルダ> [横幅=402] [light|dark]
//       全部のタブの写真を撮る（「名前-top.png」＝開いてすぐ見える範囲、「名前.png」＝ページ全体）。
//   node scripts/look.cjs overflow
//       横幅 440・430・402・393・390・375・360・320 で、画面の横にはみ出す部品が無いかを調べる。
//       ついでに、iPhone が暗い画面の設定（ダークモード）でも地の色が明るいままかも見る。
//   node scripts/look.cjs compare <前の版のアドレス> [横幅=402]
//       前の版と今の版で、部品の縦の位置とカードの高さをくらべる（「配置は変えない」を確かめる用）。
//       前の版の出し方：git archive <コミット> | tar -x -C <空のフォルダ> のあと、node <そのフォルダ>/scripts/serve.mjs 8081
//       差の数字は目安。丸い文字にする前の版（b0eeb45 まで）は、この作業場に入っている代わりの文字で出るので、
//       iPhone の文字とは数字や記号の幅が違う（行の折り返しが1行ずれることがある）。
//   node scripts/look.cjs movie [出すフォルダ]
//       いちばん下の絵を押して、動画が流れるか・終わると絵に戻るか・流れているあいだに押すと止まるかを見る。
//       出すフォルダを書くと、押す前・回っている場面・爆発の場面・終わったあとの写真も撮る。
//       見られるのは、この作業場のブラウザ（Chromium）での動きだけ。iPhone の Safari での動きと音は、実機で見てもらう。
//
// 今の版のアドレスは、環境変数 BASE で変えられる（何も書かなければ http://localhost:8080/）。
// 横幅 402 は夏目さんの iPhone の画面の横幅（夏目さんの画面の写真が横 1206 画素＝402 の3倍）。
const { chromium } = require("playwright");
const fs = require("fs");

const BASE = process.env.BASE || "http://localhost:8080/";
const AM = "2026-12-10T07:58:30+09:00";      // 平日の朝（行きのタブ用）
const PM = "2026-12-09T18:05:10+09:00";      // 平日の夕方（帰りのタブ用）
const HOLIDAY = "2026-12-12T10:20:30+09:00"; // 土曜（題の行の「土休日ダイヤ」が長い日）
// ブラウザを日本語の設定で動かす（時刻の入れ物が「06:05 PM」ではなく、iPhone と同じ「18:05」の形で写るように）
const JA = { args: ["--lang=ja-JP"], env: { ...process.env, LANG: "ja_JP.UTF-8", LANGUAGE: "ja" } };

// 画面を1つ開く。時計は iso の時刻で止める（残り時間の秒が動いて写真がぶれないように）
async function open(browser, { base = BASE, width = 402, height = 874, iso, tab = "iki", clicks = [], scheme = "light", scale = 1 }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, timezoneId: "Asia/Tokyo", locale: "ja-JP", colorScheme: scheme, serviceWorkers: "block" });
  await ctx.clock.install({ time: new Date(iso) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector("#status") && document.querySelector("#status").textContent === "");
  if (tab !== "iki") await page.click(`[data-tab="${tab}"]`);
  for (const c of clicks) {
    if (c.startsWith("SELECT:")) { const [sel, val] = c.slice(7).split("="); await page.selectOption(sel, val); }
    else await page.click(c);
  }
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.clock.runFor(1200);
  return { ctx, page, errors };
}

// 写真を撮る画面の一覧：[名前, 時刻, タブ, 押すもの]
const SCREENS = [
  ["01-iki", AM, "iki", []],
  ["02-kobuta-iki", AM, "shimbashi", []],
  ["03-aoto", AM, "aoto", []],
  ["04-kaeri", PM, "kaeri", []],
  ["05-kobuta-kaeri", PM, "homeShimbashi", []],
  ["06-home", PM, "home", []],
  ["07-kobuta-iki-tt", AM, "shimbashi", ["#sTTBtn"]],
  ["08-kaeri-tokyo-fast", PM, "kaeri", ["#kFromTokyo", "#kModeFast"]],
  ["09-kobuta-kaeri-min2", "2026-12-09T19:12:20+09:00", "homeShimbashi", ['#pHomeShimbashi [data-opt="min2"][data-val="1"]', "#pHomeShimbashi .medal-box summary"]],
  ["10-about", PM, "iki", [".wrap > details:nth-of-type(1) > summary", ".wrap > details:nth-of-type(2) > summary"]],
  ["11-holiday", HOLIDAY, "homeShimbashi", []],
  ["12-aoto-keikyu", "2026-12-10T06:57:20+09:00", "aoto", ["SELECT:#aDest=keikyu"]],   // 青砥経由 行き「新橋・京急川崎・横浜方面」：青砥始発で京急川崎まで1本の電車だけ（夏目さん 2026-12-10）
  ["13-aoto-narita", "2026-12-10T06:57:20+09:00", "aoto", ["SELECT:#aDest=narita"]],   // 青砥経由 行き「成田空港方面」：2つのターミナルに着く時刻
  ["14-home-yokohama", PM, "home", ["SELECT:#hFrom=yokohama"]],                        // 青砥経由 帰り：横浜から
  ["15-home-nihombashi", PM, "home", ["SELECT:#hFrom=nihombashi"]],                    // 青砥経由 帰り：日本橋から
];

async function shots(out, width, scheme) {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(JA);
  for (const [name, iso, tab, clicks] of SCREENS) {
    const { ctx, page, errors } = await open(b, { width, iso, tab, clicks, scheme, scale: 2 });
    for (const e of errors) console.log("エラー", name, e);
    await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
    await page.screenshot({ path: `${out}/${name}-top.png` });
    await ctx.close();
  }
  await b.close();
  console.log("撮った:", out, "（横幅", width + "、" + scheme + "）");
}

async function overflow() {
  const b = await chromium.launch(JA);
  let bad = 0;
  const cases = [
    [AM, "iki", []], [HOLIDAY, "iki", []], [HOLIDAY, "homeShimbashi", []], [HOLIDAY, "kaeri", []],
    [AM, "shimbashi", ["#sTTBtn"]], [AM, "aoto", []], [AM, "aoto", ["SELECT:#aDest=keikyu"]], ["2026-12-10T19:00:20+09:00", "aoto", ["SELECT:#aDest=keikyu"]], [AM, "aoto", ["SELECT:#aDest=narita"]],
    [PM, "kaeri", []], [PM, "kaeri", ["#kFromTokyo", "#kModeFast"]], [PM, "kaeri", ["#kFromTokyo"]],
    ["2026-12-09T19:12:20+09:00", "homeShimbashi", ["#hsTTBtn", '#pHomeShimbashi [data-opt="min2"][data-val="1"]', '#pHomeShimbashi [data-opt="bus"][data-val="1"]', '#pHomeShimbashi [data-opt="metro"][data-val="1"]', '#pHomeShimbashi [data-opt="nishi"][data-val="1"]']],
    [PM, "home", []], [PM, "home", ["SELECT:#hFrom=narita2"]], [PM, "home", ["SELECT:#hFrom=narita1"]], [PM, "home", ["SELECT:#hFrom=nihombashi"]], [PM, "home", ["SELECT:#hFrom=shimbashi"]],
    [PM, "home", ["SELECT:#hFrom=shinagawa"]], [PM, "home", ["SELECT:#hFrom=kawasaki"]], [PM, "home", ["SELECT:#hFrom=yokohama"]],
    [PM, "iki", [".wrap > details:nth-of-type(1) > summary", ".wrap > details:nth-of-type(2) > summary"]],
  ];
  let seen = null;
  for (const width of [440, 430, 402, 393, 390, 375, 360, 320]) {
    for (const [iso, tab, clicks] of cases) {
      const { ctx, page, errors } = await open(b, { width, height: 800, iso, tab, clicks, scheme: "dark" });
      const r = await page.evaluate(() => {
        const out = [];
        const de = document.documentElement;
        if (de.scrollWidth > de.clientWidth) out.push(`ページ全体 ${de.scrollWidth}>${de.clientWidth}`);
        for (const el of document.querySelectorAll(".card,.gtt,.opts,.opt,.medal-box,.tabs button,.seg,.ctrl,details,.gtt table,.gtt-btn,header,.route,.leg,.same-item,.chon,.xbtn")) {
          if (!el.offsetParent) continue;
          const rc = el.getBoundingClientRect();
          if (rc.right > de.clientWidth + 0.5 || rc.left < -0.5) out.push(`${el.className || el.tagName} が画面の外 ${Math.round(rc.left)}..${Math.round(rc.right)}`);
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "hidden") out.push(`${el.className || el.tagName} の中身がはみ出し ${el.scrollWidth}>${el.clientWidth}`);
        }
        return { out: [...new Set(out)].slice(0, 6), bg: getComputedStyle(document.body).backgroundColor, fonts: [...document.fonts].filter(f => f.status === "loaded").map(f => f.weight).join(",") };
      });
      if (r.out.length || errors.length) { bad++; console.log(width, tab, clicks.join(" "), JSON.stringify(r.out), errors.join(" / ")); }
      seen = seen || r;
      await ctx.close();
    }
  }
  await b.close();
  console.log("暗い画面の設定のときの地の色", seen.bg, " 読めたフォントの太さ", seen.fonts);
  console.log("はみ出し・エラー", bad, "件");
  if (bad) process.exitCode = 1;
}

async function compare(oldBase, width) {
  const b = await chromium.launch(JA);
  const measure = async (base, iso, tab, clicks) => {
    const { ctx, page } = await open(b, { base, width, iso, tab, clicks });
    const r = await page.evaluate(() => {
      const sec = [...document.querySelectorAll("section")].find(e => e.offsetParent);
      const box = (root, s) => { const e = [...root.querySelectorAll(s)].find(x => x.offsetParent); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)]; };
      return {
        parts: { 題の行: box(document, "header"), タブ: box(document, ".tabs"), 時刻表ボタン: box(sec, ".gtt-btn"), 時刻の行: box(sec, ".ctrl"), スイッチ: box(sec, ".opts"), 残り時間: box(sec, ".medals"), 一覧: box(sec, ".list") },
        cards: [...sec.querySelectorAll(".list > .card")].map(e => Math.round(e.getBoundingClientRect().height)),
      };
    });
    await ctx.close();
    return r;
  };
  const cases = [["行き", AM, "iki", []], ["子豚ダッシュ行き", AM, "shimbashi", []], ["行き 青砥経由", AM, "aoto", []], ["帰り 品川（座って帰る）", PM, "kaeri", []], ["帰り 東京（最速）", PM, "kaeri", ["#kFromTokyo", "#kModeFast"]], ["子豚ダッシュ帰り", PM, "homeShimbashi", []], ["帰り 青砥経由", PM, "home", []], ["土休日の子豚ダッシュ帰り", HOLIDAY, "homeShimbashi", []]];
  let worst = 0;
  for (const [name, iso, tab, clicks] of cases) {
    const a = await measure(oldBase, iso, tab, clicks), c = await measure(BASE, iso, tab, clicks);
    console.log("==", name);
    for (const k of Object.keys(a.parts)) {
      const x = a.parts[k], y = c.parts[k];
      if (!x || !y) continue;
      const dt = y[0] - x[0], dh = y[1] - x[1];
      if (k !== "一覧") worst = Math.max(worst, Math.abs(dt), Math.abs(dh));
      console.log("  ", k.padEnd(7, "　"), `前 上${x[0]} 高さ${x[1]}`.padEnd(18), `今 上${y[0]} 高さ${y[1]}`.padEnd(18), `差 上${dt >= 0 ? "+" : ""}${dt} 高さ${dh >= 0 ? "+" : ""}${dh}`);
    }
    const d = c.cards.map((h, i) => h - (a.cards[i] ?? h));
    d.forEach(v => { worst = Math.max(worst, Math.abs(v)); });
    console.log("   カードの高さ　前", a.cards.join(","), " 今", c.cards.join(","), " 差", d.join(","));
  }
  await b.close();
  console.log("いちばん大きい差（一覧全体の高さは除く）", worst, "px（横幅", width + "）");
}

// いちばん下の絵と動画。時計は止めない（止めると動画が進まない）
async function movie(out) {
  if (out) fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(JA);
  const ctx = await b.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2, timezoneId: "Asia/Tokyo", locale: "ja-JP", serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector("#status") && document.querySelector("#status").textContent === "");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const st = () => page.evaluate(() => { const f = document.getElementById("chonFrame"), v = document.getElementById("chonVideo"); return { 流れている: f.classList.contains("on"), 位置: +v.currentTime.toFixed(2), 止まっている: v.paused, 読めた動画: v.src.slice(0, 5), 文: document.getElementById("chonMsg").hidden ? "" : document.getElementById("chonMsg").textContent }; });
  const on = (yes, sec = 0) => page.waitForFunction(([y, s]) => document.getElementById("chonFrame").classList.contains("on") === y && document.getElementById("chonVideo").currentTime >= s, [yes, sec], { timeout: 15000 });
  const shot = async name => { if (out) await page.screenshot({ path: `${out}/movie-${name}.png` }); };
  await page.waitForFunction(() => document.getElementById("chonVideo").src.startsWith("blob:"), null, { timeout: 15000 });
  await page.waitForTimeout(400);
  const size = await page.evaluate(() => { const r = document.getElementById("chonFrame").getBoundingClientRect(), i = document.querySelector("#chonFrame img").getBoundingClientRect(); return `枠 ${Math.round(r.width)}×${Math.round(r.height)}、絵 ${Math.round(i.width)}×${Math.round(i.height)}、絵の下のふちからページのいちばん下まで ${Math.round(document.documentElement.scrollHeight - (r.bottom + scrollY))}px`; });
  console.log("押す前　", JSON.stringify(await st()), size);
  await shot("1-before");
  const t0 = Date.now();
  await page.click("#chonBtn");
  await on(true);
  console.log("押した　", JSON.stringify(await st()), "押してから流れだすまで", Date.now() - t0, "ミリ秒");
  await on(true, 3.5); await shot("2-kurukuru");
  await on(true, 6.3); await shot("3-bon");
  await on(false);
  console.log("終わった", JSON.stringify(await st()), "押してから", ((Date.now() - t0) / 1000).toFixed(1), "秒");
  await page.waitForTimeout(600); await shot("4-after");
  await page.click("#chonBtn"); await on(true, 1);
  await page.click("#chonBtn"); await page.waitForTimeout(500);
  console.log("もう一度押して、流れている途中で押した", JSON.stringify(await st()));
  console.log("エラー", errors.length ? errors.join(" / ") : "なし");
  await b.close();
  if (errors.length) process.exitCode = 1;
}

(async () => {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === "shots" && a) await shots(a, Number(b || 402), c || "light");
  else if (cmd === "overflow") await overflow();
  else if (cmd === "compare" && a) await compare(a, Number(b || 402));
  else if (cmd === "movie") await movie(a);
  else console.log("使い方は、このファイルのいちばん上の説明を見る（shots・overflow・compare・movie）");
})();
