# Execution Plan — Budget Explorer: จาก "เครื่องมือสำรวจ" สู่ "ระบบตรวจสอบ"

**เอกสารอ้างอิง:** Development Brief — `docs/budget-explorer-dev-brief.html` (นำเข้า repo แล้ว 2026-07-04) · **จัดทำ:** 2026-07-04 · **อัปเดตล่าสุด:** 2026-12-06 (สถานะ ณ commit `baf5fec` — audit 0.3 รีเฟรช + งานที่ส่งมอบเพิ่มในส่วนที่ 0.7 + ลำดับงานถัดไป)
**หลักการกำกับสูงสุด (Non-negotiable):** **"คัดกรอง ไม่ใช่ตัดสิน"** — ทุก flag/คะแนนความเสี่ยงเป็นการคัดกรองเชิงสถิติ ไม่ใช่ข้อสรุปว่าทุจริต ทุกผลวิเคราะห์ต้อง **traceable** (กดดูที่มาได้) และมีข้อความกำกับตายตัวทุกหน้า (ตามส่วนที่ 6 + ภาคผนวก C.7 ของ Brief)

**สถาปัตยกรรมหลัก:** แยก 2 ส่วนเด็ดขาดตามหมายเหตุเชิงเทคนิค (ส่วนที่ 5 ของ Brief)

| ส่วน | หน้าที่ | เทคโนโลยี |
|---|---|---|
| **Track A — Data Pipeline** | ดึง API → clean/entity matching → วิเคราะห์ (สถิติ/ML/เครือข่าย) → **pre-compute** ผลเป็น static JSON/CSV/Parquet | Python (`requests`/`httpx`, `pandas`, `scipy`, `statsmodels`, `benford_py`, `scikit-learn`, `XGBoost`+`SHAP`, `NetworkX`) |
| **Track B — Web UI** | render ผลสำเร็จรูปจาก JSON + CDN เท่านั้น — **ห้าม**วิเคราะห์หนักฝั่ง client | Web framework เดิมของ Budget Explorer + D3/Cytoscape (เฉพาะ network view) |

---

## 0. สถานะการปรับใช้กับ ouran_ratsadon (audit 2026-07-04 — Sprint 0 ข้อ 1 เสร็จแล้ว)

### 0.1 การปรับฐานอ้างอิง (สำคัญ — อ่านก่อนใช้แผน)

Brief ต้นฉบับเขียนขึ้นสำหรับ **budget-explorer.peoplesparty.or.th** (เว็บของพรรคการเมือง) — เรานำมาปรับใช้กับ **Civic Layer ของ ouran_ratsadon** ซึ่งมีผลต่อการตีความ 3 จุด:

1. **ฐานที่ต่อยอดคือ Civic Layer ปัจจุบัน** (`/explore`, `/search`, `/project/[id]`, `/fiscal-overview`, `/compare`) ไม่ใช่เว็บพรรค — สถานะ "อยู่ตรงไหนของ pipeline 7 ชั้น" ของเราสูงกว่าที่ brief ประเมิน เพราะมีชั้นวิเคราะห์ rule-based อยู่แล้วบางส่วน (ดูตาราง 0.3)
2. เหตุผลของ F-12 ("ลดข้อครหาเครื่องมือฝ่ายค้าน") ใช้กับเราน้อยลง — ouran_ratsadon เป็น portfolio project อิสระอยู่แล้ว แต่การแยก pipeline เป็น open-source ยังมีคุณค่าด้าน reusability
3. ข้อจำกัด "โฮสต์ใต้โดเมนพรรค" ไม่ apply — แต่หลัก methodology-โปร่งใส (F-02) ยังบังคับเหมือนเดิมในฐานะเครื่องมือตรวจสอบ

### 0.2 การตัดสินใจสถาปัตยกรรม (ยืนยันแล้ว 2026-07-04)

**Track A เป็นเลเยอร์เสริม ไม่ใช่แทนที่ระบบเดิม:**

- ระบบ red-flag ปัจจุบัน (`apps/web/lib/civic-red-flags.ts` Rules 1-4, TypeScript, enrich ตอน ETL) **คงอยู่ตามเดิม** — Track A เพิ่มชั้นวิเคราะห์ใหม่ (Benford, entropy, regression, risk score, network) ที่ระบบเดิมไม่มี
- **Integration contract:** ผลลัพธ์ pre-computed ของ Track A ต้อง publish เป็น JSON ลง `apps/web/data/` (ไฟล์แยกจาก `budget-XXXX.json` เช่น `analysis-XXXX.json`) ตาม storage strategy ใน CLAUDE.md — civic read path อ่านจาก `process.cwd()/data` + in-memory cache เท่านั้น ห้ามเพิ่ม runtime dependency ไปยัง Python service หรือ Postgres ในเส้นทาง serving
- แนวทางนี้**สอดคล้องกับ brief โดยธรรมชาติ** — brief กำหนด static JSON + thin render อยู่แล้ว ซึ่งตรงกับสถาปัตยกรรม cache-only ที่ Civic Layer ใช้มาตลอด
- โค้ด pipeline อยู่ที่ `pipeline/` (repo root, แยกจาก `apps/`) — Python มี precedent อยู่แล้วที่ `apps/parser` แต่ pipeline เป็น batch job ไม่ใช่ microservice จึงแยก dir เพื่อไม่ปนกับ runtime services

### 0.3 ผล Audit ฟีเจอร์ F-01–F-18 เทียบของที่มีอยู่จริง

> รีเฟรชล่าสุด 2026-12-06 (ณ commit `baf5fec`) — แถวที่เปลี่ยนจาก audit แรก: F-01, F-04, F-07, F-13, F-14 (รายละเอียดงานในส่วนที่ 0.7) · สรุป: 🟢 2 · 🟡 7 · 🔴 9 (เดิม 🟢 0 · 🟡 8 · 🔴 10)

