#!/usr/bin/env python3
"""駅探（ekitan.com）の駅時刻表を取り込んで data/ に JSON で保存する。
東京メトロ・都営・京成・京急の公式サイトは自動の読み取りを断る（403 など）ので、駅探のクエリなしページを使う。

使い方:
  python3 scripts/fetch_ekitan.py            # 全部
  python3 scripts/fetch_ekitan.py metro-chiyoda-ayase   # 名前で指定

注意（robots.txt に合わせた決まり）:
  - 「?」付きのURL（?dw= で平日・土休日を切り替える、列車の詳細ページ）は robots.txt で禁止されているので使わない。
  - クエリなしのページは「取得した日（日本時間）」のダイヤが返る。平日に取れば平日、土曜に取れば土曜、休日に取れば休日のデータになる。
    保存先のファイル名は、そのページに表示されている曜日種別（平日／土曜／休日）で決める。
  - 1ページごとに 1.5 秒あける。
"""
import json, re, sys, html, time, datetime, os, urllib.request, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://ekitan.com/timetable/railway/line-station/"

# 名前 → (路線駅コード, 方面番号, 取り込む方面名, 題名)
TARGETS = {
    "metro-chiyoda-ayase":        ("276-1", 2, "代々木上原方面", "東京メトロ千代田線 綾瀬駅 代々木上原方面（綾瀬始発・北綾瀬始発・JR直通の全列車）"),
    "metro-chiyoda-kitasenju-down": ("276-2", 1, "綾瀬方面", "東京メトロ千代田線 北千住駅 綾瀬方面（我孫子・取手・柏・松戸行きが亀有に止まる）"),
    "metro-chiyoda-kitasenju-up": ("276-2", 2, "代々木上原方面", "東京メトロ千代田線 北千住駅 代々木上原方面"),
    "metro-hibiya-kitasenju":     ("273-0", 1, "中目黒方面", "東京メトロ日比谷線 北千住駅 中目黒方面"),
    "metro-hibiya-higashiginza":  ("273-12", 1, "中目黒方面", "東京メトロ日比谷線 東銀座駅 中目黒方面（北千住から来た電車の東銀座発）"),
    "metro-hibiya-ginza":         ("273-13", 1, "中目黒方面", "東京メトロ日比谷線 銀座駅 中目黒方面（北千住から来た電車の銀座発）"),
    "metro-ginza-ginza-shibuya":  ("277-10", 2, "渋谷方面", "東京メトロ銀座線 銀座駅 渋谷方面（新橋へ向かう側）"),
    "metro-ginza-tameike-asakusa": ("277-13", 1, "浅草方面", "東京メトロ銀座線 溜池山王駅 浅草方面（新橋へ向かう側）"),
    "metro-ginza-shimbashi-shibuya": ("277-11", 2, "渋谷方面", "東京メトロ銀座線 新橋駅 渋谷方面（銀座から来る電車の新橋発）"),
    "metro-ginza-shimbashi-asakusa": ("277-11", 1, "浅草方面", "東京メトロ銀座線 新橋駅 浅草方面（溜池山王から来る電車の新橋発）"),
    "toei-asakusa-shimbashi-nishimagome": ("222-9", 1, "西馬込方面", "都営浅草線 新橋駅 西馬込方面（押上・青砥から来る電車の新橋発）"),
    "toei-asakusa-higashiginza-nishimagome": ("222-10", 1, "西馬込方面", "都営浅草線 東銀座駅 西馬込方面（新橋へ向かう側）"),
    "keisei-oshiage-aoto-up":     ("258-5", 1, "泉岳寺方面", "京成押上線 青砥駅 押上・都営浅草線方面（上り）"),
    "keisei-main-aoto-down":      ("254-8", 2, "成田空港方面", "京成本線 青砥駅 成田空港方面（下り。アクセス特急・スカイライナーはスカイアクセス線経由）"),
    "metro-ginza-ginza-asakusa":  ("277-10", 1, "浅草方面", "東京メトロ銀座線 銀座駅 浅草方面（新橋から来た電車の銀座発）"),
    "metro-hibiya-ginza-up":      ("273-13", 2, "北千住方面", "東京メトロ日比谷線 銀座駅 北千住方面"),
    "metro-hibiya-higashiginza-up": ("273-12", 2, "北千住方面", "東京メトロ日比谷線 東銀座駅 北千住方面"),
    "metro-hibiya-minamisenju-up": ("273-1", 2, "北千住方面", "東京メトロ日比谷線 南千住駅 北千住方面（北千住着の目安＝南千住発+2分）"),
    "toei-asakusa-shimbashi-oshiage": ("222-9", 2, "押上方面", "都営浅草線 新橋駅 押上方面（京成押上線直通で青砥へ）"),
    "toei-asakusa-higashiginza-oshiage": ("222-10", 2, "押上方面", "都営浅草線 東銀座駅 押上方面（新橋から来た電車の東銀座発）"),
    "keisei-main-aoto-up":        ("254-8", 1, "京成上野方面", "京成本線 青砥駅 京成上野方面（成田側から来た電車の青砥発。着時刻の代わり）"),
    "keisei-main-nippori-up":     ("254-1", 1, "京成上野方面", "京成本線 日暮里駅 京成上野方面（成田側から来た電車の日暮里発。着時刻の代わり）"),
    "keisei-main-airport2-up":    ("254-41", 1, "京成上野方面", "京成本線 空港第2ビル駅（成田空港第2・3ターミナル） 上り"),
    "keisei-sa-airport2-up":      ("682-6", 1, "京成高砂方面", "京成成田スカイアクセス線 空港第2ビル駅（成田空港第2・3ターミナル） 上り"),
    "keisei-main-airport1-up":    ("254-42", 1, "京成上野方面", "京成本線 成田空港駅（成田空港第1ターミナル） 上り"),
    "keisei-sa-airport1-up":      ("682-7", 1, "京成高砂方面", "京成成田スカイアクセス線 成田空港駅（成田空港第1ターミナル） 上り"),
    "keisei-oshiage-tateishi-down": ("258-4", 2, "青砥方面", "京成押上線 京成立石駅 青砥方面（青砥止まりの電車の青砥着の目安＝立石発+3分）"),
    "keikyu-kawasaki-up":         ("250-14", 1, "泉岳寺方面", "京急本線 京急川崎駅 泉岳寺方面（上り。都営浅草線・京成線直通で青砥へ）"),
    "keikyu-shinagawa-up":        ("250-1", 1, "泉岳寺方面", "京急本線 品川駅 泉岳寺方面（上り。都営浅草線・京成線直通で青砥へ）"),
    "keikyu-kawasaki-down":       ("250-14", 2, "浦賀方面", "京急本線 京急川崎駅 浦賀方面（品川側から来る電車の京急川崎発）"),
    "keisei-main-airport2-down":  ("254-41", 2, "成田空港方面", "京成本線 空港第2ビル駅（成田空港第2・3ターミナル） 成田空港方面（青砥から本線経由で来た電車の着時刻の代わり＝発時刻）"),
    "keisei-sa-airport2-down":    ("682-6", 2, "成田空港方面", "京成成田スカイアクセス線 空港第2ビル駅（成田空港第2・3ターミナル） 成田空港方面（アクセス特急の着時刻の代わり＝発時刻）"),
    # 青砥始発の電車が途中の駅に着く時刻（夏目さん 2026-12-10。行き 青砥経由の川崎の画面に出す）。その駅を出る時刻を、着く時刻の代わりに使う
    "toei-asakusa-nihombashi-nishimagome": ("222-12", 1, "西馬込方面", "都営浅草線 日本橋駅 西馬込方面（青砥から来る電車の日本橋発。日本橋に着く時刻の代わり）"),
    "keikyu-shinagawa-down":      ("250-1", 2, "浦賀方面", "京急本線 品川駅 浦賀方面（青砥から来る電車の品川発。品川に着く時刻の代わり）"),
    # 青砥経由の行き：青砥始発の電車が横浜と終点の駅に着く時刻。青砥経由の帰り：日本橋・横浜から青砥まで1本で行ける電車（夏目さん 2026-12-10 14:50）
    # 京急本線の番号は、泉岳寺=0、品川=1、京急川崎=14 と数えて 横浜=25
    "keikyu-yokohama-down":       ("250-25", 2, "浦賀方面", "京急本線 横浜駅 浦賀方面（青砥から来る電車の横浜発。横浜に着く時刻の代わり）"),
    "keikyu-yokohama-up":         ("250-25", 1, "泉岳寺方面", "京急本線 横浜駅 泉岳寺方面（上り。都営浅草線・京成線直通で青砥へ）"),
    "toei-asakusa-nihombashi-oshiage": ("222-12", 2, "押上方面", "都営浅草線 日本橋駅 押上方面（京成押上線直通で青砥へ）"),
    # 終点の駅に着く時刻は、駅の時刻表（出る時刻の表）に載っていない。終点の1つ手前の駅を出る時刻に、
    # scripts/measure_keikyu_ends.py が測った分（data/keikyu-kurihama-ends.json）を足して目安にする。
    # 京急久里浜線の路線のコードは分かっていないので「kurihama:番号」と書き、LINE_PROBE の候補から探す
    # （番号は、堀ノ内=0、新大津=1、北久里浜=2、京急久里浜=3、YRP野比=4、京急長沢=5、津久井浜=6、三浦海岸=7、三崎口=8）
    "keikyu-kurihama-kitakurihama-down": ("kurihama:2", 2, "三崎口方面", "京急久里浜線 北久里浜駅 三崎口方面（京急久里浜行きが終点に着く時刻の目安＝北久里浜発＋測った分）"),
    "keikyu-kurihama-miurakaigan-down": ("kurihama:7", 2, "三崎口方面", "京急久里浜線 三浦海岸駅 三崎口方面（三崎口行きが終点に着く時刻の目安＝三浦海岸発＋測った分）"),
}
# 駅の名前を確かめる取り込み先（名前 → 駅探のページに出る駅の名前）。
# 路線駅コードは「その路線の端の駅から数えた番号」（都営浅草線 222：新橋=9、東銀座=10 → 日本橋=12。京急本線 250：品川=1、京急川崎=14）
# から決めたもので、取り込む前にページを見て確かめられていない。ちがう駅のページやったら保存せずに止める
EXPECT_STATION = {
    "toei-asakusa-nihombashi-nishimagome": "日本橋(東京)",  # 駅探の駅名は「日本橋(東京)」（ほかの日本橋と区別する印。2026-12-10 確認）
    "keikyu-shinagawa-down": "品川",
    "keikyu-yokohama-down": "横浜",
    "keikyu-yokohama-up": "横浜",
    "toei-asakusa-nihombashi-oshiage": "日本橋(東京)",
    "keikyu-kurihama-kitakurihama-down": "北久里浜",
    "keikyu-kurihama-miurakaigan-down": "三浦海岸",
}
# うまくいかなくても、ほかの取り込みを止めない取り込み先（足したばかりで、まだ1回も取り込めていないもの）
SOFT = set(EXPECT_STATION)
# 路線のコードがまだ分かっていない路線。候補のコードを順に試して、ページに出る駅の名前が合ったものを使う。
# 分かったコードは scripts/ekitan-lines.json に覚える（次からは試さない。このファイルも commit に入れる）
LINES_FILE = os.path.join(ROOT, "scripts", "ekitan-lines.json")
LINE_PROBE = {
    # 京急久里浜線：「コード-8」のページの駅の名前が「三崎口」なら、そのコード。
    # 候補は、京急本線（250）と京成本線（254）のあいだの番号から先に試す（京急のほかの線がこのあたりに並んでいると見て）
    # 2026-12-10：250〜257 などには無かった。駅探の堀ノ内駅のページ（/timetable/railway/station/3007）に久里浜線として 679-0 があったので 679 を足した
    "kurihama": {"index": 8, "station": "三崎口", "candidates": ["679", "251", "252", "253", "249", "248", "247", "246", "255", "256", "257"]},
}
_line_error = {}
# 東京メトロ・都営・京成・京急は土曜と休日が同じダイヤ（土休日ダイヤ）なので、土曜に取っても holiday として保存する
DAYKIND = {"平日": "weekday", "土曜": "holiday", "休日": "holiday"}


