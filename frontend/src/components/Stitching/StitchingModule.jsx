import React, { useState, useEffect, useMemo } from 'react';
import {
  LS_STITCHING_CHALLANS,
  getInitialStitchingChallans,
  getNextChallanNumber,
  computeChallanMetrics,
  deriveAcknowledgedStatus
} from '../../data/stitchingData';
import { setStoredData } from '../../data/salesOrderData';
import StitchingChallanForm from './StitchingChallanForm';
import StitchingChallanDetail from './StitchingChallanDetail';

const STATUS_BADGE = {
  Draft: { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
  'Not Acknowledged': { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
  Rejected: { bg: '#fef2f2', color: '#dc2626', border: '#fecaca' },
  'Not Issued': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'Partly Issued': { bg: '#fefce8', color: '#a16207', border: '#fde047' },
  'Fully Issued': { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  'Pending acceptance': { bg: '#fef3c7', color: '#b45309', border: '#fde68a' },
  'In finishing': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'Sent to Finishing': { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' }
};

export default function StitchingModule({ currentRoute = '/stitching-cutting', onNavigate }) {
  const [challans, setChallans] = useState(() => getInitialStitchingChallans());
  const [roleView, setRoleView] = useState(() => {
    if (currentRoute.includes('finishing')) return 'finishing';
    if (currentRoute.includes('supervisor')) return 'stitching';
    if (currentRoute.includes('all')) return 'all';
    return 'cutting';
  });

  const [subView, setSubView] = useState('list'); // 'list' | 'form' | 'detail'
  const [selectedChallanId, setSelectedChallanId] = useState(null);
  const [editingChallan, setEditingChallan] = useState(null);

  const [cuttingFilter, setCuttingFilter] = useState('all'); // 'all' | 'Draft' | 'Rejected' | 'Not Acknowledged'
  const [stitchFilter, setStitchFilter] = useState('new_challans'); // 'new_challans' | 'rejected' | 'workers_issued' | 'worker_receiving' | 'finishing' | 'alterations'
  const [finishingFilter, setFinishingFilter] = useState('garment_receiving'); // 'garment_receiving' | 'alteration' | 'all' | 'file_transfer'
  const [unitFilter, setUnitFilter] = useState('All'); // 'All' | 'In-House' | 'Vendor'
  const [searchTerm, setSearchTerm] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    if (currentRoute.includes('finishing')) {
      setRoleView('finishing');
      setSubView('list');
    } else if (currentRoute.includes('supervisor')) {
      setRoleView('stitching');
      setSubView('list');
    } else if (currentRoute.includes('all')) {
      setRoleView('all');
      setSubView('list');
    } else if (currentRoute.includes('cutting')) {
      setRoleView('cutting');
      setSubView('list');
    }
  }, [currentRoute]);

  useEffect(() => {
    const syncFromStorage = () => setChallans(getInitialStitchingChallans());
    const handleStorage = (e) => {
      if (!e.key || e.key === LS_STITCHING_CHALLANS) {
        syncFromStorage();
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', syncFromStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', syncFromStorage);
    };
  }, []);

  const persistChallans = (nextList) => {
    setChallans(nextList);
    setStoredData(LS_STITCHING_CHALLANS, nextList);
  };

  const notify = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const nowStr = () => new Date().toLocaleString();

  // Cutting counts
  const cuttingCounts = useMemo(() => {
    return {
      saved: challans.filter((c) => c.status === 'Draft').length,
      rejected: challans.filter((c) => c.status === 'Rejected').length,
      pendingAck: challans.filter((c) => c.status === 'Not Acknowledged').length,
      all: challans.length
    };
  }, [challans]);

  // Stitching supervisor counts
  const stitchCounts = useMemo(() => {
    const newChallans = challans.filter((c) => c.status === 'Not Acknowledged');
    const rejected = challans.filter((c) => c.status === 'Rejected');
    const isAcknowledgedActive = (c) => !['Draft', 'Not Acknowledged', 'Rejected'].includes(c.status);
    const workersIssued = challans.filter((c) => {
      if (!isAcknowledgedActive(c)) return false;
      const m = computeChallanMetrics(c);
      return m.toAssign > 0 || c.status === 'Not Issued';
    });
    const workerReceiving = challans.filter((c) => {
      if (!isAcknowledgedActive(c)) return false;
      const m = computeChallanMetrics(c);
      return m.assignedQty > 0 && m.pendingFromWorker > 0;
    });
    const finishing = challans.filter((c) => {
      const m = computeChallanMetrics(c);
      const isAlreadySent = ['Pending acceptance', 'In finishing', 'Sent to Finishing'].includes(c.status);
      const hasUnsentOk = c.sentToFinishingPcs != null && m.okReceived > Number(c.sentToFinishingPcs);
      return m.okReceived > 0 && (!isAlreadySent || hasUnsentOk);
    });
    const alterations = challans.filter((c) => {
      const m = computeChallanMetrics(c);
      return m.rejectReceived > 0 || m.totalAlter > 0 || (c.alterations || []).some((a) => a.status === 'in_alteration');
    });
    const finishingEditApproval = challans.filter((c) =>
      (c.finishingEditRequests || []).some((r) => r.status === 'pending')
    );
    return {
      newChallans: newChallans.length,
      rejected: rejected.length,
      workersIssued: workersIssued.length,
      workerReceiving: workerReceiving.length,
      finishing: finishing.length,
      alterations: alterations.length,
      finishingEditApproval: finishingEditApproval.length,
      all: challans.length
    };
  }, [challans]);

  // Finishing Supervisor counts
  const finishingCounts = useMemo(() => {
    const isFinishingStage = (c) =>
      ['Pending acceptance', 'In finishing', 'Sent to Finishing'].includes(c.status) ||
      computeChallanMetrics(c).okReceived > 0;
    const garmentReceiving = challans.filter((c) => {
      const m = computeChallanMetrics(c);
      const hasPendingToAccept = m.pendingOkToSubmit > 0 || m.pendingRejectToSubmit > 0 || m.pendingAlterFixedToSubmit > 0;
      return (
        ['Pending acceptance', 'Sent to Finishing'].includes(c.status) ||
        (isFinishingStage(c) && (hasPendingToAccept || c.status !== 'In finishing'))
      );
    });
    const alteration = challans.filter((c) => {
      const m = computeChallanMetrics(c);
      return m.rejectReceived > 0 || m.totalAlter > 0 || (c.alterations || []).some((a) => a.status === 'rework_returned');
    });
    const allFinishing = challans.filter(isFinishingStage);
    const fileTransfer = challans.filter((c) => c.status === 'In finishing' || (c.finishingSubmissions || []).length > 0);
    return {
      garmentReceiving: garmentReceiving.length,
      alteration: alteration.length,
      all: allFinishing.length,
      fileTransfer: fileTransfer.length
    };
  }, [challans]);

  // Handlers: Create / Edit
  const handleSaveDraftOrUpdate = (payload) => {
    if (editingChallan && editingChallan.id) {
      const next = challans.map((c) =>
        c.id === editingChallan.id
          ? {
            ...c,
            ...payload,
            activityLog: [
              {
                id: `act-${Date.now()}`,
                action: 'Edited Challan',
                detail: `Updated details (${payload.totalQty} pcs)`,
                by: 'Cutting Department',
                timestamp: nowStr()
              },
              ...(c.activityLog || [])
            ]
          }
          : c
      );
      persistChallans(next);
      setSelectedChallanId(editingChallan.id);
      setEditingChallan(null);
      setSubView('detail');
      notify(`Saved Challan ${editingChallan.challanNo}`);
    } else {
      const challanNo = getNextChallanNumber(challans);
      const newObj = {
        id: `SC-${Date.now()}`,
        challanNo,
        ...payload,
        status: 'Draft',
        ratePerPiece: null,
        assignments: [],
        conversation: [],
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Saved Draft',
            detail: `Created draft Challan ${challanNo} (${payload.totalQty} pcs)`,
            by: 'Cutting Department',
            timestamp: nowStr()
          }
        ],
        createdAt: nowStr()
      };
      persistChallans([newObj, ...challans]);
      setSelectedChallanId(newObj.id);
      setSubView('detail');
      notify(`Saved as draft — Challan ${challanNo}`);
    }
  };

  const handleSaveAndSendToStitching = (payload) => {
    if (editingChallan && editingChallan.id) {
      const next = challans.map((c) =>
        c.id === editingChallan.id
          ? {
            ...c,
            ...payload,
            status: 'Not Acknowledged',
            activityLog: [
              {
                id: `act-${Date.now()}`,
                action: 'Sent to Stitching',
                detail: `Updated and dispatched Challan ${c.challanNo} (${payload.totalQty} pcs)`,
                by: 'Cutting Department',
                timestamp: nowStr()
              },
              ...(c.activityLog || [])
            ]
          }
          : c
      );
      persistChallans(next);
      setSelectedChallanId(editingChallan.id);
      setEditingChallan(null);
      setSubView('detail');
      notify(`Sent to Stitching — Challan ${editingChallan.challanNo}`);
    } else {
      const challanNo = getNextChallanNumber(challans);
      const newObj = {
        id: `SC-${Date.now()}`,
        challanNo,
        ...payload,
        status: 'Not Acknowledged',
        ratePerPiece: null,
        assignments: [],
        conversation: [],
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Sent to Stitching',
            detail: `Created & sent Challan ${challanNo} (${payload.totalQty} pcs) to Stitching`,
            by: 'Cutting Department',
            timestamp: nowStr()
          }
        ],
        createdAt: nowStr()
      };
      persistChallans([newObj, ...challans]);
      setSelectedChallanId(newObj.id);
      setSubView('detail');
      notify(`Sent to Stitching — Challan ${challanNo}`);
    }
  };

  // Detail Actions
  const updateChallanById = (id, updater, toast) => {
    const latest = getInitialStitchingChallans();
    const base = latest.length ? latest : challans;
    const next = base.map((c) => (c.id === id ? updater(c) : c));
    persistChallans(next);
    if (toast) notify(toast);
  };

  const handleSendDraftToStitching = (id) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        status: 'Not Acknowledged',
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Sent to Stitching',
            detail: `Challan ${c.challanNo} dispatched to Stitching`,
            by: 'Cutting Department',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Sent to Stitching!'
    );
  };

  const handlePullBack = (id) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        status: 'Draft',
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Pulled Back to Saved',
            detail: `Challan ${c.challanNo} pulled back from Stitching to Saved Draft`,
            by: 'Cutting Department',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Pulled back to Saved!'
    );
  };

  const handleResendToStitching = (id, replyText) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        status: 'Not Acknowledged',
        conversation: replyText
          ? [
            ...(c.conversation || []),
            {
              id: `msg-${Date.now()}`,
              senderRole: 'Cutting Supervisor',
              senderName: 'cutting',
              message: `Re-sent: ${replyText}`,
              timestamp: nowStr()
            }
          ]
          : c.conversation || [],
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Re-sent to Stitching',
            detail: replyText ? `Re-sent with note: ${replyText}` : 'Re-sent to Stitching',
            by: 'Cutting Department',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Re-sent to Stitching!'
    );
  };

  const handleAcknowledge = (id) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        status: deriveAcknowledgedStatus(c),
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Acknowledged',
            detail: `Challan ${c.challanNo} acknowledged by Stitching Supervisor`,
            by: 'Stitching Supervisor',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Challan Acknowledged!'
    );
  };

  const handleSendBackToCutting = (id, reason) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        status: 'Rejected',
        conversation: [
          ...(c.conversation || []),
          {
            id: `msg-${Date.now()}`,
            senderRole: 'Stitching Supervisor',
            senderName: 'stitching',
            message: `Rejected: ${reason}`,
            timestamp: nowStr()
          }
        ],
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Rejected / Sent back to Cutting',
            detail: `Reason: ${reason}`,
            by: 'Stitching Supervisor',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Sent back to Cutting!'
    );
  };

  const handleAssignWorker = (id, { size, worker, qty }) => {
    updateChallanById(
      id,
      (c) => {
        const nextAssignments = [
          ...(c.assignments || []),
          {
            id: `asg-${Date.now()}`,
            size,
            worker,
            assignedQty: qty,
            okReceived: 0,
            rejectReceived: 0,
            rejectReason: '',
            assignedAt: nowStr()
          }
        ];
        const draft = { ...c, assignments: nextAssignments };
        return {
          ...draft,
          status: deriveAcknowledgedStatus(draft),
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: 'Assigned to Worker',
              detail: `Assigned ${qty} pcs of Size ${size} to ${worker}`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      `Assigned ${qty} pcs (${size}) to ${worker}`
    );
  };

  const handleEditAssignment = (id, assignmentId, newQty) => {
    updateChallanById(
      id,
      (c) => {
        const nextAssignments = (c.assignments || [])
          .map((a) => (a.id === assignmentId ? { ...a, assignedQty: newQty } : a))
          .filter((a) => a.assignedQty > 0);
        const draft = { ...c, assignments: nextAssignments };
        return {
          ...draft,
          status: deriveAcknowledgedStatus(draft),
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: 'Edited Assignment',
              detail: `Updated worker assignment quantity to ${newQty} pcs`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      'Assignment updated!'
    );
  };

  const handleReceiveFromWorker = (id, { assignmentId, okPcs, rejectPcs, rejectReason }) => {
    updateChallanById(
      id,
      (c) => {
        const nextAssignments = (c.assignments || []).map((a) => {
          if (a.id !== assignmentId) return a;
          return {
            ...a,
            okReceived: (Number(a.okReceived) || 0) + okPcs,
            rejectReceived: (Number(a.rejectReceived) || 0) + rejectPcs,
            rejectReason: rejectReason || a.rejectReason || '',
            receivedAt: nowStr()
          };
        });
        return {
          ...c,
          assignments: nextAssignments,
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: 'Received from Worker',
              detail: `OK: ${okPcs} pcs, Reject: ${rejectPcs} pcs${rejectReason ? ` (${rejectReason})` : ''}`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      `Logged receipt (${okPcs} OK, ${rejectPcs} Reject)`
    );
  };

  const handleEditReceived = (id, assignmentId, { okPcs, rejectPcs, rejectReason }) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        assignments: (c.assignments || []).map((a) =>
          a.id === assignmentId
            ? { ...a, okReceived: okPcs, rejectReceived: rejectPcs, rejectReason }
            : a
        ),
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Edited Receipt',
            detail: `Updated receipt to OK: ${okPcs} pcs, Reject: ${rejectPcs} pcs`,
            by: 'Stitching Supervisor',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Received quantities updated!'
    );
  };

  const handleUpdateRate = (id, rate) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        ratePerPiece: rate,
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Updated Rate / Piece',
            detail: rate ? `Set rate to ₹${rate}/piece` : 'Cleared rate',
            by: roleView === 'stitching' ? 'Stitching Supervisor' : 'Cutting Department',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      rate ? `Rate updated to ₹${rate}/pc` : 'Rate cleared'
    );
  };

  const handleAddConversation = (id, msgObj, channel = 'cutting_stitching') => {
    const field = channel === 'stitching_finishing' ? 'finishingConversation' : 'conversation';
    updateChallanById(
      id,
      (c) => ({
        ...c,
        [field]: [
          ...(c[field] || []),
          { id: `msg-${Date.now()}`, ...msgObj, timestamp: nowStr() }
        ]
      }),
      'Message added!'
    );
  };

  const handleSendToFinishing = (id) => {
    updateChallanById(
      id,
      (c) => {
        const m = computeChallanMetrics(c);
        return {
          ...c,
          status: 'Pending acceptance',
          sentToFinishingPcs: m.okReceived,
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: 'Sent to Finishing',
              detail: `Dispatched ${m.okReceived} ready OK pieces to Finishing Master`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      'Sent to Finishing Master!'
    );
    setSubView('list');
  };

  const handleAcceptFinishingBatch = (id, { size, type, qty, expectedQty = null, notes, brandChecked = true, lotChecked = true, sizeChecked = true, isEditAccepted = false }) => {
    const typeLabel = type === 'ok' ? 'OK पीस' : type === 'reject' ? 'रिजेक्ट पीस' : 'अल्टर ठीक पीस';
    const isShortQty = !isEditAccepted && expectedQty && qty < expectedQty && (type === 'ok' || type === 'reject');
    updateChallanById(
      id,
      (c) => {
        const existingSubs = c.finishingSubmissions || [];
        let nextSubs;
        if (isEditAccepted) {
          let updated = false;
          nextSubs = existingSubs.map((s) => {
            if (!updated && s.size === size && s.type === type && s.status === 'accepted') {
              updated = true;
              return {
                ...s,
                qty,
                brandChecked,
                lotChecked,
                sizeChecked,
                notes: notes || s.notes || '',
                submittedAt: nowStr()
              };
            }
            return s;
          });
          if (!updated) {
            nextSubs = [
              ...existingSubs,
              {
                id: `fsub-${Date.now()}`,
                size,
                type,
                qty,
                status: 'accepted',
                brandChecked,
                lotChecked,
                sizeChecked,
                notes: notes || '',
                submittedBy: 'Finishing Supervisor',
                submittedAt: nowStr()
              }
            ];
          }
        } else {
          nextSubs = [
            ...existingSubs,
            {
              id: `fsub-${Date.now()}`,
              size,
              type,
              qty,
              status: 'accepted',
              brandChecked,
              lotChecked,
              sizeChecked,
              notes: notes || '',
              submittedBy: 'Finishing Supervisor',
              submittedAt: nowStr()
            }
          ];
        }
        const nextAlterations =
          type === 'alter_fixed'
            ? (c.alterations || []).map((al) =>
                al.size === size && al.status === 'rework_returned'
                  ? { ...al, status: 'accepted', acceptedAt: nowStr() }
                  : al
              )
            : c.alterations || [];
        const nextEditReqs = isShortQty
          ? [
              ...(c.finishingEditRequests || []),
              {
                id: `fedit-${Date.now()}`,
                size,
                batchType: type,
                oldQty: expectedQty,
                newQty: qty,
                notes: notes || `${expectedQty - qty} pcs short / not received in Finishing`,
                status: 'pending',
                requestedBy: 'Finishing Supervisor',
                requestedAt: nowStr()
              }
            ]
          : (c.finishingEditRequests || []);
        return {
          ...c,
          status: 'In finishing',
          finishingSubmissions: nextSubs,
          finishingEditRequests: nextEditReqs,
          alterations: nextAlterations,
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: `Finishing Accepted (${size})`,
              detail: `Accepted ${qty} ${typeLabel} for Size ${size}${isShortQty ? ` (${expectedQty - qty} pcs short → sent for Edit Approval)` : ''}${notes ? ` — ${notes}` : ''}`,
              by: 'Finishing Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      isShortQty
        ? `Accepted ${qty} pcs & sent ${expectedQty - qty} short pcs to Edit Approval`
        : `Accepted ${qty} pcs (${size} · ${typeLabel})`
    );
  };

  const handleRequestFinishingEdit = (id, { size, batchType, oldQty, newQty, notes }) => {
    updateChallanById(
      id,
      (c) => ({
        ...c,
        finishingEditRequests: [
          ...(c.finishingEditRequests || []),
          {
            id: `fedit-${Date.now()}`,
            size,
            batchType,
            oldQty,
            newQty,
            notes: notes || '',
            status: 'pending',
            requestedBy: 'Finishing Supervisor',
            requestedAt: nowStr()
          }
        ],
        activityLog: [
          {
            id: `act-${Date.now()}`,
            action: 'Finishing Edit Requested',
            detail: `Size ${size} (${batchType}): ${oldQty} → ${newQty} pcs${notes ? ` (${notes})` : ''}`,
            by: 'Finishing Supervisor',
            timestamp: nowStr()
          },
          ...(c.activityLog || [])
        ]
      }),
      'Finishing edit request sent for approval!'
    );
  };

  const handleResolveFinishingEdit = (id, requestId, decision) => {
    updateChallanById(
      id,
      (c) => {
        const req = (c.finishingEditRequests || []).find((r) => r.id === requestId);
        if (!req) return c;
        const nextReqs = (c.finishingEditRequests || []).map((r) =>
          r.id === requestId
            ? { ...r, status: decision, resolvedBy: 'Stitching Supervisor', resolvedAt: nowStr() }
            : r
        );
        let nextSubs = c.finishingSubmissions || [];
        let nextAssignments = c.assignments || [];
        if (decision === 'approved') {
          let diffToReduce = Math.max(0, (Number(req.oldQty) || 0) - (Number(req.newQty) || 0));
          if (diffToReduce > 0 && (req.batchType === 'ok' || req.batchType === 'reject')) {
            nextAssignments = nextAssignments.map((a) => {
              if (a.size !== req.size || diffToReduce <= 0) return a;
              const field = req.batchType === 'ok' ? 'okReceived' : 'rejectReceived';
              const curVal = Number(a[field]) || 0;
              const cut = Math.min(curVal, diffToReduce);
              diffToReduce -= cut;
              return { ...a, [field]: curVal - cut };
            });
          } else {
            let updated = false;
            nextSubs = nextSubs.map((s) => {
              if (!updated && s.size === req.size && s.type === req.batchType && s.status === 'accepted') {
                updated = true;
                return { ...s, qty: req.newQty, notes: req.notes || s.notes };
              }
              return s;
            });
            if (!updated) {
              nextSubs = [
                ...nextSubs,
                {
                  id: `fsub-${Date.now()}`,
                  size: req.size,
                  type: req.batchType,
                  qty: req.newQty,
                  status: 'accepted',
                  brandChecked: true,
                  lotChecked: true,
                  sizeChecked: true,
                  notes: req.notes || '',
                  submittedBy: 'Finishing Supervisor',
                  submittedAt: nowStr()
                }
              ];
            }
          }
        }
        return {
          ...c,
          assignments: nextAssignments,
          finishingEditRequests: nextReqs,
          finishingSubmissions: nextSubs,
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: `Finishing Edit ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
              detail: `Size ${req.size} (${req.batchType}): ${req.oldQty} → ${req.newQty} pcs`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      `Finishing edit ${decision}!`
    );
  };

  const handleSendForAlteration = (id, { size, qty, reason }) => {
    updateChallanById(
      id,
      (c) => {
        const m = computeChallanMetrics(c);
        const szObj = m.perSize.find((s) => s.size === size);
        const avail = szObj ? Math.max(0, szObj.received - szObj.alterQty - szObj.alterReturnedQty) : 0;
        const safeQty = Math.min(Number(qty) || 0, avail);
        if (safeQty <= 0) return c;
        return {
          ...c,
          alterations: [
            ...(c.alterations || []),
            {
              id: `alt-${Date.now()}`,
              size,
              qty: safeQty,
              reason: reason || '',
              status: 'in_alteration',
              sentAt: nowStr(),
              sentBy: 'Finishing Supervisor'
            }
          ],
          alterationLog: [
            {
              id: `alog-${Date.now()}`,
              action: `Sent for Alteration (${size})`,
              detail: `${safeQty} pcs sent for alteration${reason ? ` — ${reason}` : ''}`,
              by: 'Finishing Supervisor',
              timestamp: nowStr()
            },
            ...(c.alterationLog || [])
          ],
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: 'Sent for Alteration',
              detail: `${safeQty} pcs of Size ${size} sent for alteration${reason ? ` (${reason})` : ''}`,
              by: 'Finishing Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      `Sent ${qty} pcs (${size}) for alteration`
    );
  };

  const handleMarkAlterationReturned = (id, alterationId, details = null) => {
    updateChallanById(
      id,
      (c) => {
        const target = (c.alterations || []).find((a) => a.id === alterationId);
        if (!target) return c;
        const totalBatch = Number(target.qty) || 0;
        const repairedQty = details ? Math.max(0, Math.min(totalBatch, parseInt(details.repairedQty, 10) || 0)) : totalBatch;
        const rejectedQty = details ? Math.max(0, Math.min(totalBatch - repairedQty, parseInt(details.rejectedQty, 10) || 0)) : 0;
        const workerName = details?.worker ? String(details.worker).trim() : '';
        const remainingQty = Math.max(0, totalBatch - repairedQty - rejectedQty);

        const nextAlterations = [];
        (c.alterations || []).forEach((a) => {
          if (a.id !== alterationId) {
            nextAlterations.push(a);
            return;
          }
          if (repairedQty > 0) {
            nextAlterations.push({
              ...a,
              qty: repairedQty,
              status: 'rework_returned',
              worker: workerName || a.worker || '',
              returnedAt: nowStr()
            });
          }
          if (remainingQty > 0) {
            nextAlterations.push({
              ...a,
              id: `alt-rem-${Date.now()}`,
              qty: remainingQty,
              status: 'in_alteration'
            });
          }
        });

        const detailParts = [];
        if (repairedQty > 0) detailParts.push(`${repairedQty} repaired`);
        if (rejectedQty > 0) detailParts.push(`${rejectedQty} rejected/scrap`);
        if (remainingQty > 0) detailParts.push(`${remainingQty} still in rework`);
        if (workerName) detailParts.push(`by ${workerName}`);

        return {
          ...c,
          alterations: nextAlterations,
          alterationLog: [
            {
              id: `alog-${Date.now()}`,
              action: `Sent to Finishing (${target.size})`,
              detail: `${detailParts.join(', ') || `${totalBatch} pcs returned from alteration rework`}`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.alterationLog || [])
          ],
          activityLog: [
            {
              id: `act-${Date.now()}`,
              action: `Alteration Rework → Finishing (${target.size})`,
              detail: detailParts.join(', ') || `${totalBatch} pcs returned to Finishing`,
              by: 'Stitching Supervisor',
              timestamp: nowStr()
            },
            ...(c.activityLog || [])
          ]
        };
      },
      'Sent alteration rework to Finishing!'
    );
  };

  // Filtered list for desktop table
  const visibleChallans = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return challans.filter((c) => {
      if (unitFilter !== 'All' && c.jobWorkerType !== unitFilter) return false;
      if (q) {
        const hay = `${c.challanNo} ${c.style} ${c.article} ${c.colour} ${c.lot} ${c.brand || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (roleView === 'cutting') {
        if (cuttingFilter !== 'all' && c.status !== cuttingFilter) return false;
      } else if (roleView === 'stitching') {
        const m = computeChallanMetrics(c);
        const isAcknowledgedActive = !['Draft', 'Not Acknowledged', 'Rejected'].includes(c.status);
        if (stitchFilter === 'new_challans') return c.status === 'Not Acknowledged';
        if (stitchFilter === 'rejected') return c.status === 'Rejected';
        if (stitchFilter === 'workers_issued') return isAcknowledgedActive && (m.toAssign > 0 || c.status === 'Not Issued');
        if (stitchFilter === 'worker_receiving') {
          return isAcknowledgedActive && m.assignedQty > 0 && m.pendingFromWorker > 0;
        }
        if (stitchFilter === 'finishing') {
          const isAlreadySent = ['Pending acceptance', 'In finishing', 'Sent to Finishing'].includes(c.status);
          const hasUnsentOk = c.sentToFinishingPcs != null && m.okReceived > Number(c.sentToFinishingPcs);
          return m.okReceived > 0 && (!isAlreadySent || hasUnsentOk);
        }
        if (stitchFilter === 'alterations') {
          return m.rejectReceived > 0 || m.totalAlter > 0 || (c.alterations || []).some((a) => a.status === 'in_alteration');
        }
        if (stitchFilter === 'finishing_edit_approval') {
          return (c.finishingEditRequests || []).some((r) => r.status === 'pending');
        }
        if (stitchFilter === 'all_challans') return true;
      } else if (roleView === 'finishing') {
        const m = computeChallanMetrics(c);
        const isFinishingStage =
          ['Pending acceptance', 'In finishing', 'Sent to Finishing'].includes(c.status) ||
          m.okReceived > 0;
        if (!isFinishingStage) return false;
        if (finishingFilter === 'garment_receiving') {
          const hasPendingToAccept = m.pendingOkToSubmit > 0 || m.pendingRejectToSubmit > 0 || m.pendingAlterFixedToSubmit > 0;
          return (
            ['Pending acceptance', 'Sent to Finishing'].includes(c.status) ||
            (hasPendingToAccept || c.status !== 'In finishing')
          );
        }
        if (finishingFilter === 'alteration') {
          return m.rejectReceived > 0 || m.totalAlter > 0 || (c.alterations || []).some((a) => a.status === 'rework_returned');
        }
        if (finishingFilter === 'all') return true;
        if (finishingFilter === 'file_transfer') {
          return c.status === 'In finishing' || (c.finishingSubmissions || []).length > 0;
        }
      }
      return true;
    });
  }, [challans, roleView, cuttingFilter, stitchFilter, finishingFilter, unitFilter, searchTerm]);

  const selectedChallan = useMemo(
    () => challans.find((c) => c.id === selectedChallanId) || null,
    [challans, selectedChallanId]
  );

  const openNewForm = () => {
    setEditingChallan(null);
    setSubView('form');
  };

  const openDetail = (c) => {
    setSelectedChallanId(c.id);
    setSubView('detail');
  };

  return (
    <div className="container-fluid px-3 px-md-4 py-2">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          className="position-fixed bottom-0 end-0 m-4 px-4 py-2.5 rounded-3 shadow-lg text-white fw-semibold fs-13 d-flex align-items-center gap-2"
          style={{ backgroundColor: '#15803d', zIndex: 9999 }}
        >
          <i className="ti ti-circle-check fs-16"></i>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Top Module Header & Department Switcher */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <nav aria-label="breadcrumb">
            <ol className="breadcrumb mb-1 text-muted fs-12">
              <li className="breadcrumb-item">Production</li>
              <li className="breadcrumb-item active text-primary fw-medium">
                {roleView === 'finishing'
                  ? 'Finishing Supervisor'
                  : roleView === 'stitching'
                    ? 'Stitching Supervisor'
                    : roleView === 'cutting'
                      ? 'Cutting Challans'
                      : 'Stitching (Module 5)'}
              </li>
            </ol>
          </nav>
          <h2 className="fw-bold text-dark mb-1 fs-24">
            {roleView === 'finishing'
              ? 'Finishing Challan Workflow'
              : roleView === 'stitching'
                ? 'Stitching Supervisor Workflow'
                : roleView === 'cutting'
                  ? 'Cutting Challan Workflow'
                  : 'Stitching & Finishing Challans'}
          </h2>
          <p className="text-secondary mb-0 fs-13">
            {roleView === 'finishing'
              ? 'Garment Receiving → Alteration → Quality & Dispatch'
              : roleView === 'stitching'
                ? 'Challan Acknowledgement → Worker Allocation & Receiving → Send to Finishing'
                : roleView === 'cutting'
                  ? 'Prepare Garment Bundle Quantities → Dispatch to Stitching'
                  : 'Cutting Dispatch → Stitching Acknowledgement → Worker Allocation & Receiving → Finishing'}
          </p>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2">
          {subView === 'list' && (roleView === 'cutting' || roleView === 'all') && (
            <button
              type="button"
              className="btn btn-primary d-flex align-items-center gap-2 px-3 py-2 fw-semibold shadow-sm rounded-3"
              style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
              onClick={openNewForm}
            >
              <i className="ti ti-plus fs-16"></i>
              <span>New Challan</span>
            </button>
          )}
        </div>
      </div>

      {/* Subview: Form */}
      {subView === 'form' && (
        <StitchingChallanForm
          initialChallan={editingChallan}
          nextChallanNo={getNextChallanNumber(challans)}
          onCancel={() => {
            setEditingChallan(null);
            setSubView(selectedChallanId ? 'detail' : 'list');
          }}
          onSaveDraft={handleSaveDraftOrUpdate}
          onSendToStitching={handleSaveAndSendToStitching}
        />
      )}

      {/* Subview: Detail */}
      {subView === 'detail' && selectedChallan && (
        <StitchingChallanDetail
          challan={selectedChallan}
          roleView={roleView === 'finishing' ? 'finishing' : roleView === 'stitching' ? 'stitching' : 'cutting'}
          finishingFilter={finishingFilter}
          onBack={() => setSubView('list')}
          onEditChallan={(c) => {
            setEditingChallan(c);
            setSubView('form');
          }}
          onSendToStitching={handleSendDraftToStitching}
          onPullBack={handlePullBack}
          onResendToStitching={handleResendToStitching}
          onAcknowledge={handleAcknowledge}
          onSendBackToCutting={handleSendBackToCutting}
          onAssignWorker={handleAssignWorker}
          onEditAssignment={handleEditAssignment}
          onReceiveFromWorker={handleReceiveFromWorker}
          onEditReceived={handleEditReceived}
          onUpdateRate={handleUpdateRate}
          onAddConversation={handleAddConversation}
          onSendToFinishing={handleSendToFinishing}
          onAcceptFinishingBatch={handleAcceptFinishingBatch}
          onRequestFinishingEdit={handleRequestFinishingEdit}
          onResolveFinishingEdit={handleResolveFinishingEdit}
          onSendForAlteration={handleSendForAlteration}
          onMarkAlterationReturned={handleMarkAlterationReturned}
        />
      )}

      {/* Subview: List Dashboard */}
      {subView === 'list' && (
        <>
          {/* Cutting KPI Cards */}
          {roleView === 'cutting' && (
            <div className="row g-3 mb-4">
              <div className="col-6 col-md-4 col-xl">
                <div
                  className="card border-0 shadow-sm rounded-4 h-100 bg-white"
                  style={{ cursor: 'pointer', borderLeft: '4px solid #ea580c' }}
                  onClick={openNewForm}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="text-muted fs-12 fw-semibold">नया चालान &bull; New Challan</span>
                      <span className="badge bg-warning-subtle text-warning-emphasis p-1.5 rounded-2">
                        <i className="ti ti-plus fs-15"></i>
                      </span>
                    </div>
                    <div className="fs-18 fw-bold text-dark mt-2">Create</div>
                    <div className="text-muted fs-11">सिलाई के लिए नया चालान बनाएँ</div>
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-4 col-xl">
                <div
                  className={`card border-0 shadow-sm rounded-4 h-100 ${cuttingFilter === 'Draft' ? 'border border-primary' : 'bg-white'
                    }`}
                  style={{
                    cursor: 'pointer',
                    backgroundColor: cuttingFilter === 'Draft' ? '#eff6ff' : '#ffffff'
                  }}
                  onClick={() => setCuttingFilter('Draft')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="text-muted fs-12 fw-semibold">सहेजे गए &bull; Saved Challans</span>
                      <span className="badge bg-primary-subtle text-primary p-1.5 rounded-2">
                        <i className="ti ti-bookmark fs-15"></i>
                      </span>
                    </div>
                    <div className="fs-22 fw-bold text-primary mt-1">{cuttingCounts.saved}</div>
                    <div className="text-muted fs-11">ड्राफ्ट चालान • Drafts not sent</div>
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-4 col-xl">
                <div
                  className="card border-0 shadow-sm rounded-4 h-100"
                  style={{
                    cursor: 'pointer',
                    backgroundColor: cuttingFilter === 'Rejected' ? '#fef2f2' : '#ffffff'
                  }}
                  onClick={() => setCuttingFilter('Rejected')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="text-muted fs-12 fw-semibold">लौटाए गए &bull; Rejected</span>
                      <span className="badge bg-danger-subtle text-danger p-1.5 rounded-2">
                        <i className="ti ti-alert-triangle fs-15"></i>
                      </span>
                    </div>
                    <div className="fs-22 fw-bold text-danger mt-1">{cuttingCounts.rejected}</div>
                    <div className="text-muted fs-11">सिलाई से वापस • Returned</div>
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-6 col-xl">
                <div
                  className="card border-0 shadow-sm rounded-4 h-100"
                  style={{
                    cursor: 'pointer',
                    backgroundColor: cuttingFilter === 'Not Acknowledged' ? '#f5f3ff' : '#ffffff'
                  }}
                  onClick={() => setCuttingFilter('Not Acknowledged')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="text-muted fs-12 fw-semibold">स्वीकृति बाकी &bull; Pending Ack</span>
                      <span className="badge bg-secondary-subtle text-secondary p-1.5 rounded-2">
                        <i className="ti ti-hourglass fs-15"></i>
                      </span>
                    </div>
                    <div className="fs-22 fw-bold text-dark mt-1">{cuttingCounts.pendingAck}</div>
                    <div className="text-muted fs-11">सिलाई विभाग से स्वीकृति बाकी</div>
                  </div>
                </div>
              </div>

              <div className="col-12 col-md-6 col-xl">
                <div
                  className="card border-0 shadow-sm rounded-4 h-100"
                  style={{
                    cursor: 'pointer',
                    backgroundColor: cuttingFilter === 'all' ? '#ecfdf5' : '#ffffff'
                  }}
                  onClick={() => setCuttingFilter('all')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <span className="text-muted fs-12 fw-semibold">सभी चालान &bull; All Challans</span>
                      <span className="badge bg-success-subtle text-success p-1.5 rounded-2">
                        <i className="ti ti-layout-grid fs-15"></i>
                      </span>
                    </div>
                    <div className="fs-22 fw-bold text-success mt-1">{cuttingCounts.all}</div>
                    <div className="text-muted fs-11">सभी कटिंग चालान देखें</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Stitching Supervisor 8 KPI Cards */}
          {roleView === 'stitching' && (
            <div className="row g-3 mb-4">
              {[
                { key: 'new_challans', label: 'नया चालान', sub: 'New Challans', count: stitchCounts.newChallans, color: '#ea580c', bg: '#fff7ed', icon: 'ti-bell-ringing' },
                { key: 'rejected', label: 'अस्वीकृत चालान', sub: 'Rejected Challans', count: stitchCounts.rejected, color: '#dc2626', bg: '#fef2f2', icon: 'ti-ban' },
                { key: 'workers_issued', label: 'कारीगर को देना', sub: 'Workers Issued', count: stitchCounts.workersIssued, color: '#2563eb', bg: '#eff6ff', icon: 'ti-users' },
                { key: 'worker_receiving', label: 'कारीगर से लेना', sub: 'Worker Receiving', count: stitchCounts.workerReceiving, color: '#0891b2', bg: '#ecfeff', icon: 'ti-package-import' },
                { key: 'finishing', label: 'फिनिशिंग स्वीकृति बाकी', sub: 'Finishing Master Ack', count: stitchCounts.finishing, color: '#7c3aed', bg: '#f5f3ff', icon: 'ti-checks' },
                { key: 'alterations', label: 'अल्टर', sub: 'Alterations', count: stitchCounts.alterations, color: '#d97706', bg: '#fefce8', icon: 'ti-tools' },
                { key: 'finishing_edit_approval', label: 'फिनिशिंग एडिट — मंज़ूरी', sub: 'Finishing Edit Approval', count: stitchCounts.finishingEditApproval, color: '#db2777', bg: '#fdf2f8', icon: 'ti-list-check' },
                { key: 'all_challans', label: 'सभी चालान', sub: 'All Challans', count: stitchCounts.all, color: '#0d9488', bg: '#f0fdfa', icon: 'ti-layout-grid' }
              ].map((tile) => {
                const isActive = stitchFilter === tile.key;
                return (
                  <div key={tile.key} className="col-6 col-md-4 col-xl-3">
                    <div
                      className="card border-0 shadow-sm rounded-4 h-100"
                      style={{
                        cursor: 'pointer',
                        backgroundColor: isActive ? tile.bg : '#ffffff',
                        borderBottom: isActive ? `3px solid ${tile.color}` : '3px solid transparent'
                      }}
                      onClick={() => setStitchFilter(tile.key)}
                    >
                      <div className="card-body p-3">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <i className={`ti ${tile.icon} fs-18`} style={{ color: tile.color }}></i>
                          <span className="fs-20 fw-bold" style={{ color: tile.color }}>
                            {tile.count}
                          </span>
                        </div>
                        <div className="fw-semibold text-dark fs-12">{tile.label}</div>
                        <div className="text-muted" style={{ fontSize: '10.5px' }}>{tile.sub}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Finishing Supervisor KPI Cards */}
          {roleView === 'finishing' && (
            <div className="row g-3 mb-4">
              {[
                { key: 'garment_receiving', label: 'गारमेंट प्राप्ति', sub: 'Garment Receiving', count: finishingCounts.garmentReceiving, color: '#7c3aed', bg: '#f5f3ff', icon: 'ti-package-import' },
                { key: 'alteration', label: 'अल्टरेशन', sub: 'Alteration', count: finishingCounts.alteration, color: '#d97706', bg: '#fefce8', icon: 'ti-tools' },
                { key: 'all', label: 'सभी चालान', sub: 'All Challans', count: finishingCounts.all, color: '#0d9488', bg: '#f0fdfa', icon: 'ti-layout-grid' }
              ].map((tile) => {
                const isActive = finishingFilter === tile.key;
                return (
                  <div key={tile.key} className="col-12 col-md-4">
                    <div
                      className="card border-0 shadow-sm rounded-4 h-100"
                      style={{
                        cursor: 'pointer',
                        backgroundColor: isActive ? tile.bg : '#ffffff',
                        borderBottom: isActive ? `3px solid ${tile.color}` : '3px solid transparent'
                      }}
                      onClick={() => setFinishingFilter(tile.key)}
                    >
                      <div className="card-body p-3">
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <i className={`ti ${tile.icon} fs-18`} style={{ color: tile.color }}></i>
                          <span className="fs-20 fw-bold" style={{ color: tile.color }}>
                            {tile.count}
                          </span>
                        </div>
                        <div className="fw-semibold text-dark fs-12">{tile.label}</div>
                        <div className="text-muted" style={{ fontSize: '10.5px' }}>{tile.sub}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Table Card */}
          <div className="card border-0 shadow-sm rounded-4 bg-white p-3">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
              <div className="position-relative" style={{ maxWidth: '340px', width: '100%' }}>
                <i
                  className="ti ti-search position-absolute text-muted fs-15"
                  style={{ left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                ></i>
                <input
                  type="text"
                  className="form-control bg-light fs-13 search-input-integrated"
                  placeholder="Search challan #, style, article, colour..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <div className="d-flex flex-wrap align-items-center gap-2">
                <div className="btn-group btn-group-sm">
                  {['All', 'In-House', 'Vendor'].map((u) => (
                    <button
                      key={u}
                      type="button"
                      className={`btn ${unitFilter === u ? 'btn-primary' : 'btn-outline-secondary bg-white text-dark'}`}
                      style={unitFilter === u ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' } : {}}
                      onClick={() => setUnitFilter(u)}
                    >
                      {u}
                    </button>
                  ))}
                </div>
                <span className="badge bg-light text-secondary border px-2.5 py-1.5 fs-12">
                  {visibleChallans.length} Challans
                </span>
              </div>
            </div>

            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 fs-13">
                <thead className="table-light text-secondary" style={{ fontSize: '11.5px', textTransform: 'uppercase' }}>
                  <tr>
                    <th>Challan #</th>
                    <th>Style &amp; Details</th>
                    <th>Unit</th>
                    <th className="text-center">Total Pcs</th>
                    <th style={{ minWidth: '170px' }}>To Assign (Workers)</th>
                    <th style={{ minWidth: '170px' }}>
                      {roleView === 'finishing' ? 'Finishing Accepted' : 'From Worker (Received)'}
                    </th>
                    <th>Status</th>
                    <th className="text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleChallans.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5 text-muted">
                        <i className="ti ti-inbox fs-32 d-block mb-2"></i>
                        No challans found in this view.
                      </td>
                    </tr>
                  ) : (
                    visibleChallans.map((c) => {
                      const m = computeChallanMetrics(c);
                      const badge = STATUS_BADGE[c.status] || STATUS_BADGE.Draft;
                      const assignPct = m.totalQty > 0 ? Math.round((m.assignedQty / m.totalQty) * 100) : 0;
                      const recPct = m.totalQty > 0 ? Math.round((m.totalReceived / m.totalQty) * 100) : 0;
                      const finTarget = m.okReceived > 0 ? m.okReceived : m.totalQty;
                      const finAcc = m.finishingAcceptedOk || 0;
                      const finPct = finTarget > 0 ? Math.round((finAcc / finTarget) * 100) : 0;
                      const finPending = Math.max(0, finTarget - finAcc);

                      return (
                        <tr
                          key={c.id}
                          style={{ cursor: 'pointer' }}
                          onClick={() => openDetail(c)}
                        >
                          <td>
                            <span className="fw-bold text-primary">{c.challanNo}</span>
                            <div className="text-muted fs-11">{c.date}</div>
                          </td>
                          <td>
                            <div className="fw-bold text-dark">{c.style}</div>
                            <div className="text-muted fs-11">
                              {c.article} &bull; {c.colour} &bull; Lot {c.lot}
                              {c.brand ? ` • ${c.brand}` : ''}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`badge px-2 py-1 fs-11 ${c.jobWorkerType === 'In-House'
                                ? 'bg-success-subtle text-success'
                                : 'bg-info-subtle text-info-emphasis'
                                }`}
                            >
                              {c.jobWorkerType}
                            </span>
                          </td>
                          <td className="text-center fw-bold text-dark">
                            {roleView === 'finishing' ? `${finTarget} pcs` : `${m.totalQty} pcs`}
                            {roleView === 'finishing' && m.rejectReceived > 0 && (
                              <div className="text-danger" style={{ fontSize: '10px' }}>
                                {m.rejectReceived} rej in stitching
                              </div>
                            )}
                          </td>
                          <td>
                            <div className="d-flex justify-content-between fs-11 mb-1">
                              <span className="text-muted">{m.toAssign} बाँटना बाकी • to assign</span>
                              <span className="fw-semibold text-dark">
                                {m.assignedQty} / {m.totalQty}
                              </span>
                            </div>
                            <div className="progress" style={{ height: '6px' }}>
                              <div
                                className="progress-bar bg-primary"
                                style={{ width: `${assignPct}%` }}
                              ></div>
                            </div>
                          </td>
                          <td>
                            {roleView === 'finishing' ? (
                              <>
                                <div className="d-flex justify-content-between fs-11 mb-1">
                                  <span className="text-muted">{finPending} जमा बाकी • to accept</span>
                                  <span className="fw-semibold text-success">
                                    {finAcc} / {finTarget}
                                  </span>
                                </div>
                                <div className="progress" style={{ height: '6px' }}>
                                  <div
                                    className="progress-bar bg-success"
                                    style={{ width: `${finPct}%` }}
                                  ></div>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="d-flex justify-content-between fs-11 mb-1">
                                  <span className="text-muted">{m.pendingFromWorker} कारीगर से बाकी • from worker</span>
                                  <span className="fw-semibold text-success">
                                    {m.totalReceived} / {m.totalQty}
                                  </span>
                                </div>
                                <div className="progress" style={{ height: '6px' }}>
                                  <div
                                    className="progress-bar bg-success"
                                    style={{ width: `${recPct}%` }}
                                  ></div>
                                </div>
                              </>
                            )}
                          </td>
                          <td>
                            <span
                              className="badge px-2.5 py-1 fs-11 fw-semibold"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.color,
                                border: `1px solid ${badge.border}`
                              }}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="text-end" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary px-2.5 py-1 fs-12 fw-semibold"
                              onClick={() => openDetail(c)}
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