| Feature | สถานะใน ouran_ratsadon | มีแล้ว | ยังขาด (scope ที่เหลือจริง) |
|---|---|---|---|
| F-01 YoY | 🟢 เกือบครบ | `change_pct` ทุกโครงการ + ป้าย % + red flag "เพิ่มผิดปกติ" (FY2569 backfill แก้แล้ว + regression test) + sort `change_desc` + `/compare` · **ใหม่:** landing "ใครได้งบเพิ่ม ใครถูกลด" = Top Movers รายกระทรวง/รายหน่วยงาน (เทียบเฉพาะหน่วยที่มีทั้งสองปี) + การ์ด YoY 4 ประเภทงบ + กราฟเส้นประวัติงบบน `/project/[id]` | real vs nominal (CPI ธปท.) |
| F-02 Methodology | 🔴 ยังไม่มี | citation แหล่งข้อมูลทุกหน้า + `metadata.source`/`parsed_at` ใน JSON | หน้า methodology · ฟอร์มแจ้งข้อผิดพลาด · data version/commit hash บน UI · changelog |
| F-03 API + Bulk | 🟡 บางส่วน | `/api/civic/export/csv` + `/api/civic/export/json` + ปุ่มดาวน์โหลดบน `/explore` + ระบบ ApiKey (`/settings/developer`) + `docs/nextjs-api.html` (ภายใน) | Parquet · data dictionary สาธารณะ · หน้า API docs สาธารณะ · ปุ่ม bulk หน้าแรก |
| F-04 สถิติ | 🟡 บางส่วน | Rule 2 outlier ใน `civic-red-flags.ts` · **ใหม่:** pipeline `analyze/statistics.py` (Benford+Chi-square/MAD, entropy, Z/IQR) + 16 golden tests · publish `analysis-2567/2568.json` พร้อม provenance · หน้าโครงการมีแผงวิเคราะห์รายการ (mean/median, รายการสูงสุด, กระจุกใน 3 รายการใหญ่) | **UI แสดง Benford** (รอ F-02 ตามกฎ 0.6 ข้อ 3) · analysis ของ FY2569 |
| F-05 e-GP | 🔴 ยังไม่มี | (ระบุเป็น stretch ไว้แล้วใน `fiscal-intelligence-spec.md` ส่วนที่ 2) | ทั้งหมด — งานวิกฤตคือ entity matching |
| F-06 ราคาต่อหน่วย | 🔴 ยังไม่มี | — | ทั้งหมด (พึ่ง F-05) |
| F-07 บริบทตัวเลข | 🟡 บางส่วน | fiscal context bar บน `/explore` · **ใหม่:** งบรายจังหวัด (สกัดชื่อจังหวัดจากรายละเอียดรายการ ครบ 77 จังหวัด) → `/region/[name]`, `/province/[name]` (สัดส่วนกระทรวง/ประเภทงบ/โครงการ, กรองได้) + โหมด `/project/[id]?province=` · หน่วยเงินไทยทั้งแอป "฿155 ล้าน (154,796,150 บาท)" | per capita (join ประชากร สปค.) · peer comparison |
| F-08 Risk Score+SHAP | 🔴 ยังไม่มี | (rule-based flags เท่านั้น — by design) | ทั้งหมด |
| F-09 งบท้องถิ่น | 🔴 ยังไม่มี | — | ทั้งหมด |
| F-10 Network View | 🔴 ยังไม่มี | — | ทั้งหมด |
| F-11 Crowdsource | 🟡 เล็กน้อย | rating + comment threads บน `/project/[id]` + admin moderation queue | แผนที่ · พิกัด/รูป · รายงานสถานะโครงการ · PDPA review |
| F-12 Open-source | 🟡 บางส่วน | repo สาธารณะบน GitHub + open data download | แยก `pipeline/` เป็น public repo · license · governance/contribution guide |
| F-13 Automated Insights | 🟡 บางส่วน | **ใหม่:** ข้อความสรุปภาษาชาวบ้านแบบ rule-based ฝังในหน้า — Sunburst ("ได้งบมากที่สุดคือ… · 3 อันดับแรกรวมกัน X%"), landing ("งบรวมเพิ่มขึ้น 8.8% จากปีก่อน" + คำอธิบายแต่ละประเภทงบ), แผงกระจุกตัวในหน้าโครงการ | **rule engine กลาง** ที่สร้างข้อค้นพบ 3–5 ข้อบนหน้าแรก + ลิงก์ "ดูที่มา" ทุกข้อ (traceable) |
| F-14 Fiscal Space | 🟢 เกือบครบ | `budget_type` ทุกโครงการ · **ใหม่:** landing แสดงโครงสร้างงบระดับชาติ 4 ประเภท (จำนวนเงิน + สัดส่วน + YoY) + ตารางกรองตามประเภทงบ (แต่ละกระทรวง: เงิน, สัดส่วนของประเภทนั้น, YoY) · donut ประเภทงบกรองได้บน `/province/[name]` (`lib/budget-analysis.ts`) | แยก "ชำระหนี้" ออกจาก "รายจ่ายอื่น" · ตัวชี้วัด % พื้นที่การคลังที่เหลือ · `bb_transaction_type` |
| F-15 ลงทุน ≥20% (ม.20) | 🔴 ยังไม่มี | ข้อมูลตั้งต้นครบ: investment share คำนวณได้จาก `budget_type` เดิม + วงเงินขาดดุลมีใน `fiscal-summary.json` แล้ว → **เริ่มได้เร็วสุดในกลุ่ม P1** | gauge + เงื่อนไขสอง (≥ วงเงินขาดดุล) + การเตือน |
| F-16 ภาระผูกพัน | 🔴 ยังไม่มี | ETL row มีฟิลด์ `obliged`/`crossFunc` อยู่แล้ว (ยังไม่ถูก surface) | aggregate + trend + UI |
| F-17 หนี้ 4 กรอบ (ม.50) | 🟡 บางส่วน | `/fiscal-overview`: หนี้ + หนี้/GDP + เส้นเพดาน 70% (อัตราส่วนที่ 1) + กราฟ interactive `lightweight-charts` (zoom/pan/crosshair — อัปเกรดแล้ว 2026-07-04) | อีก 3 อัตราส่วน (ภาระหนี้/รายได้ ≤35%, หนี้ตปท./หนี้รวม ≤10%, ภาระหนี้ตปท./รายได้ส่งออก ≤5%) + พยากรณ์ MTFF |
| F-18 ม.28 | 🔴 ยังไม่มี | — | ทั้งหมด |

**นัยต่อ Sprint planning (อัปเดต 2026-12-06):** ฝั่ง UI ของ Sprint 1 เดินไปไกลกว่ารากความน่าเชื่อถือ — F-01 เหลือแค่ CPI, F-13 มีข้อความสรุปแล้วแต่ยังไม่เป็น engine, **แต่ F-02 (methodology) ยัง 🔴** ซึ่งเป็นสิ่งที่ทุกตัวเลขวิเคราะห์ต้องลิงก์ไป → **F-02 คือ blocker อันดับ 1** ก่อนเพิ่มชั้นวิเคราะห์ใดๆ อีก · F-15 (ข้อมูลตั้งต้นครบ — มี investment share จาก `budget-analysis.ts` แล้ว) และ F-17 ส่วนที่เหลือยังเป็น quick win ที่ดึงมาได้ · Sprint 2 ยังหนักที่สุด (entity matching F-05 + ไม่พบ dataset รายสัญญา)

### 0.4 ผล API Discovery (Sprint 0 ข้อ 2–3 — ทดสอบจริง 2026-07-04) ✅ ทะลุ blocker แล้ว

**อัปเดต (แก้ผลทดสอบรอบแรกที่สรุปผิด):** รอบแรกลอง `opend.data.go.th/govspending/...` และ CKAN action ตรงๆ ที่ `opend.data.go.th/api/3/action/*` แล้วเจอ redirect ไป `/register_api/` เข้าใจผิดว่า key ใช้ไม่ได้ — ที่จริง **domain ผิด**. เอกสารทางการ (`get-ckan/datastore_search?resource_id=...`) ชี้ว่า `opend.data.go.th/get-ckan/...` **301 redirect ไปที่ `data.go.th/api/3/action/...`** (คนละ subdomain) — พอยิงตรงไปที่ `data.go.th` ก็ได้ JSON ที่ถูกต้องทันที ด้วย key เดิมนั่นเอง (ไม่ต้อง subscribe เพิ่ม)

**ยืนยันแล้วว่าใช้งานได้จริง:**

