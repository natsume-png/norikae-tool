// 亀有の達人 ― 答え合わせテスト。 npm test で動く。
// 1つでも落ちたら公開版は入れ替えへん（.github/workflows/pages.yml がそうなっている）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { toMin, fmt, dayKind, DEST, ikiCandidates, kaeriCandidates, isTime, runsNormally } from "../engine.js";

const load = f => JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8"));
const KINDS = { wd: "weekday", hd: "holiday" };
const D = {};
for (const [kind, k] of Object.entries(KINDS)) {
  D[kind] = {
    jrUp: load(`jr-joban-local-up-${k}.json`),
    jrDown: load(`jr-joban-local-down-${k}.json`),
    shinagawa: load(`jr-shinagawa-joban-${k}.json`),
    ayase: load(`ekitan-metro-chiyoda-ayase-${k}.json`),
    transfers: load("transfers.json"),
  };
}
const holidays = load("holidays.json");
const v1 = JSON.parse(readFileSync(new URL("./fixtures/data-v1.json", import.meta.url), "utf8"));
const HIBIYA = DEST.findIndex(d => d[0] === "日比谷");

// ---- 1. 答え合わせ（2026年10月版で正しいと確認済みの5件。版が変わったら新しい時刻表で確かめ直す）----
const kaeriAt = (data, dep) => kaeriCandidates(data, toMin(dep), 30).find(c => fmt(c.shinagawaDep) === dep);   // 着く順に並ぶので、品川発で探す
const ikiAt = (data, dep, dest) => ikiCandidates(data, toMin(dep), dest, 60).find(c => fmt(c.kameariDep) === dep);
test("帰り 平日 品川15:35（普通）→北千住16:02着→16:06発 我孫子行き→亀有16:13、②松戸16:11着→16:19発→亀有16:25", () => {
  const c = kaeriAt(D.wd, "15:35");
  assert.equal(fmt(c.shinagawaDep), "15:35");
  assert.equal(c.typeName, "普通");
  assert.equal(fmt(c.kitasenjuArr), "16:02");
  assert.equal(fmt(c.chiyodaDep), "16:06");
  assert.equal(c.chiyodaDest, "我孫子行き");
  assert.equal(fmt(c.kameari1), "16:13");
  assert.equal(fmt(c.matsudoArr), "16:11");
  assert.equal(fmt(c.matsudoDep), "16:19");
  assert.equal(fmt(c.kameari2), "16:25");
});
test("帰り 平日 品川15:55（特別快速）→②松戸16:27着→16:28発→亀有16:34（ギリギリ）", () => {
  const c = kaeriAt(D.wd, "15:55");
  assert.equal(fmt(c.shinagawaDep), "15:55");
  assert.equal(c.typeName, "特別快速");
  assert.equal(fmt(c.matsudoArr), "16:27");
  assert.equal(fmt(c.matsudoDep), "16:28");
  assert.equal(fmt(c.kameari2), "16:34");
  assert.equal(c.tight2, true);
  assert.ok(c.missed2 && fmt(c.missed2.dep) === "16:38" && fmt(c.missed2.arr) === "16:44", JSON.stringify(c.missed2));
});
test("乗り換えは北千住・松戸が1分以上、ほかは2分以上。5分以内なら「間に合わなかったら次」が付く", () => {
  for (const kind of ["wd", "hd"]) {
    for (const c of kaeriCandidates(D[kind], 0, 9999)) {
      if (c.kameari1 !== null) { assert.ok(c.transfer1 >= 1, `${kind} ${fmt(c.shinagawaDep)} ①${c.transfer1}分`); if (c.transfer1 <= 5) assert.ok(c.missed1 === null || c.missed1.dep > c.chiyodaDep); }
      if (c.kameari2 !== null) { assert.ok(c.transfer2 >= 1, `${kind} ${fmt(c.shinagawaDep)} ②${c.transfer2}分`); if (c.transfer2 <= 5) assert.ok(c.missed2 === null || c.missed2.dep > c.matsudoDep); }
    }
  }
  // 品川15:35: 北千住16:02着→16:06発（4分）→ 間に合わなかったら次は 16:16発→亀有16:23
  const c = kaeriCandidates(D.wd, toMin("15:35"), 1)[0];
  assert.equal(c.transfer1, 4);
  assert.ok(c.missed1 && fmt(c.missed1.dep) === "16:16" && fmt(c.missed1.arr) === "16:23", JSON.stringify(c.missed1));
});
test("行き 平日 亀有8:49発→綾瀬8:56発（綾瀬始発・向ヶ丘遊園行き）", () => {
  const c = ikiAt(D.wd, "8:49", HIBIYA);
  assert.equal(fmt(c.kameariDep), "8:49");
  assert.equal(fmt(c.ayaseDep), "8:56");
  assert.equal(c.origin, "綾瀬始発");
  assert.equal(c.dest, "向ヶ丘遊園");
});
test("行き 平日 亀有12:14発→綾瀬12:23発（北綾瀬始発・代々木上原行き）", () => {
  const c = ikiAt(D.wd, "12:14", HIBIYA);
  assert.equal(fmt(c.kameariDep), "12:14");
  assert.equal(fmt(c.ayaseDep), "12:23");
  assert.equal(c.origin, "北綾瀬始発");
  assert.equal(c.dest, "代々木上原");
});
test("行き 土休日 亀有7:49発→綾瀬8:09発（綾瀬始発）", () => {
  const c = ikiAt(D.hd, "7:49", HIBIYA);
  assert.equal(fmt(c.kameariDep), "7:49");
  assert.equal(fmt(c.ayaseDep), "8:09");
  assert.equal(c.origin, "綾瀬始発");
});
test("平日19:16〜21:02の亀有発は綾瀬で乗れる始発がなく、次は21:11", () => {
  const rows = ikiCandidates(D.wd, toMin("19:16"), HIBIYA, 999).filter(c => c.kameariDep <= toMin("21:02"));
  assert.ok(rows.length >= 20, "この時間帯の亀有発が少なすぎる: " + rows.length);
  for (const c of rows) assert.equal(fmt(c.ayaseDep), "21:11", fmt(c.kameariDep) + " 発の綾瀬始発");
});

// ---- 2. 時刻が駅の順に増えていくか ----
test("行き：早く着く順に並び、綾瀬着は亀有発+3〜4分、綾瀬発（始発）は綾瀬着以降", () => {
  for (const kind of ["wd", "hd"]) {
    let prev = -1;
    for (const c of ikiCandidates(D[kind], 0, 0, 9999)) {
      const s = fmt(c.kameariDep);
      if (c.destArr !== null) { assert.ok(c.destArr >= prev, `${kind} ${s} が着く順やない`); prev = c.destArr; }
      assert.ok(c.ayaseArr - c.kameariDep >= 3 && c.ayaseArr - c.kameariDep <= 4, `${kind} ${s} 綾瀬着 ${fmt(c.ayaseArr)}`);
      if (c.ayaseDep !== null) assert.ok(c.ayaseDep >= c.ayaseArr, `${kind} ${s} 綾瀬発 ${fmt(c.ayaseDep)} が着より前`);
    }
  }
  // 限られた数なら「亀有を出る時刻」以降の電車だけ、早く着く順（同じ着なら遅く出るほうが先）
  const rows = ikiCandidates(D.wd, toMin("8:49"), HIBIYA, 6);
  assert.equal(rows.length, 6);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].destArr > rows[i - 1].destArr || (rows[i].destArr === rows[i - 1].destArr && rows[i].kameariDep > rows[i - 1].kameariDep), "行きの順番が変");
});
test("帰り：早く着く順に並び、品川発<北千住着<=千代田線発<亀有①、北千住着<松戸着<=松戸発<亀有②、乗り換えは1分以上", () => {
  for (const kind of ["wd", "hd"]) {
    let prev = -1, n = 0;
    for (const c of kaeriCandidates(D[kind], 0, 9999)) {
      const s = fmt(c.shinagawaDep);
      n++;
      const best = Math.min(...[c.kameari1, c.kameari2].filter(x => x !== null));
      if (isFinite(best)) { assert.ok(best >= prev, `${kind} ${s} が着く順やない`); prev = best; }
      assert.ok(c.shinagawaDep < c.kitasenjuArr, `${kind} ${s} 北千住着`);
      assert.ok(c.kitasenjuArr < c.matsudoArr, `${kind} ${s} 松戸着`);
      if (c.kameari1 !== null) {
        assert.ok(c.kitasenjuArr < c.chiyodaDep && c.chiyodaDep < c.kameari1, `${kind} ${s} ①`);
        assert.ok(c.transfer1 >= 1, `${kind} ${s} ①乗り換え`);
      }
      if (c.kameari2 !== null) {
        assert.ok(c.matsudoArr < c.matsudoDep && c.matsudoDep < c.kameari2, `${kind} ${s} ②`);
        assert.ok(c.transfer2 >= 1, `${kind} ${s} ②乗り換え`);
      }
    }
    assert.ok(n >= 40, `${kind} の品川始発（普通・快速・特快）が少なすぎる: ${n}`);
  }
});
test("JRの表：同じ電車の時刻が駅の順に増えていく", () => {
  for (const kind of ["wd", "hd"]) {
    for (const [name, d] of [["上り", D[kind].jrUp], ["下り", D[kind].jrDown]]) {
      for (const t of d.trains) {
        let prev = -1;
        for (const st of d.stations) {
          const v = t.times[st] ?? t.times[st + "着"];
          if (!isTime(v)) continue;
          const m = toMin(v);
          assert.ok(m >= prev, `${kind} ${name} ${t.no} ${st} ${v} が前の駅より早い`);
          prev = m;
        }
      }
    }
    for (const t of D[kind].shinagawa.trains) {
      let prev = -1;
      for (const s of t.stops) for (const v of [s.arr, s.dep]) {
        if (!v) continue;
        assert.ok(toMin(v) >= prev, `${kind} 品川${t.shinagawaDep} ${s.station} ${v}`);
        prev = toMin(v);
      }
    }
  }
});

// ---- 3. 前の版（v1）と大きく食い違わないか ----
// 前の版は「北千住着＝発車時刻」「松戸着＝北千住発＋7〜9分の推定」で計算していた。今の版は公式の着時刻を使うので、
// 数分の違いは正しい方向の違い。ここで見るのは「列がずれた」「全然違う電車を拾った」のような大きな食い違いだけ。
function diffs(kind) {
  const rows = kaeriCandidates(D[kind], 0, 9999);
  const byDep = new Map(rows.map(c => [fmt(c.shinagawaDep), c]));
  const out = { missing: [], far: [], same: 0, changed: [] };
  for (const o of v1.ret[kind]) {
    const c = byDep.get(fmt(toMin(o[0])));
    if (!c) { out.missing.push(o[0]); continue; }
    const est = o[5].includes("推");   // 前の版で松戸着が推定だった行（快速）は、ずれが大きくてもよい
    const pairs = [["北千住着", c.kitasenjuArr, o[2], 4], ["千代田線発", c.chiyodaDep, o[3], 12], ["亀有①", c.kameari1, o[4], 12], ["松戸着", c.matsudoArr, o[5], est ? 8 : 4], ["松戸発", c.matsudoDep, o[6], est ? 14 : 12], ["亀有②", c.kameari2, o[7], est ? 14 : 12]];
    const bad = pairs.filter(([, a, b, tol]) => a === null || Math.abs(a - toMin(b)) > tol);
    const small = pairs.filter(([, a, b]) => a !== null && a !== toMin(b));
    const line = `${o[0]}: ${pairs.map(([n, a, b]) => n + " " + (a === null ? "—" : fmt(a)) + "(前:" + b.replace(/[^\d:]/g, "") + ")").join(" ")}`;
    if (bad.length) out.far.push(line);
    else if (small.length) { out.changed.push(line); out.same++; }
    else out.same++;
  }
  return out;
}
test("帰り：前の版と品川始発の本数が同じで、北千住着・松戸着は4分以内、亀有着は12分以内の違い", () => {
  for (const kind of ["wd", "hd"]) {
    const d = diffs(kind);
    const total = v1.ret[kind].length;
    console.log(`  ${kind}: 前の版 ${total} 行のうち、同じか小さな違い ${d.same}、品川発が無い ${d.missing.length} ${JSON.stringify(d.missing)}、大きな違い ${d.far.length} ${JSON.stringify(d.far)}`);
    console.log(`  ${kind}: 小さな違い（着時刻が正確になった分）: ${d.changed.length} 行\n    ${d.changed.join("\n    ")}`);
    assert.ok(d.missing.length <= 2, `${kind}: 前の版にあった品川発が無い: ${d.missing}`);
    assert.equal(d.far.length, 0, `${kind}: 大きな違い ${d.far.join(" / ")}`);
  }
});
test("行き 平日：前の版の各行（亀有発→綾瀬の始発）と9割以上一致", () => {
  let same = 0, bad = [];
  for (const [ka, ay] of v1.iki.wd) {
    const c = ikiAt(D.wd, fmt(toMin(ka)), HIBIYA);
    if (c && c.ayaseDep !== null && fmt(c.ayaseDep) === fmt(toMin(ay))) same++;
    else bad.push(`${ka}→${ay} が ${c ? fmt(c.kameariDep) + "→" + (c.ayaseDep === null ? "なし" : fmt(c.ayaseDep)) : "無"}`);
  }
  console.log(`  wd 行き: 一致 ${same}/${v1.iki.wd.length}、違い ${JSON.stringify(bad)}`);
  assert.ok(same >= v1.iki.wd.length * 0.9, "前の版と合う行が少なすぎる");
});

