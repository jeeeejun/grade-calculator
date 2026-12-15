"""환산 모델·시나리오 로직 검증 + 예시 출력. 실행: python3 scripts/check_model.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from build_data import to_nine, five_to_cum

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
U = json.load(open(os.path.join(ROOT, "data", "universities.json"), encoding="utf-8"))["universities"]

# 1) 원자료 기준점 재현 확인 (5등급 평균, 학기 수, 기대 9등급, 허용오차, 출처)
anchors = [
    (1.000, 2, 1.39, 0.06, "경기 2학기 1.000→1.39"),
    (1.583, 2, 2.45, 0.12, "경기 2학기 1.583→2.45 (인서울 교과선)"),
    (2.000, 2, 3.16, 0.20, "경기 2학기 2.000→3.16 / 부산 3.35"),
    (2.500, 2, 4.20, 0.25, "부산 2학기 2.5→4.20 / 경기 3.95"),
    (1.000, 1, 1.64, 0.15, "부산 1학기 1.00→1.64"),
    (1.000, 3, 1.28, 0.05, "부산 3학기 1.00→1.28"),
    (1.500, 3, 2.39, 0.15, "부산 3학기 1.50→2.39"),
    (2.000, 3, 3.30, 0.15, "부산 3학기 2.00→3.30"),
    (1.000, 5, 1.19, 0.05, "5학기 전망 1.00→1.15~1.22"),
]
ok = True
for a5, n, exp, tol, src in anchors:
    r = to_nine(a5, n)
    hit = abs(r["nine"] - exp) <= tol or r["low"] - 0.02 <= exp <= r["high"] + 0.02
    ok &= hit
    print(f"{'OK ' if hit else 'BAD'} {src:38s} 모델 {r['nine']:.2f} (범위 {r['low']:.2f}~{r['high']:.2f}, 누적 {r['cum']:.2f}%)")
assert ok, "기준점 재현 실패"

# 단조성: 5등급 평균이 나빠지면 9등급 환산도 나빠져야 함
for n in range(1, 6):
    prev = 0
    for i in range(100, 501):
        v = to_nine(i / 100, n)["nine"]
        assert v >= prev - 1e-9, (n, i)
        prev = v
print("단조성 OK (1~5학기, 1.00~5.00)")

# 2) 시나리오 로직
def dmax(g):  # 다음 학기 '최대 노력' 상승폭 (5등급제 학기 평균 기준)
    if g >= 3.0: return 0.8
    if g >= 2.5: return 0.7
    if g >= 2.0: return 0.5
    if g >= 1.5: return 0.35
    if g >= 1.2: return 0.2
    return 0.1

def project(done, credits=None, total=5, mode="keep", step=0.15, custom=None):
    credits = credits or [1] * total
    cum = sum(g * c for g, c in zip(done, credits)) / sum(credits[:len(done)])
    sems, last = list(done), done[-1]
    for k in range(len(done), total):
        if mode == "keep":    g = cum
        elif mode == "steady": g = max(1.0, last - step)
        elif mode == "max":   g = max(1.0, last - (dmax(last) if k == len(done) else dmax(last) / 2))
        elif mode == "ceiling": g = 1.0
        elif mode == "custom": g = custom[k - len(done)]
        sems.append(g); last = g
    final = sum(g * c for g, c in zip(sems, credits)) / sum(credits)
    return [round(s, 3) for s in sems], round(final, 3)

done = [2.7, 2.7]
print("\n예시) 1학년 1·2학기 5등급 평균 2.7 →")
print("  지금 내신(2학기) 환산:", to_nine(2.7, 2))
for mode in ["keep", "steady", "max", "ceiling"]:
    sems, fin = project(done, mode=mode)
    print(f"  {mode:8s} 학기별 {sems} → 최종 {fin} → 9등급 {to_nine(fin, 5)['nine']}")

# 3) 대학 판정 예시
def judge(x, cut, kind):
    if cut is None: return None
    d = x - cut
    if kind == "g":
        return "안정" if d <= -0.20 else "적정" if d <= 0 else "소신" if d <= 0.25 else "도전" if d <= 0.5 else None
    return "적정" if d <= -0.40 else "소신" if d <= 0 else "도전" if d <= 0.30 else None

x = to_nine(project(done, mode="max")[1], 5)["nine"]
print(f"\n최대 도전 시 9등급 {x} 기준, 컴퓨터·AI 학과 교과 '적정' 이상 예시:")
rows = [(u["name"], d["name"], d["g"], judge(x, d["g"], "g")) for u in U for d in u["depts"] if d["cat"] == "ai"]
for r in sorted([r for r in rows if r[3] in ("안정", "적정")], key=lambda r: r[2])[:12]:
    print("  ", r)

# 4) 데이터 점검
ids = [u["id"] for u in U]
assert len(ids) == len(set(ids)), "대학 id 중복"
for u in U:
    assert u["depts"], u["name"]
    names = [d["name"] for d in u["depts"]]
    dup = {n for n in names if names.count(n) > 1}
    assert not dup, (u["name"], dup)
print("\n데이터 점검 OK:", len(U), "개 대학")