| อะไร | ผล |
|---|---|
| Base URL ที่ใช้งานได้จริง | `https://data.go.th/api/3/action/` (ไม่ใช่ `opend.data.go.th/govspending/` ตาม brief) |
| Auth | GET + header `api-key: <token>` — ตรงตามคู่มือ |
| `datastore_search?resource_id=...` | ✅ ทำงาน — ทดสอบกับ `egpwinner` ได้ 500,000 records จริง |
| `package_show` / `package_search` | ✅ ใช้ค้นหา dataset + resource_id ได้ (CKAN ระบุข้อมูลด้วย resource_id ต่อ package ไม่ใช่ endpoint name ตายตัวแบบที่ brief สื่อ) |

**resource_id จริงที่ยืนยันแล้ว (บันทึกไว้ใน `pipeline/config.py::KNOWN_RESOURCES`):**
- **`egpwinner`** (ผู้ชนะการเสนอราคา) — 5 resource, รวม ~500k+ แถว
- **`summary_cgdcontract`** — 1 resource/ปีงบ (2558–2568)

**⚠️ 2 ข้อจำกัดข้อมูลจริงที่ต้องรู้ก่อนสร้าง F-05/F-06/F-10:**
1. **`egpwinner` มาสก์เลข TIN** — ฟิลด์ `เลขประจำตัวนิติบุคคล` เป็น `"xxxx"` ทุกแถวที่สุ่มดู → แผน F-10 (เชื่อมเครือข่ายผู้ชนะด้วย TIN) **ใช้ตามแผนเดิมไม่ได้** ต้องหา fallback key (เช่น ชื่อผู้ชนะ + normalize) หรือแหล่งอื่น
2. **`summary_cgdcontract` เป็นข้อมูลระดับหน่วยงาน ไม่ใช่ระดับสัญญา** — มีแค่ `จำนวนโครงการ` + `วงเงินงบประมาณ` ต่อหน่วยงาน **ไม่มี** `price_build`/`sum_price_agree`/ผู้ชนะรายสัญญาตามที่ brief อ้าง (`cgdcontract`) → **ยังไม่พบ dataset ระดับรายสัญญา** ที่ F-05/F-06 ต้องใช้จริง ค้นหาด้วยคำหลักหลายแบบ (ราคากลางรายโครงการ, รายละเอียดสัญญา ฯลฯ) ยังไม่เจอ — เป็นงาน discovery ที่ยังไม่ปิด

**สถานะ Sprint 0:** ✅ ปลดบล็อกแล้ว — ingest stage ใช้งานได้จริงสำหรับ `egpwinner`/`summary_cgdcontract`; งานต่อไปคือ (ก) หา dataset รายสัญญาจริงสำหรับ F-05/F-06 (ข) ตัดสินใจ fallback key แทน TIN สำหรับ F-10


### 0.5 สถานะ Pipeline Scaffold (Sprint 0 ข้อ 4 — เสร็จ 2026-07-04)

โครง `pipeline/` ที่ repo root ครบ 5 ขั้น (ingest → raw → clean → analyze → publish) + `common/provenance.py` (traceability primitive):

- ✅ **F-04 starter รันได้จริง** — `python run.py benford --year 2568` อ่าน `budget-2568.csv` → คำนวณ Benford (first-digit + Chi-square + MAD/conformity) + normalized entropy รายกระทรวง → เขียน `apps/web/data/analysis-2568.json` (32 กระทรวง, ทุก record มี `_provenance`)
- ✅ **Provenance guard บังคับ** — `publish()` ปฏิเสธการเขียนถ้า record ใดขาด provenance (ตรง plan 4.2)
- ✅ **Ingest gate** — `datastore_search()` ไม่มี `DATA_GO_TH_API_KEY` → error ชัดเจน ชี้ทางแก้ (ไม่ fake data); ยืนยันแล้วว่า**ใช้งานได้จริง**กับ `egpwinner` (500k records, เขียนลง `raw/` ถูกต้อง) — ดูส่วนที่ 0.4
- ✅ commit แล้ว (`1223d88`) — `analysis-*.json` ที่สร้างเป็น artifact พิสูจน์ contract; Track B ยังไม่มีตัวอ่าน (งาน F-04 UI, Sprint 2)

### 0.6 Follow-ups จาก code review (บันทึก 2026-07-05)

**1. Regression tests คุมบั๊ก backfill — ✅ ทำแล้ว**
บั๊ก FY2569 (YoY = 0 ทั้งไฟล์ → ธง "เพิ่มผิดปกติ" หายเงียบ) ตอนนี้มี test คุม 2 ชั้น รันด้วย `npm test` (ใน `apps/web`, ใช้ node test runner ในตัว — ไม่มี dependency เพิ่ม):
- `apps/web/tests/data-invariants.test.mjs` — สำหรับทุกปีงบที่มีไฟล์ปีก่อนหน้าอยู่ด้วย: บังคับว่าต้องมีโครงการ `previous_amount > 0` เกิน 100 รายการ และมีธง `unusual_increase` อย่างน้อย 1 — ถ้า data release ใหม่ทำ matching พังจะ fail ทันที
- `apps/web/tests/thai-provinces.test.mjs` — unit test ตัวสกัดจังหวัด (prefix collision นคร*/สมุทร*, ไม่มี false positive เมื่อไม่มีคำ "จังหวัด")
ฝั่ง pipeline: `pipeline/tests/test_statistics.py` (16 golden tests ตาม plan 4.2 — Benford expected freq, MAD conformity, entropy, Z/IQR) รันด้วย `py -3 -m unittest discover -s tests` — **ยังไม่มี CI**; ขั้นต่อไปคือ GitHub Actions รัน `npm test` + unittest ทุก push (สถานะ 2026-12-06: web 13/13 ผ่าน · pipeline 16/16 ผ่าน · CI ยังค้าง → อยู่ในลำดับงานถัดไปข้อ 2 ของส่วน 0.7)

**2. `egpwinner` TIN ถูก mask → กระทบ F-10 ตรงๆ — ⚠️ ตัดสินใจแนวทางแล้ว รอ implement**
แผนเดิมของ brief ใช้ `winner_tin` เป็น key เชื่อมเครือข่ายผู้รับเหมา — ใช้ไม่ได้ (API mask เป็น "xxxx" ทุกแถว) **แนวทางที่เลือก:** ใช้**ชื่อผู้ชนะแบบ normalize** (ตัดคำนำหน้านิติบุคคล หจก./บจก./บมจ., collapse whitespace — ต่อยอด `clean/entity_matching.py::normalize_agency_name`) เป็น entity key แทน โดยมีเงื่อนไขบังคับตาม guardrails 4.1: (ก) UI ต้องติดป้าย "จับคู่ด้วยชื่อ อาจคลาดเคลื่อน" ทุกจุดที่แสดงเครือข่าย (ข) คู่ที่ confidence ต่ำไม่แสดง (ค) อัปเกรดเป็นข้อมูลจดทะเบียน DBD (ที่อยู่/กรรมการ) เมื่อหาแหล่งได้ — บันทึกไว้เพื่อไม่ให้ F-10 เริ่มด้วยสมมติฐานผิดใน Sprint 3