// ---- 4. データの出典・取り込み日・版が書いてあるか ----
test("data/ の各ファイルに meta（出典URL・取り込んだ日・版）がある", () => {
  const files = readdirSync(new URL("../data/", import.meta.url)).filter(f => f.endsWith(".json"));
  assert.ok(files.length >= 10);
  for (const f of files) {
    const d = load(f);
    assert.ok(d.meta && d.meta.imported, f + ": imported");
    assert.ok(Array.isArray(d.meta.sources) && d.meta.sources.length, f + ": sources");
    for (const s of d.meta.sources) assert.ok(s.name && "url" in s && s.version, f + ": source " + JSON.stringify(s));
  }
});

// ---- 5. 平日／土休日の判定など ----
test("曜日・祝日・年末年始の判定", () => {
  assert.equal(dayKind(new Date(2026, 10, 4, 12), holidays), "wd"); // 2026-11-04 水
  assert.equal(dayKind(new Date(2026, 10, 7, 12), holidays), "hd"); // 土
  assert.equal(dayKind(new Date(2026, 10, 23, 12), holidays), "hd"); // 勤労感謝の日
  assert.equal(dayKind(new Date(2026, 11, 31, 12), holidays), "hd"); // 12/31
  assert.equal(dayKind(new Date(2026, 10, 9, 2), holidays), "hd"); // 月曜の深夜2時は日曜のダイヤ
  assert.equal(DEST.length, 18);
  assert.equal(runsNormally("平日"), true);
  assert.equal(runsNormally("１２月２９～３１日運転"), false);
});

// ---- 6. 新橋・青砥経由 ----
import { shimbashiCandidates, aotoCandidates, aotoLead, AOTO_QUEUE } from "../engine.js";
import { existsSync } from "node:fs";
const loadOpt = f => existsSync(new URL("../data/" + f, import.meta.url)) ? load(f) : null;
const transfers = load("transfers.json"), bus = load("bus-shuttle-seven.json"), busKeisei = load("bus-keiseibus-kameari.json");
function fullData(k) {
  return {
    ...D[k === "weekday" ? "wd" : "hd"], transfers, bus, busKeisei, dayKind: k,
    jrRapidUp: load(`jr-joban-rapid-up-${k}.json`), yamanote: load(`jr-yamanote-outer-${k}.json`), keihin: load(`jr-keihintohoku-south-${k}.json`),
    kitasenjuUp: loadOpt(`ekitan-metro-chiyoda-kitasenju-up-${k}.json`), hibiyaKitasenju: loadOpt(`ekitan-metro-hibiya-kitasenju-${k}.json`),
    hibiyaGinza: loadOpt(`ekitan-metro-hibiya-ginza-${k}.json`), hibiyaHigashiginza: loadOpt(`ekitan-metro-hibiya-higashiginza-${k}.json`),
    ginzaGinza: loadOpt(`ekitan-metro-ginza-ginza-shibuya-${k}.json`), ginzaShimbashiShibuya: loadOpt(`ekitan-metro-ginza-shimbashi-shibuya-${k}.json`),
    ginzaTameike: loadOpt(`ekitan-metro-ginza-tameike-asakusa-${k}.json`), ginzaShimbashiAsakusa: loadOpt(`ekitan-metro-ginza-shimbashi-asakusa-${k}.json`),
    asakusaHigashiginza: loadOpt(`ekitan-toei-asakusa-higashiginza-nishimagome-${k}.json`), asakusaShimbashi: loadOpt(`ekitan-toei-asakusa-shimbashi-nishimagome-${k}.json`),
    keiseiAotoUp: loadOpt(`ekitan-keisei-oshiage-aoto-up-${k}.json`), keiseiAotoDown: loadOpt(`ekitan-keisei-main-aoto-down-${k}.json`),
    keikyuKawasaki: loadOpt(`ekitan-keikyu-kawasaki-down-${k}.json`), airportMain: loadOpt(`ekitan-keisei-main-airport2-down-${k}.json`), airportSA: loadOpt(`ekitan-keisei-sa-airport2-down-${k}.json`),
    // 青砥始発の電車が途中の駅に着く時刻（足したばかりの間は、まだ無いことがある）
    asakusaNihombashi: loadOpt(`ekitan-toei-asakusa-nihombashi-nishimagome-${k}.json`), keikyuShinagawaDown: loadOpt(`ekitan-keikyu-shinagawa-down-${k}.json`),
    // 横浜と終点の駅に着く時刻（夏目さん 2026-12-10 14:50。足したばかりの間は、まだ無いことがある）
    keikyuYokohamaDown: loadOpt(`ekitan-keikyu-yokohama-down-${k}.json`),
    kurihamaKitakurihamaDown: loadOpt(`ekitan-keikyu-kurihama-kitakurihama-down-${k}.json`), kurihamaMiurakaiganDown: loadOpt(`ekitan-keikyu-kurihama-miurakaigan-down-${k}.json`),
    keikyuEnds: loadOpt("keikyu-kurihama-ends.json"),
  };
}
test("新橋：各候補の時刻が順に増え、乗り換えの分数を守り、30〜70分で着く（平日・土休日）", () => {
  for (const k of ["weekday", "holiday"]) {
    const data = fullData(k);
    for (const t of ["6:30", "8:00", "9:30", "12:14", "15:00", "17:30", "20:00", "22:30"]) {
      const rows = shimbashiCandidates(data, toMin(t), 3);
      assert.ok(rows.length >= 1, `${k} ${t}: 候補なし`);
      let prevArr = -1;
      for (const c of rows) {
        assert.ok(c.arr >= prevArr, `${k} ${t}: 早い順やない`);
        prevArr = c.arr;
        let cur = c.legs[0].dep;
        for (const l of c.legs) {
          assert.ok(l.dep >= cur, `${k} ${t} ${c.via}: ${l.from} 発 ${fmt(l.dep)} が前より早い`);
          assert.ok(l.arr >= l.dep, `${k} ${t} ${c.via}: ${l.from}→${l.to} 着が発より早い`);
          cur = l.arr;
        }
        const total = c.arr - c.dep;
        assert.ok(total >= 25 && total <= 75, `${k} ${t} ${c.via}: 所要 ${total} 分は変`);
        for (let i = 1; i < c.legs.length; i++) {
          const l = c.legs[i];
          if (l.walk) continue;
          assert.equal(l.gap, l.dep - c.legs[i - 1].arr);
          if (!l.afterWalk) assert.ok(l.gap >= l.tmin && l.gap >= 1, `${k} ${t} ${c.via}: ${l.from} の乗り換え ${l.gap} 分 < ${l.tmin}`);
          if (!l.afterWalk && !["北千住", "松戸", "綾瀬"].includes(l.from)) assert.ok(l.gap >= 2, `${k} ${t} ${c.via}: ${l.from} は2分以上のはず`);
          if (l.gap <= 5 && l.ifMissed) assert.ok(l.ifMissed.dep > l.dep && l.ifMissed.arr >= c.arr, `${k} ${t} ${c.via}: 間に合わなかったときの次が変`);
        }
      }
    }
  }
});
// 山手線と京浜東北線は同じホームなので「先に来たほう」に乗る。間に合わなかったときの次も、両方の線のうち早いほう（夏目さん 2026-11-05）
const SAME_PLATFORM = ["日暮里", "上野", "西日暮里"];
function jrBoth(data, tables, a, b) {   // 2つの線の表から「a発→b」を1つの一覧に
  const out = [];
  for (const [name, table] of tables) for (const t of table.trains) {
    if (!runsNormally(t.days) || !isTime(t.times[a])) continue;
    const arr = t.times[b] || t.times[b + "着"];
    if (!isTime(arr)) continue;
    out.push({ name, dep: toMin(t.times[a]), arr: toMin(arr) });
  }
  return out.sort((x, y) => x.dep - y.dep || x.arr - y.arr);
}
test("新橋 行き：日暮里・上野・西日暮里では山手線と京浜東北線の先に来たほうに乗り、間に合わなかったときの次も両方の線から探す", () => {
  const data = fullData("weekday");
  const tables = [["山手線 外回り", data.yamanote], ["京浜東北線 南行", data.keihin]];
  let checked = 0, altOther = 0;
  for (const t of ["7:00", "8:00", "9:30", "12:14", "15:00", "17:30", "20:00"]) {
    const rows = shimbashiCandidates(data, toMin(t), 10);
    assert.ok(rows.every(c => !/で山手線 外回り$|で京浜東北線 南行$/.test(c.via)), `${t}: 線ごとに別の候補になっとる`);
    for (const c of rows) {
      const i = c.legs.findIndex(l => SAME_PLATFORM.includes(l.from) && l.to === "新橋");
      if (i < 0) continue;
      const l = c.legs[i], prev = c.legs[i - 1];
      const both = jrBoth(data, tables, l.from, "新橋").filter(x => x.dep >= prev.arr + l.tmin);
      assert.ok(["山手線 外回り", "京浜東北線 南行"].includes(l.line), `${t} ${c.via}: 線の名前が変 ${l.line}`);
      // 乗る電車＝両方の線のうち、いちばん早く新橋に着くもの
      const bestArr = Math.min(...both.map(x => x.arr));
      assert.equal(l.arr, bestArr, `${t} ${c.via}: ${l.from} で先に着く電車に乗ってへん`);
      if (l.ifMissed) {
        const next = both.filter(x => x.dep > l.dep);
        const nextBest = Math.min(...next.map(x => x.arr));
        assert.equal(l.ifMissed.arr, nextBest, `${t} ${c.via}: 間に合わなかったときの次が、両方の線のうち早いほうやない`);
        assert.ok(l.ifMissed.line, "次の電車の線の名前が無い");
        if (l.ifMissed.line !== l.line) altOther++;
      }
      checked++;
    }
  }
  assert.ok(checked >= 5, `確かめた区間が少ない: ${checked}`);
  assert.ok(altOther >= 1, "「次は別の線」になる例が1つも無い（山手線と京浜東北線が混ざってへん？）");
});
test("新橋 帰り：新橋からの山手線内回りと京浜東北線北行も1つの一覧（先に来たほう）", () => {
  const data = homeData("weekday");
  const tables = [["山手線 内回り", data.yamanoteInner], ["京浜東北線 北行", data.keihinNorth]];
  let checked = 0;
  for (const t of ["8:00", "12:14", "17:30", "21:00"]) {
    const rows = kameariCandidates(data, "shimbashi", toMin(t), 10);
    assert.ok(rows.every(c => !/^山手線 内回り|^京浜東北線 北行/.test(c.via)), `${t}: 線ごとに別の候補になっとる`);
    for (const c of rows) {
      const l = c.legs[0];
      if (l.from !== "新橋" || !SAME_PLATFORM.includes(l.to)) continue;
      // 候補は出発をずらして集めるので、「その候補の出発以降で、いちばん早く着く電車」に乗っているかを見る
      const both = jrBoth(data, tables, "新橋", l.to).filter(x => x.dep >= l.dep);
      assert.equal(l.arr, Math.min(...both.map(x => x.arr)), `${t} ${c.via}: 新橋で先に着く電車に乗ってへん`);
      assert.ok(/^(山手線 内回り|京浜東北線 北行)（新橋から）$/.test(l.line), `${t}: 線の名前が変 ${l.line}`);
      checked++;
    }
  }
  assert.ok(checked >= 3, `確かめた区間が少ない: ${checked}`);
});
test("新橋：初期値では青砥経由のバスと東京メトロ経由は出ない。「はい」にすると出ることがある", () => {
  const data = fullData("weekday");
  for (const t of ["8:00", "12:14", "17:30"]) {
    for (const c of shimbashiCandidates(data, toMin(t), 10)) assert.equal(c.kind, "jr", `${t}: ${c.via}`);
    for (const c of kameariCandidates(homeData("weekday"), "shimbashi", toMin(t), 10)) assert.equal(c.kind, "jr", `${t}: ${c.via}`);
  }
  const all = shimbashiCandidates(data, toMin("12:14"), 20, { bus: true, metro: true });
  assert.ok(all.some(c => c.kind === "metro") && all.some(c => c.kind === "bus"), "はい にしても出えへん");
  const allBack = kameariCandidates(homeData("weekday"), "shimbashi", toMin("12:14"), 20, { bus: true, metro: true });
  // 帰りの東京メトロ経由（銀座線・浅草線→日比谷線→千代田線）は乗り換え2回やけど、「はい」にしたときだけは出す
  assert.ok(allBack.some(c => c.kind === "metro") && allBack.some(c => c.kind === "bus"), "帰り: はい にしても出えへん");
});
test("新橋 平日：亀有8:00発なら、北千住から上野東京ライン直通（8:12発）で新橋8:36着が1位", () => {
  const c = shimbashiCandidates(fullData("weekday"), toMin("8:00"), 1)[0];
  assert.equal(fmt(c.arr), "8:36");
  assert.match(c.via, /上野東京ライン/);
});
test("青砥経由 平日：バス→青砥→京成の3つの行き先で候補が出て、バス着＋歩き以降の電車に乗る", () => {
  const data = fullData("weekday");
  const walk = transfers.transfers.find(x => x.id === "aoto-bus-to-keisei").minutes;
  const t1 = aotoCandidates(data, toMin("12:14"), "narita1", 1)[0], t2 = aotoCandidates(data, toMin("12:14"), "narita", 1)[0];
  assert.equal(t1.arr - t2.arr, 3, "第1ターミナル着は第2・3ターミナル発+3分の目安");
  assert.equal(t1.legs[t1.legs.length - 1].to, "成田空港第1ターミナル");
  for (const dest of ["narita", "narita1", "shimbashi", "kawasaki"]) {
    const rows = aotoCandidates(data, toMin("12:14"), dest, 3);
    assert.ok(rows.length >= 2, dest + ": 候補が少ない");
    for (const c of rows) {
      assert.equal(c.legs[0].from, "亀有駅");
      assert.ok(c.train.dep >= c.bus.arr + walk, dest + ": 歩きの分を守ってへん");
      assert.equal(walk, 3);
      assert.ok(c.arr > c.train.dep, dest + ": 着が発より前");
      if (dest === "narita") assert.match(c.legs[c.legs.length - 1].line, /本線経由|スカイアクセス線経由/);
      if (dest === "kawasaki") assert.equal(c.legs[c.legs.length - 1].to, "京急川崎");   // 川崎＝京急川崎。JR川崎への歩きは出さない
    }
  }
  const c = aotoCandidates(data, toMin("12:14"), "shimbashi", 6).find(c => fmt(c.bus.dep) === "12:15");
  assert.equal(c.bus.route, "新小58");            // 12:14 の次のバスは12:15発の新小58（→青砥駅東交差点12:22着）。同時刻の新小53は青砥駅入口12:28着で遅い
  assert.equal(fmt(c.bus.dep), "12:15");
  assert.equal(fmt(c.bus.arr), "12:22");
  assert.equal(c.bus.stop, "青砥駅東交差点");
  assert.equal(fmt(c.safeBus.dep), "12:13"); // 余裕を見るなら1本前（シャトル☆セブン 12:13）
  const c2 = aotoCandidates(data, toMin("12:49"), "shimbashi", 6).find(c => fmt(c.bus.dep) === "12:50");
  assert.equal(c2.bus.route, "シャトル☆セブン 特急"); assert.equal(fmt(c2.bus.dep), "12:50"); assert.equal(fmt(c2.bus.arr), "12:56");
});
test("シャトル☆セブンの時刻表：亀有発の順に並び、青砥駅東交差点まで5〜6分", () => {
  let prev = -1;
  for (const t of bus.trips) {
    const d = toMin(t.kameariDep), a = toMin(t.aotoHigashiArr);
    assert.ok(d > prev, t.kameariDep + " の順番");
    assert.ok(a - d >= 5 && a - d <= 6, t.kameariDep + " の所要 " + (a - d));
    prev = d;
  }
  assert.equal(bus.trips.length, 39);
});

