// 亀有の達人 ― 計算の中身（画面とは切り離した純粋な計算だけ）
// ブラウザ（app.js）と、テスト（tests/）の両方から同じものを使う。
// 時刻表そのもの（data/ の JSON）を読んで、その場で乗り換えを計算する。
//
// 決まり（夏目さん、2026-11-05）:
//  - 乗り換えは2分で計算する（data/transfers.json）。ただし北千住の常磐線⇄千代田線と松戸の快速→各停はダッシュで1分。
//  - 綾瀬で始発に乗り換えるのは同じホームの向かい側なので0分（「亀有発+4分（＝綾瀬着）以降の始発」）。
//  - 画面には実際の「乗り換え何分」を出す。決めた最低分数ちょうどなら「ギリギリ」。5分以内なら「間に合わなかったら次は何分」も出す。

// ---- 時刻の扱い ----
export function toMin(t) {
  t = String(t).replace(/[^0-9:]/g, "");
  let [h, mi] = t.split(":").map(Number);
  if (h < 4) h += 24;
  return h * 60 + mi;
}
export function fmt(x) {
  x = ((x % 1440) + 1440) % 1440;
  return Math.floor(x / 60) + ":" + String(x % 60).padStart(2, "0");
}
export function toInput(x) {
  x = ((x % 1440) + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0");
}
const IS_TIME = /^\d{1,2}:\d{2}$/;
export const isTime = v => typeof v === "string" && IS_TIME.test(v);
export const SHOW_NEXT = 5;  // この分数以内の乗り換えは「間に合わなかったら次」を出す
// 「ギリギリ」＝その乗り換えに決めた最低分数（1分か2分）ちょうど以下。綾瀬（0分）はギリギリにしない
export const isTight = (gap, tmin) => tmin >= 1 && gap <= tmin;

// ---- 平日／土休日の判定 ----
export function dayKind(date, holidays) {
  const d = new Date(date.getTime());
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  const ymd = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const md = ymd.slice(5);
  const hol = d.getDay() === 0 || d.getDay() === 6 ||
    (holidays.holidays || []).includes(ymd) ||
    (holidays.yearEndNewYear || []).includes(md);
  return hol ? "hd" : "wd";
}

// JR の表の「運転日」。全日／平日／土休日はふつうに走る。日付限定（例「11/3」「◆」）は計算から外す。
export function runsNormally(days) {
  return ["", "全日", "平日", "土曜・休日", "土休日", "土曜・休日運転", "平日運転", "全日運転"].includes((days || "").trim());
}

// ---- 千代田線の駅 ----
export const DEST = [["北千住", 4], ["町屋", 7], ["西日暮里", 10], ["千駄木", 11], ["根津", 14], ["湯島", 15], ["新御茶ノ水", 18], ["大手町", 20], ["二重橋前", 21], ["日比谷", 23], ["霞ケ関", 26], ["国会議事堂前", 27], ["赤坂", 29], ["乃木坂", 31], ["表参道", 34], ["明治神宮前", 36], ["代々木公園", 38], ["代々木上原", 39]];
const DEST_INDEX = Object.fromEntries(DEST.map((d, i) => [d[0], i]));
export function stationName(s) { return (s || "").replace("向ケ丘遊園", "向ヶ丘遊園"); }
export function reaches(dest, destIndex) {
  if (!dest) return true;
  const i = DEST_INDEX[dest.replace(/行き?$/, "")];
  return i === undefined ? true : i >= destIndex;
}

// ---- 乗り換え分数（data/transfers.json）----
export function transferInfo(transfers, id) {
  return (transfers && transfers.transfers || []).find(x => x.id === id) || { id, minutes: 2, confirmed: true, source: "乗り換えはすべて2分（夏目さんの決まり）" };
}
export function transferMin(transfers, id) { return transferInfo(transfers, id).minutes; }

// ---- 共通の小道具 ----
// t 以降に出る電車（バス）のうち、いちばん早く着くもの（速い電車が後から出て追い抜く場合に対応）。同じ着なら出発が遅いほう。
// 着時刻（arr）が無い一覧のときは、最初に出るもの。
const after = (list, t) => {
  let best = null;
  for (const x of list) {
    if (x.dep < t) continue;
    if (x.arr === undefined || x.arr === null) return x;
    if (!best || x.arr < best.arr || (x.arr === best.arr && x.dep > best.dep)) best = x;
    if (x.dep >= best.arr) break;   // これより後に出るものは、もう best より早く着けへん
  }
  return best;
};
const nextAfter = (list, dep) => after(list, dep + 1);
// 駅探の駅時刻表 → 列車番号 → 発車時刻（分）
function byTrainNo(ek) {
  const m = new Map();
  for (const t of (ek && ek.trains) || []) if (t.trainNo && !m.has(t.trainNo)) m.set(t.trainNo, toMin(t.time));
  return m;
}
// ---- 都営浅草線・京成線・京急線をまたいで走る電車を、別の駅の時刻表から探す（2026-12-10）----
// 同じ電車でも、駅探の列車番号が会社によって少しちがうことがある：
//   京急線の中だけ「1980SH」と書かれる電車は、都営浅草線・京成線では「1980H」（平日の夜の快特。青砥 19:11発 1980H ＝ 京急川崎 20:04発 1980SH）。
//   都営浅草線・京成線で「711Tb」と書かれる電車は、京急線では「711T」。
// 番号をそのままくらべると、こういう電車を見落とす（平日の青砥始発で京急川崎まで行く電車43本のうち5本を見落としていた）。
// また、同じ番号の別の電車（時間の離れたもの）をまちがって取ることもある。
// そこで、番号をそろえたうえで、「乗る駅を出たあと、決めた分数のうちに、その駅を出る電車」を探す。
export const trainKey = no => String(no || "").replace(/^(\d+)SH$/, "$1H").replace(/[a-z]+$/, "");
// 駅探の駅時刻表 → { get(列車番号, after, within), loaded }。
// get＝その番号の電車が、after（分）より後・after＋within 分までに、この駅を出る時刻。無ければ undefined。
// 番号がそのまま同じ電車があればそれを先に、無ければ、そろえた番号が同じ電車のうち、いちばん早いもの
export function trainTimes(ek) {
  const m = new Map();
  for (const t of (ek && ek.trains) || []) {
    if (!t.trainNo) continue;
    const k = trainKey(t.trainNo);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push({ no: t.trainNo, time: toMin(t.time) });
  }
  return {
    loaded: m.size > 0,
    get(no, after, within) {
      const ok = (m.get(trainKey(no)) || []).filter(x => x.time > after && x.time - after <= within);
      if (!ok.length) return undefined;
      const exact = ok.filter(x => x.no === no);
      return Math.min(...(exact.length ? exact : ok).map(x => x.time));
    },
  };
}
// 駅探の駅時刻表 → 乗る駅の発と、着く駅（times＝trainTimes。乗ってから within 分のうちに着く駅を出る時刻を、着く時刻の代わりにする）の一覧
function ekRideTo(ek, times, within, filter = () => true) {
  return ((ek && ek.trains) || [])
    .map(t => ({ dep: toMin(t.time), type: t.type, typeNote: t.typeNote, dest: stationName(t.dest), trainNo: t.trainNo, start: t.start }))
    .map(x => ({ ...x, arr: times.get(x.trainNo, x.dep, within) }))
    .filter(x => x.arr !== undefined && filter(x))
    .sort((a, b) => a.dep - b.dep);
}
// 駅探の駅時刻表 → 乗る駅の発と、着く駅（arrMap で列車番号から引く）の一覧
function ekRide(ek, arrMap, filter = () => true) {
  return ((ek && ek.trains) || [])
    .map(t => ({ dep: toMin(t.time), arr: arrMap ? arrMap.get(t.trainNo) : undefined, type: t.type, typeNote: t.typeNote, dest: stationName(t.dest), trainNo: t.trainNo, start: t.start }))
    .filter(x => (arrMap ? x.arr !== undefined : true) && filter(x))
    .sort((a, b) => a.dep - b.dep);
}
// ---- 番線（夏目さん 2026-12-09：「何番線の何行きに乗ればいいか」を出す）----
// 1) その列車の番線が時刻表にあればそれ。JRの縦の時刻表の「上野番線」「東京番線」の行と、同じ列車を別の表から写したもの
//    （attachPlatforms：上野東京ライン←東海道線の表、常磐線快速 下り←品川始発の各列車のページ）
// 2) 無ければ、駅と線・向き（JRの表の番号。例 630d＝山手線 外回り）ごとに決まっている番線（data/platforms.json）
// 値には「6」「6)\n2月28日はこの時刻に変更」「・」「↓」などがあるので、頭の数字だけ取る（数字が無ければ「分からない」）
const platNorm = v => { const m = /^\s*(\d+)/.exec(String(v ?? "")); return m ? m[1] : null; };
export function tableCode(table) {
  const name = ((((table && table.meta && table.meta.sources) || [])[0]) || {}).name || "";
  const m = /(\d{3}[ud])\d\s*$/.exec(name);
  return m ? m[1] : null;
}
function platAt(table, t, station) {
  const p = t && t.platform ? platNorm(t.platform[station + "番線"]) : null;
  if (p) return { pl: p, plNote: null };
  const f = table && table.platFixed && table.platFixed[station];
  if (!f) return { pl: null, plNote: null };
  return typeof f === "object" ? { pl: String(f.pl), plNote: f.note || null } : { pl: String(f), plNote: null };
}
// 常磐線の列車の始発駅（夏目さん 2026-12-09：取手始発・成田始発の電車は空いてる）
// 縦の時刻表の「始発」の行（表の外から来る列車だけ書いてある）を fetch_jr.py が origin に入れる。
// まだ origin が無いデータでは、常磐線の表（642u/642d）だけ次のとおり読む（JR東日本 642u1 の「始発」の行で 2026-12-09 に確かめた）：
//   取手が「・」（取手を通らない）＝成田線から来る成田始発。列車番号の末尾が M（中距離電車）＝取手より先（土浦・勝田・水戸・高萩）から来る。
//   それ以外（快速）＝表の中で最初に時刻のある駅（取手・松戸など）。
export function trainOrigin(table, t) {
  if (t.origin) return t.origin;
  const code = tableCode(table);
  if (code !== "642u" && code !== "642d") return null;
  if (t.times["取手"] === "・") return "成田";
  if (/M$/.test(t.no || "")) return null;
  // 「1718\n1月31日はこの時刻に変更」のような注記つきの時刻も、時刻として数える
  return ((table && table.stations) || []).find(s => isTime(t.times[s]) || /^\d{3,4}\s/.test(t.times[s] || "")) || null;
}
// JR の表から「駅A発→駅B」の一覧（両方の時刻がある列車だけ）。keep で列車をしぼれる。pl＝駅Aの番線、origin＝始発駅
// 同じ表・同じ駅の一覧は何度も使うので、表ごとに覚えておく（番線を付け直したら attachPlatforms が忘れさせる）。
// 覚えた一覧は使い回すので、並べ替えや書き換えができないように凍らせてある（使う側は filter・map で新しい一覧を作る）
const LEGS_CACHE = new WeakMap();
const ROUTE_CACHE = new WeakMap();   // 「亀有へ帰る」の経路の作り方（kameariRoutes）を data ごとに覚えておく場所
function jrLegs(table, a, b, extra = [], keep = null) {
  if (!table || !table.trains) return [];
  const key = keep && !keep.name ? null : a + "|" + b + "|" + extra.join(",") + "|" + (keep ? keep.name : "");
  let cache = LEGS_CACHE.get(table);
  if (!cache) LEGS_CACHE.set(table, cache = new Map());
  if (key !== null && cache.has(key)) return cache.get(key);
  const list = table.trains
    .filter(t => runsNormally(t.days) && isTime(t.times[a]) && (isTime(t.times[b]) || isTime(t.times[b + "着"])) && (!keep || keep(t)))
    .map(t => {
      const o = { dep: toMin(t.times[a]), arr: toMin(t.times[b] || t.times[b + "着"]), type: t.type, dest: t.dest, no: t.no, origin: trainOrigin(table, t), ...platAt(table, t, a) };
      for (const e of extra) o[e] = isTime(t.times[e]) ? toMin(t.times[e]) : null;
      return o;
    })
    .sort((x, y) => x.dep - y.dep);
  Object.freeze(list);
  if (key !== null) cache.set(key, list);
  return list;
}
// 番線の決まり（data/platforms.json の fixed）を各表に付け、同じ列車の番線を別の表から写す。読み込んだあと1回だけ呼ぶ
export function attachPlatforms(data) {
  if (!data || data.__platforms) return data;
  const fixed = (data.platforms && data.platforms.fixed) || {};
  for (const v of Object.values(data)) {
    if (!v || typeof v !== "object" || !Array.isArray(v.trains) || !v.meta) continue;
    const code = tableCode(v);
    if (code && fixed[code]) v.platFixed = fixed[code];
  }
  // 上野東京ラインの表には番線の行が無いので、同じ列車番号の東海道線の表の「東京番線」「上野番線」を写す
  const copyByNo = (to, from) => {
    if (!to || !from) return;
    const by = new Map((from.trains || []).map(t => [t.no, t]));
    for (const t of to.trains || []) { const f = by.get(t.no); if (f && f.platform) t.platform = { ...f.platform, ...(t.platform || {}) }; }
  };
  copyByNo(data.utlNorth, data.tokaidoUp);
  copyByNo(data.utlSouth, data.tokaidoDown);
  // 品川始発の常磐線（各列車のページに品川・東京・上野・北千住・松戸の番線がある）→ 常磐線快速 下りの表へ（品川の発時刻で結ぶ）
  if (data.shinagawa && data.jrRapidDown) {
    const by = new Map((data.shinagawa.trains || []).map(t => [t.shinagawaDep, t]));
    for (const t of data.jrRapidDown.trains || []) {
      const s = isTime(t.times["品川"]) ? by.get(t.times["品川"]) : null;
      if (!s) continue;
      const pl = {};
      for (const st of s.stops || []) if (st.platform) pl[st.station + "番線"] = st.platform;
      t.platform = { ...pl, ...(t.platform || {}) };
    }
  }
  // 列車ごとの番線（fetch_jr_platforms.py：北千住の常磐線快速 上りは2番線と3番線が列車で違う）→ 縦の時刻表の同じ駅の発時刻で結ぶ
  const byTime = (table, pf) => {
    const st = pf && pf.meta && pf.meta.station;
    if (!table || !st) return;
    const m = new Map((pf.trains || []).filter(t => t.platform).map(t => [t.time, t.platform]));
    for (const t of table.trains || []) {
      const p = isTime(t.times[st]) ? m.get(t.times[st]) : null;
      if (p) t.platform = { ...(t.platform || {}), [st + "番線"]: p };
    }
  };
  byTime(data.jrRapidUp, data.platKitasenjuUp);
  // 番線を付けたので、前に覚えた「駅A発→駅B」の一覧（番線なし）は忘れる
  for (const v of Object.values(data)) if (v && typeof v === "object") LEGS_CACHE.delete(v);
  ROUTE_CACHE.delete(data); MIN2_CACHE.delete(data);
  data.__platforms = true;
  return data;
}

// ---- 上野東京ライン（夏目さん 2026-12-09：宇都宮線・高崎線も候補に入れる）----
// 上野東京ラインの表には、常磐線の直通列車も入っている（日暮里に時刻がある）。上野で常磐線と乗り換える道では、それを除く。
const UTSUNOMIYA_LINE = ["宇都宮", "小金井", "古河", "久喜", "小山", "黒磯", "那須塩原", "自治医大", "石橋", "雀宮", "栗橋", "蓮田", "白岡", "東鷲宮", "野木", "間々田", "宝積寺", "氏家", "矢板", "西那須野", "東大宮", "土呂", "新白岡"];
const TAKASAKI_LINE = ["高崎", "籠原", "前橋", "新前橋", "深谷", "熊谷", "本庄", "鴻巣", "北本", "桶川", "上尾", "宮原", "北上尾", "行田", "吹上", "北鴻巣", "岡部", "神保原", "新町", "倉賀野", "伊勢崎"];
export function utlLineName(dest) {
  if (UTSUNOMIYA_LINE.includes(dest)) return "宇都宮線";
  if (TAKASAKI_LINE.includes(dest)) return "高崎線";
  return "上野東京ライン";
}
const notJoban = t => !isTime(t.times["日暮里"]);   // 常磐線の直通列車（日暮里に止まる）を除く
// 北行（新橋・東京・品川→上野）：宇都宮線・高崎線の電車（上野止まりも）。線の名前は行き先から
const utlNorthLegs = (data, a) => jrLegs(data.utlNorth, a, "上野", [], notJoban).filter(notLtdExp)
  .map(x => ({ ...x, lineName: utlLineName(x.dest) === "上野東京ライン" ? "上野東京ライン" : utlLineName(x.dest) + "（上野東京ライン）" }));
// 南行（上野→新橋）：宇都宮線・高崎線から来て東海道線へ行く電車
const utlSouthLegs = data => jrLegs(data.utlSouth, "上野", "新橋", [], notJoban).filter(notLtdExp)
  .map(x => ({ ...x, lineName: "上野東京ライン" + (["東京", "新橋", "品川"].includes(x.dest) ? "" : "（東海道線直通）") }));
// 同じホームから出る2つの線（例：山手線と京浜東北線）を1つの一覧にまとめる（先に来たほうに乗る。lineName に線の名前）
const eitherLine = (...lists) => lists.flatMap(([name, l]) => l.map(x => ({ ...x, lineName: name }))).sort((a, b) => a.dep - b.dep || a.arr - b.arr);
const notLtdExp = x => !/特急|ライナー|踊り子|湘南|サフィール|寝台/.test(x.type) || x.type === "特別快速";

// ---- 経路をつなぐ道具 ----
// spec（区間の決め方）の種類:
//   乗る:   { list, tmin, line, from, to }   list=[{dep,arr,...}] を時刻順に。tmin=前の区間の着から最低あける分。line は文字列か (x)=>文字列
//   歩く:   { walk: 分, line, from, to }
//   決め打ち: { x: {dep,arr,...}, line, from, to }（最初の電車がもう決まっているとき）
// force={i, after}: i 番目の区間を「after より後の電車」にする（間に合わなかったときの計算用）
export function chain(start, specs, force = null) {
  let t = start;
  const legs = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    if (s.walk !== undefined) {
      legs.push({ line: s.line, from: s.from, to: s.to, dep: t, arr: t + s.walk, walk: true, minutes: s.walk });
      t += s.walk;
      continue;
    }
    let x = s.x;
    if (x && force && force.i === i && s.list) x = null;   // 決め打ちの電車に間に合わへんかったときは、一覧から次を探す
    if (!x) {
      let th = i === 0 ? t : t + (s.tmin ?? 0);
      if (force && force.i === i) th = Math.max(th, force.after + 1);
      x = after(s.list, th);
      if (!x) return null;
    }
    if (x.arr === undefined || x.arr === null) return null;
    // pl＝乗る駅の番線、dest＝行き先（画面に「N番線 ○○行き」を出す。夏目さん 2026-12-09）
    legs.push({ line: typeof s.line === "function" ? s.line(x) : s.line, from: s.from, to: s.to, dep: x.dep, arr: x.arr, tmin: i === 0 ? 0 : (s.tmin ?? 0), x, noMiss: !!s.noMiss, pl: x.pl || null, plNote: x.plNote || null, dest: x.dest || null });
    t = x.arr;
  }
  return legs;
}
// 候補を仕上げる：各乗り換えの実際の分数（gap）と、5分以内なら「間に合わなかったら次」（ifMissed）を付ける
export function finish(start, specs, info = {}) {
  const legs = chain(start, specs);
  if (!legs) return null;
  for (let i = 1; i < legs.length; i++) {
    const l = legs[i];
    if (l.walk) continue;
    l.gap = l.dep - legs[i - 1].arr;
    l.afterWalk = !!legs[i - 1].walk;
    l.tight = !l.afterWalk && isTight(l.gap, l.tmin);
    if (l.gap <= SHOW_NEXT && !l.noMiss) {   // 綾瀬の始発（向かい側のホーム）は「間に合わない」ことがないので付けない
      const alt = chain(start, specs, { i, after: l.dep });
      // line: 次の電車が「2つの線をまとめた一覧」（山手線か京浜東北線）のものなら、その線の名前（別の線なら画面に添える）
      const ax = (alt && alt[i].x) || {};
      l.ifMissed = alt ? { dep: alt[i].dep, arr: alt[alt.length - 1].arr, to: alt[alt.length - 1].to, line: ax.lineName || null, dest: ax.dest || null, route: ax.route || null, pl: ax.pl || null } : null;
    }
  }
  return { ...info, legs, dep: legs[0].dep, arr: legs[legs.length - 1].arr };
}