**3. ลำดับงานเพี้ยนจากแผน: F-04 (Sprint 2) เริ่มก่อน Sprint 1 — 🟡 รับทราบ + ปรับแผน**
F-04 starter ถูกสร้างก่อนเพื่อ**พิสูจน์ integration contract** (Track A → `apps/web/data/` → Track B) ว่าใช้ได้จริงตั้งแต่วันแรก — เป็น de-risking ที่คุ้ม แต่**milestone ถัดไปยังคงเป็น Sprint 1 ตามเดิม**: F-02 (methodology + แจ้งข้อผิดพลาด — สำคัญสุดเพราะเป็นรากความน่าเชื่อถือที่ทุก feature วิเคราะห์ต้องลิงก์ไป), F-01 ส่วนที่เหลือ (Top Movers + CPI real/nominal), F-03 ส่วนที่เหลือ (data dictionary + หน้า API docs สาธารณะ), F-13 — **ห้ามเดินหน้า F-04 UI (Sprint 2) ก่อน F-02 เสร็จ** เพราะกราฟ Benford ที่ไม่มีหน้า methodology รองรับขัดหลัก "คัดกรอง ไม่ใช่ตัดสิน"

### 0.7 งานที่ส่งมอบหลัง audit + ลำดับงานถัดไป (อัปเดต 2026-12-06)

**ส่งมอบแล้ว — 4 commit บน `main` (push แล้วทั้งหมด):**

| Commit | วันที่ | สิ่งที่ส่งมอบ | Feature ที่ได้ |
|---|---|---|---|
| `1223d88` | 2026-07-05 | แก้ FY2569 YoY backfill (ธง "เพิ่มผิดปกติ" กลับมา 211 โครงการ) · `/fiscal-overview` เป็น `lightweight-charts` · ประวัติงบ `/project/[id]` เป็นกราฟเส้นแกนซูม + %YoY · pipeline 5 ขั้น + F-04 starter · ปลดบล็อก CKAN API · งบรายจังหวัด + `/region`, `/province` | F-01, F-04, F-07, F-17 |
| `cb4fce5` | 2026-07-06 | single-pass province index · regression tests (web 13 + pipeline 16) · `/project/[id]?province=` (กรองรายการเฉพาะจังหวัด + ปุ่มดูทั้งโครงการ) · ตารางรายการ sort ได้ + แผงวิเคราะห์ (mean/median/กระจุกตัว) · หน่วยเงินไทยทั้งแอป (`lib/format.ts`) | F-01, F-04, F-07 |
| `02ba934` | 2026-07-06 | **Landing dashboard** "งบประมาณปีนี้เปลี่ยนไปอย่างไร" — YoY 4 ประเภทงบ + คำอธิบายภาษาชาวบ้าน, Top Movers รายกระทรวง/รายหน่วยงาน, ตารางกรองตามประเภทงบ (`lib/budget-analysis.ts` + `components/civic/BudgetInsights.tsx`) · redesign legend Sunburst (จัดอันดับ ชื่อเต็ม จำนวนเงินจริง + insight) | F-01, F-13, F-14 |
| `baf5fec` | 2026-07-06 | cache ของ budget-analysis ผูก `invalidateYear` ผ่าน `onYearInvalidated()` · Movers เทียบเฉพาะหน่วยที่มีทั้งสองปี (กัน rename นับซ้ำ) · encode ลิงก์ ministry | คุณภาพ/ความถูกต้อง |

**Caveat ข้อมูลที่พบระหว่างทำ (ต้องรู้ก่อนต่อยอด):**
- **ชื่อหน่วยงานในต้นทางสะกดต่างกันข้ามปี** — เช่น 2568 "กรมขนส่งทางบก" vs 2569 "กรมการขนส่งทางบก" → การจับคู่ระดับหน่วยงานด้วยชื่อตรงได้เพียง **387/2,978** (กระทรวงได้ 29/31) · ตัดสินใจ**ไม่** bridge ด้วย fuzzy match ในหน้า landing (เสี่ยงแสดงตัวเลขผิด) แต่แสดง caveat + ตัวนับ "ปรากฏใหม่/ไม่พบ" แทน · การแก้จริงคือ mapping table แบบ review แล้ว (งานเดียวกับ entity matching ของ F-05 — ทำทีเดียวใช้ได้สองที่)
- **ข้อมูลจังหวัดสกัดจากข้อความ** — ระบุพื้นที่ได้ ~19.7% ของงบ (฿946 พันล้าน) ส่วนที่เหลือเป็นงบส่วนกลาง/บุคลากร · กทม. อาจสูงเกินจริงเพราะสำนักงานใหญ่อยู่ กทม. (UI ระบุไว้แล้ว)
- **`project.history` จาก ETL เก็บแค่ปีก่อนหน้า 1 ปี** — หน้าโครงการสร้างประวัติข้ามปีเองผ่าน `getProjectHistoryAcrossYears()` (ปัจจุบันมีข้อมูล 3 ปี: 2567–2569)

**ลำดับงานถัดไป (เรียงตามความสำคัญ):**
1. **F-02 Methodology + แจ้งข้อผิดพลาด** — blocker ของทุกอย่างที่เหลือ (หน้า static + ลิงก์จากทุกหน้าข้อมูล + data version/commit hash + ฟอร์ม → GitHub issue)
2. **CI** — GitHub Actions รัน `npm test` (apps/web) + `unittest` (pipeline) ทุก push (test มีแล้ว ยังไม่มี CI)
3. **F-13 rule engine** — รวมข้อความสรุปที่กระจายอยู่ให้เป็น engine เดียว สร้าง 3–5 ข้อค้นพบพร้อมลิงก์ "ดูที่มา"
4. **F-15 ลงทุน ≥20% (ม.20)** — quick win: investment share มีใน `budget-analysis.ts` แล้ว + วงเงินขาดดุลใน `fiscal-summary.json` → gauge + เงื่อนไขสอง
5. **F-01 CPI real vs nominal** · **F-03 data dictionary + หน้า API docs สาธารณะ**
6. **Entity mapping table** (review แล้ว) สำหรับชื่อหน่วยงานข้ามปี → ปลด Movers รายหน่วยงาน + เป็นฐานของ F-05
7. ค้างจาก Sprint 0: หา **dataset รายสัญญา** (price_build/sum_price_agree) สำหรับ F-05/F-06

---

## 1. Roadmap & Sprint Planning

### Sprint 0 — Pre-flight (3–5 วัน ก่อนเริ่ม Sprint 1)

ตาม callout "สมมติฐานที่ต้องยืนยันก่อน" ใน Brief:

