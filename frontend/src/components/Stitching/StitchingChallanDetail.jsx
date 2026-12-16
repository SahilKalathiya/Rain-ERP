import React, { useState, useMemo, useRef, useEffect } from 'react';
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
  'Pending acceptance': { bg: '#fef3c7', color: '#b45309', border: '#fde68a', label: 'Pending acceptance' },
  'In finishing': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'In finishing' },
  'Sent to Finishing': { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe', label: 'Sent to Finishing' }
};

/**
 * Renders a WhatsApp-style conversation card between two departments.
 */
function WhatsAppChatCard({
  title,
  peerName,
  peerInitials,
  messages = [],
  currentRole,
  value,
  onChange,
  onSend,
  className = ''
}) {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const formatMsgTime = (ts) => {
    if (!ts) return '';
    const parts = String(ts).split(',');
    return parts.length > 1 ? parts[1].trim() : ts;
  };

  return (
    <div className={`card border-0 shadow-sm rounded-4 overflow-hidden bg-white ${className}`}>
      {/* Theme-matched Header */}
      <div className="card-header bg-white border-bottom px-3 py-2.5 d-flex align-items-center justify-content-between">
        <div className="d-flex align-items-center gap-2.5">
          <div
            className="rounded-circle d-flex align-items-center justify-content-center fw-bold flex-shrink-0"
            style={{
              width: '36px',
              height: '36px',
              backgroundColor: '#2e37a4',
              color: '#ffffff',
              fontSize: '12.5px',
              letterSpacing: '0.5px'
            }}
          >
            {peerInitials}
          </div>
          <div className="lh-sm">
            <div className="fw-bold fs-13 text-dark">{peerName}</div>
            <div className="d-flex align-items-center gap-1.5 text-muted" style={{ fontSize: '11px' }}>
              <span
                className="rounded-circle d-inline-block"
                style={{ width: '6px', height: '6px', backgroundColor: '#10b981' }}
              ></span>
              <span>{title}</span>
            </div>
          </div>
        </div>
        <span
          className="badge rounded-pill fw-semibold"
          style={{
            backgroundColor: '#eef2ff',
            color: '#2e37a4',
            border: '1px solid #c7d2fe',
            fontSize: '10.5px'
          }}
        >
          {messages.length} {messages.length === 1 ? 'msg' : 'msgs'}
        </span>
      </div>

      {/* Chat Messages Area (ERP Slate/Indigo Tint) */}
      <div
        ref={scrollRef}
        className="p-3 d-flex flex-column gap-2"
        style={{
          backgroundColor: '#f8fafc',
          backgroundImage:
            'radial-gradient(rgba(46, 55, 164, 0.06) 1px, transparent 1px)',
          backgroundSize: '16px 16px',
          minHeight: '190px',
          maxHeight: '320px',
          overflowY: 'auto'
        }}
      >
        {messages.length === 0 ? (
          <div className="m-auto text-center py-4">
            <span
              className="d-inline-block px-3 py-1.5 rounded-3 fs-12 border shadow-sm"
              style={{ backgroundColor: '#ffffff', color: '#64748b', borderColor: '#e2e8f0' }}
            >
              <i className="ti ti-messages me-1" style={{ color: '#2e37a4' }}></i>
              No messages yet. Start chatting below!
            </span>
          </div>
        ) : (
          messages.map((c) => {
            const isMine =
              c.senderName === currentRole ||
              (currentRole === 'cutting' && c.senderRole === 'Cutting Supervisor') ||
              (currentRole === 'stitching' && c.senderRole === 'Stitching Supervisor') ||
              (currentRole === 'finishing' && c.senderRole === 'Finishing Supervisor');

            return (
              <div
                key={c.id}
                className={`d-flex flex-column ${isMine ? 'align-self-end' : 'align-self-start'}`}
                style={{ maxWidth: '82%' }}
              >
                <div
                  className="px-2.5 py-1.5"
                  style={{
                    backgroundColor: isMine ? '#eef2ff' : '#ffffff',
                    border: isMine ? '1px solid #c7d2fe' : '1px solid #e2e8f0',
                    borderRadius: isMine ? '12px 2px 12px 12px' : '2px 12px 12px 12px',
                    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)'
                  }}
                >
                  {!isMine && (
                    <div
                      className="fw-semibold mb-0.5"
                      style={{ fontSize: '11px', color: '#2e37a4' }}
                    >
                      {c.senderRole}
                    </div>
                  )}
                  <div
                    className="text-dark"
                    style={{
                      fontSize: '13px',
                      lineHeight: '1.38',
                      wordBreak: 'break-word',
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {c.message}
                  </div>
                  <div
                    className="d-flex align-items-center justify-content-end gap-1 mt-0.5"
                    style={{ fontSize: '10px', color: '#64748b' }}
                  >
                    <span title={c.timestamp}>{formatMsgTime(c.timestamp)}</span>
                    {isMine && (
                      <i
                        className="ti ti-checks"
                        style={{ fontSize: '13px', color: '#2e37a4', lineHeight: 1 }}
                      ></i>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Always-Ready Input Bar */}
      <div
        className="px-2.5 py-2 d-flex align-items-center gap-2 border-top bg-white"
      >
        <input
          type="text"
          className="form-control form-control-sm rounded-pill px-3 py-2 shadow-none"
          style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0', fontSize: '13px' }}
          placeholder="Type a message..."
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && value.trim()) {
              onSend();
            }
          }}
        />
        <button
          type="button"
          className="btn rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 border-0"
          style={{
            width: '36px',
            height: '36px',
            backgroundColor: value.trim() ? '#2e37a4' : '#cbd5e1',
            color: '#ffffff',
            transition: 'background-color 0.15s ease'
          }}
          disabled={!value.trim()}
          onClick={onSend}
          title="Send message"
        >
          <i className="ti ti-send fs-16"></i>
        </button>
      </div>
    </div>
  );
}

export default function StitchingChallanDetail({
  challan,
  roleView = 'cutting', // 'cutting' | 'stitching' | 'finishing'
  finishingFilter = 'garment_receiving',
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
  onSendToFinishing,
  onAcceptFinishingBatch,
  onRequestFinishingEdit,
  onResolveFinishingEdit,
  onSendForAlteration,
  onMarkAlterationReturned
}) {
  const metrics = useMemo(() => computeChallanMetrics(challan), [challan]);
  const [workers, setWorkers] = useState(() => getStitchingWorkers());

  const [showActivityLog, setShowActivityLog] = useState(false);
  const [showAlterationLog, setShowAlterationLog] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [finishingMsgText, setFinishingMsgText] = useState('');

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
  const [assignWorkerDropdownOpen, setAssignWorkerDropdownOpen] = useState(false);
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

  // Fix / Rework Rejected Modal
  const [fixRejectModal, setFixRejectModal] = useState(null);
  const [fixRejectQty, setFixRejectQty] = useState('');

  // Finishing Accept ("Check before accepting") Modal
  const [acceptModal, setAcceptModal] = useState(null);
  const [acceptQty, setAcceptQty] = useState('');
  const [acceptNotes, setAcceptNotes] = useState('');
  const [checkBrand, setCheckBrand] = useState(null);
  const [checkLot, setCheckLot] = useState(null);
  const [checkSize, setCheckSize] = useState(null);

  // Finishing Edit Request Modal
  const [editFinishingModal, setEditFinishingModal] = useState(null);
  const [editFinishingQty, setEditFinishingQty] = useState('');
  const [editFinishingNotes, setEditFinishingNotes] = useState('');

  // Send for Alteration Modal
  const [showAlterModal, setShowAlterModal] = useState(false);
  const [alterSize, setAlterSize] = useState('');
  const [alterQty, setAlterQty] = useState('');
  const [alterReason, setAlterReason] = useState('');

  // Stitching Rework -> Send to Finishing Modal
  const [reworkSendModal, setReworkSendModal] = useState(null);
  const [reworkRepairedQty, setReworkRepairedQty] = useState('');
  const [reworkRejectedQty, setReworkRejectedQty] = useState('0');
  const [reworkWorker, setReworkWorker] = useState('');

  const openReworkSendModal = (al) => {
    setReworkSendModal(al);
    setReworkRepairedQty(String(al.qty || 0));
    setReworkRejectedQty('0');
    setReworkWorker(al.worker || workers[0] || '');
  };

  const openAcceptModal = (size, type, defaultQty, isEditAccepted = false) => {
    const existingSub = isEditAccepted
      ? (challan.finishingSubmissions || []).find(
        (s) => s.size === size && s.type === type && s.status === 'accepted'
      )
      : null;
    setAcceptModal({ size, type, defaultQty, isEditAccepted });
    setAcceptQty(String(existingSub ? existingSub.qty : defaultQty));
    setAcceptNotes(existingSub?.notes || '');
    setCheckBrand(
      existingSub && typeof existingSub.brandChecked === 'boolean' ? existingSub.brandChecked : null
    );
    setCheckLot(
      existingSub && typeof existingSub.lotChecked === 'boolean' ? existingSub.lotChecked : null
    );
    setCheckSize(
      existingSub && typeof existingSub.sizeChecked === 'boolean' ? existingSub.sizeChecked : null
    );
  };

  const openEditFinishingModal = (size, batchType, oldQty) => {
    setEditFinishingModal({ size, batchType, oldQty });
    setEditFinishingQty(String(oldQty));
    setEditFinishingNotes('');
  };

  const openAlterModal = (presetSize = '') => {
    const firstSz = presetSize || metrics.perSize[0]?.size || '';
    setAlterSize(firstSz);
    setAlterQty('');
    setAlterReason('');
    setShowAlterModal(true);
  };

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
    setAssignWorkerDropdownOpen(false);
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
  };

  const handleSendFinishingMsg = () => {
    if (!finishingMsgText.trim()) return;
    onAddConversation(
      challan.id,
      {
        senderRole: roleView === 'finishing' ? 'Finishing Supervisor' : 'Stitching Supervisor',
        senderName: roleView === 'finishing' ? 'finishing' : 'stitching',
        message: finishingMsgText.trim()
      },
      'stitching_finishing'
    );
    setFinishingMsgText('');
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
                  style={{ backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe' }}
                >
                  Challan {challan.challanNo}
                </span>
                <span
                  className="badge fw-semibold px-2.5 py-1 fs-12"
                  style={{ backgroundColor: badge.bg, color: badge.color, border: `1px solid ${badge.border}` }}
                >
                  {badge.label}
                </span>
                {roleView === 'finishing' && (
                  <span
                    className="badge fw-semibold px-2.5 py-1 fs-12"
                    style={{ backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}
                  >
                    <i className="ti ti-building me-1"></i>
                    {challan.jobWorkerType || 'In-House'}
                  </span>
                )}
              </div>
              <div className="text-muted fs-13 mt-1">
                <i className="ti ti-shirt me-1 text-primary"></i>
                {challan.article} &bull; {challan.colour} &bull; Lot {challan.lot}
                {challan.brand ? ` • ${challan.brand}` : ''}
                {challan.date ? ` • ${challan.date}` : ''}
              </div>
            </div>
          </div>

          {roleView === 'finishing' ? (
            <div className="d-flex align-items-center gap-2">
              <div
                className="px-3 py-2 rounded-3 text-end"
                style={{ backgroundColor: '#eef2ff', border: '1px solid #c7d2fe' }}
              >
                <div className="text-muted fs-10 fw-bold text-uppercase">
                  {roleView === 'finishing' ? 'Sent to Finishing' : 'Total Challan'}
                </div>
                <div className="fw-bold fs-16" style={{ color: '#2e37a4' }}>
                  {metrics.okReceived > 0 ? metrics.okReceived : metrics.totalQty} Pcs
                </div>
              </div>
            </div>
          ) : (
            /* Contextual Action Buttons */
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
          )}
        </div>
      </div>

      {/* Main 2-Column Content */}
      <div className="row g-4">
        {/* Left Column: KPIs, Finishing Banner, Size Breakdown */}
        <div className="col-lg-8">
          {/* KPI Tiles */}
          {roleView === 'finishing' ? (
            <div className="row g-3 mb-4">
              <div className="col-6 col-md-3">
                <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                  <div className="card-body p-3">
                    <div className="text-muted fs-11 fw-semibold">कुल पीस &bull; Total Qty</div>
                    <div className="fs-20 fw-bold text-dark mt-1">{metrics.totalQty} pcs</div>
                  </div>
                </div>
              </div>
              <div className="col-6 col-md-3">
                <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                  <div className="card-body p-3">
                    <div className="text-muted fs-11 fw-semibold">ठीक प्राप्त &bull; OK Accepted</div>
                    <div className="fs-20 fw-bold text-success mt-1">{metrics.finishingAcceptedOk} pcs</div>
                  </div>
                </div>
              </div>
              <div className="col-6 col-md-3">
                <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                  <div className="card-body p-3">
                    <div className="text-muted fs-11 fw-semibold">रिजेक्ट &bull; Rejected</div>
                    <div className="fs-20 fw-bold text-danger mt-1">{metrics.finishingAcceptedReject} pcs</div>
                  </div>
                </div>
              </div>
              <div className="col-6 col-md-3">
                <div className="card border-0 shadow-sm rounded-3 h-100 bg-white">
                  <div className="card-body p-3">
                    <div className="text-muted fs-11 fw-semibold">अल्टर &bull; Alteration</div>
                    <div className="fs-20 fw-bold text-primary mt-1">{metrics.totalAlter} pcs</div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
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
          )}

          {/* Rate / Piece & Job Workers Info Bar */}
          {roleView !== 'finishing' && (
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
          )}

          {/* Finishing Master Acknowledgement Banner */}
          {roleView !== 'finishing' &&
            metrics.totalReceived > 0 &&
            (!['Pending acceptance', 'In finishing', 'Sent to Finishing'].includes(challan.status) ||
              (challan.sentToFinishingPcs != null && metrics.okReceived > Number(challan.sentToFinishingPcs))) && (
            <div
              className="alert border-0 shadow-sm rounded-4 mb-4"
              style={{ backgroundColor: '#ecfdf5', borderLeft: '4px solid #16a34a' }}
            >
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
                <div>
                  <div className="fw-bold text-success fs-14">
                    <i className="ti ti-package-check me-1.5"></i>
                    {metrics.totalReceived} पीस मेरे पास हैं
                  </div>
                  <div className="text-muted fs-12 mt-0.5">
                    {challan.status === 'Sent to Finishing'
                      ? 'Dispatched to Finishing Master for acknowledgement'
                      : `${metrics.okReceived} फिनिशिंग को देने बाकी • ${metrics.rejectReceived} रिजेक्ट (ख़राब)`}
                  </div>
                </div>
                {roleView === 'stitching' &&
                  (challan.status !== 'Sent to Finishing' || metrics.okReceived > (Number(challan.sentToFinishingPcs) || 0)) &&
                  metrics.okReceived > 0 &&
                  onSendToFinishing && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm px-3 fw-semibold"
                      onClick={() => onSendToFinishing(challan.id)}
                    >
                      <i className="ti ti-arrow-right me-1"></i> Send to Finishing ({metrics.okReceived} pcs)
                    </button>
                  )}
              </div>
              <div className="d-flex flex-wrap gap-2 mt-2.5 pt-2 border-top" style={{ borderColor: '#bbf7d0' }}>
                {metrics.perSize
                  .filter((sz) => sz.received > 0)
                  .map((sz) => (
                    <span
                      key={sz.size}
                      className="badge bg-white text-dark border px-2.5 py-1.5 fs-12 fw-semibold"
                      style={{ borderColor: '#a7f3d0' }}
                    >
                      <strong className="me-1">{sz.size}</strong>
                      <span>{sz.received} पीस</span>
                      {sz.okReceived > 0 && <span className="text-success ms-1">&bull; {sz.okReceived} ठीक</span>}
                      {sz.rejectReceived > 0 && <span className="text-danger ms-1">&bull; {sz.rejectReceived} रिजेक्ट</span>}
                    </span>
                  ))}
              </div>
            </div>
          )}

          {/* Pending Finishing Edit Approvals Banner */}
          {(challan.finishingEditRequests || []).some((r) => r.status === 'pending') && (
            <div
              className="card border-0 shadow-sm rounded-4 mb-4"
              style={{ backgroundColor: '#fdf2f8', borderLeft: '4px solid #db2777' }}
            >
              <div className="card-body p-3 px-4">
                <div className="fw-bold fs-14 mb-2" style={{ color: '#be185d' }}>
                  <i className="ti ti-list-check me-1.5"></i>
                  फिनिशिंग एडिट — मंज़ूरी &bull; Finishing Edit Approval
                </div>
                <div className="d-flex flex-column gap-2">
                  {(challan.finishingEditRequests || [])
                    .filter((r) => r.status === 'pending')
                    .map((req) => (
                      <div
                        key={req.id}
                        className="bg-white rounded-3 p-2.5 px-3 border d-flex flex-wrap align-items-center justify-content-between gap-2"
                      >
                        <div className="fs-13">
                          <span className="badge bg-light text-dark border me-2">{req.size}</span>
                          <span className="fw-semibold text-dark text-uppercase me-2">{req.batchType}</span>
                          <span className="text-muted">
                            {req.oldQty} &rarr; <strong className="text-primary">{req.newQty} pcs</strong>
                          </span>
                          {req.notes && <span className="text-muted fs-12 ms-2">({req.notes})</span>}
                        </div>
                        {onResolveFinishingEdit && (
                          <div className="d-flex gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger px-2.5 py-1 fs-12"
                              onClick={() => onResolveFinishingEdit(challan.id, req.id, 'rejected')}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-success px-2.5 py-1 fs-12 fw-semibold"
                              onClick={() => onResolveFinishingEdit(challan.id, req.id, 'approved')}
                            >
                              <i className="ti ti-check me-1"></i> Approve
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* Size × Quantity Breakdown */}
          <div className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden">
            <div className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
              <h6 className="fw-bold text-dark mb-0 fs-15">
                {roleView === 'finishing' ? 'Size × Quantity' : 'Size × Quantity & Worker Allocation'}
              </h6>
              <span className="badge bg-light text-secondary border fs-12">
                {metrics.perSize.length} Sizes &bull; {metrics.totalQty} Pcs
              </span>
            </div>
            <div className="card-body p-4">
              {/* Total Summary Bar (कुल · Total) */}
              <div
                className="p-3 rounded-3 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-3"
                style={{ backgroundColor: '#eef2ff', border: '1px solid #c7d2fe' }}
              >
                <div
                  className="px-3 py-1.5 rounded-3 fw-bold fs-14"
                  style={{ backgroundColor: '#e0e7ff', color: '#3730a3' }}
                >
                  Total &bull; {roleView === 'finishing' && metrics.okReceived > 0 ? metrics.okReceived : metrics.totalQty}
                </div>
                <div className="d-flex flex-wrap align-items-center gap-4 text-center">
                  <div>
                    <div className="fw-bold text-success fs-16">
                      {roleView === 'finishing' ? metrics.finishingAcceptedOk : metrics.netOkReceived}
                    </div>
                    <div className="text-muted fs-11">OK</div>
                  </div>
                  <div>
                    <div className="fw-bold text-danger fs-16">
                      {roleView === 'finishing' ? metrics.finishingAcceptedReject : metrics.rejectReceived}
                    </div>
                    <div className="text-muted fs-11">Rej</div>
                  </div>
                  <div>
                    <div className="fw-bold text-dark fs-16">
                      {roleView === 'finishing' ? metrics.finishingAcceptedTotal : metrics.netTotalReceived}
                    </div>
                    <div className="text-muted fs-11">Total Received</div>
                  </div>
                  <div>
                    <div className="fw-bold text-warning fs-16">
                      {roleView === 'finishing'
                        ? Math.max(0, (metrics.okReceived > 0 ? metrics.okReceived : metrics.totalQty) - metrics.finishingAcceptedOk)
                        : metrics.totalPending}
                    </div>
                    <div className="text-muted fs-11">Pend</div>
                  </div>
                  <div>
                    <div className="fw-bold text-primary fs-16">{metrics.totalAlter}</div>
                    <div className="text-muted fs-11">Alter</div>
                  </div>
                </div>
              </div>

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
                          style={{ backgroundColor: '#e0e7ff', color: '#3730a3', border: '1px solid #c7d2fe' }}
                        >
                          {sz.size}&bull;{sz.total}
                        </span>
                      </div>

                      <div className="d-flex flex-wrap align-items-center gap-3 text-center">
                        <div>
                          <div className="fw-bold text-success fs-14">
                            {roleView === 'finishing' ? sz.acceptedOk : sz.netOkReceived}
                          </div>
                          <div className="text-muted" style={{ fontSize: '10px' }}>OK</div>
                        </div>
                        <div>
                          <div className="fw-bold text-danger fs-14">
                            {roleView === 'finishing' ? sz.acceptedReject : sz.rejectReceived}
                          </div>
                          <div className="text-muted" style={{ fontSize: '10px' }}>Rej</div>
                        </div>
                        <div>
                          <div className="fw-bold text-dark fs-14">
                            {roleView === 'finishing' ? sz.finishingAcceptedTotal : sz.netReceived}
                          </div>
                          <div className="text-muted" style={{ fontSize: '10px' }}>Total Received</div>
                        </div>
                        <div>
                          <div className="fw-bold text-warning fs-14">
                            {roleView === 'finishing'
                              ? Math.max(0, (sz.okReceived > 0 ? sz.okReceived : sz.total) - sz.acceptedOk)
                              : sz.pendingTotal}
                          </div>
                          <div className="text-muted" style={{ fontSize: '10px' }}>Pend</div>
                        </div>
                        <div>
                          <div className="fw-bold text-primary fs-14">{sz.alterQty}</div>
                          <div className="text-muted" style={{ fontSize: '10px' }}>Alter</div>
                        </div>
                      </div>

                      <div className="d-flex flex-wrap align-items-center gap-2">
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

                    {/* Finishing Piece Submission / Acknowledgement Rows */}
                    {roleView === 'finishing' && (sz.okReceived > 0 || sz.rejectReceived > 0 || sz.alterQty > 0 || sz.alterReturnedQty > 0 || sz.acceptedAlterFixed > 0) && (
                      <div className="d-flex flex-column gap-2 my-2 pt-2 border-top">
                        {sz.alterQty > 0 && (
                          <div
                            className="d-flex align-items-center justify-content-between px-3 py-2 rounded-3 border"
                            style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a' }}
                          >
                            <div className="fs-13">
                              <strong style={{ color: '#b45309' }}>{sz.alterQty}</strong>{' '}
                              <span className="text-dark fw-medium">पीस अल्टरेशन में &middot; रीवर्क बाकी</span>
                            </div>
                            <span className="badge bg-warning-subtle text-warning-emphasis border fs-11">
                              In Alteration
                            </span>
                          </div>
                        )}
                        {sz.pendingOkToSubmit > 0 && (
                          <div className="d-flex align-items-center justify-content-between bg-white px-3 py-2 rounded-3 border">
                            <div className="fs-13">
                              <strong className="text-success">{sz.pendingOkToSubmit}</strong>{' '}
                              <span className="text-dark fw-medium">OK पीस &middot; जमा करें</span>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              <button
                                type="button"
                                className="btn btn-success btn-sm px-2.5 py-1"
                                title="Accept / Submit OK pieces"
                                onClick={() => openAcceptModal(sz.size, 'ok', sz.pendingOkToSubmit)}
                              >
                                <i className="ti ti-check fs-15"></i>
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm px-2.5 py-1"
                                style={{ border: '1px solid #7c3aed', color: '#7c3aed', backgroundColor: '#f5f3ff' }}
                                title="Check & Edit before accepting"
                                onClick={() => openAcceptModal(sz.size, 'ok', sz.pendingOkToSubmit, false)}
                              >
                                <i className="ti ti-adjustments-horizontal fs-15"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {sz.acceptedOk > 0 && (
                          <div className="d-flex align-items-center justify-content-between bg-white px-3 py-2 rounded-3 border">
                            <div className="fs-13">
                              <strong className="text-success">{sz.acceptedOk}</strong>{' '}
                              <span className="text-muted">OK पीस &middot; जमा किया</span>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              <span
                                className="btn btn-sm px-2.5 py-1 disabled"
                                style={{ backgroundColor: '#bbf7d0', color: '#15803d', border: 'none' }}
                              >
                                <i className="ti ti-check fs-15"></i>
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm px-2.5 py-1"
                                style={{ border: '1px solid #7c3aed', color: '#7c3aed', backgroundColor: '#f5f3ff' }}
                                title="Edit Accepted Batch"
                                onClick={() => openAcceptModal(sz.size, 'ok', sz.acceptedOk, true)}
                              >
                                <i className="ti ti-adjustments-horizontal fs-15"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {sz.pendingRejectToSubmit > 0 && (
                          <div className="d-flex align-items-center justify-content-between bg-white px-3 py-2 rounded-3 border">
                            <div className="fs-13">
                              <strong className="text-danger">{sz.pendingRejectToSubmit}</strong>{' '}
                              <span className="text-dark fw-medium">रिजेक्ट पीस &middot; जमा करें</span>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              <button
                                type="button"
                                className="btn btn-success btn-sm px-2.5 py-1"
                                title="Accept / Submit Reject pieces"
                                onClick={() => openAcceptModal(sz.size, 'reject', sz.pendingRejectToSubmit)}
                              >
                                <i className="ti ti-check fs-15"></i>
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm px-2.5 py-1"
                                style={{ border: '1px solid #7c3aed', color: '#7c3aed', backgroundColor: '#f5f3ff' }}
                                title="Check & Edit before accepting"
                                onClick={() => openAcceptModal(sz.size, 'reject', sz.pendingRejectToSubmit, false)}
                              >
                                <i className="ti ti-adjustments-horizontal fs-15"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {sz.acceptedReject > 0 && (
                          <div className="d-flex align-items-center justify-content-between bg-white px-3 py-2 rounded-3 border">
                            <div className="fs-13">
                              <strong className="text-danger">{sz.acceptedReject}</strong>{' '}
                              <span className="text-muted">रिजेक्ट पीस &middot; जमा किया</span>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              <span
                                className="btn btn-sm px-2.5 py-1 disabled"
                                style={{ backgroundColor: '#bbf7d0', color: '#15803d', border: 'none' }}
                              >
                                <i className="ti ti-check fs-15"></i>
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm px-2.5 py-1"
                                style={{ border: '1px solid #7c3aed', color: '#7c3aed', backgroundColor: '#f5f3ff' }}
                                title="Edit Accepted Batch"
                                onClick={() => openAcceptModal(sz.size, 'reject', sz.acceptedReject, true)}
                              >
                                <i className="ti ti-adjustments-horizontal fs-15"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {sz.pendingAlterFixedToSubmit > 0 && (
                          <div className="d-flex align-items-center justify-content-between bg-white px-3 py-2 rounded-3 border border-warning-subtle">
                            <div className="fs-13">
                              <strong style={{ color: '#6d28d9' }}>{sz.pendingAlterFixedToSubmit}</strong>{' '}
                              <span className="text-dark fw-medium">अल्टर ठीक पीस &middot; रिवर्क से वापस आए पीस</span>
                            </div>
                            <button
                              type="button"
                              className="btn btn-success btn-sm px-2.5 py-1"
                              title="Accept Alter Fixed pieces"
                              onClick={() => openAcceptModal(sz.size, 'alter_fixed', sz.pendingAlterFixedToSubmit)}
                            >
                              <i className="ti ti-check fs-15"></i>
                            </button>
                          </div>
                        )}

                        {sz.acceptedAlterFixed > 0 && (
                          <div className="d-flex align-items-center justify-content-between bg-white px-3 py-2 rounded-3 border">
                            <div className="fs-13">
                              <strong style={{ color: '#6d28d9' }}>{sz.acceptedAlterFixed}</strong>{' '}
                              <span className="text-muted">अल्टर ठीक पीस &middot; जमा किया</span>
                            </div>
                            <span
                              className="btn btn-sm px-2.5 py-1 disabled"
                              style={{ backgroundColor: '#bbf7d0', color: '#15803d', border: 'none' }}
                            >
                              <i className="ti ti-check fs-15"></i>
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Worker assignment rows for this size (Cutting / Stitching only) */}
                    {roleView !== 'finishing' && (sz.assignments.length === 0 ? (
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
                                        {rej > 0 && (
                                          <button
                                            type="button"
                                            className="btn btn-xs text-white px-2 py-0.5 fw-semibold"
                                            style={{ backgroundColor: '#d97706', borderColor: '#d97706' }}
                                            onClick={() => {
                                              setFixRejectModal(a);
                                              setFixRejectQty(String(rej));
                                            }}
                                          >
                                            Fix Rej ({rej})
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
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Alterations to Rework (Stitching Supervisor View) */}
          {roleView === 'stitching' && (challan.alterations || []).some((a) => a.status === 'in_alteration') && (
            <div className="card border-0 shadow-sm rounded-4 bg-white mt-4 overflow-hidden">
              <div className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
                <h6 className="fw-bold text-dark mb-0 fs-15">
                  <i className="ti ti-tools me-1.5 text-warning"></i>
                  Alterations to Rework
                </h6>
                <span className="badge bg-warning-subtle text-warning-emphasis border fs-11">
                  Rework Needed &bull; रिवर्क बाकी
                </span>
              </div>
              <div className="card-body p-3 d-flex flex-column gap-2.5">
                {(challan.alterations || [])
                  .filter((a) => a.status === 'in_alteration')
                  .map((al) => (
                    <div
                      key={al.id}
                      className="p-3 rounded-3 border bg-light d-flex flex-wrap align-items-center justify-content-between gap-3"
                      style={{ borderColor: '#fde68a' }}
                    >
                      <div className="d-flex align-items-center gap-3">
                        <span
                          className="badge fw-bold px-2.5 py-1.5 fs-13"
                          style={{ backgroundColor: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }}
                        >
                          {al.size}
                        </span>
                        <div>
                          <div className="fw-bold text-dark fs-14">{al.qty} pcs need alteration</div>
                          <div className="text-muted fs-12">
                            {al.reason || 'Alteration rework'}
                            {al.sentAt ? ` • Sent ${al.sentAt}` : ''}
                          </div>
                        </div>
                      </div>
                      {onMarkAlterationReturned && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary text-white fw-semibold px-3 py-1.5"
                          style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                          onClick={() => openReworkSendModal(al)}
                        >
                          <i className="ti ti-check me-1"></i>Send to finishing
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Send for Alteration Action Bar (Finishing Garment Receiving / All Only) */}
          {roleView === 'finishing' && finishingFilter !== 'alteration' && onSendForAlteration && (
            <div className="mt-4">
              <button
                type="button"
                className="btn btn-primary w-100 py-3 fw-bold fs-14 text-white rounded-3 shadow-sm d-flex align-items-center justify-content-center gap-2"
                style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                onClick={() => openAlterModal()}
              >
                <i className="ti ti-tool fs-18"></i>
                <span>अल्टर में भेजें &bull; Send for alteration</span>
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Activity Log & Alteration / Conversation */}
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

          {roleView === 'finishing' ? (
            /* Alteration Activity Log (Finishing View) */
            <div className="card border-0 shadow-sm rounded-4 bg-white">
              <div
                className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between"
                style={{ cursor: 'pointer' }}
                onClick={() => setShowAlterationLog((p) => !p)}
              >
                <h6 className="fw-bold text-dark mb-0 fs-14">
                  <i className="ti ti-tools me-1.5 text-warning"></i>
                  अल्टरेशन लॉग &bull; Alteration Log ({(challan.alterationLog || []).length})
                </h6>
                <i className={`ti ti-chevron-${showAlterationLog ? 'up' : 'down'} text-muted`}></i>
              </div>
              {showAlterationLog && (
                <div className="card-body p-3" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                  {(challan.alterations || []).filter((a) => a.status === 'in_alteration').length > 0 && (
                    <div className="mb-3">
                      <div className="text-muted fs-11 fw-bold text-uppercase mb-1.5">Currently in Alteration</div>
                      <div className="d-flex flex-column gap-1.5">
                        {(challan.alterations || [])
                          .filter((a) => a.status === 'in_alteration')
                          .map((al) => (
                            <div
                              key={al.id}
                              className="d-flex align-items-center justify-content-between p-2 rounded-2 bg-warning-subtle border border-warning-subtle"
                            >
                              <div className="fs-12">
                                <strong>{al.size}</strong> &bull; {al.qty} pcs{al.reason ? ` (${al.reason})` : ''}
                              </div>
                              {onMarkAlterationReturned && (
                                <button
                                  type="button"
                                  className="btn btn-xs btn-success px-2 py-0.5 fs-11 fw-semibold"
                                  onClick={() => onMarkAlterationReturned(challan.id, al.id)}
                                >
                                  Rework Done
                                </button>
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                  {(challan.alterationLog || []).length === 0 ? (
                    <div className="text-muted fs-12 text-center py-3">कोई अल्टरेशन लॉग नहीं &bull; No alteration logs.</div>
                  ) : (
                    <div className="d-flex flex-column gap-2">
                      {(challan.alterationLog || []).map((act) => (
                        <div
                          key={act.id}
                          style={{
                            borderLeft: '3px solid #d97706',
                            backgroundColor: '#fffbeb',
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
          ) : (
            /* Conversation between Cutting & Stitching */
            <WhatsAppChatCard
              title={
                roleView === 'stitching'
                  ? `बातचीत • Conversation (Cutting) • ${challan.challanNo}`
                  : `बातचीत • Conversation (Stitching) • ${challan.challanNo}`
              }
              peerName={roleView === 'stitching' ? 'Cutting Supervisor' : 'Stitching Supervisor'}
              peerInitials={roleView === 'stitching' ? 'CS' : 'SS'}
              messages={challan.conversation || []}
              currentRole={roleView}
              value={msgText}
              onChange={setMsgText}
              onSend={handleSendMsg}
            />
          )}

          {/* Conversation between Stitching & Finishing */}
          {(roleView === 'finishing' || roleView === 'stitching') && (
            <WhatsAppChatCard
              className="mt-4"
              title={
                roleView === 'finishing'
                  ? `बातचीत • Conversation (Stitching) • ${challan.challanNo}`
                  : `बातचीत • Conversation (Finishing) • ${challan.challanNo}`
              }
              peerName={roleView === 'finishing' ? 'Stitching Supervisor' : 'Finishing Supervisor'}
              peerInitials={roleView === 'finishing' ? 'SS' : 'FS'}
              messages={challan.finishingConversation || []}
              currentRole={roleView}
              value={finishingMsgText}
              onChange={setFinishingMsgText}
              onSend={handleSendFinishingMsg}
            />
          )}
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

              <div className="mb-3 position-relative">
                <label className="form-label fs-12 fw-semibold">Worker &mdash; type to search</label>
                <div className="position-relative">
                  <i
                    className="ti ti-search text-muted"
                    style={{
                      position: 'absolute',
                      left: '11px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      fontSize: '14px',
                      pointerEvents: 'none'
                    }}
                  />
                  <input
                    type="text"
                    className="form-control"
                    style={{ paddingLeft: '34px', paddingRight: '34px' }}
                    placeholder="Worker — type to search..."
                    value={assignWorkerSearch}
                    onFocus={() => setAssignWorkerDropdownOpen(true)}
                    onClick={() => setAssignWorkerDropdownOpen(true)}
                    onChange={(e) => {
                      setAssignWorkerSearch(e.target.value);
                      setAssignWorkerDropdownOpen(true);
                      if (assignWorkerName && e.target.value.trim().toLowerCase() !== assignWorkerName.toLowerCase()) {
                        setAssignWorkerName('');
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-muted"
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)'
                    }}
                    onClick={() => setAssignWorkerDropdownOpen((p) => !p)}
                    tabIndex={-1}
                  >
                    <i className={`ti ti-chevron-${assignWorkerDropdownOpen ? 'up' : 'down'} fs-15`}></i>
                  </button>
                </div>
                {assignWorkerDropdownOpen && (
                  <div
                    className="position-absolute start-0 w-100 mt-1 border rounded-3 bg-white shadow-lg p-1.5 d-flex flex-column gap-1"
                    style={{ maxHeight: '180px', overflowY: 'auto', borderColor: '#cbd5e1', zIndex: 1080 }}
                  >
                    {filteredWorkers.length === 0 ? (
                      <div className="text-muted fs-12 text-center py-2">
                        No matching worker found.
                        {assignWorkerSearch.trim() && (
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 ms-1 fw-bold"
                            onClick={() => {
                              const added = saveStitchingWorker(assignWorkerSearch.trim());
                              setWorkers(added);
                              setAssignWorkerName(assignWorkerSearch.trim());
                              setAssignWorkerDropdownOpen(false);
                            }}
                          >
                            + Add &quot;{assignWorkerSearch.trim()}&quot;
                          </button>
                        )}
                      </div>
                    ) : (
                      filteredWorkers.map((w) => {
                        const isPicked = assignWorkerName === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => {
                              setAssignWorkerName(w);
                              setAssignWorkerSearch(w);
                              setAssignWorkerDropdownOpen(false);
                            }}
                            className={`btn btn-sm border-0 text-start justify-content-between d-flex align-items-center px-2.5 py-1.5 rounded-2 ${isPicked ? 'bg-success-subtle text-success fw-bold' : 'btn-light bg-transparent text-dark'
                              }`}
                          >
                            <span>{w}</span>
                            {isPicked && <i className="ti ti-circle-check fs-16 text-success"></i>}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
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

      {/* MODAL 8: Check before accepting (Finishing Piece Verification) */}
      {acceptModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1070 }}>
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '400px' }}>
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <h4 className="fw-bold text-dark mb-1">
                {acceptModal.size} &mdash; {acceptModal.defaultQty}
              </h4>
              <div className="text-muted fs-13 mb-3">
                {acceptModal.type === 'alter_fixed'
                  ? 'अल्टर ठीक पीस · रिवर्क से वापस आए पीस'
                  : acceptModal.type === 'reject'
                    ? 'रिजेक्ट पीस · जमा करें'
                    : 'OK पीस · जमा करें'}
              </div>

              <div className="fw-semibold text-secondary fs-13 mb-2">
                Check before accepting &middot; स्वीकार से पहले जाँचें
              </div>

              <div className="d-flex flex-column gap-2 pb-3 mb-3 border-bottom">
                {[
                  { label: 'Brand', val: challan.brand || '—', ok: checkBrand, setOk: setCheckBrand },
                  { label: 'Lot', val: challan.lot ? `Lot ${challan.lot}` : '—', ok: checkLot, setOk: setCheckLot },
                  { label: 'Size', val: acceptModal.size, ok: checkSize, setOk: setCheckSize }
                ].map((row) => (
                  <div key={row.label} className="d-flex align-items-center justify-content-between">
                    <div>
                      <div className="text-muted fs-11">{row.label}</div>
                      <div className="fw-bold text-dark fs-14">{row.val}</div>
                    </div>
                    <div className="d-flex gap-2">
                      <button
                        type="button"
                        className={`btn btn-sm px-3 py-1.5 rounded-3 ${row.ok === true ? 'btn-success' : 'btn-outline-success bg-white'}`}
                        onClick={() => row.setOk(row.ok === true ? null : true)}
                      >
                        <i className="ti ti-check fs-16"></i>
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm px-3 py-1.5 rounded-3 ${row.ok === false ? 'btn-danger' : 'btn-outline-danger bg-white'}`}
                        onClick={() => row.setOk(row.ok === false ? null : false)}
                      >
                        <i className="ti ti-x fs-16"></i>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mb-2">
                <label className="form-label fs-12 text-muted mb-1">Quantity &middot; मात्रा</label>
                <input
                  type="number"
                  min={1}
                  max={acceptModal.defaultQty}
                  className="form-control form-control-lg text-center fw-bold bg-white rounded-3"
                  value={acceptQty}
                  onChange={(e) => setAcceptQty(e.target.value)}
                />
                <div className="text-muted fs-11 mt-1">
                  पूरा हिस्सा एक साथ जमा होता है — कम करने के लिए एडिट अनुरोध भेजें
                </div>
                {!acceptModal.isEditAccepted &&
                  (parseInt(acceptQty, 10) || 0) > 0 &&
                  (parseInt(acceptQty, 10) || 0) < acceptModal.defaultQty && (
                    <div
                      className="rounded-3 px-2.5 py-2 mt-2 fs-11 fw-semibold"
                      style={{ backgroundColor: '#fdf2f8', color: '#be185d', border: '1px solid #fbcfe8' }}
                    >
                      <i className="ti ti-list-check me-1"></i>
                      {acceptModal.defaultQty - (parseInt(acceptQty, 10) || 0)} पीस कम हैं &mdash; Save करने पर यह{' '}
                      <strong>फिनिशिंग एडिट — मंज़ूरी</strong> में जाएगा।
                    </div>
                  )}
              </div>

              <div className="mb-4">
                <input
                  type="text"
                  className="form-control bg-white rounded-3 py-2.5"
                  placeholder="Notes · नोट्स (optional)"
                  value={acceptNotes}
                  onChange={(e) => setAcceptNotes(e.target.value)}
                />
              </div>

              <div className="d-flex flex-wrap justify-content-end align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-light border px-3"
                  onClick={() => setAcceptModal(null)}
                >
                  Cancel
                </button>
                {onSendForAlteration && !acceptModal.isEditAccepted && (
                  <button
                    type="button"
                    className="btn btn-warning text-dark fw-semibold px-3 py-2 rounded-3"
                    disabled={(parseInt(acceptQty, 10) || 0) <= 0}
                    onClick={() => {
                      const issues = [];
                      if (checkBrand === false) issues.push('Brand mismatch');
                      if (checkLot === false) issues.push('Lot mismatch');
                      if (checkSize === false) issues.push('Size mismatch');
                      const noteStr = acceptNotes.trim();
                      const reason = [issues.join(', '), noteStr].filter(Boolean).join(' — ') || 'Sent for rework from Finishing check';
                      onSendForAlteration(challan.id, {
                        size: acceptModal.size,
                        qty: parseInt(acceptQty, 10) || 0,
                        reason
                      });
                      setAcceptModal(null);
                    }}
                  >
                    <i className="ti ti-tools me-1"></i>Send to Rework
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-success fw-semibold px-4 py-2 rounded-3"
                  disabled={
                    checkBrand === null ||
                    checkLot === null ||
                    checkSize === null ||
                    (parseInt(acceptQty, 10) || 0) <= 0
                  }
                  onClick={() => {
                    onAcceptFinishingBatch(challan.id, {
                      size: acceptModal.size,
                      type: acceptModal.type,
                      qty: parseInt(acceptQty, 10) || 0,
                      expectedQty: acceptModal.defaultQty,
                      notes: acceptNotes.trim(),
                      brandChecked: checkBrand === true,
                      lotChecked: checkLot === true,
                      sizeChecked: checkSize === true,
                      isEditAccepted: Boolean(acceptModal.isEditAccepted)
                    });
                    setAcceptModal(null);
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 9: Finishing Edit Request */}
      {editFinishingModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1070 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <h5 className="fw-bold text-dark mb-1">
                फिनिशिंग एडिट अनुरोध &bull; Finishing Edit Request
              </h5>
              <div className="text-muted fs-12 mb-3">
                Size {editFinishingModal.size} ({editFinishingModal.batchType.toUpperCase()}) &bull; Current: {editFinishingModal.oldQty} pcs
              </div>
              <div className="mb-3">
                <label className="form-label fs-12 fw-semibold">New Quantity &middot; नई मात्रा</label>
                <input
                  type="number"
                  min={0}
                  className="form-control"
                  value={editFinishingQty}
                  onChange={(e) => setEditFinishingQty(e.target.value)}
                />
              </div>
              <div className="mb-3">
                <label className="form-label fs-12 fw-semibold">Reason / Notes</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Why is this edit needed?"
                  value={editFinishingNotes}
                  onChange={(e) => setEditFinishingNotes(e.target.value)}
                />
              </div>
              <div className="d-flex justify-content-end gap-2">
                <button type="button" className="btn btn-light border px-3" onClick={() => setEditFinishingModal(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn fw-semibold px-4 text-white"
                  style={{ backgroundColor: '#db2777', borderColor: '#db2777' }}
                  disabled={editFinishingQty === '' || parseInt(editFinishingQty, 10) < 0}
                  onClick={() => {
                    onRequestFinishingEdit(challan.id, {
                      size: editFinishingModal.size,
                      batchType: editFinishingModal.batchType,
                      oldQty: editFinishingModal.oldQty,
                      newQty: parseInt(editFinishingQty, 10) || 0,
                      notes: editFinishingNotes.trim()
                    });
                    setEditFinishingModal(null);
                  }}
                >
                  Send for Approval
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 10: Send for Alteration */}
      {showAlterModal && (() => {
        const activeAlterSz = metrics.perSize.find((s) => s.size === alterSize) || metrics.perSize[0];
        const maxAlterable = Math.max(
          0,
          (activeAlterSz?.received || 0) - (activeAlterSz?.alterQty || 0) - (activeAlterSz?.alterReturnedQty || 0)
        );
        const parsedAlterQty = parseInt(alterQty, 10) || 0;
        const exceedsMax = parsedAlterQty > maxAlterable;
        return (
          <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1070 }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
                <h5 className="fw-bold text-dark mb-1">
                  अल्टर में भेजें &bull; Send for Alteration
                </h5>
                <div className="text-muted fs-12 mb-3">
                  Challan {challan.challanNo} &bull; {challan.style}
                </div>
                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold">Size</label>
                  <select
                    className="form-select"
                    value={alterSize}
                    onChange={(e) => setAlterSize(e.target.value)}
                  >
                    {metrics.perSize.map((sz) => {
                      const avail = Math.max(0, sz.received - sz.alterQty - sz.alterReturnedQty);
                      return (
                        <option key={sz.size} value={sz.size}>
                          {sz.size} (Received: {sz.received} • Available: {avail} pcs)
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label fs-12 fw-semibold mb-0">Quantity &middot; मात्रा</label>
                    <span className="text-muted fs-11 fw-semibold">Max available: {maxAlterable} pcs</span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={maxAlterable}
                    className={`form-control ${exceedsMax ? 'is-invalid' : ''}`}
                    placeholder={`Enter qty (1 - ${maxAlterable})`}
                    value={alterQty}
                    onChange={(e) => setAlterQty(e.target.value)}
                  />
                  {exceedsMax && (
                    <div className="invalid-feedback d-block fs-11">
                      Cannot send {parsedAlterQty} pcs — only {maxAlterable} received pcs available for alteration.
                    </div>
                  )}
                </div>
                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold">Alteration Reason / Notes</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Stitching loose, button missing..."
                    value={alterReason}
                    onChange={(e) => setAlterReason(e.target.value)}
                  />
                </div>
                <div className="d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-light border px-3" onClick={() => setShowAlterModal(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary fw-semibold px-4"
                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                    disabled={!alterSize || parsedAlterQty <= 0 || exceedsMax}
                    onClick={() => {
                      onSendForAlteration(challan.id, {
                        size: alterSize,
                        qty: parsedAlterQty,
                        reason: alterReason.trim()
                      });
                      setShowAlterModal(false);
                    }}
                  >
                    Send to Alteration
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {/* MODAL 11: Stitching Alteration Rework -> Send to Finishing */}
      {reworkSendModal && (() => {
        const totalBatch = Number(reworkSendModal.qty) || 0;
        const rep = Math.max(0, parseInt(reworkRepairedQty, 10) || 0);
        const rej = Math.max(0, parseInt(reworkRejectedQty, 10) || 0);
        const sum = rep + rej;
        const remaining = Math.max(0, totalBatch - sum);
        const isInvalid = sum <= 0 || sum > totalBatch;
        return (
          <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1070 }}>
            <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '420px' }}>
              <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
                <h5 className="fw-bold text-dark mb-1">
                  {reworkSendModal.size} ({totalBatch}) &middot; Send to finishing
                </h5>
                <div className="text-muted fs-12 mb-3">
                  इस बैच के {totalBatch} पीस में से कितने ठीक हुए और कितने रिजेक्ट? बाकी रिवर्क में रहेंगे।
                </div>

                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold text-dark">ठीक हुए &middot; Repaired</label>
                  <input
                    type="number"
                    min={0}
                    max={totalBatch}
                    className={`form-control ${sum > totalBatch ? 'is-invalid' : ''}`}
                    value={reworkRepairedQty}
                    onChange={(e) => setReworkRepairedQty(e.target.value)}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold text-dark">रिजेक्ट / स्क्रैप &middot; Rejected</label>
                  <input
                    type="number"
                    min={0}
                    max={totalBatch}
                    className={`form-control ${sum > totalBatch ? 'is-invalid' : ''}`}
                    value={reworkRejectedQty}
                    onChange={(e) => setReworkRejectedQty(e.target.value)}
                  />
                </div>

                {sum > totalBatch ? (
                  <div className="alert alert-danger py-2 px-3 fs-12 fw-semibold mb-3">
                    Repaired + Rejected ({sum}) cannot exceed batch qty ({totalBatch}).
                  </div>
                ) : remaining === 0 ? (
                  <div
                    className="rounded-3 px-3 py-2 mb-3 fs-12 fw-semibold"
                    style={{ backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' }}
                  >
                    <i className="ti ti-circle-check me-1"></i>
                    पूरा बैच वापस भेजा जाएगा &middot; full batch sent back
                  </div>
                ) : (
                  <div
                    className="rounded-3 px-3 py-2 mb-3 fs-12 fw-semibold"
                    style={{ backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe' }}
                  >
                    {remaining} पीस अभी भी रिवर्क में रहेंगे &middot; {remaining} pcs remain in rework
                  </div>
                )}

                <div className="mb-4">
                  <label className="form-label fs-12 fw-semibold text-dark">Worker &middot; कारीगर</label>
                  <select
                    className="form-select"
                    value={reworkWorker}
                    onChange={(e) => setReworkWorker(e.target.value)}
                  >
                    <option value="">-- Select Worker --</option>
                    {workers.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-light border px-3"
                    onClick={() => setReworkSendModal(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary fw-semibold px-4"
                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                    disabled={isInvalid}
                    onClick={() => {
                      onMarkAlterationReturned(challan.id, reworkSendModal.id, {
                        repairedQty: rep,
                        rejectedQty: rej,
                        worker: reworkWorker
                      });
                      setReworkSendModal(null);
                    }}
                  >
                    Send to finishing
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      {/* MODAL 12: Fix / Rework Rejected Pieces */}
      {fixRejectModal && (() => {
        const curOk = Number(fixRejectModal.okReceived) || 0;
        const curRej = Number(fixRejectModal.rejectReceived) || 0;
        const fixedNum = parseInt(fixRejectQty, 10) || 0;
        const invalidFix = fixedNum <= 0 || fixedNum > curRej;
        return (
          <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1070 }}>
            <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '400px' }}>
              <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
                <h5 className="fw-bold text-dark mb-1">
                  Rework / Fix Rejected &bull; Size {fixRejectModal.size}
                </h5>
                <div className="text-muted fs-12 mb-3">
                  Worker: {fixRejectModal.worker} &bull; Rejected: <strong className="text-danger">{curRej} pcs</strong>
                  {fixRejectModal.rejectReason ? ` (${fixRejectModal.rejectReason})` : ''}
                </div>
                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold text-dark">
                    Fixed / Ready OK Pieces (max {curRej})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={curRej}
                    className={`form-control ${fixedNum > curRej ? 'is-invalid' : ''}`}
                    value={fixRejectQty}
                    onChange={(e) => setFixRejectQty(e.target.value)}
                  />
                  {fixedNum > curRej && (
                    <div className="invalid-feedback d-block fs-11">
                      Cannot exceed {curRej} rejected pieces.
                    </div>
                  )}
                </div>
                <div className="p-2.5 rounded-3 bg-light border mb-3 fs-12">
                  After saving: <strong className="text-success">{curOk + Math.min(fixedNum, curRej)} OK</strong> &bull;{' '}
                  <strong className="text-danger">{Math.max(0, curRej - Math.min(fixedNum, curRej))} Rej</strong>
                </div>
                <div className="d-flex justify-content-end gap-2">
                  <button type="button" className="btn btn-light border px-3" onClick={() => setFixRejectModal(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-success fw-semibold px-4"
                    disabled={invalidFix}
                    onClick={() => {
                      onEditReceived(challan.id, fixRejectModal.id, {
                        okPcs: curOk + fixedNum,
                        rejectPcs: curRej - fixedNum,
                        rejectReason: curRej - fixedNum > 0 ? (fixRejectModal.rejectReason || '') : ''
                      });
                      setFixRejectModal(null);
                    }}
                  >
                    <i className="ti ti-check me-1"></i>Mark Fixed (OK)
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
