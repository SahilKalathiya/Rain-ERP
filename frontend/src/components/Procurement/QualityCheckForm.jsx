import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  QC_I18N,
  qcBi,
  syncSampleRows,
  getJointPieceCutStats,
  buildFoldingSummary,
  buildWidthSummary,
  buildQualitySummary,
  buildMeteringSummary,
  buildJointsSummary
} from './qcHelpers';
import QCAdminApprovalView from './QCAdminApprovalView';

/**
 * QualityCheckForm - 5-Step Sequential Fabric QC & Admin Approval Module
 * Styled in Rain Drop ERP theme (Bootstrap 5 + Tabler Icons + #5b47fb accent).
 */
export default function QualityCheckForm({
  qc,
  grns = [],
  purchaseOrders = [],
  fabrics = [],
  currentUser = { name: '', role: 'Quality Inspector' },
  onBack,
  onSaveQC,
  onNavigateToStockPool
}) {
  const lang = 'en';
  const [activeRole, setActiveRole] = useState(() =>
    ['Pending Admin Approval', 'Send for Admin Approval'].includes(qc?.qcStatus) ? 'admin' : 'checker'
  );
  const [currentStep, setCurrentStep] = useState(1);
  const [showManifestModal, setShowManifestModal] = useState(false);
  const [successModalData, setSuccessModalData] = useState(null);
  const [toastNotification, setToastNotification] = useState(null);

  // Camera & Photo Lightbox states
  const [zoomedPhoto, setZoomedPhoto] = useState(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraTargetSection, setCameraTargetSection] = useState('quality');
  const [cameraError, setCameraError] = useState(null);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);

  const t = (key) => (QC_I18N[lang] && QC_I18N[lang][key]) || QC_I18N.en[key] || key;

  const showToast = (message, type = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => setToastNotification(null), 3200);
  };

  // Resolve GRN, PO, and expected specs
  const grnId = qc?.grnRef || grns[0]?.id || 'GRN-0001';
  const selectedGRN = grns.find((g) => g.id === grnId) || grns[0];

  const poIds = (selectedGRN?.linkedPOs && selectedGRN.linkedPOs.length > 0)
    ? selectedGRN.linkedPOs
    : (selectedGRN?.poId
        ? [selectedGRN.poId]
        : (qc?.againstRef ? qc.againstRef.split(',').map((s) => s.trim()) : []));

  const matchedPO = purchaseOrders.find((p) => poIds.includes(p.id)) || purchaseOrders[0];
  const againstPO = matchedPO?.id || selectedGRN?.linkedPOs?.[0] || selectedGRN?.poId || qc?.againstRef || 'PO-1001';

  const expectedSpecs = useMemo(() => {
    const rawTarget = qc?.fabricName || selectedGRN?.fabricName || '';
    const targetFabric = rawTarget
      .replace(/^\[[^\]]+\]\s*/, '')
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/\s*—.*$/, '')
      .trim()
      .toLowerCase();

    let foundWidth = null;
    let foundFold = null;
    let foundReed = null;
    let foundPick = null;

    if (matchedPO?.items?.length > 0) {
      const matchedItem = targetFabric
        ? matchedPO.items.find((it) => {
            const itName = (it.fabricName || it.fabricQuality || '')
              .replace(/^\[[^\]]+\]\s*/, '')
              .replace(/\s*\([^)]*\)/g, '')
              .replace(/\s*—.*$/, '')
              .trim()
              .toLowerCase();
            return itName === targetFabric || targetFabric.includes(itName) || itName.includes(targetFabric);
          }) || matchedPO.items[0]
        : matchedPO.items[0];

      if (matchedItem) {
        if (matchedItem.width) foundWidth = String(matchedItem.width).replace(/"/g, '').trim();
        if (matchedItem.fold) foundFold = String(matchedItem.fold).replace(/%|cm/gi, '').trim();
        if (matchedItem.reed) foundReed = String(matchedItem.reed).trim();
        if (matchedItem.pick) foundPick = String(matchedItem.pick).trim();
      }
    }

    if (!foundWidth && (selectedGRN?.width || selectedGRN?.pannaWidth)) {
      foundWidth = String(selectedGRN.width || selectedGRN.pannaWidth).replace(/"/g, '').trim();
    }
    if (!foundFold && (selectedGRN?.fold || selectedGRN?.fabricFolding)) {
      foundFold = String(selectedGRN.fold || selectedGRN.fabricFolding).replace(/%|cm/gi, '').trim();
    }
    if (!foundWidth && targetFabric) {
      const fMatch = fabrics.find((f) => {
        const qn = (f.qualityName || '').toLowerCase();
        return qn === targetFabric || targetFabric.includes(qn) || qn.includes(targetFabric);
      });
      if (fMatch?.pannaWidth) foundWidth = String(fMatch.pannaWidth).replace(/"/g, '').trim();
    }

    return {
      width: foundWidth || (qc?.expectedWidth ? String(qc.expectedWidth).replace(/"/g, '').trim() : '44'),
      fold: foundFold || (qc?.expectedFold ? String(qc.expectedFold).replace(/%|cm/gi, '').trim() : '100'),
      reed: foundReed || (qc?.expectedReed ? String(qc.expectedReed) : ''),
      pick: foundPick || (qc?.expectedPick ? String(qc.expectedPick) : '')
    };
  }, [qc, selectedGRN, matchedPO, fabrics]);

  // Build Bales & Pieces manifest from GRN
  const { balesManifest, allPieces, totalReceivedMeters, declaredTotalMeters, isBaleCompletenessOk } = useMemo(() => {
    const rawBales = selectedGRN?.bales || [];
    const scopedBales = [];

    rawBales.forEach((b, bIdx) => {
      if (qc?.fabricName && b.fabricItemLabel) {
        const normBale = b.fabricItemLabel.toLowerCase().trim();
        const normQc = qc.fabricName.toLowerCase().trim();
        const idxMatches =
          (qc._poItemIndex !== undefined && b.itemIdx === qc._poItemIndex) ||
          (qc.itemIdx !== undefined && b.itemIdx === qc.itemIdx);
        if (!idxMatches && !normBale.includes(normQc) && !normQc.includes(normBale)) {
          return;
        }
      }
      scopedBales.push({ b, bIdx });
    });

    const effectiveBales = scopedBales.length > 0 ? scopedBales : rawBales.map((b, bIdx) => ({ b, bIdx }));
    const manifest = [];
    const flatPieces = [];

    effectiveBales.forEach(({ b, bIdx }, mIdx) => {
      const baleLabel = `Bale ${b.baleNo || bIdx + 1}`;
      const rawPieces = b.pieces || [];
      const pcs = rawPieces.length > 0
        ? rawPieces.map((p, pIdx) => {
          const meters = typeof p === 'object' && p !== null ? Number(p.length) || 0 : Number(p) || 0;
          const pieceLabel = (typeof p === 'object' && p?.pieceNo) ? p.pieceNo : `Piece ${pIdx + 1}`;
          const uid = `B${b.baleNo || bIdx + 1}-P${pIdx + 1}`;
          const pieceObj = {
            uid,
            key: `${bIdx}_${pIdx}`,
            baleIdx: mIdx,
            baleLabel,
            pieceLabel,
            meters
          };
          flatPieces.push(pieceObj);
          return pieceObj;
        })
        : (() => {
          const baleMeters = Number(b.totalMeters || b.meters || b.qty) || 100;
          const pieceObj = {
            uid: `B${b.baleNo || bIdx + 1}-P1`,
            key: `${bIdx}_0`,
            baleIdx: mIdx,
            baleLabel,
            pieceLabel: 'Whole Bale',
            meters: baleMeters
          };
          flatPieces.push(pieceObj);
          return [pieceObj];
        })();
      manifest.push({ baleLabel, pieces: pcs });
    });

    if (flatPieces.length === 0) {
      const fallbackMeters = Number(qc?.totalReceivedMeters || qc?.receivedQty || selectedGRN?.totalQty || 100) || 100;
      const fallbackPiece = {
        uid: 'B1-P1',
        key: '0_0',
        baleIdx: 0,
        baleLabel: 'Bale 1',
        pieceLabel: 'Piece 1',
        meters: fallbackMeters
      };
      manifest.push({ baleLabel: 'Bale 1', pieces: [fallbackPiece] });
      flatPieces.push(fallbackPiece);
    }

    const totalM = flatPieces.reduce((sum, p) => sum + (Number(p.meters) || 0), 0);
    const declaredM = Number(selectedGRN?.declaredTotalMeters || selectedGRN?.totalQty || totalM);
    const completenessOk = !(declaredM > 0 && Math.abs(declaredM - totalM) > 0.5);

    return {
      balesManifest: manifest,
      allPieces: flatPieces,
      totalReceivedMeters: totalM,
      declaredTotalMeters: declaredM,
      isBaleCompletenessOk: completenessOk
    };
  }, [selectedGRN, qc]);

  const ctx = useMemo(
    () => ({
      expectedWidth: expectedSpecs.width,
      expectedFold: expectedSpecs.fold,
      expectedReed: expectedSpecs.reed,
      expectedPick: expectedSpecs.pick,
      totalPiecesCount: allPieces.length,
      totalReceivedMeters,
      avgMetersPerPiece: allPieces.length > 0 ? Math.round((totalReceivedMeters / allPieces.length) * 100) / 100 : 100,
      allPieces
    }),
    [expectedSpecs, allPieces, totalReceivedMeters]
  );

  // Build initial 5-step state
  const createInitialQcState = () => {
    if (qc?.questionnaire) {
      return {
        ...qc.questionnaire,
        checkerName: qc.inspectorName || qc.questionnaire.checkerName || '',
        photos: qc.photos || qc.questionnaire.photos || []
      };
    }

    const jointsMap = {};
    allPieces.forEach((p) => {
      jointsMap[p.uid] = { jointsCount: 0, cuts: [p.meters] };
    });

    const initialChecker =
      qc?.inspectorName && qc.inspectorName !== 'Saksham Garg'
        ? qc.inspectorName
        : currentUser?.name && currentUser.name !== 'Saksham Garg'
        ? currentUser.name
        : '';

    return {
      checkerName: initialChecker,
      submittedToAdmin: qc?.qcStatus === 'Pending Admin Approval',
      submittedAt: qc?.submittedAt || null,
      photos: qc?.photos || [],
      folding: {
        wantToCheck: null,
        skipRemark: '',
        checkedAllPieces: null,
        notAllReason: '',
        sampleCount: '',
        samples: [],
        allSame: null,
        varyMode: 'all',
        filterBale: 'ALL',
        allPiecesFoldings: {},
        selectiveCount: '',
        selectiveSamples: [],
        singleValue: '',
        singleNotes: '',
        commonNotes: '',
        allPiecesVaryNotes: ''
      },
      width: {
        wantToCheck: null,
        skipRemark: '',
        checkedAllPieces: null,
        notAllReason: '',
        sampleCount: '',
        samples: [],
        allSame: null,
        varyMode: 'all',
        filterBale: 'ALL',
        allPiecesWidths: {},
        selectiveCount: '',
        selectiveSamples: [],
        singleValue: '',
        singleNotes: '',
        commonNotes: '',
        allPiecesVaryNotes: ''
      },
      quality: {
        useExpectedMode: Boolean(expectedSpecs.reed && expectedSpecs.pick),
        // Part A: Reed & Pick
        rpWantToCheck: null,
        rpSkipRemark: '',
        rpCheckedAllPieces: null,
        rpNotAllReason: '',
        rpSampleCount: '',
        rpSamples: [],
        rpAllSame: null,
        actualReed: '',
        actualPick: '',
        rpCommonNotes: '',
        // Part B: Weaving & Dyeing
        wvWantToCheck: null,
        wvSkipRemark: '',
        wvCheckedAllPieces: null,
        wvNotAllReason: '',
        wvSampleCount: '',
        wvSamples: [],
        wvAllSame: null,
        weavingStatus: 'OK',
        wvCommonNotes: ''
      },
      metering: {
        wantToCheck: null,
        skipRemark: '',
        checkedAllPieces: null,
        sampleCount: '',
        samples: [],
        matchesChallan: null,
        commonNotes: '',
        mismatchRows: [{ bale: '', piece: '', actualMeters: '' }]
      },
      joints: {
        wantToEnter: null,
        skipRemark: '',
        checkedAllPieces: null,
        notAllReason: '',
        sampleCount: '',
        samples: [],
        commonNotes: '',
        filterBale: 'ALL',
        pieces: jointsMap
      }
    };
  };

  const [qcState, setQcState] = useState(createInitialQcState);
  const [adminState, setAdminState] = useState(() => ({
    foldingDecision: null,
    selectedReceivingFolding: expectedSpecs.fold,
    remainingFoldingTreatment: 'expected',
    widthDecision: null,
    selectedReceivingWidth: expectedSpecs.width,
    remainingPiecesTreatment: 'ordered',
    newWidthMasterValue: expectedSpecs.width,
    widthMastersAdded: [],
    qualityDecision: null,
    meteringDecision: null,
    jointsDecision: null,
    qualityApproved: false,
    meteringApproved: false,
    jointsApproved: false,
    finalStatus: 'pending',
    rejectBuckets: {
      return_vendor: { enabled: false, mode: 'part', items: [{ bale: '', pieceKey: '', customMeters: '' }] },
      add_stock: { enabled: false, mode: 'part', items: [{ bale: '', pieceKey: '', customMeters: '' }] },
      special_purpose: { enabled: false, mode: 'part', specialNote: '', items: [{ bale: '', pieceKey: '', customMeters: '' }] },
      rejected_pool: { enabled: false, mode: 'part', items: [{ bale: '', pieceKey: '', customMeters: '' }] }
    },
    rejectActionConfirmed: false,
    ...(qc?.adminResolution || {})
  }));

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (isCameraActive && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
    }
  }, [isCameraActive]);

  // Keyboard shortcuts for Zoom Lightbox
  useEffect(() => {
    const onKey = (e) => {
      if (!zoomedPhoto) return;
      if (e.key === 'Escape') setZoomedPhoto(null);
      else if (e.key === '+' || e.key === '=') setZoomScale((s) => Math.min(s + 0.25, 4));
      else if (e.key === '-') setZoomScale((s) => Math.max(s - 0.25, 0.5));
      else if (e.key === '0') {
        setZoomScale(1);
        setRotation(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomedPhoto]);

  // Summaries for Admin Approval
  const summaries = useMemo(() => {
    const jSum = buildJointsSummary(qcState, ctx, lang);
    return {
      fSum: buildFoldingSummary(qcState, ctx, lang),
      wSum: buildWidthSummary(qcState, ctx, lang),
      qSum: buildQualitySummary(qcState, ctx, lang),
      mSum: buildMeteringSummary(qcState, ctx, jSum, lang),
      jSum
    };
  }, [qcState, ctx, lang]);

  // Section updaters
  const updateSection = (section, patch) => {
    setQcState((prev) => ({
      ...prev,
      [section]: { ...prev[section], ...patch }
    }));
  };

  const updateSampleCount = (section, rawVal, extraDefaults = {}, countKey = 'sampleCount', listKey = 'samples') => {
    if (rawVal === '') {
      setQcState((prev) => ({
        ...prev,
        [section]: { ...prev[section], [countKey]: '', [listKey]: [] }
      }));
      return;
    }
    const maxPcs = Math.max(1, allPieces.length);
    const count = Math.max(1, Math.min(maxPcs, parseInt(rawVal, 10) || 1));
    setQcState((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [countKey]: count,
        [listKey]: syncSampleRows(prev[section][listKey], count, '', '', extraDefaults)
      }
    }));
  };

  const updateSampleRow = (section, idx, patch, listKey = 'samples') => {
    setQcState((prev) => {
      const nextSamples = [...(prev[section][listKey] || [])];
      nextSamples[idx] = { ...nextSamples[idx], ...patch };
      return {
        ...prev,
        [section]: { ...prev[section], [listKey]: nextSamples }
      };
    });
  };

  const updatePieceJointCount = (uid, countVal, pieceMeters = 100) => {
    const n = Math.max(0, Math.min(5, parseInt(countVal, 10) || 0));
    const numParts = n + 1;
    const cuts = numParts === 1 ? [pieceMeters] : Array(numParts).fill('');
    setQcState((prev) => ({
      ...prev,
      joints: {
        ...prev.joints,
        pieces: {
          ...prev.joints.pieces,
          [uid]: { jointsCount: n, cuts }
        }
      }
    }));
  };

  const updatePieceJointCut = (uid, partIdx, newVal, pieceMeters = 100) => {
    setQcState((prev) => {
      const cur = prev.joints.pieces[uid] || { jointsCount: 0, cuts: [pieceMeters] };
      const nextCuts = [...(cur.cuts || [])];
      nextCuts[partIdx] = newVal;
      return {
        ...prev,
        joints: {
          ...prev.joints,
          pieces: {
            ...prev.joints.pieces,
            [uid]: { ...cur, cuts: nextCuts }
          }
        }
      };
    });
  };

  // Photo handlers (per section: folding, width, quality, metering, joints)
  const handlePhotoUpload = (sectionKey, e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setQcState((prev) => ({
          ...prev,
          [sectionKey]: {
            ...prev[sectionKey],
            photos: [
              ...(prev[sectionKey]?.photos || []),
              { name: file.name, url: ev.target.result, time: new Date().toLocaleTimeString(), section: sectionKey }
            ]
          }
        }));
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
    showToast(`${files.length} photo(s) attached.`);
  };

  const removeSectionPhoto = (sectionKey, idx) => {
    setQcState((prev) => ({
      ...prev,
      [sectionKey]: {
        ...prev[sectionKey],
        photos: (prev[sectionKey]?.photos || []).filter((_, i) => i !== idx)
      }
    }));
  };

  const handleOpenCamera = async (sectionKey = 'quality') => {
    setCameraTargetSection(sectionKey);
    setCameraError(null);
    setIsCameraActive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      cameraStreamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      setCameraError(err?.message || 'Camera access denied or unavailable on this device.');
    }
  };

  const handleCloseCamera = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((tr) => tr.stop());
      cameraStreamRef.current = null;
    }
    setIsCameraActive(false);
    setCameraError(null);
  };

  const handleCapturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    canvas.getContext('2d').drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const sec = cameraTargetSection || 'quality';
    setQcState((prev) => ({
      ...prev,
      [sec]: {
        ...prev[sec],
        photos: [
          ...(prev[sec]?.photos || []),
          { name: `QC-${sec}-${Date.now()}.jpg`, url: dataUrl, time: new Date().toLocaleTimeString(), section: sec }
        ]
      }
    }));
    handleCloseCamera();
    showToast('Photo captured and attached.');
  };

  // Submit / Admin actions
  const buildSavePayload = (status, extra = {}) => {
    const cleanChecker = (qcState.checkerName || '').replace(/(?:^|\s)\S/g, (c) => c.toUpperCase()).trim();
    const { fSum, wSum } = summaries;
    const allSectionPhotos = [
      ...(qcState.photos || []),
      ...(qcState.folding?.photos || []),
      ...(qcState.width?.photos || []),
      ...(qcState.quality?.photos || []),
      ...(qcState.metering?.photos || []),
      ...(qcState.joints?.photos || [])
    ];
    return {
      ...(qc || {}),
      id: qc?.id || `QC-${String(Math.floor(1000 + Math.random() * 9000))}`,
      grnRef: grnId,
      againstRef: againstPO,
      fabricName: qc?.fabricName || selectedGRN?.fabricName || '',
      colorName: qc?.colorName || selectedGRN?.colorName || '',
      inspectorName: cleanChecker,
      expectedWidth: expectedSpecs.width,
      actualWidth: Number(adminState.selectedReceivingWidth) || Number(expectedSpecs.width) || 44,
      expectedFold: expectedSpecs.fold,
      actualFold: Number(adminState.selectedReceivingFolding) || Number(expectedSpecs.fold) || 100,
      photos: allSectionPhotos,
      notes: qcState.quality.commonNotes || qcState.folding.commonNotes || qcState.width.commonNotes || '',
      qcStatus: status,
      hasDiscrepancy: fSum.hasMismatch || wSum.hasMismatch || summaries.mSum.totalShortage > 0,
      totalReceivedMeters,
      questionnaire: qcState,
      adminResolution: adminState,
      decidedAt: new Date().toLocaleDateString('en-GB'),
      ...extra
    };
  };

  const handleSubmitToAdmin = () => {
    if (!qcState.checkerName.trim()) {
      showToast(qcBi(lang, 'Please enter Checker Name before submitting.', 'सबमिट करने से पहले चेकर का नाम दर्ज करें।'), 'warning');
      return;
    }
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setQcState((prev) => ({ ...prev, submittedToAdmin: true, submittedAt: timeStr }));
    if (onSaveQC) {
      onSaveQC(buildSavePayload('Pending Admin Approval', { goodQty: 0, heldBackQty: totalReceivedMeters, submittedAt: timeStr }));
    }
    showToast(qcBi(lang, 'QC Report sent to Admin for review & stock approval!', 'QC रिपोर्ट अप्रूवल के लिए एडमिन को भेज दी गई है!'));
    setActiveRole('admin');
  };

  const handleAddWidthMaster = () => {
    const val = parseFloat(adminState.newWidthMasterValue);
    if (isNaN(val) || val < 20 || val > 120) {
      showToast(qcBi(lang, 'Please enter a valid width between 20" and 120".', 'कृपया 20" से 120" के बीच सही विड्थ दर्ज करें।'), 'warning');
      return;
    }
    setAdminState((prev) => ({
      ...prev,
      widthMastersAdded: prev.widthMastersAdded.includes(val) ? prev.widthMastersAdded : [...prev.widthMastersAdded, val],
      selectedReceivingWidth: String(val)
    }));
    showToast(qcBi(lang, `New Width Master (${val}") added and selected!`, `नई विड्थ मास्टर (${val}") जोड़ दी गई है!`));
  };

  const handleApproveLot = ({ netAcceptedMeters, totalShortage }) => {
    if (!isBaleCompletenessOk) {
      showToast(`Cannot add stock: GRN declared ${declaredTotalMeters}m vs entered ${totalReceivedMeters}m.`, 'warning');
      return;
    }
    const finalStatus = totalShortage > 0 ? 'Partial OK' : 'OK';
    setAdminState((prev) => ({ ...prev, finalStatus: 'approved' }));
    if (onSaveQC) {
      onSaveQC(
        buildSavePayload(finalStatus, {
          adminDecision: 'Approved',
          goodQty: netAcceptedMeters,
          heldBackQty: Math.max(0, totalShortage)
        })
      );
    }
    setSuccessModalData({
      goodQty: netAcceptedMeters,
      heldBackQty: Math.max(0, totalShortage),
      grnId
    });
  };

  const handleRejectLot = ({ buckets }) => {
    const activeBuckets = buckets || adminState.rejectBuckets || {};
    const anyEnabled = Object.values(activeBuckets).some((b) => b && b.enabled);
    if (!anyEnabled) {
      showToast('Please enable at least one Rejection Option.', 'warning');
      return;
    }
    if (activeBuckets.special_purpose?.enabled && !(activeBuckets.special_purpose.specialNote || '').trim()) {
      showToast('Please specify the Special Purpose restriction note.', 'warning');
      return;
    }

    const enabledLabels = Object.entries(activeBuckets)
      .filter(([, b]) => b && b.enabled)
      .map(([k]) => k)
      .join(', ');

    setAdminState((prev) => ({ ...prev, finalStatus: 'rejected', rejectActionConfirmed: true }));
    if (onSaveQC) {
      onSaveQC(
        buildSavePayload('Reject', {
          adminDecision: 'Reject',
          goodQty: 0,
          heldBackQty: totalReceivedMeters,
          rejectedQty: totalReceivedMeters,
          rejectBuckets: activeBuckets,
          defectReason: `Rejected by Admin (${enabledLabels})`
        })
      );
    }
    showToast('Rejection multi-option allocation saved and applied!', 'danger');
    setTimeout(() => {
      if (onBack) onBack();
    }, 800);
  };

  // Reusable Yes/No segmented buttons in Rain Drop ERP theme
  const renderYesNo = (val, onYes, onNo) => (
    <div className="d-flex flex-wrap gap-2 mt-2">
      <button
        type="button"
        onClick={onYes}
        className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold d-inline-flex align-items-center gap-1 ${
          val === true ? 'btn-success text-white shadow-xs' : 'btn-white border text-secondary'
        }`}
      >
        {val === true && <i className="ti ti-check fs-14"></i>}
        <span>{t('yes')}</span>
      </button>
      <button
        type="button"
        onClick={onNo}
        className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold d-inline-flex align-items-center gap-1 ${
          val === false ? 'btn-danger text-white shadow-xs' : 'btn-white border text-secondary'
        }`}
      >
        {val === false && <i className="ti ti-x fs-14"></i>}
        <span>{t('no')}</span>
      </button>
    </div>
  );

  // Reusable Bale & Piece selector rows for partial sampling
  const renderSampleSelectors = (section, extraDefaults = {}, countKey = 'sampleCount', listKey = 'samples') => {
    const sec = qcState[section];
    const samples = syncSampleRows(sec[listKey], sec[countKey], '', '', extraDefaults);
    if (samples.length === 0) return null;
    return (
      <div className="border rounded-3 overflow-hidden bg-white">
        <div className="px-3 py-2 bg-light border-bottom fs-11 fw-bold text-secondary">
          Select Sampled Bale No. &amp; Piece No. (Auto-carried below):
        </div>
        {samples.map((row, idx) => {
          const baleObj = balesManifest.find((b) => b.baleLabel === row.bale);
          return (
            <div key={idx} className="px-3 py-2 border-top d-flex flex-wrap align-items-center gap-2 fs-12">
              <span className="fw-bold text-secondary" style={{ minWidth: '64px' }}>
                Piece #{idx + 1}
              </span>
              <select
                className="form-select form-select-sm rounded-3"
                style={{ width: 'auto', minWidth: '140px' }}
                value={row.bale}
                onChange={(e) => {
                  updateSampleRow(section, idx, { bale: e.target.value, piece: '' }, listKey);
                }}
              >
                <option value="">-- Select Bale --</option>
                {balesManifest.map((b) => (
                  <option key={b.baleLabel} value={b.baleLabel}>
                    {b.baleLabel}
                  </option>
                ))}
              </select>
              <select
                className="form-select form-select-sm rounded-3"
                style={{ width: 'auto', minWidth: '140px' }}
                value={row.piece}
                disabled={!row.bale}
                onChange={(e) => updateSampleRow(section, idx, { piece: e.target.value }, listKey)}
              >
                <option value="">-- Select Piece --</option>
                {(baleObj?.pieces || []).map((p) => (
                  <option key={p.uid} value={p.pieceLabel}>
                    {p.pieceLabel} ({p.meters}m)
                  </option>
                ))}
              </select>

              {(section === 'folding' || section === 'width') && (
                <div className="ms-auto d-flex align-items-center gap-2">
                  <span className="badge bg-primary-subtle text-primary rounded-pill">
                    {section === 'folding' ? `Expected: ${expectedSpecs.fold}` : `Ordered: ${expectedSpecs.width}"`}
                  </span>
                  <label className="fw-semibold text-secondary mb-0">
                    {section === 'folding' ? 'Actual Folding:' : 'Actual Width ("):'}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    className="form-control form-control-sm rounded-3 bg-warning-subtle"
                    style={{ width: '95px' }}
                    placeholder={section === 'folding' ? expectedSpecs.fold : expectedSpecs.width}
                    value={row.actual || ''}
                    onChange={(e) => updateSampleRow(section, idx, { actual: e.target.value }, listKey)}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Reusable per-section Common Photo Attachment Box
  const renderSectionPhotoBox = (sectionKey, titleText) => {
    const photos = qcState[sectionKey]?.photos || [];
    return (
      <div className="p-3 rounded-3 bg-light" style={{ border: '1.5px dashed #cbd5e1' }}>
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div>
            <div className="fs-13 fw-bold text-dark d-flex align-items-center gap-1.5">
              <i className="ti ti-camera fs-15" style={{ color: '#5b47fb' }}></i>
              <span>{titleText}</span>
            </div>
            <div className="fs-11 text-secondary">
              Upload multiple photos from Gallery/Files or take directly from Camera. Click any thumbnail to zoom.
            </div>
          </div>
          <div className="d-flex flex-wrap align-items-center gap-2">
            <label className="btn btn-outline-secondary btn-sm px-3 mb-0 fs-12 bg-white cursor-pointer rounded-3">
              <i className="ti ti-photo me-1"></i> Pick from Gallery / Files
              <input
                type="file"
                multiple
                accept="image/*"
                className="d-none"
                onChange={(e) => handlePhotoUpload(sectionKey, e)}
              />
            </label>
            <button
              type="button"
              className="btn btn-sm text-white fs-12 d-inline-flex align-items-center gap-1 rounded-3"
              style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
              onClick={() => handleOpenCamera(sectionKey)}
            >
              <i className="ti ti-camera"></i> Take Camera Photo
            </button>
          </div>
        </div>

        {photos.length > 0 && (
          <div className="mt-3">
            <div className="d-flex flex-wrap gap-2">
              {photos.map((ph, idx) => (
                <div
                  key={idx}
                  className="position-relative border rounded-3 p-1 bg-white shadow-xs"
                  style={{ width: '80px', cursor: 'pointer' }}
                  onClick={() => {
                    setZoomedPhoto(ph);
                    setZoomScale(1);
                    setRotation(0);
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-danger position-absolute p-0 rounded-circle d-flex align-items-center justify-content-center"
                    style={{ width: '18px', height: '18px', top: '-6px', right: '-6px', fontSize: '10px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeSectionPhoto(sectionKey, idx);
                    }}
                  >
                    &times;
                  </button>
                  <img src={ph.url} alt={ph.name} className="w-100 rounded-2" style={{ height: '60px', objectFit: 'cover' }} />
                </div>
              ))}
            </div>
            <div className="fs-11 fw-semibold mt-2" style={{ color: '#5b47fb' }}>
              {photos.length} photo(s) attached — click any thumbnail to zoom in.
            </div>
          </div>
        )}
      </div>
    );
  };

  const stepsMeta = [
    { num: 1, label: t('step1Title'), done: qcState.folding.wantToCheck !== null },
    { num: 2, label: t('step2Title'), done: qcState.width.wantToCheck !== null },
    { num: 3, label: t('step3Title'), done: qcState.quality.rpWantToCheck !== null || qcState.quality.wvWantToCheck !== null },
    { num: 4, label: t('step4Title'), done: qcState.metering.wantToCheck !== null },
    { num: 5, label: t('step5Title'), done: qcState.joints.wantToEnter !== null }
  ];

  const currentStatusLabel = qc?.qcStatus || (qcState.submittedToAdmin ? 'Pending Admin Approval' : 'Pending');
  const vendorDisplay = selectedGRN?.vendorName || matchedPO?.vendorName || qc?.vendorName || '';
  const challanDisplay = selectedGRN?.challanNo || selectedGRN?.supplierChallanNo || '';

  return (
    <div className="container-fluid p-0">
      {/* Top Header (Rain Drop ERP Theme — Image 2 GRN/PO Reference Card Removed) */}
      <div className="mb-4">
        <button
          type="button"
          className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold d-inline-flex align-items-center gap-1 fs-13 mb-2"
          style={{ color: '#5b47fb' }}
          onClick={onBack}
        >
          <i className="ti ti-arrow-left"></i>
          <span>Back to Quality Checks</span>
        </button>

        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div>
            <h2 className="fw-bold text-dark mb-1 fs-24">
              Quality Check &mdash; {qc?.fabricName || selectedGRN?.fabricName || 'Fabric'} &middot;{' '}
              {qc?.colorName || selectedGRN?.colorName || 'Standard'}
            </h2>
            <div className="d-flex flex-wrap align-items-center gap-2 text-secondary fs-13">
              <span>
                {grnId} &middot; {againstPO}
                {vendorDisplay ? ` · ${vendorDisplay}` : ''}
                {challanDisplay ? ` · Challan #${challanDisplay}` : ''}
                {' · '}Width: <strong>{expectedSpecs.width}&quot;</strong> &middot; Fold: <strong>{expectedSpecs.fold}%</strong>
                {' · '}Received quantity <strong>{totalReceivedMeters.toLocaleString()}m</strong> across {allPieces.length} piece(s)
              </span>
              <button
                type="button"
                onClick={() => setShowManifestModal(true)}
                className="btn btn-link btn-sm p-0 fw-semibold text-decoration-underline fs-12"
                style={{ color: '#5b47fb' }}
              >
                {t('viewBaleManifest')} ({balesManifest.length} / {allPieces.length})
              </button>
            </div>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            {/* Role Switcher */}
            <div className="btn-group btn-group-sm bg-light p-1 rounded-3 border">
              <button
                type="button"
                onClick={() => setActiveRole('checker')}
                className={`btn btn-sm rounded-2 px-3 fs-12 fw-semibold border-0 ${
                  activeRole === 'checker' ? 'text-white shadow-xs' : 'text-secondary bg-transparent'
                }`}
                style={activeRole === 'checker' ? { backgroundColor: '#5b47fb' } : undefined}
              >
                {t('roleChecker')}
              </button>
              <button
                type="button"
                onClick={() => setActiveRole('admin')}
                className={`btn btn-sm rounded-2 px-3 fs-12 fw-semibold border-0 d-inline-flex align-items-center gap-1 ${
                  activeRole === 'admin' ? 'text-white shadow-xs' : 'text-secondary bg-transparent'
                }`}
                style={activeRole === 'admin' ? { backgroundColor: '#5b47fb' } : undefined}
              >
                <span>{t('roleAdmin')}</span>
                {qcState.submittedToAdmin && (
                  <span className="rounded-circle bg-warning d-inline-block" style={{ width: '7px', height: '7px' }}></span>
                )}
              </button>
            </div>

            <span
              className={`badge px-3 py-1.5 fs-12 rounded-pill ${
                currentStatusLabel === 'OK' || currentStatusLabel === 'Approved'
                  ? 'bg-success-subtle text-success border border-success border-opacity-25'
                  : currentStatusLabel === 'Reject'
                  ? 'bg-danger-subtle text-danger border border-danger border-opacity-25'
                  : 'bg-warning-subtle text-warning border border-warning border-opacity-25'
              }`}
            >
              {currentStatusLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Incomplete Bale Entries Warning */}
      {!isBaleCompletenessOk && (
        <div className="alert alert-warning py-3 px-3 rounded-4 fs-13 d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4 border border-warning shadow-xs">
          <div className="d-flex align-items-center gap-2">
            <i className="ti ti-alert-triangle fs-22 text-warning flex-shrink-0"></i>
            <div>
              <strong className="text-dark d-block">QC Locked &mdash; Incomplete Bale Entries in GRN</strong>
              <span className="text-secondary">
                Total quantity declared in GRN is <strong>{declaredTotalMeters}m</strong>, but entered bales/pieces total{' '}
                <strong>{totalReceivedMeters}m</strong> ({Math.abs(declaredTotalMeters - totalReceivedMeters).toFixed(1)}m difference).
              </span>
            </div>
          </div>
          <span className="badge bg-warning text-dark px-3 py-1.5 fs-11 rounded-pill fw-semibold">Incomplete Bales</span>
        </div>
      )}

      {/* MAIN WORKSPACE */}
      <div style={{ maxWidth: '1040px' }}>
        {activeRole === 'admin' ? (
          <QCAdminApprovalView
            qcState={qcState}
            adminState={adminState}
            setAdminState={setAdminState}
            ctx={ctx}
            balesManifest={balesManifest}
            summaries={summaries}
            lang={lang}
            isBaleCompletenessOk={isBaleCompletenessOk}
            onBackToChecker={() => setActiveRole('checker')}
            onAddWidthMaster={handleAddWidthMaster}
            onApproveLot={handleApproveLot}
            onRejectLot={handleRejectLot}
            onZoomPhoto={(ph) => {
              setZoomedPhoto(ph);
              setZoomScale(1);
              setRotation(0);
            }}
          />
        ) : (
          <div className="card border-0 shadow-sm rounded-4 bg-white">
            <div className="card-body p-4 d-flex flex-column gap-4">
              {/* Checker Name & Step Pills */}
              <div className="d-flex flex-wrap align-items-end justify-content-between gap-3 pb-3 border-bottom">
                <div>
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    {t('lblCheckerName')} <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm rounded-3 bg-white border fs-13"
                    style={{ width: '260px', textTransform: 'capitalize', borderColor: '#cbd5e1' }}
                    placeholder="Name of person on shift (Required)"
                    value={qcState.checkerName}
                    onChange={(e) => {
                      const val = e.target.value.replace(/(?:^|\s)\S/g, (c) => c.toUpperCase());
                      setQcState((prev) => ({ ...prev, checkerName: val }));
                    }}
                  />
                </div>

                <div className="d-flex flex-wrap gap-1.5">
                  {stepsMeta.map((s) => {
                    const isActive = currentStep === s.num;
                    return (
                      <button
                        key={s.num}
                        type="button"
                        onClick={() => setCurrentStep(s.num)}
                        className={`btn btn-sm rounded-pill px-3 py-1.5 fs-12 fw-semibold border ${
                          isActive
                            ? 'text-white border-0 shadow-xs'
                            : s.done
                            ? 'bg-success-subtle text-success border-success border-opacity-25'
                            : 'bg-light text-secondary border-light-subtle'
                        }`}
                        style={isActive ? { backgroundColor: '#5b47fb' } : undefined}
                      >
                        {s.label} {s.done && !isActive ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* STEP 1: FOLDING CHECK */}
              {currentStep === 1 && (
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <h5 className="fw-bold text-dark mb-0 fs-16">{t('step1Title')}</h5>
                      <p className="text-secondary fs-12 mb-0">
                        {qcBi(
                          lang,
                          `Verify whether thaan folding matches expected GRN folding (${expectedSpecs.fold}).`,
                          `जाँचें कि थान की फोल्डिंग अपेक्षित GRN फोल्डिंग (${expectedSpecs.fold}) से मेल खाती है या नहीं।`
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 rounded-3 bg-light border">
                    <div className="fw-semibold fs-13 text-dark">
                      {qcBi(lang, 'Q1. Would you like to check Folding measurement?', 'प्रश्न 1. क्या आप फोल्डिंग चेक करना चाहेंगे?')}
                    </div>
                    {renderYesNo(
                      qcState.folding.wantToCheck,
                      () => updateSection('folding', { wantToCheck: true }),
                      () => updateSection('folding', { wantToCheck: false })
                    )}
                  </div>

                  {qcState.folding.wantToCheck === false && (
                    <div className="p-3 rounded-3 bg-warning-subtle border border-warning border-opacity-50">
                      <label className="form-label fs-12 fw-bold text-warning-emphasis mb-1">
                        {qcBi(lang, 'Folding section skipped. Optional remark:', 'फोल्डिंग सेक्शन स्किप किया गया। वैकल्पिक रिमार्क:')}
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm rounded-3 bg-white"
                        placeholder={qcBi(lang, 'Optional reason for skipping...', 'स्किप करने का कारण (वैकल्पिक)...')}
                        value={qcState.folding.skipRemark}
                        onChange={(e) => updateSection('folding', { skipRemark: e.target.value })}
                      />
                    </div>
                  )}

                  {qcState.folding.wantToCheck === true && (
                    <div className="p-3 rounded-3 bg-light border">
                      <div className="fw-semibold fs-13 text-dark">
                        {qcBi(lang, 'Q2. Have you checked the folding of all pieces?', 'प्रश्न 2. क्या आपने सारे पीसेस की फोल्डिंग चेक की है?')}
                      </div>
                      {renderYesNo(
                        qcState.folding.checkedAllPieces,
                        () => updateSection('folding', { checkedAllPieces: true }),
                        () => updateSection('folding', { checkedAllPieces: false })
                      )}
                    </div>
                  )}

                  {qcState.folding.wantToCheck === true && qcState.folding.checkedAllPieces === true && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div>
                        <div className="fw-semibold fs-13 text-dark">
                          {qcBi(lang, 'Q3. Is the folding of all thaans the same?', 'प्रश्न 3. क्या सारे थान की फोल्डिंग सेम है?')}
                        </div>
                        {renderYesNo(
                          qcState.folding.allSame,
                          () => updateSection('folding', { allSame: true }),
                          () => updateSection('folding', { allSame: false })
                        )}
                      </div>

                      {qcState.folding.allSame === true && (
                        <div className="row g-3 pt-2 border-top">
                          <div className="col-12 col-md-4">
                            <label className="form-label fs-12 fw-bold text-dark mb-1 d-flex align-items-center flex-wrap gap-2">
                              <span>{qcBi(lang, 'Enter Measured Folding *', 'मापी गई फोल्डिंग दर्ज करें *')}</span>
                              <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-2 py-0.5 fs-11 fw-semibold">
                                Expected: {expectedSpecs.fold}
                              </span>
                            </label>
                            <input
                              type="number"
                              step="0.5"
                              placeholder={expectedSpecs.fold ? String(expectedSpecs.fold) : ''}
                              className="form-control form-control-sm rounded-3"
                              value={qcState.folding.singleValue}
                              onChange={(e) => updateSection('folding', { singleValue: e.target.value })}
                            />
                          </div>
                          <div className="col-12 col-md-8">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">
                              {qcBi(lang, 'Notes / Observation (Optional)', 'नोट्स / टिप्पणी (वैकल्पिक)')}
                            </label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="e.g., Consistent fold across all bales"
                              value={qcState.folding.singleNotes}
                              onChange={(e) => updateSection('folding', { singleNotes: e.target.value })}
                            />
                          </div>
                        </div>
                      )}

                      {qcState.folding.allSame === false && (() => {
                        const foldVaryMode = qcState.folding.varyMode || 'all';
                        const foldFilterBale = qcState.folding.filterBale || 'ALL';
                        const filteredFoldPieces =
                          foldFilterBale === 'ALL'
                            ? allPieces
                            : allPieces.filter((p) => p.baleLabel === foldFilterBale);

                        return (
                          <div className="pt-2 border-top d-flex flex-column gap-3">
                            <div>
                              <div className="fs-12 fw-bold mb-2" style={{ color: '#5b47fb' }}>
                                {qcBi(
                                  lang,
                                  'Choose How You Want to Record Folding Variations:',
                                  'फोल्डिंग अंतर दर्ज करने का तरीका चुनें:'
                                )}
                              </div>
                              <div className="d-flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateSection('folding', { varyMode: 'all' })}
                                  className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold ${
                                    foldVaryMode === 'all' ? 'text-white' : 'btn-outline-secondary bg-white'
                                  }`}
                                  style={foldVaryMode === 'all' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                >
                                  1. All {allPieces.length} Thaans Individual Entry (Bale-wise)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSection('folding', { varyMode: 'selective' })}
                                  className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold ${
                                    foldVaryMode === 'selective' ? 'text-white' : 'btn-outline-secondary bg-white'
                                  }`}
                                  style={foldVaryMode === 'selective' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                >
                                  2. Selective Pieces Individual Entry
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSection('folding', { varyMode: 'note' })}
                                  className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold ${
                                    foldVaryMode === 'note' ? 'text-white' : 'btn-outline-secondary bg-white'
                                  }`}
                                  style={foldVaryMode === 'note' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                >
                                  3. Single Common Note for All {allPieces.length} Pieces
                                </button>
                              </div>
                            </div>

                            {foldVaryMode === 'all' && (
                              <div className="d-flex flex-column gap-2">
                                <div className="d-flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => updateSection('folding', { filterBale: 'ALL' })}
                                    className={`btn btn-xs rounded-pill px-3 py-1 fs-11 fw-semibold ${
                                      foldFilterBale === 'ALL' ? 'text-white' : 'btn-outline-secondary bg-white'
                                    }`}
                                    style={foldFilterBale === 'ALL' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                  >
                                    All Bales ({allPieces.length})
                                  </button>
                                  {balesManifest.map((b) => (
                                    <button
                                      key={b.baleLabel}
                                      type="button"
                                      onClick={() => updateSection('folding', { filterBale: b.baleLabel })}
                                      className={`btn btn-xs rounded-pill px-3 py-1 fs-11 fw-semibold ${
                                        foldFilterBale === b.baleLabel ? 'text-white' : 'btn-outline-secondary bg-white'
                                      }`}
                                      style={foldFilterBale === b.baleLabel ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                    >
                                      {b.baleLabel}
                                    </button>
                                  ))}
                                </div>

                                <div className="table-responsive border rounded-3 bg-white" style={{ maxHeight: '340px', overflowY: 'auto' }}>
                                  <table className="table table-sm align-middle mb-0 fs-12">
                                    <thead className="sticky-top" style={{ backgroundColor: '#0f172a', color: '#ffffff' }}>
                                      <tr>
                                        <th className="py-2.5 ps-3">Bale No.</th>
                                        <th className="py-2.5">Piece No.</th>
                                        <th className="py-2.5">Expected Folding</th>
                                        <th className="py-2.5 pe-3">Actual Folding</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {filteredFoldPieces.map((p) => {
                                        const enteredVal = qcState.folding.allPiecesFoldings?.[p.uid] ?? '';
                                        return (
                                          <tr key={p.uid}>
                                            <td className="ps-3 py-2 fw-bold text-dark">{p.baleLabel}</td>
                                            <td className="py-2 fw-bold" style={{ color: '#5b47fb' }}>{p.pieceLabel}</td>
                                            <td className="py-2 text-secondary">
                                              {expectedSpecs.fold || '—'}
                                            </td>
                                            <td className="pe-3 py-2">
                                              <input
                                                type="number"
                                                step="0.5"
                                                placeholder={expectedSpecs.fold ? String(expectedSpecs.fold) : 'Folding'}
                                                className="form-control form-control-sm rounded-3 fw-semibold"
                                                style={{ width: '95px' }}
                                                value={enteredVal}
                                                onChange={(e) =>
                                                  updateSection('folding', {
                                                    allPiecesFoldings: {
                                                      ...(qcState.folding.allPiecesFoldings || {}),
                                                      [p.uid]: e.target.value
                                                    }
                                                  })
                                                }
                                              />
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>

                                <div>
                                  <label className="form-label fs-12 fw-bold text-dark mb-1">
                                    {qcBi(
                                      lang,
                                      `Common Notes for All ${allPieces.length} Pieces (Optional)`,
                                      `सभी ${allPieces.length} पीस के लिए सामान्य नोट्स (वैकल्पिक)`
                                    )}
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control form-control-sm rounded-3"
                                    placeholder="Add any common folding remarks here..."
                                    value={qcState.folding.commonNotes}
                                    onChange={(e) => updateSection('folding', { commonNotes: e.target.value })}
                                  />
                                </div>
                              </div>
                            )}

                            {foldVaryMode === 'selective' && (
                              <div className="d-flex flex-column gap-3">
                                <div style={{ maxWidth: '280px' }}>
                                  <label className="form-label fs-12 fw-bold text-dark mb-1">
                                    {qcBi(lang, 'How many pieces had different folding?', 'कितने पीस की फोल्डिंग अलग थी?')}
                                  </label>
                                  <input
                                    type="number"
                                    min="1"
                                    max={allPieces.length}
                                    className="form-control form-control-sm rounded-3"
                                    style={{ width: '140px' }}
                                    value={qcState.folding.selectiveCount || ''}
                                    onChange={(e) =>
                                      updateSampleCount('folding', e.target.value, { actual: '' }, 'selectiveCount', 'selectiveSamples')
                                    }
                                  />
                                </div>

                                {renderSampleSelectors('folding', { actual: '' }, 'selectiveCount', 'selectiveSamples')}

                                {(parseInt(qcState.folding.selectiveCount, 10) || 0) > 0 && (
                                  <div className="border rounded-3 bg-white overflow-hidden">
                                    {syncSampleRows(
                                      qcState.folding.selectiveSamples,
                                      qcState.folding.selectiveCount,
                                      '',
                                      '',
                                      { actual: '' }
                                    ).map((row, idx) => (
                                      <div
                                        key={idx}
                                        className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                                      >
                                        <div className="d-flex align-items-center gap-2 fw-bold text-dark">
                                          <span>
                                            #{idx + 1}: <span style={{ color: '#5b47fb' }}>{row.bale || '—'}</span> &bull; {row.piece || '—'}
                                          </span>
                                          <span className="badge bg-primary-subtle text-primary rounded-pill">
                                            Expected: {expectedSpecs.fold}
                                          </span>
                                        </div>
                                        <div className="d-flex align-items-center gap-2">
                                          <label className="fw-semibold text-secondary mb-0">Actual Folding:</label>
                                          <input
                                            type="number"
                                            step="0.5"
                                            className="form-control form-control-sm rounded-3 bg-warning-subtle"
                                            style={{ width: '95px' }}
                                            placeholder={expectedSpecs.fold ? String(expectedSpecs.fold) : 'Folding'}
                                            value={row.actual || ''}
                                            onChange={(e) =>
                                              updateSampleRow('folding', idx, { actual: e.target.value }, 'selectiveSamples')
                                            }
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div>
                                  <label className="form-label fs-12 fw-bold text-dark mb-1">
                                    {qcBi(lang, 'Common Notes for Folding Check (Optional)', 'फोल्डिंग जाँच के लिए सामान्य नोट्स (वैकल्पिक)')}
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control form-control-sm rounded-3"
                                    placeholder="Add any common folding remarks here..."
                                    value={qcState.folding.commonNotes}
                                    onChange={(e) => updateSection('folding', { commonNotes: e.target.value })}
                                  />
                                </div>
                              </div>
                            )}

                            {foldVaryMode === 'note' && (
                              <div>
                                <label className="form-label fs-12 fw-bold text-dark mb-1">
                                  {qcBi(lang, 'Common Notes / Folding Variations Across Thaans (Optional)', 'सामान्य नोट्स / थानों में फोल्डिंग अंतर (वैकल्पिक)')}
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm rounded-3"
                                  placeholder="e.g., Bales 1-5 match expected; remaining vary slightly"
                                  value={qcState.folding.allPiecesVaryNotes}
                                  onChange={(e) => updateSection('folding', { allPiecesVaryNotes: e.target.value })}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {qcState.folding.wantToCheck === true && qcState.folding.checkedAllPieces === false && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div className="row g-3">
                        <div className="col-12 col-md-4">
                          <label className="form-label fs-12 fw-bold text-dark mb-1">
                            {qcBi(lang, 'How many pieces did you check?', 'आपने कितने पीस की फोल्डिंग चेक की?')}
                          </label>
                          <input
                            type="number"
                            min="1"
                            max={allPieces.length}
                            className="form-control form-control-sm rounded-3"
                            style={{ width: '140px' }}
                            value={qcState.folding.sampleCount}
                            onChange={(e) => updateSampleCount('folding', e.target.value, { actual: '' })}
                          />
                        </div>
                        <div className="col-12 col-md-8">
                          <label className="form-label fs-12 fw-bold text-dark mb-1">
                            {qcBi(lang, 'Reason for partial check (Optional)', 'सभी पीस चेक न करने का कारण (वैकल्पिक)')}
                          </label>
                          <input
                            type="text"
                            className="form-control form-control-sm rounded-3"
                            placeholder="e.g., Random sampling across bales"
                            value={qcState.folding.notAllReason}
                            onChange={(e) => updateSection('folding', { notAllReason: e.target.value })}
                          />
                        </div>
                      </div>

                      {renderSampleSelectors('folding', { actual: '' })}

                      <div>
                        <div className="fw-semibold fs-13 text-dark">
                          {qcBi(lang, 'Q3. Is the folding of all checked thaans the same?', 'प्रश्न 3. क्या सारे थान की फोल्डिंग सेम है?')}
                        </div>
                        {renderYesNo(
                          qcState.folding.allSame,
                          () => updateSection('folding', { allSame: true }),
                          () => updateSection('folding', { allSame: false })
                        )}
                      </div>

                      {qcState.folding.allSame === true && (
                        <div className="pt-2 border-top" style={{ maxWidth: '300px' }}>
                          <label className="form-label fs-12 fw-bold text-dark mb-1 d-flex align-items-center flex-wrap gap-2">
                            <span>{qcBi(lang, 'Enter Uniform Folding *', 'एक समान फोल्डिंग दर्ज करें *')}</span>
                            <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-2 py-0.5 fs-11 fw-semibold">
                              Expected: {expectedSpecs.fold}
                            </span>
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            placeholder={expectedSpecs.fold ? String(expectedSpecs.fold) : ''}
                            className="form-control form-control-sm rounded-3"
                            value={qcState.folding.singleValue}
                            onChange={(e) => updateSection('folding', { singleValue: e.target.value })}
                          />
                        </div>
                      )}

                      {qcState.folding.allSame === false && (
                        <div className="pt-2 border-top d-flex flex-column gap-2">
                          <div className="fs-12 fw-bold" style={{ color: '#5b47fb' }}>
                            {qcBi(
                              lang,
                              `Enter Individual Folding for the ${qcState.folding.sampleCount} Selected Pieces:`,
                              `ऊपर चुने गए ${qcState.folding.sampleCount} पीस की अलग-अलग फोल्डिंग दर्ज करें:`
                            )}
                          </div>
                          <div className="border rounded-3 bg-white overflow-hidden">
                            {syncSampleRows(qcState.folding.samples, qcState.folding.sampleCount).map((row, idx) => (
                              <div
                                key={idx}
                                className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                              >
                                <div className="d-flex align-items-center gap-2 fw-bold text-dark">
                                  <span>
                                    #{idx + 1}: <span style={{ color: '#5b47fb' }}>{row.bale}</span> &bull; {row.piece}
                                  </span>
                                  <span className="badge bg-primary-subtle text-primary rounded-pill">
                                    Expected: {expectedSpecs.fold}
                                  </span>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                  <label className="fw-semibold text-secondary mb-0">Actual Folding:</label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    className="form-control form-control-sm rounded-3 bg-warning-subtle"
                                    style={{ width: '95px' }}
                                    placeholder={expectedSpecs.fold}
                                    value={row.actual || ''}
                                    onChange={(e) => updateSampleRow('folding', idx, { actual: e.target.value })}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                          <div>
                            <label className="form-label fs-12 fw-bold text-dark mb-1">
                              {qcBi(lang, 'Common Notes for Folding Check (Optional)', 'फोल्डिंग जाँच के लिए सामान्य नोट्स (वैकल्पिक)')}
                            </label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="Add any common remarks here..."
                              value={qcState.folding.commonNotes}
                              onChange={(e) => updateSection('folding', { commonNotes: e.target.value })}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {renderSectionPhotoBox('folding', 'Common Folding Inspection Photos (Optional)')}
                </div>
              )}

              {/* STEP 2: FABRIC WIDTH CHECK */}
              {currentStep === 2 && (
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <h5 className="fw-bold text-dark mb-0 fs-16">{t('step2Title')}</h5>
                      <p className="text-secondary fs-12 mb-0">
                        {qcBi(
                          lang,
                          `Measure fabric width (panna) in inches against PO spec (${expectedSpecs.width}").`,
                          `PO स्पेक (${expectedSpecs.width}") के अनुसार फैब्रिक विड्थ (पन्ना) इंच में मापें।`
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 rounded-3 bg-light border">
                    <div className="fw-semibold fs-13 text-dark">
                      {qcBi(lang, 'Q1. Would you like to check Fabric Width?', 'प्रश्न 1. क्या आप फैब्रिक विड्थ चेक करना चाहेंगे?')}
                    </div>
                    {renderYesNo(
                      qcState.width.wantToCheck,
                      () => updateSection('width', { wantToCheck: true }),
                      () => updateSection('width', { wantToCheck: false })
                    )}
                  </div>

                  {qcState.width.wantToCheck === false && (
                    <div className="p-3 rounded-3 bg-warning-subtle border border-warning border-opacity-50">
                      <label className="form-label fs-12 fw-bold text-warning-emphasis mb-1">
                        {qcBi(lang, 'Width section skipped. Optional remark:', 'विड्थ सेक्शन स्किप किया गया। वैकल्पिक रिमार्क:')}
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm rounded-3 bg-white"
                        placeholder="Optional reason..."
                        value={qcState.width.skipRemark}
                        onChange={(e) => updateSection('width', { skipRemark: e.target.value })}
                      />
                    </div>
                  )}

                  {qcState.width.wantToCheck === true && (
                    <div className="p-3 rounded-3 bg-light border">
                      <div className="fw-semibold fs-13 text-dark">
                        {qcBi(lang, 'Q2. Have you checked the width of all pieces?', 'प्रश्न 2. क्या आपने सारे पीसेस की विड्थ चेक की है?')}
                      </div>
                      {renderYesNo(
                        qcState.width.checkedAllPieces,
                        () => updateSection('width', { checkedAllPieces: true }),
                        () => updateSection('width', { checkedAllPieces: false })
                      )}
                    </div>
                  )}

                  {qcState.width.wantToCheck === true && qcState.width.checkedAllPieces === true && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div>
                        <div className="fw-semibold fs-13 text-dark">
                          {qcBi(lang, 'Q3. Is the width of all thaans the same?', 'प्रश्न 3. क्या सारे थान की विड्थ सेम है?')}
                        </div>
                        {renderYesNo(
                          qcState.width.allSame,
                          () => updateSection('width', { allSame: true }),
                          () => updateSection('width', { allSame: false })
                        )}
                      </div>

                      {qcState.width.allSame === true && (
                        <div className="row g-3 pt-2 border-top">
                          <div className="col-12 col-md-4">
                            <label className="form-label fs-12 fw-bold text-dark mb-1 d-flex align-items-center flex-wrap gap-2">
                              <span>{qcBi(lang, 'Enter Measured Width (inches) *', 'मापी गई विड्थ दर्ज करें (इंच) *')}</span>
                              <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-2 py-0.5 fs-11 fw-semibold">
                                Ordered: {expectedSpecs.width}&quot;
                              </span>
                            </label>
                            <input
                              type="number"
                              step="0.5"
                              placeholder={expectedSpecs.width ? String(expectedSpecs.width) : ''}
                              className="form-control form-control-sm rounded-3"
                              value={qcState.width.singleValue}
                              onChange={(e) => updateSection('width', { singleValue: e.target.value })}
                            />
                          </div>
                          <div className="col-12 col-md-8">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">
                              {qcBi(lang, 'Notes / Observation (Optional)', 'नोट्स / टिप्पणी (वैकल्पिक)')}
                            </label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="e.g., Consistent width across all pieces"
                              value={qcState.width.singleNotes}
                              onChange={(e) => updateSection('width', { singleNotes: e.target.value })}
                            />
                          </div>
                        </div>
                      )}

                      {qcState.width.allSame === false && (() => {
                        const widthVaryMode = qcState.width.varyMode || 'all';
                        const widthFilterBale = qcState.width.filterBale || 'ALL';
                        const filteredWidthPieces =
                          widthFilterBale === 'ALL'
                            ? allPieces
                            : allPieces.filter((p) => p.baleLabel === widthFilterBale);

                        return (
                          <div className="pt-2 border-top d-flex flex-column gap-3">
                            <div>
                              <div className="fs-12 fw-bold mb-2" style={{ color: '#5b47fb' }}>
                                {qcBi(
                                  lang,
                                  'Choose How You Want to Record Width Variations:',
                                  'विड्थ अंतर दर्ज करने का तरीका चुनें:'
                                )}
                              </div>
                              <div className="d-flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateSection('width', { varyMode: 'all' })}
                                  className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold ${
                                    widthVaryMode === 'all' ? 'text-white' : 'btn-outline-secondary bg-white'
                                  }`}
                                  style={widthVaryMode === 'all' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                >
                                  1. All {allPieces.length} Thaans Individual Entry (Bale-wise)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSection('width', { varyMode: 'selective' })}
                                  className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold ${
                                    widthVaryMode === 'selective' ? 'text-white' : 'btn-outline-secondary bg-white'
                                  }`}
                                  style={widthVaryMode === 'selective' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                >
                                  2. Selective Pieces Individual Entry
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSection('width', { varyMode: 'note' })}
                                  className={`btn btn-sm rounded-3 px-3 py-1.5 fs-12 fw-semibold ${
                                    widthVaryMode === 'note' ? 'text-white' : 'btn-outline-secondary bg-white'
                                  }`}
                                  style={widthVaryMode === 'note' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                >
                                  3. Single Common Note for All {allPieces.length} Pieces
                                </button>
                              </div>
                            </div>

                            {widthVaryMode === 'all' && (
                              <div className="d-flex flex-column gap-2">
                                <div className="d-flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => updateSection('width', { filterBale: 'ALL' })}
                                    className={`btn btn-xs rounded-pill px-3 py-1 fs-11 fw-semibold ${
                                      widthFilterBale === 'ALL' ? 'text-white' : 'btn-outline-secondary bg-white'
                                    }`}
                                    style={widthFilterBale === 'ALL' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                  >
                                    All Bales ({allPieces.length})
                                  </button>
                                  {balesManifest.map((b) => (
                                    <button
                                      key={b.baleLabel}
                                      type="button"
                                      onClick={() => updateSection('width', { filterBale: b.baleLabel })}
                                      className={`btn btn-xs rounded-pill px-3 py-1 fs-11 fw-semibold ${
                                        widthFilterBale === b.baleLabel ? 'text-white' : 'btn-outline-secondary bg-white'
                                      }`}
                                      style={widthFilterBale === b.baleLabel ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                                    >
                                      {b.baleLabel}
                                    </button>
                                  ))}
                                </div>

                                <div className="table-responsive border rounded-3 bg-white" style={{ maxHeight: '340px', overflowY: 'auto' }}>
                                  <table className="table table-sm align-middle mb-0 fs-12">
                                    <thead className="sticky-top" style={{ backgroundColor: '#0f172a', color: '#ffffff' }}>
                                      <tr>
                                        <th className="py-2.5 ps-3">Bale No.</th>
                                        <th className="py-2.5">Piece No.</th>
                                        <th className="py-2.5">Ordered Width</th>
                                        <th className="py-2.5 pe-3">Actual Width (inches)</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {filteredWidthPieces.map((p) => {
                                        const enteredVal = qcState.width.allPiecesWidths?.[p.uid] ?? '';
                                        return (
                                          <tr key={p.uid}>
                                            <td className="ps-3 py-2 fw-bold text-dark">{p.baleLabel}</td>
                                            <td className="py-2 fw-bold" style={{ color: '#5b47fb' }}>{p.pieceLabel}</td>
                                            <td className="py-2 text-secondary">
                                              {expectedSpecs.width ? `${expectedSpecs.width}"` : '—'}
                                            </td>
                                            <td className="pe-3 py-2">
                                              <div className="d-flex align-items-center gap-1.5">
                                                <input
                                                  type="number"
                                                  step="0.5"
                                                  placeholder={expectedSpecs.width ? String(expectedSpecs.width) : 'Width'}
                                                  className="form-control form-control-sm rounded-3 fw-semibold"
                                                  style={{ width: '95px' }}
                                                  value={enteredVal}
                                                  onChange={(e) =>
                                                    updateSection('width', {
                                                      allPiecesWidths: {
                                                        ...(qcState.width.allPiecesWidths || {}),
                                                        [p.uid]: e.target.value
                                                      }
                                                    })
                                                  }
                                                />
                                                <span className="text-secondary fw-semibold">&quot;</span>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>

                                <div>
                                  <label className="form-label fs-12 fw-bold text-dark mb-1">
                                    {qcBi(
                                      lang,
                                      `Common Notes for All ${allPieces.length} Pieces (Optional)`,
                                      `सभी ${allPieces.length} पीस के लिए सामान्य नोट्स (वैकल्पिक)`
                                    )}
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control form-control-sm rounded-3"
                                    placeholder="Add any common width remarks here..."
                                    value={qcState.width.commonNotes}
                                    onChange={(e) => updateSection('width', { commonNotes: e.target.value })}
                                  />
                                </div>
                              </div>
                            )}

                            {widthVaryMode === 'selective' && (
                              <div className="d-flex flex-column gap-3">
                                <div style={{ maxWidth: '280px' }}>
                                  <label className="form-label fs-12 fw-bold text-dark mb-1">
                                    {qcBi(lang, 'How many pieces had different width?', 'कितने पीस की विड्थ अलग थी?')}
                                  </label>
                                  <input
                                    type="number"
                                    min="1"
                                    max={allPieces.length}
                                    className="form-control form-control-sm rounded-3"
                                    style={{ width: '140px' }}
                                    value={qcState.width.selectiveCount || ''}
                                    onChange={(e) =>
                                      updateSampleCount('width', e.target.value, { actual: '' }, 'selectiveCount', 'selectiveSamples')
                                    }
                                  />
                                </div>

                                {renderSampleSelectors('width', { actual: '' }, 'selectiveCount', 'selectiveSamples')}

                                {(parseInt(qcState.width.selectiveCount, 10) || 0) > 0 && (
                                  <div className="border rounded-3 bg-white overflow-hidden">
                                    {syncSampleRows(
                                      qcState.width.selectiveSamples,
                                      qcState.width.selectiveCount,
                                      '',
                                      '',
                                      { actual: '' }
                                    ).map((row, idx) => (
                                      <div
                                        key={idx}
                                        className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                                      >
                                        <div className="d-flex align-items-center gap-2 fw-bold text-dark">
                                          <span>
                                            #{idx + 1}: <span style={{ color: '#5b47fb' }}>{row.bale || '—'}</span> &bull; {row.piece || '—'}
                                          </span>
                                          <span className="badge bg-primary-subtle text-primary rounded-pill">
                                            Ordered: {expectedSpecs.width}&quot;
                                          </span>
                                        </div>
                                        <div className="d-flex align-items-center gap-2">
                                          <label className="fw-semibold text-secondary mb-0">Actual Width (&quot;):</label>
                                          <input
                                            type="number"
                                            step="0.5"
                                            className="form-control form-control-sm rounded-3 bg-warning-subtle"
                                            style={{ width: '95px' }}
                                            placeholder={expectedSpecs.width ? String(expectedSpecs.width) : 'Width'}
                                            value={row.actual || ''}
                                            onChange={(e) =>
                                              updateSampleRow('width', idx, { actual: e.target.value }, 'selectiveSamples')
                                            }
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div>
                                  <label className="form-label fs-12 fw-bold text-dark mb-1">
                                    {qcBi(lang, 'Common Notes for Width Check (Optional)', 'विड्थ जाँच के लिए सामान्य नोट्स (वैकल्पिक)')}
                                  </label>
                                  <input
                                    type="text"
                                    className="form-control form-control-sm rounded-3"
                                    placeholder="Add any common width remarks here..."
                                    value={qcState.width.commonNotes}
                                    onChange={(e) => updateSection('width', { commonNotes: e.target.value })}
                                  />
                                </div>
                              </div>
                            )}

                            {widthVaryMode === 'note' && (
                              <div>
                                <label className="form-label fs-12 fw-bold text-dark mb-1">
                                  {qcBi(lang, 'Common Notes / Width Variations (Optional)', 'सामान्य नोट्स / विड्थ अंतर (वैकल्पिक)')}
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm rounded-3"
                                  placeholder="Describe width variations..."
                                  value={qcState.width.allPiecesVaryNotes}
                                  onChange={(e) => updateSection('width', { allPiecesVaryNotes: e.target.value })}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {qcState.width.wantToCheck === true && qcState.width.checkedAllPieces === false && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div className="row g-3">
                        <div className="col-12 col-md-4">
                          <label className="form-label fs-12 fw-bold text-dark mb-1">
                            {qcBi(lang, 'How many pieces did you check?', 'आपने कितने पीस की विड्थ चेक की?')}
                          </label>
                          <input
                            type="number"
                            min="1"
                            max={allPieces.length}
                            className="form-control form-control-sm rounded-3"
                            style={{ width: '140px' }}
                            value={qcState.width.sampleCount}
                            onChange={(e) => updateSampleCount('width', e.target.value, { actual: '' })}
                          />
                        </div>
                        <div className="col-12 col-md-8">
                          <label className="form-label fs-12 fw-bold text-dark mb-1">
                            {qcBi(lang, 'Reason (Optional)', 'कारण (वैकल्पिक)')}
                          </label>
                          <input
                            type="text"
                            className="form-control form-control-sm rounded-3"
                            placeholder="e.g., Random sampling across bales"
                            value={qcState.width.notAllReason}
                            onChange={(e) => updateSection('width', { notAllReason: e.target.value })}
                          />
                        </div>
                      </div>

                      {renderSampleSelectors('width', { actual: '' })}

                      <div>
                        <div className="fw-semibold fs-13 text-dark">
                          {qcBi(lang, 'Q3. Is the width of all checked thaans the same?', 'प्रश्न 3. क्या सारे थान की विड्थ सेम है?')}
                        </div>
                        {renderYesNo(
                          qcState.width.allSame,
                          () => updateSection('width', { allSame: true }),
                          () => updateSection('width', { allSame: false })
                        )}
                      </div>

                      {qcState.width.allSame === true && (
                        <div className="pt-2 border-top" style={{ maxWidth: '320px' }}>
                          <label className="form-label fs-12 fw-bold text-dark mb-1 d-flex align-items-center flex-wrap gap-2">
                            <span>{qcBi(lang, 'Enter Uniform Width (inches) *', 'एक समान विड्थ दर्ज करें (इंच) *')}</span>
                            <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-2 py-0.5 fs-11 fw-semibold">
                              Ordered: {expectedSpecs.width}&quot;
                            </span>
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            placeholder={expectedSpecs.width ? String(expectedSpecs.width) : ''}
                            className="form-control form-control-sm rounded-3"
                            value={qcState.width.singleValue}
                            onChange={(e) => updateSection('width', { singleValue: e.target.value })}
                          />
                        </div>
                      )}

                      {qcState.width.allSame === false && (
                        <div className="pt-2 border-top d-flex flex-column gap-2">
                          <div className="fs-12 fw-bold" style={{ color: '#5b47fb' }}>
                            {qcBi(
                              lang,
                              `Enter Individual Width (inches) for the ${qcState.width.sampleCount} Selected Pieces:`,
                              `ऊपर चुने गए ${qcState.width.sampleCount} पीस की अलग-अलग विड्थ दर्ज करें:`
                            )}
                          </div>
                          <div className="border rounded-3 bg-white overflow-hidden">
                            {syncSampleRows(qcState.width.samples, qcState.width.sampleCount).map((row, idx) => (
                              <div
                                key={idx}
                                className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                              >
                                <div className="d-flex align-items-center gap-2 fw-bold text-dark">
                                  <span>
                                    #{idx + 1}: <span style={{ color: '#5b47fb' }}>{row.bale}</span> &bull; {row.piece}
                                  </span>
                                  <span className="badge bg-primary-subtle text-primary rounded-pill">
                                    Ordered: {expectedSpecs.width}&quot;
                                  </span>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                  <label className="fw-semibold text-secondary mb-0">Actual Width (&quot;):</label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    className="form-control form-control-sm rounded-3 bg-warning-subtle"
                                    style={{ width: '95px' }}
                                    placeholder={expectedSpecs.width}
                                    value={row.actual || ''}
                                    onChange={(e) => updateSampleRow('width', idx, { actual: e.target.value })}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                          <div>
                            <label className="form-label fs-12 fw-bold text-dark mb-1">
                              {qcBi(lang, 'Common Notes for Width Check (Optional)', 'विड्थ जाँच के लिए सामान्य नोट्स (वैकल्पिक)')}
                            </label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="Add any common width remarks here..."
                              value={qcState.width.commonNotes}
                              onChange={(e) => updateSection('width', { commonNotes: e.target.value })}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {renderSectionPhotoBox('width', 'Common Width Inspection Photos (Optional)')}
                </div>
              )}

              {/* STEP 3: FABRIC QUALITY (PART A: REED & PICK + PART B: WEAVING & DYEING) */}
              {currentStep === 3 && (
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <h5 className="fw-bold text-dark mb-0 fs-16">{t('step3Title')}</h5>
                      <p className="text-secondary fs-12 mb-0">
                        Part A checks Reed &amp; Pick construction, followed by Part B for unrolled Weaving &amp; Dyeing inspection.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateSection('quality', { useExpectedMode: !qcState.quality.useExpectedMode })}
                      className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                        qcState.quality.useExpectedMode ? 'text-white' : 'btn-outline-secondary'
                      }`}
                      style={qcState.quality.useExpectedMode ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                    >
                      {qcState.quality.useExpectedMode && expectedSpecs.reed && expectedSpecs.pick
                        ? `PO Reed & Pick: ${expectedSpecs.reed} × ${expectedSpecs.pick}`
                        : 'PO Reed & Pick: Not Specified in PO'}
                    </button>
                  </div>

                  {/* PART A: REED & PICK (3-QUESTION FLOW) */}
                  <div className="p-3 rounded-4 border bg-light d-flex flex-column gap-3" style={{ borderColor: '#c7d2fe' }}>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom">
                      <span className="fw-bold fs-14" style={{ color: '#312e81' }}>Part A: Reed &amp; Pick Check</span>
                      <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-3 py-1 fs-11">
                        Ordered: {qcState.quality.useExpectedMode && expectedSpecs.reed && expectedSpecs.pick ? `${expectedSpecs.reed} × ${expectedSpecs.pick}` : 'Not Specified'}
                      </span>
                    </div>

                    <div className="p-3 rounded-3 bg-white border">
                      <div className="fw-semibold fs-13 text-dark">Q1. Would you like to check Reed &amp; Pick?</div>
                      {renderYesNo(
                        qcState.quality.rpWantToCheck,
                        () => updateSection('quality', { rpWantToCheck: true }),
                        () => updateSection('quality', { rpWantToCheck: false })
                      )}
                    </div>

                    {qcState.quality.rpWantToCheck === false && (
                      <div className="p-3 rounded-3 bg-warning-subtle border border-warning border-opacity-50">
                        <label className="form-label fs-12 fw-bold text-warning-emphasis mb-1">Reed &amp; Pick check skipped. Optional remark:</label>
                        <input
                          type="text"
                          className="form-control form-control-sm rounded-3 bg-white"
                          placeholder="Optional reason..."
                          value={qcState.quality.rpSkipRemark}
                          onChange={(e) => updateSection('quality', { rpSkipRemark: e.target.value })}
                        />
                      </div>
                    )}

                    {qcState.quality.rpWantToCheck === true && (
                      <div className="p-3 rounded-3 bg-white border">
                        <div className="fw-semibold fs-13 text-dark">Q2. Have you checked Reed &amp; Pick of all pieces?</div>
                        {renderYesNo(
                          qcState.quality.rpCheckedAllPieces,
                          () => updateSection('quality', { rpCheckedAllPieces: true }),
                          () => updateSection('quality', { rpCheckedAllPieces: false })
                        )}
                      </div>
                    )}

                    {qcState.quality.rpWantToCheck === true && qcState.quality.rpCheckedAllPieces === true && (
                      <div className="p-3 rounded-3 bg-white border d-flex flex-column gap-3">
                        <div>
                          <div className="fw-semibold fs-13 text-dark">Q3. Is the Reed &amp; Pick of all thaans the same?</div>
                          {renderYesNo(
                            qcState.quality.rpAllSame,
                            () => updateSection('quality', { rpAllSame: true }),
                            () => updateSection('quality', { rpAllSame: false })
                          )}
                        </div>
                        {qcState.quality.rpAllSame === true && (
                          <div className="row g-3 pt-2 border-top">
                            <div className="col-6 col-md-3">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Actual Reed *</label>
                              <input
                                type="number"
                                className="form-control form-control-sm rounded-3"
                                placeholder="e.g. 92"
                                value={qcState.quality.actualReed}
                                onChange={(e) => updateSection('quality', { actualReed: e.target.value })}
                              />
                            </div>
                            <div className="col-6 col-md-3">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Actual Pick *</label>
                              <input
                                type="number"
                                className="form-control form-control-sm rounded-3"
                                placeholder="e.g. 88"
                                value={qcState.quality.actualPick}
                                onChange={(e) => updateSection('quality', { actualPick: e.target.value })}
                              />
                            </div>
                            <div className="col-12 col-md-6">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes (Optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm rounded-3"
                                placeholder="Optional note..."
                                value={qcState.quality.rpCommonNotes}
                                onChange={(e) => updateSection('quality', { rpCommonNotes: e.target.value })}
                              />
                            </div>
                          </div>
                        )}
                        {qcState.quality.rpAllSame === false && (
                          <div className="pt-2 border-top">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes for Reed &amp; Pick Variations (Optional)</label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="Describe Reed & Pick differences..."
                              value={qcState.quality.rpCommonNotes}
                              onChange={(e) => updateSection('quality', { rpCommonNotes: e.target.value })}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {qcState.quality.rpWantToCheck === true && qcState.quality.rpCheckedAllPieces === false && (
                      <div className="p-3 rounded-3 bg-white border d-flex flex-column gap-3">
                        <div className="row g-3">
                          <div className="col-12 col-md-4">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">How many pieces did you check for Reed &amp; Pick?</label>
                            <input
                              type="number"
                              min="1"
                              max={allPieces.length}
                              className="form-control form-control-sm rounded-3"
                              style={{ width: '140px' }}
                              placeholder="e.g. 1"
                              value={qcState.quality.rpSampleCount}
                              onChange={(e) =>
                                updateSampleCount('quality', e.target.value, { actualReed: '', actualPick: '' }, 'rpSampleCount', 'rpSamples')
                              }
                            />
                          </div>
                          <div className="col-12 col-md-8">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">Reason (Optional)</label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="e.g., Sampled across bales"
                              value={qcState.quality.rpNotAllReason}
                              onChange={(e) => updateSection('quality', { rpNotAllReason: e.target.value })}
                            />
                          </div>
                        </div>

                        {renderSampleSelectors('quality', { actualReed: '', actualPick: '' }, 'rpSampleCount', 'rpSamples')}

                        <div>
                          <div className="fw-semibold fs-13 text-dark">Q3. Is the Reed &amp; Pick of all checked thaans the same?</div>
                          {renderYesNo(
                            qcState.quality.rpAllSame,
                            () => updateSection('quality', { rpAllSame: true }),
                            () => updateSection('quality', { rpAllSame: false })
                          )}
                        </div>

                        {qcState.quality.rpAllSame === true && (
                          <div className="row g-3 pt-2 border-top">
                            <div className="col-6 col-md-3">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Uniform Reed *</label>
                              <input
                                type="number"
                                className="form-control form-control-sm rounded-3"
                                placeholder="e.g. 92"
                                value={qcState.quality.actualReed}
                                onChange={(e) => updateSection('quality', { actualReed: e.target.value })}
                              />
                            </div>
                            <div className="col-6 col-md-3">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Uniform Pick *</label>
                              <input
                                type="number"
                                className="form-control form-control-sm rounded-3"
                                placeholder="e.g. 88"
                                value={qcState.quality.actualPick}
                                onChange={(e) => updateSection('quality', { actualPick: e.target.value })}
                              />
                            </div>
                            <div className="col-12 col-md-6">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes (Optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm rounded-3"
                                placeholder="Optional note..."
                                value={qcState.quality.rpCommonNotes}
                                onChange={(e) => updateSection('quality', { rpCommonNotes: e.target.value })}
                              />
                            </div>
                          </div>
                        )}

                        {qcState.quality.rpAllSame === false && (
                          <div className="pt-2 border-top d-flex flex-column gap-2">
                            <div className="fs-12 fw-bold" style={{ color: '#5b47fb' }}>
                              Enter Individual Reed &amp; Pick for {qcState.quality.rpSampleCount || 0} Selected Pieces:
                            </div>
                            <div className="border rounded-3 bg-light overflow-hidden">
                              {syncSampleRows(qcState.quality.rpSamples, qcState.quality.rpSampleCount).map((row, idx) => (
                                <div
                                  key={idx}
                                  className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                                >
                                  <div className="fw-bold text-dark">
                                    #{idx + 1}: <span style={{ color: '#5b47fb' }}>{row.bale || '—'}</span> &bull; {row.piece || '—'}
                                  </div>
                                  <div className="d-flex align-items-center gap-2">
                                    <label className="fw-semibold mb-0">Reed:</label>
                                    <input
                                      type="number"
                                      className="form-control form-control-sm rounded-3"
                                      style={{ width: '76px' }}
                                      placeholder="e.g. 92"
                                      value={row.actualReed || ''}
                                      onChange={(e) => updateSampleRow('quality', idx, { actualReed: e.target.value }, 'rpSamples')}
                                    />
                                    <label className="fw-semibold mb-0">Pick:</label>
                                    <input
                                      type="number"
                                      className="form-control form-control-sm rounded-3"
                                      style={{ width: '76px' }}
                                      placeholder="e.g. 88"
                                      value={row.actualPick || ''}
                                      onChange={(e) => updateSampleRow('quality', idx, { actualPick: e.target.value }, 'rpSamples')}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div>
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes for Reed &amp; Pick (Optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm rounded-3"
                                placeholder="Optional note..."
                                value={qcState.quality.rpCommonNotes}
                                onChange={(e) => updateSection('quality', { rpCommonNotes: e.target.value })}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* PART B: WEAVING & DYEING INSPECTION (3-QUESTION FLOW) */}
                  <div className="p-3 rounded-4 border bg-light d-flex flex-column gap-3" style={{ borderColor: '#a7f3d0' }}>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom">
                      <span className="fw-bold fs-14 text-success">Part B: Weaving &amp; Dyeing Inspection</span>
                      <span className="badge bg-success-subtle text-success border border-success border-opacity-25 rounded-pill px-3 py-1 fs-11">
                        Expected: Clean / OK
                      </span>
                    </div>

                    <div className="p-3 rounded-3 bg-white border">
                      <div className="fw-semibold fs-13 text-dark">Q1. Would you like to unroll fabric and check Weaving / Dyeing mistakes?</div>
                      {renderYesNo(
                        qcState.quality.wvWantToCheck,
                        () => updateSection('quality', { wvWantToCheck: true }),
                        () => updateSection('quality', { wvWantToCheck: false })
                      )}
                    </div>

                    {qcState.quality.wvWantToCheck === false && (
                      <div className="p-3 rounded-3 bg-warning-subtle border border-warning border-opacity-50">
                        <label className="form-label fs-12 fw-bold text-warning-emphasis mb-1">Weaving / Dyeing check skipped. Optional remark:</label>
                        <input
                          type="text"
                          className="form-control form-control-sm rounded-3 bg-white"
                          placeholder="Optional reason..."
                          value={qcState.quality.wvSkipRemark}
                          onChange={(e) => updateSection('quality', { wvSkipRemark: e.target.value })}
                        />
                      </div>
                    )}

                    {qcState.quality.wvWantToCheck === true && (
                      <div className="p-3 rounded-3 bg-white border">
                        <div className="fw-semibold fs-13 text-dark">Q2. Have you checked Weaving / Dyeing of all pieces?</div>
                        {renderYesNo(
                          qcState.quality.wvCheckedAllPieces,
                          () => updateSection('quality', { wvCheckedAllPieces: true }),
                          () => updateSection('quality', { wvCheckedAllPieces: false })
                        )}
                      </div>
                    )}

                    {qcState.quality.wvWantToCheck === true && qcState.quality.wvCheckedAllPieces === true && (
                      <div className="p-3 rounded-3 bg-white border d-flex flex-column gap-3">
                        <div>
                          <div className="fw-semibold fs-13 text-dark">Q3. Is the Weaving / Dyeing quality of all thaans the same?</div>
                          {renderYesNo(
                            qcState.quality.wvAllSame,
                            () => updateSection('quality', { wvAllSame: true }),
                            () => updateSection('quality', { wvAllSame: false })
                          )}
                        </div>
                        {qcState.quality.wvAllSame === true && (
                          <div className="row g-3 pt-2 border-top">
                            <div className="col-12 col-md-5">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Weaving / Dyeing Status *</label>
                              <select
                                className="form-select form-select-sm rounded-3"
                                value={qcState.quality.weavingStatus}
                                onChange={(e) => updateSection('quality', { weavingStatus: e.target.value })}
                              >
                                <option value="OK">Clean / No Defect (OK)</option>
                                <option value="Weave Defect">Weaving Mistake / Slubs</option>
                                <option value="Dyeing Shade Diff">Dyeing Shade Variation</option>
                              </select>
                            </div>
                            <div className="col-12 col-md-7">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes (Optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm rounded-3"
                                placeholder="Optional note..."
                                value={qcState.quality.wvCommonNotes}
                                onChange={(e) => updateSection('quality', { wvCommonNotes: e.target.value })}
                              />
                            </div>
                          </div>
                        )}
                        {qcState.quality.wvAllSame === false && (
                          <div className="pt-2 border-top">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes for Weaving / Dyeing Variations (Optional)</label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="Describe weaving or dyeing differences..."
                              value={qcState.quality.wvCommonNotes}
                              onChange={(e) => updateSection('quality', { wvCommonNotes: e.target.value })}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {qcState.quality.wvWantToCheck === true && qcState.quality.wvCheckedAllPieces === false && (
                      <div className="p-3 rounded-3 bg-white border d-flex flex-column gap-3">
                        <div className="row g-3">
                          <div className="col-12 col-md-4">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">How many pieces did you check for Weaving / Dyeing?</label>
                            <input
                              type="number"
                              min="1"
                              max={allPieces.length}
                              className="form-control form-control-sm rounded-3"
                              style={{ width: '140px' }}
                              placeholder="e.g. 1"
                              value={qcState.quality.wvSampleCount}
                              onChange={(e) =>
                                updateSampleCount('quality', e.target.value, { weavingStatus: 'OK' }, 'wvSampleCount', 'wvSamples')
                              }
                            />
                          </div>
                          <div className="col-12 col-md-8">
                            <label className="form-label fs-12 fw-bold text-dark mb-1">Reason (Optional)</label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="e.g., Unrolled sample rolls"
                              value={qcState.quality.wvNotAllReason}
                              onChange={(e) => updateSection('quality', { wvNotAllReason: e.target.value })}
                            />
                          </div>
                        </div>

                        {renderSampleSelectors('quality', { weavingStatus: 'OK' }, 'wvSampleCount', 'wvSamples')}

                        <div>
                          <div className="fw-semibold fs-13 text-dark">Q3. Is the Weaving / Dyeing quality of all checked thaans the same?</div>
                          {renderYesNo(
                            qcState.quality.wvAllSame,
                            () => updateSection('quality', { wvAllSame: true }),
                            () => updateSection('quality', { wvAllSame: false })
                          )}
                        </div>

                        {qcState.quality.wvAllSame === true && (
                          <div className="row g-3 pt-2 border-top">
                            <div className="col-12 col-md-5">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Uniform Weaving / Dyeing Status *</label>
                              <select
                                className="form-select form-select-sm rounded-3"
                                value={qcState.quality.weavingStatus}
                                onChange={(e) => updateSection('quality', { weavingStatus: e.target.value })}
                              >
                                <option value="OK">Clean / No Defect (OK)</option>
                                <option value="Weave Defect">Weaving Mistake / Slubs</option>
                                <option value="Dyeing Shade Diff">Dyeing Shade Variation</option>
                              </select>
                            </div>
                            <div className="col-12 col-md-7">
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes (Optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm rounded-3"
                                placeholder="Optional note..."
                                value={qcState.quality.wvCommonNotes}
                                onChange={(e) => updateSection('quality', { wvCommonNotes: e.target.value })}
                              />
                            </div>
                          </div>
                        )}

                        {qcState.quality.wvAllSame === false && (
                          <div className="pt-2 border-top d-flex flex-column gap-2">
                            <div className="fs-12 fw-bold text-success">
                              Select Individual Weaving / Dyeing Status for {qcState.quality.wvSampleCount || 0} Selected Pieces:
                            </div>
                            <div className="border rounded-3 bg-light overflow-hidden">
                              {syncSampleRows(qcState.quality.wvSamples, qcState.quality.wvSampleCount).map((row, idx) => (
                                <div
                                  key={idx}
                                  className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                                >
                                  <div className="fw-bold text-dark">
                                    #{idx + 1}: <span className="text-success">{row.bale || '—'}</span> &bull; {row.piece || '—'}
                                  </div>
                                  <select
                                    className="form-select form-select-sm rounded-3"
                                    style={{ width: 'auto', minWidth: '200px' }}
                                    value={row.weavingStatus || 'OK'}
                                    onChange={(e) => updateSampleRow('quality', idx, { weavingStatus: e.target.value }, 'wvSamples')}
                                  >
                                    <option value="OK">Clean / No Defect (OK)</option>
                                    <option value="Weave Defect">Weaving Mistake / Slubs</option>
                                    <option value="Dyeing Shade Diff">Dyeing Shade Variation</option>
                                  </select>
                                </div>
                              ))}
                            </div>
                            <div>
                              <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes for Weaving / Dyeing (Optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm rounded-3"
                                placeholder="Optional note..."
                                value={qcState.quality.wvCommonNotes}
                                onChange={(e) => updateSection('quality', { wvCommonNotes: e.target.value })}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {renderSectionPhotoBox('quality', 'Common Fabric Quality / Swatch / Defect Photos (Optional)')}
                </div>
              )}

              {/* STEP 4: FABRIC METERING */}
              {currentStep === 4 && (
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <h5 className="fw-bold text-dark mb-0 fs-16">{t('step4Title')}</h5>
                      <p className="text-secondary fs-12 mb-0">
                        {qcBi(
                          lang,
                          `Verify actual thaan meterage against Vendor Challan (${allPieces.length} piece(s) = ${totalReceivedMeters.toLocaleString()}m).`,
                          `वेंडर चालान (${allPieces.length} पीस = ${totalReceivedMeters.toLocaleString()}m) के अनुसार थानों की मीटरिंग जाँचें।`
                        )}
                      </p>
                    </div>
                    <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-3 py-1.5 fs-11 fw-semibold">
                      Challan: {totalReceivedMeters.toLocaleString()}m Total
                    </span>
                  </div>

                  <div className="p-3 rounded-3 bg-light border">
                    <div className="fw-semibold fs-13 text-dark">
                      {qcBi(lang, 'Q1. Would you like to check Fabric Metering?', 'प्रश्न 1. क्या आप मीटरिंग चेक करना चाहेंगे?')}
                    </div>
                    {renderYesNo(
                      qcState.metering.wantToCheck,
                      () => updateSection('metering', { wantToCheck: true }),
                      () => updateSection('metering', { wantToCheck: false })
                    )}
                  </div>

                  {qcState.metering.wantToCheck === false && (
                    <div className="p-3 rounded-3 bg-warning-subtle border border-warning border-opacity-50">
                      <label className="form-label fs-12 fw-bold text-warning-emphasis mb-1">
                        {qcBi(lang, 'Metering section skipped. Optional remark:', 'मीटरिंग सेक्शन स्किप किया गया। वैकल्पिक रिमार्क:')}
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm rounded-3 bg-white"
                        placeholder="Optional remark..."
                        value={qcState.metering.skipRemark}
                        onChange={(e) => updateSection('metering', { skipRemark: e.target.value })}
                      />
                    </div>
                  )}

                  {qcState.metering.wantToCheck === true && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div>
                        <div className="fw-semibold fs-13 text-dark">
                          {qcBi(lang, 'Q2. Did you check metering of all pieces?', 'प्रश्न 2. क्या आपने सारे पीसेस की मीटरिंग की?')}
                        </div>
                        {renderYesNo(
                          qcState.metering.checkedAllPieces,
                          () => updateSection('metering', { checkedAllPieces: true }),
                          () => updateSection('metering', { checkedAllPieces: false })
                        )}
                      </div>

                      {qcState.metering.checkedAllPieces === false && (
                        <div className="pt-2 border-top d-flex flex-column gap-3">
                          <div>
                            <label className="form-label fs-12 fw-bold text-dark mb-1">
                              {qcBi(lang, 'How many pieces did you meter-check?', 'आपने कितने पीस की मीटरिंग चेक की?')}
                            </label>
                            <input
                              type="number"
                              min="1"
                              max={allPieces.length}
                              className="form-control form-control-sm rounded-3"
                              style={{ width: '140px' }}
                              value={qcState.metering.sampleCount}
                              onChange={(e) =>
                                updateSampleCount('metering', e.target.value, {
                                  actualMeters: String(ctx.avgMetersPerPiece || 100)
                                })
                              }
                            />
                          </div>
                          {renderSampleSelectors('metering', { actualMeters: String(ctx.avgMetersPerPiece || 100) })}
                        </div>
                      )}

                      {qcState.metering.checkedAllPieces !== null && (
                        <div className="pt-2 border-top">
                          <div className="fw-semibold fs-13 text-dark">
                            {qcBi(
                              lang,
                              'Q3. Does the metering of all pieces match the Vendor Challan?',
                              'प्रश्न 3. क्या सारे पीसेस की मीटरिंग चालान से मैच करती है?'
                            )}
                          </div>
                          {renderYesNo(
                            qcState.metering.matchesChallan,
                            () => updateSection('metering', { matchesChallan: true }),
                            () => updateSection('metering', { matchesChallan: false })
                          )}

                          {qcState.metering.matchesChallan === false && qcState.metering.checkedAllPieces === false && (
                            <div className="mt-3 p-3 rounded-3 bg-danger-subtle bg-opacity-50 border border-danger border-opacity-25 d-flex flex-column gap-2">
                              <div className="fs-12 fw-bold text-danger">
                                {qcBi(
                                  lang,
                                  `Enter Actual Received Meters for the ${qcState.metering.sampleCount} Selected Pieces:`,
                                  `चुने गए ${qcState.metering.sampleCount} पीस के लिए प्राप्त वास्तविक मीटर दर्ज करें:`
                                )}
                              </div>
                              <div className="border rounded-3 bg-white overflow-hidden">
                                {syncSampleRows(qcState.metering.samples, qcState.metering.sampleCount).map((row, idx) => {
                                  const pc = allPieces.find((p) => p.baleLabel === row.bale && p.pieceLabel === row.piece);
                                  const expM = pc ? pc.meters : ctx.avgMetersPerPiece;
                                  return (
                                    <div
                                      key={idx}
                                      className="px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12"
                                    >
                                      <div className="fw-bold text-dark">
                                        #{idx + 1}: <span className="text-danger">{row.bale}</span> &bull; {row.piece}{' '}
                                        <span className="badge bg-light text-secondary border ms-2">Expected: {expM}m</span>
                                      </div>
                                      <div className="d-flex align-items-center gap-2">
                                        <label className="fw-semibold text-danger mb-0">Received (m):</label>
                                        <input
                                          type="number"
                                          step="0.5"
                                          className="form-control form-control-sm rounded-3"
                                          style={{ width: '95px' }}
                                          value={row.actualMeters ?? String(expM)}
                                          onChange={(e) => updateSampleRow('metering', idx, { actualMeters: e.target.value })}
                                        />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              <div>
                                <label className="form-label fs-12 fw-bold text-danger mb-1">
                                  {qcBi(lang, 'Common Notes for Fabric Metering (Optional)', 'फैब्रिक मीटरिंग के लिए सामान्य नोट्स (वैकल्पिक)')}
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm rounded-3"
                                  placeholder="Add any common metering remarks..."
                                  value={qcState.metering.commonNotes}
                                  onChange={(e) => updateSection('metering', { commonNotes: e.target.value })}
                                />
                              </div>
                            </div>
                          )}

                          {qcState.metering.matchesChallan === false && qcState.metering.checkedAllPieces === true && (
                            <div className="mt-3 p-3 rounded-3 bg-danger-subtle bg-opacity-50 border border-danger border-opacity-25 d-flex flex-column gap-2">
                              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <span className="fs-12 fw-bold text-danger">
                                  {qcBi(
                                    lang,
                                    'Select Non-Matching Bales & Pieces and Enter Actual Received Meters:',
                                    'जिन पीस की मीटरिंग कम/ज्यादा है उन्हें चुनें और वास्तविक मीटर दर्ज करें:'
                                  )}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm rounded-3 fs-11 fw-semibold"
                                  onClick={() =>
                                    updateSection('metering', {
                                      mismatchRows: [
                                        ...qcState.metering.mismatchRows,
                                        {
                                          bale: balesManifest[0]?.baleLabel || 'Bale 1',
                                          piece: balesManifest[0]?.pieces[0]?.pieceLabel || 'Piece 1',
                                          actualMeters: String(allPieces[0]?.meters || 100)
                                        }
                                      ]
                                    })
                                  }
                                >
                                  + Add Piece
                                </button>
                              </div>

                              {qcState.metering.mismatchRows.map((mr, idx) => {
                                const baleObj = balesManifest.find((b) => b.baleLabel === mr.bale) || balesManifest[0];
                                const pc = allPieces.find((p) => p.baleLabel === mr.bale && p.pieceLabel === mr.piece);
                                const expM = pc ? pc.meters : ctx.avgMetersPerPiece;
                                return (
                                  <div
                                    key={idx}
                                    className="p-2 bg-white border rounded-3 d-flex flex-wrap align-items-center gap-2 fs-12"
                                  >
                                    <select
                                      className="form-select form-select-sm rounded-3"
                                      style={{ width: 'auto', minWidth: '130px', paddingRight: '2.2rem' }}
                                      value={mr.bale}
                                      onChange={(e) => {
                                        const nb = balesManifest.find((b) => b.baleLabel === e.target.value);
                                        const nextRows = [...qcState.metering.mismatchRows];
                                        nextRows[idx] = { ...mr, bale: e.target.value, piece: nb?.pieces[0]?.pieceLabel || 'Piece 1' };
                                        updateSection('metering', { mismatchRows: nextRows });
                                      }}
                                    >
                                      {balesManifest.map((b) => (
                                        <option key={b.baleLabel} value={b.baleLabel}>
                                          {b.baleLabel}
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      className="form-select form-select-sm rounded-3"
                                      style={{ width: 'auto', minWidth: '130px', paddingRight: '2.2rem' }}
                                      value={mr.piece}
                                      onChange={(e) => {
                                        const nextRows = [...qcState.metering.mismatchRows];
                                        nextRows[idx] = { ...mr, piece: e.target.value };
                                        updateSection('metering', { mismatchRows: nextRows });
                                      }}
                                    >
                                      {(baleObj?.pieces || []).map((p) => (
                                        <option key={p.uid} value={p.pieceLabel}>
                                          {p.pieceLabel}
                                        </option>
                                      ))}
                                    </select>
                                    <span className="badge bg-light text-secondary border px-2 py-1">Expected: {expM}m</span>
                                    <div className="d-flex align-items-center gap-1.5">
                                      <label className="fw-semibold text-secondary mb-0 fs-12">Actual (m):</label>
                                      <input
                                        type="number"
                                        step="0.5"
                                        placeholder={String(expM || 0)}
                                        className="form-control form-control-sm rounded-3"
                                        style={{ width: '105px' }}
                                        value={mr.actualMeters}
                                        onChange={(e) => {
                                          const nextRows = [...qcState.metering.mismatchRows];
                                          nextRows[idx] = { ...mr, actualMeters: e.target.value };
                                          updateSection('metering', { mismatchRows: nextRows });
                                        }}
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      className="btn btn-link btn-sm text-danger fw-bold text-decoration-none p-0 ms-auto"
                                      onClick={() =>
                                        updateSection('metering', {
                                          mismatchRows: qcState.metering.mismatchRows.filter((_, i) => i !== idx)
                                        })
                                      }
                                    >
                                      Remove
                                    </button>
                                  </div>
                                );
                              })}

                              <div>
                                <label className="form-label fs-12 fw-bold text-danger mb-1">
                                  {qcBi(lang, 'Common Notes for Fabric Metering (Optional)', 'फैब्रिक मीटरिंग के लिए सामान्य नोट्स (वैकल्पिक)')}
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm rounded-3"
                                  placeholder="Add any common metering remarks..."
                                  value={qcState.metering.commonNotes}
                                  onChange={(e) => updateSection('metering', { commonNotes: e.target.value })}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {renderSectionPhotoBox('metering', 'Common Metering / Challan Photos (Optional)')}
                </div>
              )}

              {/* STEP 5: NUMBER OF JOINTS (BOTH Q2=YES AND Q2=NO TAKE JOINTS DIRECTLY, MANUAL CUTS) */}
              {currentStep === 5 && (
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <h5 className="fw-bold text-dark mb-0 fs-16">{t('step5Title')}</h5>
                      <p className="text-secondary fs-12 mb-0">
                        Enter number of joints and manual split cut lengths (no auto-calculation; if sum differs from GRN piece length, variance auto-reflects in Metering &amp; Joints).
                      </p>
                    </div>
                    <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-3 py-1.5 fs-11 fw-semibold">
                      Manual Split Entry
                    </span>
                  </div>

                  <div className="p-3 rounded-3 bg-light border">
                    <div className="fw-semibold fs-13 text-dark">
                      Q1. Would you like to enter Fabric Joints details?
                    </div>
                    {renderYesNo(
                      qcState.joints.wantToEnter,
                      () => updateSection('joints', { wantToEnter: true }),
                      () => updateSection('joints', { wantToEnter: false })
                    )}
                  </div>

                  {qcState.joints.wantToEnter === false && (
                    <div className="p-3 rounded-3 bg-warning-subtle border border-warning border-opacity-50">
                      <label className="form-label fs-12 fw-bold text-warning-emphasis mb-1">
                        Joints step skipped. Optional remark:
                      </label>
                      <input
                        type="text"
                        className="form-control form-control-sm rounded-3 bg-white"
                        placeholder="Optional remark..."
                        value={qcState.joints.skipRemark}
                        onChange={(e) => updateSection('joints', { skipRemark: e.target.value })}
                      />
                    </div>
                  )}

                  {qcState.joints.wantToEnter === true && (
                    <div className="p-3 rounded-3 bg-light border">
                      <div className="fw-semibold fs-13 text-dark">
                        Q2. Have you checked joints for all pieces?
                      </div>
                      {renderYesNo(
                        qcState.joints.checkedAllPieces,
                        () => updateSection('joints', { checkedAllPieces: true }),
                        () => updateSection('joints', { checkedAllPieces: false })
                      )}
                    </div>
                  )}

                  {qcState.joints.wantToEnter === true && qcState.joints.checkedAllPieces === true && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div className="fs-12 fw-bold" style={{ color: '#5b47fb' }}>
                        Enter Joints &amp; Manual Cut Lengths Directly for All {allPieces.length} Pieces:
                      </div>
                      <div className="d-flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateSection('joints', { filterBale: 'ALL' })}
                          className={`btn btn-xs rounded-pill px-3 py-1 fs-11 fw-semibold ${
                            qcState.joints.filterBale === 'ALL' ? 'text-white' : 'btn-outline-secondary'
                          }`}
                          style={qcState.joints.filterBale === 'ALL' ? { backgroundColor: '#5b47fb' } : undefined}
                        >
                          All Bales ({allPieces.length})
                        </button>
                        {balesManifest.map((b) => (
                          <button
                            key={b.baleLabel}
                            type="button"
                            onClick={() => updateSection('joints', { filterBale: b.baleLabel })}
                            className={`btn btn-xs rounded-pill px-3 py-1 fs-11 fw-semibold ${
                              qcState.joints.filterBale === b.baleLabel ? 'text-white' : 'btn-outline-secondary'
                            }`}
                            style={qcState.joints.filterBale === b.baleLabel ? { backgroundColor: '#5b47fb' } : undefined}
                          >
                            {b.baleLabel}
                          </button>
                        ))}
                      </div>

                      <div className="table-responsive border rounded-3 bg-white">
                        <table className="table table-sm align-middle mb-0 fs-12">
                          <thead className="table-light">
                            <tr>
                              <th>Bale</th>
                              <th>Piece</th>
                              <th>GRN Qty</th>
                              <th>Joints</th>
                              <th>Manual Split Cut Lengths</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(qcState.joints.filterBale === 'ALL'
                              ? allPieces
                              : allPieces.filter((p) => p.baleLabel === qcState.joints.filterBale)
                            ).map((p) => {
                              const pState = qcState.joints.pieces[p.uid] || { jointsCount: 0, cuts: [p.meters] };
                              const stats = getJointPieceCutStats(pState, p.meters);
                              return (
                                <tr key={p.uid} className={stats.hasJoint ? 'table-warning' : ''}>
                                  <td className="fw-semibold">{p.baleLabel}</td>
                                  <td className="fw-bold" style={{ color: '#5b47fb' }}>{p.pieceLabel}</td>
                                  <td>{p.meters} m</td>
                                  <td>
                                    <input
                                      type="number"
                                      min="0"
                                      max="5"
                                      className="form-control form-control-sm rounded-2"
                                      style={{ width: '65px' }}
                                      value={pState.jointsCount}
                                      onChange={(e) => updatePieceJointCount(p.uid, e.target.value, p.meters)}
                                    />
                                  </td>
                                  <td>
                                    {!stats.hasJoint ? (
                                      <span className="text-secondary">0 joints ({p.meters}m continuous)</span>
                                    ) : (
                                      <div className="d-flex flex-wrap align-items-center gap-1">
                                        {pState.cuts.map((cutVal, cIdx) => (
                                          <React.Fragment key={cIdx}>
                                            {cIdx > 0 && <span>+</span>}
                                            <span className="d-inline-flex align-items-center gap-1 px-2 py-0.5 rounded-2 border bg-white border-warning">
                                              <small className="text-secondary">P{cIdx + 1}:</small>
                                              <input
                                                type="number"
                                                step="0.5"
                                                placeholder="m"
                                                value={cutVal}
                                                onChange={(e) => updatePieceJointCut(p.uid, cIdx, e.target.value, p.meters)}
                                                className="border-0 bg-transparent fw-bold fs-12 p-0"
                                                style={{ width: '48px', outline: 'none' }}
                                              />
                                              m
                                            </span>
                                          </React.Fragment>
                                        ))}
                                        <span className={`fw-bold ms-1 ${stats.diff === 0 ? 'text-success' : 'text-danger'}`}>
                                          = {stats.sum}m{' '}
                                          {stats.diff > 0 ? `(Short ${stats.diff}m)` : stats.diff < 0 ? `(Excess ${Math.abs(stats.diff)}m)` : '✓'}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div>
                        <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes for Joints Check (Optional)</label>
                        <input
                          type="text"
                          className="form-control form-control-sm rounded-3"
                          placeholder="Add any common joints remarks..."
                          value={qcState.joints.commonNotes}
                          onChange={(e) => updateSection('joints', { commonNotes: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {qcState.joints.wantToEnter === true && qcState.joints.checkedAllPieces === false && (
                    <div className="p-3 rounded-3 bg-light border d-flex flex-column gap-3">
                      <div className="row g-3">
                        <div className="col-12 col-md-4">
                          <label className="form-label fs-12 fw-bold text-dark mb-1">How many pieces did you check for joints?</label>
                          <input
                            type="number"
                            min="1"
                            max={allPieces.length}
                            className="form-control form-control-sm rounded-3"
                            style={{ width: '140px' }}
                            placeholder="e.g. 1"
                            value={qcState.joints.sampleCount}
                            onChange={(e) => updateSampleCount('joints', e.target.value)}
                          />
                        </div>
                        <div className="col-12 col-md-8">
                          <label className="form-label fs-12 fw-bold text-dark mb-1">Reason (Optional)</label>
                          <input
                            type="text"
                            className="form-control form-control-sm rounded-3"
                            placeholder="e.g., Inspected opened rolls"
                            value={qcState.joints.notAllReason}
                            onChange={(e) => updateSection('joints', { notAllReason: e.target.value })}
                          />
                        </div>
                      </div>

                      {renderSampleSelectors('joints')}

                      {syncSampleRows(qcState.joints.samples, qcState.joints.sampleCount).length > 0 && (
                        <div className="pt-2 border-top d-flex flex-column gap-2">
                          <div className="fs-12 fw-bold" style={{ color: '#5b47fb' }}>
                            Enter Joints &amp; Manual Split Lengths for {qcState.joints.sampleCount} Selected Pieces:
                          </div>
                          <div className="border rounded-3 bg-white overflow-hidden">
                            {syncSampleRows(qcState.joints.samples, qcState.joints.sampleCount).map((row, idx) => {
                              const pc = allPieces.find((p) => p.baleLabel === row.bale && p.pieceLabel === row.piece);
                              const uid = pc ? pc.uid : `S-${idx}`;
                              const pieceM = pc ? pc.meters : ctx.avgMetersPerPiece;
                              const pState = qcState.joints.pieces[uid] || { jointsCount: 0, cuts: [pieceM] };
                              const stats = getJointPieceCutStats(pState, pieceM);
                              return (
                                <div
                                  key={idx}
                                  className={`px-3 py-2 border-top d-flex flex-wrap align-items-center justify-content-between gap-2 fs-12 ${
                                    stats.hasJoint ? 'bg-warning-subtle bg-opacity-50' : ''
                                  }`}
                                >
                                  <div className="fw-bold text-dark">
                                    #{idx + 1}: <span style={{ color: '#5b47fb' }}>{row.bale || '—'}</span> &bull; {row.piece || '—'} ({pieceM}m)
                                  </div>
                                  <div className="d-flex flex-wrap align-items-center gap-2">
                                    <label className="fw-semibold mb-0">Joints:</label>
                                    <input
                                      type="number"
                                      min="0"
                                      max="5"
                                      disabled={!pc}
                                      className="form-control form-control-sm rounded-2"
                                      style={{ width: '65px' }}
                                      value={pState.jointsCount}
                                      onChange={(e) => updatePieceJointCount(uid, e.target.value, pieceM)}
                                    />
                                    {stats.hasJoint ? (
                                      <div className="d-flex flex-wrap align-items-center gap-1">
                                        {pState.cuts.map((cutVal, cIdx) => (
                                          <React.Fragment key={cIdx}>
                                            {cIdx > 0 && <span>+</span>}
                                            <span className="d-inline-flex align-items-center gap-1 px-2 py-0.5 rounded-2 border bg-white border-warning">
                                              <small className="text-secondary">P{cIdx + 1}:</small>
                                              <input
                                                type="number"
                                                step="0.5"
                                                placeholder="m"
                                                value={cutVal}
                                                onChange={(e) => updatePieceJointCut(uid, cIdx, e.target.value, pieceM)}
                                                className="border-0 bg-transparent fw-bold fs-12 p-0"
                                                style={{ width: '48px', outline: 'none' }}
                                              />
                                              m
                                            </span>
                                          </React.Fragment>
                                        ))}
                                        <span className={`fw-bold ms-1 ${stats.diff === 0 ? 'text-success' : 'text-danger'}`}>
                                          = {stats.sum}m{' '}
                                          {stats.diff > 0 ? `(Short ${stats.diff}m)` : stats.diff < 0 ? `(Excess ${Math.abs(stats.diff)}m)` : '✓'}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-secondary">0 joints ({pieceM}m)</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <div>
                            <label className="form-label fs-12 fw-bold text-dark mb-1">Common Notes for Joints Check (Optional)</label>
                            <input
                              type="text"
                              className="form-control form-control-sm rounded-3"
                              placeholder="Add any common joints remarks..."
                              value={qcState.joints.commonNotes}
                              onChange={(e) => updateSection('joints', { commonNotes: e.target.value })}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {renderSectionPhotoBox('joints', 'Common Fabric Joints Photos (Optional)')}
                </div>
              )}

              {/* Bottom Step Navigation */}
              <div className="pt-3 border-top d-flex flex-wrap align-items-center justify-content-between gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentStep((s) => Math.max(1, s - 1))}
                  className="btn btn-outline-secondary btn-sm rounded-3 px-3 py-2 fs-12 fw-semibold d-inline-flex align-items-center gap-1"
                  style={{ visibility: currentStep === 1 ? 'hidden' : 'visible' }}
                >
                  <i className="ti ti-arrow-left"></i>
                  <span>{t('btnPrev')}</span>
                </button>

                <div className="d-flex flex-wrap gap-2">
                  {currentStep < 5 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentStep((s) => Math.min(5, s + 1))}
                      className="btn btn-sm text-white rounded-3 px-4 py-2 fs-12 fw-semibold d-inline-flex align-items-center gap-1 shadow-xs"
                      style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
                    >
                      <span>{t('btnNext')}</span>
                      <i className="ti ti-arrow-right"></i>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSubmitToAdmin}
                      className="btn btn-success btn-sm rounded-3 px-4 py-2 fs-12 fw-semibold d-inline-flex align-items-center gap-1 shadow-xs"
                    >
                      <i className="ti ti-check"></i>
                      <span>{t('btnSendAdmin')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* BALE & THAAN PACKING LIST MODAL */}
      {showManifestModal && (
        <div
          className="modal show d-block"
          style={{ backgroundColor: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(3px)', zIndex: 1060 }}
          onClick={() => setShowManifestModal(false)}
        >
          <div className="modal-dialog modal-dialog-centered modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
              <div className="modal-header border-bottom px-4 py-3 bg-light">
                <div>
                  <h6 className="modal-title fw-bold text-dark mb-0 fs-15">
                    {grnId} &bull; Bale &amp; Thaan Packing List
                  </h6>
                  <span className="text-secondary fs-12">
                    {balesManifest.length} Bale(s) &bull; {allPieces.length} Piece(s) ({totalReceivedMeters.toLocaleString()} Meters)
                  </span>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowManifestModal(false)}></button>
              </div>
              <div className="modal-body p-4" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                <div className="row g-3">
                  {balesManifest.map((b) => (
                    <div key={b.baleLabel} className="col-12 col-md-6 col-lg-4">
                      <div className="border rounded-3 p-3 bg-light h-100">
                        <div className="fw-bold text-dark fs-13 mb-2 pb-1 border-bottom d-flex justify-content-between">
                          <span>{b.baleLabel}</span>
                          <span className="text-secondary fs-11">{b.pieces.length} piece(s)</span>
                        </div>
                        <div className="d-flex flex-column gap-1 fs-12">
                          {b.pieces.map((p) => (
                            <div key={p.uid} className="d-flex justify-content-between text-dark">
                              <span>{p.pieceLabel}</span>
                              <strong style={{ color: '#5b47fb' }}>{p.meters} m</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS MODAL AFTER ADMIN APPROVAL */}
      {successModalData && (
        <div
          className="modal show d-block"
          style={{ backgroundColor: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)', zIndex: 1065 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content rounded-4 border-0 shadow-lg p-4 text-center">
              <div className="mx-auto mb-3 rounded-circle bg-success-subtle text-success d-flex align-items-center justify-content-center" style={{ width: '56px', height: '56px' }}>
                <i className="ti ti-check fs-28"></i>
              </div>
              <h5 className="fw-bold text-dark mb-1">Lot Approved &amp; Added to Stock Pool!</h5>
              <p className="text-secondary fs-13 mb-4">
                <strong>{successModalData.goodQty.toLocaleString()}m</strong> from <strong>{successModalData.grnId}</strong> has been added to the Warehouse Stock Pool.
                {successModalData.heldBackQty > 0 && ` (${successModalData.heldBackQty}m variance recorded).`}
              </p>
              <div className="d-flex justify-content-center gap-2">
                {onNavigateToStockPool && (
                  <button
                    type="button"
                    className="btn btn-sm text-white rounded-3 px-4 py-2 fw-semibold"
                    style={{ backgroundColor: '#5b47fb' }}
                    onClick={() => {
                      setSuccessModalData(null);
                      onNavigateToStockPool(null);
                    }}
                  >
                    Go to Stock Pool
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm rounded-3 px-4 py-2 fw-semibold"
                  onClick={() => {
                    setSuccessModalData(null);
                    if (onBack) onBack();
                  }}
                >
                  Back to Quality Checks
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REAL CAMERA CAPTURE MODAL */}
      {isCameraActive && (
        <div
          className="modal show d-block"
          style={{ backgroundColor: 'rgba(15,23,42,0.75)', backdropFilter: 'blur(4px)', zIndex: 1070 }}
        >
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
              <div className="modal-header border-bottom px-4 py-3 bg-light">
                <h6 className="modal-title fw-bold text-dark mb-0">
                  <i className="ti ti-camera me-2"></i>Capture Inspection Photo
                </h6>
                <button type="button" className="btn-close" onClick={handleCloseCamera}></button>
              </div>
              <div className="modal-body p-4 text-center bg-dark">
                {cameraError ? (
                  <div className="alert alert-danger mb-0">{cameraError}</div>
                ) : (
                  <video ref={videoRef} autoPlay playsInline muted className="w-100 rounded-3" style={{ maxHeight: '400px', objectFit: 'contain' }} />
                )}
              </div>
              <div className="modal-footer border-top px-4 py-3 bg-light d-flex justify-content-between">
                <button type="button" className="btn btn-outline-secondary btn-sm rounded-3" onClick={handleCloseCamera}>
                  Cancel
                </button>
                {!cameraError && (
                  <button
                    type="button"
                    className="btn btn-sm text-white rounded-3 px-4 fw-semibold"
                    style={{ backgroundColor: '#5b47fb' }}
                    onClick={handleCapturePhoto}
                  >
                    <i className="ti ti-camera me-1"></i> Capture Photo
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL PHOTO ZOOM / LIGHTBOX MODAL */}
      {zoomedPhoto && (
        <div
          className="modal show d-block"
          style={{ backgroundColor: 'rgba(15,23,42,0.88)', backdropFilter: 'blur(5px)', zIndex: 1075 }}
          onClick={() => setZoomedPhoto(null)}
        >
          <div className="modal-dialog modal-dialog-centered modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content rounded-4 border-0 overflow-hidden bg-dark text-white" style={{ height: '85vh' }}>
              <div className="modal-header border-bottom border-secondary border-opacity-25 px-4 py-2.5 d-flex justify-content-between">
                <h6 className="modal-title fw-bold text-white fs-14 mb-0">{zoomedPhoto.name || 'Inspection Photo'}</h6>
                <div className="d-flex align-items-center gap-2">
                  <button type="button" className="btn btn-outline-light btn-sm" onClick={() => setZoomScale((s) => Math.max(s - 0.25, 0.5))}>
                    <i className="ti ti-zoom-out"></i>
                  </button>
                  <span className="fs-12 font-monospace">{Math.round(zoomScale * 100)}%</span>
                  <button type="button" className="btn btn-outline-light btn-sm" onClick={() => setZoomScale((s) => Math.min(s + 0.25, 4))}>
                    <i className="ti ti-zoom-in"></i>
                  </button>
                  <button type="button" className="btn btn-outline-light btn-sm" onClick={() => setRotation((r) => (r + 90) % 360)}>
                    <i className="ti ti-rotate"></i>
                  </button>
                  <button type="button" className="btn-close btn-close-white ms-2" onClick={() => setZoomedPhoto(null)}></button>
                </div>
              </div>
              <div className="modal-body p-0 d-flex align-items-center justify-content-center overflow-auto bg-black">
                <img
                  src={zoomedPhoto.url}
                  alt={zoomedPhoto.name}
                  style={{
                    maxHeight: '72vh',
                    maxWidth: '85vw',
                    objectFit: 'contain',
                    transform: `scale(${zoomScale}) rotate(${rotation}deg)`,
                    transition: 'transform 0.15s ease-out'
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INLINE TOAST NOTIFICATION */}
      {toastNotification && (
        <div className="position-fixed top-0 end-0 p-3" style={{ zIndex: 9999 }}>
          <div
            className={`toast show border-0 rounded-3 shadow-lg px-3 py-2.5 d-flex align-items-center gap-2 text-white ${
              toastNotification.type === 'danger'
                ? 'bg-danger'
                : toastNotification.type === 'warning'
                ? 'bg-warning text-dark'
                : 'bg-dark'
            }`}
          >
            <i className={`ti ${toastNotification.type === 'warning' ? 'ti-alert-triangle' : 'ti-circle-check'} fs-16`}></i>
            <span className="fs-13 fw-medium flex-grow-1">{toastNotification.message}</span>
            <button type="button" className="btn-close btn-close-white ms-2" onClick={() => setToastNotification(null)}></button>
          </div>
        </div>
      )}
    </div>
  );
}
