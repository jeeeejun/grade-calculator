"""docs/research.md에 넣을 표 생성"""
import json, os, sys, statistics
sys.path.insert(0, os.path.dirname(__file__))
from build_data import to_nine
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
U = json.load(open(os.path.join(ROOT, "data", "universities.json"), encoding="utf-8"))["universities"]
NAT = {"med","dent","kmed","vet","pharm","nurse","health","data","industrial","ai","elec","mech","chem_eng","food","bio","arch_civil","math","natsci"}
HUM = {"econ","biz","law_pol","media","psych","social","lang","humanities","edu"}
MEDS = {"med","dent","kmed","vet","pharm"}

def med(vals):
    vals=[v for v in vals if v is not None]
    return round(statistics.median(vals),2) if len(vals)>=3 else None

rows=[]
for u in U:
    nat = med(d["g"] for d in u["depts"] if d["cat"] in NAT and d["cat"] not in MEDS)
    hum = med(d["g"] for d in u["depts"] if d["cat"] in HUM)
    allg = med(d["g"] for d in u["depts"] if d["cat"] not in MEDS)
    rows.append((u["name"], u["region"], u["group"], allg, hum, nat))

print("## 표 A. 5등급 평균 → 9등급 환산 (학기 수별)\n")
print("| 5등급 평균 | 1학기 | 2학기 | 3학기 | 5학기(최종) | 5학기 누적 상위 % |")
print("|---|---|---|---|---|---|")
for a in [1.0,1.1,1.2,1.3,1.4,1.5,1.6,1.7,1.8,1.9,2.0,2.2,2.4,2.6,2.8,3.0,3.5,4.0]:
    r={n:to_nine(a,n) for n in (1,2,3,5)}
    print(f"| {a:.1f} | {r[1]['nine']:.2f} | {r[2]['nine']:.2f} | {r[3]['nine']:.2f} | {r[5]['nine']:.2f} ({r[5]['low']:.2f}~{r[5]['high']:.2f}) | {r[5]['cum']:.1f}% |")

print("\n## 표 B. 대학별 학생부교과 70%컷 중앙값 (의약계열 제외, 9등급)\n")
print("| 대학 | 지역 | 그룹 | 전체 | 인문·사회 | 자연·공학 |")
print("|---|---|---|---|---|---|")
f=lambda v: "-" if v is None else f"{v:.2f}"
for r in sorted(rows, key=lambda r:(r[3] is None, r[3] or 9)):
    print(f"| {r[0]} | {r[1]} | {r[2]} | {f(r[3])} | {f(r[4])} | {f(r[5])} |")

print("\n## 표 C. 최종(5학기) 5등급 평균별 학생부교과 적정·소신 대학 (대학 중앙값 기준)\n")
print("| 5등급 최종 평균 | 9등급 환산 x | 적정 (컷 c와 비교: c−0.20 < x ≤ c) | 소신 (c < x ≤ c+0.25) |")
print("|---|---|---|---|")
for a in [1.0,1.1,1.2,1.3,1.4,1.5,1.6,1.7,1.8,2.0,2.2,2.4,2.6,2.8,3.0]:
    x=to_nine(a,5)["nine"]
    fit=[r[0] for r in rows if r[3] is not None and -0.20 < x-r[3] <= 0]
    reach=[r[0] for r in rows if r[3] is not None and 0 < x-r[3] <= 0.25]
    print(f"| {a:.1f} | {x:.2f} | {', '.join(fit) or '-'} | {', '.join(reach) or '-'} |")

print("\n## 표 D. 학과 분류별 학생부교과 70%컷 중앙값 (서울권 대학 / 전체)\n")
cats=json.load(open(os.path.join(ROOT,"data","departments.json"),encoding="utf-8"))["categories"]
print("| 분류 | 서울권 중앙값 | 전체 중앙값 | 모집단위 수 |")
print("|---|---|---|---|")
for c in cats:
    s=[d["g"] for u in U if u["region"]=="서울" for d in u["depts"] if d["cat"]==c["id"] and d["g"]]
    a=[d["g"] for u in U for d in u["depts"] if d["cat"]==c["id"] and d["g"]]
    if len(a)<3: continue
    print(f"| {c['name']} | {f(med(s))} | {f(med(a))} | {len(a)} |")
