/**
 * Shared helpers, i18n labels, manual joint cut stats, and summary builders
 * for the 5-step Fabric Quality Check (QC) & Admin Approval workflow.
 */

export const QC_I18N = {
  en: {
    roleChecker: 'QC Checker',
    roleAdmin: 'Admin Approval',
    viewBaleManifest: 'View Bales / Thaans',
    lblCheckerName: 'QC Inspector / Checker Name',
    btnPrev: 'Previous Section',
    btnNext: 'Save & Next Section',
    btnSendAdmin: 'Send Report to Admin for Approval',
    step1Title: '1. Folding Check',
    step2Title: '2. Fabric Width Check',
    step3Title: '3. Fabric Quality',
    step4Title: '4. Fabric Metering',
    step5Title: '5. Number of Joints',
    yes: 'Yes',
    no: 'No'
  },
  hi: {
    roleChecker: 'QC चेकर (निरीक्षक)',
    roleAdmin: 'एडमिन अप्रूवल',
    viewBaleManifest: 'बेल / थान देखें',
    lblCheckerName: 'QC चेकर का नाम',
    btnPrev: 'पिछला सेक्शन',
    btnNext: 'सेव करें और आगे बढ़ें',
    btnSendAdmin: 'अप्रूवल के लिए एडमिन को भेजें',
    step1Title: '1. फोल्डिंग जाँच',
    step2Title: '2. फैब्रिक विड्थ जाँच',
    step3Title: '3. फैब्रिक क्वालिटी',
    step4Title: '4. फैब्रिक मीटरिंग',
    step5Title: '5. नंबर ऑफ जॉइंट्स',
    yes: 'हाँ (Yes)',
    no: 'नहीं (No)'
  }
};

export function qcBi(lang, enText, hiText) {
  return lang === 'hi' ? hiText : enText;
}

export function syncSampleRows(rows = [], count = 0, defaultBale = '', defaultPiece = '', extraDefaults = {}) {
  const parsed = parseInt(count, 10);
  if (!parsed || parsed <= 0) return [];
  const next = rows.slice(0, parsed).map((r) => ({ ...r }));
  while (next.length < parsed) {
    next.push({
      bale: defaultBale,
      piece: defaultPiece,
      ...extraDefaults
    });
  }
  return next;
}

export function getJointPieceCutStats(pObj, expectedMeters = 100) {
  const exp = Number(expectedMeters) || 100;
  if (!pObj || !pObj.jointsCount || pObj.jointsCount <= 0) {
    return { hasJoint: false, sum: exp, diff: 0, valid: true };
  }
  const nums = (pObj.cuts || []).map((v) => parseFloat(v) || 0);
  const sum = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
  const diff = Math.round((exp - sum) * 100) / 100;
  return { hasJoint: true, sum, diff, valid: sum > 0 };
}

export function buildDynamicRejectUnits(allPieces = [], jointsState = {}) {
  const units = [];
  const piecesMap = jointsState?.pieces || {};
  const isJointsEntered = jointsState?.wantToEnter === true;

  allPieces.forEach((p) => {
    const pSt = piecesMap[p.uid];
    if (isJointsEntered && pSt && pSt.jointsCount > 0 && Array.isArray(pSt.cuts) && pSt.cuts.length > 1) {
      pSt.cuts.forEach((cVal, cIdx) => {
        const m = parseFloat(cVal) || 0;
        units.push({
          key: `${p.uid}-C${cIdx + 1}`,
          baleLabel: p.baleLabel,
          pieceLabel: `${p.pieceLabel} (Split P${cIdx + 1}/${pSt.cuts.length} • ${m}m)`,
          meters: m
        });
      });
    } else {
      units.push({
        key: `${p.uid}-0`,
        baleLabel: p.baleLabel,
        pieceLabel: `${p.pieceLabel} (${p.meters}m)`,
        meters: Number(p.meters) || 0
      });
    }
  });
  return units;
}

