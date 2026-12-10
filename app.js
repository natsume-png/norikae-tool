// 亀有の達人 ― 画面側（データの読み込み、入力、表示）。計算は engine.js に任せる。
import { toMin, fmt, toInput, dayKind, DEST, ikiCandidates, kaeriCandidates, shimbashiCandidates, aotoCandidates, kameariCandidates, kobutaCandidates, rideCount, attachPlatforms, kobutaMedal, kobutaGolden, kobutaGroups, kameariGroups, comfortLevel, AOTO_KAWASAKI_LEAD, AOTO_HOME } from "./engine.js";

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

// ---- データの読み込み（data/ の JSON。平日・土休日の両方を最初に読む）----
const KINDS = { wd: "weekday", hd: "holiday" };
// 必ず要るもの
const FILES = k => ({
  jrUp: `./data/jr-joban-local-up-${k}.json`,        // 常磐線各停 上り（亀有発→綾瀬、松戸発→亀有、JR直通は千代田線内も）
  jrDown: `./data/jr-joban-local-down-${k}.json`,    // 千代田線→常磐線各停 下り（北千住発→亀有）
  shinagawa: `./data/jr-shinagawa-joban-${k}.json`,  // 品川始発の各列車（停車駅の着・発・番線）
  ayase: `./data/ekitan-metro-chiyoda-ayase-${k}.json`, // 綾瀬駅 代々木上原方面の全列車（始発の見分け用）
  jrRapidUp: `./data/jr-joban-rapid-up-${k}.json`,   // 常磐線快速 上り（北千住→日暮里・上野・新橋）
  yamanote: `./data/jr-yamanote-outer-${k}.json`,    // 山手線 外回り（日暮里→東京→新橋）
  keihin: `./data/jr-keihintohoku-south-${k}.json`,  // 京浜東北線 南行
  jrRapidDown: `./data/jr-joban-rapid-down-${k}.json`, // 常磐線快速 下り（品川・上野→北千住・松戸）
  yamanoteInner: `./data/jr-yamanote-inner-${k}.json`, // 山手線 内回り（新橋→上野→日暮里→西日暮里）
  keihinNorth: `./data/jr-keihintohoku-north-${k}.json`, // 京浜東北線 北行（川崎→品川→上野→西日暮里）
  tokaidoUp: `./data/jr-tokaido-up-${k}.json`,       // 東海道線 上り（川崎→品川→東京→上野）
  utlNorth: `./data/jr-utl-north-${k}.json`,         // 上野東京ライン 北行
  keiyoDown: `./data/jr-keiyo-down-${k}.json`,       // 京葉線 下り（東京→西船橋。武蔵野線直通は西船橋まで）
  musashinoUp: `./data/jr-musashino-up-${k}.json`,   // 武蔵野線 上り（西船橋→新松戸→府中本町）
});
// 無くてもよいもの（駅探のデータ。土休日分はまだ無いことがある）
const OPTIONAL = k => ({
  kitasenjuUp: `./data/ekitan-metro-chiyoda-kitasenju-up-${k}.json`,
  hibiyaKitasenju: `./data/ekitan-metro-hibiya-kitasenju-${k}.json`,
  hibiyaGinza: `./data/ekitan-metro-hibiya-ginza-${k}.json`,
  hibiyaHigashiginza: `./data/ekitan-metro-hibiya-higashiginza-${k}.json`,
  ginzaGinza: `./data/ekitan-metro-ginza-ginza-shibuya-${k}.json`,
  ginzaShimbashiShibuya: `./data/ekitan-metro-ginza-shimbashi-shibuya-${k}.json`,
  ginzaTameike: `./data/ekitan-metro-ginza-tameike-asakusa-${k}.json`,
  ginzaShimbashiAsakusa: `./data/ekitan-metro-ginza-shimbashi-asakusa-${k}.json`,
  asakusaHigashiginza: `./data/ekitan-toei-asakusa-higashiginza-nishimagome-${k}.json`,
  asakusaShimbashi: `./data/ekitan-toei-asakusa-shimbashi-nishimagome-${k}.json`,
  keiseiAotoUp: `./data/ekitan-keisei-oshiage-aoto-up-${k}.json`,
  keiseiAotoDown: `./data/ekitan-keisei-main-aoto-down-${k}.json`,
  keikyuKawasaki: `./data/ekitan-keikyu-kawasaki-down-${k}.json`,
  airportMain: `./data/ekitan-keisei-main-airport2-down-${k}.json`,
  airportSA: `./data/ekitan-keisei-sa-airport2-down-${k}.json`,
  ginzaGinzaAsakusa: `./data/ekitan-metro-ginza-ginza-asakusa-${k}.json`,
  hibiyaGinzaUp: `./data/ekitan-metro-hibiya-ginza-up-${k}.json`,
  hibiyaHigashiginzaUp: `./data/ekitan-metro-hibiya-higashiginza-up-${k}.json`,
  hibiyaMinamisenjuUp: `./data/ekitan-metro-hibiya-minamisenju-up-${k}.json`,
  asakusaShimbashiOshiage: `./data/ekitan-toei-asakusa-shimbashi-oshiage-${k}.json`,
  asakusaHigashiginzaOshiage: `./data/ekitan-toei-asakusa-higashiginza-oshiage-${k}.json`,
  keiseiAotoUpMain: `./data/ekitan-keisei-main-aoto-up-${k}.json`,
  keiseiTateishiDown: `./data/ekitan-keisei-oshiage-tateishi-down-${k}.json`,
  keiseiNipporiUp: `./data/ekitan-keisei-main-nippori-up-${k}.json`,
  airport1MainUp: `./data/ekitan-keisei-main-airport1-up-${k}.json`,
  airport1SAUp: `./data/ekitan-keisei-sa-airport1-up-${k}.json`,
  airport2MainUp: `./data/ekitan-keisei-main-airport2-up-${k}.json`,
  airport2SAUp: `./data/ekitan-keisei-sa-airport2-up-${k}.json`,
  keikyuKawasakiUp: `./data/ekitan-keikyu-kawasaki-up-${k}.json`,
  keikyuShinagawaUp: `./data/ekitan-keikyu-shinagawa-up-${k}.json`,   // 品川（京急）→青砥（帰り 品川から最速）
  asakusaNihombashi: `./data/ekitan-toei-asakusa-nihombashi-nishimagome-${k}.json`,   // 都営浅草線 日本橋（青砥始発の電車が日本橋に着く時刻。夏目さん 2026-12-10）
  keikyuShinagawaDown: `./data/ekitan-keikyu-shinagawa-down-${k}.json`,               // 京急 品川 下り（青砥始発の電車が品川に着く時刻。夏目さん 2026-12-10）
  // 「青砥経由」の行き：青砥始発の電車が横浜と終点の駅に着く時刻。帰り：日本橋・横浜から青砥まで1本で行ける電車（夏目さん 2026-12-10 14:50）
  keikyuYokohamaDown: `./data/ekitan-keikyu-yokohama-down-${k}.json`,                 // 京急 横浜 下り（横浜に着く時刻の代わり）
  kurihamaKitakurihamaDown: `./data/ekitan-keikyu-kurihama-kitakurihama-down-${k}.json`,   // 京急久里浜線 北久里浜 下り（京急久里浜行きが終点に着く時刻の目安に使う）
  kurihamaMiurakaiganDown: `./data/ekitan-keikyu-kurihama-miurakaigan-down-${k}.json`,     // 京急久里浜線 三浦海岸 下り（三崎口行きが終点に着く時刻の目安に使う）
  keikyuYokohamaUp: `./data/ekitan-keikyu-yokohama-up-${k}.json`,                     // 京急 横浜 上り（帰り：横浜→青砥）
  asakusaNihombashiOshiage: `./data/ekitan-toei-asakusa-nihombashi-oshiage-${k}.json`,   // 都営浅草線 日本橋 押上方面（帰り：日本橋→青砥）
  utlSouth: `./data/jr-utl-south-${k}.json`,         // 上野東京ライン 南行（上野→新橋。子豚ダッシュ行きの宇都宮線・高崎線。2026-12-09）
  tokaidoDown: `./data/jr-tokaido-down-${k}.json`,   // 東海道線 下り（上野東京ライン 南行の上野・東京の番線を写す元）
  platKitasenjuUp: `./data/jr-platforms-kitasenju-joban-up-${k}.json`,   // 北千住の常磐線快速 上りの各列車の番線（2番線か3番線）
});
const D = { wd: {}, hd: {}, holidays: null, transfers: null, bus: null, busKeisei: null, platforms: null, keikyuEnds: null, missing: { wd: [], hd: [] } };
// 無くても困らん表（足したばかりで、まだ取り込めてへんことがある）。「地下鉄の時刻表が足りへん」の注意には数えへん
// （「青砥経由」の行き・帰りは、足りない時刻表があれば、その画面で名前を書いて出す）
const QUIET = ["utlSouth", "tokaidoDown", "platKitasenjuUp", "asakusaNihombashi", "keikyuShinagawaDown",
  "keikyuYokohamaDown", "kurihamaKitakurihamaDown", "kurihamaMiurakaiganDown", "keikyuYokohamaUp", "asakusaNihombashiOshiage"];