// =====================================================================
// 行き（亀有 → 綾瀬で綾瀬始発・北綾瀬始発に乗り換え）
// =====================================================================
export function ikiCandidates(data, depMin, destIndex, limit = 3) {
  const [destName, destMin] = DEST[destIndex];
  const starts = data.ayase.trains
    .filter(t => !t.prefix)
    .map(t => ({ time: toMin(t.time), origin: t.start ? "綾瀬始発" : "北綾瀬始発", type: t.type === "普通" ? "" : t.type, dest: stationName(t.dest) }))
    .sort((a, b) => a.time - b.time);
  const ayaseMin = transferMin(data.transfers, "ayase-jr-to-start");
  const jr = data.jrUp.trains
    .filter(t => runsNormally(t.days) && isTime(t.times["亀有"]) && isTime(t.times["綾瀬"]))
    .map(t => { const ka = toMin(t.times["亀有"]); return { ka, ay: Math.min(toMin(t.times["綾瀬着"] || t.times["綾瀬"]), ka + 4), through: isTime(t.times[destName]) ? toMin(t.times[destName]) : null, dest: t.dest }; })
    .sort((a, b) => a.ka - b.ka);
  const out = [];
  for (const t of jr) {
    if (t.ka < depMin) continue;
    const ok = s => reaches(s.dest, destIndex);
    const s = starts.find(s => s.time >= t.ay + ayaseMin && ok(s));
    const gap = s ? s.time - t.ay : null;
    const next = null;   // 綾瀬は同じホームの向かい側なので「間に合わなかったら」は出さない（夏目さん）
    out.push({
      kameariDep: t.ka, ayaseArr: t.ay,
      ayaseDep: s ? s.time : null, origin: s ? s.origin : "", type: s ? s.type : "", dest: s ? s.dest : "",
      wait: s ? s.time - t.ka : null, gap, tight: s ? isTight(gap, ayaseMin) : false,
      destName, destArr: s ? s.time + destMin : null,
      ifMissed: next ? { dep: next.time, arr: next.time + destMin, origin: next.origin, type: next.type, dest: next.dest } : null,
      throughArr: t.through,
    });
    if (out.length >= limit * 3) break;   // 多めに作ってから、着く順に並べて limit 個にする
  }
  // 同じ着なら早く出るほうを先に（夜の「綾瀬で乗れる始発が無い時間帯」は全部同じ着になるので、出る順のほうが読みやすい）
  return out.sort((a, b) => byArrival(c => c.destArr, () => 0)(a, b) || a.kameariDep - b.kameariDep).slice(0, limit);
}

// =====================================================================
// 帰り（品川始発 → 北千住乗り換え／松戸折り返し）
// =====================================================================
const TYPE_NAME = { "": "普通", "快": "快速", "特快": "特別快速" };
export function kaeriCandidates(data, arrMin, limit = 3) {
  const t1 = transferMin(data.transfers, "kitasenju-jr-to-chiyoda"), t2 = transferMin(data.transfers, "matsudo-jr-to-local");
  const down = jrLegs(data.jrDown, "北千住", "亀有");
  const up = jrLegs(data.jrUp, "松戸", "亀有");
  const out = [];
  const trains = data.shinagawa.trains.slice().sort((a, b) => toMin(a.shinagawaDep) - toMin(b.shinagawaDep));
  for (const t of trains) {
    if (!(t.type in TYPE_NAME)) continue;        // 特急（ひたち・ときわ）は除く
    if (t.misc && t.misc.includes("◆")) continue;  // 日付限定
    const sd = toMin(t.shinagawaDep);
    if (sd < arrMin) continue;
    const st = Object.fromEntries(t.stops.map(s => [s.station, s]));
    const ks = st["北千住"], mt = st["松戸"];
    if (!ks || !mt) continue;
    const ksArr = toMin(ks.arr || ks.dep), mtArr = toMin(mt.arr || mt.dep);
    const c1 = after(down, ksArr + t1), c2 = after(up, mtArr + t2);
    const g1 = c1 ? c1.dep - ksArr : null, g2 = c2 ? c2.dep - mtArr : null;
    const n1 = c1 && g1 <= SHOW_NEXT ? nextAfter(down, c1.dep) : null;
    const n2 = c2 && g2 <= SHOW_NEXT ? nextAfter(up, c2.dep) : null;
    out.push({
      shinagawaDep: sd, type: t.type, typeName: TYPE_NAME[t.type], shinagawaPlatform: st["品川"] && st["品川"].platform,
      kitasenjuArr: ksArr, kitasenjuPlatform: ks.platform,
      chiyodaDep: c1 ? c1.dep : null, chiyodaDest: c1 && c1.dest ? c1.dest + "行き" : "", kameari1: c1 ? c1.arr : null,
      transfer1: g1, tight1: !!c1 && isTight(g1, t1), missed1: n1 ? { dep: n1.dep, arr: n1.arr, dest: n1.dest ? n1.dest + "行き" : "" } : null,
      matsudoArr: mtArr, matsudoDep0: toMin(mt.dep || mt.arr), matsudoPlatform: mt.platform,
      matsudoDep: c2 ? c2.dep : null, kameari2: c2 ? c2.arr : null,
      transfer2: g2, tight2: !!c2 && isTight(g2, t2), missed2: n2 ? { dep: n2.dep, arr: n2.arr } : null,
    });
    if (out.length >= limit * 3) break;   // 多めに作ってから、亀有に早く着く順（①②の早いほう）に並べて limit 個にする
  }
  const best = c => (c.kameari1 === null && c.kameari2 === null) ? null : Math.min(...[c.kameari1, c.kameari2].filter(x => x !== null));
  return out.sort(byArrival(best, c => c.shinagawaDep)).slice(0, limit);
}