// ---- 7. 各地から亀有へ帰る（新橋・川崎・成田空港）----
import { kameariCandidates, transferCount } from "../engine.js";
function homeData(k) {
  return {
    transfers, bus, busKeisei, dayKind: k,
    jrRapidDown: load(`jr-joban-rapid-down-${k}.json`), jrDown: load(`jr-joban-local-down-${k}.json`), jrUp: load(`jr-joban-local-up-${k}.json`),
    yamanoteInner: load(`jr-yamanote-inner-${k}.json`), keihinNorth: load(`jr-keihintohoku-north-${k}.json`), tokaidoUp: load(`jr-tokaido-up-${k}.json`), utlNorth: load(`jr-utl-north-${k}.json`),
    keiyoDown: load(`jr-keiyo-down-${k}.json`), musashinoUp: load(`jr-musashino-up-${k}.json`),
    ginzaShimbashiAsakusa: loadOpt(`ekitan-metro-ginza-shimbashi-asakusa-${k}.json`), ginzaGinzaAsakusa: loadOpt(`ekitan-metro-ginza-ginza-asakusa-${k}.json`),
    hibiyaGinzaUp: loadOpt(`ekitan-metro-hibiya-ginza-up-${k}.json`), hibiyaHigashiginzaUp: loadOpt(`ekitan-metro-hibiya-higashiginza-up-${k}.json`), hibiyaMinamisenjuUp: loadOpt(`ekitan-metro-hibiya-minamisenju-up-${k}.json`),
    asakusaShimbashiOshiage: loadOpt(`ekitan-toei-asakusa-shimbashi-oshiage-${k}.json`), asakusaHigashiginzaOshiage: loadOpt(`ekitan-toei-asakusa-higashiginza-oshiage-${k}.json`),
    keiseiAotoDown: loadOpt(`ekitan-keisei-main-aoto-down-${k}.json`), keiseiAotoUpMain: loadOpt(`ekitan-keisei-main-aoto-up-${k}.json`), keiseiAotoUp: loadOpt(`ekitan-keisei-oshiage-aoto-up-${k}.json`),
    keiseiTateishiDown: loadOpt(`ekitan-keisei-oshiage-tateishi-down-${k}.json`), keiseiNipporiUp: loadOpt(`ekitan-keisei-main-nippori-up-${k}.json`),
    airport1MainUp: loadOpt(`ekitan-keisei-main-airport1-up-${k}.json`), airport1SAUp: loadOpt(`ekitan-keisei-sa-airport1-up-${k}.json`),
    airport2MainUp: loadOpt(`ekitan-keisei-main-airport2-up-${k}.json`), airport2SAUp: loadOpt(`ekitan-keisei-sa-airport2-up-${k}.json`),
    keikyuKawasakiUp: loadOpt(`ekitan-keikyu-kawasaki-up-${k}.json`), keikyuShinagawaUp: loadOpt(`ekitan-keikyu-shinagawa-up-${k}.json`),
    // 「青砥経由」の帰りで足した駅（夏目さん 2026-12-10 14:51。足したばかりの間は、まだ無いことがある）
    keikyuYokohamaUp: loadOpt(`ekitan-keikyu-yokohama-up-${k}.json`), asakusaNihombashiOshiage: loadOpt(`ekitan-toei-asakusa-nihombashi-oshiage-${k}.json`),
  };
}
test("亀有へ帰る：新橋・川崎・成田空港から候補が出て、時刻が順に増え、乗り換えの分数を守る", () => {
  for (const k of ["weekday", "holiday"]) {
    const data = homeData(k);
    for (const origin of ["shimbashi", "kawasaki", "narita1", "narita2"]) {
      for (const t of ["7:00", "10:00", "13:30", "18:00", "21:30"]) {
        const rows = kameariCandidates(data, origin, toMin(t), 3);
        assert.ok(rows.length >= 1, `${k} ${origin} ${t}: 候補なし`);   // 土休日の京成データも 2026-11-14 に取り込んだので、土休日も全部確かめる
        for (const c of rows) {
          let cur = c.legs[0].dep;
          for (const l of c.legs) {
            assert.ok(l.dep >= cur, `${k} ${origin} ${t} ${c.via}: ${l.from} 発 ${fmt(l.dep)} が前より早い`);
            assert.ok(l.arr >= l.dep, `${k} ${origin} ${t} ${c.via}: ${l.from}→${l.to} 着が発より前`);
            cur = l.arr;
          }
          assert.equal(c.legs[c.legs.length - 1].to.replace("駅", ""), "亀有");
          for (let i = 1; i < c.legs.length; i++) {
            const l = c.legs[i];
            if (l.walk) continue;
            if (!l.afterWalk) assert.ok(l.gap >= l.tmin && l.gap >= 1, `${k} ${origin} ${t} ${c.via}: ${l.from} の乗り換え ${l.gap} 分 < ${l.tmin}`);
            if (!l.afterWalk && !["北千住", "松戸", "綾瀬"].includes(l.from)) assert.ok(l.gap >= 2, `${k} ${origin} ${t} ${c.via}: ${l.from} は2分以上のはず`);
            if (l.gap <= 5 && l.ifMissed) assert.ok(l.ifMissed.dep > l.dep && l.ifMissed.arr >= c.arr, `${k} ${origin} ${t} ${c.via}: 間に合わなかったときの次が変`);
          }
        }
      }
    }
    // 川崎は JR とバスの両方が出る
    const kw = kameariCandidates(data, "kawasaki", toMin("10:00"), 3);
    assert.ok(kw.some(c => c.kind === "jr"), k + " 川崎: JR経由が無い");
    if (data.keikyuKawasakiUp) assert.ok(kw.some(c => c.kind === "bus"), k + " 川崎: バス経由が無い");
  }
});
test("亀有へ帰る 平日：新橋12:14なら常磐線直通12:23発→北千住12:44着→千代田線12:46発→亀有12:52", () => {
  const rows = kameariCandidates(homeData("weekday"), "shimbashi", toMin("12:14"), 3);
  const c = rows.find(c => c.via.startsWith("常磐線（上野東京ライン直通）"));
  assert.ok(c, "直通の候補が無い");
  assert.equal(fmt(c.legs[0].dep), "12:23");
  assert.equal(fmt(c.legs[0].arr), "12:44");
  assert.equal(fmt(c.legs[1].dep), "12:46");
  assert.equal(fmt(c.arr), "12:52");
});
test("京成バス 新小53・新小52乙・新小58：亀有駅発と青砥側の発を突き合わせた所要分が妥当（新小53は12〜13分、新小52乙10〜12分、新小58は7〜8分）", () => {
  const want = { shinko53: [12, 13], shinko52otsu: [10, 12], shinko58: [7, 8] };
  for (const r of busKeisei.routes) {
    if (!r.trips) continue;
    for (const [k, list] of Object.entries(r.trips)) {
      let prev = -1;
      for (const t of list) {
        assert.ok(toMin(t.dep) > prev, `${r.name} ${k} ${t.dep} の順番`);
        assert.ok(t.travel >= want[r.id][0] && t.travel <= want[r.id][1], `${r.name} ${k} ${t.dep} の所要 ${t.travel}`);
        prev = toMin(t.dep);
      }
    }
    for (const [k, list] of Object.entries(r.tripsToKameari)) {
      let prev = -1;
      for (const t of list) { assert.ok(toMin(t.dep) > prev, `${r.name} 亀有駅行き ${k} ${t.dep} の順番`); prev = toMin(t.dep); }
    }
  }
  assert.equal(busKeisei.routes.find(r => r.id === "shinko53").trips.weekday.length, 76);
  assert.equal(busKeisei.routes.find(r => r.id === "shinko58").trips.weekday.length, 72);
});
test("シャトル☆セブン 亀有駅行き：青砥駅東交差点発の順に並び、亀有駅まで10〜14分", () => {
  let prev = -1;
  for (const t of bus.tripsToKameari) {
    const d = toMin(t.aotoHigashiDep), a = toMin(t.kameariArr);
    assert.ok(d > prev, t.aotoHigashiDep + " の順番");
    assert.ok(a - d >= 10 && a - d <= 14, t.aotoHigashiDep + " の所要 " + (a - d));
    prev = d;
  }
  assert.equal(bus.tripsToKameari.length, 36);
});