async function fetchJson(url, optional = false) {
  const r = await fetch(url, { cache: "no-cache" }).catch(() => null);
  if (!r || !r.ok) { if (optional) return null; throw new Error(url + " が読めへん"); }
  return r.json();
}
async function loadData() {
  // keikyuEnds＝京急久里浜線の「終点の1つ手前の駅を出てから終点に着くまでの分」（測ったもの。まだ無いことがある）
  [D.holidays, D.transfers, D.bus, D.busKeisei, D.platforms, D.keikyuEnds] = await Promise.all([fetchJson("./data/holidays.json"), fetchJson("./data/transfers.json"), fetchJson("./data/bus-shuttle-seven.json"), fetchJson("./data/bus-keiseibus-kameari.json"), fetchJson("./data/platforms.json", true), fetchJson("./data/keikyu-kurihama-ends.json", true)]);
  for (const [kind, k] of Object.entries(KINDS)) {
    const req = Object.entries(FILES(k)).map(async ([key, url]) => [key, await fetchJson(url)]);
    const opt = Object.entries(OPTIONAL(k)).map(async ([key, url]) => [key, await fetchJson(url, true)]);
    for (const [key, v] of await Promise.all([...req, ...opt])) {
      D[kind][key] = v;
      if (v === null && !QUIET.includes(key)) D.missing[kind].push(key);
    }
    D[kind].transfers = D.transfers; D[kind].bus = D.bus; D[kind].busKeisei = D.busKeisei; D[kind].dayKind = k;
    D[kind].keikyuEnds = D.keikyuEnds;
    D[kind].platforms = D.platforms; attachPlatforms(D[kind]);   // 乗る番線（夏目さん 2026-12-09）
  }
}

// ---- 平日／土休日 ----
let dayMode = "auto";
function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function kind() { return dayMode === "auto" ? dayKind(new Date(), D.holidays) : dayMode; }
function renderDay() {
  $("dayLabel").textContent = (kind() === "hd" ? "土休日" : "平日") + "ダイヤ";
  [["dAuto", "auto"], ["dWd", "wd"], ["dHd", "hd"]].forEach(([id, v]) => $(id).setAttribute("aria-pressed", String(dayMode === v)));
}
function missingNote() {
  return D.missing[kind()].length ? `<div class="warnbox">${kind() === "hd" ? "土休日" : "平日"}の地下鉄・京成・京急の時刻表がまだ取り込めてへん分があるので、その経路は出えへん（取り込みは土曜か休日に行う）。</div>` : "";
}

// ---- 行き ----
function renderIki() {
  const t = toMin($("ikiTime").value || "00:00");
  const di = Number($("dest").value);
  const out = ikiCandidates(D[kind()], t, di, 6);
  if (!out.length) { $("ikiList").innerHTML = '<p class="empty">この時刻のあとの亀有発（各駅停車）があらへん。</p>'; return; }
  $("ikiList").innerHTML = out.map((c, i) => {
    if (c.ayaseDep === null) {
      return `<article class="card${i === 0 ? " first" : ""}">
        ${c.throughArr ? `<p class="ride">${rideText(0, c.throughArr - c.kameariDep)}</p>` : ""}
        <div class="leg"><span class="t">${fmt(c.kameariDep)}</span><span>亀有 発（各駅停車）</span>
        <span class="t">${fmt(c.ayaseArr)}</span><span>綾瀬 着</span></div>
        <div class="warnbox">このあと綾瀬で乗れる始発があらへん。JRから来た電車にそのまま乗る。${c.throughArr ? `${c.destName} 着 ${fmt(c.throughArr)}` : ""}</div>
      </article>`;
    }
    const what = c.origin + (c.type || c.dest ? "・" + (c.type ? c.type + " " : "") + (c.dest ? c.dest + "行き" : "") : "");
    const waitAyase = c.ayaseDep - c.ayaseArr;
    // 綾瀬で乗り換えず、JRから来た電車にそのまま乗った場合の着（JRの時刻表の直通列車の時刻。綾瀬止まりなら無し）
    // 別の色の箱（前の版の「そのまま乗る手もある」の箱と同じ色）で、乗り換えの行と見分けがつくようにする
    const stay = c.throughArr
      ? `<div class="stay"><span class="t">${fmt(c.throughArr)}</span><span>${c.destName} 着　← 綾瀬で乗り換えんと、そのまま乗った場合${c.throughArr < c.destArr ? `（${c.destArr - c.throughArr}分早い）` : ""}</span></div>`
      : `<div class="stay"><span class="t">—</span><span>この電車は綾瀬止まり（そのまま乗り続けることはできへん）</span></div>`;
    return `<article class="card${i === 0 ? " first" : ""}">
      ${headHtml(c.kameariDep, "亀有", c.destArr, c.destName, "（目安）")}
      <p class="ride">${rideText(1, c.destArr - c.kameariDep)}</p>
      <div class="leg"><span class="t">${fmt(c.kameariDep)}</span><span>亀有 発（各駅停車）</span>
      <span class="t">${fmt(c.ayaseArr)}</span><span>綾瀬 着　<b>${waitAyase}分の待ち合わせ</b></span>
      <span class="t">${fmt(c.ayaseDep)}</span><span><b>${what}</b>に接続</span>
      <span class="t">${fmt(c.destArr)}</span><span>${c.destName} 着（目安）</span></div>
      ${stay}
    </article>`;
  }).join("");
}

