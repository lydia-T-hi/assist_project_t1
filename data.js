/* 통합 프로토타입 데이터. 전부 합성·가상이다.
   - 시험 45건: 매칭 데모의 T001~T040 + 바스켓 가상 예시 T041~T045
   - DDI 프로파일: 유형 7개를 시험에 배정한 가상 프로파일 (실제 허가사항·계획서와 다를 수 있음)
   - 지식베이스: 시연용 소규모. 논문의 kb.js(70성분)나 확장본(2,419성분)이 아니다. */
(function (root) {
  'use strict';

  // [id, 과제명, alias, 암종, 바이오마커, 치료선, 슬롯, 상태, MoA, 등록, 목표, MoA분류, DDI유형]
  var T = [
    ['T001', 'KRAS G12D 표적치료', 'KRYSTAL-G12D', '췌장암/대장암/폐암', 'KRAS G12D', '2차 이상', 2, 'open', 'KRAS G12D 억제 (경구)', 15, 20, 'Targeted', 'CYP3A_SUB'],
    ['T002', 'FGFR2 억제제 연구', 'FGFR2-SELECT', '담관암', 'FGFR2 융합', '2차', 3, 'open', 'FGFR2 선택적 억제 (경구)', 8, 15, 'Targeted', 'CYP3A_SUB'],
    ['T003', 'PD-1 병용요법', 'PEMBRO-GnP', '췌장암', 'PD-L1+', '1차', 0, 'closed', 'PD-1 억제 + Chemo', 20, 20, 'IO', 'IMMUNE'],
    ['T004', 'KRAS G12C 억제제', 'ADAGRASIB-NSCLC', '폐암', 'KRAS G12C', '2차', 4, 'open', 'KRAS G12C 억제 (경구)', 10, 18, 'Targeted', 'CYP3A_QT'],
    ['T005', 'HER2 ADC 치료', 'T-DXd-GC', '위암', 'HER2 3+', '2차 이상', 2, 'open', 'HER2 ADC', 12, 20, 'ADC', 'LOW'],
    ['T006', 'PARP 억제제 유지요법', 'OLAPARIB-MAINT', '췌장암', 'BRCA1/2', '유지', 5, 'open', 'PARP 억제 유지 (경구)', 7, 15, 'Targeted', 'CYP3A_SUB'],
    ['T007', '펨브롤리주맙 면역치료', 'PEMBRO-NSCLC', '폐암', 'TMB-H/PD-L1+', '1차', 3, 'open', 'PD-1 면역관문억제', 18, 25, 'IO', 'IMMUNE'],
    ['T008', 'EGFR/MET 이중표적', 'AMIVA-LAZER', '폐암', 'EGFR ex19del/L858R', '1차', 2, 'open', 'EGFR/MET 이중표적 (항체 + 경구 TKI)', 9, 18, 'Targeted', 'CYP3A_SUB'],
    ['T009', 'ALK 3세대 억제제', 'LORLATINIB-ALK', '폐암', 'ALK 양성', '1차', 0, 'closed', 'ALK 억제 (경구)', 15, 15, 'Targeted', 'CYP3A_SUB'],
    ['T010', 'KRAS G12C 바스켓', 'CodeBreak-G12C', '폐암/대장암/췌장암', 'KRAS G12C', '2차', 4, 'open', 'KRAS G12C 억제 (경구)', 15, 25, 'Targeted', 'CYP3A_ACID'],
    ['T011', 'MET exon14 억제제', 'CAPMATINIB-MET', '폐암', 'MET exon14', '1차 이상', 3, 'open', 'MET 억제 (경구)', 8, 15, 'Targeted', 'CYP3A_ACID'],
    ['T012', 'RET 선택적 억제제', 'SELPERCATINIB-RET', '폐암', 'RET 융합', '1차 이상', 2, 'open', 'RET 억제 (경구)', 6, 12, 'Targeted', 'CYP3A_ACID'],
    ['T013', 'Nivo+Ipi 면역병합', 'NIVO-IPI-TMB', '폐암', 'TMB-H', '1차', 1, 'open', 'PD-1 + CTLA-4 면역병합', 10, 15, 'IO', 'IMMUNE'],
    ['T014', 'FOLFIRI+Cetuximab', 'CETUX-CRC', '대장암', 'RAS 야생형', '2차', 5, 'open', 'EGFR 항체 + Chemo', 12, 20, 'Chemo', 'CHEMO'],
    ['T015', 'MSI-H 면역치료', 'PEMBRO-MSI', '대장암', 'MSI-H/dMMR', '1차', 2, 'open', 'PD-1 면역관문억제', 14, 20, 'IO', 'IMMUNE'],
    ['T016', 'BRAF/MEK 이중억제', 'ENCO-BINI-CRC', '대장암', 'BRAF V600E', '2차', 3, 'open', 'BRAF/MEK 억제 (경구)', 8, 15, 'Targeted', 'CYP3A_QT'],
    ['T017', 'HER2 ADC 대장암', 'T-DXd-CRC', '대장암', 'HER2 증폭', '2차 이상', 4, 'open', 'HER2 ADC', 7, 15, 'ADC', 'LOW'],
    ['T018', 'FOLFOXIRI+Bev', 'FOLXIRI-BEV', '대장암', '없음(전체)', '1차', 6, 'open', 'VEGF 항체 + Chemo', 15, 25, 'Chemo', 'CHEMO'],
    ['T019', 'TRK 억제제', 'LAROTRECTINIB-TRK', '고형암(TRK)', 'NTRK 융합', '1차 이상', 3, 'open', 'TRK 억제 (경구)', 6, 12, 'Targeted', 'CYP3A_SUB'],
    ['T020', 'HER2+ 유방암 ADC', 'T-DM1-BC', '유방암', 'HER2+', '2차', 2, 'open', 'HER2 ADC', 11, 18, 'ADC', 'LOW'],
    ['T021', 'PI3K 억제+ET', 'ALPELISIB-BC', '유방암', 'PIK3CA', '2차', 4, 'open', 'PI3K 억제 + 내분비요법', 9, 18, 'Targeted', 'CYP3A_SUB'],
    ['T022', 'PD-L1+Chemo 유방암', 'ATEZO-nab-P', '유방암', 'PD-L1+', '1차', 3, 'open', 'PD-L1 억제 + Chemo', 13, 20, 'IO', 'IMMUNE'],
    ['T023', 'BRCA 난소암 PARP', 'RUCAPARIB-OC', '난소암', 'BRCA1/2', '재발/불응', 5, 'open', 'PARP 억제 (경구)', 10, 18, 'Targeted', 'CYP3A_SUB'],
    ['T024', 'CDK4/6 억제제', 'PALBO-LETRO', '유방암', 'HR+/HER2-', '1차', 3, 'open', 'CDK4/6 억제 + 내분비요법', 14, 20, 'Targeted', 'CYP3A_SUB'],
    ['T025', 'HER2 표적 위암', 'TRASTU-CAPOX', '위암', 'HER2+', '1차', 4, 'open', 'HER2 항체 + Chemo', 10, 18, 'Chemo', 'CHEMO'],
    ['T026', 'Nivo+FOLFOX 위암', 'NIVO-FOLFOX', '위암', 'PD-L1 CPS≥5', '1차', 2, 'open', 'PD-1 억제 + Chemo', 12, 20, 'IO', 'IMMUNE'],
    ['T027', 'FGFR2b 표적 위암', 'BEMA-GC', '위암', 'FGFR2b 과발현', '1차', 3, 'open', 'FGFR2b 항체', 8, 15, 'Antibody', 'LOW'],
    ['T028', 'Claudin18.2 위암', 'ZOLBETU-GC', '위암', 'CLDN18.2+', '1차', 5, 'open', 'Claudin18.2 항체', 7, 15, 'Antibody', 'LOW'],
    ['T029', 'Atezo+Bev 간암', 'ATEZO-BEV-HCC', '간암', '없음(전체)', '1차', 2, 'open', 'PD-L1 + VEGF 억제', 10, 18, 'IO', 'IMMUNE_COAG'],
    ['T030', 'Lenva+Pembro 간암', 'LENVA-PEMBRO', '간암', '없음(전체)', '1차', 3, 'open', 'VEGFR TKI + PD-1 억제', 8, 15, 'IO', 'IMMUNE'],
    ['T031', 'IDH1 억제제', 'IVOSIDENIB-IDH1', '담관암', 'IDH1', '2차 이상', 4, 'open', 'IDH1 억제 (경구)', 6, 12, 'Targeted', 'CYP3A_QT'],
    ['T032', 'GPC3 CAR-T', 'GPC3-CART-HCC', '간암', 'GPC3+', '2차 이상', 3, 'open', 'GPC3 CAR-T 세포치료', 4, 9, 'Cell', 'IMMUNE'],
    ['T033', 'BRCA 췌장암 PARP', 'RUCAPARIB-PC', '췌장암', 'BRCA1/2', '유지', 5, 'open', 'PARP 억제 (경구)', 7, 15, 'Targeted', 'CYP3A_SUB'],
    ['T034', 'Niraparib 난소암', 'NIRAPARIB-OC', '난소암', 'HRD+', '유지', 4, 'open', 'PARP 억제 유지 (경구)', 9, 16, 'Targeted', 'CYP3A_SUB'],
    ['T035', 'FGFR3 방광암', 'ERDAFITINIB-UC', '방광암', 'FGFR3', '2차', 3, 'open', 'FGFR3 억제 (경구)', 7, 12, 'Targeted', 'CYP3A_SUB'],
    ['T036', 'Avelumab 유지 방광암', 'AVELUMAB-MAINT', '방광암', 'PD-L1+', '유지', 2, 'open', 'PD-L1 유지', 8, 12, 'IO', 'IMMUNE'],
    ['T037', 'BRAF/MEK 흑색종', 'DABRA-TRAME', '흑색종', 'BRAF V600', '1차', 4, 'open', 'BRAF/MEK 억제 (경구)', 10, 18, 'Targeted', 'CYP3A_SUB'],
    ['T038', 'Nivo+Ipi 흑색종', 'NIVO-IPI-MEL', '흑색종', '없음(전체)', '1차', 3, 'open', 'CTLA-4 + PD-1 면역병합', 9, 15, 'IO', 'IMMUNE'],
    ['T039', 'FLT3 바스켓 혈액암', 'QuANTUM-FLT3', '혈액암', 'FLT3 변이', '재발/불응', 4, 'open', 'FLT3 억제 (경구)', 12, 21, 'Targeted', 'CYP3A_QT'],
    ['T040', 'CD19 CAR-T', 'AXICO-CAR19', '혈액암', 'CD19+', '재발/불응', 2, 'open', 'CD19 CAR-T 세포치료', 5, 10, 'Cell', 'IMMUNE'],
    // 바스켓 과제(한 과제에 여러 암종 코호트) 가상 예시 5건
    ['T041', 'TRK 억제제 표적치료', 'BASKET-NTRK', '폐암/대장암/갑상선암/육종', 'NTRK 융합', '2차 이상', 5, 'open', 'TRK 억제 (경구)', 11, 24, 'Targeted', 'CYP3A_SUB'],
    ['T042', 'BRAF + MEK 억제제 병용', 'BASKET-BRAF', '대장암/담관암/갑상선암', 'BRAF V600E', '2차 이상', 4, 'open', 'BRAF + MEK 억제 (경구)', 14, 24, 'Targeted', 'CYP3A_QT'],
    ['T043', 'HER2 표적 ADC', 'BASKET-HER2', '위암/담관암/방광암/자궁체부암', 'HER2 3+', '2차 이상', 6, 'open', 'HER2 ADC', 12, 28, 'ADC', 'PGP_C'],
    ['T044', '면역항암제 단독', 'BASKET-MSI', '대장암/위암/자궁체부암/담관암', 'MSI-H/dMMR', '1차 이상', 3, 'open', 'PD-1 면역관문억제', 21, 28, 'IO', 'IMMUNE'],
    ['T045', 'RET 억제제 표적치료', 'BASKET-RET', '폐암/갑상선암/췌장암', 'RET 융합', '2차 이상', 0, 'closed', 'RET 억제 (경구)', 18, 18, 'Targeted', 'CYP3A_QT']
  ];
  var ECOG2 = { T015: 1, T018: 1, T024: 1, T034: 1, T036: 1 };
  var TISSUE = { T001: 1, T005: 1, T010: 1, T017: 1, T027: 1, T028: 1, T032: 1 };

  function defaults(t) {
    var heme = root.CT ? root.CT.isHeme(t.cancer.split('/')[0]) : /혈액암/.test(t.cancer), cell = t.moaCat === 'Cell', io = t.moaCat === 'IO';
    return {
      ageMin: 19, ageMax: (cell || t.id === 'T003' || t.id === 'T022') ? 75 : null,
      ecogMax: ECOG2[t.id] ? 2 : 1,
      labs: {
        anc: heme || cell ? 1.0 : 1.5, plt: heme || cell ? 50 : 100, hb: 9,
        ast: /간암|담관암/.test(t.cancer) ? 5 : 2.5, bili: 1.5, crcl: cell ? 60 : 50,
        lvef: (t.moaCat === 'ADC' || cell || /HER2/.test(t.moa)) ? (cell ? 45 : 50) : null,
        qtc: t.profileType === 'CYP3A_QT' ? 470 : null
      },
      washoutWeeks: t.line === '1차' || t.line === '유지' ? null : (cell ? 2 : 3),
      tissue: !!TISSUE[t.id],
      brain: cell ? 'none' : 'treated',
      measurable: !heme && t.line !== '유지',
      io: io || cell,
      hepTox: t.moaCat === 'ADC' || t.moaCat === 'Targeted' || t.moaCat === 'Chemo' || /Chemo/.test(t.moa)
    };
  }
  var TRIALS = T.map(function (r) {
    var t = { id: r[0], name: r[1], alias: r[2], cancer: r[3], biomarker: r[4], line: r[5], slots: r[6], status: r[7], moa: r[8], enrolled: r[9], target: r[10], moaCat: r[11], profileType: r[12], virtual: true };
    t.crit = defaults(t);
    return t;
  });

  var COHORTS = {
    T001: [{ id: 'A', cancer: '췌장암', target: 10, enrolled: 7, slots: 2 }, { id: 'B', cancer: '대장암', target: 8, enrolled: 5, slots: 1 }, { id: 'C', cancer: '폐암', target: 6, enrolled: 3, slots: 0 }],
    T010: [{ id: 'A', cancer: '폐암', target: 12, enrolled: 9, slots: 4 }, { id: 'B', cancer: '대장암', target: 8, enrolled: 4, slots: 0 }, { id: 'C', cancer: '췌장암', target: 5, enrolled: 2, slots: 0 }],
    T041: [{ id: 'A', cancer: '폐암', target: 8, enrolled: 4, slots: 2 }, { id: 'B', cancer: '대장암', target: 6, enrolled: 3, slots: 1 }, { id: 'C', cancer: '갑상선암', target: 5, enrolled: 2, slots: 1 }, { id: 'D', cancer: '육종', target: 5, enrolled: 2, slots: 1 }],
    T042: [{ id: 'A', cancer: '대장암', target: 10, enrolled: 6, slots: 2 }, { id: 'B', cancer: '담관암', target: 8, enrolled: 4, slots: 2 }, { id: 'C', cancer: '갑상선암', target: 6, enrolled: 4, slots: 0 }],
    T043: [{ id: 'A', cancer: '위암', target: 8, enrolled: 4, slots: 2 }, { id: 'B', cancer: '담관암', target: 6, enrolled: 3, slots: 1 }, { id: 'C', cancer: '방광암', target: 8, enrolled: 3, slots: 2 }, { id: 'D', cancer: '자궁체부암', target: 6, enrolled: 2, slots: 1 }],
    T044: [{ id: 'A', cancer: '대장암', target: 8, enrolled: 8, slots: 0 }, { id: 'B', cancer: '위암', target: 7, enrolled: 5, slots: 1 }, { id: 'C', cancer: '자궁체부암', target: 7, enrolled: 3, slots: 2 }, { id: 'D', cancer: '담관암', target: 6, enrolled: 5, slots: 0 }],
    T045: [{ id: 'A', cancer: '폐암', target: 8, enrolled: 8, slots: 0 }, { id: 'B', cancer: '갑상선암', target: 6, enrolled: 6, slots: 0 }, { id: 'C', cancer: '췌장암', target: 4, enrolled: 4, slots: 0 }]
  };

  // ---- DDI 규칙 조각과 프로파일 유형(가상)
  var RULES = {
    S3I: { id: 'R-3A-SI', label: '강력한 CYP3A 억제제', test: { mech: ['CYP3A', 'inh', 'strong'] } },
    S3D: { id: 'R-3A-SD', label: '강력한 CYP3A 유도제', test: { mech: ['CYP3A', 'ind', 'strong'] } },
    M3I: { id: 'R-3A-MI', label: '중등도 CYP3A 억제제', test: { mech: ['CYP3A', 'inh', 'moderate'] } },
    M3D: { id: 'R-3A-MD', label: '중등도 CYP3A 유도제', test: { mech: ['CYP3A', 'ind', 'moderate'] } },
    PPI: { id: 'R-ACID-PPI', label: '양성자펌프억제제', test: { tag: 'ppi' } },
    H2: { id: 'R-ACID-H2', label: 'H2 수용체 길항제', test: { tag: 'h2ra' } },
    QT: { id: 'R-QT', label: 'QT 연장 약물', test: { tag: 'qt' } },
    PGP: { id: 'R-PGP', label: 'P-gp 억제제', test: { tag: 'pgp' } },
    STER: { id: 'R-IS-STER', label: '전신 코르티코스테로이드', test: { cls: 'systemic corticosteroid' } },
    CNI: { id: 'R-IS-CNI', label: 'Calcineurin 억제제', test: { cls: 'calcineurin inhibitor' } },
    MTOR: { id: 'R-IS-MTOR', label: 'mTOR 억제제', test: { cls: 'mTOR inhibitor' } },
    AMI: { id: 'R-IS-AMI', label: '항대사 면역억제제', test: { cls: 'antimetabolite immunosuppressant' } },
    COAG: { id: 'R-COAG', label: '항응고제', test: { cls: 'anticoagulant' } }
  };
  var C3 = [['S3I', 'prohibited'], ['S3D', 'prohibited'], ['M3I', 'caution'], ['M3D', 'caution']];
  var IM = [['STER', 'prohibited'], ['CNI', 'prohibited'], ['MTOR', 'prohibited'], ['AMI', 'prohibited']];
  var PROFILE_TYPES = {
    CYP3A_SUB: { name: 'CYP3A 기질형', desc: '경구 표적치료제. 강력한 CYP3A 억제제·유도제 금지, 중등도 주의', rules: C3 },
    CYP3A_ACID: { name: 'CYP3A 기질 + 위산분비억제제 민감형', desc: 'CYP3A 규칙에 더해 PPI 금지, H2RA 주의', rules: C3.concat([['PPI', 'prohibited'], ['H2', 'caution']]) },
    CYP3A_QT: { name: 'CYP3A 기질 + QT 연장 주의형', desc: 'CYP3A 규칙에 더해 QT 연장 약물 주의', rules: C3.concat([['QT', 'caution']]) },
    IMMUNE: { name: '면역억제제 금지형', desc: '면역항암제·세포치료제. 전신 스테로이드와 면역억제제 금지', rules: IM },
    IMMUNE_COAG: { name: '면역억제제 금지 + 항응고제 주의형', desc: '면역억제제 금지에 더해 항응고제 주의(anti-VEGF 병용)', rules: IM.concat([['COAG', 'caution']]) },
    CHEMO: { name: '화학요법 병용형', desc: '강력한 CYP3A 억제제·유도제 주의, 항응고제 주의', rules: [['S3I', 'caution'], ['S3D', 'caution'], ['COAG', 'caution']] },
    PGP_C: { name: '수송체(P-gp/BCRP) 주의형', desc: '항체·ADC. P-gp 억제제 주의', rules: [['PGP', 'caution']] },
    LOW: { name: '저상호작용형(항체·ADC)', desc: '기전 기반 금지 규칙 없음. 지식베이스에 없는 약만 검토', rules: [] }
  };

  // ---- 시연용 지식베이스
  // [id, 한글 성분명, 분류, 기전[[효소,역할,강도]], 태그, 영문 상품명, 한글 상품명, 동의어]
  var I = 'inh', N = 'ind';
  var K = [
    ['clarithromycin', '클래리트로마이신', 'macrolide antibiotic', [['CYP3A', I, 'strong']], ['qt', 'pgp'], ['Klaricid'], ['클래리시드'], []],
    ['itraconazole', '이트라코나졸', 'azole antifungal', [['CYP3A', I, 'strong']], ['pgp'], ['Sporanox'], ['스포라녹스'], []],
    ['ketoconazole', '케토코나졸', 'azole antifungal', [['CYP3A', I, 'strong']], ['pgp', 'qt'], ['Nizoral'], [], []],
    ['voriconazole', '보리코나졸', 'azole antifungal', [['CYP3A', I, 'strong']], ['qt'], ['Vfend'], ['브이펜드'], []],
    ['posaconazole', '포사코나졸', 'azole antifungal', [['CYP3A', I, 'strong']], [], ['Noxafil'], ['녹사필'], []],
    ['ritonavir', '리토나비르', 'HIV protease inhibitor', [['CYP3A', I, 'strong']], ['pgp'], ['Norvir'], ['노비르'], []],
    ['cobicistat', '코비시스타트', 'pharmacokinetic enhancer', [['CYP3A', I, 'strong']], [], [], [], []],
    ['erythromycin', '에리트로마이신', 'macrolide antibiotic', [['CYP3A', I, 'moderate']], ['qt'], [], [], []],
    ['fluconazole', '플루코나졸', 'azole antifungal', [['CYP3A', I, 'moderate']], ['qt'], ['Diflucan'], ['디푸루칸'], []],
    ['diltiazem', '딜티아젬', 'calcium channel blocker', [['CYP3A', I, 'moderate']], [], ['Herben'], ['헤르벤'], []],
    ['verapamil', '베라파밀', 'calcium channel blocker', [['CYP3A', I, 'moderate']], ['pgp'], ['Isoptin'], ['이솦틴'], []],
    ['aprepitant', '아프레피탄트', 'NK1 antagonist', [['CYP3A', I, 'moderate']], [], ['Emend'], ['에멘드'], []],
    ['ciprofloxacin', '시프로플록사신', 'fluoroquinolone', [['CYP3A', I, 'moderate']], ['qt'], ['Ciprobay'], ['씨프로바이'], []],
    ['rifampin', '리팜핀', 'antimycobacterial', [['CYP3A', N, 'strong']], [], ['Rifadin'], ['리팜핀'], ['rifampicin', '리팜피신']],
    ['carbamazepine', '카르바마제핀', 'anticonvulsant', [['CYP3A', N, 'strong']], [], ['Tegretol'], ['테그레톨'], []],
    ['phenytoin', '페니토인', 'anticonvulsant', [['CYP3A', N, 'strong']], [], ['Dilantin'], [], []],
    ['enzalutamide', '엔잘루타마이드', 'androgen receptor inhibitor', [['CYP3A', N, 'strong']], [], ['Xtandi'], ['엑스탄디'], []],
    ['stjohnswort', '세인트존스워트', 'herbal product', [['CYP3A', N, 'strong']], [], [], [], ['st johns wort', 'hypericum', '성요한풀']],
    ['efavirenz', '에파비렌즈', 'NNRTI', [['CYP3A', N, 'moderate']], ['qt'], ['Stocrin'], ['스토크린'], []],
    ['phenobarbital', '페노바르비탈', 'anticonvulsant', [['CYP3A', N, 'moderate']], [], [], [], []],
    ['bosentan', '보센탄', 'endothelin antagonist', [['CYP3A', N, 'moderate']], [], ['Tracleer'], ['트라클리어'], []],
    ['prednisolone', '프레드니솔론', 'systemic corticosteroid', [], [], ['Solondo'], ['소론도'], []],
    ['prednisone', '프레드니손', 'systemic corticosteroid', [], [], [], [], []],
    ['dexamethasone', '덱사메타손', 'systemic corticosteroid', [], [], [], [], []],
    ['methylprednisolone', '메틸프레드니솔론', 'systemic corticosteroid', [], [], ['Medrol'], ['메드롤'], []],
    ['hydrocortisone', '히드로코르티손', 'systemic corticosteroid', [], [], [], [], []],
    ['tacrolimus', '타크로리무스', 'calcineurin inhibitor', [], ['qt'], ['Prograf'], ['프로그랍'], []],
    ['cyclosporine', '사이클로스포린', 'calcineurin inhibitor', [], ['pgp'], ['Sandimmun'], ['산디문'], ['ciclosporin']],
    ['sirolimus', '시롤리무스', 'mTOR inhibitor', [], [], ['Rapamune'], ['라파뮨'], []],
    ['everolimus', '에베로리무스', 'mTOR inhibitor', [], [], ['Certican'], ['써티칸'], []],
    ['mycophenolate', '미코페놀레이트', 'antimetabolite immunosuppressant', [], [], ['Cellcept'], ['셀셉트'], ['mycophenolate mofetil']],
    ['azathioprine', '아자티오프린', 'antimetabolite immunosuppressant', [], [], ['Imuran'], ['이무란'], []],
    ['methotrexate', '메토트렉세이트', 'antimetabolite immunosuppressant', [], [], [], [], ['mtx']],
    ['omeprazole', '오메프라졸', 'proton pump inhibitor', [], ['ppi'], ['Losec'], ['로섹'], []],
    ['esomeprazole', '에스오메프라졸', 'proton pump inhibitor', [], ['ppi'], ['Nexium'], ['넥시움'], []],
    ['pantoprazole', '판토프라졸', 'proton pump inhibitor', [], ['ppi'], ['Pantoloc'], ['판토록'], []],
    ['lansoprazole', '란소프라졸', 'proton pump inhibitor', [], ['ppi'], ['Lanston'], ['란스톤'], []],
    ['rabeprazole', '라베프라졸', 'proton pump inhibitor', [], ['ppi'], ['Pariet'], ['파리에트'], []],
    ['famotidine', '파모티딘', 'H2 receptor antagonist', [], ['h2ra'], ['Gaster'], ['가스터'], []],
    ['warfarin', '와파린', 'anticoagulant', [], [], ['Coumadin'], ['쿠마딘'], []],
    ['apixaban', '아픽사반', 'anticoagulant', [], [], ['Eliquis'], ['엘리퀴스'], []],
    ['rivaroxaban', '리바록사반', 'anticoagulant', [], [], ['Xarelto'], ['자렐토'], []],
    ['amiodarone', '아미오다론', 'antiarrhythmic', [], ['qt', 'pgp'], ['Cordarone'], ['코다론'], []],
    ['ondansetron', '온단세트론', '5-HT3 antagonist', [], ['qt'], ['Zofran'], ['조프란'], []],
    ['escitalopram', '에스시탈로프람', 'SSRI', [], ['qt'], ['Lexapro'], ['렉사프로'], []],
    ['haloperidol', '할로페리돌', 'antipsychotic', [], ['qt'], [], [], []],
    ['levofloxacin', '레보플록사신', 'fluoroquinolone', [], ['qt'], ['Cravit'], ['크라비트'], []],
    ['azithromycin', '아지트로마이신', 'macrolide antibiotic', [], ['qt'], ['Zithromax'], ['지스로맥스'], []],
    ['metformin', '메트포르민', 'biguanide', [], [], ['Diabex'], ['다이아벡스'], []],
    ['amlodipine', '암로디핀', 'calcium channel blocker', [], [], ['Norvasc'], ['노바스크'], []],
    ['losartan', '로사르탄', 'ARB', [], [], ['Cozaar'], ['코자'], []],
    ['atorvastatin', '아토르바스타틴', 'statin', [], [], ['Lipitor'], ['리피토'], []],
    ['rosuvastatin', '로수바스타틴', 'statin', [], [], ['Crestor'], ['크레스토'], []],
    ['levothyroxine', '레보티록신', 'thyroid hormone', [], [], ['Synthyroid'], ['씬지로이드'], []],
    ['aspirin', '아스피린', 'antiplatelet', [], [], [], [], []],
    ['acetaminophen', '아세트아미노펜', 'analgesic', [], [], ['Tylenol'], ['타이레놀'], ['paracetamol']],
    ['levetiracetam', '레비티라세탐', 'anticonvulsant', [], [], ['Keppra'], ['케프라'], []],
    ['lamotrigine', '라모트리진', 'anticonvulsant', [], [], ['Lamictal'], ['라믹탈'], []],
    ['sertraline', '설트랄린', 'SSRI', [], [], ['Zoloft'], ['졸로푸트'], []],
    ['pregabalin', '프레가발린', 'gabapentinoid', [], [], ['Lyrica'], ['리리카'], []],
    ['tamsulosin', '탐스로신', 'alpha blocker', [], [], ['Harnal'], ['하루날'], []],
    ['furosemide', '푸로세미드', 'loop diuretic', [], [], ['Lasix'], ['라식스'], []],
    ['bisoprolol', '비소프롤롤', 'beta blocker', [], [], ['Concor'], ['콩코르'], []],
    ['clopidogrel', '클로피도그렐', 'antiplatelet', [], [], ['Plavix'], ['플라빅스'], []],
    ['micafungin', '미카펀긴', 'echinocandin antifungal', [], [], ['Mycamine'], ['마이카민'], []],
    ['entecavir', '엔테카비르', 'HBV antiviral', [], [], ['Baraclude'], ['바라크루드'], []],
    ['tenofovir', '테노포비르', 'HBV antiviral', [], [], ['Viread'], ['비리어드'], []],
    ['oxycodone', '옥시코돈', 'opioid analgesic', [], [], [], [], []],
    ['ursodeoxycholicacid', '우르소데옥시콜산', 'bile acid', [], [], ['Ursa'], ['우루사'], ['udca']],
    ['megestrol', '메게스트롤', 'progestin', [], [], ['Megace'], ['메게이스'], []]
  ];
  var KB = K.map(function (r) {
    return { id: r[0], en: r[0] === 'stjohnswort' ? "St. John's wort" : r[0] === 'ursodeoxycholicacid' ? 'ursodeoxycholic acid' : r[0], ko: r[1], cls: r[2], mech: r[3], tags: r[4], brandsEn: r[5], brandsKo: r[6], syn: r[7] };
  });
  // 등록부에서 이름만 들어온 성분(상호작용 미평가). classNo가 검증된 매핑에 있으면 올리는 방향으로만 추론한다.
  var REGISTER = [
    { id: 'deflazacort', en: 'deflazacort', ko: '데플라자코트', brandsEn: ['Calcort'], brandsKo: ['캘코트'], syn: [], reg: true, classNo: 245, cls: 'register entry (not assessed)', mech: [], tags: [] },
    { id: 'rebamipide', en: 'rebamipide', ko: '레바미피드', brandsEn: ['Mucosta'], brandsKo: ['무코스타'], syn: [], reg: true, classNo: null, cls: 'register entry (not assessed)', mech: [], tags: [] },
    { id: 'itopride', en: 'itopride', ko: '이토프리드', brandsEn: ['Ganaton'], brandsKo: ['가나톤'], syn: [], reg: true, classNo: null, cls: 'register entry (not assessed)', mech: [], tags: [] },
    { id: 'erdosteine', en: 'erdosteine', ko: '에르도스테인', brandsEn: [], brandsKo: ['엘도스'], syn: [], reg: true, classNo: null, cls: 'register entry (not assessed)', mech: [], tags: [] }
  ];
  var CLASS_MAP = {
    245: { label: '[245] 부신호르몬제', cls: ['systemic corticosteroid'] },
    142: { label: '[142] 자격요법제', cls: ['antimetabolite immunosuppressant', 'mTOR inhibitor', 'calcineurin inhibitor'] }
  };
  // 지식베이스에는 없고 자체 점검의 정답표에만 있는 약(지식베이스 불완전성 재현)
  var GOLD_ONLY = [
    { id: 'telithromycin', en: 'telithromycin', ko: '텔리트로마이신', cls: 'ketolide antibiotic', mech: [['CYP3A', I, 'strong']], tags: ['qt'] },
    { id: 'nefazodone', en: 'nefazodone', ko: '네파조돈', cls: 'antidepressant', mech: [['CYP3A', I, 'strong']], tags: [] },
    { id: 'apalutamide', en: 'apalutamide', ko: '아팔루타마이드', cls: 'androgen receptor inhibitor', mech: [['CYP3A', N, 'strong']], tags: [] },
    { id: 'triamcinolone', en: 'triamcinolone', ko: '트리암시놀론', cls: 'systemic corticosteroid', mech: [], tags: [] }
  ];
  // 대체 후보(계열 내·기전 회피). 용량은 제시하지 않는다. 후보는 같은 프로파일로 다시 스크리닝해 표시한다.
  var ALT = {
    clarithromycin: ['azithromycin', 'levofloxacin'], erythromycin: ['azithromycin'],
    itraconazole: ['micafungin', 'fluconazole'], ketoconazole: ['micafungin', 'fluconazole'], voriconazole: ['micafungin'], posaconazole: ['micafungin'], fluconazole: ['micafungin'],
    diltiazem: ['amlodipine'], verapamil: ['amlodipine', 'bisoprolol'],
    carbamazepine: ['levetiracetam', 'lamotrigine'], phenytoin: ['levetiracetam'], phenobarbital: ['levetiracetam'],
    ciprofloxacin: ['levofloxacin'], ondansetron: [], escitalopram: ['sertraline'],
    omeprazole: ['famotidine'], esomeprazole: ['famotidine'], pantoprazole: ['famotidine'], lansoprazole: ['famotidine'], rabeprazole: ['famotidine'],
    levofloxacin: [], azithromycin: []
  };

  var NORMAL = { anc: 2.8, plt: 210, hb: 11.8, ast: 1.1, bili: 0.7, crcl: 78, lvef: 60, qtc: 430 };
  function labs(o) { var x = {}; Object.keys(NORMAL).forEach(function (k) { x[k] = NORMAL[k]; }); Object.keys(o || {}).forEach(function (k) { x[k] = o[k]; }); return x; }
  var PATIENTS = [
    { id: 'PT-A', label: '폐암 · KRAS G12C · 다약제', cancer: '폐암', biomarker: 'KRAS G12C', line: '2차', age: 57, ecog: '0', brain: 'treated', meas: 'yes', viral: 'neg', imm: 'none', labs: labs(), lastTx: 28, tissue: 'yes',
      meds: '클래리시드 500mg BID\n렉사프로 20mg QD\nDiltiazem 90mg BID\n오메프라졸 20mg QD\nMetformin 1000mg BID\nAmlodipine 5mg QD' },
    { id: 'PT-B', label: '대장암 · KRAS G12C · 코호트 마감', cancer: '대장암', biomarker: 'KRAS G12C', line: '2차', age: 63, ecog: '1', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs(), lastTx: 35, tissue: 'yes',
      meds: '넥시움 20mg QD\nMetformin 500mg BID\n리피토 20mg QD\nAspirin 100mg QD' },
    { id: 'PT-C', label: '위암 · HER2 3+ · 경계 검사수치', cancer: '위암', biomarker: 'HER2 3+', line: '2차', age: 60, ecog: '1', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs({ hb: 8.7, lvef: 52 }), lastTx: 30, tissue: 'yes',
      meds: '헤르벤 90mg BID\n넥시움 20mg QD\n리피토 20mg QD\nTylenol 650mg PRN' },
    { id: 'PT-D', label: '혈액암 · CD19+ · 면역억제제 복용', cancer: '혈액암', biomarker: 'CD19+', line: '재발/불응', age: 58, ecog: '1', brain: 'none', meas: '', viral: 'neg', imm: 'none', labs: labs({ anc: 1.4, plt: 88 }), lastTx: 21, tissue: 'yes',
      meds: '소론도 5mg QD\n프로그랍 1mg BID\n캘코트 6mg QD\n바라크루드 0.5mg QD\nTylenol 650mg PRN' },
    { id: 'PT-E', label: '간암 · 1차 · HBV 조절 중', cancer: '간암', biomarker: '', line: '1차', age: 58, ecog: '1', brain: 'none', meas: 'yes', viral: 'hbv_ctrl', imm: 'none', labs: labs({ ast: 2.9 }), lastTx: null, tissue: '',
      meds: '바라크루드 0.5mg QD\n엘리퀴스 5mg BID\n우루사 100mg TID\nAmlodipine 5mg QD' },
    { id: 'PT-F', label: '유방암 · HER2+ · 상호작용이 적은 과제', cancer: '유방암', biomarker: 'HER2+', line: '2차', age: 44, ecog: '0', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs({ lvef: 58 }), lastTx: 24, tissue: 'yes',
      meds: '스포라녹스 100mg BID\n테그레톨 200mg BID\nMetformin 1000mg BID\nAmlodipine 5mg QD' },
    { id: 'PT-G', label: '흑색종 · BRAF V600E · 항생제 · 항경련제 복용', cancer: '흑색종', biomarker: 'BRAF V600E', line: '1차', age: 45, ecog: '0', brain: '', meas: 'yes', viral: 'neg', imm: 'none', labs: labs(), lastTx: null, tissue: '',
      meds: '클래리시드 500mg BID\n테그레톨 200mg BID\n무코스타 100mg TID\n노바스크 5mg QD' },
    { id: 'PT-H', label: '난소암 · BRCA1 · washout 미충족', cancer: '난소암', biomarker: 'BRCA1', line: '재발/불응', age: 52, ecog: '0', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs({ anc: 1.6 }), lastTx: 10, tissue: 'no',
      meds: '씨프로바이 500mg BID\nDiflucan 150mg QD\nLexapro 10mg QD\nLasix 20mg QD' },
    { id: 'PT-I', label: '담관암 · BRAF V600E · 바스켓 · 대체약 등가 용량', cancer: '담관암', biomarker: 'BRAF V600E', line: '2차', age: 61, ecog: '1', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs(), lastTx: 30, tissue: 'yes',
      meds: '렉사프로 20mg QD\n클래리시드 500mg BID\nDiltiazem 90mg BID\nAmlodipine 5mg QD\n우루사 100mg TID' },
    { id: 'PT-J', label: '자궁체부암 · MSI-H · 바스켓 코호트', cancer: '자궁체부암', biomarker: 'MSI-H', line: '2차', age: 55, ecog: '0', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs(), lastTx: 35, tissue: 'yes',
      meds: '소론도 5mg QD\nMetformin 500mg BID\nTylenol 650mg PRN' },
    { id: 'PT-K', label: '갑상선암 · BRAF V600E · 바스켓 코호트 마감', cancer: '갑상선암', biomarker: 'BRAF V600E', line: '2차', age: 49, ecog: '0', brain: 'none', meas: 'yes', viral: 'neg', imm: 'none', labs: labs(), lastTx: 28, tissue: 'yes',
      meds: 'Synthroid 100mcg QD\nAmlodipine 5mg QD' }
  ];

  var API = { TRIALS: TRIALS, COHORTS: COHORTS, RULES: RULES, PROFILE_TYPES: PROFILE_TYPES, KB: KB, REGISTER: REGISTER, CLASS_MAP: CLASS_MAP, GOLD_ONLY: GOLD_ONLY, ALT: ALT, PATIENTS: PATIENTS, NORMAL: NORMAL, defaults: defaults };
  root.CTData = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