// ---- 乗り換え1回まで・川崎＝京急川崎・東京から（夏目さん 2026-11-05）----
test("乗り換えは1回まで：新橋（行き・帰り）と川崎（行き・帰り）。綾瀬の同じホームでの乗り換えは数えない", () => {
  const data = fullData("weekday"), home = homeData("weekday");
  for (const t of ["7:00", "8:00", "12:14", "17:30", "21:00"]) {
    // 「東京メトロ経由＝はい」で出る東京メトロ経由だけは2回でもよい（わざわざ選んだもの）。それ以外は1回まで
    for (const c of shimbashiCandidates(data, toMin(t), 10, { bus: true, metro: true })) assert.ok(transferCount(c) <= (c.kind === "metro" ? 2 : 1), `行き新橋 ${t} ${c.via}: 乗り換え ${transferCount(c)} 回`);
    for (const c of kameariCandidates(home, "shimbashi", toMin(t), 10, { bus: true, metro: true })) assert.ok(transferCount(c) <= (c.kind === "metro" ? 2 : 1), `帰り新橋 ${t} ${c.via}: 乗り換え ${transferCount(c)} 回`);
    for (const c of shimbashiCandidates(data, toMin(t), 10, { bus: true, metro: false })) assert.ok(transferCount(c) <= 1, `行き新橋（メトロなし） ${t} ${c.via}: 乗り換え ${transferCount(c)} 回`);
    for (const c of kameariCandidates(home, "shimbashi", toMin(t), 10, { bus: true, metro: false })) assert.ok(transferCount(c) <= 1, `帰り新橋（メトロなし） ${t} ${c.via}: 乗り換え ${transferCount(c)} 回`);
    for (const c of kameariCandidates(home, "kawasaki", toMin(t), 10)) assert.ok(transferCount(c) <= 1, `帰り川崎 ${t} ${c.via}: 乗り換え ${transferCount(c)} 回`);
    for (const c of aotoCandidates(data, toMin(t), "kawasaki", 3)) assert.ok(transferCount(c) <= 1, `行き川崎 ${t}: 乗り換え ${transferCount(c)} 回`);
  }
  // 「乗り換え2回」の形（北千住で快速→日暮里で山手線、など）は出ない
  for (const c of shimbashiCandidates(data, toMin("8:00"), 10)) assert.ok(!/快速 → (日暮里|上野)で/.test(c.via), c.via);
  // 綾瀬止まりの電車でも（綾瀬の乗り換えは数えないので）候補が出る
  assert.ok(shimbashiCandidates(data, toMin("12:14"), 3).length >= 1);
});
test("川崎は京急川崎：青砥からは1本で行ける電車だけ、JR川崎への歩きは出さない。帰りのJR経由はJR川崎から", () => {
  const data = fullData("weekday"), home = homeData("weekday");
  const kawasakiNos = new Set(data.keikyuKawasaki.trains.map(t => t.trainNo));
  for (const t of ["8:00", "12:14", "17:30"]) {
    const rows = aotoCandidates(data, toMin(t), "kawasaki", 3);
    assert.ok(rows.length >= 1, `${t}: 候補なし`);
    for (const c of rows) {
      const last = c.legs[c.legs.length - 1];
      assert.equal(last.to, "京急川崎");
      assert.ok(!last.walk && !c.legs.some(l => l.walk && /川崎/.test(l.to)), `${t}: 歩きが残っとる`);
      assert.ok(kawasakiNos.has(c.train.trainNo), `${t}: 青砥から1本で行けへん電車 ${c.train.trainNo}`);
    }
    for (const c of kameariCandidates(home, "kawasaki", toMin(t), 10)) {
      assert.ok(["JR川崎", "京急川崎"].includes(c.legs[0].from), c.via);
      assert.ok(!c.legs.some(l => l.walk && /川崎/.test(l.from + l.to)), `${t} ${c.via}: 川崎の歩きが残っとる`);
    }
  }
});
test("東京から亀有：京葉線→武蔵野線直通（東京始発）で新松戸、常磐線各駅停車で亀有。乗り換え1回、50〜85分", () => {
  for (const k of ["weekday", "holiday"]) {
    const home = homeData(k);
    for (const t of ["6:00", "9:00", "12:14", "15:00", "18:00", "21:00"]) {
      const rows = kameariCandidates(home, "tokyo", toMin(t), 3);
      assert.ok(rows.length >= 1, `${k} ${t}: 候補なし`);
      let prevArr = -1;
      for (const c of rows) {
        assert.ok(c.arr >= prevArr); prevArr = c.arr;
        assert.equal(c.legs.length, 2, c.via);
        assert.equal(c.legs[0].from, "東京"); assert.equal(c.legs[0].to, "新松戸"); assert.match(c.legs[0].line, /京葉線→武蔵野線直通/);
        assert.equal(c.legs[1].from, "新松戸"); assert.equal(c.legs[1].to, "亀有");
        assert.ok(c.legs[1].gap >= 2, `${k} ${t}: 新松戸の乗り換え ${c.legs[1].gap} 分`);
        assert.equal(transferCount(c), 1);
        assert.ok(c.arr - c.dep >= 50 && c.arr - c.dep <= 85, `${k} ${t} ${c.via}: 所要 ${c.arr - c.dep} 分`);
        assert.ok(c.legs[0].dep >= toMin(t));
      }
    }
  }
  // 答え合わせ（JR東日本 2611版）：平日 東京6:02発（府中本町行き）→西船橋6:31→新松戸6:47
  const c = kameariCandidates(homeData("weekday"), "tokyo", toMin("6:00"), 1)[0];
  assert.equal(fmt(c.legs[0].dep), "6:02"); assert.equal(fmt(c.legs[0].arr), "6:47");
});

test("東京・品川から最速／最安：乗り換え2回まで。最安はJRだけ（西日暮里の千代田線・京急・バスは出ない）。25〜80分", () => {
  for (const k of ["weekday", "holiday"]) {
    const home = homeData(k);
    for (const origin of ["tokyoFast", "tokyoCheap", "shinagawaFast", "shinagawaCheap"]) {
      const st0 = origin.startsWith("tokyo") ? "東京" : "品川";
      const cheap = origin.endsWith("Cheap");
      for (const t of ["7:00", "9:00", "12:14", "15:00", "18:00", "21:00"]) {
        const rows = kameariCandidates(home, origin, toMin(t), 3);
        assert.ok(rows.length >= 1, `${k} ${origin} ${t}: 候補なし`);
        let prevArr = -1;
        for (const c of rows) {
          assert.ok(c.arr >= prevArr, `${k} ${origin} ${t}: 早い順やない`); prevArr = c.arr;
          assert.ok(c.legs[0].from === st0 || c.legs[0].from === st0 + "（京急）", `${k} ${origin} ${t} ${c.via}: 出発駅 ${c.legs[0].from}`);
          assert.ok(c.legs[0].dep >= toMin(t));
          assert.ok(transferCount(c) <= 2, `${k} ${origin} ${t} ${c.via}: 乗り換え ${transferCount(c)} 回`);
          assert.ok(c.arr - c.dep >= 20 && c.arr - c.dep <= 80, `${k} ${origin} ${t} ${c.via}: 所要 ${c.arr - c.dep} 分`);
          assert.ok(!/日暮里で常磐線/.test(c.via), `${k} ${origin} ${t} ${c.via}: 常磐線快速への乗り換えは上野で（日暮里は出さない）`);
          if (cheap) {
            assert.equal(c.kind, "jr", `${k} ${origin} ${t} ${c.via}: JR以外が出とる`);
            assert.ok(!/西日暮里/.test(c.via), `${k} ${origin} ${t} ${c.via}: 西日暮里の千代田線（メトロ運賃）が最安に出とる`);
          }
          for (let i = 1; i < c.legs.length; i++) { const l = c.legs[i]; if (!l.walk && !l.afterWalk) assert.ok(l.gap >= l.tmin && l.gap >= 1, `${k} ${origin} ${t} ${c.via}: ${l.from} の乗り換え ${l.gap} 分`); }
        }
      }
    }
    // 最速は最安より遅くならない（最安は最速の候補の一部やから）
    for (const st of ["tokyo", "shinagawa"]) for (const t of ["8:00", "12:14", "18:00"]) {
      const f = kameariCandidates(home, st + "Fast", toMin(t), 1)[0], c = kameariCandidates(home, st + "Cheap", toMin(t), 1)[0];
      assert.ok(f.arr <= c.arr, `${k} ${st} ${t}: 最速(${fmt(f.arr)})が最安(${fmt(c.arr)})より遅い`);
    }
  }
  // 平日 東京12:14：最速は西日暮里で千代田線に乗り換えて12:42着。答え合わせ（JR東日本 2611版）
  const f = kameariCandidates(homeData("weekday"), "tokyoFast", toMin("12:14"), 1)[0];
  assert.equal(fmt(f.arr), "12:42"); assert.match(f.via, /西日暮里/);
  // 品川から最速には、京急→青砥→バスの候補も作られる（平日のデータがある）
  const all = kameariCandidates(homeData("weekday"), "shinagawaFast", toMin("12:14"), 30);
  assert.ok(all.some(c => c.kind === "bus"), "品川から最速に京急→青砥→バスが無い");
  assert.ok(all.every(c => c.kind !== "bus" || c.legs[0].from === "品川（京急）"));
});

test("候補はどのタブも6つ出て、早く着く順（同じ着なら遅く出るほうが先）", () => {
  const data = fullData("weekday"), home = homeData("weekday");
  const check = (rows, name, arrOf = c => c.arr, depOf = c => c.dep) => {
    assert.equal(rows.length, 6, `${name}: ${rows.length} 個しか出えへん`);
    for (let i = 1; i < rows.length; i++) {
      const a = arrOf(rows[i - 1]), b = arrOf(rows[i]);
      assert.ok(b > a || (b === a && depOf(rows[i]) <= depOf(rows[i - 1])), `${name}: ${i} 番目の順番が変（${fmt(a)}→${fmt(b)}）`);
    }
  };
  { const rows = ikiCandidates(data, toMin("12:14"), HIBIYA, 6); assert.equal(rows.length, 6); for (let i = 1; i < rows.length; i++) assert.ok(rows[i].destArr > rows[i - 1].destArr || (rows[i].destArr === rows[i - 1].destArr && rows[i].kameariDep > rows[i - 1].kameariDep), "行き: 順番が変"); }
  check(kaeriCandidates(data, toMin("12:14"), 6), "品川始発", c => Math.min(...[c.kameari1, c.kameari2].filter(x => x !== null)), c => c.shinagawaDep);
  check(shimbashiCandidates(data, toMin("12:14"), 6), "新橋 行き");
  check(aotoCandidates(data, toMin("12:14"), "narita", 6), "青砥経由 成田");
  for (const origin of ["shimbashi", "kawasaki", "narita2", "tokyo", "tokyoFast", "tokyoCheap", "shinagawaFast", "shinagawaCheap"]) {
    const rows = kameariCandidates(home, origin, toMin("12:14"), 6);
    assert.equal(rows.length, 6, `亀有へ帰る ${origin}: ${rows.length} 個`);   // 「JR経由・バス経由を必ず1つ」の分を含めて6つ
    const main = rows.filter(c => !c.extra);
    for (let i = 1; i < main.length; i++) assert.ok(main[i].arr > main[i - 1].arr || (main[i].arr === main[i - 1].arr && main[i].dep <= main[i - 1].dep), `亀有へ帰る ${origin}: 順番が変`);
  }
});

test("行き 新橋 青砥経由：青砥始発（新橋まで1本）だけ。青砥発5〜9時は15分前、9〜10時は10分前にバス停に着くバス。ほかは歩き3分", () => {
  const data = fullData("weekday");
  assert.deepEqual(AOTO_QUEUE.map(q => [fmt(q.from), fmt(q.to), q.minutes]), [["5:00", "9:00", 15], ["9:00", "10:00", 10]]);
  assert.equal(aotoLead(toMin("7:30"), 3), 15); assert.equal(aotoLead(toMin("9:00"), 3), 10); assert.equal(aotoLead(toMin("9:59"), 3), 10); assert.equal(aotoLead(toMin("10:00"), 3), 3); assert.equal(aotoLead(toMin("4:59"), 3), 3);
  const startNos = new Set(data.keiseiAotoUp.trains.filter(t => t.start).map(t => t.trainNo));
  let seen15 = 0, seen10 = 0, seen3 = 0;
  for (const t of ["5:00", "6:30", "7:30", "8:40", "9:05", "9:40", "12:14", "18:00"]) {
    const rows = aotoCandidates(data, toMin(t), "shimbashi", 6, { startOnly: true, queue: true });
    assert.ok(rows.length >= 1, `${t}: 候補なし`);
    let prevArr = -1;
    for (const c of rows) {
      assert.ok(c.arr >= prevArr, `${t}: 早い順やない`); prevArr = c.arr;
      assert.ok(startNos.has(c.train.trainNo), `${t}: 青砥始発やない ${c.train.trainNo}`);
      assert.equal(c.legs[c.legs.length - 1].to, "新橋");
      const lead = aotoLead(c.train.dep, c.bus.walk.minutes);
      assert.equal(c.lead, lead);
      assert.ok(c.train.dep - c.bus.arr >= lead, `${t}: バス停着 ${fmt(c.bus.arr)} → 青砥発 ${fmt(c.train.dep)} は ${lead} 分前やない`);
      if (lead === 15) seen15++; else if (lead === 10) seen10++; else seen3++;
    }
  }
  assert.ok(seen15 >= 1 && seen10 >= 1 && seen3 >= 1, `15分/10分/3分の例がそろってへん: ${seen15}/${seen10}/${seen3}`);
  // 並ぶ時間を見ない通常の青砥経由では、青砥始発以外も出る
  const all = aotoCandidates(data, toMin("12:14"), "shimbashi", 6);
  assert.ok(all.some(c => !startNos.has(c.train.trainNo)), "通常の青砥経由に青砥始発以外が無い");
});