// ---- 帰り ----
// 「帰り 品川・東京から」のタブ：どこから（品川／東京）× 何を重視（座って帰る／最速／最安）（夏目さん 2026-11-05）
let kFrom = store.get("kFrom") === "tokyo" ? "tokyo" : "shinagawa";
let kMode = ["fast", "cheap"].includes(store.get("kMode")) ? store.get("kMode") : "seated";
function renderKaeri() {
  const t = toMin($("kTime").value || "00:00");
  $("kFromShinagawa").setAttribute("aria-pressed", String(kFrom === "shinagawa"));
  $("kFromTokyo").setAttribute("aria-pressed", String(kFrom === "tokyo"));
  for (const [id, v] of [["kModeSeated", "seated"], ["kModeFast", "fast"], ["kModeCheap", "cheap"]]) $(id).setAttribute("aria-pressed", String(kMode === v));
  const stName = kFrom === "tokyo" ? "東京" : "品川";
  const classic = kFrom === "shinagawa" && kMode === "seated";
  $("kTimeLabel").textContent = classic ? "品川に着く時刻" : stName + "を出る時刻";
  if (!classic) {
    const origin = kMode === "seated" ? "tokyo" : kFrom + (kMode === "fast" ? "Fast" : "Cheap");
    const rows = kameariGroups(D[kind()], origin, t, 6);
    if (!rows.length) { $("kList").innerHTML = '<p class="empty">この時刻のあとの行き方が出えへん。</p>'; return; }
    $("kList").innerHTML = rows.map((c, i) => `<article class="card${i === 0 ? " first" : ""}">
      ${headHtml(c.dep, c.legs[0].from, c.arr, "亀有")}
      ${rideHtml(c)}
      <p class="note" style="margin:0"><b>${c.via}</b></p>
      ${legsHtml(c)}
      ${sameHtml(c)}
    </article>`).join("");
    return;
  }
  const rows = kaeriCandidates(D[kind()], t, 6);
  if (!rows.length) { $("kList").innerHTML = `<p class="empty">この時刻のあとの品川始発（普通・快速・特別快速）はあらへん。</p>`; return; }
  const pl = p => p ? `（${p}番線）` : "";
  $("kList").innerHTML = rows.map((c, i) => {
    const b1 = c.kameari1 !== null && (c.kameari2 === null || c.kameari1 <= c.kameari2);
    const b2 = c.kameari2 !== null && (c.kameari1 === null || c.kameari2 <= c.kameari1);
    // 「乗り換えに使える時間N分」（ギリギリなら赤い文字）。「次」は（H:MM発に間に合わへんかったら次は H:MM発（○○行き）→ 亀有 H:MM着）の形
    const tx = (g, tight) => (g <= 2 ? DASH : "") + `<span class="${tight ? "tight" : ""}"><b>乗り換えに使える時間${g}分</b></span>`;
    const ms = (m, dep, label) => m ? `<br>（${fmt(dep)}発に間に合わへんかったら次は <b>${fmt(m.dep)}発</b>${label ? "（" + label + "）" : ""} → 亀有 ${fmt(m.arr)}着）` : "";
    const r1 = c.kameari1 === null ? `<span class="how">北千住 ${fmt(c.kitasenjuArr)} 着${pl(c.kitasenjuPlatform)}　このあと亀有に止まる千代田線があらへん</span><span class="arr">—</span><span class="sub"></span>`
      : `<span class="how"><b class="tm">${fmt(c.kitasenjuArr)}</b> 北千住 着${pl(c.kitasenjuPlatform)}　${tx(c.transfer1, c.tight1)}<br><b class="tm">${fmt(c.chiyodaDep)}</b> 千代田線 ${c.chiyodaDest}に接続</span>
        <span class="arr">${fmt(c.kameari1)}<small>亀有 着</small></span>
        <span class="sub"><b class="ride-in">${rideText(1, c.kameari1 - c.shinagawaDep)}</b>${ms(c.missed1, c.chiyodaDep, c.missed1 && c.missed1.dest)}</span>`;
    const r2 = c.kameari2 === null ? `<span class="how">松戸 ${fmt(c.matsudoArr)} 着${pl(c.matsudoPlatform)}　このあと各駅停車があらへん</span><span class="arr">—</span><span class="sub"></span>`
      : `<span class="how"><b class="tm">${fmt(c.matsudoArr)}</b> 松戸 着${pl(c.matsudoPlatform)}　${tx(c.transfer2, c.tight2)}<br><b class="tm">${fmt(c.matsudoDep)}</b> 各駅停車（6番線）に接続</span>
        <span class="arr">${fmt(c.kameari2)}<small>亀有 着</small></span>
        <span class="sub"><b class="ride-in">${rideText(1, c.kameari2 - c.shinagawaDep)}</b>　ずっと座れる${ms(c.missed2, c.matsudoDep, "")}</span>`;
    const best = Math.min(...[c.kameari1, c.kameari2].filter(x => x !== null));
    return `<article class="card${i === 0 ? " first" : ""}">
      ${headHtml(c.shinagawaDep, "品川", best, "亀有")}
      <p class="note" style="margin:0">${c.typeName}${pl(c.shinagawaPlatform)}で出て、①北千住で乗り換え／②松戸で折り返し</p>
      <div class="route c${b1 ? " best" : ""}"><span class="no">①</span>${r1}</div>
      <div class="route j${b2 ? " best" : ""}"><span class="no">②</span>${r2}</div>
    </article>`;
  }).join("");
}

// ---- ダッシュの印（夏目さんの決まり）：青砥でバスとの乗り換えが5分以内、北千住・松戸・日暮里で2分以内 ----
const DASH = '<span class="dash" title="急いで">🏃</span>';
function dashMark(station, avail, afterWalk) {
  const st = String(station || "");
  if (afterWalk || st.startsWith("青砥")) return avail <= 5 ? DASH : "";
  if (["北千住", "松戸", "日暮里"].some(x => st.startsWith(x))) return avail <= 2 ? DASH : "";
  return "";
}
// 大きな見出し：「H:MM 駅 発 → H:MM 駅 着」
function headHtml(dep, from, arr, to, note = "") {
  return `<div class="head big"><span class="dep">${fmt(dep)}<small>${from} 発</small></span><span class="arrow">→</span><span class="dep">${fmt(arr)}<small>${to} 着${note}</small></span></div>`;
}
// 乗り換えの回数と、かかる時間（最初の発から最後の着まで）を赤い太字で（夏目さん 2026-11-14。全タブ共通）
// 回数は乗った乗り物の数−1（綾瀬の向かいのホームも1回と数える。歩きは数えへん）
function rideText(transfers, minutes) { return `${transfers <= 0 ? "乗り換えなし" : `乗り換え${transfers}回`}　${minutes}分`; }
function rideHtml(c) { return `<p class="ride">${rideText(rideCount(c), c.arr - c.dep)}</p>`; }

