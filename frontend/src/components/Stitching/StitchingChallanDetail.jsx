import React, { useState, useMemo } from 'react';
import {
  computeChallanMetrics,
  getStitchingWorkers,
  saveStitchingWorker
} from '../../data/stitchingData';

const STATUS_BADGE = {
  Draft: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1', label: 'Draft' },
  'Not Acknowledged': { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa', label: 'Not Acknowledged' },
  Rejected: { bg: '#fef2f2', color: '#dc2626', border: '#fecaca', label: 'Rejected' },
  'Not Issued': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'Not Issued' },
  'Partly Issued': { bg: '#fefce8', color: '#a16207', border: '#fde047', label: 'Partly Issued' },
  'Fully Issued': { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', label: 'Fully Issued' },
  'Sent to Finishing': { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe', label: 'Sent to Finishing' }
};

export default function StitchingChallanDetail({
  challan,
  roleView = 'cutting', // 'cutting' | 'stitching'
  onBack,
  onEditChallan,
  onSendToStitching,
  onPullBack,
  onResendToStitching,
  onAcknowledge,
  onSendBackToCutting,
  onAssignWorker,
  onEditAssignment,
  onReceiveFromWorker,
  onEditReceived,
  onUpdateRate,
  onAddConversation,
  onSendToFinishing
}) {
  const metrics = useMemo(() => computeChallanMetrics(challan), [challan]);
  const [workers, setWorkers] = useState(() => getStitchingWorkers());

  const [showActivityLog, setShowActivityLog] = useState(false);
  const [showMsgInput, setShowMsgInput] = useState(false);
  const [msgText, setMsgText] = useState('');

  // Rate inline edit
  const [isEditingRate, setIsEditingRate] = useState(false);
  const [rateDraft, setRateDraft] = useState(challan?.ratePerPiece || '');

  // Modals
  const [showPullBackModal, setShowPullBackModal] = useState(false);
  const [showResendModal, setShowResendModal] = useState(false);
  const [resendReply, setResendReply] = useState('');

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Assign Modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignSize, setAssignSize] = useState('');
  const [assignWorkerName, setAssignWorkerName] = useState('');
  const [assignWorkerSearch, setAssignWorkerSearch] = useState('');
  const [assignQty, setAssignQty] = useState('');

  // Edit Assignment Modal
  const [editingAssign, setEditingAssign] = useState(null);
  const [editAssignQty, setEditAssignQty] = useState('');

  // Receive Modal
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [receiveWorker, setReceiveWorker] = useState('');
  const [receiveSize, setReceiveSize] = useState('');
  const [receiveOkQty, setReceiveOkQty] = useState('');
  const [receiveRejectQty, setReceiveRejectQty] = useState('');
  const [receiveRejectReason, setReceiveRejectReason] = useState('');

  // Edit Received Modal
  const [editingReceived, setEditingReceived] = useState(null);
  const [editRecOk, setEditRecOk] = useState('');
  const [editRecReject, setEditRecReject] = useState('');
  const [editRecReason, setEditRecReason] = useState('');

  if (!challan) return null;

  const badge = STATUS_BADGE[challan.status] || STATUS_BADGE.Draft;

  const pendingAssignSizes = metrics.perSize.filter((s) => s.pendingAssign > 0);
  const activeAssignSizeObj = metrics.perSize.find((s) => s.size === assignSize) || pendingAssignSizes[0] || null;

  // Workers who currently have unreceived pieces on this challan
  const workersWithPendingPieces = useMemo(() => {
    const map = new Map();
    (challan.assignments || []).forEach((a) => {
      const left = Math.max(0, (Number(a.assignedQty) || 0) - ((Number(a.okReceived) || 0) + (Number(a.rejectReceived) || 0)));
      if (left > 0) {
        if (!map.has(a.worker)) map.set(a.worker, []);
        map.get(a.worker).push({ ...a, left });
      }
    });
    return map;
  }, [challan.assignments]);

  const receiveWorkerList = Array.from(workersWithPendingPieces.keys());
  const receiveSizeOptions = receiveWorker ? (workersWithPendingPieces.get(receiveWorker) || []) : [];
  const selectedReceiveAssignment = receiveSizeOptions.find((a) => a.size === receiveSize) || null;

  const openAssignModal = (presetSize = '') => {
    const latestWorkers = getStitchingWorkers();
    setWorkers(latestWorkers);
    const firstPending = presetSize
      ? metrics.perSize.find((s) => s.size === presetSize)
      : pendingAssignSizes[0];
    setAssignSize(firstPending ? firstPending.size : (metrics.perSize[0]?.size || ''));
    setAssignWorkerName('');
    setAssignWorkerSearch('');
    setAssignQty('');
    setShowAssignModal(true);
  };

  const handleConfirmAssign = () => {
    const targetSize = activeAssignSizeObj?.size || assignSize;
    const worker = assignWorkerName.trim();
    const qty = parseInt(assignQty, 10) || 0;
    const maxPending = activeAssignSizeObj ? activeAssignSizeObj.pendingAssign : 0;
    if (!targetSize || !worker || qty <= 0 || qty > maxPending) return;
    onAssignWorker(challan.id, { size: targetSize, worker, qty });
    setShowAssignModal(false);
  };

  const openReceiveModal = () => {
    const firstW = receiveWorkerList[0] || '';
    const firstSizes = firstW ? (workersWithPendingPieces.get(firstW) || []) : [];
    setReceiveWorker(firstW);
    setReceiveSize(firstSizes[0]?.size || '');
    setReceiveOkQty('');
    setReceiveRejectQty('');
    setReceiveRejectReason('');
    setShowReceiveModal(true);
  };

  const handleConfirmReceive = () => {
    if (!selectedReceiveAssignment) return;
    const ok = parseInt(receiveOkQty, 10) || 0;
    const rej = parseInt(receiveRejectQty, 10) || 0;
    const total = ok + rej;
    if (total <= 0 || total > selectedReceiveAssignment.left) return;
    if (rej > 0 && !receiveRejectReason.trim()) return;
    onReceiveFromWorker(challan.id, {
      assignmentId: selectedReceiveAssignment.id,
      okPcs: ok,
      rejectPcs: rej,
      rejectReason: receiveRejectReason.trim()
    });
    setShowReceiveModal(false);
  };

  const handleSaveRate = () => {
    const num = parseFloat(rateDraft);
    onUpdateRate(challan.id, isNaN(num) || num <= 0 ? null : num);
    setIsEditingRate(false);
  };

  const handleSendMsg = () => {
    if (!msgText.trim()) return;
    onAddConversation(challan.id, {
      senderRole: roleView === 'stitching' ? 'Stitching Supervisor' : 'Cutting Supervisor',
      senderName: roleView === 'stitching' ? 'stitching' : 'cutting',
      message: msgText.trim()
    });
    setMsgText('');
    setShowMsgInput(false);
  };

  const filteredWorkers = workers.filter((w) =>
    w.toLowerCase().includes(assignWorkerSearch.trim().toLowerCase())
  );

  return (
    <div className="container-fluid p-0">
      {/* Top Bar */}
      <div className="card border-0 shadow-sm rounded-4 bg-white mb-4">
        <div className="card-body p-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="d-flex align-items-center gap-3">
            <button
              type="button"
              className="btn btn-light btn-sm rounded-3 border px-2.5 py-1.5"
              onClick={onBack}
              title="Back to list"
            >
              <i className="ti ti-arrow-left fs-16"></i>
            </button>
            <div>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <h4 className="fw-bold text-dark mb-0">{challan.style}</h4>
                <span
                  className="badge fw-bold px-2.5 py-1 fs-12"
                  style={{ backgroundColor: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' }}
                >
                  Challan {challan.challanNo}
                </span>
                <span
                  className="badge fw-semibold px-2.5 py-1 fs-12"
                  style={{ backgroundColor: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}
                >
                  {badge.label}
                </span>
              </div>
              <div className="text-muted fs-13 mt-1">
                {challan.article} &bull; {challan.colour} &bull; Lot {challan.lot}
                {challan.brand ? ` • ${challan.brand}` : ''}
                {challan.date ? ` • ${challan.date}` : ''}
              </div>
            </div>
          </div>

          {/* Contextual Action Buttons */}
          <div className="d-flex flex-wrap align-items-center gap-2">
            {roleView === 'cutting' && challan.status === 'Draft' && (
              <>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm px-3 py-2 fw-semibold"
                  onClick={() => onEditChallan(challan)}
                >
                  <i className="ti ti-edit me-1"></i> बदलें • Edit
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm px-4 py-2 fw-semibold shadow-sm"
                  style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  onClick={() => onSendToStitching(challan.id)}
                >
                  <i className="ti ti-send me-1"></i> सिलाई को भेजें • Send to Stitching
                </button>
              </>
            )}

            {roleView === 'cutting' && challan.status === 'Not Acknowledged' && (
              <>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm px-3 py-2 fw-semibold"
                  onClick={() => onEditChallan(challan)}
                >
                  <i className="ti ti-edit me-1"></i> बदलें • Edit
                </button>
                <button
                  type="button"
                  className="btn btn-warning btn-sm px-3 py-2 fw-semibold text-dark"
                  onClick={() => setShowPullBackModal(true)}
                >
                  <i className="ti ti-arrow-back-up me-1"></i> वापस लें • Pull Back
                </button>
              </>
            )}

            {roleView === 'cutting' && challan.status === 'Rejected' && (
              <>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm px-3 py-2 fw-semibold"
                  onClick={() => onEditChallan(challan)}
                >
                  <i className="ti ti-edit me-1"></i> बदलें • Edit
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm px-4 py-2 fw-semibold shadow-sm"
                  style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  onClick={() => {
                    setResendReply('');
                    setShowResendModal(true);
                  }}
                >
                  <i className="ti ti-send me-1"></i> दोबारा भेजें • Re-send
                </button>
              </>
            )}

            {roleView === 'stitching' && challan.status === 'Not Acknowledged' && (
              <>
                <button
                  type="button"
                  className="btn btn-outline-danger btn-sm px-3 py-2 fw-semibold"
                  onClick={() => {
                    setRejectReason('');
                    setShowRejectModal(true);
                  }}
                >
                  <i className="ti ti-x me-1"></i> अस्वीकार • Reject
                </button>
                <button
                  type="button"
                  className="btn btn-success btn-sm px-4 py-2 fw-semibold shadow-sm"
                  onClick={() => onAcknowledge(challan.id)}
                >
                  <i className="ti ti-check me-1"></i> स्वीकार करें • Acknowledge
                </button>
              </>
            )}

            {roleView === 'stitching' &&
              ['Not Issued', 'Partly Issued', 'Fully Issued', 'Sent to Finishing'].includes(challan.status) && (
                <>
                  {metrics.assignedQty === 0 && (
                    <button
                      type="button"
                      className="btn btn-outline-warning btn-sm px-3 py-2 fw-semibold text-dark"
                      onClick={() => {
                        setRejectReason('');
                        setShowRejectModal(true);
                      }}
                    >
                      <i className="ti ti-arrow-back-up me-1"></i> कटिंग को वापस • Send Back
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm px-3.5 py-2 fw-semibold shadow-sm"
                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                    disabled={metrics.toAssign <= 0}
                    onClick={() => openAssignModal()}
                  >
                    <i className="ti ti-user-plus me-1"></i> काम बाँटें • Assign ({metrics.toAssign})
                  </button>
                  {metrics.assignedQty > 0 && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm px-3.5 py-2 fw-semibold shadow-sm"
                      disabled={metrics.pendingFromWorker <= 0}
                      onClick={openReceiveModal}
                    >
                      <i className="ti ti-package-import me-1"></i> माल लें • Receive ({metrics.pendingFromWorker})
                    </button>
                  )}
                </>
              )}
          </div>
        </div>
      </div>

      {/* Main 2-Column Content */}
      <div className="row g-4">
        {/* Left Column: KPIs, Finishing Banner, Size Breakdown */}
        <div className="col-lg-8">
          {/* KPI Tiles */}
          <div className="row g-3 mb-4">
            <div className="col-6 col-md-3">
              <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                <div className="card-body p-3">
                  <div className="text-muted fs-11 fw-semibold">कुल पीस &bull; Quantity</div>
                  <div className="fs-20 fw-bold text-dark mt-1">{metrics.totalQty} pcs</div>
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                <div className="card-body p-3">
                  <div className="text-muted fs-11 fw-semibold">बाँटे गए &bull; Assigned</div>
                  <div className="fs-20 fw-bold text-primary mt-1">{metrics.assignedQty} pcs</div>
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                <div className="card-body p-3">
                  <div className="text-muted fs-11 fw-semibold">ठीक प्राप्त &bull; OK Received</div>
                  <div className="fs-20 fw-bold text-success mt-1">{metrics.okReceived} pcs</div>
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                <div className="card-body p-3">
                  <div className="text-muted fs-11 fw-semibold">रिजेक्ट &bull; Rejected</div>
                  <div className="fs-20 fw-bold text-danger mt-1">{metrics.rejectReceived} pcs</div>
                </div>
              </div>
            </div>
          </div>

          {/* Rate / Piece & Job Workers Info Bar */}
          <div className="card border-0 shadow-sm rounded-4 bg-white mb-4">
            <div className="card-body p-3 px-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
              <div className="d-flex align-items-center gap-4">
                <div>
                  <div className="text-muted fs-11 fw-semibold text-uppercase">Job Workers Unit</div>
                  <div className="fw-bold text-dark fs-14 mt-0.5">
                    {challan.jobWorkerType}
                    {challan.vendorName ? ` — ${challan.vendorName}` : ''}
                  </div>
                </div>
                <div className="vr"></div>
                <div>
                  <div className="text-muted fs-11 fw-semibold text-uppercase">Total Received</div>
                  <div className="fw-bold text-dark fs-14 mt-0.5">{metrics.totalReceived} / {metrics.totalQty} pcs</div>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2">
                <span className="text-muted fs-12 fw-semibold">Rate / piece:</span>
                {isEditingRate ? (
                  <div className="input-group input-group-sm" style={{ width: '160px' }}>
                    <span className="input-group-text">₹</span>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="0"
                      value={rateDraft}
                      onChange={(e) => setRateDraft(e.target.value)}
                    />
                    <button type="button" className="btn btn-primary" onClick={handleSaveRate}>
                      <i className="ti ti-check"></i>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-light border d-flex align-items-center gap-1.5"
                    onClick={() => {
                      setRateDraft(challan.ratePerPiece || '');
                      setIsEditingRate(true);
                    }}
                  >
                    {challan.ratePerPiece ? (
                      <span className="fw-bold text-dark">₹{challan.ratePerPiece}</span>
                    ) : (
                      <span className="text-warning fw-semibold">Ask / Set Rate</span>
                    )}
                    <i className="ti ti-pencil fs-13 text-muted"></i>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Finishing Master Acknowledgement Banner */}
          {metrics.okReceived > 0 && (
            <div
              className="alert border-0 shadow-sm rounded-4 d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4"
              style={{ backgroundColor: '#ecfdf5', borderLeft: '4px solid #16a34a' }}
            >
              <div>
                <div className="fw-bold text-success fs-14">
                  <i className="ti ti-circle-check me-1"></i>
                  {metrics.okReceived} pcs ready with Stitching
                </div>
                <div className="text-muted fs-12 mt-0.5">
                  {challan.status === 'Sent to Finishing'
                    ? 'Dispatched to Finishing Master for acknowledgement'
                    : `${metrics.okReceived} pcs OK • ${metrics.rejectReceived} pcs Rejected (Pending Finishing Master)`}
                </div>
              </div>
              {roleView === 'stitching' && challan.status !== 'Sent to Finishing' && onSendToFinishing && (
                <button
                  type="button"
                  className="btn btn-success btn-sm px-3 fw-semibold"
                  onClick={() => onSendToFinishing(challan.id)}
                >
                  <i className="ti ti-arrow-right me-1"></i> Send to Finishing ({metrics.okReceived} pcs)
                </button>
              )}
            </div>
          )}

          {/* Size × Quantity Breakdown */}
          <div className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden">
            <div className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
              <h6 className="fw-bold text-dark mb-0 fs-15">Size &times; Quantity &amp; Worker Allocation</h6>
              <span className="badge bg-light text-secondary border fs-12">
                {metrics.perSize.length} Sizes &bull; {metrics.totalQty} Pcs
              </span>
            </div>
            <div className="card-body p-4">
              <div className="d-flex flex-column gap-3">
                {metrics.perSize.map((sz) => (
                  <div
                    key={sz.size}
                    className="p-3 rounded-3 border bg-light-subtle"
                    style={{ borderColor: '#e2e8f0' }}
                  >
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                      <div className="d-flex align-items-center gap-2">
                        <span
                          className="badge fw-bold px-2.5 py-1 fs-13"
                          style={{ backgroundColor: '#eef2ff', color: '#2e37a4', border: '1px solid #c7d2fe' }}
                        >
                          {sz.size}
                        </span>
                        <span className="fw-bold text-dark fs-14">{sz.total} pcs</span>
                      </div>

                      <div className="d-flex flex-wrap align-items-center gap-2">
                        <span
                          className={`badge px-2.5 py-1 fs-11 ${
                            sz.pendingAssign === 0
                              ? 'bg-success-subtle text-success'
                              : 'bg-warning-subtle text-warning-emphasis'
                          }`}
                        >
                          Assigned {sz.assigned} / {sz.total}
                          {sz.pendingAssign > 0 ? ` (${sz.pendingAssign} left)` : ''}
                        </span>
                        {sz.assigned > 0 && (
                          <span className="badge bg-info-subtle text-info-emphasis px-2.5 py-1 fs-11">
                            Rcd {sz.received} / {sz.assigned}
                          </span>
                        )}
                        {roleView === 'stitching' &&
                          ['Not Issued', 'Partly Issued', 'Fully Issued'].includes(challan.status) &&
                          sz.pendingAssign > 0 && (
                            <button
                              type="button"
                              className="btn btn-outline-primary btn-xs px-2 py-0.5 fw-semibold"
                              onClick={() => openAssignModal(sz.size)}
                            >
                              + Assign
                            </button>
                          )}
                      </div>
                    </div>

                    {/* Worker assignment rows for this size */}
                    {sz.assignments.length === 0 ? (
                      <div className="text-muted fs-12 fst-italic">No workers assigned yet.</div>
                    ) : (
                      <div className="table-responsive mt-2">
                        <table className="table table-sm table-bordered bg-white mb-0 fs-12 align-middle">
                          <thead className="table-light">
                            <tr>
                              <th>Worker</th>
                              <th className="text-center">Assigned</th>
                              <th className="text-center">OK Rcd</th>
                              <th className="text-center">Rejected</th>
                              <th className="text-center">Pending</th>
                              <th>Notes / Reason</th>
                              {roleView === 'stitching' && <th className="text-end">Actions</th>}
                            </tr>
                          </thead>
                          <tbody>
                            {sz.assignments.map((a) => {
                              const ok = Number(a.okReceived) || 0;
                              const rej = Number(a.rejectReceived) || 0;
                              const left = Math.max(0, (Number(a.assignedQty) || 0) - (ok + rej));
                              return (
                                <tr key={a.id}>
                                  <td className="fw-semibold text-dark">
                                    <i className="ti ti-user me-1 text-primary"></i>
                                    {a.worker}
                                  </td>
                                  <td className="text-center fw-bold">{a.assignedQty}</td>
                                  <td className="text-center text-success fw-semibold">{ok}</td>
                                  <td className="text-center text-danger fw-semibold">{rej}</td>
                                  <td className="text-center fw-bold text-primary">{left}</td>
                                  <td className="text-muted fs-11">
                                    {a.rejectReason ? (
                                      <span className="text-danger">Reason: {a.rejectReason}</span>
                                    ) : (
                                      a.assignedAt || '—'
                                    )}
                                  </td>
                                  {roleView === 'stitching' && (
                                    <td className="text-end">
                                      <div className="d-inline-flex gap-1">
                                        <button
                                          type="button"
                                          className="btn btn-light btn-xs border text-primary px-2 py-0.5"
                                          onClick={() => {
                                            setEditingAssign(a);
                                            setEditAssignQty(String(a.assignedQty));
                                          }}
                                        >
                                          Edit Assign
                                        </button>
                                        {(ok + rej) > 0 && (
                                          <button
                                            type="button"
                                            className="btn btn-light btn-xs border text-success px-2 py-0.5"
                                            onClick={() => {
                                              setEditingReceived(a);
                                              setEditRecOk(String(ok));
                                              setEditRecReject(String(rej));
                                              setEditRecReason(a.rejectReason || '');
                                            }}
                                          >
                                            Edit Rcd
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Activity Log & Conversation */}
        <div className="col-lg-4">
          {/* Activity Log */}
          <div className="card border-0 shadow-sm rounded-4 bg-white mb-4">
            <div
              className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between"
              style={{ cursor: 'pointer' }}
              onClick={() => setShowActivityLog((p) => !p)}
            >
              <h6 className="fw-bold text-dark mb-0 fs-14">
                <i className="ti ti-history me-1.5 text-primary"></i>
                गतिविधि लॉग &bull; Activity Log ({(challan.activityLog || []).length})
              </h6>
              <i className={`ti ti-chevron-${showActivityLog ? 'up' : 'down'} text-muted`}></i>
            </div>
            {showActivityLog && (
              <div className="card-body p-3" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                {(challan.activityLog || []).length === 0 ? (
                  <div className="text-muted fs-12 text-center py-3">कोई गतिविधि नहीं • No activity recorded.</div>
                ) : (
                  <div className="d-flex flex-column gap-2">
                    {(challan.activityLog || []).map((act) => (
                      <div
                        key={act.id}
                        style={{
                          borderLeft: '3px solid #2e37a4',
                          backgroundColor: '#f8fafc',
                          borderRadius: '6px',
                          padding: '8px 12px'
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-center gap-2">
                          <span className="fw-bold text-dark fs-12">{act.action}</span>
                          <span className="badge bg-white text-secondary border" style={{ fontSize: '10px' }}>
                            {act.by}
                          </span>
                        </div>
                        <div className="text-secondary fs-12 mt-0.5">{act.detail}</div>
                        <div className="text-muted mt-1" style={{ fontSize: '10.5px' }}>
                          <i className="ti ti-clock me-1"></i>
                          {act.timestamp}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Conversation between Cutting & Stitching */}
          <div className="card border-0 shadow-sm rounded-4 bg-white">
            <div className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
              <h6 className="fw-bold text-dark mb-0 fs-14">
                <i className="ti ti-messages me-1.5 text-primary"></i>
                {roleView === 'stitching'
                  ? 'बातचीत • Conversation (Cutting)'
                  : 'बातचीत • Conversation (Stitching)'}
              </h6>
              <button
                type="button"
                className="btn btn-outline-primary btn-xs px-2.5 py-1 fw-semibold"
                onClick={() => setShowMsgInput((p) => !p)}
              >
                + Add
              </button>
            </div>
            <div className="card-body p-3">
              {showMsgInput && (
                <div className="mb-3 d-flex gap-2">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Write a note..."
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMsg()}
                  />
                  <button type="button" className="btn btn-primary btn-sm px-3" onClick={handleSendMsg}>
                    Send
                  </button>
                </div>
              )}
              {(challan.conversation || []).length === 0 ? (
                <div className="text-muted fs-12 text-center py-3">No messages yet.</div>
              ) : (
                <div className="d-flex flex-column gap-2.5" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                  {(challan.conversation || []).map((c) => (
                    <div key={c.id} className="p-2.5 rounded-3 bg-light border">
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <span className="fw-bold text-dark fs-11">{c.senderRole}</span>
                        <span className="text-muted" style={{ fontSize: '10px' }}>
                          {c.timestamp}
                        </span>
                      </div>
                      <div className="text-dark fs-12">{c.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* MODAL 1: Pull Back Confirmation */}
      {showPullBackModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <h5 className="fw-bold text-dark mb-2">Pull back Challan {challan.challanNo}?</h5>
              <p className="text-secondary fs-13 mb-4">
                This challan will be removed from Stitching&apos;s queue and returned to your{' '}
                <strong>Saved Challans (Draft)</strong>. Allowed only before work starts.
              </p>
              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border px-3" onClick={() => setShowPullBackModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-warning fw-semibold px-4"
                  onClick={() => {
                    onPullBack(challan.id);
                    setShowPullBackModal(false);
                  }}
                >
                  Pull Back to Saved
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Re-send to Stitching */}
      {showResendModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <h5 className="fw-bold text-dark mb-2">Re-send to Stitching</h5>
              <p className="text-muted fs-12 mb-3">Add an optional reply explaining what was fixed.</p>
              <textarea
                rows={3}
                className="form-control mb-3"
                placeholder="Reply / what you fixed (optional)..."
                value={resendReply}
                onChange={(e) => setResendReply(e.target.value)}
              />
              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border px-3" onClick={() => setShowResendModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary fw-semibold px-4"
                  style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  onClick={() => {
                    onResendToStitching(challan.id, resendReply.trim());
                    setShowResendModal(false);
                  }}
                >
                  Re-send
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Reject / Send Back to Cutting */}
      {showRejectModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <h5 className="fw-bold text-danger mb-2">Send Back to Cutting</h5>
              <p className="text-muted fs-12 mb-3">Please enter the reason for returning this challan.</p>
              <textarea
                rows={3}
                className="form-control mb-3"
                placeholder="Reason (required)..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border px-3" onClick={() => setShowRejectModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger fw-semibold px-4"
                  disabled={!rejectReason.trim()}
                  onClick={() => {
                    onSendBackToCutting(challan.id, rejectReason.trim());
                    setShowRejectModal(false);
                  }}
                >
                  Send Back
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Assign Work to Worker */}
      {showAssignModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="fw-bold text-dark mb-0">Assign Work to a Worker</h5>
                <button type="button" className="btn-close" onClick={() => setShowAssignModal(false)}></button>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-5">
                  <label className="form-label fs-12 fw-semibold">Size</label>
                  <select
                    className="form-select"
                    value={activeAssignSizeObj?.size || ''}
                    onChange={(e) => setAssignSize(e.target.value)}
                  >
                    {pendingAssignSizes.map((s) => (
                      <option key={s.size} value={s.size}>
                        {s.size} ({s.pendingAssign} left)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-3 text-center">
                  <label className="form-label fs-11 text-muted mb-1">Total Pcs</label>
                  <div className="fw-bold fs-16 text-dark">{activeAssignSizeObj?.total || 0}</div>
                </div>
                <div className="col-4 text-center">
                  <label className="form-label fs-11 text-muted mb-1">Pending</label>
                  <div className="fw-bold fs-16 text-primary">{activeAssignSizeObj?.pendingAssign || 0}</div>
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label fs-12 fw-semibold">Worker (from Worker Master)</label>
                <select
                  className="form-select"
                  value={assignWorkerName}
                  onChange={(e) => setAssignWorkerName(e.target.value)}
                >
                  <option value="">-- Select Worker --</option>
                  {workers.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-4">
                <label className="form-label fs-12 fw-semibold">
                  Qty to Assign (max {activeAssignSizeObj?.pendingAssign || 0})
                </label>
                <input
                  type="number"
                  min={1}
                  max={activeAssignSizeObj?.pendingAssign || 0}
                  className="form-control"
                  placeholder={`Enter qty (1 - ${activeAssignSizeObj?.pendingAssign || 0})`}
                  value={assignQty}
                  onChange={(e) => setAssignQty(e.target.value)}
                />
              </div>

              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border px-3" onClick={() => setShowAssignModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary fw-semibold px-4"
                  style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  disabled={
                    !assignWorkerName.trim() ||
                    !(parseInt(assignQty, 10) > 0) ||
                    parseInt(assignQty, 10) > (activeAssignSizeObj?.pendingAssign || 0)
                  }
                  onClick={handleConfirmAssign}
                >
                  <i className="ti ti-user-plus me-1"></i> Assign Worker
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Edit Assignment */}
      {editingAssign && (() => {
        const szObj = metrics.perSize.find((s) => s.size === editingAssign.size);
        const maxAllowed = (Number(editingAssign.assignedQty) || 0) + (szObj ? szObj.pendingAssign : 0);
        const minAllowed = (Number(editingAssign.okReceived) || 0) + (Number(editingAssign.rejectReceived) || 0);
        return (
          <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
                <h5 className="fw-bold text-dark mb-1">
                  Edit Assignment &bull; Size {editingAssign.size}
                </h5>
                <div className="text-muted fs-12 mb-3">Worker: {editingAssign.worker}</div>
                <label className="form-label fs-12 fw-semibold">
                  Assigned Qty ({minAllowed} - {maxAllowed}) — 0 = take pieces back
                </label>
                <input
                  type="number"
                  min={minAllowed}
                  max={maxAllowed}
                  className="form-control mb-3"
                  value={editAssignQty}
                  onChange={(e) => setEditAssignQty(e.target.value)}
                />
                <div className="d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-light border px-3" onClick={() => setEditingAssign(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary fw-semibold px-4"
                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                    disabled={
                      editAssignQty === '' ||
                      parseInt(editAssignQty, 10) < minAllowed ||
                      parseInt(editAssignQty, 10) > maxAllowed
                    }
                    onClick={() => {
                      onEditAssignment(challan.id, editingAssign.id, parseInt(editAssignQty, 10) || 0);
                      setEditingAssign(null);
                    }}
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL 6: Receive from Worker */}
      {showReceiveModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="fw-bold text-dark mb-0">Receive from Worker</h5>
                <button type="button" className="btn-close" onClick={() => setShowReceiveModal(false)}></button>
              </div>

              <div className="mb-3">
                <label className="form-label fs-12 fw-semibold">Worker</label>
                <select
                  className="form-select"
                  value={receiveWorker}
                  onChange={(e) => {
                    const nextW = e.target.value;
                    setReceiveWorker(nextW);
                    const nextSizes = workersWithPendingPieces.get(nextW) || [];
                    setReceiveSize(nextSizes[0]?.size || '');
                  }}
                >
                  {receiveWorkerList.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label fs-12 fw-semibold">Size</label>
                <select
                  className="form-select"
                  value={receiveSize}
                  onChange={(e) => setReceiveSize(e.target.value)}
                >
                  {receiveSizeOptions.map((a) => (
                    <option key={a.id} value={a.size}>
                      {a.size} &bull; {a.left} left
                    </option>
                  ))}
                </select>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-6">
                  <label className="form-label fs-12 fw-semibold text-success">OK Pcs</label>
                  <input
                    type="number"
                    min={0}
                    max={selectedReceiveAssignment?.left || 0}
                    className="form-control"
                    placeholder="0"
                    value={receiveOkQty}
                    onChange={(e) => setReceiveOkQty(e.target.value)}
                  />
                </div>
                <div className="col-6">
                  <label className="form-label fs-12 fw-semibold text-danger">Reject Pcs</label>
                  <input
                    type="number"
                    min={0}
                    max={selectedReceiveAssignment?.left || 0}
                    className="form-control"
                    placeholder="0"
                    value={receiveRejectQty}
                    onChange={(e) => setReceiveRejectQty(e.target.value)}
                  />
                </div>
              </div>

              {Number(receiveRejectQty) > 0 && (
                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold text-danger">
                    Reason for rejected pieces *
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. no front, stitching defect..."
                    value={receiveRejectReason}
                    onChange={(e) => setReceiveRejectReason(e.target.value)}
                  />
                </div>
              )}

              <div className="d-flex justify-content-between align-items-center mt-2">
                <div className="fw-bold text-dark fs-14">
                  Received: {(parseInt(receiveOkQty, 10) || 0) + (parseInt(receiveRejectQty, 10) || 0)} /{' '}
                  {selectedReceiveAssignment?.left || 0}
                </div>
                <div className="d-flex gap-2">
                  <button type="button" className="btn btn-light border px-3" onClick={() => setShowReceiveModal(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-success fw-semibold px-4"
                    disabled={
                      !selectedReceiveAssignment ||
                      (parseInt(receiveOkQty, 10) || 0) + (parseInt(receiveRejectQty, 10) || 0) <= 0 ||
                      (parseInt(receiveOkQty, 10) || 0) + (parseInt(receiveRejectQty, 10) || 0) >
                        (selectedReceiveAssignment?.left || 0) ||
                      (Number(receiveRejectQty) > 0 && !receiveRejectReason.trim())
                    }
                    onClick={handleConfirmReceive}
                  >
                    <i className="ti ti-check me-1"></i> Log Receipt
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: Edit Received */}
      {editingReceived && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <h5 className="fw-bold text-dark mb-1">
                Edit Received &bull; Size {editingReceived.size}
              </h5>
              <div className="text-muted fs-12 mb-3">
                Worker: {editingReceived.worker} (Assigned: {editingReceived.assignedQty})
              </div>
              <div className="row g-3 mb-3">
                <div className="col-6">
                  <label className="form-label fs-12 fw-semibold text-success">OK Pcs</label>
                  <input
                    type="number"
                    min={0}
                    max={editingReceived.assignedQty}
                    className="form-control"
                    value={editRecOk}
                    onChange={(e) => setEditRecOk(e.target.value)}
                  />
                </div>
                <div className="col-6">
                  <label className="form-label fs-12 fw-semibold text-danger">Reject Pcs</label>
                  <input
                    type="number"
                    min={0}
                    max={editingReceived.assignedQty}
                    className="form-control"
                    value={editRecReject}
                    onChange={(e) => setEditRecReject(e.target.value)}
                  />
                </div>
              </div>
              <div className="mb-3">
                <label className="form-label fs-12 fw-semibold">Reject Reason / Note</label>
                <input
                  type="text"
                  className="form-control"
                  value={editRecReason}
                  onChange={(e) => setEditRecReason(e.target.value)}
                />
              </div>
              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border px-3" onClick={() => setEditingReceived(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary fw-semibold px-4"
                  style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  disabled={
                    (parseInt(editRecOk, 10) || 0) + (parseInt(editRecReject, 10) || 0) >
                      (Number(editingReceived.assignedQty) || 0) ||
                    (Number(editRecReject) > 0 && !editRecReason.trim())
                  }
                  onClick={() => {
                    onEditReceived(challan.id, editingReceived.id, {
                      okPcs: parseInt(editRecOk, 10) || 0,
                      rejectPcs: parseInt(editRecReject, 10) || 0,
                      rejectReason: editRecReason.trim()
                    });
                    setEditingReceived(null);
                  }}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