1. ~~Audit เว็บปัจจุบัน — ฟีเจอร์ไหนมีแล้ว ปรับ backlog ตามจริง~~ ✅ **เสร็จ 2026-07-04** — ผลอยู่ในส่วนที่ 0.3 ด้านบน
2. ~~ขอ API key ฟรีจาก `data.go.th`~~ ✅ **เสร็จ + ยืนยันใช้งานได้จริง 2026-07-04** — ดูส่วนที่ 0.4
3. ~~ทดสอบทุก endpoint ด้วย Postman~~ ✅ **ทดสอบแล้ว 2026-07-04 (ผ่าน httpx แทน Postman) → base URL จริงคือ `data.go.th/api/3/action/` (brief เขียน path เก่า), `datastore_search` ใช้งานได้จริงกับ `egpwinner`/`summary_cgdcontract`** ดูส่วนที่ 0.4 (ยังต้องหา resource รายสัญญาแบบละเอียดสำหรับ F-05/F-06 เพิ่ม)
4. ~~ตั้งโครง repo: `pipeline/`~~ ✅ **เสร็จ 2026-07-04** — โครง 5 ขั้นครบ, F-04 starter (Benford+entropy) รันได้จริงบน CSV เดิม, provenance guard ทำงาน (ดูส่วนที่ 0.5)

### Sprint 1 (สัปดาห์ 1–2) — P0: Quick wins + รากฐานความน่าเชื่อถือ

**ฟีเจอร์:** F-01, F-02, F-03, F-13
**ความคืบหน้า (2026-12-06):** F-01 🟢 (Top Movers + YoY ทุกระดับบน landing — เหลือ CPI) · F-13 🟡 (ข้อความสรุปฝังในหน้า — ยังไม่เป็น engine) · F-03 🟡 (export CSV/JSON มี — เหลือ data dictionary/หน้า docs สาธารณะ/Parquet) · **F-02 🔴 = งานถัดไปอันดับ 1**
**เป้าหมาย:** เปลี่ยนเว็บจาก "ดูข้อมูล" เป็น "เห็นประเด็น" ด้วยเลขคณิต + rule-based ล้วน (ยังไม่มี ML) และวางรากความโปร่งใส (methodology + API) ก่อนปล่อยชั้นวิเคราะห์ใด ๆ

| สัปดาห์ | Track A (Pipeline) | Track B (Web UI) |
|---|---|---|
| 1 | ดึง CPI (ธปท.) · สคริปต์คำนวณ YoY delta (nominal + real) → JSON · เตรียม bulk export (JSON/CSV/Parquet) + data dictionary | หน้า Methodology (static) + ฟอร์มแจ้งข้อผิดพลาดผูก GitHub issue/Google Form · แสดง data version/commit hash |
| 2 | Rule engine F-13 (if-then บนตัวชี้วัดหลัก อ้างตัวเลขจริงเสมอ) | หน้า Top Movers + ป้าย %YoY ทุกรายการ · แถบ Automated Insights 3–5 ข้อ (กดดูที่มาได้) · หน้า API docs + ปุ่ม bulk download หน้าแรก |

**Definition of Done Sprint 1:** เกณฑ์ "เสร็จเมื่อ" ของ F-01/F-02/F-03/F-13 ผ่านครบ + ทุกหน้าข้อมูลลิงก์ไป methodology

### Sprint 2 (สัปดาห์ 3–4) — P1: ชั้นวิเคราะห์ + เชื่อมการใช้จริง + มหภาค

**ฟีเจอร์:** F-04, F-05, F-06, F-07 (จุลภาค) + F-14, F-15, F-16, F-17 (มหภาค/วินัยการคลัง)
**เป้าหมาย:** เว็บ "ชี้เป้า" ได้จริงด้วยสถิติ (ไม่ต้องมีฉลากทุจริต) + เห็น "เงินไปถึงใคร" ผ่าน e-GP + มุมมองวินัยการคลังครบ 4 กรอบ

> ⚠️ Sprint นี้หนักที่สุด (8 ฟีเจอร์) — งานวิกฤตคือ **entity matching** ชื่อหน่วยงานระหว่างงบตั้ง ↔ e-GP (Brief เตือนว่าเป็นงานกินเวลาจริง) เริ่มตั้งแต่วันแรกของสัปดาห์ 3 หากไม่ทันให้ตัด F-06 (พึ่ง F-05) ไปต้น Sprint 3 ก่อนตัดตัวอื่น

| สัปดาห์ | Track A (Pipeline) | Track B (Web UI) |
|---|---|---|
| 3 | ดึง `cgdcontract` + `egpwinner` (incremental, เก็บ raw) · **entity matching** หน่วยงาน/ปีงบ · สถิติ F-04: Benford (`benford_py` + Chi-square), Z-score/IQR, entropy → JSON รายหน่วยงาน · จัดหมวดรายจ่าย F-14 จาก `bb_transaction_type` | กราฟ Benford + ป้าย outlier รายหน่วยงาน · donut/stacked โครงสร้างงบ (F-14) · toggle per capita / %GDP (F-07 — join ประชากร สปค. + GDP สศช./ธปท.) |
| 4 | Regression ราคาต่อหน่วย F-06 (`statsmodels`/`scikit-learn` ควบคุมพื้นที่/ขนาด) → residual band · ดึงตัวเลข สบน./MTFF/วงเงินขาดดุล (F-15–F-17) — **ข้อมูลจริงเท่านั้น ห้ามใช้ค่าจำลองจาก prototype** | หน้า project → สัญญา e-GP จริง (ผู้ชนะ, ราคากลาง `price_build` vs ตกลง `sum_price_agree`, วิธีจัดหา, จำนวนผู้แข่ง) · กราฟ residual band · gauge ลงทุน ≥20% (**ม.20**) + % ผูกพันข้ามปี + จอหนี้ 4 อัตราส่วน (**ม.50**) |

**Definition of Done Sprint 2:** เกณฑ์ "เสร็จเมื่อ" F-04–F-07, F-14–F-17 ผ่านครบ + อ้างมาตรากฎหมายถูกต้องทุกจุด

### Sprint 3 (สัปดาห์ 5–6) — P2: ขั้นสูง + ความยั่งยืน

**ฟีเจอร์:** F-08, F-09, F-10, F-11, F-12, F-18
**เป้าหมาย:** Risk scoring แบบอธิบายได้ + เครือข่ายฮั้วประมูล + ขยายท้องถิ่น + เปิด open-source

| สัปดาห์ | Track A (Pipeline) | Track B (Web UI) |
|---|---|---|
| 5 | Feature engineering red flags 9 ตัว (ภาคผนวก B.8) · Isolation Forest (ไม่มีฉลาก) / XGBoost+SMOTE (ถ้ามีคดี ป.ป.ช./สตง.) + SHAP วัดด้วย Precision-Recall · ดึง `dla_*` (F-09) · กราฟ NetworkX + DBD (community detection, centrality) | หน้า Risk List (filter + แถบสี + export) · Project Detail: คะแนน + SHAP breakdown รายปัจจัย · หน้าเทียบงบ อปท. รายจังหวัด |
| 6 | ชุดตัวเลข ม.28 + งบบุคลากรแฝง (F-18) พร้อม methodology การประมาณการ · แยก data pipeline เป็น public repo + license + contribution guide (F-12) | Network View (D3/Cytoscape คลิก node ได้) · toggle ต้นทุนแฝง ม.28 อัปเดตทุกกราฟ + ป้าย "ประมาณการ" บังคับ · Crowdsource MVP (F-11): แผนที่ + ฟอร์ม + คิว moderation + PDPA review |

**Definition of Done Sprint 3:** เกณฑ์ "เสร็จเมื่อ" F-08–F-12, F-18 ผ่านครบ + ทุกหน้าใหม่มีคำเตือนตายตัวตาม C.7