// ---- 経路の表示（新橋・青砥・亀有へ帰る・東京始発で共通）----
// 書き方（夏目さん 2026-11-05）:
//   H:MM 駅 発（○○）                      ← 最初の乗り物だけ
//   H:MM 駅 着　乗り換えに使える時間N分      ← ギリギリなら赤い文字。歩きなら「歩きに使える時間N分（…歩きM分で計算）」、綾瀬は「N分の待ち合わせ」
//   H:MM ○○に接続                          ← 乗り換え後の乗り物
//        （H:MM発に間に合わへんかったら次は H:MM発（○○行き）→ 駅 H:MM着）   ← 使える時間が5分以内のとき
//   H:MM 駅 着
// 乗る番線と行き先（夏目さん 2026-12-09：「何番線の何行きに乗ればいいか」をしっかり出す）
// 番線は engine.js が時刻表と data/platforms.json から付ける。分からん電車は「番線未確認」。バスと歩きには出さへん
const JR_LINE = /^(山手線|京浜東北線|常磐線|上野東京ライン|宇都宮線|高崎線|東海道線|京葉線|千代田線)/;
function plHtml(l) {
  if (l.walk) return "";
  if (l.pl) return `<span class="pl">${l.pl}番線</span>`;
  // 番線を調べたのは JR と千代田線（北千住・西日暮里・綾瀬）だけ。ほかの会社の電車とバスには何も出さへん
  return JR_LINE.test(l.line || "") ? `<span class="pl unk">番線未確認</span>` : "";
}
// 行き先。山手線は回り続ける電車が多いので「方面」で出す。線の名前にもう「○○行き」があれば重ねへん
function destText(l) {
  const line = l.line || "";
  if (/^山手線/.test(line)) return /外回り/.test(line) ? " 東京・品川方面" : " 上野・池袋方面";
  if (!l.dest || line.includes(l.dest + "行き")) return "";
  return " " + l.dest + "行き";
}
// o.until＝この番号の区間からは、カードの上の乗り方と同じ電車（着く時刻が同じ、ほかの乗り方を書くとき）。
// そこまでを同じ書き方で書いて、最後に「H:MM 上と同じ ○○に接続」の1行で止める
function legsHtml(c, o = {}) {
  const L = c.legs;
  const rows = [];
  const shortName = s => s.replace(/（(新橋|東京|品川)から）|南口\d番のりば/g, "").trim();
  const shortLine = l => shortName(l.line);
  // 「次」の行。番線がちがえば番線、別の線（山手線⇄京浜東北線）ならその線の名前、行き先（バスは系統）を添える
  const missedRow = l => {
    const m = l.ifMissed; if (!m) return "";
    const lineDiff = m.line && m.line !== (l.x && l.x.lineName) ? m.line : "";
    const plDiff = m.pl && m.pl !== l.pl ? m.pl + "番線" : "";
    const what = [plDiff, lineDiff, m.dest ? m.dest + "行き" : (m.route || "")].filter(Boolean).join(" ");
    return `<span class="t"></span><span class="sub">（${fmt(l.dep)}発に間に合わへんかったら次は <b>${fmt(m.dep)}発</b>${what ? "（" + what + "）" : ""} → ${m.to} ${fmt(m.arr)}着）</span>`;
  };
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (o.until !== undefined && i >= o.until) {
      const j = l.walk && L[i + 1] ? L[i + 1] : l;                    // 歩きから同じなら、その次の乗り物を書く
      rows.push(`<span class="t">${fmt(j.dep)}</span><span>上と同じ ${plHtml(j)} <b>${shortLine(j)}${destText(j)}</b>に接続</span>`);
      break;
    }
    if (l.walk) {
      if (L[i + 1] && !L[i + 1].walk) continue;                      // 歩き→乗り物は、前の着の行にまとめてある
      rows.push(`<span class="t">${fmt(l.dep)}</span><span>${l.from} から歩き（${l.minutes}分の目安）</span><span class="t">${fmt(l.arr)}</span><span>${l.to} 着</span>`);
      continue;
    }
    // 発の行：最初の乗り物は「駅 発　N番線 ○○ △△行き」、乗り換え後は「N番線 ○○ △△行きに接続」＋「次」
    const note = l.plNote ? `<span class="pl-note">（${l.plNote}）</span>` : "";
    if (i === 0) rows.push(`<span class="t">${fmt(l.dep)}</span><span>${l.from} 発　${plHtml(l)} <b>${shortLine(l)}${destText(l)}</b>${note}</span>`);
    else rows.push(`<span class="t">${fmt(l.dep)}</span><span>${plHtml(l)} <b>${shortLine(l)}${destText(l)}</b>に接続${note}</span>` + missedRow(l));
    // 着の行：次の乗り物があれば「乗り換えに使える時間N分」を同じ行に
    const walkNext = L[i + 1] && L[i + 1].walk ? L[i + 1] : null;
    const next = walkNext ? L[i + 2] : L[i + 1];
    let info = "";
    if (next && !next.walk) {
      const avail = next.dep - l.arr;
      if (walkNext) info = `　${dashMark(next.from, avail, true)}<span class="${avail <= walkNext.minutes ? "tight" : ""}"><b>歩きに使える時間${avail}分</b>（${walkNext.to}まで歩き${walkNext.minutes}分で計算）</span>`;
      else if (next.from === "綾瀬") info = `　<b>${next.gap}分の待ち合わせ</b>`;
      else info = `　${dashMark(next.from, next.gap, false)}<span class="${next.tight ? "tight" : ""}"><b>乗り換えに使える時間${next.gap}分</b></span>`;
    }
    // 途中の駅に着く時刻（「青砥経由」の行き：日本橋・新橋・品川）
    for (const s of l.viaStops || []) rows.push(`<span class="t">${fmt(s.time)}</span><span>${s.name} 着</span>`);
    rows.push(`<span class="t">${fmt(l.arr)}</span><span>${l.to} 着${info}</span>`);
    // そのあとに着く駅（「青砥経由」の行き：横浜と終点の駅、成田空港第1ターミナル）。目安の時刻には「目安」と書く
    for (const s of l.afterStops || []) {
      const tag = [s.end ? "終点" : "", s.est ? "目安" : ""].filter(Boolean).join("・");
      rows.push(`<span class="t">${fmt(s.time)}</span><span>${s.name} 着${tag ? "（" + tag + "）" : ""}</span>`);
    }
  }
  const est = c.estimated || L.some(l => (l.afterStops || []).some(s => s.est));
  return `<div class="leg">${rows.join("")}</div>${est ? `<p class="note">一部の時刻は手前の駅からの目安</p>` : ""}`;
}
// ---- 着く時刻が同じ、ほかの乗り方（夏目さん 2026-12-09 19:15）----
// 着く時刻が同じ行き方は1枚のカードにまとめる（engine.js の groupSameArrival）。カードの見出しにならなかった乗り方（c.same）を、
// カードの下に小さく書く。見出しの乗り方と同じ電車に乗り継ぐところまでを書き、そこからは「上と同じ」。
// それぞれの最初に、見出しの乗り方とくらべて何が良いか（遅く出られる／乗り換えが少ない／乗り換えに使える時間が長い）を1文で書く
function sameTail(p, a) {   // うしろから数えて、見出しの乗り方（p）と同じ区間がいくつ続くか
  let k = 0;
  while (k < p.legs.length && k < a.legs.length - 1) {
    const x = p.legs[p.legs.length - 1 - k], y = a.legs[a.legs.length - 1 - k];
    if (x.from !== y.from || x.to !== y.to || x.dep !== y.dep || x.arr !== y.arr || !!x.walk !== !!y.walk) break;
    k++;
  }
  return k;
}
function sameWhy(c, a) {
  const at = `${fmt(a.dep)} に出`;
  const ra = rideCount(a), rc = rideCount(c), ca = comfortLevel(a), cc = comfortLevel(c);
  if (a.dep > c.dep) return `${at}ても、同じ ${fmt(c.arr)} に着く。` + (ra > rc ? "乗り換えは、上の乗り方より多い。" : "") + (ca < cc ? "乗り換えに使える時間は、上の乗り方より短い。" : "");
  if (ra < rc) return `${at}ると、${ra === 0 ? "乗り換えなしで行ける" : "乗り換えが" + ra + "回ですむ"}。`;
  return `${at}ると、上の乗り方より乗り換えに使える時間が長い。`;
}
function sameHtml(c, medalOf = () => null) {
  if (!c.same || !c.same.length) return "";
  const goal = c.legs[c.legs.length - 1].to.replace(/駅$/, "");
  const items = c.same.map(a => {
    const k = sameTail(c, a);
    return `<div class="same-item"><p class="same-why">${medalBadge(medalOf(a))}${sameWhy(c, a)}</p>${legsHtml(a, k ? { until: a.legs.length - k } : {})}</div>`;
  }).join("");
  // 行の切れ目が言葉の途中に来ないよう、まとまりごとに囲む（.nb＝その中では折り返さない）
  return `<div class="same"><p class="same-h"><span class="nb">ほかにも、</span><span class="nb">同じ ${fmt(c.arr)} に</span><span class="nb">${goal}に着く</span><span class="nb">乗り方がある。</span></p>${items}</div>`;
}

// ---- 子豚ダッシュ（新橋の行き・帰り）の選択肢 ----
// 初期値は「JR線のみ」だけ「はい」、西日暮里・青砥経由のバス・東京メトロ経由は「いいえ」（夏目さん 2026-11-14 12時）。
// 前の初期値（西日暮里も「はい」）のころに保存された選択は、1回だけ消して新しい初期値に戻す（opt-ver 2）
if (store.get("opt-ver") !== "2") { ["jr", "nishi", "bus", "metro"].forEach(k => store.del("opt-" + k)); store.set("opt-ver", "2"); }
// 「乗り換え1回に限る？」（one）と「乗り換えは2分以上」（min2）は初期値「いいえ」（夏目さん 2026-11-17。行き・帰り共通）
const OPTS = { jr: store.get("opt-jr") !== "0", nishi: store.get("opt-nishi") === "1", bus: store.get("opt-bus") === "1", metro: store.get("opt-metro") === "1",
  one: store.get("opt-one") === "1", min2: store.get("opt-min2") === "1" };
// 定期券（新橋⇄亀有、JRだけ）で乗れるかの印
function fareNote(c) {
  if (c.group === "nishi") return `<span class="pay">定期外：東京メトロの運賃がかかる${c.faster ? `・JR線のみより${c.faster}分早い` : ""}</span>`;
  if (c.group === "metro" || c.group === "bus") return `<span class="pay">定期外：運賃がかかる</span>`;
  return "定期券で乗れる（JR線のみ）";
}
// 子豚ダッシュで1つも出えへんとき。「乗り換え1回に限る？」が「はい」なら、そのせいかもしれんと書く
const kobutaEmpty = () => `<p class="empty">この時刻のあとの行き方が出えへん。${OPTS.one ? "「乗り換え1回に限る？」を「いいえ」にすると、乗り換え2回の道が出るかもしれん。" : ""}</p>`;
const NO_OPTS = '<p class="empty">スイッチが全部「いいえ」や。1つ以上「はい」にしてな。</p>';
function renderOpts() {
  document.querySelectorAll("[data-opt]").forEach(b => b.setAttribute("aria-pressed", String((OPTS[b.dataset.opt] ? "1" : "0") === b.dataset.val)));
}

// ---- 新橋 ----
// 子豚ダッシュ行き。前は「最速」と「青砥経由（青砥始発で座る）」を切り替えるボタンがあった（夏目さん 2026-11-05）。
// 「青砥経由（青砥始発で座る）」のボタンは消した（夏目さん 2026-12-09 23:56：スイッチ「都営浅草線→青砥経由→亀有行きバス」で足りる）。
// 青砥始発の電車だけを選ぶ計算（engine.js の aotoCandidates の startOnly・queue）は、画面からは使っていないが残してある
store.del("sMode");   // 前に保存した「青砥経由」の選択は、もう使わないので消す
function renderShimbashi() {
  const t = toMin($("sTime").value || "00:00");
  const note = missingNote();
  if (TT.iki.open) renderGoldTT("iki");
  const top = note + medalBoxes("iki");
  if (!OPTS.jr && !OPTS.nishi && !OPTS.bus && !OPTS.metro) { $("sList").innerHTML = top + NO_OPTS; return; }
  const rows = kobutaGroups(D[kind()], "iki", t, 6, OPTS);
  if (!rows.length) { $("sList").innerHTML = top + kobutaEmpty(); return; }
  $("sList").innerHTML = top + rows.map((c, i) => kobutaCard(c, i, "iki")).join("");
}

