import React from 'react';
import { QC_I18N, qcBi, buildDynamicRejectUnits } from './qcHelpers';

/**
 * Admin Approval Dashboard for the 5-step Fabric QC Report.
 * Includes Width Master / Cross-linking options and 4 Multi-Piece Rejection Buckets.
 */
export default function QCAdminApprovalView({
  qcState,
  adminState,
  setAdminState,
  ctx,
  balesManifest = [],
  summaries,
  lang = 'en',
  isBaleCompletenessOk = true,
  onBackToChecker,
  onAddWidthMaster,
  onApproveLot,
  onRejectLot,
  onZoomPhoto
}) {
  const t = (key) => (QC_I18N[lang] && QC_I18N[lang][key]) || QC_I18N.en[key] || key;
  const { fSum, wSum, qSum, mSum, jSum } = summaries;

  const totalPcs = ctx.totalPiecesCount || 1;
  const expFold = Number(ctx.expectedFold) || 100;
  const expWidth = Number(ctx.expectedWidth) || 44;
  const hasExpectedRP = Boolean(ctx.expectedReed && ctx.expectedPick);
  const expReed = hasExpectedRP ? Number(ctx.expectedReed) : null;
  const expPick = hasExpectedRP ? Number(ctx.expectedPick) : null;
  const totalReceivedMeters = Number(ctx.totalReceivedMeters) || 0;

  const uncheckedFoldingRemaining = Math.max(0, totalPcs - fSum.checkedCount);
  const availableFoldingChoices = [...new Set([expFold, ...fSum.observedFoldings])].sort((a, b) => a - b);

  const uncheckedWidthRemaining = Math.max(0, totalPcs - wSum.checkedCount);
  const availableWidthChoices = [
    ...new Set([expWidth, ...wSum.observedWidths, ...(adminState.widthMastersAdded || []).map(Number)])
  ].sort((a, b) => a - b);

  const netAcceptedMeters = Math.max(0, Math.round((totalReceivedMeters - mSum.totalShortage) * 100) / 100);
  const finalThaanCount = totalPcs + jSum.totalSplitsAdded;

  const dynamicUnits = buildDynamicRejectUnits(ctx.allPieces || [], qcState.joints);

  const updateAdmin = (patch) => {
    setAdminState((prev) => ({ ...prev, ...patch }));
  };

  const renderAdminPhotoStrip = (sectionKey) => {
    const photos = qcState[sectionKey]?.photos || [];
    if (!photos.length) return null;
    return (
      <div className="p-2.5 px-3 rounded-3 bg-light border">
        <div className="fs-11 fw-bold text-secondary mb-2 d-flex align-items-center gap-1">
          <i className="ti ti-camera fs-14" style={{ color: '#5b47fb' }}></i>
          <span>Checker Attached Photos ({photos.length}) &mdash; Click any photo to view full size:</span>
        </div>
        <div className="d-flex flex-wrap gap-2">
          {photos.map((ph, idx) => (
            <div
              key={idx}
              className="border rounded-2 p-1 bg-white shadow-xs"
              style={{ width: '74px', cursor: 'pointer' }}
              onClick={() => onZoomPhoto && onZoomPhoto(ph)}
              title={ph.name}
            >
              <img src={ph.url} alt={ph.name} className="w-100 rounded-1" style={{ height: '54px', objectFit: 'cover' }} />
            </div>
          ))}
        </div>
      </div>
    );
  };

  const buckets = adminState.rejectBuckets || {
    return_vendor: { enabled: false, mode: 'part', items: [{ bale: '', pieceKey: '', customMeters: '' }] },
    add_stock: { enabled: false, mode: 'part', items: [{ bale: '', pieceKey: '', customMeters: '' }] },
    special_purpose: { enabled: false, mode: 'part', specialNote: '', items: [{ bale: '', pieceKey: '', customMeters: '' }] },
    rejected_pool: { enabled: false, mode: 'part', items: [{ bale: '', pieceKey: '', customMeters: '' }] }
  };

  const updateBucket = (key, updater) => {
    setAdminState((prev) => {
      const cur = prev.rejectBuckets || buckets;
      const nextBucket = typeof updater === 'function' ? updater(cur[key]) : { ...cur[key], ...updater };
      return {
        ...prev,
        rejectActionConfirmed: false,
        rejectBuckets: { ...cur, [key]: nextBucket }
      };
    });
  };

  const optionDefs = [
    {
      key: 'return_vendor',
      title: qcBi(lang, '1. Return to Vendor', '1. वेंडर को वापस भेजें'),
      sub: qcBi(lang, 'Generate Debit Note & Return Gate Pass', 'डेबिट नोट और रिटर्न गेट पास बनाएं')
    },
    {
      key: 'add_stock',
      title: qcBi(lang, '2. Add Good Pieces to Stock Pool', '2. सही पीस स्टॉक पूल में जोड़ें'),
      sub: qcBi(lang, 'Inward usable rolls / split cuts directly into Warehouse Stock', 'सही थान / कट पीस सीधे स्टॉक पूल में लें')
    },
    {
      key: 'special_purpose',
      title: qcBi(lang, '3. Special Purpose / Seconds / Jobber', '3. विशेष उपयोग / सेकंड्स / जॉबर'),
      sub: qcBi(lang, 'Tag for restricted use (lining, pockets, sampling, discounted sale)', 'अस्तर, पॉकेट, सैंपलिंग या कम रेट पर बिक्री के लिए टैग करें')
    },
    {
      key: 'rejected_pool',
      title: qcBi(lang, '4. Move to Rejected Stock Pool', '4. रिजेक्टेड स्टॉक पूल में भेजें'),
      sub: qcBi(lang, 'Quarantine damaged / unusable fabric in Rejected Pool', 'खराब कपड़ा रिजेक्टेड पूल में अलग रखें')
    }
  ];

  // Compute allocated totals across enabled buckets
  let allocatedTotalMeters = 0;
  let allocatedTotalPieces = 0;
  optionDefs.forEach((def) => {
    const b = buckets[def.key];
    if (!b || !b.enabled) return;
    if (b.mode === 'full') {
      allocatedTotalMeters += netAcceptedMeters;
      allocatedTotalPieces += finalThaanCount;
    } else {
      (b.items || []).forEach((it) => {
        const uObj = dynamicUnits.find((u) => u.key === it.pieceKey);
        const m = it.customMeters !== '' && it.customMeters !== undefined ? parseFloat(it.customMeters) || 0 : uObj ? uObj.meters : 0;
        if (m > 0 || it.pieceKey) {
          allocatedTotalMeters += m;
          allocatedTotalPieces += 1;
        }
      });
    }
  });
  allocatedTotalMeters = Math.round(allocatedTotalMeters * 100) / 100;
  const unallocatedMeters = Math.max(0, Math.round((netAcceptedMeters - allocatedTotalMeters) * 100) / 100);
  const unallocatedPieces = Math.max(0, finalThaanCount - allocatedTotalPieces);

  return (
    <div className="d-flex flex-column gap-3">
      {/* Admin Report Header Banner */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
              <h5 className="fw-bold text-dark mb-0 fs-16">
                {qcBi(lang, 'Admin QC Inspection Summary & Stock Resolution', 'एडमिन QC जाँच सारांश और स्टॉक निर्णय')}
              </h5>
              <span
                className={`badge rounded-pill px-3 py-1 fs-11 fw-semibold ${
                  qcState.submittedToAdmin
                    ? 'bg-success-subtle text-success border border-success border-opacity-25'
                    : 'bg-warning-subtle text-warning border border-warning border-opacity-25'
                }`}
              >
                {qcState.submittedToAdmin
                  ? `${qcBi(lang, 'Submitted by', 'चेकर')}: ${qcState.checkerName || 'Inspector'} (${qcState.submittedAt || 'Now'})`
                  : qcBi(lang, 'Live Draft Preview', 'लाइव ड्राफ्ट प्रीव्यू')}
              </span>
            </div>
            <p className="text-secondary fs-12 mb-0">
              {qcBi(
                lang,
                'Review all 5 sequential checkpoints below, resolve folding/width variances, and take final Approve or Reject action.',
                'नीचे सभी 5 सेक्शन एक के बाद एक देखें, फोल्डिंग/विड्थ अंतर पर निर्णय लें, और अंतिम अप्रूवल दें।'
              )}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm rounded-3 px-3 fs-12 fw-semibold d-inline-flex align-items-center gap-1"
            onClick={onBackToChecker}
          >
            <i className="ti ti-arrow-left fs-14"></i>
            <span>{qcBi(lang, 'Back to Checker Form', 'चेकर फॉर्म पर जाएं')}</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: FOLDING SUMMARY */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-column gap-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-2 border-bottom">
            <div>
              <h6 className="fw-bold text-dark mb-0 fs-14">
                {t('step1Title')} &mdash; {qcBi(lang, 'Detailed Summary & Decision', 'विस्तृत सारांश और निर्णय')}
              </h6>
              <span className="text-secondary fs-12">
                Expected Folding: <strong>{expFold}%</strong> &bull; Total Lot: <strong>{totalPcs} Piece(s)</strong>
              </span>
            </div>
            <span
              className={`badge rounded-pill px-3 py-1 fs-11 fw-semibold ${
                fSum.hasMismatch
                  ? 'bg-warning-subtle text-warning border border-warning border-opacity-25'
                  : 'bg-success-subtle text-success border border-success border-opacity-25'
              }`}
            >
              {fSum.hasMismatch ? qcBi(lang, 'Folding Variance Detected', 'फोल्डिंग अंतर पाया गया') : qcBi(lang, 'OK / Skipped', 'सही / स्किप')}
            </span>
          </div>

          <div className="p-3 rounded-3 bg-light border fs-13 text-dark">{fSum.narrative}</div>

          {renderAdminPhotoStrip('folding')}

          {fSum.details.length > 0 && (
            <div className="p-3 rounded-3 border bg-white">
              <div className="fs-11 fw-bold text-secondary text-uppercase mb-2">
                {qcBi(lang, 'Piece-wise Folding Breakdown:', 'पीस के अनुसार फोल्डिंग विवरण:')}
              </div>
              <ul className="list-unstyled mb-0 d-flex flex-column gap-1 fs-12 text-dark">
                {fSum.details.map((d, i) => (
                  <li key={i} className="d-flex align-items-center gap-2">
                    <span className="rounded-circle d-inline-block" style={{ width: '6px', height: '6px', backgroundColor: '#5b47fb' }}></span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {fSum.hasMismatch ? (
            <div className="pt-2 border-top d-flex flex-column gap-2">
              <div className="fs-12 fw-bold text-warning-emphasis">
                {qcBi(lang, 'Admin Action on Folding Variance:', 'फोल्डिंग अंतर पर एडमिन एक्शन:')}
              </div>
              <div className="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => updateAdmin({ foldingDecision: 'recheck_all' })}
                  className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                    adminState.foldingDecision === 'recheck_all' ? 'btn-warning text-dark' : 'btn-outline-secondary'
                  }`}
                >
                  {qcBi(lang, `Ask Checker to Re-check All ${totalPcs} Pieces`, `सभी ${totalPcs} पीस की फोल्डिंग दोबारा चेक करवाएं`)}
                </button>
                <button
                  type="button"
                  onClick={() => updateAdmin({ foldingDecision: 'go_ahead' })}
                  className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                    adminState.foldingDecision === 'go_ahead' ? 'text-white' : 'btn-outline-secondary'
                  }`}
                  style={adminState.foldingDecision === 'go_ahead' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                >
                  {qcBi(lang, 'Go Ahead & Configure Folding Spec', 'आगे बढ़ें और फोल्डिंग स्पेक चुनें (Go Ahead)')}
                </button>
              </div>

              {adminState.foldingDecision === 'recheck_all' && (
                <div className="alert alert-warning py-2 px-3 rounded-3 fs-12 mb-0">
                  Inspection flagged to Checker to verify Folding across all {totalPcs} piece(s) before final inward.
                </div>
              )}
              {adminState.foldingDecision === 'go_ahead' && (
                <div className="p-3 rounded-3 border bg-primary-subtle bg-opacity-25 row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label fs-11 fw-bold text-dark mb-1">1. Accept &amp; Tag Lot Folding Spec As:</label>
                    <select
                      className="form-select form-select-sm rounded-3"
                      value={adminState.selectedReceivingFolding}
                      onChange={(e) => updateAdmin({ selectedReceivingFolding: e.target.value })}
                    >
                      {availableFoldingChoices.map((fc) => (
                        <option key={fc} value={String(fc)}>
                          {fc}% {fc === expFold ? '(Expected GRN Spec)' : '(Observed Sample Folding)'}
                        </option>
                      ))}
                    </select>
                  </div>
                  {uncheckedFoldingRemaining > 0 && (
                    <div className="col-12 col-md-6">
                      <label className="form-label fs-11 fw-bold text-dark mb-1">
                        2. Treat Remaining {uncheckedFoldingRemaining} Unchecked Pcs As:
                      </label>
                      <select
                        className="form-select form-select-sm rounded-3"
                        value={adminState.remainingFoldingTreatment}
                        onChange={(e) => updateAdmin({ remainingFoldingTreatment: e.target.value })}
                      >
                        <option value="expected">Expected {expFold}% ({uncheckedFoldingRemaining} pcs)</option>
                        <option value="selected_folding">
                          Same as Selected {adminState.selectedReceivingFolding}% ({uncheckedFoldingRemaining} pcs)
                        </option>
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="text-success fs-12 fw-semibold d-flex align-items-center gap-1">
              <i className="ti ti-check fs-14"></i>
              <span>Folding Section Verified — No action required.</span>
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: WIDTH SUMMARY & SMART STOCK POOL RESOLUTION */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-column gap-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-2 border-bottom">
            <div>
              <h6 className="fw-bold text-dark mb-0 fs-14">
                {t('step2Title')} &mdash; {qcBi(lang, 'Detailed Summary & Stock Tagging', 'विस्तृत सारांश और स्टॉक टैगिंग')}
              </h6>
              <span className="text-secondary fs-12">
                Ordered PO Width: <strong>{expWidth}&quot;</strong> &bull; Total Lot: <strong>{totalPcs} Piece(s)</strong>
              </span>
            </div>
            <span
              className={`badge rounded-pill px-3 py-1 fs-11 fw-semibold ${
                wSum.isMajorDiff
                  ? 'bg-danger-subtle text-danger border border-danger border-opacity-25'
                  : wSum.hasMismatch
                  ? 'bg-warning-subtle text-warning border border-warning border-opacity-25'
                  : 'bg-success-subtle text-success border border-success border-opacity-25'
              }`}
            >
              {wSum.isMajorDiff ? 'Major Width Gap (≥ 6")' : wSum.hasMismatch ? 'Width Variance' : `Exact ${expWidth}" Match`}
            </span>
          </div>

          <div className="p-3 rounded-3 bg-light border fs-13 text-dark">{wSum.narrative}</div>

          {renderAdminPhotoStrip('width')}

          {wSum.details.length > 0 && (
            <div className="p-3 rounded-3 border bg-white">
              <div className="fs-11 fw-bold text-secondary text-uppercase mb-2">Piece-wise Width Breakdown:</div>
              <ul className="list-unstyled mb-0 d-flex flex-column gap-1 fs-12 text-dark">
                {wSum.details.map((d, i) => (
                  <li key={i} className="d-flex align-items-center gap-2">
                    <span className="rounded-circle bg-warning d-inline-block" style={{ width: '6px', height: '6px' }}></span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {wSum.hasMismatch && (
            <div className="pt-2 border-top d-flex flex-column gap-2">
              <div className="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => updateAdmin({ widthDecision: 'recheck_all' })}
                  className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                    adminState.widthDecision === 'recheck_all' ? 'btn-warning text-dark' : 'btn-outline-secondary'
                  }`}
                >
                  Re-check All {totalPcs} Pieces
                </button>
                <button
                  type="button"
                  onClick={() => updateAdmin({ widthDecision: 'go_ahead' })}
                  className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                    adminState.widthDecision === 'go_ahead' ? 'text-white' : 'btn-outline-secondary'
                  }`}
                  style={adminState.widthDecision === 'go_ahead' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                >
                  Go Ahead &amp; Configure Stock Tag
                </button>
              </div>

              {adminState.widthDecision === 'recheck_all' && (
                <div className="alert alert-warning py-2 px-3 rounded-3 fs-12 mb-0">
                  Flagged to Checker: Please measure width across all {totalPcs} piece(s) before stock inward.
                </div>
              )}
              {adminState.widthDecision === 'go_ahead' && (
                <div className="p-3 rounded-3 border bg-primary-subtle bg-opacity-25 d-flex flex-column gap-3">
                  {/* Option A: Always-available New Width Master creation */}
                  <div className="p-3 rounded-3 bg-white border d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div>
                      <div className="fs-12 fw-bold text-dark">Option A: Add New Width to Master Data &amp; Inward Stock Under It</div>
                      <div className="fs-11 text-secondary">
                        Create a dedicated width SKU whether the difference is 1 point or larger.
                      </div>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <input
                        type="number"
                        step="0.5"
                        className="form-control form-control-sm rounded-3"
                        style={{ width: '90px' }}
                        value={adminState.newWidthMasterValue}
                        onChange={(e) => updateAdmin({ newWidthMasterValue: e.target.value })}
                      />
                      <button
                        type="button"
                        onClick={onAddWidthMaster}
                        className="btn btn-sm text-white rounded-3 fs-12 fw-semibold"
                        style={{ backgroundColor: '#5b47fb' }}
                      >
                        + Add New Width Master
                      </button>
                    </div>
                  </div>

                  {/* Option B: Link / Consider Lot Under Existing Width */}
                  <div className="row g-3">
                    <div className="col-12 col-md-6">
                      <label className="form-label fs-11 fw-bold text-dark mb-1">
                        Option B: Link / Consider Lot Under Existing Width:
                      </label>
                      <select
                        className="form-select form-select-sm rounded-3"
                        value={adminState.selectedReceivingWidth}
                        onChange={(e) => updateAdmin({ selectedReceivingWidth: e.target.value })}
                      >
                        {availableWidthChoices.map((wc) => (
                          <option key={wc} value={String(wc)}>
                            {wc}&quot; Width {wc === expWidth ? '(Ordered PO Width)' : '(Cross-linked in Stock Search)'}
                          </option>
                        ))}
                      </select>
                    </div>
                    {uncheckedWidthRemaining > 0 && (
                      <div className="col-12 col-md-6">
                        <label className="form-label fs-11 fw-bold text-dark mb-1">
                          Treat Remaining {uncheckedWidthRemaining} Unchecked Pcs As:
                        </label>
                        <select
                          className="form-select form-select-sm rounded-3"
                          value={adminState.remainingPiecesTreatment}
                          onChange={(e) => updateAdmin({ remainingPiecesTreatment: e.target.value })}
                        >
                          <option value="ordered">Ordered {expWidth}&quot; Width ({uncheckedWidthRemaining} pcs)</option>
                          <option value="selected_tag">
                            Same as {adminState.selectedReceivingWidth}&quot; Selection ({uncheckedWidthRemaining} pcs)
                          </option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Cross-Linked Warehouse Stock Search Preview */}
                  <div className="p-2.5 px-3 rounded-3 bg-light border fs-11 text-secondary">
                    <div className="fw-bold text-dark mb-1">
                      Warehouse Stock Pool Tag Preview (Searching &quot;{adminState.selectedReceivingWidth}&quot;&quot;):
                    </div>
                    <div className="d-flex flex-wrap gap-1.5">
                      {(adminState.widthMastersAdded || []).map((mw) => (
                        <span key={mw} className="badge bg-success-subtle text-success border border-success border-opacity-25">
                          {mw}&quot; New Master SKU (Added)
                        </span>
                      ))}
                      {(wSum.observedWidths.length ? wSum.observedWidths : [expWidth]).map((ow) => (
                        <span key={ow} className="badge bg-warning-subtle text-warning-emphasis border border-warning border-opacity-25">
                          Tag: {ow}&quot; Actual &bull;{' '}
                          {ow !== Number(adminState.selectedReceivingWidth)
                            ? `Considered under ${adminState.selectedReceivingWidth}" PO`
                            : 'Exact Match'}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 3: FABRIC QUALITY SUMMARY (PART A REED & PICK + PART B WEAVING & DYEING) */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-column gap-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-2 border-bottom">
            <div>
              <h6 className="fw-bold text-dark mb-0 fs-14">
                {t('step3Title')} &mdash; Detailed Summary &amp; Decision
              </h6>
              <span className="text-secondary fs-12">
                Ordered Reed &amp; Pick: <strong>{hasExpectedRP ? `${expReed} × ${expPick}` : 'Not Specified in PO'}</strong> &bull; Weaving &amp; Dyeing Inspection
              </span>
            </div>
            <span
              className={`badge rounded-pill px-3 py-1 fs-11 fw-semibold ${
                qSum.hasMismatch
                  ? 'bg-warning-subtle text-warning border border-warning border-opacity-25'
                  : 'bg-success-subtle text-success border border-success border-opacity-25'
              }`}
            >
              {qSum.hasMismatch ? 'Sampled / Spec Review' : 'Quality & Weaving Verified'}
            </span>
          </div>

          <div className="p-3 rounded-3 bg-light border fs-13 text-dark">{qSum.narrative}</div>

          {renderAdminPhotoStrip('quality')}

          {qSum.details.length > 0 && (
            <div className="p-3 rounded-3 border bg-white">
              <div className="fs-11 fw-bold text-secondary text-uppercase mb-2">Checked Bale &amp; Piece Quality / Weaving Breakdown:</div>
              <ul className="list-unstyled mb-0 d-flex flex-column gap-1 fs-12 text-dark">
                {qSum.details.map((d, i) => (
                  <li key={i} className="d-flex align-items-center gap-2">
                    <span className="rounded-circle d-inline-block" style={{ width: '6px', height: '6px', backgroundColor: '#5b47fb' }}></span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {qSum.photoCount > 0 && (
            <div className="p-2.5 px-3 rounded-3 bg-primary-subtle bg-opacity-25 border fs-12">
              <span className="badge bg-primary-subtle text-primary rounded-pill px-2.5 py-1">
                <i className="ti ti-camera me-1"></i> {qSum.photoCount} Photo(s) Attached
              </span>
            </div>
          )}

          <div className="pt-2 border-top d-flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateAdmin({ qualityDecision: 'recheck_all', qualityApproved: false })}
              className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                adminState.qualityDecision === 'recheck_all' ? 'btn-warning text-dark' : 'btn-outline-secondary'
              }`}
            >
              Re-check All {totalPcs} Pieces
            </button>
            <button
              type="button"
              onClick={() => updateAdmin({ qualityDecision: 'go_ahead', qualityApproved: true })}
              className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                adminState.qualityDecision === 'go_ahead' ? 'text-white' : 'btn-outline-secondary'
              }`}
              style={adminState.qualityDecision === 'go_ahead' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
            >
              Go Ahead &amp; Approve Quality
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 4: FABRIC METERING SUMMARY */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-column gap-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-2 border-bottom">
            <div>
              <h6 className="fw-bold text-dark mb-0 fs-14">{t('step4Title')} &mdash; Detailed Summary &amp; Decision</h6>
              <span className="text-secondary fs-12">
                Challan Meterage: <strong>{totalReceivedMeters.toLocaleString()} m</strong> ({totalPcs} Piece(s))
              </span>
            </div>
            <span
              className={`badge rounded-pill px-3 py-1 fs-11 fw-semibold ${
                mSum.totalShortage > 0
                  ? 'bg-danger-subtle text-danger border border-danger border-opacity-25'
                  : 'bg-success-subtle text-success border border-success border-opacity-25'
              }`}
            >
              Net Accepted: {netAcceptedMeters.toLocaleString()} m {mSum.totalShortage > 0 ? `(-${mSum.totalShortage}m)` : ''}
            </span>
          </div>

          <div className="p-3 rounded-3 bg-light border fs-13 text-dark">{mSum.narrative}</div>

          {renderAdminPhotoStrip('metering')}

          {mSum.details.length > 0 && (
            <div className={`p-3 rounded-3 border ${mSum.totalShortage > 0 ? 'bg-danger-subtle bg-opacity-25 border-danger border-opacity-25' : 'bg-white'}`}>
              <div className="fs-11 fw-bold text-secondary text-uppercase mb-2">Checked Bale &amp; Piece Metering Breakdown:</div>
              <ul className="list-unstyled mb-0 d-flex flex-column gap-1 fs-12 text-dark">
                {mSum.details.map((d, i) => (
                  <li key={i} className="d-flex align-items-center gap-2">
                    <span
                      className="rounded-circle d-inline-block"
                      style={{ width: '6px', height: '6px', backgroundColor: mSum.totalShortage > 0 ? '#dc3545' : '#5b47fb' }}
                    ></span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-2 border-top d-flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateAdmin({ meteringDecision: 'recheck_all', meteringApproved: false })}
              className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                adminState.meteringDecision === 'recheck_all' ? 'btn-warning text-dark' : 'btn-outline-secondary'
              }`}
            >
              Re-check All {totalPcs} Pieces
            </button>
            <button
              type="button"
              onClick={() => updateAdmin({ meteringDecision: 'go_ahead', meteringApproved: true })}
              className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                adminState.meteringDecision === 'go_ahead' ? 'text-white' : 'btn-outline-secondary'
              }`}
              style={adminState.meteringDecision === 'go_ahead' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
            >
              Go Ahead ({netAcceptedMeters.toLocaleString()} m)
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 5: NUMBER OF JOINTS SUMMARY */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-column gap-3">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-2 border-bottom">
            <div>
              <h6 className="fw-bold text-dark mb-0 fs-14">{t('step5Title')} &mdash; Detailed Summary &amp; Decision</h6>
              <span className="text-secondary fs-12">
                GRN Base Rolls: <strong>{totalPcs} Thaans</strong> &bull; Physical Roll Count After Splits: <strong>{finalThaanCount} Thaans</strong>
              </span>
            </div>
            <span
              className={`badge rounded-pill px-3 py-1 fs-11 fw-semibold ${
                jSum.totalSplitsAdded > 0
                  ? 'bg-warning-subtle text-warning border border-warning border-opacity-25'
                  : 'bg-success-subtle text-success border border-success border-opacity-25'
              }`}
            >
              {finalThaanCount} Physical Thaans (+{jSum.totalSplitsAdded} Splits)
            </span>
          </div>

          <div className="p-3 rounded-3 bg-light border fs-13 text-dark">{jSum.narrative}</div>

          {renderAdminPhotoStrip('joints')}

          {jSum.details.length > 0 && (
            <div className="p-3 rounded-3 border bg-warning-subtle bg-opacity-25">
              <div className="fs-11 fw-bold text-warning-emphasis text-uppercase mb-2">Checked Bale &amp; Piece Joints Details:</div>
              <ul className="list-unstyled mb-0 d-flex flex-column gap-1 fs-12 text-dark">
                {jSum.details.map((d, i) => (
                  <li key={i} className="d-flex align-items-center gap-2">
                    <span className="rounded-circle bg-warning d-inline-block" style={{ width: '6px', height: '6px' }}></span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-2 border-top d-flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateAdmin({ jointsDecision: 'recheck_all', jointsApproved: false })}
              className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                adminState.jointsDecision === 'recheck_all' ? 'btn-warning text-dark' : 'btn-outline-secondary'
              }`}
            >
              Re-check All {totalPcs} Pieces
            </button>
            <button
              type="button"
              onClick={() => updateAdmin({ jointsDecision: 'go_ahead', jointsApproved: true })}
              className={`btn btn-sm rounded-3 fs-12 fw-semibold ${
                adminState.jointsDecision === 'go_ahead' ? 'text-white' : 'btn-outline-secondary'
              }`}
              style={adminState.jointsDecision === 'go_ahead' ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
            >
              Go Ahead ({finalThaanCount} Physical Thaans)
            </button>
          </div>
        </div>
      </div>

      {/* FINAL ADMIN APPROVAL / REJECTION BAR */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-4 d-flex flex-column gap-3">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div>
              <h5 className="fw-bold text-dark mb-1 fs-16">Final Admin Decision — Stock Inward &amp; Cutting Readiness</h5>
              <p className="text-secondary fs-12 mb-0">
                Net Accepted: <strong>{netAcceptedMeters.toLocaleString()}m</strong> across{' '}
                <strong>{finalThaanCount} Physical Thaans</strong> &bull; Folding:{' '}
                <strong>{adminState.selectedReceivingFolding}%</strong> &bull; Width Tag:{' '}
                <strong>{adminState.selectedReceivingWidth}&quot;</strong>
              </p>
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!isBaleCompletenessOk}
                onClick={() => onApproveLot({ netAcceptedMeters, totalShortage: mSum.totalShortage, finalThaanCount })}
                className="btn btn-success rounded-3 px-4 py-2 fs-13 fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
              >
                <i className="ti ti-check fs-16"></i>
                <span>Approve Lot &amp; Add to Stock</span>
              </button>
              <button
                type="button"
                onClick={() => updateAdmin({ finalStatus: 'rejected_draft', rejectActionConfirmed: false })}
                className={`btn rounded-3 px-4 py-2 fs-13 fw-semibold d-inline-flex align-items-center gap-1.5 ${
                  adminState.finalStatus === 'rejected_draft' || adminState.finalStatus === 'rejected'
                    ? 'btn-danger text-white shadow-xs'
                    : 'btn-outline-danger'
                }`}
              >
                <i className="ti ti-x fs-16"></i>
                <span>Reject Lot</span>
              </button>
            </div>
          </div>

          {(adminState.finalStatus === 'rejected_draft' || adminState.finalStatus === 'rejected') && (
            <div
              className="p-3 rounded-4 border d-flex flex-column gap-3"
              style={{ backgroundColor: '#fff5f5', borderColor: '#fecdd3' }}
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom border-danger border-opacity-25">
                <div>
                  <div className="fs-13 fw-bold text-danger">Lot Rejected — Multi-Option &amp; Multi-Piece Allocation</div>
                  <div className="fs-11 text-secondary">
                    Enable 1 or more disposition options below. Each Part option supports multiple Bales &amp; Pieces (including split joint pieces).
                  </div>
                </div>
                <span className="badge bg-white text-dark border border-danger border-opacity-25 rounded-pill px-3 py-1.5 fs-11 fw-semibold">
                  Allocated: <strong className="text-success">{allocatedTotalMeters.toLocaleString()}m</strong> ({allocatedTotalPieces} pcs) &bull;
                  Unallocated: <strong className="text-danger">{unallocatedMeters.toLocaleString()}m</strong> ({unallocatedPieces} pcs)
                </span>
              </div>

              <div className="d-flex flex-column gap-2">
                {optionDefs.map((def) => {
                  const b = buckets[def.key] || { enabled: false, mode: 'part', items: [] };
                  let bucketMeters = 0;
                  if (b.enabled) {
                    if (b.mode === 'full') bucketMeters = netAcceptedMeters;
                    else {
                      (b.items || []).forEach((it) => {
                        const uObj = dynamicUnits.find((u) => u.key === it.pieceKey);
                        bucketMeters += it.customMeters !== '' && it.customMeters !== undefined ? parseFloat(it.customMeters) || 0 : uObj ? uObj.meters : 0;
                      });
                    }
                  }
                  bucketMeters = Math.round(bucketMeters * 100) / 100;

                  return (
                    <div
                      key={def.key}
                      className={`p-3 rounded-3 border bg-white ${b.enabled ? 'shadow-xs' : ''}`}
                      style={b.enabled ? { borderColor: '#5b47fb', borderWidth: '1.5px' } : { borderColor: '#e2e8f0' }}
                    >
                      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                        <label className="d-flex align-items-center gap-2 cursor-pointer mb-0">
                          <input
                            type="checkbox"
                            className="form-check-input mt-0"
                            style={b.enabled ? { backgroundColor: '#5b47fb', borderColor: '#5b47fb' } : undefined}
                            checked={Boolean(b.enabled)}
                            onChange={() => updateBucket(def.key, (prev) => ({ ...prev, enabled: !prev.enabled }))}
                          />
                          <div>
                            <div className="fs-13 fw-bold text-dark">{def.title}</div>
                            <div className="fs-11 text-secondary">{def.sub}</div>
                          </div>
                        </label>

                        {b.enabled && (
                          <div className="d-flex flex-wrap align-items-center gap-2">
                            <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 rounded-pill px-2.5 py-1 fs-11 fw-semibold">
                              {bucketMeters.toLocaleString()} m ({b.mode === 'full' ? finalThaanCount : (b.items || []).length} pcs)
                            </span>
                            <select
                              className="form-select form-select-sm bg-light border rounded-3 fs-12 fw-semibold text-dark"
                              style={{ width: 'auto' }}
                              value={b.mode}
                              onChange={(e) => updateBucket(def.key, { mode: e.target.value })}
                            >
                              <option value="part">Part (Select Multiple Bales &amp; Pieces)</option>
                              <option value="full">Full Lot ({netAcceptedMeters.toLocaleString()}m)</option>
                            </select>
                          </div>
                        )}
                      </div>

                      {b.enabled && b.mode === 'part' && (
                        <div className="mt-3 ps-3 d-flex flex-column gap-2 border-top pt-3">
                          {(b.items || []).map((it, itemIdx) => {
                            const baleUnits = it.bale ? dynamicUnits.filter((u) => u.baleLabel === it.bale) : [];
                            const selectedUnit = dynamicUnits.find((u) => u.key === it.pieceKey);
                            const effectiveMeters =
                              it.customMeters !== '' && it.customMeters !== undefined
                                ? it.customMeters
                                : selectedUnit
                                ? String(selectedUnit.meters)
                                : '';

                            return (
                              <div
                                key={itemIdx}
                                className="p-2.5 rounded-3 bg-light border d-flex flex-wrap align-items-center gap-2 fs-12"
                              >
                                <span className="fw-bold text-secondary" style={{ minWidth: '58px' }}>
                                  Piece #{itemIdx + 1}
                                </span>
                                <select
                                  className="form-select form-select-sm bg-white border rounded-3"
                                  style={{ width: 'auto', minWidth: '135px' }}
                                  value={it.bale || ''}
                                  onChange={(e) => {
                                    const nextItems = [...b.items];
                                    nextItems[itemIdx] = { bale: e.target.value, pieceKey: '', customMeters: '' };
                                    updateBucket(def.key, { items: nextItems });
                                  }}
                                >
                                  <option value="">-- Select Bale --</option>
                                  {balesManifest.map((bm) => (
                                    <option key={bm.baleLabel} value={bm.baleLabel}>
                                      {bm.baleLabel}
                                    </option>
                                  ))}
                                </select>

                                <select
                                  className="form-select form-select-sm bg-white border rounded-3"
                                  style={{ width: 'auto', minWidth: '185px' }}
                                  disabled={!it.bale}
                                  value={it.pieceKey || ''}
                                  onChange={(e) => {
                                    const u = dynamicUnits.find((un) => un.key === e.target.value);
                                    const nextItems = [...b.items];
                                    nextItems[itemIdx] = {
                                      ...nextItems[itemIdx],
                                      pieceKey: e.target.value,
                                      customMeters: u ? String(u.meters) : ''
                                    };
                                    updateBucket(def.key, { items: nextItems });
                                  }}
                                >
                                  <option value="">-- Select Piece --</option>
                                  {baleUnits.map((u) => (
                                    <option key={u.key} value={u.key}>
                                      {u.pieceLabel}
                                    </option>
                                  ))}
                                </select>

                                <div className="d-flex align-items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.5"
                                    placeholder="m"
                                    className="form-control form-control-sm bg-white border rounded-3 fw-semibold"
                                    style={{ width: '85px' }}
                                    value={effectiveMeters}
                                    onChange={(e) => {
                                      const nextItems = [...b.items];
                                      nextItems[itemIdx] = { ...nextItems[itemIdx], customMeters: e.target.value };
                                      updateBucket(def.key, { items: nextItems });
                                    }}
                                  />
                                  <span className="text-secondary fw-semibold">m</span>
                                </div>

                                {(b.items || []).length > 1 && (
                                  <button
                                    type="button"
                                    className="btn btn-link btn-sm text-danger text-decoration-none p-0 ms-auto fw-semibold"
                                    onClick={() =>
                                      updateBucket(def.key, {
                                        items: b.items.filter((_, i) => i !== itemIdx)
                                      })
                                    }
                                  >
                                    &times; Remove
                                  </button>
                                )}
                              </div>
                            );
                          })}

                          <div className="d-flex flex-wrap align-items-center gap-2 pt-1">
                            <button
                              type="button"
                              className="btn btn-sm rounded-3 fs-11 fw-semibold text-white"
                              style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
                              onClick={() =>
                                updateBucket(def.key, {
                                  items: [...(b.items || []), { bale: '', pieceKey: '', customMeters: '' }]
                                })
                              }
                            >
                              + Add Another Piece / Thaan
                            </button>
                            {def.key === 'special_purpose' && (
                              <input
                                type="text"
                                className="form-control form-control-sm bg-white border rounded-3 flex-grow-1"
                                style={{ minWidth: '220px' }}
                                placeholder="Specify Special Purpose restriction (e.g., Lining, Pocket bags, Sampling only)..."
                                value={b.specialNote || ''}
                                onChange={(e) => updateBucket(def.key, { specialNote: e.target.value })}
                              />
                            )}
                          </div>
                        </div>
                      )}

                      {b.enabled && b.mode === 'full' && def.key === 'special_purpose' && (
                        <div className="mt-2 ps-3 pt-2 border-top">
                          <input
                            type="text"
                            className="form-control form-control-sm bg-white border rounded-3"
                            placeholder="Specify Special Purpose restriction for full lot..."
                            value={b.specialNote || ''}
                            onChange={(e) => updateBucket(def.key, { specialNote: e.target.value })}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="d-flex justify-content-end pt-1">
                <button
                  type="button"
                  onClick={() => onRejectLot({ netAcceptedMeters, totalReceivedMeters, allocatedTotalMeters, buckets })}
                  className="btn btn-danger btn-sm rounded-3 px-4 py-2 fw-semibold shadow-xs"
                >
                  <i className="ti ti-check me-1"></i> Confirm Rejection Action
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