import { AOTO_KAWASAKI_LEAD, AOTO_KAWASAKI_VIA, AOTO_KEIKYU_AFTER, keikyuEndTimes, endMinutes, trainKey, trainTimes, busesToAoto } from "../engine.js";
// テストの中で、engine.js とは別に数え直すための道具：会社をまたぐと列車番号の書き方が変わる電車がある
// （京急線の中だけ「1980SH」＝都営浅草線・京成線の「1980H」、「711Tb」＝「711T」）ので、番号をそろえてから、
// after（分）より後・after＋within 分までに、その駅を出る時刻のうち、いちばん早いものを探す
const canonNo = no => no.replace(/^(\d+)SH$/, "$1H").replace(/[a-z]+$/, "");
const timeAt = (table, no, after, within) => {
  const ts = table.trains.filter(x => canonNo(x.trainNo) === canonNo(no)).map(x => toMin(x.time)).filter(t => t > after && t - after <= within);
  return ts.length ? Math.min(...ts) : undefined;
};
test("列車番号をそろえて探す：京急線の「SH」は都営浅草線・京成線の「H」、小文字は取る。時刻のあたりで別の電車と見分ける", () => {
  assert.equal(trainKey("1980SH"), "1980H");
  assert.equal(trainKey("711Tb"), "711T");
  assert.equal(trainKey("756H"), "756H");
  assert.equal(trainKey("1234"), "1234");
  const T = trainTimes({ trains: [{ time: "7:10", trainNo: "711T" }, { time: "9:05", trainNo: "711Tb" }, { time: "20:04", trainNo: "1980SH" }, { time: "12:00", trainNo: "" }] });
  assert.equal(T.loaded, true);
  assert.equal(T.get("1980H", toMin("19:11"), 120), toMin("20:04"));     // SH と H は同じ電車
  assert.equal(T.get("1980H", toMin("20:04"), 120), undefined);          // after より後だけ
  assert.equal(T.get("1980H", toMin("17:00"), 120), undefined);          // within 分まで
  assert.equal(T.get("711T", toMin("8:24"), 120), toMin("9:05"));        // 8:24 より後の 711T は無いので、711Tb
  assert.equal(T.get("711T", toMin("6:50"), 120), toMin("7:10"));        // 番号がそのまま同じ電車があれば、そちら
  assert.equal(T.get("711Tb", toMin("6:50"), 200), toMin("9:05"));
  assert.equal(T.get("999K", 0, 2000), undefined);
  assert.equal(trainTimes(null).loaded, false);
  assert.equal(trainTimes(null).get("1", 0, 100), undefined);
});
test("行き 青砥経由 川崎：青砥始発で京急川崎まで1本の電車だけ。バス停に着いてから9分以上。電車1本につき1枚で、いちばん遅く出るバス。日本橋・新橋・品川に着く時刻（夏目さん 2026-12-10）", () => {
  assert.equal(AOTO_KAWASAKI_LEAD, 9);
  assert.deepEqual(AOTO_KAWASAKI_VIA.map(v => v[0]), ["日本橋", "新橋", "品川"]);
  const O = { startOnly: true, lead: AOTO_KAWASAKI_LEAD, perTrain: true, via: true };
  for (const k of ["weekday", "holiday"]) {
    const data = fullData(k);
    const startNos = new Set(data.keiseiAotoUp.trains.filter(t => t.start).map(t => t.trainNo));
    // 青砥始発で京急川崎まで1本で行く電車（テストの中で時刻表から数え直す）。京急川崎に着く時刻＝青砥を出てから2時間のうちに、京急川崎を出る時刻
    const seatTrains = data.keiseiAotoUp.trains.filter(t => t.start).map(t => ({ no: t.trainNo, dep: toMin(t.time), arr: timeAt(data.keikyuKawasaki, t.trainNo, toMin(t.time), 120), dest: t.dest })).filter(x => x.arr !== undefined);
    const kawasakiArr = new Map(seatTrains.map(x => [x.no + "@" + x.dep, x.arr]));
    // 平日43本・土休日36本（2026-12-10 の時刻表）。京急の線へ行く青砥始発（三崎口・京急久里浜・三浦海岸行き）は、1本も落とさない
    assert.ok(seatTrains.length >= 30, `${k}: 青砥始発で京急川崎まで1本の電車が ${seatTrains.length} 本しか無い`);
    const toKeikyu = data.keiseiAotoUp.trains.filter(t => t.start && ["三崎口", "京急久里浜", "三浦海岸", "浦賀", "金沢文庫", "逗子・葉山"].includes(t.dest));
    assert.deepEqual(toKeikyu.filter(t => !kawasakiArr.has(t.trainNo + "@" + toMin(t.time))).map(t => t.time + " " + t.trainNo), [], `${k}: 京急の線へ行く青砥始発なのに、京急川崎の時刻が見つからない電車`);
    const trips = busesToAoto(data);
    let cards = 0;
    for (const t of ["5:00", "6:57", "7:30", "9:10", "12:14", "15:20", "18:00"]) {
      const T = toMin(t);
      const rows = aotoCandidates(data, T, "kawasaki", 6, O);
      // 答え（テストの中で数え直す）：電車を京急川崎に早く着く順に見て、間に合ういちばん遅いバスを選ぶ。
      // 前の電車と同じバス（か、もっと早いバス）になる電車は飛ばす。6本そろったら止める
      const want = [];
      let lastBusDep = -1;
      for (const x of [...seatTrains].sort((p, q) => p.arr - q.arr || p.dep - q.dep)) {
        const fits = trips.filter(b => b.dep >= T && b.arr + Math.max(AOTO_KAWASAKI_LEAD, b.walk.minutes) <= x.dep);
        if (!fits.length) continue;
        const busDep = Math.max(...fits.map(b => b.dep));
        if (busDep <= lastBusDep) continue;
        want.push([x.no, busDep]); lastBusDep = busDep;
        if (want.length >= 6) break;
      }
      assert.deepEqual(rows.map(c => [c.train.trainNo, c.bus.dep]), want, `${k} ${t}: 出る電車かバスがちがう`);
      for (let i = 1; i < rows.length; i++) assert.ok(rows[i].dep > rows[i - 1].dep && rows[i].arr > rows[i - 1].arr, `${k} ${t}: あとから出るほど、あとに着く並びやない`);
      assert.ok(rows.length >= 1, `${k} ${t}: 候補なし`);
      for (const c of rows) {
        cards++;
        assert.ok(startNos.has(c.train.trainNo), `${k} ${t}: 青砥始発やない ${c.train.trainNo}`);
        assert.equal(c.legs[c.legs.length - 1].to, "京急川崎");
        assert.equal(c.arr, kawasakiArr.get(c.train.trainNo + "@" + c.train.dep), `${k} ${t}: 京急川崎の着く時刻`);
        assert.ok(c.arr - c.train.dep >= 40 && c.arr - c.train.dep <= 75, `${k} ${t}: 青砥 ${fmt(c.train.dep)} → 京急川崎 ${fmt(c.arr)} はおかしい`);
        assert.ok(c.bus.dep >= T && c.dep === c.bus.dep, `${k} ${t}: 選んだ時刻より前のバス`);
        assert.equal(c.lead, AOTO_KAWASAKI_LEAD);
        assert.ok(c.train.dep - c.bus.arr >= AOTO_KAWASAKI_LEAD, `${k} ${t}: バス停着 ${fmt(c.bus.arr)} → 青砥発 ${fmt(c.train.dep)} は9分より短い`);
        // 途中の駅に着く時刻：取り込めている時刻表の駅は、その電車の列車番号の時刻。青砥発より後、京急川崎着より前で、青砥から近い順に増える
        const leg = c.legs[2];
        const wantVia = [];
        let pv = leg.dep;
        for (const [name, key] of AOTO_KAWASAKI_VIA) {
          const tv = data[key] ? timeAt(data[key], c.train.trainNo, pv, leg.arr - pv - 1) : undefined;
          if (tv !== undefined) { wantVia.push({ name, time: tv }); pv = tv; }
        }
        assert.deepEqual(leg.viaStops, wantVia, `${k} ${t}: ${fmt(c.train.dep)}発の電車の、途中の駅の時刻`);
        let prev = leg.dep;
        for (const s of leg.viaStops) { assert.ok(s.time > prev && s.time < leg.arr, `${k} ${t}: ${s.name} ${fmt(s.time)} の順番が変`); prev = s.time; }
        const endsReady = !!(data.keikyuEnds && data.kurihamaKitakurihamaDown && data.kurihamaMiurakaiganDown);
        assert.deepEqual(c.viaMissing, [...AOTO_KAWASAKI_VIA, ...AOTO_KEIKYU_AFTER].filter(([, key]) => !data[key]).map(v => v[0]).concat(endsReady ? [] : ["終点の駅"]), `${k} ${t}: まだ取り込めていない駅の名前`);
        // 京急川崎のあと：横浜（時刻表があれば、どの電車にも時刻がある。京急川崎から30分以内）→ 終点の駅（目安。最後に1つだけ）
        const after = leg.afterStops;
        let prevT = leg.arr;
        for (const s of after) { assert.ok(s.time > prevT, `${k} ${t}: ${s.name} ${fmt(s.time)} が、前の駅 ${fmt(prevT)} より前`); prevT = s.time; }
        if (data.keikyuYokohamaDown) {
          const y = timeAt(data.keikyuYokohamaDown, c.train.trainNo, leg.arr, 30);
          assert.ok(y !== undefined, `${k} ${t}: ${fmt(c.train.dep)}発（${c.train.trainNo}）が横浜の時刻表に無い`);
          assert.deepEqual(after[0], { name: "横浜", time: y }, `${k} ${t}: 横浜に着く時刻`);
          assert.ok(y - leg.arr >= 5 && y - leg.arr <= 20, `${k} ${t}: 京急川崎 ${fmt(leg.arr)} → 横浜 ${fmt(y)} はおかしい`);
        } else assert.ok(!after.some(s => s.name === "横浜"), `${k} ${t}: 横浜の時刻表が無いのに、横浜の時刻が出ている`);
        const ends = after.filter(s => s.end);
        assert.ok(ends.length <= 1 && after.every((s, i) => !s.end || i === after.length - 1), `${k} ${t}: 終点の駅は、最後に1つだけ`);
        if (endsReady) {
          assert.equal(ends.length, 1, `${k} ${t}: ${fmt(c.train.dep)}発（${c.train.dest}行き）の、終点に着く時刻が無い`);
          const e = ends[0];
          assert.ok(e.name === c.train.dest && e.est === true, `${k} ${t}: 終点の駅の名前か「目安」の印`);
          // 目安＝1つ手前の駅（北久里浜か三浦海岸）を出る時刻＋足した分。手前の駅の時刻表に、その電車の時刻がある
          const prevTable = { "三浦海岸": data.kurihamaMiurakaiganDown, "北久里浜": data.kurihamaKitakurihamaDown }[e.from];
          const pt = prevTable.trains.find(x => canonNo(x.trainNo) === canonNo(c.train.trainNo) && toMin(x.time) + e.minutes === e.time);
          assert.ok(pt, `${k} ${t}: ${e.from}の時刻表に ${c.train.trainNo} の ${fmt(e.time - e.minutes)}発が無い`);
          assert.ok(e.minutes >= 1 && e.minutes <= 25 && e.time - leg.arr >= 30 && e.time - leg.arr <= 100, `${k} ${t}: 京急川崎 ${fmt(leg.arr)} → ${e.name} ${fmt(e.time)} はおかしい`);
        } else assert.equal(ends.length, 0, `${k} ${t}: 終点の目安を出す時刻表が無いのに、終点の時刻が出ている`);
        // 時刻表が取り込めている駅は、全部の電車に時刻がある（青砥始発で京急川崎まで行く電車は、日本橋・新橋・品川に止まる）
        for (const [name, key] of AOTO_KAWASAKI_VIA) if (data[key]) assert.ok(leg.viaStops.some(s => s.name === name), `${k} ${t}: ${fmt(c.train.dep)}発の電車に、${name}に着く時刻が無い`);
        // その電車に間に合うバスのうち、いちばん遅く亀有駅を出るバス
        const later = trips.find(b => b.dep > c.bus.dep && b.arr + Math.max(AOTO_KAWASAKI_LEAD, b.walk.minutes) <= c.train.dep);
        assert.ok(!later, `${k} ${t}: ${fmt(c.train.dep)}発の電車には、もっと遅い ${later && fmt(later.dep)}発のバスでも間に合う`);
        assert.ok(transferCount(c) <= 1, `${k} ${t}: 乗り換え ${transferCount(c)} 回`);
      }
    }
    assert.ok(cards >= 20, `${k}: カードが少ない ${cards}`);
    if (k === "weekday") {
      // 答え合わせ（2026-12-10 の時刻表）：平日の夜の青砥始発は、京急線の中では番号が「SH」に変わる快特（青砥 19:11発 1980H ＝ 京急川崎 20:04発 1980SH）。
      // 番号をそのままくらべていたときは、この電車を見落として「18:52 のあと 22:37 まで青砥始発が無い」と出していた
      const night = aotoCandidates(data, toMin("18:45"), "kawasaki", 6, O);
      const c1911 = night.find(c => c.train.dep === toMin("19:11"));
      assert.ok(c1911, "平日 18:45：青砥 19:11発（1980H）のカードが無い。出たのは " + night.map(c => fmt(c.train.dep)).join(" "));
      assert.equal(c1911.arr, toMin("20:04"));
      assert.deepEqual(night.map(c => fmt(c.train.dep)).slice(0, 5), ["19:11", "19:32", "20:52", "21:11", "21:31"]);
      if (data.keikyuYokohamaDown && data.keikyuEnds) {
        // 平日 6:57 のいちばん上のカード：青砥 7:24発 三崎口行き
        const c = aotoCandidates(data, toMin("6:57"), "kawasaki", 6, O)[0], L = c.legs[2];
        assert.deepEqual([fmt(L.dep), ...L.viaStops.map(s => s.name + " " + fmt(s.time)), "京急川崎 " + fmt(L.arr), ...L.afterStops.map(s => s.name + " " + fmt(s.time))],
          ["7:24", "日本橋 7:50", "新橋 7:56", "品川 8:08", "京急川崎 8:23", "横浜 8:34", "三崎口 9:32"]);
      }
    }
    // 何も付けない呼び方（前からの計算）では、青砥始発でない電車も出る。バス停から電車までは歩きの分だけ
    const plain = [];
    for (const t of ["7:30", "12:14", "18:00"]) plain.push(...aotoCandidates(data, toMin(t), "kawasaki", 6));
    assert.ok(plain.some(c => !startNos.has(c.train.trainNo)), `${k}: 前からの計算に青砥始発でない電車が無い`);
    assert.ok(plain.some(c => c.train.dep - c.bus.arr < AOTO_KAWASAKI_LEAD), `${k}: 前からの計算に9分より短い乗り継ぎが無い`);
    assert.ok(plain.every(c => c.legs[2].viaStops === undefined && c.legs[2].afterStops === undefined && c.viaMissing === undefined), `${k}: 前からの計算に、途中の駅の時刻が付いている`);
  }
});