// =====================================================================
// 最速で新橋
// =====================================================================
// 乗り換えの回数。綾瀬の同じホームでの乗り換え（noMiss）と歩きは数えない（歩きは前後の乗り物で1回の乗り換え）
export function transferCount(c) { return c.legs.filter(l => !l.walk && !l.noMiss).length - 1; }
// 早く着く順（同じ着なら、遅く出るほうが先＝待ち時間が少ない）。着が無い（乗り継げない）ものは最後に、出る順で
export const byArrival = (arrOf, depOf) => (a, b) => {
  const aa = arrOf(a), ba = arrOf(b);
  if (aa === null && ba === null) return depOf(a) - depOf(b);
  if (aa === null) return 1;
  if (ba === null) return -1;
  return aa - ba || depOf(b) - depOf(a);
};
function pickTop(out, limit, keyFn = c => c.dep + "@" + c.arr) {
  out.sort((a, b) => a.arr - b.arr || b.dep - a.dep || a.legs.length - b.legs.length);
  const seen = new Set(), res = [];
  for (const c of out) {
    const key = keyFn(c);
    if (seen.has(key)) continue;
    seen.add(key); res.push(c);
    if (res.length >= limit) break;
  }
  return res;
}

// 亀有発の常磐線各駅停車 上り（JR直通の電車は北千住・西日暮里・国会議事堂前の時刻を持つ）。pl＝亀有の番線、dest＝行き先
function kameariUp(data) {
  const table = data.jrUp;
  return ((table && table.trains) || [])
    .filter(t => runsNormally(t.days) && isTime(t.times["亀有"]))
    .map(t => ({
      ka: toMin(t.times["亀有"]), ayase: isTime(t.times["綾瀬"]) ? Math.min(toMin(t.times["綾瀬着"] || t.times["綾瀬"]), toMin(t.times["亀有"]) + 4) : null,
      kitasenju: isTime(t.times["北千住"]) ? toMin(t.times["北千住"]) : null,
      nishinippori: isTime(t.times["西日暮里"]) ? toMin(t.times["西日暮里"]) : null,
      kokkai: isTime(t.times["国会議事堂前"]) ? toMin(t.times["国会議事堂前"]) : null,
      dest: stationName(t.dest), ...platAt(table, t, "亀有"),
    }))
    .sort((a, b) => a.ka - b.ka);
}

// opts: { bus: 都営浅草線→青砥経由→バスを含めるか, metro: 東京メトロ（銀座線・浅草線・日比谷線）経由を含めるか, noJr / noNishi: 子豚ダッシュ用（JRだけの道／西日暮里の道を出さない） }。どちらも初期値は含めない（夏目さん）
export function shimbashiCandidates(data, depMin, limit = 3, opts = {}) {
  return pickTop(shimbashiAll(data, depMin, Math.max(4, limit + 2), opts).out, limit);
}
// 亀有を出る電車 trains 本ぶんの候補を全部（しぼらずに）返す。nextDep＝その次の亀有発（これより前に出る候補は全部そろっている）
function shimbashiAll(data, depMin, trains, opts = {}) {
  const tr = data.transfers;
  const T = id => transferMin(tr, id);
  const out = [];
  const add = (via, specs, extra = {}) => { const c = finish(depMin, specs, { via, kind: "jr", ...extra }); if (c) out.push(c); };

  // 亀有発の各停（JR直通の電車は北千住・西日暮里・国会議事堂前の時刻を持つ）
  const starts = ((data.ayase && data.ayase.trains) || []).filter(t => !t.prefix)
    .map(t => ({ dep: toMin(t.time), origin: t.start ? "綾瀬始発" : "北綾瀬始発", dest: stationName(t.dest), trainNo: t.trainNo }))
    .sort((a, b) => a.dep - b.dep);
  const ksUpMap = byTrainNo(data.kitasenjuUp);
  const ayaseMin = transferMin(tr, "ayase-jr-to-start");
  const jrAll = kameariUp(data).filter(t => t.ka >= depMin);
  const jr = jrAll.slice(0, trains);
  const nextDep = jrAll[trains] ? jrAll[trains].ka : Infinity;
  const ayasePl = (data.platforms && data.platforms.ayase) || {};   // 綾瀬の始発の番線（綾瀬始発＝2番線。北綾瀬始発は未確認）

  const rapidDirect = jrLegs(data.jrRapidUp, "北千住", "新橋");
  const rapidNippori = jrLegs(data.jrRapidUp, "北千住", "日暮里", ["上野"]);
  const rapidUeno = jrLegs(data.jrRapidUp, "北千住", "上野");
  const utlSouth = utlSouthLegs(data);   // 上野→新橋の上野東京ライン（宇都宮線・高崎線から来る電車。上野東京ライン 南行の表があるときだけ）
  const yam = st => jrLegs(data.yamanote, st, "新橋"), kei = st => jrLegs(data.keihin, st, "新橋");
  const hibiya = ekRide(data.hibiyaKitasenju, null);
  const hibGinza = byTrainNo(data.hibiyaGinza), hibHigashi = byTrainNo(data.hibiyaHigashiginza);
  const hibiyaToGinza = ekRide(data.hibiyaKitasenju, hibGinza), hibiyaToHigashi = ekRide(data.hibiyaKitasenju, hibHigashi);
  const ginzaFromGinza = ekRide(data.ginzaGinza, byTrainNo(data.ginzaShimbashiShibuya));
  const ginzaFromTameike = ekRide(data.ginzaTameike, byTrainNo(data.ginzaShimbashiAsakusa));
  const asakusaFromHigashi = ekRide(data.asakusaHigashiginza, byTrainNo(data.asakusaShimbashi));
  const lineName = (name, x) => name + (x.type ? " " + x.type : "") + (x.dest ? "（" + x.dest + "行き）" : "");
  const eitherBy = {};   // 駅ごとの「山手線か京浜東北線」の一覧（亀有の電車ごとに作り直さへん）

  for (const t of jr) {
    // 亀有→北千住（直通ならそのまま。綾瀬止まりなら綾瀬で始発に乗り換え）
    let legs0, estimated = false, nishi = t.nishinippori, kokkai = t.kokkai, ksArr = t.kitasenju;
    if (ksArr !== null) legs0 = [{ x: { dep: t.ka, arr: t.kitasenju, pl: t.pl, plNote: t.plNote, dest: t.dest }, line: "常磐線各駅停車（千代田線直通）", from: "亀有", to: "北千住" }];
    else if (t.ayase !== null) {
      const sl = starts.filter(s => s.dest !== "北千住" && s.dest !== "町屋").map(s => ({ dep: s.dep, arr: ksUpMap.get(s.trainNo) ?? (s.dep + 4), origin: s.origin, dest: s.dest, pl: ayasePl[s.origin] || null }));
      legs0 = [{ x: { dep: t.ka, arr: t.ayase, pl: t.pl, plNote: t.plNote, dest: t.dest }, line: "常磐線各駅停車", from: "亀有", to: "綾瀬" }, { list: sl, tmin: ayaseMin, noMiss: true, line: x => "千代田線（" + x.origin + "・" + x.dest + "行き）", from: "綾瀬", to: "北千住" }];
      const s = after(sl, t.ayase + ayaseMin);
      if (!s) continue;
      ksArr = s.arr; nishi = s.dep + 10; kokkai = s.dep + 27; estimated = true;
    } else continue;
    const stopAt = (st, arr) => legs0.length === 1 ? [{ ...legs0[0], x: { ...legs0[0].x, arr }, to: st }] : [legs0[0], { ...legs0[1], list: legs0[1].list.map(x => ({ ...x, arr: x.dep + (st === "西日暮里" ? 10 : 27) })), to: st }];
    // (a) 北千住 → 上野東京ライン直通で新橋
    if (!opts.noJr) add("北千住で常磐線快速（上野東京ライン直通）", [...legs0, { list: rapidDirect, tmin: T("kitasenju-chiyoda-to-jr"), line: x => "常磐線 " + x.type + "（上野東京ライン直通・" + x.dest + "行き）", from: "北千住", to: "新橋" }], { estimated });
    // (b) 北千住 → 快速 → 日暮里／上野 → 山手線外回り・京浜東北線南行
    //     山手線外回りと京浜東北線南行は同じホームなので、1つの一覧にして「先に来たほう」に乗る（間に合わなかったら次も、両方の線から探す。夏目さん 2026-11-05）
    const either = st => eitherBy[st] || (eitherBy[st] = eitherLine(["山手線 外回り", yam(st)], ["京浜東北線 南行", kei(st)]));
    if (!opts.noJr) for (const [st, list] of [["日暮里", rapidNippori], ["上野", rapidUeno]]) {
      const tid = st === "日暮里" ? "nippori-jr-to-yamanote" : "ueno-jr-to-yamanote";
      add(`北千住で快速 → ${st}で山手線か京浜東北線`, [...legs0, { list, tmin: T("kitasenju-chiyoda-to-jr"), line: x => "常磐線 " + x.type, from: "北千住", to: st }, { list: either(st), tmin: T(tid), line: x => x.lineName, from: st, to: "新橋" }], { estimated });
    }
    // (b2) 北千住 → 快速 → 上野 → 上野東京ライン（宇都宮線・高崎線から来て東海道線へ行く電車）で新橋（夏目さん 2026-12-09）
    //      山手線・京浜東北線とはホームが違うので、「先に来たほう」にはまとめず、別の道として比べる
    if (!opts.noJr && utlSouth.length) add("北千住で快速 → 上野で上野東京ライン（宇都宮線・高崎線から来る電車）", [...legs0, { list: rapidUeno, tmin: T("kitasenju-chiyoda-to-jr"), line: x => "常磐線 " + x.type, from: "北千住", to: "上野" }, { list: utlSouth, tmin: T("ueno-joban-to-utl"), line: x => x.lineName + (x.type && x.type !== "普通" ? " " + x.type : ""), from: "上野", to: "新橋" }], { estimated });
    // (c) 西日暮里 → 山手線外回り・京浜東北線南行（同じホーム。先に来たほう）
    if (nishi !== null && !opts.noNishi) add("西日暮里で山手線か京浜東北線", [...stopAt("西日暮里", nishi), { list: either("西日暮里"), tmin: T("nishinippori-chiyoda-to-jr"), line: x => x.lineName, from: "西日暮里", to: "新橋" }], { estimated });
    // (d) 北千住 → 日比谷線 → 銀座（銀座線）／東銀座（浅草線）【東京メトロ経由】
    if (opts.metro) {
      add("北千住で日比谷線 → 銀座で銀座線", [...legs0, { list: hibiyaToGinza, tmin: T("kitasenju-chiyoda-to-hibiya"), line: x => "日比谷線（" + x.dest + "行き）", from: "北千住", to: "銀座" }, { list: ginzaFromGinza, tmin: T("ginza-hibiya-to-ginza"), line: "銀座線（渋谷方面）", from: "銀座", to: "新橋" }], { estimated, kind: "metro" });
      add("北千住で日比谷線 → 東銀座で都営浅草線", [...legs0, { list: hibiyaToHigashi, tmin: T("kitasenju-chiyoda-to-hibiya"), line: x => "日比谷線（" + x.dest + "行き）", from: "北千住", to: "東銀座" }, { list: asakusaFromHigashi, tmin: T("higashiginza-hibiya-to-asakusa"), line: "都営浅草線（西馬込方面）", from: "東銀座", to: "新橋" }], { estimated, kind: "metro" });
      // (e) 国会議事堂前 → 溜池山王（銀座線）
      if (kokkai !== null) add("国会議事堂前から溜池山王で銀座線", [...stopAt("国会議事堂前", kokkai), { list: ginzaFromTameike, tmin: T("kokkai-chiyoda-to-tameike"), line: "銀座線（浅草方面）", from: "溜池山王", to: "新橋" }], { estimated, kind: "metro" });
    }
  }
  // (f) バス → 青砥 → 京成押上線・都営浅草線直通で新橋【青砥経由】
  // busAll（子豚ダッシュのまとめた候補用）＝次の亀有発（nextDep）より前に出るバスを全部。ふだんは早く着く2つ
  if (opts.bus) for (const c of aotoCandidates(data, depMin, "shimbashi", 2, opts.busAll ? { until: Math.min(nextDep, depMin + 300) } : {})) out.push({ ...c, via: "バスで青砥 → 京成・都営浅草線直通", kind: "bus" });
  // 新橋へは乗り換え1回まで（夏目さん 2026-11-05。綾瀬の同じホームでの乗り換えは数えない）。
  // ただし「東京メトロ経由を含める＝はい」で出す東京メトロ経由だけは、わざわざ選んだものなので2回でも出す
  // 子豚ダッシュ（opts.allow2）は「上野・北千住で乗り換えるJRだけの道」を出したいので乗り換え2回まで
  return { out: out.filter(c => transferCount(c) <= (opts.allow2 ? 2 : 1) || c.kind === "metro"), nextDep };
}