export function buildFoldingSummary(qcState, ctx, lang = 'en') {
  const f = qcState.folding;
  const expFold = Number(ctx.expectedFold) || 100;
  const totalPcs = ctx.totalPiecesCount || 1;
  const checker = qcState.checkerName || 'Inspector';

  if (f.wantToCheck !== true) {
    return {
      hasMismatch: false,
      observedFoldings: [],
      checkedCount: 0,
      narrative: qcBi(
        lang,
        `Checker ${checker} skipped Folding measurement check.${f.skipRemark ? ` Remark: "${f.skipRemark}"` : ''}`,
        `चेकर ${checker} ने फोल्डिंग जाँच स्किप की।${f.skipRemark ? ` रिमार्क: "${f.skipRemark}"` : ''}`
      ),
      details: []
    };
  }

  if (f.checkedAllPieces === true) {
    if (f.allSame === true) {
      const val = parseFloat(f.singleValue);
      const mismatch = !isNaN(val) && Math.abs(val - expFold) > 0.01;
      return {
        hasMismatch: mismatch,
        observedFoldings: !isNaN(val) ? [val] : [],
        checkedCount: totalPcs,
        narrative: qcBi(
          lang,
          `Expected folding was ${expFold}. Checker inspected all ${totalPcs} piece(s) and found uniform folding at ${isNaN(val) ? '—' : val}.`,
          `अपेक्षित फोल्डिंग ${expFold} थी। चेकर ने सभी ${totalPcs} पीस चेक किए और एक समान फोल्डिंग ${isNaN(val) ? '—' : val} पाई।`
        ),
        details: f.singleNotes ? [`Note: ${f.singleNotes}`] : []
      };
    }
    const varyMode = f.varyMode || 'all';
    if (varyMode === 'all' && f.allPiecesFoldings && Object.keys(f.allPiecesFoldings).length > 0) {
      const nums = [];
      let hasDiff = false;
      const details = [];
      (ctx.allPieces || []).forEach((p) => {
        const raw = f.allPiecesFoldings[p.uid];
        const act = parseFloat(raw);
        if (!isNaN(act)) {
          nums.push(act);
          if (Math.abs(act - expFold) > 0.01) hasDiff = true;
          details.push(`${p.baleLabel} • ${p.pieceLabel}: Expected ${expFold} → Received ${act}`);
        }
      });
      if (f.commonNotes) details.push(`Common Note: ${f.commonNotes}`);
      const uniqueFoldings = [...new Set(nums)];
      return {
        hasMismatch: hasDiff || nums.length === 0,
        observedFoldings: uniqueFoldings.length > 0 ? uniqueFoldings : [expFold],
        checkedCount: totalPcs,
        narrative: qcBi(
          lang,
          `Expected folding was ${expFold}. Checker inspected all ${totalPcs} piece(s) and recorded foldings: ${uniqueFoldings.join(', ') || 'mixed'}.`,
          `अपेक्षित फोल्डिंग ${expFold} थी। चेकर ने सभी ${totalPcs} पीस जाँचे और ये फोल्डिंग दर्ज कीं: ${uniqueFoldings.join(', ') || 'अलग-अलग'}।`
        ),
        details
      };
    }

    if (varyMode === 'selective') {
      const selSamples = (f.selectiveSamples || []).slice(0, parseInt(f.selectiveCount, 10) || 0);
      const nums = [];
      let hasDiff = false;
      const details = selSamples.map((r) => {
        const act = parseFloat(r.actual);
        if (!isNaN(act)) {
          nums.push(act);
          if (Math.abs(act - expFold) > 0.01) hasDiff = true;
        }
        return `${r.bale || '—'} • ${r.piece || '—'}: Expected ${expFold} → Received ${r.actual || '—'}`;
      });
      if (f.commonNotes) details.push(`Common Note: ${f.commonNotes}`);
      const uniqueFoldings = [...new Set(nums)];
      return {
        hasMismatch: hasDiff || selSamples.length === 0,
        observedFoldings: uniqueFoldings.length > 0 ? uniqueFoldings : [expFold],
        checkedCount: totalPcs,
        narrative: qcBi(
          lang,
          `Expected folding was ${expFold}. Checker inspected all ${totalPcs} piece(s); ${selSamples.length} selective piece(s) varied: ${uniqueFoldings.join(', ') || '—'}.`,
          `अपेक्षित फोल्डिंग ${expFold} थी। चेकर ने सभी ${totalPcs} पीस जाँचे; ${selSamples.length} चुने हुए पीस में अंतर मिला: ${uniqueFoldings.join(', ') || '—'}।`
        ),
        details
      };
    }

    return {
      hasMismatch: true,
      observedFoldings: [expFold],
      checkedCount: totalPcs,
      narrative: qcBi(
        lang,
        `Expected folding was ${expFold}. Checker inspected all ${totalPcs} piece(s) and reported varying folding across thaans.`,
        `अपेक्षित फोल्डिंग ${expFold} थी। चेकर ने सभी ${totalPcs} पीस चेक किए और थानों की फोल्डिंग अलग-अलग पाई।`
      ),
      details: f.allPiecesVaryNotes ? [`Observation: ${f.allPiecesVaryNotes}`] : []
    };
  }

  const samples = (f.samples || []).slice(0, parseInt(f.sampleCount, 10) || 0);
  if (f.allSame === true) {
    const val = parseFloat(f.singleValue);
    const mismatch = !isNaN(val) && Math.abs(val - expFold) > 0.01;
    return {
      hasMismatch: mismatch,
      observedFoldings: !isNaN(val) ? [val] : [],
      checkedCount: samples.length,
      narrative: qcBi(
        lang,
        `Expected folding was ${expFold}. Checker sampled ${samples.length} of ${totalPcs} piece(s); all checked pieces had uniform folding of ${isNaN(val) ? '—' : val}.`,
        `अपेक्षित फोल्डिंग ${expFold} थी। चेकर ने ${totalPcs} में से ${samples.length} पीस चेक किए; सभी की फोल्डिंग ${isNaN(val) ? '—' : val} एक समान मिली।`
      ),
      details: samples.map((r) => `${r.bale || '—'} • ${r.piece || '—'}: ${isNaN(val) ? '—' : val}`)
    };
  }

  let mismatch = false;
  const nums = [];
  const details = samples.map((r) => {
    const act = parseFloat(r.actual);
    if (!isNaN(act)) {
      nums.push(act);
      if (Math.abs(act - expFold) > 0.01) mismatch = true;
    }
    return `${r.bale || '—'} • ${r.piece || '—'}: Expected ${expFold} → Received ${r.actual || '—'}`;
  });
  if (f.commonNotes) details.push(`Common Note: ${f.commonNotes}`);
  const uniqueFoldings = [...new Set(nums)];

  return {
    hasMismatch: mismatch,
    observedFoldings: uniqueFoldings,
    checkedCount: samples.length,
    narrative: qcBi(
      lang,
      `Expected folding was ${expFold}. Checker sampled ${samples.length} of ${totalPcs} piece(s) and recorded foldings: ${uniqueFoldings.join(', ') || '—'}.`,
      `अपेक्षित फोल्डिंग ${expFold} थी। चेकर ने ${totalPcs} में से ${samples.length} पीस चेक किए और फोल्डिंग दर्ज की: ${uniqueFoldings.join(', ') || '—'}।`
    ),
    details
  };
}