// ---- ゴールデンパターン・プラチナパターン（子豚ダッシュ。夏目さん 2026-12-09。最初の名前は「黄金」「スーパープラチナ」、16時半に今の名前に）----
// ゴールデン＝北千住の乗り換えだけで行ける・帰れる道で、乗り換えに使える時間が2〜5分。金色の枠と「★ゴールデン」の印。
// プラチナ＝ゴールデンのうち、空いてる電車（行き＝取手始発・成田始発、帰り＝成田行き・取手行き）に乗れるもの。プラチナ色の枠と「◆プラチナ」の印。
// 一覧の上に「次のゴールデンパターンまで ○分○○秒」「次のプラチナパターンまで …」を、いまの時刻から秒刻みで出す（押すと乗り方が開く）。
const MEDAL = { gold: { cls: "gold", mark: "★ ゴールデン", name: "ゴールデンパターン" }, platinum: { cls: "plat", mark: "◆ プラチナ", name: "プラチナパターン" } };
const medalBadge = m => m ? `<span class="medal ${MEDAL[m].cls}">${MEDAL[m].mark}</span>` : "";
// いまの時刻（4時より前は前の日の続き＝24時、25時…として数える。時刻表と同じ数え方）と、その日の0時の時刻（ミリ秒）
function appNow() {
  const d = new Date();
  let m = d.getHours() * 60 + d.getMinutes();
  if (d.getHours() < 4) m += 1440;
  return { min: m, ms: d.getTime(), base: d.getTime() - (m * 60 + d.getSeconds()) * 1000 - d.getMilliseconds() };
}
function cdText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return (h ? `${h}時間${String(m).padStart(2, "0")}分` : `${m}分`) + `${String(ss).padStart(2, "0")}秒`;
}
// 空いてる電車の説明（プラチナのとき）
function emptyWhy(c, dir) {
  const L = c.legs.filter(l => !l.walk);
  return dir === "iki" ? `${L[1].x.origin}始発の電車に乗れる（空いてる）` : `${L[0].dest}行きに乗れる（空いてる）`;
}
function medalBoxes(dir) {
  const n = appNow();
  const list = kobutaGolden(D[kind()], dir, n.min, 400).filter(c => n.base + c.dep * 60000 > n.ms);
  const gold = list[0];                                   // プラチナもゴールデンの条件を満たすので、いちばん早いもの
  const plat = list.find(c => c.medal === "platinum");
  const box = (c, m) => {
    const label = "次の" + MEDAL[m].name;
    if (!c) return `<div class="medal-box ${MEDAL[m].cls}">${medalBadge(m)} <span class="cd-line"><span class="nb">${label}は、</span><span class="nb">今日はもうあらへん</span></span></div>`;
    const due = n.base + c.dep * 60000;
    const L = c.legs.filter(l => !l.walk);
    const gap = L[1].dep - L[0].arr;
    const goal = dir === "iki" ? "新橋" : "亀有";
    return `<details class="medal-box ${MEDAL[m].cls}"><summary>
      ${medalBadge(m)} <span class="cd-line">${label}まで</span><b class="cd" data-due="${due}">${cdText(due - n.ms)}</b>
      <span class="cd-what">${L[0].from} ${fmt(c.dep)}発 → ${goal} ${fmt(c.arr)}着・北千住で乗り換え${gap}分${c.medal === "platinum" ? "・" + emptyWhy(c, dir) : ""}（押すと乗り方）</span>
    </summary>${rideHtml(c)}${legsHtml(c)}</details>`;
  };
  // 次のゴールデンがプラチナでもある（同じ電車）ときは、プラチナの1つだけ出す（夏目さん 2026-12-09 19:13：同時に出てる。どっちかでええ）。
  // 今日はもうどちらも無いときも1つにまとめる
  if (!gold) return `<div class="medals"><div class="medal-box gold">${medalBadge("gold")} ${medalBadge("platinum")} <span class="cd-line"><span class="nb">ゴールデン・</span><span class="nb">プラチナパターンは、</span><span class="nb">今日はもうあらへん</span></span></div></div>`;
  if (gold === plat) return `<div class="medals">${box(plat, "platinum")}</div>`;
  return `<div class="medals">${box(gold, "gold")}${box(plat, "platinum")}</div>`;
}
// ---- ゴールデン・プラチナだけの時刻表（夏目さん 2026-12-09）----
// 子豚ダッシュ行き・帰りの、時刻の行の上のボタンで開け閉めする。いま選んでいる平日／土休日の1日分（始発から終電まで）を出る順に。
// 今日と同じダイヤなら、もう出た電車は薄くして、次に出るものに「次」を付ける。
// 乗る番線を行ごとに出す（夏目さん 2026-12-09 16:36）：最初に乗る駅（亀有・新橋）の番線は出る時刻の下、
// 北千住で乗る電車の番線はその電車の前。列車によって違うのにまだ取り込めてへん番線（「2か3」）は点線で、表の下に説明。
const TT = { iki: { btn: "sTTBtn", box: "sTT", open: false }, back: { btn: "hsTTBtn", box: "hsTT", open: false } };
function goldTableHtml(dir) {
  const k = kind();
  const list = kobutaGolden(D[k], dir, 0, 999);
  const plats = list.filter(c => c.medal === "platinum").length;
  const n = appNow();
  const today = dayKind(new Date(), D.holidays) === k;
  const from = dir === "iki" ? "亀有" : "新橋", to = dir === "iki" ? "新橋" : "亀有";
  const head = `<p class="gtt-head"><b>${k === "hd" ? "土休日" : "平日"}ダイヤ</b>　${medalBadge("gold")} ${list.length}本（うち ${medalBadge("platinum")} ${plats}本）</p>
    <p class="gtt-note">四角で囲んだ数字は、電車に乗る番線。${from}で乗る番線は、${from}を出る時刻の下に書いてある。${dir === "iki" ? "北千住から乗る常磐線は、どれも品川行き。" : ""}</p>`;
  if (!list.length) return head + '<p class="empty">このダイヤでは、ゴールデンパターンがあらへん。</p>';
  // 乗る番線の四角。列車によって違うのにまだ取り込めてへん番線（plNote あり）と、分からん番線は点線
  let unsure = false;
  const chip = l => {
    if (l.pl && !l.plNote) return `<span class="pl">${l.pl}番線</span>`;
    unsure = true;
    return `<span class="pl unk">${l.pl ? l.pl + "番線" : "番線未確認"}</span>`;
  };
  let nextSeen = false;
  const rows = list.map(c => {
    const [a, b] = c.legs;
    const gap = b.dep - a.arr;
    const gone = today && n.base + c.dep * 60000 <= n.ms;
    const next = today && !gone && !nextSeen;
    if (next) nextSeen = true;
    const m = c.medal === "platinum" ? "plat" : "gold";
    const mark = `<span class="medal ${m} sm">${m === "plat" ? "◆" : "★"}</span>`;
    const type = l => (l.x && l.x.type) || "";
    // 狭い画面でも折り返しが少なくなるよう、短い行に分けて書く
    const mid = dir === "iki"
      ? `<div>北千住 ${fmt(a.arr)}着 → <b>${fmt(b.dep)}発</b></div>
         <div>乗り換え${gap}分</div>
         <div>${chip(b)} ${type(b) || "常磐線"}${b.x && b.x.origin ? ` <b>${b.x.origin}始発</b>` : ""}${b.dest && b.dest !== "品川" ? " " + b.dest + "行き" : ""}</div>`
      : `<div><b>${type(a) && type(a) !== "普通" ? type(a) + " " : ""}${a.dest}行き</b>　乗り換え${gap}分</div>
         <div>北千住 ${fmt(a.arr)}着 → <b>${fmt(b.dep)}発</b></div>
         <div>${chip(b)} 千代田線 ${b.dest}行き</div>`;
    return `<tr class="${m}${gone ? " gone" : ""}${next ? " next" : ""}"><td class="mk">${mark}${next ? '<span class="next-tag">次</span>' : ""}</td>
      <td class="t"><span class="tt">${fmt(c.dep)}</span><span class="gtt-pl">${chip(a)}</span></td><td class="mid">${mid}</td><td class="t"><span class="tt">${fmt(c.arr)}</span></td></tr>`;
  }).join("");
  const foot = unsure ? `<p class="gtt-note">点線で囲んだ番線は、まだ調べがついてへん番線。「2か3番線」は、2番線か3番線のどちらかという意味。</p>` : "";
  return `${head}<table><thead><tr><th></th><th>${from}発</th><th>北千住で乗り換え</th><th>${to}着</th></tr></thead><tbody>${rows}</tbody></table>${foot}
    <button class="now gtt-close" type="button" data-tt="${dir}">時刻表を閉じる</button>`;
}
function renderGoldTT(dir) {
  const t = TT[dir], btn = $(t.btn), box = $(t.box);
  btn.setAttribute("aria-expanded", String(t.open));
  btn.querySelector(".gtt-label").textContent = t.open ? "だけの時刻表を閉じる" : "だけの時刻表を見る";
  box.hidden = !t.open;
  box.innerHTML = t.open ? goldTableHtml(dir) : "";
}
for (const dir of Object.keys(TT)) $(TT[dir].btn).addEventListener("click", () => { TT[dir].open = !TT[dir].open; renderGoldTT(dir); });
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest(".gtt-close");
  if (!b) return;
  TT[b.dataset.tt].open = false; renderGoldTT(b.dataset.tt);
  $(TT[b.dataset.tt].btn).scrollIntoView({ block: "nearest" });
});
// 子豚ダッシュの候補のカード。ゴールデン・プラチナなら枠の色を変えて印を付ける
function kobutaCard(c, i, dir) {
  const m = kobutaMedal(c, dir);
  return `<article class="card${i === 0 ? " first" : ""}${m ? " " + MEDAL[m].cls : ""}">
      ${m ? `<p class="medal-line">${medalBadge(m)}${m === "platinum" ? `<span class="why">${emptyWhy(c, dir)}</span>` : ""}</p>` : ""}
      ${headHtml(c.dep, c.legs[0].from, c.arr, dir === "iki" ? "新橋" : "亀有")}
      ${rideHtml(c)}
      <p class="note" style="margin:0"><b>${c.via}</b><br>${fareNote(c)}</p>
      ${legsHtml(c)}
      ${sameHtml(c, a => kobutaMedal(a, dir))}
    </article>`;
}
// 秒刻みの残り時間。0秒になったら、次のゴールデン・プラチナを出し直す
setInterval(() => {
  const now = Date.now();
  let passed = false;
  document.querySelectorAll("[data-due]").forEach(el => {
    const left = Number(el.dataset.due) - now;
    if (left <= 0) passed = true;
    el.textContent = cdText(left);
  });
  if (passed && D.wd.jrUp) { renderShimbashi(); renderHomeShimbashi(); }
}, 1000);