---

## 2. Task Breakdown (จากส่วนที่ 3 ของ Brief)

| Feature ID | Feature Name | Priority | Technical Implementation Key (อ้างภาคผนวก B) | Dependencies | Acceptance Criteria ("เสร็จเมื่อ") |
|---|---|---|---|---|---|
| F-01 | ตัวชี้วัดการเปลี่ยนแปลง YoY อัตโนมัติ | P0 | เลขคณิตล้วน pre-compute delta ตอน build · เทียบเงินเฟ้อ real vs nominal (CPI ธปท.) | ข้อมูลงบหลายปี (มีแล้ว) + CPI | เห็น top movers ใน 1 คลิก ทุกรายการมี % เปลี่ยนแปลงกำกับ |
| F-02 | หน้า Methodology + แจ้งข้อผิดพลาด | P0 | Static page + ฟอร์ม→GitHub issue/Google Form + data version/commit hash | บันทึกกระบวนการแปลง + changelog | ทุกหน้าข้อมูลลิงก์ไป methodology และแจ้งข้อผิดพลาดรายรายการได้ |
| F-03 | Public API + Bulk download | P0 | Pre-generated JSON/CSV/Parquet + CDN (ไม่ต้องมี backend หนัก) + schema/data dictionary | ชุดข้อมูลงบที่แปลงแล้ว | ดึงงบทั้งปีผ่าน URL เดียว + หน้า docs อธิบายฟิลด์ |
| F-13 | Automated Insights (ภาพรวม) | P0 | Rule-based if-then บนตัวชี้วัดหลัก (ไม่ใช้ LLM ก่อน) อ้างตัวเลขจริงเสมอ | ตัวชี้วัดจาก F-14–F-17 (เวอร์ชันแรกใช้ตัวชี้วัดจาก F-01 ได้) | หน้าแรกแสดงข้อค้นพบ 3–5 ข้อ แต่ละข้อกดดูตัวเลข/ที่มาได้ |
| F-04 | ชั้นสถิติเบื้องต้น | P1 | **B.1:** Benford+Chi-square (`benford_py`), Z-score/IQR (`scipy.stats`) · **B.4:** entropy — pre-compute เป็น JSON, web แค่ render | ข้อมูลงบที่มี (มูลค่า + สังกัด) | ทุกหน่วยงานมีตัวชี้วัด Benford + outlier ถูก mark อัตโนมัติ |
| F-05 | เชื่อมงบตั้ง ↔ e-GP | P1 | API `cgdcontract` + `egpwinner` (`requests`/`httpx`) + entity matching ชื่อหน่วยงาน/ปีงบ | API key data.go.th (Sprint 0) | คลิกจากรายการงบ → เห็นสัญญาจริง + ผู้ชนะ + ราคา |
| F-06 | เทียบราคาต่อหน่วย | P1 | **B.1:** Regression + residual analysis (`statsmodels`/`scikit-learn`) ควบคุมพื้นที่/ขนาด → กราฟ band | F-05 + ราคามาตรฐานสำนักงบฯ | โครงการหลุด band ถูก mark พร้อมค่าต่างจากค่ากลาง |
| F-07 | บริบทตัวเลข (per capita/%GDP/peer) | P1 | เลขคณิต join ประชากร (สปค.) + GDP (สศช./ธปท.) | ข้อมูลประชากร + GDP | ตัวเลขสำคัญสลับดู ต่อหัว/%GDP ได้ |
| F-14 | Fiscal Space | P1 | จัดหมวดรายจ่าย (ประจำ/หนี้/ลงทุน/อื่น) + donut/stacked chart | งบจำแนกประเภท + `bb_transaction_type` | เห็นสัดส่วนโครงสร้างงบ + % พื้นที่เหลือ |
| F-15 | เฝ้าระวังรายจ่ายลงทุน ≥20% (**ม.20**) | P1 | คำนวณสัดส่วน + gauge/threshold + เงื่อนไขสอง (≥ วงเงินขาดดุล) | งบลงทุน vs รวม + วงเงินขาดดุล (เอกสารงบ/MTFF) | แสดงสัดส่วนเทียบ 20% + เตือนอัตโนมัติเมื่อสุ่มเสี่ยง |
| F-16 | ภาระผูกพันข้ามปี | P1 | จำแนกรายการผูกพันจากข้อมูลงบ + trend รายปี | งบผูกพันจากเอกสารงบประมาณ | แสดง % ผูกพันภาพรวม + เจาะรายหน่วยงานได้ |
| F-17 | จอหนี้สาธารณะ + 4 กรอบ (**ม.50**) | P1 | ตัวเลขจริง สบน. (pdmo.go.th) + พยากรณ์ MTFF · กราฟเส้น+เพดาน · gauge ครบ 4 อัตราส่วน (หนี้/GDP ≤70%, ภาระหนี้/รายได้ ≤35%, หนี้ตปท./หนี้รวม ≤10%, ภาระหนี้ตปท./รายได้ส่งออก ≤5%) | สบน. + MTFF + ธปท./สศช. | แสดงหนี้จริง + พยากรณ์ + สถานะครบ 4 อัตราส่วน |
| F-08 | Risk Scoring + SHAP | P2 | **B.5:** Isolation Forest (unsupervised) หรือ XGBoost ถ้ามีฉลาก + `SHAP` · ระวัง class imbalance (SMOTE/`imbalanced-learn`) วัดด้วย Precision-Recall · features จาก **B.8** (9 red flags) | F-05, F-06 + คดี ป.ป.ช./สตง. (ถ้ามี) | Project detail แสดงคะแนน + breakdown เหตุผลรายปัจจัย |
| F-09 | ขยายงบท้องถิ่น (อปท.) | P2 | Endpoints `dla_type`, `dla_allocate_income_type`, `dla_self_income_type`, `dla_subsidy_income_type` | API key (Sprint 0) | ค้น/เทียบงบ อบจ./เทศบาล รายจังหวัดได้ |
| F-10 | Network View จับฮั้วประมูล | P2 | **B.6:** `NetworkX` community detection + centrality (**B.2:** adjacency matrix) + DBD ที่อยู่จดทะเบียน · render D3/Cytoscape | `egpwinner` + DBD (+F-05) | เห็น + คลิกสำรวจกลุ่มผู้รับเหมาต้องสงสัยได้ |
| F-11 | Crowdsource ตรวจโครงการ | P2 | แผนที่ + ฟอร์ม + moderation กันข้อมูลเท็จ + **PDPA review** | พิกัดโครงการ e-GP (F-05) | รายงานสถานะ+รูป+พิกัดได้ แสดงบนแผนที่ |
| F-12 | แยก open-source project กลาง | P2 | Public repo + license + governance/contribution guide · แยก pipeline ออกจาก UI | โครงสร้างโปรเจกต์ทั้งหมด | คนนอก clone/contribute/deploy เองได้ |
| F-18 | โหมดต้นทุนแฝง ม.28 | P2 | Toggle สลับชุดตัวเลข base vs รวมแฝง อัปเดตกราฟหนี้/โครงสร้างพร้อมกัน | รายงาน ม.28 (สบน./คลัง) + ประมาณการงบบุคลากรแฝง (+F-14, F-17) | Toggle ทำงาน + **ระบุชัดว่าประมาณการ พร้อมวิธีคำนวณ/ที่มา (บังคับ)** |

