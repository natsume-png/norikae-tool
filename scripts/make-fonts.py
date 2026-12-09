#!/usr/bin/env python3
"""画面の丸い文字（M PLUS Rounded 1c）を、このアプリで使う文字だけに絞って fonts/ に作り直す。

なぜ絞るか：もとのフォントは1つの太さで約3.5MB（漢字が8000字以上）。アプリが使う文字は約1000字なので、
絞ると1つの太さで約150KBになる。

いつ動かすか：画面の言葉（index.html・app.js・engine.js）や時刻表（data/）に、新しい文字が増えたとき。
  動かさなくても表示は崩れない（フォントに無い文字だけ、端末に入っている文字で出る）。
  足りない文字があるかどうかは `node scripts/build-site.mjs` が教えてくれる。

使い方:  python3 scripts/make-fonts.py [もとのフォントのフォルダ]
  もとのフォント（MPLUSRounded1c-Medium.ttf など）は、Google Fonts の置き場（GitHub の google/fonts、
  ofl/mplusrounded1c）にある。フォルダを省くと、/home/claude/google/fonts にあればそれを使い、
  無ければ git でその場所だけを取ってくる。
要るもの：Python の fonttools。WOFF2 に固める brotli は、Python に入っていなければ Node の zlib を使う。
ライセンス：SIL Open Font License 1.1（fonts/OFL.txt）。絞ったフォントの中にも著作権と許諾の表示を残す。
"""
import glob
import os
import subprocess
import sys
import tempfile
import types

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT = os.path.join(ROOT, "fonts")
# 太さ（CSS の font-weight）と、もとのファイル名。400・500 は Medium、600・700 は Bold、800・900 は ExtraBold を使う
WEIGHTS = [(500, "Medium"), (700, "Bold"), (800, "ExtraBold")]
# 文字を拾うファイル（画面の言葉と時刻表）
SOURCES = ["index.html", "app.js", "engine.js", "manifest.webmanifest"]
# いつも入れておく文字：半角の英数字と記号、ひらがな、カタカナ、全角の英数字と記号、よく使う記号
BASE = (set(chr(c) for c in range(0x20, 0x7F)) | set(chr(c) for c in range(0x3041, 0x3097))
        | set(chr(c) for c in range(0x30A1, 0x30FD)) | set(chr(c) for c in range(0xFF01, 0xFF5F))
        | set("　、。・「」『』（）〜ー→←↑↓★☆◆◇●○◎■□▲△▼▽※〒々〆〇①②③④⑤⑥⑦⑧⑨⑩…‥—–’‘“”×÷±℃％"))

_NODE_BROTLI = r"""
const zlib = require('zlib'); const chunks = [];
process.stdin.on('data', c => chunks.push(c)).on('end', () => {
  const b = Buffer.concat(chunks);
  const out = process.argv[1] === 'd' ? zlib.brotliDecompressSync(b)
    : zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_MODE]: Number(process.argv[2]), [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } });
  process.stdout.write(out);
});
"""


def ensure_brotli():
    """fonttools が WOFF2 を書くのに使う brotli。Python に無ければ、Node の zlib を呼ぶ代わりを差し込む。"""
    try:
        import brotli  # noqa: F401
        return "python"
    except ImportError:
        pass
    m = types.ModuleType("brotli")
    m.MODE_GENERIC, m.MODE_TEXT, m.MODE_FONT = 0, 1, 2
    m.__version__ = "node-zlib"

    def run(args, data):
        return subprocess.run(["node", "-e", _NODE_BROTLI] + args, input=bytes(data), capture_output=True, check=True).stdout
    m.compress = lambda data, mode=0, quality=11, lgwin=22, lgblock=0: run(["c", str(mode)], data)
    m.decompress = lambda data: run(["d", "0"], data)
    sys.modules["brotli"] = m
    return "node"


def used_chars():
    s = set()
    for p in SOURCES + sorted(glob.glob(os.path.join(ROOT, "data", "*.json"))):
        with open(os.path.join(ROOT, p), encoding="utf-8") as f:
            s |= set(f.read())
    return {c for c in (s | BASE) if ord(c) >= 0x20}


def find_source(arg):
    name = "MPLUSRounded1c-%s.ttf" % WEIGHTS[0][1]
    for d in [arg, os.environ.get("KAMEARI_FONT_SRC"), "/home/claude/google/fonts/ofl/mplusrounded1c"]:
        if d and os.path.exists(os.path.join(d, name)):
            return d
    # 無ければ、Google Fonts の置き場から ofl/mplusrounded1c だけを取ってくる（全部は取らない）
    tmp = tempfile.mkdtemp(prefix="kameari-fonts-")
    repo = os.path.join(tmp, "fonts")
    print("もとのフォントを取ってくる: https://github.com/google/fonts （ofl/mplusrounded1c だけ）")
    env = dict(os.environ, GIT_LFS_SKIP_SMUDGE="1")
    subprocess.run(["git", "clone", "--depth", "1", "--filter=blob:none", "--sparse", "https://github.com/google/fonts", repo], check=True, env=env, cwd="/")
    subprocess.run(["git", "-C", repo, "sparse-checkout", "set", "ofl/mplusrounded1c"], check=True, env=env)
    return os.path.join(repo, "ofl", "mplusrounded1c")


def main():
    how = ensure_brotli()
    from fontTools import subset
    from fontTools.ttLib import TTFont
    src = find_source(sys.argv[1] if len(sys.argv) > 1 else None)
    chars = used_chars()
    os.makedirs(OUT, exist_ok=True)
    have = None
    for weight, name in WEIGHTS:
        opt = subset.Options()
        opt.flavor = "woff2"
        opt.hinting = False                                   # 画面用なので、小さい文字用の調整の情報は外す（軽くなる）
        opt.layout_features = ["kern", "liga", "ccmp", "locl", "mark", "mkmk"]   # 縦書き用などは外す
        opt.name_IDs = [0, 1, 2, 3, 4, 6, 13, 14]             # 0＝著作権、13・14＝ライセンスの表示を残す
        opt.notdef_outline = True
        font = subset.load_font(os.path.join(src, "MPLUSRounded1c-%s.ttf" % name), opt)
        cmap = set(font.getBestCmap())
        ok = {c for c in chars if ord(c) in cmap}
        have = ok if have is None else (have & ok)
        sub = subset.Subsetter(opt)
        sub.populate(text="".join(sorted(ok)))
        sub.subset(font)
        path = os.path.join(OUT, "MPLUSRounded1c-%s.woff2" % name)
        subset.save_font(font, path, opt)
        n = TTFont(path)["maxp"].numGlyphs
        print("  %-28s 太さ%d  %6d バイト  字の形 %d 個" % (os.path.basename(path), weight, os.path.getsize(path), n))
    # 入れた文字の一覧（組み立てのときに「足りない文字」を調べるのに使う）
    with open(os.path.join(OUT, "chars.txt"), "w", encoding="utf-8") as f:
        f.write("".join(sorted(have)) + "\n")
    lack = sorted(c for c in chars if c not in have)
    print("入れた文字 %d 個（brotli は %s）" % (len(have), how))
    if lack:
        print("もとのフォントに無い文字（端末の文字で出る）:", " ".join("%s(U+%04X)" % (c, ord(c)) for c in lack))


if __name__ == "__main__":
    main()
