#!/usr/bin/env python3
"""列車ごとに番線が変わる駅の「各列車の番線」を取り込んで data/jr-platforms-*.json に保存する（夏目さん 2026-12-09）。

JRの縦の時刻表（fetch_jr.py）には上野・東京しか番線の行が無い。北千住の常磐線快速 上りは、列車によって2番線と3番線が
入れ替わる（JRの各列車のページで確かめた：8:01発 1132M＝2番線、8:05発 730H＝3番線、12:00発 1188H＝2番線）ので、
駅時刻表 → 各列車のページ（停車駅一覧）の「番線」を1本ずつ読む。

使い方:
  python3 scripts/fetch_jr_platforms.py          # 全部（平日・土休日）
  python3 scripts/fetch_jr_platforms.py weekday  # 平日だけ

出典: https://timetables.jreast.co.jp/ の駅時刻表（例 北千住 tt0571/0571020.html）→ 各時刻のリンク先（列車の停車駅一覧ページ）
サイトに負荷をかけへんように、1ページごとに1秒あける（1日あたり140本ほど）。
"""
import json, re, sys, time, datetime, os
from urllib.parse import urljoin

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch_jr import get, strip, current_version            # 同じ取り方・文字の掃除・版の読み方を使う
from fetch_jr_shinagawa import parse_station_page, parse_train_page

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://timetables.jreast.co.jp/"
# 名前 → (駅時刻表の番号の頭, {平日/土休日: 駅時刻表の番号}, 番線を読む駅, 見出しに入っているはずの言葉, 題名)
TARGETS = {
    "kitasenju-joban-up": ("tt0571", {"weekday": "0571020", "holiday": "0571021"}, "北千住", ["北千住", "品川方面"],
                           "北千住駅 常磐線快速（上野東京ライン） 上野・東京・品川方面（上り）の各列車の番線"),
}


def heading(page):
    m = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S) or re.search(r'<title>(.*?)</title>', page, re.S)
    return strip(m.group(1)) if m else ""


# 取り込み方の版。上げると、週1チェック（check_updates.py）が「取り込み直しが要る」と言う
PARSER = 2


def platform_at(page, station):
    """列車のページから、その駅の番線。成田線から直通する列車のページは、成田線の列（834M など）と常磐線の列（754H など）が
    1つの行に並んでいて、最初の番線の欄（成田線の列）は空になる。空でない番線の欄を使う（2026-12-09、PARSER 2）。"""
    for row in re.findall(r'<tr class="time">(.*?)</tr>', page, re.S):
        th = re.search(r'<th class="time">(.*?)</th>', row, re.S)
        if not th or strip(th.group(1)) != station:
            continue
        pls = [strip(x).translate(str.maketrans("０１２３４５６７８９", "0123456789")) for x in re.findall(r'<td class="platform">(.*?)</td>', row, re.S)]
        pls = [x for x in pls if x]
        return pls[0] if pls else None
    return None


def train_no(page):
    m = re.search(r'<th>列車番号</th>\s*<td[^>]*>(.*?)</td>', page, re.S)
    return strip(m.group(1)) if m else ""


def main(argv):
    kinds = [a for a in argv if a in ("weekday", "holiday")] or ["weekday", "holiday"]
    ver = current_version()
    print("JR東日本 時刻表の版:", ver)
    for name, (tt, ids, station, words, title) in TARGETS.items():
        for kind in kinds:
            url = f"{BASE}{ver}/timetable/{tt}/{ids[kind]}.html"
            page = get(url)
            head = heading(page)
            if not all(w in page for w in words):
                raise RuntimeError(f"{name} {kind}: 駅時刻表の見出しが思っていたのと違う（{head}）。番号が変わったかも: {url}")
            entries = parse_station_page(page, url)
            trains = []
            for h, m, train, dest, misc, turl in entries:
                tp = get(turl)
                info = parse_train_page(tp, turl)
                time.sleep(1)
                stop = next((s for s in info["stops"] if s["station"] == station), None)
                pl = platform_at(tp, station)
                trains.append({
                    "time": f"{h}:{m:02d}",
                    "type": train.replace("無印", "").replace(",", ""),
                    "destMark": dest.replace("無印", ""),
                    "misc": misc,
                    "no": train_no(tp),
                    "days": info["days"],
                    "platform": pl,
                    "dep": stop["dep"] if stop else None,
                    "url": turl,
                })
                print(f"  {name} {kind} {h}:{m:02d} {trains[-1]['no']} {station} {trains[-1]['platform']}番線")
            data = {
                "meta": {
                    "title": title + ("（平日）" if kind == "weekday" else "（土休日）"),
                    "heading": head,
                    "station": station,
                    "parser": PARSER,
                    "sources": [{"name": "JR東日本 時刻表 " + head + "（各列車の停車駅一覧ページの番線）", "url": url, "version": ver}],
                    "imported": datetime.date.today().isoformat(),
                    "note": "time は駅時刻表の発車時刻、platform はその列車のページに書いてある番線。engine.js が縦の時刻表の同じ駅の時刻と結ぶ。",
                },
                "trains": trains,
            }
            path = os.path.join(ROOT, "data", f"jr-platforms-{name}-{kind}.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=0)
            n = sum(1 for t in trains if t["platform"])
            print(f"→ data/jr-platforms-{name}-{kind}.json: {len(trains)} 本（番線あり {n} 本）")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