// ---- 青砥経由（行き）----
// 行き先は2つ（夏目さん 2026-12-10 14:50）。
//   narita＝「成田空港方面」：カードに、第2・3ターミナルと第1ターミナルに着く時刻を出す（第1ターミナルは、第2・3ターミナル発＋3分の目安）
//   keikyu＝「新橋・京急川崎・横浜方面」：カードに、日本橋・新橋・品川・京急川崎・横浜・終点の駅に着く時刻を出す
function renderAoto() {
  const t = toMin($("aTime").value || "00:00");
  const dest = $("aDest").value;
  // 「新橋・京急川崎・横浜方面」は、青砥始発で京急川崎まで1本で行く電車だけ。亀有駅を出るバスは、
  // 青砥のバス停に着いてから電車が出るまで9分以上あるもの（夏目さん 2026-12-10）。電車1本につきカード1枚
  const seat = dest === "keikyu";
  const rows = seat ? aotoCandidates(D[kind()], t, "kawasaki", 6, { startOnly: true, lead: AOTO_KAWASAKI_LEAD, perTrain: true, via: true })
    : aotoCandidates(D[kind()], t, "narita", 6, { both: true });
  const note = missingNote();
  if (!rows.length) { $("aList").innerHTML = note + `<p class="empty">${seat ? "この時刻のあとに、青砥始発で京急川崎まで1本で行く電車に間に合うバスが出えへん。" : "この時刻のあとの行き方が出えへん。"}</p>`; return; }
  // 青砥始発の電車がしばらく無いとき（選んだ時刻から1時間以上あと）は、カードの上に書いて出す
  const far = seat && rows[0].train.dep - t >= 60 ? `<div class="warnbox">このあと ${fmt(rows[0].train.dep)} まで、青砥始発で京急川崎まで1本で行く電車が無い。青砥始発でない電車は、この画面では出してへん。</div>` : "";
  // 着く時刻を出すための時刻表をまだ取り込めていない駅があるとき（足したばかりの駅、土休日の分など）は、カードの上に書いて出す
  const miss = seat && rows[0].viaMissing && rows[0].viaMissing.length ? rows[0].viaMissing.join("・") : "";
  const lack = miss ? `<div class="warnbox">${miss}の時刻表を、まだ取り込めてへん。${miss}に着く時刻は、取り込めたら出る。</div>` : "";
  // 見出しの着く駅：京急川崎（JR川崎への歩きは出さない）／成田空港第2・3ターミナル（時刻表どおりの時刻が分かるほう）
  const goal = seat ? "京急川崎" : "成田空港第2・3ターミナル";
  $("aList").innerHTML = note + far + lack + rows.map((c, i) => `<article class="card${i === 0 ? " first" : ""}">
      ${headHtml(c.dep, "亀有駅", c.arr, goal, c.estimated ? "（目安）" : "")}
      ${rideHtml(c)}
      <p class="note" style="margin:0">バス ${c.bus.route}（${c.bus.boarding}）→ ${c.bus.stop}で降りて${seat ? `、<b>青砥始発</b>の電車に乗る（バス停に着いてから電車が出るまで${c.lead}分以上あるバス）` : "京成線"}</p>
      ${legsHtml(c)}
      <p class="note">${c.safeBus ? `余裕を見るなら <b>${c.dep - c.safeBus.dep}分前の ${fmt(c.safeBus.dep)}発</b>のバス（${c.safeBus.route}、青砥 ${fmt(c.safeBus.aoto)}着）。` : ""}</p>
      ${c.wait >= 25 ? `<div class="warnbox">${seat ? "この時間帯は、青砥始発で京急川崎まで1本で行く電車が少ない。青砥始発でない電車や、品川や京急蒲田で京急線に乗り換える行き方は、この画面では計算してへん。" : "この時間帯は直通が少ない。青砥で別の電車に乗り換える手もある（この画面では直通だけ計算）。"}</div>` : ""}
    </article>`).join("");
}

// ---- 青砥経由（帰り）----
// 選んだ駅から、乗り換えなしで青砥まで行ける電車に乗り、青砥からバスで亀有駅へ（夏目さん 2026-12-10 14:51・15:00）。
// JR経由の帰り方は、このボタンでは出さない（夏目さんの返事「青砥経由だけ」）
function renderHome() {
  const t = toMin($("hTime").value || "00:00");
  const from = $("hFrom").value;
  const rows = kameariGroups(D[kind()], from, t, 6, { aotoOnly: true });
  const note = missingNote();
  // 選んだ駅の時刻表をまだ取り込めていないとき（足したばかりの駅、土休日の分など）は、名前を書いて出す
  const A = AOTO_HOME[from];
  const lack = A && !D[kind()][A.key] ? `<div class="warnbox">${$("hFrom").selectedOptions[0].textContent}から青砥へ行く電車の時刻表（${kind() === "hd" ? "土休日" : "平日"}）を、まだ取り込めてへん。取り込めたら出る。</div>` : "";
  if (!rows.length) { $("hList").innerHTML = note + (lack || '<p class="empty">この時刻のあとの行き方が出えへん。</p>'); return; }
  $("hList").innerHTML = note + lack + rows.map((c, i) => `<article class="card${i === 0 ? " first" : ""}">
      ${headHtml(c.dep, c.legs[0].from, c.arr, "亀有")}
      ${rideHtml(c)}
      <p class="note" style="margin:0"><b>${c.via}</b></p>
      ${legsHtml(c)}
      ${sameHtml(c)}
    </article>`).join("");
}

// ---- 帰り（新橋から最速）----
function renderHomeShimbashi() {
  const t = toMin($("hsTime").value || "00:00");
  const note = missingNote();
  if (TT.back.open) renderGoldTT("back");
  const top = note + medalBoxes("back");
  if (!OPTS.jr && !OPTS.nishi && !OPTS.bus && !OPTS.metro) { $("hsList").innerHTML = top + NO_OPTS; return; }
  const rows = kobutaGroups(D[kind()], "back", t, 6, OPTS);
  if (!rows.length) { $("hsList").innerHTML = top + kobutaEmpty(); return; }
  $("hsList").innerHTML = top + rows.map((c, i) => kobutaCard(c, i, "back")).join("");
}

// ---- タブ ----
const TABS = { iki: "pIki", kaeri: "pKaeri", shimbashi: "pShimbashi", aoto: "pAoto", home: "pHome", homeShimbashi: "pHomeShimbashi" };
function setTab(tab) {
  if (!TABS[tab]) tab = "iki";
  for (const [name, pid] of Object.entries(TABS)) {
    $(pid).hidden = name !== tab;
    document.querySelector(`[data-tab="${name}"]`).setAttribute("aria-selected", String(name === tab));
  }
  store.set("tab", tab);
}
function renderAll() { renderDay(); renderIki(); renderKaeri(); renderShimbashi(); renderAoto(); renderHome(); renderHomeShimbashi(); }