// =====================================================================
// 青砥経由（亀有駅からバス → 青砥駅で京成線）
// =====================================================================
// 亀有駅→青砥のバス（シャトル☆セブン＋新小53・新小52乙・新小58）を1つの一覧にする。kind は "weekday"|"holiday"
export function busesToAoto(data) {
  const kind = data.dayKind === "holiday" ? "holiday" : "weekday";
  const tr = data.transfers;
  const out = [];
  for (const t of (data.bus && data.bus.trips) || []) {
    out.push({ dep: toMin(t.kameariDep), arr: toMin(t.aotoHigashiArr), route: "シャトル☆セブン " + t.service, busDest: t.dest, boarding: "南口1番のりば", stop: "青砥駅東交差点", walk: transferInfo(tr, "aoto-bus-to-keisei") });
  }
  for (const r of (data.busKeisei && data.busKeisei.routes) || []) {
    if (!r.viaAoto || !r.trips) continue;
    const walkId = r.alightStop === "青砥駅入口" ? "aoto-iriguchi-walk" : "aoto-bus-to-keisei";
    for (const t of r.trips[kind] || []) {
      out.push({ dep: toMin(t.dep), arr: toMin(t.arr), route: r.name, busDest: r.dest, boarding: r.boarding.replace("亀有駅 ", ""), stop: r.alightStop, walk: transferInfo(tr, walkId), mark: t.mark });
    }
  }
  return out.sort((a, b) => a.dep - b.dep || a.arr - b.arr);
}
// 青砥→亀有駅のバス。バス停ごとにまとめる { "青砥駅東交差点": [...], "青砥駅入口": [...] }
export function busesFromAoto(data) {
  const kind = data.dayKind === "holiday" ? "holiday" : "weekday";
  const by = { "青砥駅東交差点": [], "青砥駅入口": [] };
  for (const b of (data.bus && data.bus.tripsToKameari) || []) {
    by["青砥駅東交差点"].push({ dep: toMin(b.aotoHigashiDep), arr: toMin(b.kameariArr), route: "シャトル☆セブン " + b.service, origin: b.origin + "から来る", est: false });
  }
  for (const r of (data.busKeisei && data.busKeisei.routes) || []) {
    if (!r.viaAoto || !r.tripsToKameari || !by[r.alightStop]) continue;
    for (const t of r.tripsToKameari[kind] || []) by[r.alightStop].push({ dep: toMin(t.dep), arr: toMin(t.arr), route: r.name, origin: "", est: !!t.estimated });
  }
  for (const k of Object.keys(by)) by[k].sort((a, b) => a.dep - b.dep || a.arr - b.arr);
  return by;
}

// 青砥始発の電車に座るために、ホームで並ぶ時間（夏目さん 2026-11-05）：青砥発が 5時〜9時なら15分前、9時〜10時なら10分前にバス停に着く。それ以外は歩きの分数だけ
export const AOTO_QUEUE = [{ from: 5 * 60, to: 9 * 60, minutes: 15 }, { from: 9 * 60, to: 10 * 60, minutes: 10 }];
export function aotoLead(trainDep, walkMin) {
  const q = AOTO_QUEUE.find(q => trainDep >= q.from && trainDep < q.to);
  return q ? Math.max(q.minutes, walkMin) : walkMin;
}
// 行き 青砥経由の川崎：バス停に着いてから青砥始発の電車が出るまでにほしい分
// （夏目さん 2026-12-10 2:12：「バス停に着いてから、青砥始発の電車が出るまで、10分ぐらい時間がほしい」。
//   はじめは10分以上で計算した。同じ日の3時すぎに「9分のバスも出す」と決まったので、9分以上）
export const AOTO_KAWASAKI_LEAD = 9;
// 行き 青砥経由の川崎：青砥始発の電車が途中の駅に着く時刻も出す
// （夏目さん 2026-12-10 2:58：「青砥を出た電車が京橋、新橋、品川、京急川崎に何時に着くかをおしえてほしい」。
//   都営浅草線に京橋という駅は無いので夏目さんにたずねたら、日本橋のことやった）
// [駅の名前, data の中の時刻表の名前]。青砥から近い順。時刻表は駅探の駅時刻表（その駅を出る時刻）で、着く時刻の代わりに使う
export const AOTO_KAWASAKI_VIA = [["日本橋", "asakusaNihombashi"], ["新橋", "asakusaShimbashi"], ["品川", "keikyuShinagawaDown"]];
// 行き 青砥経由の「新橋・京急川崎・横浜方面」（夏目さん 2026-12-10 14:50：「日本橋、新橋、品川、京急川崎、横浜、終点の駅の到着時間が表示される」）
// 京急川崎のあとに着く駅。[駅の名前, data の中の時刻表の名前]。これも駅探の駅時刻表（その駅を出る時刻）を、着く時刻の代わりに使う
export const AOTO_KEIKYU_AFTER = [["横浜", "keikyuYokohamaDown"]];
// 終点の駅（三崎口・京急久里浜・三浦海岸）に着く時刻は、駅の時刻表（出る時刻の表）に載っていないので、目安を出す：
//   終点の1つ手前の駅を出る時刻 ＋ 測った分（data/keikyu-kurihama-ends.json＝data.keikyuEnds。scripts/measure_keikyu_ends.py が、
//   上りの時刻表で「終点を出る時刻」と「1つ手前の駅を出る時刻」の差を数えて出したもの）。
// 手前の駅の時刻表（data の中の名前）
const KURIHAMA_TABLE = { "三浦海岸": "kurihamaMiurakaiganDown", "北久里浜": "kurihamaKitakurihamaDown" };
const ekLoaded = ek => !!(ek && ek.trains && ek.trains.length);
// 足す分の決め方：測った差（上りで、終点を出てから1つ手前の駅を出るまで）は、電車によって1分ちがう（三浦海岸→三崎口は 2分が49本・3分が36本）。
// 短いほうを足すと、ほんとうより早い時刻を書いてしまう電車が出るので、「10本のうち8本の電車が、その分までに着く」分を足す
// （三浦海岸→三崎口は3分、北久里浜→京急久里浜は3分）。数え上げ（counts）が無ければ、ファイルの minutes をそのまま使う
export function endMinutes(e) {
  const rows = Object.entries(e.counts || {}).map(([m, n]) => [Number(m), n]).sort((a, b) => a[0] - b[0]);
  const total = rows.reduce((a, r) => a + r[1], 0);
  let seen = 0;
  for (const [m, n] of rows) { seen += n; if (seen >= total * 0.8) return m; }
  return e.minutes;
}
// 電車（列車番号と行き先）→ 終点に着く時刻の目安 { time, from: 手前の駅, minutes: 足した分 }。出せなければ null。
// loaded＝目安を出すための時刻表と、測った分がそろっているか
export function keikyuEndTimes(data) {
  const ends = (data.keikyuEnds && data.keikyuEnds.ends) || {};
  const times = {};
  for (const [st, key] of Object.entries(KURIHAMA_TABLE)) times[st] = trainTimes(data[key]);
  // 三浦海岸止まりの電車（平日に1本）：北久里浜を出る時刻 ＋「ふだんの電車が北久里浜を出てから三浦海岸を出るまでの分」のまんなかの値
  let kitaToMiura = null;
  const gaps = [];
  for (const t of (data[KURIHAMA_TABLE["北久里浜"]] && data[KURIHAMA_TABLE["北久里浜"]].trains) || []) {
    const m = times["三浦海岸"].get(t.trainNo, toMin(t.time) + 4, 36);
    if (m !== undefined) gaps.push(m - toMin(t.time));
  }
  if (gaps.length >= 10) kitaToMiura = gaps.sort((a, b) => a - b)[gaps.length >> 1];
  // x＝電車（trainNo・dest）、after＝京急川崎に着く時刻。京急川崎から終点の1つ手前の駅までは、100分のうちに着く
  const f = (x, after) => {
    const e = ends[x.dest];
    if (e && times[e.from]) {
      const t = times[e.from].get(x.trainNo, after, 100), add = endMinutes(e);
      if (t !== undefined) return { time: t + add, from: e.from, minutes: add };
    }
    if (x.dest === "三浦海岸" && kitaToMiura !== null) {
      const t = times["北久里浜"].get(x.trainNo, after, 100);
      if (t !== undefined) return { time: t + kitaToMiura, from: "北久里浜", minutes: kitaToMiura };
    }
    return null;
  };
  f.loaded = Object.keys(ends).length > 0 && Object.values(KURIHAMA_TABLE).every(key => ekLoaded(data[key]));
  return f;
}
// opts:
//   startOnly: 青砥始発の電車だけ（新橋・京急川崎まで1本。座るため）
//   queue:     上の「並ぶ時間」（AOTO_QUEUE。時間帯で変わる）を見てバスを選ぶ
//   lead:      バス停に着いてから電車が出るまでにほしい分（時間帯によらず同じ）。queue より先に見る
//              （夏目さん 2026-12-10：行き 青砥経由の川崎は、青砥始発で京急川崎まで1本の電車だけ。バス停に着いてから10分ぐらいほしい）
//   via:       川崎のとき、途中の駅（AOTO_KAWASAKI_VIA）に着く時刻を、電車の区間（legs[2].viaStops）に付ける。
//              京急川崎のあとの駅（AOTO_KEIKYU_AFTER＝横浜）と終点の駅に着く時刻は、legs[2].afterStops に付ける
//              （終点は目安なので est: true、end: true）。時刻表をまだ取り込めていない駅の名前は viaMissing に入れる
//              （終点の目安を出すための時刻表が無いときは「終点の駅」）
//   both:      成田空港のとき、第2・3ターミナル（空港第2ビル）に着く時刻のあとに、第1ターミナル（成田空港駅。終点）に着く時刻の目安
//              （＋3分）も、legs[2].afterStops に付ける（夏目さん 2026-12-10 14:50：「成田空港方面」を選ぶと両方のターミナルの着く時刻が出る）
//   perTrain:  電車1本につき候補1つ（その電車に間に合うバスのうち、いちばん遅く亀有駅を出るもの）。
//              青砥始発だけにすると電車が少なく、同じ電車に乗る候補（バスだけ違う）が何枚も並ぶため。
//              同じバスで前の電車に乗れるなら、あとの電車の候補は出さない
export function aotoCandidates(data, depMin, dest, limit = 3, opts = {}) {
  const tr = data.transfers;
  const trips = busesToAoto(data);
  const shimbashi = byTrainNo(data.asakusaShimbashi), kawasaki = byTrainNo(data.keikyuKawasaki);
  const airMain = byTrainNo(data.airportMain), airSA = byTrainNo(data.airportSA);
  let list, line, to, tail = [], viaMaps = null, afterMaps = null, endOf = null;
  if (dest === "shimbashi") {
    list = ekRide(data.keiseiAotoUp, shimbashi, x => !opts.startOnly || x.start); to = "新橋";
    line = x => "京成押上線→都営浅草線直通 " + x.type + "（" + x.dest + "行き）" + (x.typeNote ? "・" + x.typeNote : "");
  } else if (dest === "kawasaki") {
    // 川崎＝京急川崎（夏目さん 2026-11-05）。JR川崎への歩きは出さない。青砥から1本で行ける電車だけ（京急川崎の時刻表に同じ列車番号があるもの）
    // 京急川崎に着く時刻＝京急川崎を出る時刻（青砥を出てから2時間のうち）。番号をそろえて探す（trainTimes）
    list = ekRideTo(data.keiseiAotoUp, trainTimes(data.keikyuKawasaki), 120, x => !opts.startOnly || x.start); to = "京急川崎";
    if (opts.via) {
      const tables = ([name, key]) => ({ name, loaded: ekLoaded(data[key]), times: trainTimes(data[key]) });
      viaMaps = AOTO_KAWASAKI_VIA.map(tables);
      afterMaps = AOTO_KEIKYU_AFTER.map(tables);
      endOf = keikyuEndTimes(data);
    }
    line = x => "京成押上線→都営浅草線→京急線直通 " + x.type + "（" + x.dest + "行き）";
  } else {
    // 成田空港第2・3ターミナル（空港第2ビル駅）の着は、その駅の発時刻で代用。第1ターミナル（成田空港駅）は終点で着時刻が無いので
    // 「空港第2ビル発＋3分」の目安（上り方向の時刻表で、成田空港発→空港第2ビル発の差がほぼ3分なのを確認）
    const T1 = dest === "narita1";
    const trains = ((data.keiseiAotoDown && data.keiseiAotoDown.trains) || []);
    list = trains.map(t => { const a = t.type === "アクセス特急" ? airSA.get(t.trainNo) : (airMain.get(t.trainNo) ?? airSA.get(t.trainNo)); return { dep: toMin(t.time), type: t.type, dest: t.dest, trainNo: t.trainNo, sa: t.type === "アクセス特急", arr: a === undefined ? undefined : a + (T1 ? 3 : 0), est: T1 }; })
      .filter(x => x.dest === "成田空港" && !/ライナー/.test(x.type) && x.arr !== undefined).sort((a, b) => a.dep - b.dep);
    to = T1 ? "成田空港第1ターミナル" : "成田空港第2・3ターミナル";
    line = x => "京成" + (x.sa ? "成田スカイアクセス線経由 " : "本線経由 ") + x.type + "（成田空港行き）" + (T1 ? "・第1ターミナル着は第2・3ターミナル発＋3分の目安" : "");
  }
  // バス停に着いてから電車が出るまでに要る分。lead（決まった分）→ queue（時間帯ごとの並ぶ分）→ 歩きの分、の順に見る
  const waits = opts.lead !== undefined || !!opts.queue;
  const need = (x, b) => opts.lead !== undefined ? Math.max(opts.lead, b.walk.minutes) : opts.queue ? aotoLead(x.dep, b.walk.minutes) : b.walk.minutes;
  // 候補を1つ作る：バス b（trips の i 番め）で青砥へ行き、lst の中で最初に乗れる電車に乗る
  const make = (b, i, lst) => {
    // 余裕を見るなら1本前：それより前に出て、青砥にも先に着くバス
    const prev = trips.slice(0, i).reverse().find(p => p.dep < b.dep && p.arr <= b.arr) || null;
    const specs = [
      { x: b, line: "京成バス " + b.route + "（" + b.busDest + "行き）" + b.boarding, from: "亀有駅", to: b.stop },
      { walk: b.walk.minutes, line: "歩き（" + b.walk.minutes + "分" + (b.walk.confirmed ? "" : "・未確認") + "）", from: b.stop, to: "青砥駅ホーム" },
      { list: lst, tmin: 0, line, from: "青砥", to },
      ...tail,
    ];
    const c = finish(depMin, specs, { via: "バスで青砥 → 京成線", kind: "bus", bus: b, safeBus: prev ? { dep: prev.dep, aoto: prev.arr, route: prev.route } : null, estimated: dest === "narita1" });
    if (!c) return null;
    c.train = c.legs[2].x;
    c.wait = c.legs[2].dep - c.legs[1].arr;
    c.lead = need(c.train, b);   // バス停に着いてから電車が出るまでに要る分（並ぶ分を含む）
    if (viaMaps) {
      // 途中の駅に着く時刻。その電車の列車番号が時刻表にある駅だけ（通過する駅は出さない）。青砥を出たあと・京急川崎に着く前の時刻だけ
      const leg = c.legs[2], no = c.train.trainNo;
      leg.viaStops = [];
      let prev = leg.dep;
      for (const v of viaMaps) {
        const t = v.times.get(no, prev, leg.arr - prev - 1);   // 前の駅より後、京急川崎に着くより前
        if (t !== undefined) { leg.viaStops.push({ name: v.name, time: t }); prev = t; }
      }
      // 京急川崎のあと：横浜、終点の駅。同じ番号の別の電車をまちがって取らないよう、京急川崎に着いたあとの、ありそうな時刻だけ
      // （京急川崎から横浜は30分以内、終点の1つ手前の駅は100分以内。前の駅より後の時刻であること）
      leg.afterStops = [];
      let last = leg.arr;
      for (const v of afterMaps) {
        const t = v.times.get(no, last, 30);
        if (t !== undefined) { leg.afterStops.push({ name: v.name, time: t }); last = t; }
      }
      const e = endOf(c.train, last);
      if (e && e.time > last) leg.afterStops.push({ name: c.train.dest, time: e.time, est: true, end: true, from: e.from, minutes: e.minutes });
      c.viaMissing = [...viaMaps, ...afterMaps].filter(v => !v.loaded).map(v => v.name).concat(endOf.loaded ? [] : ["終点の駅"]);
    }
    // 成田空港：第1ターミナル（成田空港駅。終点）に着く時刻の目安＝第2・3ターミナル（空港第2ビル）発＋3分
    if (opts.both && dest === "narita") c.legs[2].afterStops = [{ name: "成田空港第1ターミナル", time: c.legs[2].arr + 3, est: true }];
    return c;
  };
  if (opts.perTrain) {
    // 電車を早く着く順に見て、その電車に間に合うバスのうち、いちばん遅く亀有駅を出るものを選ぶ（出る時刻が同じなら、先に青砥に着くバス）。
    // 前の電車と同じバス（か、もっと早いバス）になる電車は出さない：そのバスなら前の電車に乗れて、先に着くため。
    // こうすると、カードは「あとから出るほど、あとに着く」並びになる
    const res = [];
    let lastBusDep = -1;
    for (const x of [...list].sort((p, q) => p.arr - q.arr || p.dep - q.dep)) {
      let bi = -1;
      trips.forEach((b, i) => {
        if (b.dep < depMin || b.arr + need(x, b) > x.dep) return;
        if (bi < 0 || b.dep > trips[bi].dep || (b.dep === trips[bi].dep && b.arr < trips[bi].arr)) bi = i;
      });
      if (bi < 0 || trips[bi].dep <= lastBusDep) continue;
      const c = make(trips[bi], bi, list.filter(y => y.dep >= x.dep));
      if (!c || c.train.trainNo !== x.trainNo) continue;
      res.push(c);
      lastBusDep = trips[bi].dep;
      if (res.length >= limit) break;
    }
    return res;
  }
  const out = [];
  let i = -1;
  for (const b of trips) {
    i++;
    if (b.dep < depMin) continue;
    if (opts.until !== undefined && b.dep >= opts.until) break;   // until＝この時刻より前に出るバスを全部（しぼらずに返す）
    // 並ぶ時間を見るときは、「バス停に着いてから並ぶ分だけ後に出る電車」だけを候補にする
    const c = make(b, i, waits ? list.filter(x => x.dep >= b.arr + need(x, b)) : list);
    if (!c) continue;
    out.push(c);
    if (opts.until === undefined && out.length >= limit * 2) break;   // 多めに作ってから、着く順に並べて limit 個にする
  }
  if (opts.until !== undefined) return out;
  return out.sort(byArrival(c => c.arr, c => c.dep)).slice(0, limit);
}