test("終点の駅に着く時刻の目安：1つ手前の駅を出る時刻＋数えた分（8割の電車が収まる分）。三浦海岸止まりは北久里浜発＋ふだんの電車のまんなかの分。時刻表が無ければ出さない", () => {
  // 足す分：数え上げの小さいほうから数えて、8割の電車が収まる分。数え上げが無ければ minutes
  assert.equal(endMinutes({ minutes: 2, counts: { "2": 49, "3": 36 } }), 3);     // 2026-12-10 に測った 三浦海岸→三崎口
  assert.equal(endMinutes({ minutes: 3, counts: { "2": 8, "3": 109 } }), 3);     // 同じく 北久里浜→京急久里浜
  assert.equal(endMinutes({ minutes: 2, counts: { "2": 90, "3": 10 } }), 2);
  assert.equal(endMinutes({ minutes: 4 }), 4);
  const tbl = rows => ({ trains: rows.map(([time, trainNo]) => ({ time, trainNo, type: "特急", dest: "" })) });
  // 北久里浜 → 三浦海岸 は、ふだん14分（1本だけ16分）。三浦海岸止まりの 999 は三浦海岸の表に無い。1980SH は、京成線での番号が 1980H
  const kita = [], miura = [];
  for (let i = 0; i < 12; i++) { kita.push([`${8 + i}:00`, "T" + i]); miura.push([`${8 + i}:${i === 3 ? 16 : 14}`, "T" + i]); }
  kita.push(["9:30", "999"], ["10:30", "K1"], ["20:40", "1980SH"]);
  const data = { kurihamaKitakurihamaDown: tbl(kita), kurihamaMiurakaiganDown: tbl(miura),
    keikyuEnds: { ends: { "三崎口": { from: "三浦海岸", minutes: 3 }, "京急久里浜": { from: "北久里浜", minutes: 2, counts: { "2": 8, "3": 109 } } } } };
  const f = keikyuEndTimes(data);
  assert.equal(f.loaded, true);
  // f(電車, 京急川崎に着く時刻)。京急川崎に着いてから100分のうちに、1つ手前の駅を出る時刻を探す
  assert.deepEqual(f({ trainNo: "T2", dest: "三崎口" }, toMin("9:10")), { time: toMin("10:14") + 3, from: "三浦海岸", minutes: 3 });
  assert.deepEqual(f({ trainNo: "K1", dest: "京急久里浜" }, toMin("9:40")), { time: toMin("10:30") + 3, from: "北久里浜", minutes: 3 });
  assert.deepEqual(f({ trainNo: "1980H", dest: "京急久里浜" }, toMin("20:04")), { time: toMin("20:40") + 3, from: "北久里浜", minutes: 3 });   // 番号をそろえて探す
  assert.deepEqual(f({ trainNo: "999", dest: "三浦海岸" }, toMin("8:40")), { time: toMin("9:30") + 14, from: "北久里浜", minutes: 14 });
  assert.equal(f({ trainNo: "T2", dest: "三崎口" }, toMin("7:00")), null);            // 100分より先の時刻は、別の電車と見て出さない
  assert.equal(f({ trainNo: "T2", dest: "三崎口" }, toMin("10:30")), null);           // 京急川崎に着くより前の時刻も出さない
  assert.equal(f({ trainNo: "nai", dest: "三崎口" }, toMin("9:10")), null);           // 手前の駅の時刻表に無い電車
  assert.equal(f({ trainNo: "T2", dest: "浦賀" }, toMin("9:10")), null);              // 数えていない終点
  // 数えた分のファイルが無い／手前の駅の時刻表が無い：出さない
  const g = keikyuEndTimes({ ...data, keikyuEnds: null });
  assert.equal(g.loaded, false);
  assert.equal(g({ trainNo: "T2", dest: "三崎口" }, toMin("9:10")), null);
  const h = keikyuEndTimes({ keikyuEnds: data.keikyuEnds, kurihamaKitakurihamaDown: tbl(kita) });
  assert.equal(h.loaded, false);
  assert.equal(h({ trainNo: "T2", dest: "三崎口" }, toMin("9:10")), null);
  assert.equal(h({ trainNo: "999", dest: "三浦海岸" }, toMin("8:40")), null);
});

test("行き 青砥経由 成田空港方面：第2・3ターミナルに着く時刻のあとに、第1ターミナルに着く時刻（＋3分の目安）が付く（夏目さん 2026-12-10）", () => {
  for (const k of ["weekday", "holiday"]) {
    const data = fullData(k);
    let cards = 0;
    for (const t of ["6:00", "9:10", "13:00", "17:30"]) {
      const rows = aotoCandidates(data, toMin(t), "narita", 6, { both: true });
      const plain = aotoCandidates(data, toMin(t), "narita", 6);
      assert.deepEqual(rows.map(c => [c.dep, c.arr, c.train.trainNo]), plain.map(c => [c.dep, c.arr, c.train.trainNo]), `${k} ${t}: both を付けると、出る候補が変わった`);
      for (const c of rows) {
        cards++;
        assert.equal(c.legs[2].to, "成田空港第2・3ターミナル");
        assert.deepEqual(c.legs[2].afterStops, [{ name: "成田空港第1ターミナル", time: c.arr + 3, est: true }], `${k} ${t}`);
        assert.ok(!c.estimated, `${k} ${t}: 見出し（第2・3ターミナル）は時刻表どおりなので、目安の印は付けない`);
      }
      assert.ok(plain.every(c => c.legs[2].afterStops === undefined));
    }
    assert.ok(cards >= 12, `${k}: カードが少ない ${cards}`);
  }
});

// ---- 「青砥経由」の帰り（夏目さん 2026-12-10 14:51・15:00）----
import { AOTO_HOME } from "../engine.js";
test("青砥経由の帰り：7つの駅から、乗り換えなしで青砥まで行ける電車 → 青砥からバスで亀有駅。JR経由は出さない（平日・土休日）", () => {
  assert.deepEqual(Object.keys(AOTO_HOME), ["nihombashi", "shimbashi", "shinagawa", "kawasaki", "yokohama"]);
  const O = { aotoOnly: true };
  for (const k of ["weekday", "holiday"]) {
    const data = homeData(k);
    const aotoUp = new Map([...data.keiseiAotoUp.trains, ...data.keiseiAotoUpMain.trains].map(x => [x.trainNo, toMin(x.time)]));
    for (const from of ["narita1", "narita2", ...Object.keys(AOTO_HOME)]) {
      const A = AOTO_HOME[from];
      const table = A ? data[A.key] : null;
      let cards = 0;
      for (const t of ["7:00", "10:30", "14:00", "18:05", "20:30"]) {
        const T = toMin(t);
        const rows = kameariGroups(data, from, T, 6, O);
        if (A && !table) { assert.deepEqual(rows, [], `${k} ${from}: 時刻表が無いのに候補が出た`); continue; }
        for (let i = 1; i < rows.length; i++) assert.ok(rows[i].arr >= rows[i - 1].arr, `${k} ${from} ${t}: 早く着く順やない`);
        for (const c of [...rows, ...rows.flatMap(c => c.same || [])]) {
          cards++;
          const [train, walk, busLeg] = c.legs;
          assert.equal(c.legs.length, 3, `${k} ${from} ${t}: 区間は 電車→歩き→バス の3つ`);
          assert.ok(c.kind === "bus" && /青砥からバス$/.test(c.via), `${k} ${from} ${t}: ${c.kind} ${c.via}`);
          assert.ok(!train.walk && train.to === "青砥" && walk.walk && busLeg.to === "亀有駅" && /京成バス/.test(busLeg.line), `${k} ${from} ${t}: ${train.to}→${busLeg.to}`);
          assert.ok(c.dep >= T && c.dep === train.dep && c.arr === busLeg.arr, `${k} ${from} ${t}`);
          assert.ok(train.arr > train.dep && train.arr - train.dep <= 120, `${k} ${from} ${t}: 乗っている時間 ${train.arr - train.dep}分`);
          assert.ok(busLeg.dep - train.arr >= walk.minutes, `${k} ${from} ${t}: 青砥 ${fmt(train.arr)}着 → バス ${fmt(busLeg.dep)}発 は歩き ${walk.minutes}分より短い`);
          assert.equal(transferCount(c), 1, `${k} ${from} ${t}: 乗り換えは青砥の1回だけ`);
          assert.ok(!c.legs.some(l => /^(常磐線|千代田線|山手線|京浜東北線|東海道線|上野東京ライン)/.test(l.line || "")), `${k} ${from} ${t}: JRの区間がある`);
          const no = train.x.trainNo;
          if (A) {
            // 乗る電車は、その駅の時刻表にある電車で、行き先が青砥か青砥より先。青砥に着く時刻は、青砥を出る時刻か、青砥止まりなら京成立石発＋3分
            assert.equal(train.from, A.from);
            const row = table.trains.find(x => x.trainNo === no && toMin(x.time) === train.dep);
            assert.ok(row, `${k} ${from} ${t}: ${fmt(train.dep)}発（${no}）が時刻表に無い`);
            assert.ok(["青砥", "京成高砂", "印旛日本医大", "成田空港", "印西牧の原", "芝山千代田", "京成佐倉", "京成成田", "宗吾参道", "京成津田沼", "京成臼井", "東成田", "京成小岩", "新鎌ヶ谷"].includes(row.dest), `${k} ${from} ${t}: ${row.dest}行きは青砥まで行かない`);
            const a = timeAt(data.keiseiAotoDown, no, train.dep, 120), ts = timeAt(data.keiseiTateishiDown, no, train.dep, 120);
            assert.equal(train.arr, a !== undefined ? a : ts + 3, `${k} ${from} ${t}: 青砥に着く時刻`);
            assert.equal(!!train.x.est, a === undefined, `${k} ${from} ${t}: 青砥止まりの電車だけ「目安」`);
          } else {
            assert.equal(train.from, from === "narita1" ? "成田空港第1ターミナル" : "成田空港第2・3ターミナル");
            assert.ok(!/ライナー/.test(train.line), `${k} ${from} ${t}: ライナーは出さない`);
            assert.equal(train.arr, aotoUp.get(no), `${k} ${from} ${t}: 青砥に着く時刻`);
          }
        }
      }
      if (!A || table) assert.ok(cards >= 10, `${k} ${from}: カードが少ない ${cards}`);
    }
    // 何も付けない呼び方（前からの計算）では、川崎・成田空港にJR経由の道も出る（残してある）
    assert.ok(kameariGroups(data, "kawasaki", toMin("18:05"), 6).some(c => c.kind === "jr"));
    assert.ok(kameariGroups(data, "narita2", toMin("18:05"), 6).some(c => c.kind === "jr"));
  }
});

