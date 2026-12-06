# ghx-build.py — 設計書「全部取り入れ」レイヤーのビルド（冪等）
#
# 以下の3つを work/ の展開物に適用し、ghpack.py repack で本体へ再格納する。
#   1. gas2-code-5 の WS（ワールド縮尺）を面積比100倍（√100=10）に変更
#   2. extras の ghShinkansen board() 冒頭に新幹線の運賃ゲートを注入（設計書§6）
#   3. tools/ghx-ext.js と tools/ghx-geo.js を extras の末尾に追記
#      （マーカー /*GHX-EXT-V2*/ で冪等管理）
#
# 使い方: python3 tools/ghx-build.py [--no-repack]
import io, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, 'work')

def rd(p): return io.open(p, encoding='utf-8').read()
def wr(p, s): io.open(p, 'w', encoding='utf-8').write(s)

# --- 1. WS 10倍化 ---
# 注意: Math.SQRT10 は JavaScript に存在しない（undefined → 3.5*undefined = NaN）。
#       地図全体が NaN になり「海から始まる」バグの真因だった。必ず Math.sqrt(10) を使う。
p5 = os.path.join(WORK, 'gas2-code-5')
s = rd(p5)
WS_OLD = 'const WS=3.5;'
WS_BUG = 'const WS=3.5*Math.SQRT10;'        # 誤（NaN）: 過去ビルドが書き込んだ状態
WS_10X = 'const WS=3.5*Math.sqrt(10);'      # 面積比10倍（旧ビルド）
WS_NEW = 'const WS=3.5*Math.sqrt(100);'     # 正: 面積比100倍（線形×10）
if WS_NEW in s:
    print('1. WS: 適用済み（スキップ・面積比100倍）')
elif WS_BUG in s:
    s = s.replace(WS_BUG, WS_NEW)
    wr(p5, s)
    print('1. WS: Math.SQRT10（NaNバグ）→ Math.sqrt(100) に修正')
elif WS_10X in s:
    s = s.replace(WS_10X, WS_NEW)
    wr(p5, s)
    print('1. WS: 面積比10倍 → 面積比100倍')
elif s.count(WS_OLD) == 1:
    s = s.replace(WS_OLD, WS_NEW)
    wr(p5, s)
    print('1. WS: 3.5 → 3.5*Math.sqrt(100)（面積比100倍）')
else:
    sys.exit('1. WS アンカーが見つかりません（既に変更済みか破損）')

# --- 2. 新幹線 運賃ゲート注入 ---
pe = os.path.join(WORK, 'extras')
s = rd(pe)
anchor = "!sourceIsNear(from))return false;"
gate = anchor + "if(window.ghx&&!window.ghx.chargeShink(from,to))return false;"
if 'chargeShink(from,to)' in s:
    print('2. boardゲート: 適用済み（スキップ）')
elif s.count(anchor) == 1:
    s = s.replace(anchor, gate)
    wr(pe, s)
    print('2. boardゲート: 注入完了')
else:
    sys.exit('2. board アンカーが見つかりません')

# --- 3. ghx-titles.js と ghx-ext.js の追記（マーカーで冪等管理） ---
ext = rd(os.path.join(ROOT, 'tools', 'ghx-ext.js'))
geo = rd(os.path.join(ROOT, 'tools', 'ghx-geo.js'))
titles = rd(os.path.join(ROOT, 'tools', 'ghx-titles.js'))
i1 = s.find('/*GHX-TITLES-V1*/')
i2 = s.find('/*GHX-EXT-V2*/')
cuts = [x for x in (i1, i2) if x >= 0]
if cuts:
    base = s[:min(cuts)].rstrip() + '\n'
    print('3. ghx: 既存ブロックを検出し更新')
else:
    base = s.rstrip() + '\n'
    print('3. ghx: 新規追記')
s = base + titles.rstrip() + '\n\n' + ext.rstrip() + '\n\n' + geo.rstrip() + '\n'
wr(pe, s)

# --- 構文チェック ---
for f in [p5, pe]:
    r = subprocess.run(['node', '--check', f], capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit('構文エラー: %s\n%s' % (f, r.stderr[:2000]))
print('4. node --check: OK（gas2-code-5 / extras）')

# --- 5. リパック ---
if '--no-repack' not in sys.argv:
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'ghpack.py'), 'repack'],
                       capture_output=True, text=True, cwd=ROOT)
    print(r.stdout.strip())
    if r.returncode != 0:
        sys.exit('repack 失敗: %s' % r.stderr[:2000])
    print('5. repack: 完了')
print('ビルド完了')