// =====================================================================
// 各地から亀有へ帰る（新橋・川崎・成田空港）
// =====================================================================
// opts は新橋からのときだけ使う: { bus: 都営浅草線→青砥経由→バスを含めるか, metro: 東京メトロ（銀座線・浅草線・日比谷線）経由を含めるか }
// 経路の作り方の一覧（出発時刻を入れると候補を返す関数）。時刻表から作る電車の一覧は出発時刻によらないので、
// data ごとに1回だけ作って使い回す（出発時刻を1分ずつ進めて何十回も計算するため。2026-12-09。覚えておく場所は ROUTE_CACHE）
// 「青砥経由」の帰り（夏目さん 2026-12-10 14:51：「成田空港第1ターミナル、第2・3ターミナル、日本橋、新橋、品川、京急川崎、横浜からが選択できるように」、
// 15:00：「横浜や京急川崎から乗り換えなしで青砥まで行ける電車だけ表示してな」）で選べる駅のうち、成田空港のほかの5つ。
// from＝カードに書く駅の名前、key＝data の中の時刻表の名前（その駅を、押上・青砥のほうへ出る電車の表）、line＝線の名前
export const AOTO_HOME = {
  nihombashi: { from: "日本橋", key: "asakusaNihombashiOshiage", line: "都営浅草線→京成押上線直通", via: "都営浅草線→京成押上線直通" },
  shimbashi: { from: "新橋", key: "asakusaShimbashiOshiage", line: "都営浅草線→京成押上線直通", via: "都営浅草線→京成押上線直通" },
  shinagawa: { from: "品川（京急）", key: "keikyuShinagawaUp", line: "京急線→都営浅草線→京成押上線直通", via: "京急→都営浅草線→京成押上線直通" },
  kawasaki: { from: "京急川崎", key: "keikyuKawasakiUp", line: "京急線→都営浅草線→京成押上線直通", via: "京急→都営浅草線→京成押上線直通" },
  yokohama: { from: "横浜（京急）", key: "keikyuYokohamaUp", line: "京急線→都営浅草線→京成押上線直通", via: "京急→都営浅草線→京成押上線直通" },
};
// 行き先が青砥か、青砥より先（京成本線・北総線・芝山鉄道）の駅の電車だけが、乗り換えなしで青砥まで行く。
// 列車番号だけで見ると、同じ番号の別の電車（品川行きなど）をまちがって取ることがあるので、行き先でも確かめる
const AOTO_OR_BEYOND = ["青砥", "京成高砂", "京成小岩", "京成津田沼", "京成臼井", "京成佐倉", "宗吾参道", "京成成田", "東成田", "芝山千代田", "成田空港", "新鎌ヶ谷", "印西牧の原", "印旛日本医大"];
function kameariRoutes(data, origin, limit, opts) {
  const key = origin + "|" + limit + "|" + ["noJr", "noNishi", "metro", "bus", "aotoOnly"].map(k => (opts[k] ? 1 : 0)).join("");
  let cache = ROUTE_CACHE.get(data);
  if (!cache) ROUTE_CACHE.set(data, cache = new Map());
  if (cache.has(key)) return cache.get(key);
  const tr = data.transfers;
  const T = id => transferMin(tr, id);
  const makers = [];
  // extra は、決まった値か、出発時刻から決まる値（dm => {...}）
  const add = (via, kind, specs, extra = {}) => { makers.push(dm => finish(dm, specs, { via, kind, ...(typeof extra === "function" ? extra(dm) : extra) })); };

  // ---- 共通：JRの駅（品川・新橋・東京・上野・日暮里）に着いてから亀有へ ----
  const rapidFrom = {};
  for (const st of ["品川", "新橋", "東京", "上野", "日暮里"]) rapidFrom[st] = jrLegs(data.jrRapidDown, st, "北千住", ["松戸"]).filter(notLtdExp);
  const chiyodaKitasenju = jrLegs(data.jrDown, "北千住", "亀有");
  const chiyodaNishinippori = jrLegs(data.jrDown, "西日暮里", "亀有");
  const localMatsudo = jrLegs(data.jrUp, "松戸", "亀有");
  const TID = { "品川": "shinagawa-tokaido-to-joban", "新橋": "shimbashi-jr-to-joban", "東京": "tokyo-jr-to-joban", "上野": "ueno-jr-to-joban", "日暮里": "nippori-jr-to-joban" };
  function viaJr(st, specs0, headName, kind = "jr", extra = {}, tidId = null) {
    const first = specs0.length === 0;
    if (st === "西日暮里") {
      add((headName ? headName + " → " : "") + "西日暮里で千代田線", kind, [...specs0, { list: chiyodaNishinippori, tmin: T("nishinippori-jr-to-chiyoda"), line: x => "千代田線（" + x.dest + "行き）", from: "西日暮里", to: "亀有" }], extra);
      return;
    }
    const head = headName ? headName + ` → ${st}で常磐線` : "常磐線（上野東京ライン直通）";
    const tid = first ? 0 : T(tidId || TID[st]);
    const rapid = { list: rapidFrom[st] || [], tmin: tid, line: x => "常磐線 " + x.type + "（" + x.dest + "行き）", from: st, to: "北千住" };
    add(head + " → 北千住で千代田線", kind, [...specs0, rapid, { list: chiyodaKitasenju, tmin: T("kitasenju-jr-to-chiyoda"), line: x => "千代田線（" + x.dest + "行き）", from: "北千住", to: "亀有" }], extra);
    const rapidM = { ...rapid, list: rapid.list.filter(x => x.松戸 !== null).map(x => ({ ...x, arr: x.松戸 })), to: "松戸" };
    add(head + " → 松戸で各駅停車に折り返し", kind, [...specs0, rapidM, { list: localMatsudo, tmin: T("matsudo-jr-to-local"), line: "常磐線各駅停車 上り", from: "松戸", to: "亀有" }], extra);
  }
  // ---- 共通：青砥に着いてからバスで亀有駅へ（青砥駅東交差点＝シャトル☆セブン・新小58、青砥駅入口＝新小53・新小52乙）----
  const busBy = busesFromAoto(data);
  const busSpecsList = Object.entries(busBy).filter(([, l]) => l.length).map(([stop, l]) => {
    const w = transferInfo(tr, stop === "青砥駅入口" ? "aoto-iriguchi-walk" : "aoto-keisei-to-bus");
    return [{ walk: w.minutes, line: "歩き（" + w.minutes + "分" + (w.confirmed ? "" : "・未確認") + "）", from: "青砥", to: stop + " バス停" }, { list: l, tmin: 0, line: x => "京成バス " + x.route + "（" + x.origin + "亀有駅行き）" + (x.est ? "・着は目安" : ""), from: stop, to: "亀有駅" }];
  });
  // add() の代わり：バス停ごとに候補を作る
  const addBus = (via, specs0, extra = {}) => { for (const bs of busSpecsList) add(via, "bus", [...specs0, ...bs], extra); };
  // 青砥に着く時刻：押上線から来る電車は、本線下りの青砥発（直通）か、青砥止まりなら京成立石発+3分（目安）
  // 番号をそろえて、乗る駅を出てから2時間のうちの時刻を探す（trainTimes。京急線の「1769SH」＝京成線の「1769H」など）
  const aotoDownTimes = trainTimes(data.keiseiAotoDown), tateishiTimes = trainTimes(data.keiseiTateishiDown);
  const toAoto = ek => ((ek && ek.trains) || []).map(t => {
    const no = t.trainNo, dep = toMin(t.time);
    const a = aotoDownTimes.get(no, dep, 120), ts = a === undefined ? tateishiTimes.get(no, dep, 120) : undefined;
    return { dep, arr: a !== undefined ? a : (ts !== undefined ? ts + 3 : undefined), type: t.type, dest: stationName(t.dest), trainNo: no, est: a === undefined && ts !== undefined };
  }).filter(x => x.arr !== undefined).sort((a, b) => a.dep - b.dep);

  // ---- 「青砥経由」の帰り：選んだ駅から、乗り換えなしで青砥まで行ける電車 → 青砥からバスで亀有駅。JR経由の道は作らない ----
  if (opts.aotoOnly) {
    const A = AOTO_HOME[origin];
    if (A) {
      // 青砥に着く時刻が分かる電車のうち、行き先が青砥か青砥より先で、乗っている時間がありそうな長さ（2時間以内）のもの
      const list = toAoto(data[A.key]).filter(x => AOTO_OR_BEYOND.includes(x.dest) && x.arr > x.dep && x.arr - x.dep <= 120);
      addBus(A.via + " → 青砥からバス", [{ list, line: x => A.line + " " + x.type + "（" + x.dest + "行き）", from: A.from, to: "青砥" }], dm => ({ estimated: !!(after(list, dm) || {}).est }));
    }
    if (origin === "narita1" || origin === "narita2") {
      const stName = origin === "narita1" ? "成田空港第1ターミナル" : "成田空港第2・3ターミナル";
      const aotoMap = new Map([...byTrainNo(data.keiseiAotoUp), ...byTrainNo(data.keiseiAotoUpMain)]);
      for (const [name, ek] of [["京成本線経由", origin === "narita1" ? data.airport1MainUp : data.airport2MainUp], ["成田スカイアクセス線経由", origin === "narita1" ? data.airport1SAUp : data.airport2SAUp]]) {
        // ライナーは出さない。同じ番号の別の電車をまちがって取らないよう、乗っている時間がありそうな長さ（2時間以内）のものだけ
        const list = ekRide(ek, aotoMap, x => !/ライナー/.test(x.type)).filter(x => x.arr > x.dep && x.arr - x.dep <= 120);
        addBus(`${name} → 青砥からバス`, [{ list, line: x => "京成 " + name + " " + x.type + "（" + x.dest + "行き）", from: stName, to: "青砥" }]);
      }
    }
    cache.set(key, makers);
    return makers;
  }

  if (origin === "shimbashi") {
    if (!opts.noJr) viaJr("新橋", [], "");
    // 山手線内回りと京浜東北線北行は新橋で同じホームなので、1つの一覧にして「先に来たほう」に乗る（夏目さん 2026-11-05）
    // 子豚ダッシュ用：noJr＝JRだけの道（上野・日暮里で常磐線）を出さない、noNishi＝西日暮里で千代田線を出さない
    for (const st of ["上野", "日暮里", "西日暮里"].filter(st => st === "西日暮里" ? !opts.noNishi : !opts.noJr)) {
      const list = eitherLine(["山手線 内回り", jrLegs(data.yamanoteInner, "新橋", st)], ["京浜東北線 北行", jrLegs(data.keihinNorth, "新橋", st)]);
      viaJr(st, [{ list, line: x => x.lineName + "（新橋から）", from: "新橋", to: st }], "山手線か京浜東北線");
    }
    // 上野東京ライン（宇都宮線・高崎線）→ 上野で常磐線（夏目さん 2026-12-09。山手線・京浜東北線とはホームが違うので別の道）
    if (!opts.noJr) viaJr("上野", [{ list: utlNorthLegs(data, "新橋"), line: x => x.lineName + (x.type && x.type !== "普通" ? " " + x.type : ""), from: "新橋", to: "上野" }], "宇都宮線・高崎線（上野東京ライン）", "jr", {}, "ueno-utl-to-joban");
    // 銀座線→銀座→日比谷線／浅草線→東銀座→日比谷線 → 北千住（南千住発+2分の目安）→ 千代田線【東京メトロ経由】
    if (opts.metro) {
      const minamiMap = byTrainNo(data.hibiyaMinamisenjuUp);
      const hibToKitasenju = ek => ekRide(ek, null).filter(x => minamiMap.has(x.trainNo)).map(x => ({ ...x, arr: minamiMap.get(x.trainNo) + 2 }));
      for (const [name, list, st, hibList, tid] of [
        ["銀座線", ekRide(data.ginzaShimbashiAsakusa, byTrainNo(data.ginzaGinzaAsakusa)), "銀座", hibToKitasenju(data.hibiyaGinzaUp), "ginza-ginza-to-hibiya"],
        ["都営浅草線", ekRide(data.asakusaShimbashiOshiage, byTrainNo(data.asakusaHigashiginzaOshiage)), "東銀座", hibToKitasenju(data.hibiyaHigashiginzaUp), "higashiginza-asakusa-to-hibiya"]]) {
        add(`${name} → ${st}で日比谷線 → 北千住で千代田線`, "metro", [
          { list, line: name + "（新橋から）", from: "新橋", to: st },
          { list: hibList, tmin: T(tid), line: x => "日比谷線（" + x.dest + "行き）", from: st, to: "北千住" },
          { list: chiyodaKitasenju, tmin: T("kitasenju-hibiya-to-chiyoda"), line: x => "千代田線（" + x.dest + "行き）", from: "北千住", to: "亀有" }], { estimated: true });
      }
    }
    // 浅草線→押上線直通で青砥→バス【青砥経由】
    if (opts.bus) {
      const list = toAoto(data.asakusaShimbashiOshiage).filter(x => x.dest !== "押上");
      addBus("都営浅草線→京成押上線直通 → 青砥からバス", [{ list, line: x => "都営浅草線→京成押上線直通 " + x.type + "（" + x.dest + "行き）", from: "新橋", to: "青砥" }], dm => ({ estimated: !!(after(list, dm) || {}).est }));
    }
  }

  if (origin === "kawasaki") {
    for (const [name, table, stations] of [["東海道線 上り", data.tokaidoUp, ["品川", "新橋", "東京", "上野"]], ["上野東京ライン 北行", data.utlNorth, ["品川", "新橋", "東京", "上野"]], ["京浜東北線 北行", data.keihinNorth, ["品川", "新橋", "東京", "上野", "日暮里", "西日暮里"]]]) {
      for (const st of stations) viaJr(st, [{ list: jrLegs(table, "川崎", st).filter(notLtdExp), line: x => name + " " + x.type + "（" + x.dest + "行き）", from: "JR川崎", to: st }], name);
    }
    const list = toAoto(data.keikyuKawasakiUp).filter(x => ["青砥", "京成高砂", "印旛日本医大", "成田空港", "印西牧の原", "芝山千代田", "京成佐倉", "京成成田"].includes(x.dest));
    addBus("京急→都営浅草線→京成押上線直通 → 青砥からバス", [{ list, line: x => "京急線→都営浅草線→京成押上線直通 " + x.type + "（" + x.dest + "行き）", from: "京急川崎", to: "青砥" }], dm => ({ estimated: !!(after(list, dm) || {}).est }));
  }

  // ---- 東京始発で座って帰る：京葉線・武蔵野線直通（東京始発＝ずっと座れる）→ 新松戸 → 常磐線各駅停車 上り → 亀有（夏目さん 2026-11-05）----
  // 京葉線下りの表は東京〜西船橋、武蔵野線上りの表は西船橋〜新松戸。同じ列車番号で西船橋の発時刻も同じものを1本の電車として結ぶ。
  // 新松戸の「着」は時刻表の発車時刻で代用。西船橋で乗り換える行き方（乗り換え2回）は出さない。
  const addTokyoSeated = () => {
    const mus = new Map();
    for (const t of (data.musashinoUp && data.musashinoUp.trains) || []) if (runsNormally(t.days) && isTime(t.times["西船橋"]) && isTime(t.times["新松戸"])) mus.set(t.no + "@" + t.times["西船橋"], toMin(t.times["新松戸"]));
    const direct = ((data.keiyoDown && data.keiyoDown.trains) || [])
      .filter(t => runsNormally(t.days) && isTime(t.times["東京"]) && isTime(t.times["西船橋"]) && mus.has(t.no + "@" + t.times["西船橋"]))
      .map(t => ({ dep: toMin(t.times["東京"]), arr: mus.get(t.no + "@" + t.times["西船橋"]), type: t.type, dest: t.dest, no: t.no }))
      .sort((a, b) => a.dep - b.dep);
    const localShinmatsudo = jrLegs(data.jrUp, "新松戸", "亀有");
    const tmin = T("shinmatsudo-musashino-to-joban");
    makers.push(dm => direct.filter(x => x.dep >= dm).slice(0, limit + 2).map(x => finish(dm, [
      { x, line: "京葉線→武蔵野線直通 " + x.type + "（" + x.dest + "行き）", from: "東京", to: "新松戸" },
      { list: localShinmatsudo, tmin, line: x => "常磐線各駅停車 上り（" + x.dest + "行き）", from: "新松戸", to: "亀有" }],
      { via: "京葉線→武蔵野線直通で新松戸 → 常磐線各駅停車（ずっと座れる）", kind: "jr", seated: true })));
  };
  if (origin === "tokyo") addTokyoSeated();

  // ---- 東京・品川から「最速」「最安」（夏目さん 2026-11-05。どちらも乗り換え2回まで）----
  // 最速: 常磐線直通→北千住／松戸、山手線内回り・京浜東北線北行（同じホーム、先に来たほう）→西日暮里で千代田線／→上野で常磐線快速（上野始発）→北千住／松戸、
  //       品川はさらに 京急→都営浅草線→京成押上線直通で青砥→バス（1本で青砥まで行ける電車だけ）
  // 最安: JRだけ（北千住までJRで行く）。西日暮里で千代田線に乗り換える行き方（東京メトロの運賃がかかる）と京急・バスは出さない。東京始発→新松戸経由もJRだけなので含む
  const fc = /^(tokyo|shinagawa)(Fast|Cheap)$/.exec(origin);
  if (fc) {
    const st0 = fc[1] === "tokyo" ? "東京" : "品川";
    const cheap = fc[2] === "Cheap";
    viaJr(st0, [], "");
    const loop = st => eitherLine(["山手線 内回り", jrLegs(data.yamanoteInner, st0, st)], ["京浜東北線 北行", jrLegs(data.keihinNorth, st0, st)]);
    const hop = st => [{ list: loop(st), line: x => x.lineName + "（" + st0 + "から）", from: st0, to: st }];
    if (!cheap) viaJr("西日暮里", hop("西日暮里"), "山手線か京浜東北線");
    // 常磐線快速（上野始発）への乗り換えは上野で（日暮里は出さない。上野のほうが近く、上野始発なら座れることもある。夏目さん 2026-11-05）
    viaJr("上野", hop("上野"), "山手線か京浜東北線");
    // 上野東京ライン（宇都宮線・高崎線）→ 上野で常磐線（夏目さん 2026-12-09。JRだけなので最速・最安の両方）
    viaJr("上野", [{ list: utlNorthLegs(data, st0), line: x => x.lineName + (x.type && x.type !== "普通" ? " " + x.type : ""), from: st0, to: "上野" }], "宇都宮線・高崎線（上野東京ライン）", "jr", {}, "ueno-utl-to-joban");
    if (cheap && st0 === "東京") addTokyoSeated();
    if (!cheap && st0 === "品川" && data.keikyuShinagawaUp) {
      const list = toAoto(data.keikyuShinagawaUp).filter(x => ["青砥", "京成高砂", "印旛日本医大", "成田空港", "印西牧の原", "芝山千代田", "京成佐倉", "京成成田"].includes(x.dest));
      addBus("京急→都営浅草線→京成押上線直通 → 青砥からバス", [{ list, line: x => "京急線→都営浅草線→京成押上線直通 " + x.type + "（" + x.dest + "行き）", from: "品川（京急）", to: "青砥" }], dm => ({ estimated: !!(after(list, dm) || {}).est }));
    }
  }

  if (origin === "narita1" || origin === "narita2") {
    const stName = origin === "narita1" ? "成田空港第1ターミナル" : "成田空港第2・3ターミナル";
    const aotoUpMain = byTrainNo(data.keiseiAotoUpMain), aotoUpOshiage = byTrainNo(data.keiseiAotoUp), nipporiMap = byTrainNo(data.keiseiNipporiUp);
    const aotoMap = new Map([...aotoUpOshiage, ...aotoUpMain]);
    for (const [name, ek] of [["京成本線経由", origin === "narita1" ? data.airport1MainUp : data.airport2MainUp], ["成田スカイアクセス線経由", origin === "narita1" ? data.airport1SAUp : data.airport2SAUp]]) {
      const noLiner = x => !/ライナー/.test(x.type);
      const lineK = x => "京成 " + name + " " + x.type + "（" + x.dest + "行き）";
      addBus(`${name} → 青砥からバス`, [{ list: ekRide(ek, aotoMap, noLiner), line: lineK, from: stName, to: "青砥" }]);
      viaJr("日暮里", [{ list: ekRide(ek, nipporiMap, noLiner), line: lineK, from: stName, to: "日暮里" }], "京成 " + name);
    }
  }

  cache.set(key, makers);
  return makers;
}
function kameariOnce(data, origin, depMin, limit = 3, opts = {}) {
  const out = [];
  for (const make of kameariRoutes(data, origin, limit, opts)) {
    const r = make(depMin);
    for (const c of Array.isArray(r) ? r : [r]) if (c) out.push(c);
  }
  for (const c of out) if (c.kind === "bus" && c.legs[c.legs.length - 1].x && c.legs[c.legs.length - 1].x.est) c.estimated = true;
  // 新橋・川崎からは乗り換え1回まで（夏目さん 2026-11-05）。東京・品川の最速・最安は2回まで、成田空港は従来どおり
  // （「東京メトロ経由を含める＝はい」で出す東京メトロ経由だけは、わざわざ選んだものなので2回でも出す）
  // 子豚ダッシュ（opts.allow2）は「上野・北千住で乗り換えるJRだけの道」を出したいので乗り換え2回まで
  const pool = ["shimbashi", "kawasaki"].includes(origin) ? out.filter(c => transferCount(c) <= (opts.allow2 ? 2 : 1) || c.kind === "metro") : out;
  return pickTop(pool, limit * 2);
}
// =====================================================================
// 子豚ダッシュ（亀有⇄新橋。夏目さん 2026-11-14）
// 新橋⇄亀有の定期券はJRだけ（北千住・上野・日暮里で乗り換える道）。西日暮里で千代田線に乗り換える道は東京メトロの運賃がかかるが、
// JRだけの道より10分以上早いときはお金を払ってでも乗る。
// opts: { jr: JRだけの道, nishi: 西日暮里で千代田線, bus: 都営浅草線→青砥→バス, metro: 東京メトロ（銀座線・浅草線・日比谷線） }
//   jr・nishi は初期値「はい」、bus・metro は初期値「いいえ」。
//   jr と nishi が両方「はい」のときは、西日暮里の道は「JRだけの道でいちばん早く着くもの」より10分以上早いものだけ出す。
// 各候補に group（jr / nishi / metro / bus）と、西日暮里なら faster（JRだけより何分早いか）を付ける。
// JRだけの道は乗り換え2回まで（上野・北千住）。松戸折り返しは定期の外なので出さない。
// =====================================================================
export const KOBUTA_PAY_MIN = 10;
// 乗った乗り物の数−1（画面の「乗り換えN回」と同じ数え方。綾瀬の向かいのホームも1回。歩きは数えない）
export const rideCount = c => c.legs.filter(l => !l.walk).length - 1;
// 子豚ダッシュの「乗り換えは2分以上」（夏目さん 2026-11-17）：歩き以外の乗り換えを全部 minMin 分以上で計算する
// （北千住・松戸のダッシュ1分、綾瀬の向かいのホーム0分も minMin 分にする。歩きの分数はそのまま）
export function withMinTransfer(data, minMin) {
  const t = data.transfers || {};
  return { ...data, transfers: { ...t, transfers: (t.transfers || []).map(x => x.walk ? x : { ...x, minutes: Math.max(x.minutes, minMin) }) } };
}
// 「乗り換えは2分以上」のデータは、もとの data ごとに1回だけ作る（作り直すたびに、覚えた経路の作り方が使えなくなるため）
const MIN2_CACHE = new WeakMap();
const min2Data = data => { let d = MIN2_CACHE.get(data); if (!d) MIN2_CACHE.set(data, d = withMinTransfer(data, 2)); return d; };
export function routeGroup(c) {
  if (c.kind === "metro" || c.kind === "bus") return c.kind;
  return c.legs.some(l => l.from === "西日暮里" || l.to === "西日暮里") ? "nishi" : "jr";
}
export function kobutaCandidates(data, dir, depMin, limit = 6, opts = {}) {
  const jrOn = opts.jr !== false, nishiOn = opts.nishi === true; // 指定が無ければ JR線のみ（画面の初期値と同じ）
  // 道の種類ごとに別々に計算してから混ぜる（まとめて計算すると早い道だけで埋まり、JRだけの道が出てこないことがあるため）
  const d = opts.min2 ? min2Data(data) : data;   // 「乗り換えは2分以上」＝はい
  const calc = o => dir === "iki" ? shimbashiCandidates(d, depMin, 20, o) : kameariCandidates(d, "shimbashi", depMin, opts.one ? 16 : 8, o).filter(c => !c.extra);   // 1回に限るときは松戸折り返しなどを除くと減るので多めに探す
  const o = { bus: !!opts.bus, metro: !!opts.metro };
  const pool = [];
  // JRだけの道は上野・北千住で乗り換えるので乗り換え2回まで。松戸折り返しは定期の外（乗り越し）なので出さない
  // 「乗り換え1回に限る？」＝はいのときは、はじめから乗り換え1回の道を探す（2回の道で候補が埋まって何も出えへん、を防ぐ）
  if (jrOn) pool.push(...calc({ noNishi: true, allow2: !opts.one }).filter(c => !c.legs.some(l => l.to === "松戸")));
  if (nishiOn) pool.push(...calc({ noJr: true }));
  if (o.bus || o.metro) pool.push(...calc({ ...o, noJr: true, noNishi: true }));
  let res = pool.map(c => {
    const group = routeGroup(c);
    return { ...c, group };
  }).filter(c => (c.group === "jr" && jrOn) || (c.group === "nishi" && nishiOn) || (c.group === "metro" && o.metro) || (c.group === "bus" && o.bus));
  // 「乗り換え1回に限る？」＝はい：画面の「乗り換えN回」が1回以下の道だけ（夏目さん 2026-11-17）。10分の比べっこより先にしぼる
  if (opts.one) res = res.filter(c => rideCount(c) <= 1);
  if (jrOn && nishiOn) {
    const bestJr = Math.min(...res.filter(c => c.group === "jr").map(c => c.arr));
    if (isFinite(bestJr)) res = res.filter(c => c.group !== "nishi" || c.arr <= bestJr - KOBUTA_PAY_MIN).map(c => c.group === "nishi" ? { ...c, faster: bestJr - c.arr } : c);
  }
  return pickTop(res, limit);
}