export function buildWidthSummary(qcState, ctx, lang = 'en') {
  const w = qcState.width;
  const expWidth = Number(ctx.expectedWidth) || 44;
  const totalPcs = ctx.totalPiecesCount || 1;
  const checker = qcState.checkerName || 'Inspector';

  if (w.wantToCheck !== true) {
    return {
      hasMismatch: false,
      isMajorDiff: false,
      observedWidths: [],
      checkedCount: 0,
      narrative: qcBi(
        lang,
        `Checker ${checker} skipped Width measurement check.${w.skipRemark ? ` Remark: "${w.skipRemark}"` : ''}`,
        `चेकर ${checker} ने विड्थ जाँच स्किप की।${w.skipRemark ? ` रिमार्क: "${w.skipRemark}"` : ''}`
      ),
      details: []
    };
  }

  if (w.checkedAllPieces === true) {
    if (w.allSame === true) {
      const val = parseFloat(w.singleValue);
      const diff = !isNaN(val) ? Math.abs(val - expWidth) : 0;
      return {
        hasMismatch: diff > 0.01,
        isMajorDiff: diff >= 6,
        observedWidths: !isNaN(val) ? [val] : [],
        checkedCount: totalPcs,
        narrative: qcBi(
          lang,
          `Ordered width was ${expWidth}". Checker measured all ${totalPcs} piece(s) and confirmed uniform width of ${isNaN(val) ? '—' : val}".`,
          `ऑर्डर विड्थ ${expWidth}" थी। चेकर ने सभी ${totalPcs} पीस मापे और एक समान विड्थ ${isNaN(val) ? '—' : val}" पाई।`
        ),
        details: w.singleNotes ? [`Note: ${w.singleNotes}`] : []
      };
    }
    const varyMode = w.varyMode || 'all';
    if (varyMode === 'all' && w.allPiecesWidths && Object.keys(w.allPiecesWidths).length > 0) {
      const nums = [];
      let maxDiff = 0;
      const details = [];
      (ctx.allPieces || []).forEach((p) => {
        const raw = w.allPiecesWidths[p.uid];
        const act = parseFloat(raw);
        if (!isNaN(act)) {
          nums.push(act);
          maxDiff = Math.max(maxDiff, Math.abs(act - expWidth));
          details.push(`${p.baleLabel} • ${p.pieceLabel}: Ordered ${expWidth}" → Received ${act}"`);
        }
      });
      if (w.commonNotes) details.push(`Common Note: ${w.commonNotes}`);
      const uniqueWidths = [...new Set(nums)];
      return {
        hasMismatch: maxDiff > 0.01 || nums.length === 0,
        isMajorDiff: maxDiff >= 6,
        observedWidths: uniqueWidths.length > 0 ? uniqueWidths : [expWidth],
        checkedCount: totalPcs,
        narrative: qcBi(
          lang,
          `Ordered width was ${expWidth}". Checker inspected all ${totalPcs} piece(s) and recorded widths: ${uniqueWidths.map((x) => `${x}"`).join(', ') || 'mixed'}.`,
          `ऑर्डर विड्थ ${expWidth}" थी। चेकर ने सभी ${totalPcs} पीस जाँचे और ये विड्थ दर्ज कीं: ${uniqueWidths.map((x) => `${x}"`).join(', ') || 'अलग-अलग'}।`
        ),
        details
      };
    }

    if (varyMode === 'selective') {
      const selSamples = (w.selectiveSamples || []).slice(0, parseInt(w.selectiveCount, 10) || 0);
      const nums = [];
      let maxDiff = 0;
      const details = selSamples.map((r) => {
        const act = parseFloat(r.actual);
        if (!isNaN(act)) {
          nums.push(act);
          maxDiff = Math.max(maxDiff, Math.abs(act - expWidth));
        }
        return `${r.bale || '—'} • ${r.piece || '—'}: Ordered ${expWidth}" → Received ${r.actual || '—'}"`;
      });
      if (w.commonNotes) details.push(`Common Note: ${w.commonNotes}`);
      const uniqueWidths = [...new Set(nums)];
      return {
        hasMismatch: maxDiff > 0.01 || selSamples.length === 0,
        isMajorDiff: maxDiff >= 6,
        observedWidths: uniqueWidths.length > 0 ? uniqueWidths : [expWidth],
        checkedCount: totalPcs,
        narrative: qcBi(
          lang,
          `Ordered width was ${expWidth}". Checker inspected all ${totalPcs} piece(s); ${selSamples.length} selective piece(s) varied: ${uniqueWidths.map((x) => `${x}"`).join(', ') || '—'}.`,
          `ऑर्डर विड्थ ${expWidth}" थी। चेकर ने सभी ${totalPcs} पीस जाँचे; ${selSamples.length} चुने हुए पीस में अंतर मिला: ${uniqueWidths.map((x) => `${x}"`).join(', ') || '—'}।`
        ),
        details
      };
    }

    return {
      hasMismatch: true,
      isMajorDiff: false,
      observedWidths: [expWidth],
      checkedCount: totalPcs,
      narrative: qcBi(
        lang,
        `Ordered width was ${expWidth}". Checker inspected all ${totalPcs} piece(s) and found mixed widths across rolls.`,
        `ऑर्डर विड्थ ${expWidth}" थी। चेकर ने सभी ${totalPcs} पीस जाँचे और रोल में अलग-अलग विड्थ पाई।`
      ),
      details: w.allPiecesVaryNotes ? [`Observation: ${w.allPiecesVaryNotes}`] : []
    };
  }

  const samples = (w.samples || []).slice(0, parseInt(w.sampleCount, 10) || 0);
  if (w.allSame === true) {
    const val = parseFloat(w.singleValue);
    const diff = !isNaN(val) ? Math.abs(val - expWidth) : 0;
    return {
      hasMismatch: diff > 0.01,
      isMajorDiff: diff >= 6,
      observedWidths: !isNaN(val) ? [val] : [],
      checkedCount: samples.length,
      narrative: qcBi(
        lang,
        `Ordered width was ${expWidth}". Checker sampled ${samples.length} of ${totalPcs} piece(s); all sampled rolls measured ${isNaN(val) ? '—' : val}".`,
        `ऑर्डर विड्थ ${expWidth}" थी। चेकर ने ${totalPcs} में से ${samples.length} पीस चेक किए; सभी की विड्थ ${isNaN(val) ? '—' : val}" मिली।`
      ),
      details: samples.map((r) => `${r.bale || '—'} • ${r.piece || '—'}: ${isNaN(val) ? '—' : val}"`)
    };
  }

  const nums = [];
  let maxDiff = 0;
  const details = samples.map((r) => {
    const act = parseFloat(r.actual);
    if (!isNaN(act)) {
      nums.push(act);
      maxDiff = Math.max(maxDiff, Math.abs(act - expWidth));
    }
    return `${r.bale || '—'} • ${r.piece || '—'}: Ordered ${expWidth}" → Received ${r.actual || '—'}"`;
  });
  if (w.commonNotes) details.push(`Common Note: ${w.commonNotes}`);
  const uniqueWidths = [...new Set(nums)];

  return {
    hasMismatch: maxDiff > 0.01,
    isMajorDiff: maxDiff >= 6,
    observedWidths: uniqueWidths,
    checkedCount: samples.length,
    narrative: qcBi(
      lang,
      `Ordered width was ${expWidth}". Checker sampled ${samples.length} of ${totalPcs} piece(s) and received widths: ${uniqueWidths.map((x) => `${x}"`).join(', ') || '—'}.`,
      `ऑर्डर विड्थ ${expWidth}" थी। चेकर ने ${totalPcs} में से ${samples.length} पीस चेक किए और ये विड्थ प्राप्त हुईं: ${uniqueWidths.map((x) => `${x}"`).join(', ') || '—'}।`
    ),
    details
  };
}