def get(url, retries=3):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={"Accept": "text/html"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            last = e
            try:
                return subprocess.run(["curl", "-sSL", "-m", "40", url], capture_output=True, check=True).stdout.decode("utf-8", "replace")
            except Exception as e2:
                last = e2
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"取得できへん: {url}: {last}")


def station_of(page):
    """ページに出ている駅の名前（路線のコードを探すときに使う）。無ければ空"""
    m = re.search(r'data-ek-station_name="([^"]*)"', page)
    return html.unescape(m.group(1)) if m else ""


def direction_tabs(page):
    """ページにある方面の名前と、その表（HTML）を、ページに並んでいる順に返す"""
    tabs = [html.unescape(t) for t in re.findall(r'<li class="ek-direction_tab[^"]*"[^>]*data-ek-direction_name="([^"]*)"', page)]
    tables = re.findall(r'<table class="search-result-data ek-search-result">(.*?)</table>', page, re.S)
    if len(tabs) != len(tables):
        raise RuntimeError(f"方面タブ {len(tabs)} と表 {len(tables)} の数が合わへん")
    return tabs, tables


def parse(page, want_direction):
    """want_direction は方面の名前。「A方面|B方面」と書くと、先に見つかったほうを使う（駅探での呼び名が分からないとき用）"""
    tabs, tables = direction_tabs(page)
    wants = [w for w in want_direction.split("|") if w in tabs]
    if not wants:
        raise RuntimeError(f"方面 {want_direction} が見つからへん（ページにある方面: {tabs}）")
    want_direction = wants[0]
    return parse_table(page, tables[tabs.index(want_direction)], want_direction)