// =====================================================================
// ゴールデンパターン・プラチナパターン（子豚ダッシュ。夏目さん 2026-12-09。最初の名前は黄金・スーパープラチナ、同じ日の16時半に今の名前に）
//   ゴールデン：北千住の乗り換えだけで行ける・帰れる道で、乗り換えに使える時間が2〜5分のもの
//     行き＝亀有→北千住は千代田線直通の各駅停車（綾瀬で乗り換えへん）、北千住→新橋は常磐線の上野東京ライン直通
//     帰り＝新橋→北千住は常磐線の上野東京ライン直通、北千住→亀有は千代田線（亀有に止まる我孫子・取手・柏・松戸行き）
//   プラチナ：ゴールデンのうち、空いてる電車に乗れるもの
//     行き＝北千住から乗る常磐線が取手始発か成田始発、帰り＝新橋から乗る常磐線が成田行き（成田線に入る）か取手行き
//   （プラチナはゴールデンの条件も満たすもの、と読んだ。2026-12-09）
//   コードの中の名前は前のまま（gold＝ゴールデン、platinum＝プラチナ）
// =====================================================================
export const GOLD_GAP = [2, 5];
const EMPTY_ORIGIN = ["取手", "成田"], EMPTY_DEST = ["成田", "取手"];
// 1つの候補がゴールデンか、プラチナか（どちらでもなければ null）
export function kobutaMedal(c, dir) {
  const L = ((c && c.legs) || []).filter(l => !l.walk);
  if (L.length !== 2) return null;
  const [a, b] = L;
  const ends = dir === "iki" ? ["亀有", "北千住", "新橋"] : ["新橋", "北千住", "亀有"];
  if (a.from !== ends[0] || a.to !== ends[1] || b.from !== ends[1] || b.to !== ends[2]) return null;
  const gap = b.dep - a.arr;
  if (gap < GOLD_GAP[0] || gap > GOLD_GAP[1]) return null;
  const joban = dir === "iki" ? b.x : a.x;   // 常磐線（上野東京ライン直通）の電車
  const empty = dir === "iki" ? EMPTY_ORIGIN.includes(joban && joban.origin) : EMPTY_DEST.includes(joban && joban.dest);
  return empty ? "platinum" : "gold";
}
// fromMin 以降に出るゴールデン・プラチナの道を、出る順に（各候補に medal）。行きは亀有発、帰りは新橋発
export function kobutaGolden(data, dir, fromMin, limit = 40) {
  const tr = data.transfers;
  const out = [];
  if (dir === "iki") {
    const direct = jrLegs(data.jrRapidUp, "北千住", "新橋");
    const line2 = x => "常磐線 " + x.type + "（上野東京ライン直通・" + x.dest + "行き）";
    for (const t of kameariUp(data)) {
      if (t.ka < fromMin || t.kitasenju === null) continue;
      const leg1 = { x: { dep: t.ka, arr: t.kitasenju, pl: t.pl, plNote: t.plNote, dest: t.dest }, line: "常磐線各駅停車（千代田線直通）", from: "亀有", to: "北千住" };
      const ok = direct.filter(y => y.dep - t.kitasenju >= GOLD_GAP[0] && y.dep - t.kitasenju <= GOLD_GAP[1]);
      // 2〜5分のうち、いちばん早い電車（ゴールデン）と、空いてる電車（プラチナ。あれば）
      const picks = [ok[0], ok.find(y => EMPTY_ORIGIN.includes(y.origin))].filter((y, i, a) => y && a.indexOf(y) === i);
      for (const y of picks) {
        const c = finish(t.ka, [leg1, { x: y, list: direct, tmin: transferMin(tr, "kitasenju-chiyoda-to-jr"), line: line2, from: "北千住", to: "新橋" }], { via: "北千住で常磐線快速（上野東京ライン直通）", kind: "jr", group: "jr" });
        if (c && (c.medal = kobutaMedal(c, "iki"))) out.push(c);
      }
      if (out.length >= limit) break;
    }
  } else {
    const rapid = jrLegs(data.jrRapidDown, "新橋", "北千住").filter(notLtdExp);
    const chiyoda = jrLegs(data.jrDown, "北千住", "亀有");
    for (const y of rapid) {
      if (y.dep < fromMin) continue;
      const z = chiyoda.find(z => z.dep - y.arr >= GOLD_GAP[0] && z.dep - y.arr <= GOLD_GAP[1]);
      if (!z) continue;
      const c = finish(y.dep, [{ x: y, line: x => "常磐線 " + x.type + "（" + x.dest + "行き）", from: "新橋", to: "北千住" },
        { x: z, list: chiyoda, tmin: transferMin(tr, "kitasenju-jr-to-chiyoda"), line: x => "千代田線（" + x.dest + "行き）", from: "北千住", to: "亀有" }],
        { via: "常磐線（上野東京ライン直通） → 北千住で千代田線", kind: "jr", group: "jr" });
      if (c && (c.medal = kobutaMedal(c, "back"))) out.push(c);
      if (out.length >= limit) break;
    }
  }
  return out.sort((a, b) => a.dep - b.dep || a.arr - b.arr);
}