export function buildQualitySummary(qcState, ctx, lang = 'en') {
  const q = qcState.quality;
  const hasExpectedRP = Boolean(ctx.expectedReed && ctx.expectedPick);
  const expReed = hasExpectedRP ? Number(ctx.expectedReed) : null;
  const expPick = hasExpectedRP ? Number(ctx.expectedPick) : null;
  const totalPcs = ctx.totalPiecesCount || 1;
  const photoCount = (qcState.photos || []).length;

  const details = [];
  let hasIssue = false;

  // Part A: Reed & Pick
  let rpText = '';
  if (q.rpWantToCheck !== true) {
    rpText = qcBi(lang, 'Reed & Pick check skipped.', 'रीड एंड पिक जाँच स्किप की गई।');
    if (q.rpSkipRemark) details.push(`Reed & Pick Skip Note: ${q.rpSkipRemark}`);
  } else {
    const rpPartial = q.rpCheckedAllPieces === false;
    const rpList = rpPartial ? (q.rpSamples || []).slice(0, parseInt(q.rpSampleCount, 10) || 0) : [];
    const rpRefs = rpPartial ? rpList.map((r) => `${r.bale || '—'} (${r.piece || '—'})`).join(', ') : `All ${totalPcs} Piece(s)`;

    if (q.rpAllSame === false && rpPartial) {
      rpList.forEach((r) => {
        if (hasExpectedRP && (Number(r.actualReed) !== expReed || Number(r.actualPick) !== expPick)) hasIssue = true;
        const rpVal = r.actualReed || r.actualPick ? `${r.actualReed || '—'} × ${r.actualPick || '—'}` : '—';
        details.push(`[Reed & Pick] ${r.bale || '—'} • ${r.piece || '—'}: Expected ${hasExpectedRP && q.useExpectedMode ? `${expReed} × ${expPick}` : 'Not Specified'} → Received ${rpVal}`);
      });
      rpText = qcBi(
        lang,
        `Reed & Pick checked on ${rpList.length} of ${totalPcs} piece(s) (${rpRefs}) with piece-wise readings.`,
        `${totalPcs} में से ${rpList.length} पीस (${rpRefs}) का Reed & Pick जाँचा गया।`
      );
    } else {
      if (hasExpectedRP && q.actualReed && q.actualPick && (Number(q.actualReed) !== expReed || Number(q.actualPick) !== expPick)) {
        hasIssue = true;
      }
      const rpDisp = q.actualReed || q.actualPick ? `${q.actualReed || '—'} × ${q.actualPick || '—'}` : 'Not entered';
      rpText = qcBi(
        lang,
        `Reed & Pick checked on ${rpPartial ? `${rpList.length} of ${totalPcs} piece(s) (${rpRefs})` : `all ${totalPcs} piece(s)`}: received ${rpDisp} (Ordered: ${hasExpectedRP && q.useExpectedMode ? `${expReed} × ${expPick}` : 'Not specified in PO'}).`,
        `${rpPartial ? `${totalPcs} में से ${rpList.length} पीस (${rpRefs})` : `सभी ${totalPcs} पीस`} का Reed & Pick ${rpDisp} मिला।`
      );
      if (rpPartial) rpList.forEach((r) => details.push(`[Reed & Pick] ${r.bale || '—'} • ${r.piece || '—'}: ${rpDisp}`));
    }
    if (q.rpCommonNotes) details.push(`Reed & Pick Note: ${q.rpCommonNotes}`);
  }

  // Part B: Weaving & Dyeing
  let wvText = '';
  if (q.wvWantToCheck !== true) {
    wvText = qcBi(lang, 'Weaving & Dyeing check skipped.', 'वेविंग और डाइंग जाँच स्किप की गई।');
    if (q.wvSkipRemark) details.push(`Weaving Skip Note: ${q.wvSkipRemark}`);
  } else {
    const wvPartial = q.wvCheckedAllPieces === false;
    const wvList = wvPartial ? (q.wvSamples || []).slice(0, parseInt(q.wvSampleCount, 10) || 0) : [];
    const wvRefs = wvPartial ? wvList.map((r) => `${r.bale || '—'} (${r.piece || '—'})`).join(', ') : `All ${totalPcs} Piece(s)`;

    if (q.wvAllSame === false && wvPartial) {
      wvList.forEach((r) => {
        if (r.weavingStatus && r.weavingStatus !== 'OK') hasIssue = true;
        details.push(`[Weaving/Dyeing] ${r.bale || '—'} • ${r.piece || '—'}: ${r.weavingStatus || 'OK'}`);
      });
      wvText = qcBi(
        lang,
        `Weaving & Dyeing unrolled & checked on ${wvList.length} of ${totalPcs} piece(s) (${wvRefs}).`,
        `${totalPcs} में से ${wvList.length} पीस (${wvRefs}) को खोलकर Weaving/Dyeing जाँची गई।`
      );
    } else {
      const st = q.weavingStatus || 'OK';
      if (st !== 'OK') hasIssue = true;
      wvText = qcBi(
        lang,
        `Weaving & Dyeing unrolled & checked on ${wvPartial ? `${wvList.length} of ${totalPcs} piece(s) (${wvRefs})` : `all ${totalPcs} piece(s)`}: status is ${st}.`,
        `${wvPartial ? `${totalPcs} में से ${wvList.length} पीस (${wvRefs})` : `सभी ${totalPcs} पीस`} की Weaving/Dyeing स्थिति ${st} पाई गई।`
      );
      if (wvPartial) wvList.forEach((r) => details.push(`[Weaving/Dyeing] ${r.bale || '—'} • ${r.piece || '—'}: ${st}`));
    }
    if (q.wvCommonNotes) details.push(`Weaving/Dyeing Note: ${q.wvCommonNotes}`);
  }

  return {
    hasMismatch: hasIssue,
    narrative: `${rpText} ${wvText}`.trim(),
    details,
    remark: q.rpCommonNotes || q.wvCommonNotes || '',
    photoCount
  };
}