def parse_table(page, tbl, want_direction):
    day = re.search(r'<th class="select-day">(.*?)</th>', tbl).group(1).strip()
    dm = re.search(r'[?&]dt=(\d{8})', tbl)
    date = dm.group(1) if dm else ""
    weekday = re.search(r'<span class="ek-weekday">(.*?)</span>', page)
    attrs = {}
    for key in ("station_name", "line_name"):
        m = re.search(r'data-ek-' + key + r'="([^"]*)"', page)
        attrs[key] = html.unescape(m.group(1)) if m else ""
    trains = []
    for hour, body in re.findall(r'<tr class="ek-hour_line">\s*<td>(\d+)</td>(.*?)</tr>', tbl, re.S):
        for li in re.findall(r'<li class="ek-tooltip[^"]*ek-train-tooltip"(.*?)</li>', body, re.S):
            tr_type = re.search(r'data-tr-type="([^"]*)"', li).group(1)
            dest = re.search(r'data-dest="([^"]*)"', li).group(1)
            start = re.search(r'data-start="([^"]*)"', li).group(1)
            tx = re.search(r'[?&]tx=([^&"]*)', li).group(1)
            minute = re.search(r'<span class="time-min[^"]*"[^>]*>\s*(\d+)\s*</span>', li).group(1)
            third = tx.split("-")[-1]
            m = re.match(r'([A-Z]*)(.*)', third)
            typ, _, note = tr_type.partition(":")
            trains.append({
                "time": f"{int(hour)}:{minute}",
                "type": html.unescape(typ), "typeNote": html.unescape(note),
                "dest": html.unescape(dest),
                "start": start == "当駅始発",
                "tx": tx, "prefix": m.group(1), "trainNo": m.group(2),
            })
    return {
        "day": day, "dayKind": DAYKIND.get(day, day), "date": date, "weekday": weekday.group(1) if weekday else "",
        "station": attrs.get("station_name", ""), "line": attrs.get("line_name", ""), "direction": want_direction,
        "trains": trains,
    }