// =====================================================================
// 着く時刻が同じ行き方を1枚のカードにまとめる（夏目さん 2026-12-09 19:15：
//   「着くのは全部同じ時間なのに、出る時刻が遅い順にカードが何枚も並ぶ。もっと表示の仕方があるはず」）
//  1) 選ぶ理由が無い行き方は出さない（o.prune。子豚ダッシュだけ）：同じ区分（定期券で乗れる／運賃がかかる など）の中に、
//     同じ時刻かもっと遅く出て、もっと早く着き、乗り換えも多くない行き方がほかにあるもの。
//     o.over(区分Y, 区分X) が true の組（子豚ダッシュ：定期券で乗れる道 Y と、運賃がかかる道 X）では、着く時刻が同じでも X を出さない
//  2) 着く時刻が同じ行き方（同じ区分）は1つにまとめる。カードの見出しにするのは、ゴールデン・プラチナがあればそれ、無ければいちばん遅く出るもの
//  3) まとめた残り（same）に出すのは、見出しやほかの残りとくらべて「遅く出られる」「乗り換えが少ない」「乗り換えに使える時間が長い」の
//     どれかが当てはまるものだけ。多くても maxSame（3つ）。出る時刻の早い順
// 返すもの：見出しの候補に same（ほかの乗り方の一覧）を付けたものを、早く着く順に limit 個
// =====================================================================
// ゆっくり乗り換えられるか：1＝どの乗り換えにも4分以上使える（歩きのあとの乗り物は、歩いたあとに3分以上残る）。0＝そうでない。
// 綾瀬の向かいのホーム（待つだけ）は数えない。「乗り換えは2分以上」のスイッチには左右されへん（使える時間そのもので決める）。
// 1分や2分しか違わない乗り方を「ほかの乗り方」として何個も並べへんための目安
export const COMFORT_GAP = 4, COMFORT_AFTER_WALK = 3;
export function comfortLevel(c) {
  for (const l of c.legs) {
    if (l.walk || l.gap === undefined || l.noMiss) continue;
    if (l.gap < (l.afterWalk ? COMFORT_AFTER_WALK : COMFORT_GAP)) return 0;
  }
  return 1;
}
export function groupSameArrival(list, limit = 6, o = {}) {
  const classOf = o.classOf || (c => c.kind || "");
  const medalOf = o.medalOf || (() => null);
  const maxSame = o.maxSame === undefined ? 3 : o.maxSame;
  const over = o.over || (() => false);
  const info = new Map();   // 候補 → { cls, rides, comfort, rank }（何度もくらべるので先に計算しておく）
  const I = c => info.get(c);
  // 同じ区分・同じ発・同じ着は1つに（乗り換えの少ないほう、区間の少ないほう）
  const uniq = new Map();
  for (const c of list) {
    const cls = classOf(c), rides = rideCount(c);
    info.set(c, { cls, rides, comfort: 0, rank: 0 });
    const k = cls + "|" + c.dep + "|" + c.arr;
    const u = uniq.get(k);
    if (!u || rides < I(u).rides || (rides === I(u).rides && c.legs.length < u.legs.length)) uniq.set(k, c);
  }
  let pool = [...uniq.values()];
  // 1) 選ぶ理由が無い行き方を除く
  if (o.prune) pool = pool.filter(x => !pool.some(y => y !== x && y.dep >= x.dep && I(y).rides <= I(x).rides
    && (I(y).cls === I(x).cls ? y.arr < x.arr : (y.arr <= x.arr && over(I(y).cls, I(x).cls)))));
  // 2) 着く時刻と区分ごとにまとめる
  const groups = new Map();
  for (const c of pool) {
    I(c).comfort = comfortLevel(c);
    I(c).rank = { platinum: 2, gold: 1 }[medalOf(c)] || 0;
    const k = c.arr + "|" + I(c).cls;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const out = [];
  for (const g of groups.values()) {
    g.sort((a, b) => I(b).rank - I(a).rank || b.dep - a.dep || I(a).rides - I(b).rides || a.legs.length - b.legs.length);
    const head = g[0];
    // 3) 残りは、ほかのどれとくらべても「悪いところばかり」ではないものだけ
    //    （y が x より遅く出て、乗り換えが多くなく、余裕も少なくないなら、x を出す理由が無い）
    const rest = g.slice(1).filter(x => !g.some(y => y !== x && y.dep > x.dep && I(y).rides <= I(x).rides && I(y).comfort >= I(x).comfort));
    rest.sort((a, b) => b.dep - a.dep);
    out.push({ ...head, same: rest.slice(0, maxSame).sort((a, b) => a.dep - b.dep) });
  }
  out.sort((a, b) => a.arr - b.arr || b.dep - a.dep);
  return out.slice(0, limit);
}
// depMin から先の候補を、出る時刻の早い順に1歩ずつたどって集める道具（亀有へ帰る）。step() を呼ぶたびに1歩進む。
// all＝ここまでに集めた候補、horizon＝「これより前に着く候補は、もう増えない」と言える時刻
// （次にたどる出発時刻 ＋ ここまでに見たいちばん短い所要時間 − 5分。5分は、もっと速い電車がこの先にあるかもしれない分のゆとり）、
// done＝もう進めない（この先の電車が無い＝horizon は Infinity、または歩数の上限）
function kameariStepper(data, origin, depMin, opts, maxIter = 200) {
  const it = { all: [], horizon: -Infinity, done: false };
  const seen = new Set();
  let dm = depMin, minDur = Infinity, i = 0;
  it.step = () => {
    if (it.done) return;
    const res = kameariOnce(data, origin, dm, 8, opts);
    if (!res.length) { it.done = true; it.horizon = Infinity; return; }
    let minDep = Infinity;
    for (const c of res) {
      minDep = Math.min(minDep, c.dep);
      minDur = Math.min(minDur, c.arr - c.dep);
      const key = c.dep + "@" + c.arr + "@" + c.via;
      if (!seen.has(key)) { seen.add(key); it.all.push(c); }
    }
    dm = minDep + 1;
    it.horizon = dm + minDur - 5;
    if (++i >= maxIter) it.done = true;
  };
  return it;
}
// 子豚ダッシュ（行き・帰り）の画面に出す候補：着く時刻が同じ行き方を1つにまとめ、選ぶ理由が無い行き方を除いたもの。
// スイッチの意味は kobutaCandidates と同じ。各候補に group、same（同じ時刻に着く、ほかの乗り方）
export function kobutaGroups(data, dir, depMin, limit = 6, opts = {}) {
  const jrOn = opts.jr !== false, nishiOn = opts.nishi === true;
  const d = opts.min2 ? min2Data(data) : data;
  const o = { bus: !!opts.bus, metro: !!opts.metro };
  // 定期券で乗れる道（jr）より良いところが無い「運賃がかかる道」（西日暮里・東京メトロ・バス）は出さない
  const G = { classOf: c => c.group, medalOf: c => kobutaMedal(c, dir), prune: true, over: (y, x) => y === "jr" && x !== "jr" };
  const tag = c => ({ ...c, group: routeGroup(c) });
  // 道の種類ごとに別々に集める（kobutaCandidates と同じ分け方）。keep＝その種類として出してよい候補
  const kinds = [];
  if (jrOn) kinds.push({ o: { noNishi: true, allow2: !opts.one }, keep: c => c.group === "jr" && !c.legs.some(l => l.to === "松戸") });
  if (nishiOn) kinds.push({ o: { noJr: true }, keep: c => c.group === "nishi" });
  if (o.bus || o.metro) kinds.push({ o: { ...o, noJr: true, noNishi: true, busAll: true }, keep: c => (c.group === "metro" && o.metro) || (c.group === "bus" && o.bus) });
  if (!kinds.length) return [];
  // 種類ごとに、出る時刻の早い順に少しずつ集める（list＝集めた候補、horizon＝これより前に着く候補はもう増えない、done＝もう進めない）
  const steppers = kinds.map(k => {
    const keep = c => k.keep(c) && (!opts.one || rideCount(c) <= 1);
    const st = { list: [], horizon: -Infinity, done: false };
    if (dir === "iki") {
      const sizes = [12, 24, 48, 96];   // 亀有を出る電車を何本ぶん調べるか（足りなければ倍にする）
      let i = 0;
      st.step = () => {
        const r = shimbashiAll(d, depMin, sizes[i], k.o);
        st.list = r.out.map(tag).filter(keep);
        st.horizon = r.nextDep === Infinity ? Infinity : r.nextDep + (r.out.length ? Math.min(...r.out.map(c => c.arr - c.dep)) : 0) - 5;
        if (++i >= sizes.length || r.nextDep === Infinity) st.done = true;
      };
    } else {
      const it = kameariStepper(d, "shimbashi", depMin, k.o);
      st.step = () => { it.step(); st.list = it.all.map(tag).filter(keep); st.horizon = it.horizon; st.done = it.done; };
    }
    return st;
  });
  // H より前に着く候補を混ぜる。西日暮里の道は「JRだけの道でいちばん早く着くもの」より10分以上早いときだけ（kobutaCandidates と同じ）
  const combine = (H, checking) => {
    let res = steppers.flatMap(st => st.list).filter(c => c.arr < H);
    if (jrOn && nishiOn) {
      const bestJr = Math.min(...res.filter(c => c.group === "jr").map(c => c.arr));
      if (isFinite(bestJr)) res = res.filter(c => c.group !== "nishi" || c.arr <= bestJr - KOBUTA_PAY_MIN).map(c => c.group === "nishi" ? { ...c, faster: bestJr - c.arr } : c);
      else if (checking) return [];   // JRだけの道がまだ1つも無いうちは、西日暮里の道を出してよいか決められへん
    }
    return res;
  };
  // どの種類も「H より前に着く候補はもう増えない」と言える H を少しずつ進め、H より前だけで limit 個のまとまりができたら止める
  // （opts.spanMin＝テスト用。まとまりの数を見ずに、depMin から spanMin 分先まで全部たどる）
  for (let guard = 0; guard < 800; guard++) {
    const lowest = steppers.reduce((a, b) => (b.horizon < a.horizon ? b : a));
    const H = lowest.horizon;
    if (opts.spanMin ? H >= depMin + opts.spanMin : groupSameArrival(combine(H, true), Infinity, G).length >= limit) break;
    if (lowest.done) break;
    lowest.step();
  }
  const res = combine(Infinity, false);
  if (opts.raw) return res;   // テスト用：まとめる前の候補
  return groupSameArrival(res, limit, G);
}
// 亀有へ帰る（新橋・川崎・成田空港）と、帰り 品川・東京から（最速・最安・東京の座って帰る）の画面に出す候補：
// 着く時刻が同じ行き方（JR経由どうし、バス経由どうし）を1つにまとめる。選ぶ理由が無い行き方を除くのは子豚ダッシュだけ
// （ここでは、松戸で折り返す道など、遅く着いても出しておきたい道があるので除かない）
export function kameariGroups(data, origin, depMin, limit = 6, opts = {}) {
  const G = { classOf: c => c.kind || "" };
  const it = kameariStepper(data, origin, depMin, opts);
  // まとめたものが limit 個より2つ多くできるまで集める（川崎・成田で、JR経由かバス経由を入れ替えて出すときの分）
  while (!it.done && groupSameArrival(it.all.filter(c => c.arr < it.horizon), Infinity, G).length < limit + 2) it.step();
  const groups = groupSameArrival(it.all, Infinity, G);
  const res = groups.slice(0, limit);
  // 川崎・成田は「JR経由」と「バス経由」の両方を必ず1つは見せる（数は limit のまま。最後の1つと入れ替える）
  for (const kind of (["kawasaki", "narita1", "narita2"].includes(origin) ? ["jr", "bus"] : [])) {
    if (res.some(c => c.kind === kind)) continue;
    const best = groups.find(c => c.kind === kind);
    if (best) { if (res.length >= limit) res.pop(); res.push({ ...best, extra: true }); }
  }
  return res;
}

// 亀有へ帰る：1回の計算は「出発時刻のあと最初の電車」で経路ごとに1つずつしか出ないので、
// いちばん早い出発の1分あとから計算し直すのを繰り返して候補を集め、早く着く順に limit 個にする（夏目さん 2026-11-05：各6つ）
export function kameariCandidates(data, origin, depMin, limit = 3, opts = {}) {
  const all = [], seen = new Set();
  let dm = depMin;
  for (let i = 0; i < limit * 3 && all.length < limit * 4; i++) {
    const res = kameariOnce(data, origin, dm, limit, opts);
    if (!res.length) break;
    let minDep = Infinity;
    for (const c of res) {
      minDep = Math.min(minDep, c.dep);
      const key = c.dep + "@" + c.arr + "@" + c.via;
      if (!seen.has(key)) { seen.add(key); all.push(c); }
    }
    if (!isFinite(minDep)) break;
    dm = minDep + 1;
  }
  const res = pickTop(all, limit);
  // 川崎・成田は「JR経由」と「バス経由」の両方を必ず1つは見せる
  for (const kind of (["kawasaki", "narita1", "narita2"].includes(origin) ? ["jr", "bus"] : [])) {
    if (!res.some(c => c.kind === kind)) {
      const best = pickTop(all.filter(c => c.kind === kind), 1)[0];
      if (best) { if (res.length >= limit) res.pop(); res.push({ ...best, extra: true }); }   // 数は limit のまま（最後の1つと入れ替える）
    }
  }
  return res;
}