export function buildJointsSummary(qcState, ctx, lang = 'en') {
  const j = qcState.joints;
  const allPieces = ctx.allPieces || [];
  const totalPcs = allPieces.length || 1;

  if (j.wantToEnter !== true) {
    return {
      status: 'skipped',
      totalJoints: 0,
      totalSplitsAdded: 0,
      checkedCount: 0,
      jointMeterDiffs: [],
      narrative: qcBi(
        lang,
        `Fabric joints entry skipped.${j.skipRemark ? ` Remark: "${j.skipRemark}"` : ''}`,
        `जॉइंट्स एंट्री स्किप की गई।`
      ),
      details: []
    };
  }

  const isPartial = j.checkedAllPieces === false;
  const samples = isPartial ? (j.samples || []).slice(0, parseInt(j.sampleCount, 10) || 0) : [];
  const checkedRefs = isPartial ? samples.map((r) => `${r.bale || '—'} (${r.piece || '—'})`).join(', ') : `All ${totalPcs} Piece(s)`;

  const targetPieces = isPartial
    ? samples.map((r) => allPieces.find((p) => p.baleLabel === r.bale && p.pieceLabel === r.piece)).filter(Boolean)
    : allPieces;

  const splitPieces = targetPieces.filter((p) => (j.pieces?.[p.uid]?.jointsCount || 0) > 0);
  if (splitPieces.length === 0) {
    return {
      status: isPartial ? 'partial' : 'ok',
      totalJoints: 0,
      totalSplitsAdded: 0,
      checkedCount: targetPieces.length,
      jointMeterDiffs: [],
      narrative: qcBi(
        lang,
        `Inspected ${targetPieces.length} thaan(s) (${checkedRefs}); all checked rolls are continuous with 0 joints.`,
        `${targetPieces.length} थान (${checkedRefs}) की जाँच की गई; सभी रोल 0 joints के साथ पूरे हैं।`
      ),
      details: j.commonNotes ? [`Common Note: ${j.commonNotes}`] : []
    };
  }

  let totalJoints = 0;
  let totalSplitsAdded = 0;
  const jointMeterDiffs = [];

  const details = splitPieces.map((p) => {
    const pSt = j.pieces[p.uid];
    const stats = getJointPieceCutStats(pSt, p.meters);
    totalJoints += pSt.jointsCount;
    totalSplitsAdded += pSt.jointsCount;

    const cutsText = (pSt.cuts || []).map((c) => `${parseFloat(c) || 0}m`).join(' + ');
    if (stats.diff !== 0) {
      jointMeterDiffs.push({
        uid: p.uid,
        baleLabel: p.baleLabel,
        pieceLabel: p.pieceLabel,
        expectedMeters: p.meters,
        sum: stats.sum,
        diff: stats.diff,
        cutsText
      });
    }

    return `${p.baleLabel} • ${p.pieceLabel} (Expected ${p.meters}m): ${pSt.jointsCount} joint(s) → Split into ${cutsText} = ${stats.sum}m ${
      stats.diff > 0 ? `(Short by ${stats.diff}m)` : stats.diff < 0 ? `(Excess ${Math.abs(stats.diff)}m)` : '✓'
    }`;
  });

  if (j.commonNotes) details.push(`Common Note: ${j.commonNotes}`);

  return {
    status: 'splits',
    totalJoints,
    totalSplitsAdded,
    checkedCount: targetPieces.length,
    jointMeterDiffs,
    narrative: qcBi(
      lang,
      `Inspected ${targetPieces.length} thaan(s) (${checkedRefs}) and found ${totalJoints} joint(s) across ${splitPieces.length} thaan(s), dividing ${totalPcs} base rolls into ${totalPcs + totalSplitsAdded} physical cut pieces.`,
      `${targetPieces.length} थान (${checkedRefs}) की जाँच में ${splitPieces.length} थान में कुल ${totalJoints} जॉइंट मिले, जिससे ${totalPcs} थान अब ${totalPcs + totalSplitsAdded} भौतिक टुकड़ों में बंट गए हैं।`
    ),
    details
  };
}