def line_code(alias):
    """路線のコードを返す。覚えていなければ、候補を順に試して探す（1ページごとに 1.5 秒あける）"""
    known = {}
    if os.path.exists(LINES_FILE):
        with open(LINES_FILE, encoding="utf-8") as f:
            known = json.load(f)
    if alias in known:
        return known[alias]["code"]
    if alias in _line_error:
        raise RuntimeError(_line_error[alias])
    pr = LINE_PROBE[alias]
    seen = []
    for c in pr["candidates"]:
        url = f"{BASE}{c}-{pr['index']}/d1"
        try:
            st = station_of(get(url, retries=1))
        except Exception:
            st = None
        seen.append(f"{c}-{pr['index']}＝{'読めへん' if st is None else (st or '駅の名前なし')}")
        time.sleep(1.5)
        if st == pr["station"]:
            known[alias] = {"code": c, "found": datetime.date.today().isoformat(), "how": f"{url} の駅の名前が「{st}」"}
            with open(LINES_FILE, "w", encoding="utf-8") as f:
                json.dump(known, f, ensure_ascii=False, indent=1)
            print(f"  路線 {alias} のコードは {c}（{'、'.join(seen)}）→ scripts/ekitan-lines.json に覚えた")
            return c
    _line_error[alias] = (f"路線 {alias} のコードが分からへん。「コード-{pr['index']}」のページの駅の名前が「{pr['station']}」になるコードを探したが、"
                          f"候補には無かった（{'、'.join(seen)}）。LINE_PROBE の candidates に足すか、scripts/ekitan-lines.json に "
                          f'{{"{alias}": {{"code": "番号"}}}} と書く')
    raise RuntimeError(_line_error[alias])