// ---- 子豚ダッシュ（亀有⇄新橋。夏目さん 2026-11-14）----
import { kobutaCandidates, routeGroup, KOBUTA_PAY_MIN } from "../engine.js";
test("子豚ダッシュ：JRだけ／西日暮里のスイッチが効き、両方「はい」なら西日暮里はJRだけより10分以上早いときだけ出る（行き・帰り、平日・土休日）", () => {
  for (const k of ["weekday", "holiday"]) {
    const dataIki = fullData(k), dataBack = homeData(k);
    for (const t of ["6:30", "8:00", "12:14", "17:40", "21:30"]) {
      for (const [dir, data] of [["iki", dataIki], ["back", dataBack]]) {
        const jrOnly = kobutaCandidates(data, dir, toMin(t), 6, { jr: true, nishi: false });
        assert.ok(jrOnly.length >= 1, `${k} ${dir} ${t}: JRだけで出えへん`);
        for (const c of jrOnly) assert.equal(c.group, "jr", `${k} ${dir} ${t}: ${c.via}`);
        for (const c of jrOnly) assert.ok(!c.legs.some(l => l.from === "西日暮里" || l.to === "西日暮里"), `${k} ${dir} ${t}: ${c.via}`);
        const nishiOnly = kobutaCandidates(data, dir, toMin(t), 6, { jr: false, nishi: true });
        for (const c of nishiOnly) assert.equal(c.group, "nishi", `${k} ${dir} ${t}: ${c.via}`);
        const bestJr = kobutaCandidates(data, dir, toMin(t), 40, { jr: true, nishi: false })[0].arr;
        for (const c of kobutaCandidates(data, dir, toMin(t), 6, { jr: true, nishi: true })) {
          if (c.group !== "nishi") continue;
          assert.ok(c.arr <= bestJr - KOBUTA_PAY_MIN, `${k} ${dir} ${t}: ${c.via} が10分以上早くないのに出た`);
          assert.equal(c.faster, bestJr - c.arr);
        }
        assert.equal(kobutaCandidates(data, dir, toMin(t), 6, { jr: false, nishi: false }).length, 0);
        for (const c of kobutaCandidates(data, dir, toMin(t), 6, { jr: true, nishi: true, bus: true, metro: true })) assert.equal(c.group, routeGroup(c));
      }
    }
  }
});

// ---- 子豚ダッシュの「乗り換え1回に限る？」「乗り換えは2分以上」（夏目さん 2026-11-17）----
import { rideCount, withMinTransfer } from "../engine.js";
test("子豚ダッシュ：「乗り換え1回に限る？」＝はいなら乗り換え1回の道だけ、「乗り換えは2分以上」＝はいなら歩き以外の乗り換えは全部2分以上（行き・帰り、平日・土休日）", () => {
  let twoSeen = 0, oneSeen = 0, dashSeen = 0, min2Seen = 0;
  const all = { jr: true, nishi: true, bus: true, metro: true };
  for (const k of ["weekday", "holiday"]) {
    const dataIki = fullData(k), dataBack = homeData(k);
    for (const t of ["6:30", "8:00", "12:14", "17:40", "21:30"]) {
      for (const [dir, data] of [["iki", dataIki], ["back", dataBack]]) {
        for (const c of kobutaCandidates(data, dir, toMin(t), 6, all)) {
          if (rideCount(c) >= 2) twoSeen++;
          for (const l of c.legs.slice(1)) if (!l.walk && !l.afterWalk && typeof l.tmin === "number" && l.tmin < 2) dashSeen++;   // 最初の乗り物は乗り換えやない
        }
        const one = kobutaCandidates(data, dir, toMin(t), 6, { ...all, one: true });
        for (const c of one) assert.ok(rideCount(c) <= 1, `${k} ${dir} ${t}: ${c.via} は乗り換え${rideCount(c)}回`);
        oneSeen += one.length;
        for (const c of kobutaCandidates(data, dir, toMin(t), 6, { ...all, min2: true })) {
          min2Seen++;
          for (const l of c.legs.slice(1)) {
            if (l.walk || l.afterWalk || typeof l.tmin !== "number") continue;
            assert.ok(l.tmin >= 2, `${k} ${dir} ${t}: ${c.via} ${l.from} の乗り換えが ${l.tmin}分で計算`);
            if (typeof l.gap === "number") assert.ok(l.gap >= 2, `${k} ${dir} ${t}: ${c.via} ${l.from} 使える時間 ${l.gap}分`);
          }
        }
      }
    }
  }
  assert.ok(twoSeen > 0, "乗り換え2回の道が1つも出ていない（スイッチの効き目を確かめられへん）");
  assert.ok(oneSeen > 0 && min2Seen > 0, "スイッチを「はい」にしたら1つも出えへん");
  assert.ok(dashSeen > 0, "ダッシュ（1分以下）の乗り換えが1つも出ていない（スイッチの効き目を確かめられへん）");
  // 歩きの分数はそのまま、ほかは2分以上
  for (const x of withMinTransfer(fullData("weekday"), 2).transfers.transfers) assert.ok(x.walk ? x.minutes >= 3 : x.minutes >= 2, x.id);
});

// ---- 乗る番線・宇都宮線と高崎線・ゴールデンとプラチナ（夏目さん 2026-12-09）----
import { attachPlatforms, kobutaGolden, kobutaMedal, trainOrigin, utlLineName, GOLD_GAP } from "../engine.js";
// アプリと同じ形のデータ（行き・帰りの両方の表と、番線の決まり・列車ごとの番線）
function allData(k) {
  return attachPlatforms({
    ...fullData(k), ...homeData(k), platforms: load("platforms.json"),
    utlSouth: loadOpt(`jr-utl-south-${k}.json`), tokaidoDown: loadOpt(`jr-tokaido-down-${k}.json`),
    platKitasenjuUp: loadOpt(`jr-platforms-kitasenju-joban-up-${k}.json`),
  });
}
const JR = /^(山手線|京浜東北線|常磐線|上野東京ライン|宇都宮線|高崎線|千代田線)/;
test("番線：JRの列車ページで確かめた番線と合う（品川・東京・上野）、決まった番線（新橋・日暮里・西日暮里・亀有・北千住の千代田線）が付く", () => {
  for (const k of ["weekday", "holiday"]) {
    const d = allData(k);
    // 上野東京ライン 北行の東京・上野の番線は、同じ列車番号の東海道線の表から写す（JR東日本の列車ページ：1584E・1894E とも 品川6・東京7・上野5）
    if (k === "weekday") for (const no of ["1584E", "1894E"]) {
      const t = d.utlNorth.trains.find(x => x.no === no);
      assert.ok(t, no + " が上野東京ライン 北行の表にあらへん");
      assert.equal(t.platform["東京番線"], "7", no + " 東京");
      assert.equal(t.platform["上野番線"], "5", no + " 上野");
    }
    const want = { "新橋|山手線 内回り": "5", "新橋|京浜東北線 北行": "6", "新橋|宇都宮線": "2", "新橋|高崎線": "2", "新橋|常磐線": "2",
      "東京|山手線 内回り": "4", "東京|京浜東北線 北行": "3", "品川|山手線 内回り": "1", "品川|京浜東北線 北行": "4", "品川|宇都宮線": "6", "品川|高崎線": "6",
      "日暮里|山手線 外回り": "10", "日暮里|京浜東北線 南行": "9", "上野|山手線 外回り": "3", "上野|京浜東北線 南行": "4", "西日暮里|山手線 外回り": "2", "西日暮里|京浜東北線 南行": "1",
      "亀有|常磐線各駅停車": "2", "北千住|千代田線": "2", "西日暮里|千代田線": "2" };
    const seen = new Set();
    let jrLegs = 0, withPl = 0;
    const check = c => {
      for (const l of c.legs) {
        if (l.walk || !JR.test(l.line)) continue;
        jrLegs++; if (l.pl) withPl++;
        for (const [key, pl] of Object.entries(want)) {
          const [st, line] = key.split("|");
          if (l.from === st && l.line.startsWith(line)) { assert.equal(l.pl, pl, `${k} ${st} ${l.line} の番線`); seen.add(key); }
        }
        if (l.from === "上野" && /^常磐線/.test(l.line)) assert.ok(/^\d+$/.test(l.pl || ""), `${k} 上野の常磐線 ${fmt(l.dep)} に番線が無い`);
      }
    };
    for (const t of ["6:30", "8:00", "12:14", "17:40", "21:30"]) {
      for (const dir of ["iki", "back"]) for (const c of kobutaCandidates(d, dir, toMin(t), 20, { jr: true, nishi: true })) check(c);
      for (const o of ["tokyoFast", "shinagawaFast", "tokyoCheap", "shinagawaCheap"]) for (const c of kameariCandidates(d, o, toMin(t), 6)) check(c);
    }
    for (const key of ["新橋|山手線 内回り", "新橋|京浜東北線 北行", "新橋|常磐線", "上野|山手線 外回り", "亀有|常磐線各駅停車", "北千住|千代田線"]) assert.ok(seen.has(key), `${k} ${key} の乗り方が出てこず、番線を確かめられへん`);
    assert.ok(withPl / jrLegs > 0.95, `${k} JRの乗り方で番線が付いたのは ${withPl}/${jrLegs}`);
  }
});
test("北千住の常磐線快速 上りの番線は列車ごと（JRの列車ページ：8:01発＝2番線、8:05発＝3番線、12:00発＝2番線。取り込み前は「2か3」）", () => {
  const d = allData("weekday");
  const ks = new Map(d.jrRapidUp.trains.filter(t => isTime(t.times["北千住"])).map(t => [t.times["北千住"], t]));
  if (!d.platKitasenjuUp) {
    assert.equal(d.platforms.fixed["642u"]["北千住"].pl, "2か3");
    return;
  }
  // 8:12発は成田始発（成田線から直通する列車。JRの列車ページで3番線。2026-12-09 の取り込み直しで入った）
  for (const [time, pl] of [["8:01", "2"], ["8:05", "3"], ["12:00", "2"], ["8:12", "3"]]) assert.equal(ks.get(time).platform["北千住番線"], pl, "北千住 " + time);
});
test("宇都宮線・高崎線（上野東京ライン）も候補に入る：子豚ダッシュ帰り・東京品川からの帰り（上野で常磐線）、子豚ダッシュ行き（上野で乗り換え）", () => {
  assert.equal(utlLineName("小金井"), "宇都宮線"); assert.equal(utlLineName("籠原"), "高崎線"); assert.equal(utlLineName("上野"), "上野東京ライン");
  for (const k of ["weekday", "holiday"]) {
    const d = allData(k);
    const vias = new Set();
    for (const t of ["6:30", "8:00", "12:14", "17:40", "21:30"]) {
      for (const c of kobutaCandidates(d, "back", toMin(t), 40, { jr: true })) vias.add("back:" + c.via);
      for (const o of ["tokyoFast", "shinagawaCheap"]) for (const c of kameariCandidates(d, o, toMin(t), 20)) vias.add(o + ":" + c.via);
      for (const c of kobutaCandidates(d, "iki", toMin(t), 40, { jr: true })) {
        vias.add("iki:" + c.via);
        // 上野で乗り換える上野東京ラインは、宇都宮線・高崎線から来る電車（常磐線の直通は北千住からそのまま乗る道で出る）
        for (const l of c.legs) if (l.from === "上野" && /上野東京ライン/.test(l.line)) assert.ok(!/常磐線/.test(l.line), l.line);
      }
    }
    for (const v of ["back:宇都宮線・高崎線（上野東京ライン） → 上野で常磐線 → 北千住で千代田線", "tokyoFast:宇都宮線・高崎線（上野東京ライン） → 上野で常磐線 → 北千住で千代田線",
      "shinagawaCheap:宇都宮線・高崎線（上野東京ライン） → 上野で常磐線 → 北千住で千代田線", "iki:北千住で快速 → 上野で上野東京ライン（宇都宮線・高崎線から来る電車）"]) assert.ok(vias.has(v), `${k} ${v} が出えへん`);
  }
});
test("ゴールデンパターン（北千住の乗り換えだけ・2〜5分）とプラチナ（行き＝取手始発・成田始発、帰り＝成田行き・取手行き）", () => {
  // 始発駅：JRの列車ページ（730H・1188H＝取手始発、1132M＝土浦始発）と、642u1 の「始発」の行（580H＝成田）で確かめた
  const up = load("jr-joban-rapid-up-weekday.json");
  const org = no => trainOrigin(up, up.trains.find(t => t.no === no));
  assert.equal(org("730H"), "取手"); assert.equal(org("1188H"), "取手"); assert.equal(org("580H"), "成田"); assert.equal(org("1132M"), null);
  for (const k of ["weekday", "holiday"]) {
    const d = allData(k);
    for (const dir of ["iki", "back"]) {
      const list = kobutaGolden(d, dir, toMin("5:00"), 400);
      assert.ok(list.length >= 10, `${k} ${dir}: ゴールデンが ${list.length} 本しかない`);   // 2612版：平日 行き29・帰り32、土休日 行き18・帰り29
      let plat = 0;
      for (const c of list) {
        assert.equal(c.legs.length, 2);
        const [a, b] = c.legs, gap = b.dep - a.arr;
        assert.ok(gap >= GOLD_GAP[0] && gap <= GOLD_GAP[1], `${k} ${dir} ${fmt(c.dep)}: 乗り換え${gap}分`);
        assert.deepEqual([a.from, a.to, b.to], dir === "iki" ? ["亀有", "北千住", "新橋"] : ["新橋", "北千住", "亀有"]);
        const empty = dir === "iki" ? ["取手", "成田"].includes(b.x.origin) : ["成田", "取手"].includes(a.dest);
        assert.equal(c.medal, empty ? "platinum" : "gold", `${k} ${dir} ${fmt(c.dep)}`);
        assert.equal(kobutaMedal(c, dir), c.medal);
        if (c.medal === "platinum") plat++;
      }
      assert.ok(plat >= 2, `${k} ${dir}: プラチナが ${plat} 本しかない`);   // 2612版：平日 行き13・帰り8、土休日 行き6・帰り3
    }
  }
  // 答え合わせ（平日・JR 2612版）：行き 亀有8:00→北千住8:07、8:12発の成田始発 品川行き（乗り換え5分）→新橋8:36＝プラチナ
  //                                帰り 新橋18:13発 成田行き→北千住18:40、18:43発 千代田線 柏行き（乗り換え3分）→亀有18:50＝プラチナ
  const d = allData("weekday");
  const iki = kobutaGolden(d, "iki", toMin("8:00"), 5)[0];
  assert.deepEqual([fmt(iki.dep), fmt(iki.legs[1].dep), fmt(iki.arr), iki.medal, iki.legs[1].x.origin], ["8:00", "8:12", "8:36", "platinum", "成田"]);
  const back = kobutaGolden(d, "back", toMin("18:10"), 5)[0];
  assert.deepEqual([fmt(back.dep), fmt(back.legs[1].dep), fmt(back.arr), back.medal, back.legs[0].dest], ["18:13", "18:43", "18:50", "platinum", "成田"]);
  // 3つ以上乗る道や、北千住以外で乗り換える道はゴールデンにならない
  for (const c of kobutaCandidates(d, "back", toMin("18:00"), 20, { jr: true })) if (c.legs.length !== 2) assert.equal(kobutaMedal(c, "back"), null);
});

