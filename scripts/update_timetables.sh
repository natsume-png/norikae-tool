#!/usr/bin/env bash
# 「時刻表を更新して」の一発実行。
#   1. JR東日本（縦の時刻表、品川始発の各列車）と駅探（東京メトロ・都営・京成・京急）を取り込み直す
#   2. 答え合わせテストを流す（1つでも落ちたら、ここで止まる＝公開用の変更をしない）
#   3. 何が変わったかを git の差分で表示する
# 使い方:  bash scripts/update_timetables.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1/3 取り込み =="
python3 scripts/fetch_jr.py
python3 scripts/fetch_jr_shinagawa.py
# 列車ごとに番線が変わる駅（北千住の常磐線快速 上り）の各列車の番線。うまくいかなくても、ほかの取り込みは続ける
python3 scripts/fetch_jr_platforms.py || echo "!! 番線の取り込み（fetch_jr_platforms.py）がうまくいかへんかった。前の data/jr-platforms-*.json のまま"
python3 scripts/fetch_ekitan.py
# 京急久里浜線の「終点の1つ手前の駅を出てから、終点に着くまでの分」（青砥経由の行きの画面で、終点の駅に着く時刻の目安に使う）。
# まだ測っていないときだけ測る。うまくいかなくても、ほかの取り込みは続ける（終点の駅に着く時刻が画面に出ないだけ）
[ -f data/keikyu-kurihama-ends.json ] || python3 scripts/measure_keikyu_ends.py || echo "!! 京急久里浜線の終点までの分（measure_keikyu_ends.py）が測れへんかった。data/keikyu-kurihama-ends.json は無いまま"
# 時刻表に新しい文字（新しい行き先の漢字など）が増えていたら、画面の丸い文字のフォントを作り直す。
# うまくいかなくても続ける（その文字だけ端末の文字で出るだけで、表示は崩れない）。作り直したら fonts/ も commit に入れる
if ! node -e 'import("./scripts/build-site.mjs").then(m => process.exit(m.missingFontChars(".").length ? 1 : 0))'; then
  python3 scripts/make-fonts.py || echo "!! フォントの作り直し（make-fonts.py）がうまくいかへんかった。前の fonts/ のまま（足りない文字だけ端末の文字で出る）"
fi

echo "== 2/3 答え合わせテスト =="
if ! npm test --silent 2>&1 | tail -15; then
  echo "!! テストが落ちた。公開用の変更はせず、data/ の差分を確認すること（git diff --stat data/）"
  exit 1
fi

echo "== 3/3 変わったファイル =="
git status --short data/ fonts/ | sed 's/^/  /'
python3 scripts/check_updates.py --diff-only || true
echo "テストは全部通った。commit → push すれば、公開の自動処理が走る。"