export function buildMeteringSummary(qcState, ctx, jSum, lang = 'en') {
  const m = qcState.metering;
  const totalPcs = ctx.totalPiecesCount || 1;
  const defaultPerPiece = ctx.avgMetersPerPiece || 100;
  const jointShortageRows = jSum?.jointMeterDiffs || [];

  if (m.wantToCheck !== true && jointShortageRows.length === 0) {
    return {
      status: 'skipped',
      totalShortage: 0,
      checkedCount: 0,
      narrative: qcBi(
        lang,
        `Metering check skipped.${m.skipRemark ? ` Remark: "${m.skipRemark}"` : ''}`,
        `मीटरिंग जाँच स्किप की गई।`
      ),
      details: []
    };
  }

  const isPartial = m.checkedAllPieces === false;
  const samples = isPartial ? (m.samples || []).slice(0, parseInt(m.sampleCount, 10) || 0) : [];
  const checkedRefs = isPartial ? samples.map((r) => `${r.bale || '—'} (${r.piece || '—'})`).join(', ') : `All ${totalPcs} Piece(s)`;

  let totalShortage = 0;
  let diffCount = 0;
  const details = [];
  const countedKeys = new Set();

  if (m.wantToCheck === true) {
    if (m.matchesChallan === true) {
      if (isPartial) {
        samples.forEach((r) => details.push(`${r.bale || '—'} • ${r.piece || '—'}: Challan Match (Exact)`));
      }
    } else if (m.matchesChallan === false) {
      const rowsToProcess = isPartial ? samples : (m.mismatchRows || []);
      rowsToProcess.forEach((mr) => {
        if (!mr.bale && !mr.piece && !mr.actualMeters) return;
        const matchedPiece = (ctx.allPieces || []).find((p) => p.baleLabel === mr.bale && p.pieceLabel === mr.piece);
        const expM = matchedPiece ? matchedPiece.meters : defaultPerPiece;
        const act = parseFloat(mr.actualMeters);
        const validAct = isNaN(act) ? expM : act;
        const diff = Math.round((expM - validAct) * 100) / 100;
        if (diff !== 0) diffCount++;
        totalShortage += diff;
        countedKeys.add(`${mr.bale}|${mr.piece}`);
        details.push(
          `${mr.bale || '—'} • ${mr.piece || '—'}: Expected ${expM}m → Received ${validAct}m (${
            diff > 0 ? `Short by ${diff}m` : diff < 0 ? `Excess ${Math.abs(diff)}m` : 'Exact Match'
          })`
        );
      });
    }
    if (m.commonNotes) details.push(`Common Note: ${m.commonNotes}`);
  }

  jointShortageRows.forEach((js) => {
    const key = `${js.baleLabel}|${js.pieceLabel}`;
    if (!countedKeys.has(key)) {
      totalShortage += js.diff;
      diffCount++;
    }
    details.push(
      `[From Joints Cut Entry] ${js.baleLabel} • ${js.pieceLabel}: Expected ${js.expectedMeters}m → Split Cuts (${js.cutsText}) = ${js.sum}m (${
        js.diff > 0 ? `Short by ${js.diff}m` : `Excess ${Math.abs(js.diff)}m`
      })`
    );
  });

  totalShortage = Math.round(totalShortage * 100) / 100;

  if (totalShortage === 0 && jointShortageRows.length === 0 && m.matchesChallan === true) {
    return {
      status: isPartial ? 'partial' : 'ok',
      totalShortage: 0,
      checkedCount: isPartial ? samples.length : totalPcs,
      narrative: qcBi(
        lang,
        `Checker verified metering on ${isPartial ? `${samples.length} of ${totalPcs} piece(s) (${checkedRefs})` : `all ${totalPcs} piece(s)`} and confirmed 100% match with Vendor Challan.`,
        `चेकर ने ${isPartial ? `${totalPcs} में से ${samples.length} पीस (${checkedRefs})` : `सभी ${totalPcs} पीस`} की मीटरिंग जाँची और वेंडर चालान से 100% मिलान पाया।`
      ),
      details
    };
  }

  return {
    status: totalShortage !== 0 ? 'mismatch' : (isPartial ? 'partial' : 'ok'),
    totalShortage,
    checkedCount: isPartial ? samples.length : totalPcs,
    narrative: qcBi(
      lang,
      `Metering checked (${checkedRefs}); ${diffCount} piece(s) differed from Challan with net variance of ${totalShortage}m.`,
      `मीटरिंग जाँच (${checkedRefs}) में ${diffCount} पीस में चालान से अंतर मिला (कुल अंतर: ${totalShortage}m)।`
    ),
    details
  };
}