// ---- 着く時刻が同じ行き方を1枚のカードにまとめる（夏目さん 2026-12-09 19:15）----
import { kobutaGroups, kameariGroups, groupSameArrival, comfortLevel } from "../engine.js";
test("まとめ方の決まり：選ぶ理由が無い行き方を除く、着く時刻が同じものは1つに、見出しはゴールデン・プラチナか、いちばん遅く出るもの", () => {
  // 作り物の候補。rides＝乗り換えの回数、gaps＝各乗り換えに使える時間（分）
  const mk = (name, dep, arr, gaps, group = "jr") => ({ name, dep, arr, group,
    legs: [{ from: "A", to: "B", dep, arr: dep + 5 }, ...gaps.map((gap, i) => ({ from: "B" + i, to: "C" + i, dep: dep + 10 + i, arr: arr, gap, tmin: 2 }))] });
  const A = mk("A", 10, 50, [1]);          // いちばん遅く出る。乗り換え1回（1分）
  const B = mk("B", 5, 50, [7, 7]);        // 早く出る。乗り換え2回だが、どちらも7分使える
  const C = mk("C", 7, 50, [2, 7]);        // A より早く出て、乗り換えも多く、使える時間も短いところがある → 出す理由が無い
  const D = mk("D", 3, 60, [9]);           // A より早く出て、遅く着く → 出す理由が無い
  const P = mk("P", 9, 50, [9], "pay");    // 運賃がかかる道。定期券で乗れる A より早く出て、着く時刻は同じ
  const names = g => g.map(c => c.name + (c.same.length ? "[" + c.same.map(a => a.name).join(",") + "]" : ""));
  const o = { classOf: c => c.group, prune: true };
  assert.deepEqual(names(groupSameArrival([A, B, C, D], 6, o)), ["A[B]"]);
  // 除かないとき（亀有へ帰る・帰り 品川・東京から）は、遅く着く D も別のカードとして残る
  assert.deepEqual(names(groupSameArrival([A, B, C, D], 6, { classOf: c => c.group })), ["A[B]", "D"]);
  // ゴールデン・プラチナは、遅く出るものがほかにあっても見出しになる。遅く出るものは「ほかの乗り方」に回る
  assert.deepEqual(names(groupSameArrival([A, B, C, D], 6, { ...o, medalOf: c => (c.name === "B" ? "gold" : null) })), ["B[A]"]);
  // 運賃がかかる道は、区分が違うので別のカード。定期券で乗れる道より良いところが無ければ出さない（over）
  assert.deepEqual(names(groupSameArrival([A, B, P], 6, o)), ["A[B]", "P"]);
  assert.deepEqual(names(groupSameArrival([A, B, P], 6, { ...o, over: (y, x) => y === "jr" && x !== "jr" })), ["A[B]"]);
  // ゆっくり乗り換えられるか：どの乗り換えにも4分以上
  assert.equal(comfortLevel(A), 0); assert.equal(comfortLevel(B), 1); assert.equal(comfortLevel(C), 0);
});
test("子豚ダッシュ：着く時刻が同じ行き方は1枚にまとめる（答え合わせ：夏目さんの画面 2026-12-09 19:12、平日・JR 2612版）", () => {
  const d = allData("weekday");
  // 「乗り換えは2分以上＝はい」。前は 19:25・19:22・19:17・19:13・19:12発（どれも亀有 20:02着）のカードが5枚並んでいた
  const g = kobutaGroups(d, "back", toMin("19:12"), 6, { jr: true, min2: true });
  assert.deepEqual(g.map(c => fmt(c.dep) + "→" + fmt(c.arr)), ["19:14→19:50", "19:25→20:02", "19:32→20:07", "19:40→20:13", "19:49→20:25", "19:59→20:36"]);
  assert.deepEqual(g.map(c => kobutaMedal(c, "back")), ["platinum", null, null, "platinum", null, "gold"]);
  // 20:02着のカード：見出しは 19:25発（高崎線。上野の乗り換え2分）。ほかの乗り方は 19:17発（山手線。上野の乗り換え7分）だけ。
  // 19:22発（上野の乗り換え2分）は 19:25発より良いところが無く、19:13・19:12発は 19:14発（19:50着）のほうが遅く出て早く着くので出さない
  assert.deepEqual(g[1].same.map(c => fmt(c.dep) + " " + c.legs[0].line.replace(/（新橋から）/, "")), ["19:17 山手線 内回り"]);
  assert.equal(g[1].same[0].legs[1].gap, 7);
  // スイッチが初めのまま（乗り換え1分のダッシュあり）なら、20:02着の見出しは 19:32発の常磐線（北千住の乗り換え1分）
  const g0 = kobutaGroups(d, "back", toMin("19:12"), 6, { jr: true });
  assert.deepEqual([fmt(g0[1].dep), fmt(g0[1].arr), g0[1].same.map(c => fmt(c.dep)).join()], ["19:32", "20:02", "19:17"]);
  // 行き 19:11：19:52着は、プラチナ（19:16発・成田始発・乗り換え5分）が見出し。あとから出る 19:22発（乗り換え1分）は「ほかの乗り方」
  const gi = kobutaGroups(d, "iki", toMin("19:11"), 6, { jr: true });
  assert.deepEqual([fmt(gi[0].dep), fmt(gi[0].arr), kobutaMedal(gi[0], "iki"), gi[0].same.map(c => fmt(c.dep)).join()], ["19:16", "19:52", "platinum", "19:22"]);
});
test("子豚ダッシュ：まとめた候補は決まりを守る（6つまで・早く着く順・着く時刻が重ならない・ゴールデンとプラチナが消えない・全部たどったときと同じ）", () => {
  const sig = c => c.group + "|" + c.dep + "|" + c.arr;
  const rank = (c, dir) => ({ platinum: 2, gold: 1 }[kobutaMedal(c, dir)] || 0);
  const optsList = [{ jr: true }, { jr: true, min2: true }, { jr: true, nishi: true, one: true }, { jr: true, nishi: true, bus: true, metro: true }];
  for (const k of ["weekday", "holiday"]) {
    const d = allData(k);
    for (const dir of ["iki", "back"]) for (const t of ["6:10", "7:30", "8:47", "12:14", "17:45", "19:12", "21:40", "23:40"]) for (const o of optsList) {
      const where = `${k} ${dir} ${t} ${JSON.stringify(o)}`;
      const g = kobutaGroups(d, dir, toMin(t), 6, o);
      assert.ok(g.length <= 6, where);
      const seen = new Set();
      g.forEach((c, i) => {
        assert.ok(c.dep >= toMin(t), where);
        if (i) assert.ok(g[i - 1].arr < c.arr || (g[i - 1].arr === c.arr && g[i - 1].dep >= c.dep), `${where}: 早く着く順になってへん`);
        assert.ok(!seen.has(c.arr + "|" + c.group), `${where}: 着く時刻が同じカードが2枚ある（${fmt(c.arr)}）`);
        seen.add(c.arr + "|" + c.group);
        assert.ok(c.same.length <= 3, where);
        for (const a of c.same) {
          assert.deepEqual([a.arr, a.group], [c.arr, c.group], where);
          // ほかの乗り方は、見出しより「遅く出られる」「乗り換えが少ない」「乗り換えに使える時間が長い」のどれか
          assert.ok(a.dep > c.dep || rideCount(a) < rideCount(c) || comfortLevel(a) > comfortLevel(c), `${where}: ${fmt(a.dep)}発に良いところが無い`);
        }
      });
      // 200分先まで全部たどったときと同じ（朝早くなどで、200分では6つに足りないときは、頭の部分が同じ）
      const full = kobutaGroups(d, dir, toMin(t), 6, { ...o, spanMin: 200 });
      const str = x => x.map(c => sig(c) + "[" + c.same.map(sig).join(",") + "]").join(" ; ");
      assert.ok(str(g) === str(full) || (full.length < 6 && str(g).startsWith(str(full))), `${where}\n 今: ${str(g)}\n 全: ${str(full)}`);
      if (!g.length) { assert.equal(kobutaCandidates(d, dir, toMin(t), 6, o).length, 0, where); continue; }
      // いちばん早く着く時刻は、まとめる前（kobutaCandidates）と同じ
      assert.equal(g[0].arr, kobutaCandidates(d, dir, toMin(t), 6, o)[0].arr, where);
      // ゴールデン・プラチナが出てへんのは、同じ時刻に着く、同じかそれ以上の印の乗り方（あとから出る）が見出しのときだけ
      const shown = new Set(g.flatMap(c => [sig(c), ...c.same.map(sig)]));
      const last = g.length === 6 ? g[5].arr : Infinity;
      for (const c of kobutaGroups(d, dir, toMin(t), 6, { ...o, spanMin: 200, raw: true })) {
        if (c.arr >= last || !rank(c, dir) || shown.has(sig(c))) continue;
        assert.ok(g.some(h => h.arr === c.arr && h.group === c.group && rank(h, dir) >= rank(c, dir) && h.dep > c.dep), `${where}: ${fmt(c.dep)}→${fmt(c.arr)} のゴールデン・プラチナが出てへん`);
      }
    }
  }
});
test("亀有へ帰る／帰り 品川・東京から：着く時刻が同じ行き方（JR経由どうし・バス経由どうし）は1枚にまとめる", () => {
  for (const k of ["weekday", "holiday"]) {
    const d = allData(k);
    for (const origin of ["shimbashi", "kawasaki", "narita2", "tokyo", "tokyoFast", "shinagawaFast", "tokyoCheap", "shinagawaCheap"]) for (const t of ["7:30", "12:14", "18:00", "22:30"]) {
      const where = `${k} ${origin} ${t}`;
      const g = kameariGroups(d, origin, toMin(t), 6);
      const old = kameariCandidates(d, origin, toMin(t), 6);
      assert.ok(g.length <= 6, where);
      assert.equal(g.length > 0, old.length > 0, where);
      if (!g.length) continue;
      assert.equal(g[0].arr, old[0].arr, `${where}: いちばん早く着く時刻が、まとめる前と違う`);
      const seen = new Set();
      for (const c of g) {
        assert.ok(!seen.has(c.arr + "|" + c.kind), `${where}: 着く時刻が同じカードが2枚ある（${fmt(c.arr)}）`);
        seen.add(c.arr + "|" + c.kind);
        for (const a of c.same) {
          assert.deepEqual([a.arr, a.kind], [c.arr, c.kind], where);
          assert.ok(a.dep > c.dep || rideCount(a) < rideCount(c) || comfortLevel(a) > comfortLevel(c), `${where}: ${fmt(a.dep)}発に良いところが無い`);
        }
      }
      // 川崎・成田は、JR経由とバス経由の両方を必ず1つは出す（まとめる前と同じ決まり）
      if (["kawasaki", "narita2"].includes(origin)) for (const kind of ["jr", "bus"]) assert.equal(g.some(c => c.kind === kind), old.some(c => c.kind === kind), `${where}: ${kind}`);
    }
  }
});