---

## 3. Technical Workflow & Toolchain (อ้างภาคผนวก B.9 + ส่วนที่ 4–5)

### 3.1 Data Pipeline Workflow (5 ขั้น)

```
[1 INGEST] ─→ [2 RAW STORE] ─→ [3 CLEAN + MATCH] ─→ [4 ANALYZE] ─→ [5 PRE-COMPUTE + PUBLISH]
```

**ขั้น 1 — Ingest (`requests`, `httpx`)**
ดึงจาก `https://opend.data.go.th/govspending/` (api-key ใน header) แบบ **incremental** กัน rate limit · ใช้ `govspending.data.go.th/bulk/download` สำหรับข้อมูลย้อนหลังทั้งปี · แหล่งมหภาค (สบน., MTFF, สศช./ธปท., สำนักงบฯ) เป็นรายงานรายปี — ดึงมา pre-compute ไม่ใช่ real-time

**ขั้น 2 — Raw Store (PostgreSQL / Parquet)**
เก็บ raw API response **ดิบเสมอ** (ข้อบังคับจาก Brief ส่วนที่ 5) เผื่อย้อนแก้ตรรกะการแปลง · ติด timestamp + source version ทุกชุด

**ขั้น 3 — Clean + Entity Matching (`pandas`, `numpy`)**
งานกินเวลาที่สุดของทั้งโปรเจกต์: normalize ชื่อหน่วยงานที่เขียนไม่สม่ำเสมอ, แปลงตัวเลข string มี comma, จับคู่รายการงบ ↔ สัญญา e-GP (fuzzy match + reviewed mapping table) · ทุก mapping ต้องมี confidence score และตรวจ manual สำหรับคู่ที่ต่ำ

**ขั้น 4 — Analyze (Python ทั้งหมด — ไม่มีการวิเคราะห์ฝั่ง client)**

| ชั้นวิเคราะห์ | เครื่องมือ (B.9) | ฟีเจอร์ |
|---|---|---|
| เลขคณิต YoY / บริบท | `pandas`, `numpy` | F-01, F-07, F-14–F-16 |
| สถิติ (Benford, Z/IQR, entropy, regression residual) | `scipy.stats`, `statsmodels`, `benford_py` | F-04, F-06 |
| ML (anomaly / risk score) + explainability | `scikit-learn`, `XGBoost`/`LightGBM`, `imbalanced-learn`, `SHAP` | F-08 |
| เครือข่าย | `NetworkX`, `igraph` | F-10 |
| NLP/DL (เมื่อมีเหตุผลรองรับเท่านั้น — ตาราง DL มักแพ้ XGBoost) | WangchanBERTa, `PyTorch` | ต่อยอดหลัง P2 (TOR similarity) |

ลำดับติดตั้งตามคำแนะนำ B.9: `pandas + scipy + statsmodels + benford_py` → เพิ่ม `scikit-learn + XGBoost + SHAP` → เพิ่ม `NetworkX`

**ขั้น 5 — Pre-compute + Publish (ลดภาระ client)**
ข้อมูลอัปเดตรายปี → **ไม่ต้องมี backend หนัก** ทำตามนี้:

1. คำนวณผลวิเคราะห์ทุกตัว (delta %, Benford stats, outlier flags, residuals, risk scores + SHAP values, network communities, ตัวชี้วัดมหภาค) ณ เวลา build
2. Serialize เป็น static JSON (per-entity, per-project) + CSV/Parquet (bulk) — **ทุก record ฝัง provenance**: สูตร/พารามิเตอร์, source dataset + version/commit hash, วันที่คำนวณ
3. Push ขึ้น CDN · ฝั่ง web แค่ fetch + render (กราฟ Benford, band, gauge, network) — client คำนวณได้เฉพาะงานเบา เช่น toggle F-18 ที่สลับชุดตัวเลขที่ pre-compute ไว้แล้วทั้งสองชุด
4. Rule engine ของ F-13 รันตอน build → insights JSON พร้อม pointer ไปตัวเลขต้นทาง

### 3.2 CI/CD ของ Pipeline

รัน pipeline เป็น batch job (GitHub Actions/cron) → validate → เขียน artifact เวอร์ชันใหม่ → เว็บชี้ไปเวอร์ชันล่าสุด · rollback = ชี้กลับเวอร์ชันก่อน · changelog อัตโนมัติเข้า F-02

---

## 4. Guardrails & Quality Assurance

### 4.1 QA Checklist ก่อน release ทุกครั้ง (บังคับตามส่วนที่ 6 + C.7)

**Explainability / "คัดกรอง ไม่ใช่ตัดสิน"**
- [ ] ทุก flag/คะแนนมีข้อความกำกับตายตัว: "เป็นการคัดกรองเชิงสถิติ ไม่ใช่ข้อสรุปว่าทุจริต ต้องตรวจสอบยืนยันโดยเจ้าหน้าที่"
- [ ] ทุกคะแนน/flag/ตัวเลข **กดดูที่มาได้** — สูตร, ข้อมูลตั้งต้น, เวอร์ชันชุดข้อมูล (ข้อกำหนด ไม่ใช่ทางเลือก)
- [ ] Risk score (F-08) แสดง SHAP breakdown รายปัจจัย — ห้ามเป็นกล่องดำ
- [ ] ไม่มี UI ใดใช้คำตัดสิน ("ทุจริต", "โกง") — ใช้ "ผิดปกติเชิงสถิติ / ควรตรวจสอบเพิ่ม"
- [ ] ทุกหน้าแสดงที่มาข้อมูล + วันที่อัปเดต

**ความถูกต้องข้อมูล/กฎหมาย**
- [ ] F-13–F-18 ใช้ตัวเลขจริงจาก สบน./MTFF/สำนักงบฯ — **ไม่มีค่าจำลองจาก prototype หลงเหลือ**
- [ ] อ้างมาตราถูกต้อง: เพดานหนี้ 70% = **ม.50** · ลงทุน ≥20% = **ม.20** · หนี้กึ่งการคลัง = **ม.28** (พ.ร.บ.วินัยการเงินการคลังฯ 2561)
- [ ] F-18 กำกับ "ประมาณการ" + แสดงวิธีคำนวณทุกครั้ง — ห้ามนำเสนอเป็นข้อเท็จจริง

**PDPA (โดยเฉพาะ F-10, F-11)**
- [ ] ใช้เฉพาะข้อมูลเปิดที่เผยแพร่โดยชอบ (e-GP, DBD) — ไม่ scrape ข้อมูลส่วนบุคคลเพิ่ม
- [ ] แสดงข้อมูลนิติบุคคลเฉพาะบริบทจัดซื้อภาครัฐ ไม่ profile บุคคลธรรมดา
- [ ] F-11: ฟอร์ม crowdsource มี consent, ไม่บังคับเก็บ identity, มี moderation ก่อนเผยแพร่, ช่องทาง takedown
- [ ] มีนโยบายความเป็นส่วนตัว + ระยะเวลาเก็บข้อมูลชัดเจน

