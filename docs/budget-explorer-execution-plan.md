# Execution Plan — Budget Explorer: จาก "เครื่องมือสำรวจ" สู่ "ระบบตรวจสอบ"

**เอกสารอ้างอิง:** Development Brief (budget-explorer-dev-brief) · **จัดทำ:** 2026-07-04
**หลักการกำกับสูงสุด (Non-negotiable):** **"คัดกรอง ไม่ใช่ตัดสิน"** — ทุก flag/คะแนนความเสี่ยงเป็นการคัดกรองเชิงสถิติ ไม่ใช่ข้อสรุปว่าทุจริต ทุกผลวิเคราะห์ต้อง **traceable** (กดดูที่มาได้) และมีข้อความกำกับตายตัวทุกหน้า (ตามส่วนที่ 6 + ภาคผนวก C.7 ของ Brief)

**สถาปัตยกรรมหลัก:** แยก 2 ส่วนเด็ดขาดตามหมายเหตุเชิงเทคนิค (ส่วนที่ 5 ของ Brief)

| ส่วน | หน้าที่ | เทคโนโลยี |
|---|---|---|
| **Track A — Data Pipeline** | ดึง API → clean/entity matching → วิเคราะห์ (สถิติ/ML/เครือข่าย) → **pre-compute** ผลเป็น static JSON/CSV/Parquet | Python (`requests`/`httpx`, `pandas`, `scipy`, `statsmodels`, `benford_py`, `scikit-learn`, `XGBoost`+`SHAP`, `NetworkX`) |
| **Track B — Web UI** | render ผลสำเร็จรูปจาก JSON + CDN เท่านั้น — **ห้าม**วิเคราะห์หนักฝั่ง client | Web framework เดิมของ Budget Explorer + D3/Cytoscape (เฉพาะ network view) |

---

## 1. Roadmap & Sprint Planning

### Sprint 0 — Pre-flight (3–5 วัน ก่อนเริ่ม Sprint 1)

ตาม callout "สมมติฐานที่ต้องยืนยันก่อน" ใน Brief:

1. Audit เว็บปัจจุบัน — ฟีเจอร์ไหนมีแล้ว ปรับ backlog ตามจริง
2. ขอ API key ฟรีจาก `data.go.th` (ลงทะเบียน → ยืนยันอีเมล/Digital-ID → รับ User Token ส่งใน HTTP header)
3. ทดสอบทุก endpoint ด้วย Postman ทีละตัว (`cgdcontract`, `egpwinner`, `bbgf_summary`, `bb_transaction_type`, `dla_*`) — ชื่อฟิลด์อาจเปลี่ยนจากเอกสาร
4. ตั้งโครง repo แยก `pipeline/` กับ `web/` + ที่เก็บ raw API response (เก็บดิบเสมอ)

### Sprint 1 (สัปดาห์ 1–2) — P0: Quick wins + รากฐานความน่าเชื่อถือ

**ฟีเจอร์:** F-01, F-02, F-03, F-13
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
