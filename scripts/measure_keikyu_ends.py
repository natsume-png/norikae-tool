#!/usr/bin/env python3
"""京急久里浜線の「終点の1つ手前の駅を出てから、終点に着くまで」の分を測って、data/keikyu-kurihama-ends.json に書く。

なぜ要るか（夏目さん 2026-12-10 14:50）:
  「青砥経由」の行きの画面に、青砥始発の電車が終点の駅（三崎口・京急久里浜）に着く時刻を出したい。
  ところが、終点に着く時刻は、駅探の駅時刻表（その駅を出る時刻の表）には載っていない。

どう測るか:
  逆向き（上り）の時刻表で、「終点の駅を出る時刻」と「1つ手前の駅を出る時刻」を、同じ列車番号どうしでくらべ、差（分）を数える。
  いちばん多かった差を、下りの「1つ手前の駅を出てから終点に着くまでの分」の目安にする。
  上りの差には、1つ手前の駅に止まっている時間（数十秒）が入るので、ほんとうに走る時間より少し長めに出ることがある。
  画面には「目安」と書く。成田空港第1ターミナルの「空港第2ビル発＋3分」と同じ考え方。

使い方:
  python3 scripts/measure_keikyu_ends.py
  （路線のコードは fetch_ekitan.py が探して scripts/ekitan-lines.json に覚えたものを使う。まだなら、ここで探す）

決まり（fetch_ekitan.py と同じ）: 「?」付きのURLは使わない。1ページごとに 1.5 秒あける。
"""
import json, os, sys, time, datetime, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch_ekitan

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "keikyu-kurihama-ends.json")
LINE = "kurihama"
# 京急久里浜線の駅（堀ノ内=0 から数えた番号の順）
STATIONS = ["堀ノ内", "新大津", "北久里浜", "京急久里浜", "YRP野比", "京急長沢", "津久井浜", "三浦海岸", "三崎口"]
# (終点の駅, 1つ手前の駅)
PAIRS = [("三崎口", "三浦海岸"), ("京急久里浜", "北久里浜")]


def minutes(t):
    h, m = t.split(":")
    return int(h) * 60 + int(m)


def up_table(station):
    """その駅の上り（堀ノ内・品川のほうへ行く電車）の時刻表を読む。
    方面の呼び名が分からないので、行き先で見分ける：その駅より先（三崎口のほう）の駅へ行く電車が1本も無い表が上り。"""
    idx = STATIONS.index(station)
    url = f"{fetch_ekitan.BASE}{fetch_ekitan.line_code(LINE)}-{idx}/d1"
    page = fetch_ekitan.get(url)
    time.sleep(1.5)
    got = fetch_ekitan.station_of(page)
    if got != station:
        raise RuntimeError(f"駅の名前がちがう（ページは「{got}」、ほしいのは「{station}」）: {url}")
    beyond = set(STATIONS[idx + 1:])
    tabs, tables = fetch_ekitan.direction_tabs(page)
    ups = []
    for label, tbl in zip(tabs, tables):
        p = fetch_ekitan.parse_table(page, tbl, label)
        if p["trains"] and not ({t["dest"] for t in p["trains"]} & beyond):
            ups.append(p)
    if len(ups) != 1:
        raise RuntimeError(f"{station}: 上りの表を1つに決められへん（ページにある方面: {tabs}。上りらしい表 {len(ups)} 個）: {url}")
    return ups[0], url


def measure(end, prev):
    """(終点の駅, 1つ手前の駅) → 上りで「終点を出てから、1つ手前の駅を出るまで」の分の数え上げ"""
    pe, ue = up_table(end)
    pp, up = up_table(prev)
    at_end = {t["trainNo"]: minutes(t["time"]) for t in pe["trains"] if t["trainNo"]}
    counts = collections.Counter()
    for t in pp["trains"]:
        if t["trainNo"] in at_end:
            d = minutes(t["time"]) - at_end[t["trainNo"]]
            if 1 <= d <= 10:   # 同じ番号の別の電車（時間が離れている）をまちがって数えないように
                counts[d] += 1
    n = sum(counts.values())
    if n < 10:
        raise RuntimeError(f"{prev}→{end}: くらべられた電車が {n} 本しか無い（{end} {len(pe['trains'])}本、{prev} {len(pp['trains'])}本）")
    most = counts.most_common(1)[0]
    print(f"  {prev} を出てから {end} に着くまで：{most[0]}分（上りで {end}発→{prev}発 をくらべた {n}本のうち {most[1]}本。数え上げ {dict(sorted(counts.items()))}）")
    src = [{"name": f"駅探 {p['station']}駅 {p['line']} {p['direction']}", "url": u,
            "version": f"{p['date'][:4]}-{p['date'][4:6]}-{p['date'][6:]}{p['weekday']} 表示分（{p['day']}ダイヤ）"} for p, u in ((pe, ue), (pp, up))]
    return {"from": prev, "minutes": most[0], "samples": n, "counts": {str(k): v for k, v in sorted(counts.items())}, "dayKind": pe["dayKind"]}, src


def main():
    ends, sources = {}, []
    for end, prev in PAIRS:
        ends[end], src = measure(end, prev)
        sources += [s for s in src if s not in sources]
    data = {
        "meta": {
            "title": "京急久里浜線：終点の1つ手前の駅を出てから、終点に着くまでの分（目安）",
            "sources": sources,
            "imported": datetime.date.today().isoformat(),
            "note": "ends[終点の駅] = { from: 1つ手前の駅, minutes: 目安の分, samples: くらべた電車の本数, counts: 分ごとの本数 }。"
                    "上りの時刻表で「終点を出る時刻」と「1つ手前の駅を出る時刻」の差を同じ列車番号どうしで数え、いちばん多かった分を minutes にした。"
                    "終点に着く時刻の目安＝下りで1つ手前の駅を出る時刻＋minutes。",
        },
        "ends": ends,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"  → data/{os.path.basename(OUT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