**คุณภาพพื้นฐาน**
- [ ] Responsive ถึงมือถือ · keyboard focus มองเห็น · respect reduced-motion · โหลดเร็ว (static JSON + CDN)

### 4.2 Testing Strategy (เน้น Traceability)

| ระดับ | วิธี | ครอบคลุม |
|---|---|---|
| **Unit (pipeline)** | pytest ต่อฟังก์ชันสถิติ เทียบ **golden dataset** ที่คำนวณมือ/อ้างอิงตำรา (Benford expected freq, Z-score, entropy, residual) | F-01, F-04, F-06, F-14–F-17 |
| **Data validation** | Schema check (pandera/Great Expectations) หลังทุกขั้น pipeline: ยอดรวมตรงต้นฉบับ, ไม่มี null ผิดที่, ผลรวมหมวด = งบรวม | ทุกฟีเจอร์ |
| **Provenance test** | ทดสอบอัตโนมัติว่า output JSON ทุก record มีฟิลด์ provenance ครบ (สูตร, source, version, date) — fail build ถ้าขาด | ข้อบังคับ traceable |
| **Trace audit (manual)** | สุ่ม 10 flag/คะแนนต่อ release → กด "ดูที่มา" บน UI → คำนวณย้อนกลับด้วยมือจาก raw data ต้องได้ค่าตรงกัน | F-04, F-06, F-08, F-13 |
| **Model eval** | F-08 วัดด้วย **Precision-Recall/F1 (ห้ามใช้ Accuracy)** · stability check: ข้อมูลเดิม+seed เดิม → คะแนนเดิม · SHAP values รวมกัน ≈ คะแนนจริง | F-08 |
| **Entity matching QA** | Precision/recall ของการจับคู่งบ↔e-GP บน sample ที่ label มือ ≥ เกณฑ์ (เช่น precision 95%) ก่อนเปิด F-05 | F-05, F-06, F-08, F-10 |
| **E2E (web)** | Playwright: คลิกรายการงบ→สัญญา, toggle F-18, กดดูที่มาทุกประเภท flag, ฟอร์มแจ้งข้อผิดพลาดสร้าง issue จริง | Track B |
| **Regression ต่อ release ข้อมูลใหม่** | Diff ผลวิเคราะห์เวอร์ชันเก่า/ใหม่ — การเปลี่ยนแปลงใหญ่ผิดคาดต้องอธิบายได้ก่อน publish | pipeline ทั้งหมด |

---

## 5. Risk & Mitigation Plan

| # | ความเสี่ยง | โอกาส | ผลกระทบ | แนวทางรับมือ |
|---|---|---|---|---|
| 1 | **API govspending ล่ม/เปลี่ยน schema/rate limit** (Brief เตือนว่าชื่อฟิลด์เปลี่ยนได้) | กลาง | สูง | ทดสอบ endpoint ด้วย Postman ก่อนเขียนโค้ด (Sprint 0) · เก็บ raw response + ดึง incremental · สถาปัตยกรรม static JSON ทำให้เว็บ**ไม่ล่มตาม API** — เสิร์ฟข้อมูลเวอร์ชันล่าสุดที่มีเสมอ + แสดงวันที่อัปเดต |
| 2 | **ข้อผิดพลาดจากการแปลง PDF→ตาราง** (ตัวเลขตกหล่น ชื่อเพี้ยน) | สูง | สูง | Data validation ยอดรวมเทียบเอกสารต้นฉบับ · F-02 ให้ผู้ใช้แจ้งผิดรายรายการ + changelog แก้ไข · แสดง data version ให้ตรวจย้อนได้ |
| 3 | **Entity matching งบ↔e-GP แม่นไม่พอ** → ลิงก์สัญญาผิดโครงการ | สูง | สูง | เผื่อเวลามากที่สุดใน Sprint 2 · เกณฑ์ precision ก่อนเปิดใช้ · คู่ confidence ต่ำ = ไม่แสดง (ดีกว่าแสดงผิด) · UI ระบุ "จับคู่อัตโนมัติ อาจคลาดเคลื่อน" |
| 4 | **False positive ชี้หน่วยงาน/บุคคลผิด** → เสียหายชื่อเสียง/คดี | กลาง | **วิกฤต** | Guardrails ข้อ 4.1 ทั้งหมด (ข้อความกำกับ + SHAP + traceable) · เลือก threshold แบบ conservative · trace audit ก่อนทุก release · ช่องทางโต้แย้ง/takedown |
| 5 | **ถูกปัดตกว่าเป็น "เครื่องมือฝ่ายค้าน"** (ข้อจำกัดเชิงโครงสร้าง) | สูง | กลาง | F-02 methodology โปร่งใสตั้งแต่ Sprint 1 · F-03 เปิดข้อมูลให้ตรวจทานเราได้ · F-12 แยก open-source เป็นกลาง |
| 6 | **Sprint 2 งานล้น (8 ฟีเจอร์)** | สูง | กลาง | แยก 2 track ขนานกัน · F-06 เป็นตัวแรกที่เลื่อนไป Sprint 3 ได้ (พึ่ง F-05) · F-14–F-16 เป็นเลขคณิต+chart — มอบให้ Track B นำได้ |
| 7 | **ไม่มีฉลากทุจริตพอสำหรับ supervised model (F-08)** | สูง | กลาง | เริ่มจาก Isolation Forest (unsupervised) ตามแผนใน Brief · ใช้ XGBoost ต่อเมื่อมีคดี ป.ป.ช./สตง. + จัดการ imbalance ด้วย SMOTE · สื่อสารเป็น "การคัดกรอง" เสมอ |
| 8 | **ข้อมูลมหภาค (สบน./MTFF) เป็นรายงาน ไม่ใช่ API** → แปลงมือผิดพลาด | กลาง | สูง | Double-entry (สองคนกรอก เทียบกัน) · เก็บ PDF ต้นฉบับ + หน้าอ้างอิงใน provenance · อัปเดตรายปีตามรอบเอกสาร |
| 9 | **Crowdsource (F-11) ถูกใช้ปล่อยข้อมูลเท็จ/ละเมิด PDPA** | กลาง | สูง | Moderation ก่อนเผยแพร่ · จำกัดเป็น MVP วงแคบก่อน · PDPA review เป็นเงื่อนไขเปิดใช้ (อยู่ใน DoD Sprint 3) |
| 10 | **อ้างมาตรากฎหมายผิด** → ทำลายความน่าเชื่อถือทั้งระบบ | ต่ำ | **วิกฤต** | ตาราง mapping มาตรา (ม.20/ม.50/ม.28) เป็น constant กลางที่เดียวในโค้ด · เข้า QA checklist บังคับ · ให้ผู้รู้กฎหมายการคลัง review ข้อความก่อน release แรก |

---

*แผนนี้ยึด Brief เป็นแหล่งความจริง: ลำดับ P0→P1→P2 ตามส่วนที่ 3 · เทคนิคทุกข้อจากภาคผนวก B · เกณฑ์ตรวจรับ = ช่อง "เสร็จเมื่อ" ของแต่ละฟีเจอร์ · ข้อควรระวังส่วนที่ 6 เป็นข้อบังคับ ไม่ใช่ทางเลือก*
