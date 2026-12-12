/* 합성 예시. 실제 과제·기관 문서가 아니다. */
(function (root) {
  var EX1 = [
    '[연구계획서 요약]',
    'IRB 과제번호: 2026-1187',
    '계획서 번호: AMX-2210-201',
    '계획서 버전: Version 2.0 (2026-09-14)',
    '연구과제명: KRAS G12C 변이 양성 진행성 비소세포폐암 환자에서 AMX-2210의 유효성과 안전성을 평가하는 제2상, 공개, 단일군 임상시험',
    '임상시험 단계: 제2상',
    '의뢰자: 가상제약 A',
    '연구책임자: 종양내과 ○○○ 교수',
    '담당자 연락처: 02-0000-0000',
    '연구비: 000,000천원',
    '연구기간: IRB 승인일로부터 36개월',
    '목표 대상자 수: 전체 120명, 본원 18명',
    '시험용 의약품: AMX-2210 (경구용 KRAS G12C 공유결합 억제제), 1일 1회 경구 투여',
    '',
    '선정기준',
    '1. 만 19세 이상의 성인',
    '2. 조직학적 또는 세포학적으로 확진된 국소진행성 또는 전이성 비소세포폐암',
    '3. 중앙검사실 또는 기관 검사에서 KRAS G12C 변이가 확인된 자',
    '4. 백금 기반 항암화학요법과 면역관문억제제를 포함한 1가지 이상의 이전 전신 치료 후 질병이 진행된 자',
    '5. ECOG 수행능력 상태 0-1',
    '6. RECIST v1.1에 따른 측정 가능 병변이 1개 이상 있는 자',
    '7. 적절한 장기 기능: ANC ≥ 1,500/μL, 혈소판 ≥ 100,000/μL, 헤모글로빈 ≥ 9.0 g/dL, AST 및 ALT ≤ 2.5 × ULN, 총 빌리루빈 ≤ 1.5 × ULN, 크레아티닌 청소율 ≥ 50 mL/min',
    '8. 보관 종양 조직 검체를 제공할 수 있는 자',
    '9. 서면 동의서에 자발적으로 서명한 자',
    '',
    '제외기준',
    '1. 치료받지 않았거나 증상이 있는 뇌전이. 단, 치료 후 4주 이상 안정적인 뇌전이는 허용',
    '2. 연수막 전이',
    '3. 이전에 KRAS G12C 억제제 투여력이 있는 자',
    '4. 첫 투여 전 3주 이내에 전신 항암치료를 받은 자',
    '5. 활동성 B형 간염 또는 C형 간염',
    '6. QTcF > 470 msec',
    '7. 임신 또는 수유 중인 여성',
    '',
    '병용금지 약물',
    '- 강력한 CYP3A4 억제제 및 강력한 CYP3A4 유도제는 병용 금지',
    '- 중등도 CYP3A4 억제제는 주의하여 병용',
    '- P-gp 억제제는 주의하여 병용'
  ];

  var EX4 = EX1.slice();
  EX4[3] = '계획서 버전: Version 3.0 (2026-11-02)';
  EX4[11] = '목표 대상자 수: 전체 150명, 본원 24명';
  EX4[19] = '5. ECOG 수행능력 상태 0-2';
  EX4.push('- 양성자펌프억제제(PPI)는 병용 금지, H2 수용체 길항제는 투여 간격을 두고 주의하여 병용');

  var EX2 = [
    '□ IRB 과제번호 : 2026-1342',
    '□ 계획서 번호 : AMX-7701-301 (Version 1.2, 2026-10-05)',
    '□ 연구과제명 : 이전에 치료받지 않은 HER2 음성, PD-L1 CPS 5 이상의 진행성 위암 또는 위식도 접합부 선암 환자에서 AMX-7701과 XELOX 병용요법을 XELOX 단독요법과 비교하는 제3상 무작위배정 임상시험',
    '□ 임상시험 단계 : 제3상',
    '□ 의뢰자 : 가상바이오 B',
    '□ 시험책임자 : 종양내과 ○○○ 교수',
    '□ 연구 목적 : 전체 생존기간(OS) 비교',
    '□ 연구기간 : 2026.11 ~ 2030.10',
    '□ 대상자 수 : 총 600명 (본원 12명)',
    '□ 임상시험용 의약품 : AMX-7701 (항 PD-1 단일클론항체, 3주 간격 정맥 투여) + XELOX',
    '',
    '■ 선정기준',
    '- 만 19세 이상 75세 이하',
    '- 조직학적으로 확진된 절제 불가능한 국소진행성 또는 전이성 위암 또는 위식도 접합부 선암',
    '- HER2 음성이며 PD-L1 CPS ≥ 5 인 자',
    '- 진행성 질환에 대해 이전에 전신 항암치료를 받은 적이 없는 자',
    '- ECOG PS 0 또는 1',
    '- RECIST v1.1 기준 측정 가능 또는 평가 가능 병변',
    '- ANC ≥ 1.5 × 10^9/L, 혈소판 ≥ 100 × 10^9/L, Hb ≥ 9 g/dL',
    '- AST/ALT ≤ 2.5 × ULN (간전이가 있는 경우 ≤ 5 × ULN), 총 빌리루빈 ≤ 1.5 × ULN, CrCl ≥ 60 mL/min',
    '',
    '■ 제외기준',
    '- 알려진 중추신경계 전이 또는 연수막 전이',
    '- 최근 2년 이내 전신 치료가 필요했던 활동성 자가면역질환',
    '- 동종 장기 이식 또는 동종 조혈모세포 이식력',
    '- 첫 투여 전 14일 이내 전신 코르티코스테로이드(프레드니손 10 mg/일 초과 상당량) 또는 기타 면역억제제 투여',
    '- 활동성 B형 간염(HBV DNA 검출) 또는 활동성 C형 간염, HIV 감염',
    '- 첫 투여 전 30일 이내 생백신 접종',
    '- 간질성 폐질환 또는 스테로이드 치료가 필요했던 비감염성 폐렴의 병력',
    '',
    '■ 병용 금기 요법',
    '- 생백신은 시험 기간 중 금지',
    '- 면역억제 용량의 전신 코르티코스테로이드는 이상사례 치료 목적 외 금지'
  ];

  var EX3 = [
    '과제번호: 2026-1420',
    '계획서 번호: AMX-1901-101',
    '계획서 버전: Version 3.1 (2026-08-20)',
    '연구과제명: 재발성 또는 불응성 CD19 양성 미만성 거대 B세포 림프종 환자에서 자가 CD19 CAR-T 세포치료제 AMX-1901의 안전성과 유효성을 평가하는 제1/2상 임상시험',
    '임상시험 단계: 제1/2상',
    '의뢰자: 가상셀테라퓨틱스 C',
    '연구책임자: 혈액내과 ○○○ 교수',
    '목표 대상자 수: 본원 9명',
    '시험용 의약품: AMX-1901 (자가 CD19 CAR-T 세포치료제), 림프구 제거 화학요법 후 단회 정맥 주입',
    '',
    '선정기준',
    '1) 만 19세 이상',
    '2) 조직학적으로 확진된 CD19 양성 미만성 거대 B세포 림프종',
    '3) 2가지 이상의 전신 치료 후 재발 또는 불응인 자',
    '4) ECOG 수행능력 0-1',
    '5) LVEF ≥ 45%, 크레아티닌 청소율 ≥ 60 mL/min, AST/ALT ≤ 3 × ULN',
    '6) ANC ≥ 1,000/μL, 혈소판 ≥ 50,000/μL',
    '',
    '제외기준',
    '1) 중추신경계 침범 림프종',
    '2) 동종 조혈모세포 이식력',
    '3) 활동성 감염, 활동성 B형 또는 C형 간염, HIV 양성',
    '4) 백혈구 성분채집술 전 2주 이내 전신 항암치료',
    '',
    '병용 금지 약물은 임상시험계획서 8.4절을 참조한다.'
  ];

  var EX5 = [
    'IRB No.: 2026-1509',
    'Protocol Number: AMX-3310-202',
    'Version 1.0 (2026-10-28)',
    'Title: A Phase 2, open-label study of AMX-3310 in patients with HER2-low unresectable or metastatic breast cancer previously treated with chemotherapy',
    'Sponsor: Virtual Oncology D',
    'Principal Investigator: Dr. ○○○, Medical Oncology',
    'Target Enrollment: 80 globally; site: 10',
    'Investigational Product: AMX-3310 (HER2-directed antibody-drug conjugate), IV every 3 weeks',
    '',
    'Key Inclusion Criteria',
    '- Age ≥ 19 years',
    '- HER2-low (IHC 1+ or IHC 2+/ISH-negative) breast cancer, HR-positive or HR-negative',
    '- At least 1 prior line of chemotherapy in the metastatic setting',
    '- ECOG performance status 0 or 1',
    '- Measurable disease per RECIST v1.1',
    '- LVEF ≥ 50%',
    '- ANC ≥ 1,500/μL, platelets ≥ 100,000/μL, hemoglobin ≥ 9.0 g/dL, AST and ALT ≤ 3 × ULN, total bilirubin ≤ 1.5 × ULN, creatinine clearance ≥ 30 mL/min',
    '- Archival tumor tissue available',
    '',
    'Key Exclusion Criteria',
    '- History of non-infectious interstitial lung disease (ILD) or pneumonitis requiring steroids',
    '- Untreated or symptomatic brain metastases; treated and stable brain metastases are allowed',
    '- Systemic anticancer therapy within 3 weeks before first dose',
    '- Active hepatitis B or C',
    '',
    'Prohibited Concomitant Medications',
    '- Other anticancer therapy is prohibited',
    '- Chloroquine or hydroxychloroquine is prohibited'
  ];

  var list = [
    { id: 'ex1', label: '① 경구 표적치료제 · 폐암', text: EX1.join('\n') },
    { id: 'ex2', label: '② 면역항암 병용 · 위암', text: EX2.join('\n') },
    { id: 'ex3', label: '③ CAR-T · 병용약 본문 참조', text: EX3.join('\n') },
    { id: 'ex4', label: '④ ①의 변경 승인 v3.0', text: EX4.join('\n') },
    { id: 'ex5', label: '⑤ 영문 요약 · ADC', text: EX5.join('\n') }
  ];
  root.IRB_EXAMPLES = list;
  if (typeof module !== 'undefined' && module.exports) module.exports = list;
})(typeof window !== 'undefined' ? window : globalThis);