// ---- 出典の表示 ----
function renderSources() {
  const seen = new Map();
  const add = d => { if (!d) return; for (const s of (d.meta && d.meta.sources) || []) { const key = s.name + s.version; if (!seen.has(key)) seen.set(key, `${s.name}（${s.version}）取り込み ${d.meta.imported}`); } };
  add(D.holidays); add(D.transfers); add(D.bus); add(D.busKeisei); add(D.platforms);
  for (const k of Object.keys(KINDS)) for (const d of Object.values(D[k])) add(d);
  $("sourceList").innerHTML = [...seen.values()].map(x => `<li>${x}</li>`).join("");
}

// ---- 起動 ----
async function main() {
  $("status").textContent = "時刻表を読み込み中…";
  try { await loadData(); } catch (e) { $("status").textContent = "時刻表が読めへんかった：" + e.message; return; }
  $("status").textContent = "";
  $("dest").innerHTML = DEST.map((d, i) => `<option value="${i}">${d[0]}</option>`).join("");
  $("dest").value = store.get("dest") ?? String(DEST.findIndex(d => d[0] === "新御茶ノ水"));   // 最初の行き先は新御茶ノ水（夏目さん）
  // 行き先の「新橋」は消した（夏目さん 2026-12-10 2:58）。前に新橋を選んで保存していたときは、新橋に着く時刻も出る「川崎（京急川崎）」にする
  // 行き先は「成田空港方面」（narita）と「新橋・京急川崎・横浜方面」（keikyu）の2つ（夏目さん 2026-12-10 14:50）。
  // 前の選び方（成田空港第1ターミナル＝narita1、川崎＝kawasaki、新橋＝shimbashi）で保存してあった値は、新しいほうに直す
  $("aDest").value = { narita1: "narita", kawasaki: "keikyu", shimbashi: "keikyu" }[store.get("aDest")] ?? store.get("aDest") ?? "narita";
  if (!$("aDest").value) $("aDest").value = "narita";
  const now = toInput(nowMin());
  for (const id of ["ikiTime", "kTime", "sTime", "aTime", "hTime", "hsTime"]) $(id).value = now;
  $("hsNow").onclick = () => { $("hsTime").value = toInput(nowMin()); renderHomeShimbashi(); };
  $("hsTime").oninput = renderHomeShimbashi;
  $("hFrom").value = store.get("hFrom") ?? "shimbashi";
  if (!$("hFrom").value) $("hFrom").value = "shimbashi";
  $("hNow").onclick = () => { $("hTime").value = toInput(nowMin()); renderHome(); };
  $("hTime").oninput = renderHome;
  $("hFrom").onchange = () => { store.set("hFrom", $("hFrom").value); renderHome(); };
  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => setTab(b.dataset.tab));
  document.querySelectorAll("[data-opt]").forEach(b => b.onclick = () => { OPTS[b.dataset.opt] = b.dataset.val === "1"; store.set("opt-" + b.dataset.opt, b.dataset.val); renderOpts(); renderShimbashi(); renderHomeShimbashi(); });
  renderOpts();
  $("ikiNow").onclick = () => { $("ikiTime").value = toInput(nowMin()); renderIki(); };
  $("kNow").onclick = () => { $("kTime").value = toInput(nowMin()); renderKaeri(); };
  $("kFromShinagawa").onclick = () => { kFrom = "shinagawa"; store.set("kFrom", kFrom); renderKaeri(); };
  $("kFromTokyo").onclick = () => { kFrom = "tokyo"; store.set("kFrom", kFrom); renderKaeri(); };
  for (const [id, v] of [["kModeSeated", "seated"], ["kModeFast", "fast"], ["kModeCheap", "cheap"]]) $(id).onclick = () => { kMode = v; store.set("kMode", v); renderKaeri(); };
  $("sNow").onclick = () => { $("sTime").value = toInput(nowMin()); renderShimbashi(); };
  $("aNow").onclick = () => { $("aTime").value = toInput(nowMin()); renderAoto(); };
  $("ikiTime").oninput = renderIki; $("kTime").oninput = renderKaeri; $("sTime").oninput = renderShimbashi; $("aTime").oninput = renderAoto;
  $("dest").onchange = () => { store.set("dest", $("dest").value); renderIki(); };
  $("aDest").onchange = () => { store.set("aDest", $("aDest").value); renderAoto(); };
  [["dAuto", "auto"], ["dWd", "wd"], ["dHd", "hd"]].forEach(([id, v]) => $(id).onclick = () => { dayMode = v; renderAll(); });
  setTab(store.get("tab") || "iki");
  renderSources();
  renderAll();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderDay(); });
}
const mainDone = main();   // 画面が出そろったあとに始めたいこと（いちばん下の動画の読み込み）が、これを待つ

// ---- デデデンボタン・和風ボタン（夏目さん 2026-11-14・11-17。曲は夏目さんの鼻歌から作ったもの）----
// どのタブでも時刻の右に出る（和風が上、デデデンが下）。押すと頭から鳴り、子豚とカエルのクッションに雷が落ちる絵
// （icons/dededen.jpg）が出る。出方はボタンごとに違う：
//   デデデン＝奥からどーん（曲の最初の山＝0.35秒あたりで止まって、ゆれて光る）。6秒（音が消えるころ）で消える。
//   和風＝巻物のように右から左へ開く（1.3秒）。曲のいちばんの山（3.7秒）でぐっと前へ。5.5秒（音が消えるころ）で消える。
// 絵を押すと、絵も曲も止まる。片方を押すと、もう片方は止まる。時刻表が読めんでも鳴るように main とは別にしてある。
// 音は先に丸ごと読み込んで（blob＝メモリの中の写し）から鳴らす。裏方（sw.js）越しに「一部だけ読む」要求を出すと、
// iPhone の Safari で鳴らないことがあるため。Web Audio やなく <audio> を使うのは、iPhone のマナーモードで消されにくいため（実機では未確認）。
function loadSound(url) {
  const a = new Audio();
  a.preload = "auto";
  fetch(url).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
    .then(b => { a.src = URL.createObjectURL(b); })
    .catch(() => { a.src = url; });
  return a;
}
const SOUNDS = [
  { sel: ".dededen", url: "./sounds/dededen.mp3", anim: "go", showSec: 6.0 },
  { sel: ".wafu", url: "./sounds/wafu.mp3", anim: "maki", showSec: 5.0 },   // 5秒＝音が消えていくところで巻き始める
];
const ddShow = $("dededenShow");
const ugokiHerasu = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };   // 「視差効果を減らす」などの設定
let ddTimer = 0, ddNow = null, ddAt = 0;
function ddOpen(s) {
  clearTimeout(ddTimer);
  ddShow.hidden = false;
  ddShow.classList.remove("go", "maki", "out", "sutto");
  void ddShow.offsetWidth;                                   // 動きを頭からやり直す
  ddShow.classList.add(s.anim);
  ddAt = Date.now();
  ddTimer = setTimeout(ddClose, (s.showSec + 2) * 1000);     // 音が鳴らんかったときの保険
}
function ddClose() {
  if (ddShow.hidden || ddShow.classList.contains("out")) return;   // もう消えかけ（先に止めると、消す予約まで消してまう）
  clearTimeout(ddTimer);
  // 和風は巻物を巻き取ってから消える（0.9秒で巻いて、0.3秒で消える）。開いている途中（1.3秒まで）に止めたときと、動きを減らす設定のときは、すっと消す（0.4秒）
  const maki = ddShow.classList.contains("maki") && Date.now() - ddAt >= 1300 && !ugokiHerasu.matches;
  if (!maki) ddShow.classList.add("sutto");
  ddShow.classList.add("out");
  ddTimer = setTimeout(() => { ddShow.hidden = true; ddShow.classList.remove("go", "maki", "out", "sutto"); }, maki ? 1250 : 400);
}
for (const s of SOUNDS) {
  s.audio = loadSound(s.url);
  const buttons = document.querySelectorAll(s.sel);
  const playing = on => buttons.forEach(b => b.classList.toggle("playing", on));
  s.audio.addEventListener("playing", () => playing(true));
  s.audio.addEventListener("pause", () => playing(false));
  s.audio.addEventListener("ended", () => { playing(false); if (ddNow === s) ddClose(); });
  s.audio.addEventListener("timeupdate", () => { if (ddNow === s && s.audio.currentTime >= s.showSec) ddClose(); });
  buttons.forEach(b => b.addEventListener("click", () => {
    for (const o of SOUNDS) if (o !== s && o.audio) o.audio.pause();   // 鳴らすのは1つだけ
    chonStop();                                                        // いちばん下の動画が流れていたら止める
    ddNow = s;
    if (!s.audio.src) s.audio.src = s.url;
    try { s.audio.currentTime = 0; } catch (e) {}
    ddOpen(s);
    const p = s.audio.play();
    if (p && p.catch) p.catch(() => {});
  }));
}
const ddStop = () => { if (ddNow) ddNow.audio.pause(); ddClose(); };
ddShow.addEventListener("click", ddStop);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !ddShow.hidden) ddStop(); });