def resolve(code):
    """「kurihama:7」のような書き方を「番号-7」に直す。ふつうの「250-14」はそのまま"""
    if ":" in code:
        alias, idx = code.split(":")
        return f"{line_code(alias)}-{idx}"
    return code


def load_target(name):
    """取り込み先のページを読んで、(中身, URL, 題名) を返す。駅の名前がちがえば止める（check_updates.py からも使う）"""
    code, d, direction, title = TARGETS[name]
    code = resolve(code)
    url = f"{BASE}{code}/d{d}"
    p = parse(get(url), direction)
    want = EXPECT_STATION.get(name)
    if want and p["station"] != want:
        raise RuntimeError(f"{name}: 駅の名前がちがう（ページは「{p['station']}」、ほしいのは「{want}」）。路線駅コード {code} を確かめること。保存していない")
    return p, url, title


def fetch_one(name):
    p, url, title = load_target(name)
    direction = p["direction"]
    fname = f"ekitan-{name}-{p['dayKind']}.json"
    data = {
        "meta": {
            "title": title + "　" + p["day"],
            "sources": [{"name": f"駅探 {p['station']}駅 {p['line']} {direction}", "url": url,
                         "version": f"{p['date'][:4]}-{p['date'][4:6]}-{p['date'][6:]}{p['weekday']} 表示分（{p['day']}ダイヤ）"}],
            "imported": datetime.date.today().isoformat(),
            "dayKind": p["dayKind"],
            "note": "time は発車時刻。start=true はこの駅が始発。prefix は駅探の列車IDの英字（千代田線 綾瀬：A=JRから直通。空=メトロ線内始発）。trainNo は列車番号。typeNote は種別の補足（例: 都営浅草線内通過）。",
        },
        "station": p["station"], "line": p["line"], "direction": direction,
        "trains": p["trains"],
    }
    path = os.path.join(ROOT, "data", fname)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=0)
    print(f"  {name}: {p['station']} {p['line']} {direction} {p['day']}（{p['date']}{p['weekday']}）列車 {len(p['trains'])} 本 → data/{fname}")
    return fname


def main(argv):
    names = [a for a in argv if a in TARGETS] or list(TARGETS)
    for n in names:
        try:
            fetch_one(n)
        except Exception as e:
            if n not in SOFT:
                raise
            print(f"  !! {n}: 取り込めへんかった（{e}）。ほかの取り込みは続ける")
        time.sleep(1.5)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