// ---- いちばん下の絵と動画（夏目さん 2026-12-10 3:24：「この動画を載せてください。まずは絵が出てます。子豚がだんせいの鼻をちょんってしてる絵です。
//      で、そこをタップするとこの動画が流れる」。場所は、いちばん下の草むらの飾りのところ）----
// 絵（movies/kobuta-chon.jpg）は、動画（movies/kobuta-chon.mp4。8秒、音あり）のはじめの場面。
// 絵を押すと、その場で動画が頭から流れる。終わると絵に戻る。流れているあいだに押すと、止まって絵に戻る。
// 動画は、デデデンの曲と同じように、先に丸ごと読み込んで（blob＝メモリの中の写し）から流す。iPhone の Safari は動画を
// 「一部だけ読む」要求で少しずつ読もうとするが、裏方（sw.js）が保存してある丸ごとの動画を返すと流れないことがあるため。
// 読み込むのは、絵が画面に近づいたとき（いちばん下まで見ないときは読み込まない）。裏方が保存したあとは、電波が無くても流れる。
const chonFrame = $("chonFrame"), chonBtn = $("chonBtn"), chonVideo = $("chonVideo"), chonMsg = $("chonMsg");
const CHON = { movie: "./movies/kobuta-chon.mp4", pic: "./movies/kobuta-chon.jpg" };
const CHON_LABEL = { go: "子豚の動画を流す", stop: "子豚の動画を止める" };
let chonWait = null;      // 動画の読み込み（Promise。読めたら video に入る）
let chonWant = false;     // 押されて、流そうとしている・流しているあいだ true
let chonMsgTimer = 0;
function chonLoad() {
  if (!chonWait) {
    chonVideo.poster = CHON.pic;   // 動画の1こまめが出るまでのあいだも、同じ絵が見えるように
    chonWait = fetch(CHON.movie)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
      .then(b => { chonVideo.src = URL.createObjectURL(b.slice(0, b.size, "video/mp4")); })
      .catch(e => { chonWait = null; throw e; });   // 読めなかったら、次に呼ばれたときにやり直す
    chonWait.catch(() => {});
  }
  return chonWait;
}
function chonSay(text) {
  clearTimeout(chonMsgTimer);
  chonMsg.textContent = text;
  chonMsg.hidden = false;
  chonMsgTimer = setTimeout(() => { chonMsg.hidden = true; }, 6000);
}
function chonGo() {       // 頭から流す（動画が読めているとき）
  if (chonVideo.error) chonVideo.load();   // 前に流せなかったあとは、読み直してから
  try { chonVideo.currentTime = 0; } catch (e) {}
  const p = chonVideo.play();
  if (p && p.catch) p.catch(e => {
    const name = e && e.name;
    // AbortError＝流しはじめる前に止めた・読み直した。NotSupportedError＝動画を読めなかった（下の error のところで、じかの住所に切り替える）
    if (!chonWant || name === "AbortError" || name === "NotSupportedError") return;
    chonStop();
    // NotAllowedError＝ブラウザが「押したその場」と見なさなかった（読み込みを待ってから流そうとしたとき）。動画はもう読めているので、次は押せばすぐ流れる
    if (name === "NotAllowedError") chonSay("もう一度押してな。");
  });
}
function chonStop() {     // 止めて、絵に戻す
  chonWant = false;
  chonFrame.classList.remove("on", "wait");
  chonBtn.setAttribute("aria-label", CHON_LABEL.go);
  if (!chonVideo.paused) chonVideo.pause();
}
chonBtn.addEventListener("click", () => {
  clearTimeout(chonMsgTimer); chonMsg.hidden = true;
  if (chonWant) { chonStop(); return; }   // 流れているあいだ（読み込みを待っているあいだ）に押したら、止める
  chonWant = true;
  ddStop();                               // デデデン・和風が鳴っていたら止める
  if (chonVideo.src) { chonGo(); return; }
  // 動画がまだ読めていない：読めしだい流す。iPhone の Safari は「押したその場で呼んだ play」しか音を出させてくれないので、
  // ここで1回 play を呼んでおく（中身が無いので何も流れないが、この video は「押して流したもの」と覚えてもらえて、あとから流せる）
  chonFrame.classList.add("wait");
  const p = chonVideo.play();
  if (p && p.catch) p.catch(() => {});
  chonLoad().then(() => { if (chonWant) chonGo(); },
    () => { if (chonWant) { chonStop(); chonSay("動画を読み込めへんかった。電波のあるところで、もう一度押してな。"); } });
});
chonVideo.addEventListener("playing", () => {
  if (!chonWant) { chonVideo.pause(); return; }
  chonFrame.classList.remove("wait"); chonFrame.classList.add("on");
  chonBtn.setAttribute("aria-label", CHON_LABEL.stop);
});
chonVideo.addEventListener("ended", chonStop);
// イヤホンを抜いた、ほかの音が鳴りだした、などで端末のほうが止めたとき
chonVideo.addEventListener("pause", () => { if (chonFrame.classList.contains("on") && !chonVideo.ended) chonStop(); });
// メモリの中の写し（blob）から流せなかったとき：1回だけ、動画の住所からじかに流してみる
// （裏方が、保存してある動画を「一部だけ」の形で返せるようにしてある）。それでも流せなければ、絵の上に文を出す
let chonDirect = false;
chonVideo.addEventListener("error", () => {
  if (!chonDirect && chonVideo.src.startsWith("blob:")) {
    chonDirect = true;
    chonVideo.src = CHON.movie;
    if (chonWant) chonGo();
    return;
  }
  if (chonWant) { chonStop(); chonSay("動画を流せへんかった。もう一度押してみてな。"); }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) chonStop(); });   // ほかのアプリに切り替えたら止める
// 絵が、画面の下のふちから300pxのところまで近づいたら、動画を読み込む。見はじめるのは、時刻表が読めてカードが出そろったあと
// （その前はページが短く、絵が画面のすぐ下にあるので、開いただけで読み込んでしまう）
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); chonLoad().catch(() => {}); } }, { rootMargin: "300px 0px" });
  mainDone.finally(() => requestAnimationFrame(() => io.observe(chonFrame)));
}

// ---- 版の表示（画面のいちばん下。「この版」が新しいか、ここで分かる）----
fetch("./version.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(v => {
  if (v) $("buildInfo").textContent = "この版：" + v.built + "（" + v.commit + "）";
}).catch(() => {});

// ---- 「最新版を取り直す」ボタン（表示が古いままのときの非常口）----
// 裏方（サービスワーカー）と保存してあるファイルを全部消してから、読み直す。
$("refreshBtn").onclick = async () => {
  $("refreshBtn").disabled = true; $("refreshBtn").textContent = "取り直し中…";
  try { if ("serviceWorker" in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); } } catch (e) {}
  try { if ("caches" in self) { const keys = await caches.keys(); await Promise.all(keys.map(k => caches.delete(k))); } } catch (e) {}
  location.replace(location.pathname + "?r=" + Date.now());   // 住所に印を付けて、ブラウザの一時保存を使わせない
};

// ---- ホーム画面用の仕組み（サービスワーカー＝電波が弱くても開けるようにする裏方）----
if ("serviceWorker" in navigator) {
  let regRef = null;
  // updateViaCache:"none" … sw.js は毎回サーバーに確かめに行く（ブラウザの一時保存を使わない）。これが無いと新しい版に気づくのが遅れる
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(reg => {
    regRef = reg;
    reg.update().catch(() => {});
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      nw && nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) $("updateBox").hidden = false;
      });
    });
  }).catch(() => {});
  // ホーム画面のアプリは、開き直しても読み直さへん（前の画面がそのまま残る）。前面に戻るたびに新しい版がないか確かめる
  document.addEventListener("visibilitychange", () => { if (!document.hidden && regRef) regRef.update().catch(() => {}); });
  // 新しい裏方に切り替わったら、1回だけ自動で読み直す（古い画面と新しい計算が混ざらんように）
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
  $("updateBtn").onclick = () => location.reload();
}
