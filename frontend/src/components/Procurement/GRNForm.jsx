import React, { useState, useEffect, useRef, useMemo } from 'react';
import TransporterMasterView from './TransporterMasterView';
import { calculatePoFabricFulfillment, isPieceOrBaleMatchForItem, calculateFifoPoAllocations, getPoEffectiveOrderedMeters, getPoItemEffectiveQty, getPoMaxBufferMeters } from '../../utils/procurementUtils';

/**
 * GRNForm - Goods Receipt Note (GRN) Module
 * Features:
 *   - Section 1: Receipt details
 *       * Source document (Purchase Order selector)
 *       * Received date
 *       * Vendor challan no. & date (optional)
 *       * Vendor invoice no. & date (optional)
 *       * Transporter selector with inline "+ New" modal
 *       * LR no. & LR date
 *       * Weight (kg), Total qty (m), No. of bales
 *       * "Generate Bales" and "Save This Section" buttons
 *       (Invoice value and Fabric folding omitted as instructed)
 *   - Section 2: Bale-wise inward entry
 *       * Empty state prompt when no bales generated
 *       * Individual Bale cards with Bale no., PO fabric item dropdown, No. of pieces
 *       * Dynamic piece meter inputs (Pc 1, Pc 2, ...) with live sum
 *       * Summary verification bar: Entered total vs Declared total (live match status)
 *   - Section 3: Bottom action buttons
 *       * Save Progress (Finish Later)
 *       * Submit GRN & Send to QC
 *       * Cancel (clears all fields and exits back to GRN list)
 */
export default function GRNForm({
  grn,
  purchaseOrders = [],
  vendors = [],
  fabrics = [],
  transporters = [],
  qualityChecks = [],
  grns = [],
  onBack,
  onSaveGRN,
  onSaveTransporter,
  onExitToList
}) {
  const isExisting = Boolean(
    grn &&
    grn.id &&
    !grn.isNew &&
    (grns || []).some((g) => g && g.id === grn.id)
  );

  const isBaleMixed = (bale) => {
    if (!bale) return false;
    return Boolean(
      bale.isMixedFabric ||
      bale.fabricItemLabel === 'MIXED_FABRIC' ||
      bale.fabricName === 'Mixed Fabric' ||
      (typeof bale.fabricItemLabel === 'string' && bale.fabricItemLabel.toLowerCase().includes('mixed')) ||
      (typeof bale.fabricName === 'string' && bale.fabricName.toLowerCase().includes('mixed'))
    );
  };

  const getPoVendorName = (po) => {
    if (!po) return '';
    if (po.vendorName && po.vendorName.trim()) return po.vendorName;
    const found = vendors.find((v) => v.id === po.vendorId);
    return found ? found.name : (po.vendorId || '');
  };

  // Find eligible POs: all non-cancelled purchase orders
  const eligiblePOs = (purchaseOrders || []).filter((p) => {
    if (!p) return false;
    return p.status !== 'Cancelled';
  });

  // Initialize form state
  const [formData, setFormData] = useState(() => {
    const isFromPO = Boolean(grn?.poId || (grn?.linkedPOs && grn.linkedPOs.length > 0));
    const defaultPO = isFromPO
      ? eligiblePOs.find((p) => p.id === grn.poId || (grn.linkedPOs && grn.linkedPOs.includes(p.id)))
      : null;

    const resolvedPoId = defaultPO ? defaultPO.id : (grn?.poId || grn?.linkedPOs?.[0] || '');
    const resolvedVendorId = defaultPO ? defaultPO.vendorId : (grn?.vendorId || '');
    const resolvedVendorName = grn?.vendorName || (defaultPO ? getPoVendorName(defaultPO) : '');

    const liveBaleMeters = (grn?.bales || []).reduce((sum, b) => {
      const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
      return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
    }, 0);
    const grnEntered = Number(grn?.totalMetersEntered) || liveBaleMeters;

    let defaultDeclared = '';
    if (grn?.declaredTotalMeters && Number(grn.declaredTotalMeters) > 0) {
      defaultDeclared = String(grn.declaredTotalMeters);
    } else if (grn?.totalQty && Number(grn.totalQty) > 0) {
      defaultDeclared = String(grn.totalQty);
    } else if (grnEntered > 0) {
      defaultDeclared = String(grnEntered);
    }

    const cleanDate = (d) => {
      if (!d) return new Date().toISOString().split('T')[0];
      return typeof d === 'string' && d.includes('T') ? d.split('T')[0] : String(d);
    };

    // Helper to normalize and auto-fill bales up to target count
    const targetBaleCount = Math.max(0, parseInt(grn?.totalBales || grn?.numBales || 0, 10));
    let initialBales = [];
    if (grn?.bales && grn.bales.length > 0) {
      initialBales = grn.bales.map((b, idx) => {
        const isMixed = Boolean(
          b.isMixedFabric ||
          b.fabricItemLabel === 'MIXED_FABRIC' ||
          b.fabricName === 'Mixed Fabric' ||
          (typeof b.fabricItemLabel === 'string' && b.fabricItemLabel.toLowerCase().includes('mixed')) ||
          (typeof b.fabricName === 'string' && b.fabricName.toLowerCase().includes('mixed'))
        );
        const rawPieces = b.pieces || [];
        const normPieces = rawPieces.map((p, pIdx) => {
          if (typeof p === 'object' && p !== null) {
            return {
              pieceNo: p.pieceNo || `Pc ${pIdx + 1}`,
              length: p.length !== undefined && p.length !== null ? p.length : '',
              fabricQuality: p.fabricQuality || b.fabricItemLabel || ''
            };
          }
          return {
            pieceNo: `Pc ${pIdx + 1}`,
            length: p !== undefined && p !== null ? p : '',
            fabricQuality: b.fabricItemLabel || ''
          };
        });

        const piecesCount = (b.piecesCount !== undefined && b.piecesCount !== '' && b.piecesCount !== null && b.piecesCount !== 0 && b.piecesCount !== '0')
          ? String(b.piecesCount)
          : (normPieces.length > 0 ? String(normPieces.length) : '');
        const totalLength = Number(b.totalLength) || normPieces.reduce((s, p) => s + (Number(p.length) || 0), 0);
        const hasCustom = Boolean(b.hasCustomBaleNo || (b.baleNo && String(b.baleNo).trim() !== '' && String(b.baleNo).trim() !== String(idx + 1)));
        const baleNoVal = hasCustom ? String(b.baleNo).trim() : '';

        return {
          baleNo: baleNoVal,
          hasCustomBaleNo: hasCustom,
          itemIdx: b.itemIdx !== undefined ? Number(b.itemIdx) : 0,
          fabricItemLabel: isMixed ? 'MIXED_FABRIC' : (b.fabricItemLabel || b.fabric || b.fabricName || ''),
          fabricName: isMixed ? 'Mixed Fabric' : (b.fabricName || b.fabricItemLabel || ''),
          isMixedFabric: isMixed,
          declaredBaleMeters: b.declaredBaleMeters !== undefined && b.declaredBaleMeters !== null ? String(b.declaredBaleMeters) : '',
          piecesCount,
          totalLength,
          pieces: normPieces
        };
      });
    }

    // Auto-fill remaining bales up to targetBaleCount
    if (targetBaleCount > initialBales.length) {
      for (let i = initialBales.length; i < targetBaleCount; i++) {
        initialBales.push({
          baleNo: '',
          hasCustomBaleNo: false,
          itemIdx: 0,
          fabricItemLabel: '',
          declaredBaleMeters: '',
          piecesCount: '',
          pieces: [],
          totalLength: 0
        });
      }
    }

    return {
      id: grn?.id || `GRN-${String(Math.floor(1000 + Math.random() * 9000))}`,
      poId: resolvedPoId,
      linkedPOs: grn?.linkedPOs || (resolvedPoId ? [resolvedPoId] : []),
      vendorId: resolvedVendorId,
      vendorName: resolvedVendorName,
      receivedDate: cleanDate(grn?.receivedDate || grn?.date),
      vendorChallanNo: grn?.vendorChallanNo || grn?.challan || '',
      vendorChallanDate: grn?.vendorChallanDate ? cleanDate(grn.vendorChallanDate) : '',
      vendorInvoiceNo: grn?.vendorInvoiceNo || grn?.invoice || '',
      vendorInvoiceDate: grn?.vendorInvoiceDate ? cleanDate(grn.vendorInvoiceDate) : '',
      transporterId: grn?.transporterId || '',
      transporterName: grn?.transporterName || '',
      lrNo: grn?.lrNo || grn?.lrNumber || '',
      lrNumber: grn?.lrNumber || grn?.lrNo || '',
      lrDate: grn?.lrDate ? cleanDate(grn.lrDate) : '',
      weight: grn?.weight !== undefined ? grn.weight : '',
      totalQty: defaultDeclared ? String(defaultDeclared) : '',
      declaredTotalMeters: defaultDeclared ? Number(defaultDeclared) : 0,
      totalBales: grn?.totalBales || grn?.numBales || (initialBales.length > 0 ? String(initialBales.length) : ''),
      status: grn?.status || 'Bale Entry in Progress',
      isSubmittedToQC: grn?.isSubmittedToQC === true,
      bales: initialBales
    };
  });

  const [showInlineTransporterModal, setShowInlineTransporterModal] = useState(false);
  const [toastNotification, setToastNotification] = useState(null);

  // Receipt details edit/view state toggle (Image 1 vs Image 2)
  const [isHeaderEditing, setIsHeaderEditing] = useState(() => {
    // When editing GRN or explicitly requested to open full GRN, open Section 1 in edit mode!
    if (grn?.openFullEdit || grn?.forceEditHeader) {
      return true;
    }
    // When creating a new GRN (e.g. from + GRN on PO), always open Section 1 in Edit mode
    if (!isExisting || grn?.isNew || grn?.isHeaderSaved === false) {
      return true;
    }
    // Default to true so user has the entire GRN open for editing
    return true;
  });

  const showToast = (message, type = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => {
      setToastNotification(null);
    }, 3200);
  };

  // Track last synced GRN id to prevent overwriting user's active edits on re-render
  const lastGrnIdRef = useRef(grn?.id || null);

  // Sync if grn prop changes
  useEffect(() => {
    if (grn && grn.id) {
      const isNewId = lastGrnIdRef.current !== grn.id;
      if (isNewId) {
        lastGrnIdRef.current = grn.id;
      }

      // If switching to a different GRN or when header is in saved/summary mode, sync latest prop data
      if (isNewId || !isHeaderEditing) {
        const matchedPO = purchaseOrders.find((p) => p.id === grn.poId || (grn.linkedPOs && grn.linkedPOs.includes(p.id)));
        const vName = grn.vendorName || (matchedPO ? getPoVendorName(matchedPO) : '');

        const cleanDate = (d) => {
          if (!d) return '';
          return typeof d === 'string' && d.includes('T') ? d.split('T')[0] : String(d);
        };

        const targetBaleCount = Math.max(0, parseInt(grn.totalBales || grn.numBales || 0, 10));
        let initialBales = [];
        if (grn.bales && grn.bales.length > 0) {
          initialBales = grn.bales.map((b, idx) => {
            const rawPieces = b.pieces || [];
            const normPieces = rawPieces.map((p, pIdx) => {
              if (typeof p === 'object' && p !== null) {
                return {
                  pieceNo: p.pieceNo || `Pc ${pIdx + 1}`,
                  length: p.length !== undefined && p.length !== null ? p.length : ''
                };
              }
              return {
                pieceNo: `Pc ${pIdx + 1}`,
                length: p !== undefined && p !== null ? p : ''
              };
            });

            const piecesCount = (b.piecesCount !== undefined && b.piecesCount !== '' && b.piecesCount !== null && b.piecesCount !== 0 && b.piecesCount !== '0')
              ? String(b.piecesCount)
              : (normPieces.length > 0 ? String(normPieces.length) : '');
            const totalLength = Number(b.totalLength) || normPieces.reduce((s, p) => s + (Number(p.length) || 0), 0);
            const hasCustom = Boolean(b.hasCustomBaleNo || (b.baleNo && String(b.baleNo).trim() !== '' && String(b.baleNo).trim() !== String(idx + 1)));
            const baleNoVal = hasCustom ? String(b.baleNo).trim() : '';

            return {
              baleNo: baleNoVal,
              hasCustomBaleNo: hasCustom,
              itemIdx: b.itemIdx !== undefined ? Number(b.itemIdx) : 0,
              fabricItemLabel: b.fabricItemLabel || b.fabric || b.fabricName || '',
              declaredBaleMeters: b.declaredBaleMeters !== undefined && b.declaredBaleMeters !== null ? String(b.declaredBaleMeters) : '',
              piecesCount,
              totalLength,
              pieces: normPieces
            };
          });
        }

        // Auto-fill remaining bales up to targetBaleCount
        if (targetBaleCount > initialBales.length) {
          for (let i = initialBales.length; i < targetBaleCount; i++) {
            initialBales.push({
              baleNo: '',
              hasCustomBaleNo: false,
              itemIdx: 0,
              fabricItemLabel: '',
              declaredBaleMeters: '',
              piecesCount: '',
              pieces: [],
              totalLength: 0
            });
          }
        }

        const liveBaleM = (grn.bales || []).reduce((sum, b) => {
          const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
          return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
        }, 0);
        const grnEntered = Number(grn.totalMetersEntered) || liveBaleM;
        let resolvedMeters = Number(grn.declaredTotalMeters) || Number(grn.totalQty) || 0;
        if (grnEntered > 0 && resolvedMeters === 0) {
          resolvedMeters = grnEntered;
        }

        setFormData((prev) => ({
          ...prev,
          id: grn.id,
          poId: matchedPO ? matchedPO.id : (grn.poId || prev.poId),
          linkedPOs: grn.linkedPOs || (matchedPO ? [matchedPO.id] : prev.linkedPOs),
          vendorId: grn.vendorId || (matchedPO ? matchedPO.vendorId : prev.vendorId),
          vendorName: vName || prev.vendorName,
          receivedDate: cleanDate(grn.receivedDate || grn.date) || prev.receivedDate,
          vendorChallanNo: grn.vendorChallanNo || grn.challan || prev.vendorChallanNo,
          vendorChallanDate: cleanDate(grn.vendorChallanDate) || prev.vendorChallanDate,
          vendorInvoiceNo: grn.vendorInvoiceNo || grn.invoice || prev.vendorInvoiceNo,
          vendorInvoiceDate: cleanDate(grn.vendorInvoiceDate) || prev.vendorInvoiceDate,
          transporterId: grn.transporterId || prev.transporterId,
          transporterName: grn.transporterName || prev.transporterName,
          lrNo: grn.lrNo || grn.lrNumber || prev.lrNo || '',
          lrNumber: grn.lrNumber || grn.lrNo || prev.lrNumber || '',
          lrDate: cleanDate(grn.lrDate) || prev.lrDate,
          weight: grn.weight !== undefined ? grn.weight : prev.weight,
          totalQty: resolvedMeters > 0 ? String(resolvedMeters) : (isNewId && grn?.isNew ? '' : (prev.totalQty || '')),
          declaredTotalMeters: resolvedMeters > 0 ? resolvedMeters : (isNewId && grn?.isNew ? 0 : (prev.declaredTotalMeters || 0)),
          totalBales: grn.totalBales || grn.numBales || (initialBales.length > 0 ? String(initialBales.length) : prev.totalBales),
          status: grn.status || prev.status,
          bales: initialBales.length > 0 ? initialBales : prev.bales
        }));

        if (isNewId || grn?.openFullEdit || grn?.forceEditHeader) {
          if (grn?.openFullEdit || grn?.forceEditHeader) {
            setIsHeaderEditing(true);
            if (grn?.openFullEdit) {
              const allEdit = {};
              const noSaved = {};
              (initialBales || []).forEach((_, idx) => {
                allEdit[idx] = true;
                noSaved[idx] = false;
              });
              setEditingBaleMap(allEdit);
              setSavedBaleMap(noSaved);
            }
          } else {
            const isHeaderActuallySaved = Boolean(
              !grn.isNew &&
              (grn.isHeaderSaved === true || grn.status === 'Header Saved' || grn.status === 'Completed' || (grn.bales && grn.bales.length > 0))
            );
            setIsHeaderEditing(!isHeaderActuallySaved);
          }
        }
      }
    } else if (!grn && lastGrnIdRef.current !== null) {
      lastGrnIdRef.current = null;
      setFormData({
        id: `GRN-${String(Math.floor(1000 + Math.random() * 9000))}`,
        poId: '',
        linkedPOs: [],
        vendorId: '',
        vendorName: '',
        receivedDate: new Date().toISOString().split('T')[0],
        vendorChallanNo: '',
        vendorChallanDate: '',
        vendorInvoiceNo: '',
        vendorInvoiceDate: '',
        transporterId: '',
        transporterName: '',
        lrNo: '',
        lrNumber: '',
        lrDate: '',
        weight: '',
        totalQty: '',
        declaredTotalMeters: 0,
        totalBales: '',
        status: 'Bale Entry in Progress',
        bales: []
      });
      setIsHeaderEditing(true);
    }
  }, [grn, purchaseOrders]);

  // Link to Quality Check and verify if QC inspection has started or if GRN is submitted to QC / completed
  const linkedQCs = (qualityChecks || []).filter((q) => q && (q.grnRef === formData.id || q.grnId === formData.id));
  const linkedQC = linkedQCs[0] || null;

  // Requirement: Submitting a GRN does NOT lock it from editing.
  // The GRN only becomes locked once QC inspection has actually started or been actioned.
  const hasActiveQcInspection = linkedQCs.some(
    (q) => q && ((q.qcStatus && q.qcStatus !== 'Pending') || ['In Progress', 'Completed', 'Approved', 'Rejected', 'Passed'].includes(q.status))
  );

  const isQcActioned = Boolean(
    formData.isQcActioned ||
    grn?.isQcActioned ||
    (grn?.qcStatus && grn.qcStatus !== 'Pending') ||
    (formData.qcStatus && formData.qcStatus !== 'Pending') ||
    ['QC Approved', 'QC Rejected', 'QC Passed', 'QC In Progress', 'Pending Admin Approval'].includes(formData.status) ||
    ['QC Approved', 'QC Rejected', 'QC Passed', 'QC In Progress', 'Pending Admin Approval'].includes(grn?.status) ||
    hasActiveQcInspection
  );

  useEffect(() => {
    if (isQcActioned && isHeaderEditing) {
      setIsHeaderEditing(false);
    }
  }, [isQcActioned, isHeaderEditing]);

  const isLinkedFromPO = Boolean(grn && ((grn.linkedPOs && grn.linkedPOs.length > 0) || grn.poId));

  // Visual save feedback for Section 1 (Receipt details)
  const [isSectionSaved, setIsSectionSaved] = useState(false);

  // Visual save feedback per bale: tracks saved status permanently
  const [savedBaleMap, setSavedBaleMap] = useState(() => {
    const initialMap = {};
    if (!grn?.openFullEdit) {
      (formData.bales || []).forEach((b, idx) => {
        if (b.isSaved) initialMap[idx] = true;
      });
    }
    return initialMap;
  });

  // Track which bales are currently opened in edit mode
  const [editingBaleMap, setEditingBaleMap] = useState(() => {
    const initialEditMap = {};
    if (grn?.openFullEdit) {
      (formData.bales || []).forEach((_, idx) => {
        initialEditMap[idx] = true;
      });
    }
    return initialEditMap;
  });

  const handleEditBale = (bIdx) => {
    if (isQcActioned) {
      showToast('Bale entries are locked because this GRN has been submitted to QC.', 'warning');
      return;
    }
    setEditingBaleMap((prev) => ({ ...prev, [bIdx]: true }));
    setSavedBaleMap((prev) => ({ ...prev, [bIdx]: false }));
  };

  // Multi-PO selection state (Point 26: Consolidate multiple POs received in same shipment)
  const [showMultiPoPicker, setShowMultiPoPicker] = useState(false);
  const [selectedPoToAdd, setSelectedPoToAdd] = useState('');

  // Collect all linked PO IDs
  const linkedPoIds = (formData.linkedPOs && formData.linkedPOs.length > 0)
    ? formData.linkedPOs
    : (formData.poId && formData.poId !== 'PO-DIRECT' ? [formData.poId] : []);

  // Collect all linked PO objects
  const linkedPOObjects = linkedPoIds
    .map((id) => purchaseOrders.find((p) => p.id === id))
    .filter(Boolean);

  // Current active PO (primary or first linked)
  const currentPO = purchaseOrders.find((p) => p.id === formData.poId) ||
    linkedPOObjects[0] ||
    (isLinkedFromPO ? purchaseOrders.find((p) => p.id === grn?.poId || (grn?.linkedPOs && grn.linkedPOs.includes(p.id))) : null) ||
    null;

  // Ordered meters across ALL linked POs (actual ordered qty) & max allowed with buffer
  const poOrderedMeters = linkedPOObjects.length > 0
    ? linkedPOObjects.reduce((sum, po) => sum + getPoEffectiveOrderedMeters(po), 0)
    : (currentPO ? getPoEffectiveOrderedMeters(currentPO) : Number(grn?.poOrderedMeters || 0));
  const poMaxAllowedMeters = linkedPOObjects.length > 0
    ? linkedPOObjects.reduce((sum, po) => sum + getPoMaxBufferMeters(po), 0)
    : (currentPO ? getPoMaxBufferMeters(currentPO) : poOrderedMeters);
  const totalLinkedOrderedMeters = poOrderedMeters;

  // Existing previous GRNs for these POs (excluding current GRN being edited)
  const previousGrnsForPo = (grns || []).filter(
    (g) => g && g.id !== formData.id && (
      (g.linkedPOs && g.linkedPOs.some((pId) => linkedPoIds.includes(pId))) ||
      linkedPoIds.includes(g.poId)
    )
  );
  const alreadyReceivedMeters = previousGrnsForPo.reduce(
    (sum, g) => sum + (Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0),
    0
  );
  const poPendingMeters = Math.max(0, poOrderedMeters - alreadyReceivedMeters);

  // Requirement: Once PO is 100% fulfilled (e.g. 2,000m / 2,000m received), NO further GRN can be created!
  const isPoAlreadyCompleted = Boolean(
    !isExisting &&
    currentPO &&
    (currentPO.status === 'Completed' || (poOrderedMeters > 0 && poPendingMeters <= 0))
  );

  // Available POs from same vendor to consolidate into this shipment (exclude completed POs with 0m pending)
  const currentVendorId = formData.vendorId || currentPO?.vendorId || (linkedPOObjects[0]?.vendorId);
  const availableVendorPOs = (eligiblePOs || []).filter((p) => {
    if (!p || !p.id) return false;
    if (linkedPoIds.includes(p.id)) return false;
    if (currentVendorId && p.vendorId && p.vendorId !== currentVendorId) return false;
    const poTotalMtrs = getPoEffectiveOrderedMeters(p);
    const poPrevReceived = (grns || []).filter(g => (Array.isArray(g.linkedPOs) && g.linkedPOs.includes(p.id)) || g.poId === p.id)
      .reduce((s, g) => s + (Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0), 0);
    const poBalPending = Math.max(0, poTotalMtrs - poPrevReceived);
    if (!isExisting && (p.status === 'Completed' || (poTotalMtrs > 0 && poBalPending <= 0))) return false;
    return true;
  });

  // Helper to standardize any date string to YYYY-MM-DD
  const toStandardDateStr = (d) => {
    if (!d) return '';
    const str = String(d).split('T')[0].trim();
    if (str.includes('-')) {
      const parts = str.split('-');
      if (parts[0].length === 4) return str;
      if (parts[2]?.length === 4) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    if (str.includes('/')) {
      const parts = str.split('/');
      if (parts[2]?.length === 4) {
        return `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}`;
      }
    }
    return str;
  };

  // Requirement 49: Extract PO creation date and Sent to Vendor date
  const getPoCreationAndSentDates = (poObj) => {
    if (!poObj) return { creationDate: '', sentDate: '', minDate: '', reason: '' };

    const cDate = toStandardDateStr(poObj.date || poObj.createdAt || poObj.poDate);
    let sDate = toStandardDateStr(
      poObj.sentToVendorDate ||
      poObj.sentDate ||
      poObj.vendorSentDate ||
      poObj.dispatchedDate
    );

    if (!sDate && (poObj.status === 'Sent' || poObj.status === 'Sent to Vendor') && cDate) {
      sDate = cDate;
    }

    let minDate = cDate;
    let reason = 'PO creation date';
    if (sDate && (!cDate || sDate > cDate)) {
      minDate = sDate;
      reason = 'Sent to Vendor date';
    } else if (cDate) {
      reason = 'PO creation date';
    }

    return { creationDate: cDate, sentDate: sDate, minDate, reason };
  };

  // Requirement 49: Earliest allowed Receive Date across all linked POs
  const minAllowedReceiveInfo = useMemo(() => {
    const targetPOs = (linkedPOObjects && linkedPOObjects.length > 0)
      ? linkedPOObjects
      : (currentPO ? [currentPO] : []);

    if (targetPOs.length === 0) {
      return { minDate: '', label: '', poId: '' };
    }

    let latestMinDate = '';
    let latestLabel = '';
    let latestPoId = '';

    for (const poObj of targetPOs) {
      const { minDate, reason } = getPoCreationAndSentDates(poObj);
      if (minDate && (!latestMinDate || minDate > latestMinDate)) {
        latestMinDate = minDate;
        latestLabel = `${reason} (${minDate}) of PO ${poObj.id}`;
        latestPoId = poObj.id;
      }
    }

    return { minDate: latestMinDate, label: latestLabel, poId: latestPoId };
  }, [linkedPOObjects, currentPO]);

  // Requirement 49: Real-time validation message for Receive Date
  const receiveDateValidationMsg = useMemo(() => {
    if (!formData.receivedDate || !minAllowedReceiveInfo.minDate) return '';
    const rec = toStandardDateStr(formData.receivedDate);
    const minD = minAllowedReceiveInfo.minDate;
    if (rec && minD && rec < minD) {
      return `Receive Date (${formData.receivedDate}) cannot be earlier than ${minAllowedReceiveInfo.label}.`;
    }
    return '';
  }, [formData.receivedDate, minAllowedReceiveInfo]);

  // Requirement 49: Effective minimum allowed receive date (PO creation date / Sent to Vendor date, or today as fallback)
  const effectiveMinDate = useMemo(() => {
    return minAllowedReceiveInfo.minDate || new Date().toISOString().split('T')[0];
  }, [minAllowedReceiveInfo.minDate]);

  // Requirement 49: Custom restricted calendar state (Old dates completely hidden)
  const datePickerRef = useRef(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [calViewYear, setCalViewYear] = useState(() => new Date().getFullYear());
  const [calViewMonth, setCalViewMonth] = useState(() => new Date().getMonth());

  // Auto-align receivedDate if it is earlier than effectiveMinDate
  useEffect(() => {
    if (effectiveMinDate) {
      const cur = toStandardDateStr(formData.receivedDate);
      if (!cur || cur < effectiveMinDate) {
        setFormData((prev) => ({
          ...prev,
          receivedDate: effectiveMinDate
        }));
      }
    }
  }, [effectiveMinDate]);

  // Click outside to close calendar
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target)) {
        setIsDatePickerOpen(false);
      }
    };
    if (isDatePickerOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDatePickerOpen]);

  const handleOpenCalendar = () => {
    const baseDate = formData.receivedDate || effectiveMinDate || new Date().toISOString().split('T')[0];
    const parts = baseDate.split('-').map(Number);
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      setCalViewYear(parts[0]);
      setCalViewMonth(parts[1] - 1);
    }
    setIsDatePickerOpen((prev) => !prev);
  };

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const minParts = effectiveMinDate ? effectiveMinDate.split('-').map(Number) : [2000, 1, 1];
  const minYear = minParts[0];
  const minMonth = (minParts[1] || 1) - 1; // 0-indexed

  const canGoPrevMonth = (calViewYear > minYear) || (calViewYear === minYear && calViewMonth > minMonth);

  const handlePrevMonth = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canGoPrevMonth) return;
    if (calViewMonth === 0) {
      setCalViewYear((y) => y - 1);
      setCalViewMonth(11);
    } else {
      setCalViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (calViewMonth === 11) {
      setCalViewYear((y) => y + 1);
      setCalViewMonth(0);
    } else {
      setCalViewMonth((m) => m + 1);
    }
  };

  const daysInMonth = new Date(calViewYear, calViewMonth + 1, 0).getDate();
  const firstDayIndex = (new Date(calViewYear, calViewMonth, 1).getDay() + 6) % 7; // Monday = 0

  const renderCalendarDays = () => {
    const cells = [];
    for (let i = 0; i < firstDayIndex; i++) {
      cells.push(<div key={`empty-${i}`} style={{ width: '34px', height: '34px' }} />);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dayStr = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isPast = dayStr < effectiveMinDate;
      const isSelected = dayStr === formData.receivedDate;
      const isToday = dayStr === new Date().toISOString().split('T')[0];

      if (isPast) {
        // Requirement: Old dates are NOT visible in the calendar!
        cells.push(
          <div
            key={dayStr}
            style={{
              width: '34px',
              height: '34px',
              visibility: 'hidden'
            }}
          />
        );
      } else {
        cells.push(
          <button
            key={dayStr}
            type="button"
            className="btn btn-sm p-0 d-flex align-items-center justify-content-center"
            style={{
              width: '34px',
              height: '34px',
              fontSize: '12px',
              fontWeight: isSelected ? '700' : '500',
              borderRadius: '8px',
              border: isSelected ? '1px solid #4338ca' : (isToday ? '1px solid #6366f1' : '1px solid transparent'),
              backgroundColor: isSelected ? '#4f46e5' : (isToday ? '#eef2ff' : '#f8fafc'),
              color: isSelected ? '#ffffff' : (isToday ? '#4338ca' : '#1e293b'),
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setFormData((prev) => ({ ...prev, receivedDate: dayStr }));
              setIsDatePickerOpen(false);
            }}
          >
            {d}
          </button>
        );
      }
    }
    return cells;
  };

  // Link another PO to this shipment (Point 26)
  const handleAddLinkedPO = (poIdToAdd) => {
    if (!poIdToAdd) return;
    const addedPO = purchaseOrders.find((p) => p.id === poIdToAdd);
    setFormData((prev) => {
      const cur = prev.linkedPOs && prev.linkedPOs.length > 0 ? prev.linkedPOs : (prev.poId ? [prev.poId] : []);
      if (cur.includes(poIdToAdd)) return prev;
      const nextLinked = [...cur, poIdToAdd];
      return {
        ...prev,
        poId: prev.poId || poIdToAdd,
        linkedPOs: nextLinked,
        vendorId: prev.vendorId || addedPO?.vendorId || '',
        vendorName: prev.vendorName || (addedPO ? getPoVendorName(addedPO) : '')
      };
    });
    setSelectedPoToAdd('');
    showToast(`PO ${poIdToAdd} linked to this shipment!`, 'info');
  };

  // Unlink a PO from this shipment
  const handleUnlinkPO = (poIdToRemove) => {
    setFormData((prev) => {
      const cur = (prev.linkedPOs || []).filter((id) => id !== poIdToRemove);
      return {
        ...prev,
        linkedPOs: cur,
        poId: cur[0] || ''
      };
    });
    showToast(`PO ${poIdToRemove} unlinked from shipment.`, 'info');
  };

  // Build PO item options for bales
  const getPoItemLabel = (item) => {
    if (!item) return 'Fabric Item';
    const name = item.fabricName || item.fabricQuality || 'Fabric';
    const width = item.width ? ` (${item.width}")` : '';
    const color = item.colorName ? ` — ${item.colorName}` : '';
    return `${name}${width}${color}`;
  };

  // Collect line items across all linked POs
  const allLinkedPoItems = [];
  linkedPOObjects.forEach((po) => {
    (po.items || []).forEach((it) => {
      allLinkedPoItems.push({
        ...it,
        poId: po.id,
        label: linkedPOObjects.length > 1 ? `[${po.id}] ${getPoItemLabel(it)}` : getPoItemLabel(it)
      });
    });
  });

  const poItems = allLinkedPoItems.length > 0
    ? allLinkedPoItems
    : (currentPO && currentPO.items && currentPO.items.length > 0 ? currentPO.items : []);

  const poItemLabels = poItems.map((it) => it.label || getPoItemLabel(it));

  // Live computed fulfillment & pending metrics for every fabric line item across all linked POs
  const poItemFulfillments = useMemo(() => {
    const list = [];
    const targetPOs = (linkedPOObjects && linkedPOObjects.length > 0)
      ? linkedPOObjects
      : (currentPO ? [currentPO] : []);

    targetPOs.forEach((poObj) => {
      const pId = String(poObj.id || '').trim();
      const items = poObj.items || [];

      // Calculate previous received meters for each item from other GRNs (excluding this current GRN)
      const otherGrns = (grns || []).filter((g) => g && g.id !== formData.id);
      const itemFuls = calculatePoFabricFulfillment(poObj, otherGrns);

      items.forEach((it, itIdx) => {
        const ful = itemFuls.find((f) => f.index === itIdx);
        const ordered = getPoItemEffectiveQty(it, poObj);
        const prevReceived = ful ? ful.received : 0;
        const pending = Math.max(0, ordered - prevReceived);

        // Standard labels used in dropdowns
        const rawLabel = getPoItemLabel(it);
        const fullLabel = targetPOs.length > 1 ? `[${pId}] ${rawLabel}` : rawLabel;

        // Calculate how many meters are currently entered in THIS GRN for this specific item
        let currentGrnMeters = 0;
        (formData.bales || []).forEach((b) => {
          const isMixed = isBaleMixed(b);
          if (isMixed && Array.isArray(b.pieces) && b.pieces.length > 0) {
            b.pieces.forEach((p) => {
              const pLen = Number(typeof p === 'object' && p !== null ? (p.length !== undefined ? p.length : p.meters) : p) || 0;
              const pQ = typeof p === 'object' && p !== null ? (p.fabricQuality || '') : '';
              const pPo = typeof p === 'object' && p !== null ? (p.poId || '') : (b.poId || '');
              if (isPieceOrBaleMatchForItem(pQ, pPo, it, items, itIdx, pId, targetPOs.length > 1)) {
                currentGrnMeters += pLen;
              }
            });
          } else {
            const bLbl = b.fabricItemLabel || b.fabricName || '';
            const bPo = b.poId || '';
            if (isPieceOrBaleMatchForItem(bLbl, bPo, it, items, itIdx, pId, targetPOs.length > 1)) {
              const bLen = (Array.isArray(b.pieces) && b.pieces.length > 0)
                ? b.pieces.reduce((s, p) => s + (Number(typeof p === 'object' ? (p.length !== undefined ? p.length : p.meters) : p) || 0), 0)
                : (Number(b.totalLength) || 0);
              currentGrnMeters += bLen;
            }
          }
        });

        currentGrnMeters = Math.round(currentGrnMeters * 100) / 100;
        const remainingBalance = Math.round((pending - currentGrnMeters) * 100) / 100;
        const excess = Math.max(0, Math.round((currentGrnMeters - pending) * 100) / 100);
        const isOver = excess > 0.01;

        list.push({
          poId: pId,
          poNumber: poObj.poNumber || pId,
          itemIndex: itIdx,
          fabricName: it.fabricName || it.fabricQuality || 'Fabric',
          colorName: it.colorName || it.color || '',
          width: it.width || '',
          label: fullLabel,
          rawLabel,
          ordered,
          prevReceived,
          pending,
          currentGrnMeters,
          remainingBalance,
          excess,
          isOver
        });
      });
    });

    return list;
  }, [linkedPOObjects, currentPO, grns, formData.id, formData.bales]);

  // Build master fabric options (Cotton, Rayon, Silk, Georgette, etc.)
  const masterFabricLabels = [];
  (fabrics || []).forEach((f) => {
    if (!f) return;
    const qName = f.qualityName || f.name || f.fabricName || '';
    if (!qName) return;
    if (Array.isArray(f.widths) && f.widths.length > 0) {
      f.widths.forEach((w) => {
        const lbl = `${qName} (${w}")`;
        if (!masterFabricLabels.includes(lbl)) {
          masterFabricLabels.push(lbl);
        }
      });
    } else {
      if (!masterFabricLabels.includes(qName)) {
        masterFabricLabels.push(qName);
      }
    }
  });

  const defaultFabricLabel = poItemLabels[0] || masterFabricLabels[0] || 'Fabric';

  // When PO is changed in Source document dropdown
  const handlePOChange = (newPoId) => {
    if (!newPoId) {
      setFormData((prev) => ({
        ...prev,
        poId: '',
        linkedPOs: [],
        vendorId: '',
        vendorName: '',
        totalQty: '',
        declaredTotalMeters: 0
      }));
      return;
    }

    if (newPoId === 'PO-DIRECT') {
      const defaultV = vendors[0] || {};
      setFormData((prev) => ({
        ...prev,
        poId: 'PO-DIRECT',
        linkedPOs: [],
        vendorId: prev.vendorId || defaultV.id || 'DIRECT',
        vendorName: prev.vendorName || defaultV.name || 'Direct Vendor'
      }));
      return;
    }

    const selectedPO = purchaseOrders.find((p) => p.id === newPoId);
    if (!selectedPO) return;

    const vName = getPoVendorName(selectedPO);

    // Calculate remaining pending balance for the selected PO (including buffer if configured)
    const poTotalM = getPoEffectiveOrderedMeters(selectedPO);
    const prevM = (grns || []).filter(g => (Array.isArray(g.linkedPOs) && g.linkedPOs.includes(selectedPO.id)) || g.poId === selectedPO.id)
      .reduce((s, g) => s + (Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0), 0);
    const pend = Math.max(0, poTotalM - prevM);

    setFormData((prev) => {
      const firstPoItem = selectedPO.items && selectedPO.items[0];
      const poWidth = firstPoItem?.width ? String(firstPoItem.width).replace(/"/g, '').trim() : '';
      const poFold = firstPoItem?.fold !== undefined && firstPoItem?.fold !== null ? String(firstPoItem.fold).replace(/%/g, '').trim() : '';

      // Requirement 49: Validate and align receivedDate to not be earlier than PO creation date or Sent to Vendor date
      const { minDate } = getPoCreationAndSentDates(selectedPO);
      const todayStr = new Date().toISOString().split('T')[0];
      let nextReceivedDate = prev.receivedDate;
      if (!nextReceivedDate) {
        nextReceivedDate = (minDate && minDate > todayStr) ? minDate : todayStr;
      } else if (minDate && toStandardDateStr(nextReceivedDate) < minDate) {
        nextReceivedDate = minDate;
      }

      // If bales exist, keep their assignments or update default
      const updatedBales = (prev.bales || []).map((b) => {
        const item = selectedPO.items && selectedPO.items[0];
        return {
          ...b,
          itemIdx: 0,
          fabricItemLabel: b.fabricItemLabel || (item ? getPoItemLabel(item) : defaultFabricLabel),
          isSaved: false
        };
      });

      return {
        ...prev,
        poId: newPoId,
        linkedPOs: [newPoId],
        vendorId: selectedPO.vendorId,
        vendorName: vName,
        receivedDate: nextReceivedDate,
        width: poWidth || prev.width,
        pannaWidth: poWidth || prev.pannaWidth,
        fold: poFold || prev.fold,
        fabricFolding: poFold || prev.fabricFolding,
        totalQty: '',
        declaredTotalMeters: 0,
        bales: updatedBales
      };
    });
  };

  // Handle No. of bales input change (only updates count, does NOT auto-generate bales)
  const handleBaleCountChange = (val) => {
    setFormData((prev) => ({
      ...prev,
      totalBales: val
    }));
  };

  // Generate Bales action
  const handleGenerateBales = () => {
    if (isPoAlreadyCompleted) {
      showToast(`Purchase Order ${currentPO?.id} is already 100% fulfilled (${poOrderedMeters.toLocaleString()}m received). No further GRN can be created.`, 'warning');
      return;
    }
    if (isQcActioned) {
      showToast('Bales cannot be altered because this GRN is locked.', 'warning');
      return;
    }
    const count = Math.max(0, parseInt(formData.totalBales, 10) || 0);
    if (count <= 0) {
      showToast('Please enter a valid number of bales (greater than 0).', 'warning');
      return;
    }

    const currentBales = formData.bales || [];
    const newBales = [];

    for (let i = 0; i < count; i++) {
      if (currentBales[i]) {
        newBales.push(currentBales[i]);
      } else {
        const assignedLabel = (poItemLabels.length > 0 ? (poItemLabels[i % poItemLabels.length] || poItemLabels[0]) : defaultFabricLabel);
        newBales.push({
          baleNo: '',
          hasCustomBaleNo: false,
          itemIdx: i % (poItemLabels.length || 1),
          fabricItemLabel: assignedLabel,
          isMixedFabric: false,
          piecesCount: '',
          pieces: [],
          totalLength: 0,
          isSaved: false
        });
      }
    }

    setFormData((prev) => ({
      ...prev,
      totalBales: String(count),
      bales: newBales
    }));
  };

  // Handle Bale removal
  const handleRemoveBale = (baleIdx) => {
    setFormData((prev) => {
      const updated = prev.bales.filter((_, idx) => idx !== baleIdx);
      return {
        ...prev,
        totalBales: String(updated.length),
        bales: updated
      };
    });
    setSavedBaleMap((prev) => {
      const nextMap = { ...prev };
      delete nextMap[baleIdx];
      return nextMap;
    });
  };

  // Handle Bale Number change
  const handleBaleNoChange = (baleIdx, val) => {
    setFormData((prev) => {
      const updated = [...prev.bales];
      updated[baleIdx] = {
        ...updated[baleIdx],
        baleNo: val,
        hasCustomBaleNo: Boolean(val && val.trim() !== ''),
        isSaved: false
      };
      return { ...prev, bales: updated };
    });
    setSavedBaleMap((prev) => ({ ...prev, [baleIdx]: false }));
  };

  // Handle Bale Fabric Selection change (Supports PO items + all master fabrics + Mixed Bale for Point 27)
  const handleBaleFabricChange = (baleIdx, newFabricLabel) => {
    setFormData((prev) => {
      const updated = [...prev.bales];
      const isMixed = newFabricLabel === 'MIXED_FABRIC' || (typeof newFabricLabel === 'string' && newFabricLabel.toLowerCase().includes('mixed'));
      const poMatch = String(newFabricLabel || '').match(/^\[(.*?)\]/);
      const assignedPoId = poMatch ? poMatch[1].trim() : (prev.poId || '');

      const curPieces = updated[baleIdx]?.pieces || [];
      const updatedPieces = curPieces.map((p, pIdx) => {
        const pQuality = isMixed
          ? (p.fabricQuality && p.fabricQuality !== 'MIXED_FABRIC' ? p.fabricQuality : (poItemLabels[pIdx % (poItemLabels.length || 1)] || poItemLabels[0] || defaultFabricLabel))
          : newFabricLabel;
        const pPoMatch = String(pQuality || '').match(/^\[(.*?)\]/);
        const pPo = pPoMatch ? pPoMatch[1].trim() : assignedPoId;

        return {
          ...(typeof p === 'object' && p !== null ? p : { pieceNo: `Pc ${pIdx + 1}`, length: p }),
          fabricQuality: pQuality,
          poId: pPo
        };
      });

      updated[baleIdx] = {
        ...updated[baleIdx],
        fabricItemLabel: isMixed ? 'MIXED_FABRIC' : newFabricLabel,
        fabricName: isMixed ? 'Mixed Fabric' : newFabricLabel,
        isMixedFabric: isMixed,
        poId: assignedPoId,
        pieces: updatedPieces,
        isSaved: false
      };
      return { ...prev, bales: updated };
    });
    setSavedBaleMap((prev) => ({ ...prev, [baleIdx]: false }));
  };

  // Handle Piece-level Fabric change (Point 27: single bale containing multiple fabric qualities)
  const handlePieceFabricChange = (baleIdx, pieceIdx, newQuality) => {
    setFormData((prev) => {
      const updated = [...prev.bales];
      const targetBale = { ...updated[baleIdx], isSaved: false };
      const updatedPieces = [...(targetBale.pieces || [])];
      const pPoMatch = String(newQuality || '').match(/^\[(.*?)\]/);
      const piecePoId = pPoMatch ? pPoMatch[1].trim() : (targetBale.poId || prev.poId || '');

      updatedPieces[pieceIdx] = {
        ...(typeof updatedPieces[pieceIdx] === 'object' && updatedPieces[pieceIdx] !== null
          ? updatedPieces[pieceIdx]
          : { pieceNo: `Pc ${pieceIdx + 1}`, length: updatedPieces[pieceIdx] }),
        fabricQuality: newQuality,
        poId: piecePoId
      };
      targetBale.pieces = updatedPieces;
      updated[baleIdx] = targetBale;
      return { ...prev, bales: updated };
    });
    setSavedBaleMap((prev) => ({ ...prev, [baleIdx]: false }));
  };

  // Set number of pieces inside a bale
  const handleSetPieceCount = (baleIdx, newCount) => {
    const count = Math.max(0, parseInt(newCount, 10) || 0);

    setFormData((prev) => {
      const updatedBales = [...prev.bales];
      const targetBale = { ...updatedBales[baleIdx] };
      const curPieces = targetBale.pieces || [];
      const nextPieces = [];

      for (let p = 0; p < count; p++) {
        if (curPieces[p]) {
          nextPieces.push(curPieces[p]);
        } else {
          const isMixed = isBaleMixed(targetBale);
          const assignedQuality = isMixed
            ? (poItemLabels[p % (poItemLabels.length || 1)] || poItemLabels[0] || defaultFabricLabel)
            : (targetBale.fabricItemLabel || defaultFabricLabel);
          const pPoMatch = String(assignedQuality || '').match(/^\[(.*?)\]/);
          const piecePoId = pPoMatch ? pPoMatch[1].trim() : (targetBale.poId || prev.poId || '');
          nextPieces.push({
            pieceNo: `Pc ${p + 1}`,
            length: '',
            fabricQuality: assignedQuality,
            poId: piecePoId
          });
        }
      }

      targetBale.piecesCount = (newCount && newCount !== '0' && count > 0) ? String(count) : '';
      targetBale.pieces = nextPieces;
      targetBale.totalLength = nextPieces.reduce((sum, it) => sum + (Number(it.length) || 0), 0);
      targetBale.isSaved = false;
      updatedBales[baleIdx] = targetBale;

      return { ...prev, bales: updatedBales };
    });
    setSavedBaleMap((prev) => ({ ...prev, [baleIdx]: false }));
  };

  // Piece meter input change
  const handlePieceMeterChange = (baleIdx, pieceIdx, val) => {
    setFormData((prev) => {
      const updatedBales = [...prev.bales];
      const targetBale = { ...updatedBales[baleIdx] };
      const updatedPieces = [...targetBale.pieces];

      updatedPieces[pieceIdx] = {
        ...updatedPieces[pieceIdx],
        length: val
      };

      targetBale.pieces = updatedPieces;
      targetBale.totalLength = updatedPieces.reduce((sum, it) => sum + (Number(it.length) || 0), 0);
      targetBale.isSaved = false;
      updatedBales[baleIdx] = targetBale;

      return { ...prev, bales: updatedBales };
    });
    setSavedBaleMap((prev) => ({ ...prev, [baleIdx]: false }));
  };

  // Calculate live total meters entered across all pieces in all bales
  const totalMetersEntered = Math.round(
    (formData.bales || []).reduce((sum, b) => {
      const piecesArr = Array.isArray(b?.pieces) ? b.pieces : [];
      const pLen = piecesArr.reduce((ps, p) => ps + (Number(typeof p === 'object' && p !== null ? p.length : p) || 0), 0);
      return sum + pLen;
    }, 0) * 100
  ) / 100;

  // Calculate live total of Declared Bale Qty (m) across all containers
  const totalDeclaredBaleMeters = Math.round(
    (formData.bales || []).reduce((sum, b) => sum + (parseFloat(b.declaredBaleMeters) || 0), 0) * 100
  ) / 100;

  // Declared total meters from header
  const declaredTotal = Number(formData.declaredTotalMeters || formData.totalQty || 0);

  const hasBaleEntries = (formData.bales || []).some((b) =>
    (b.pieces || []).some((p) => (Number(typeof p === 'object' && p !== null ? p.length : p) || 0) > 0)
  );
  const hasDeclaredBaleEntries = (formData.bales || []).some((b) => (parseFloat(b.declaredBaleMeters) || 0) > 0);
  const isBaleQtyMatch = declaredTotal > 0 && Math.abs(totalDeclaredBaleMeters - declaredTotal) < 0.01;
  const isMatch = declaredTotal > 0 && Math.abs(totalMetersEntered - declaredTotal) < 0.01;

  // Requirement 57: Effective GRN meters for real-time FIFO allocation calculation
  const effectiveGrnMeters = totalMetersEntered > 0
    ? totalMetersEntered
    : (totalDeclaredBaleMeters > 0 ? totalDeclaredBaleMeters : (declaredTotal > 0 ? declaredTotal : 0));

  // Requirement 57: Live FIFO (First-In, First-Out) PO Allocation
  const fifoPoAllocations = useMemo(() => {
    if (!linkedPOObjects || linkedPOObjects.length === 0) return [];
    const priorGrns = (grns || []).filter((g) => g && g.id !== formData.id);
    return calculateFifoPoAllocations(linkedPOObjects, effectiveGrnMeters, priorGrns);
  }, [linkedPOObjects, effectiveGrnMeters, grns, formData.id]);

  const poAllocationsMap = useMemo(() => {
    const map = {};
    fifoPoAllocations.forEach((alloc) => {
      map[alloc.poId] = alloc.allocatedInThisGrn;
    });
    return map;
  }, [fifoPoAllocations]);

  // Live fabric breakdown across all bales (supports mixed bales and multi-PO items)
  const fabricBreakdown = {};
  (formData.bales || []).forEach((b) => {
    const isMixed = isBaleMixed(b);
    if (isMixed && b.pieces && b.pieces.length > 0) {
      b.pieces.forEach((p) => {
        const fLabel = p.fabricQuality || defaultFabricLabel;
        const pLen = Number(p.length) || 0;
        if (!fabricBreakdown[fLabel]) {
          fabricBreakdown[fLabel] = { totalMeters: 0, baleCount: 1, pieceCount: 0 };
        }
        fabricBreakdown[fLabel].totalMeters += pLen;
        fabricBreakdown[fLabel].pieceCount += 1;
      });
    } else {
      const fLabel = b.fabricItemLabel || defaultFabricLabel;
      const bLen = Number(b.totalLength) || 0;
      const pCount = (b.pieces || []).length || 0;
      if (!fabricBreakdown[fLabel]) {
        fabricBreakdown[fLabel] = { totalMeters: 0, baleCount: 0, pieceCount: 0 };
      }
      fabricBreakdown[fLabel].totalMeters += bLen;
      fabricBreakdown[fLabel].baleCount += 1;
      fabricBreakdown[fLabel].pieceCount += pCount;
    }
  });

  // Cancel action: clears all fields and exits back to GRN list
  const handleCancel = () => {
    setFormData({
      id: '',
      poId: '',
      linkedPOs: [],
      vendorId: '',
      vendorName: '',
      receivedDate: '',
      vendorChallanNo: '',
      vendorChallanDate: '',
      vendorInvoiceNo: '',
      vendorInvoiceDate: '',
      transporterId: '',
      transporterName: '',
      lrNo: '',
      lrDate: '',
      weight: '',
      totalQty: '',
      declaredTotalMeters: 0,
      totalBales: '',
      status: 'Bale Entry in Progress',
      bales: []
    });
    if (onBack) {
      onBack();
    }
  };

  // Save Progress (Finish Later) - Saves all current progress as DRAFT and exits back to GRN List without sending to QC
  const handleSaveProgress = () => {
    if (!formData.poId && (!formData.linkedPOs || formData.linkedPOs.length === 0)) {
      showToast('Please select a Source document (Purchase Order).', 'warning');
      return;
    }
    if (receiveDateValidationMsg) {
      showToast(receiveDateValidationMsg, 'warning');
      return;
    }

    const resolvedPoId = formData.poId || (formData.linkedPOs && formData.linkedPOs[0]) || grn?.poId || currentPO?.id || 'PO-DIRECT';
    const selectedPO = purchaseOrders.find((p) => p.id === resolvedPoId) || currentPO;
    const firstPoItem = selectedPO?.items?.[0];
    const fabricItem = firstPoItem
      ? firstPoItem.fabricName || firstPoItem.fabricQuality
      : (formData.fabricName || (fabrics[0]?.qualityName || 'Fabric'));
    const colorVal = firstPoItem?.colorName || firstPoItem?.color || formData.colorName || '';
    const colorHexVal = firstPoItem?.colorHex || formData.colorHex || '';
    const fabricIdVal = firstPoItem?.fabricId || formData.fabricId || '';
    const widthVal = firstPoItem?.width ? String(firstPoItem.width).replace(/"/g, '').trim() : (formData.width || '44');
    const foldVal = firstPoItem?.fold !== undefined && firstPoItem?.fold !== null ? String(firstPoItem.fold).replace(/%/g, '').trim() : (formData.fold || formData.fabricFolding || '100');
    const vName = formData.vendorName || (selectedPO ? getPoVendorName(selectedPO) : (grn?.vendorName || vendors[0]?.name || 'Direct Vendor'));
    const vId = formData.vendorId || selectedPO?.vendorId || grn?.vendorId || vendors[0]?.id || 'V-DIRECT';

    const normalizedBales = (formData.bales || []).map((b, idx) => {
      const isMixed = isBaleMixed(b);
      const rawPieces = b.pieces || [];
      const normPieces = rawPieces.map((p, pIdx) => {
        const pLen = typeof p === 'object' && p !== null ? (p.length !== undefined && p.length !== null ? p.length : '') : (p !== undefined && p !== null ? p : '');
        const pQuality = typeof p === 'object' && p !== null ? (p.fabricQuality || '') : '';
        const assignedQuality = pQuality || (isMixed ? (poItemLabels[pIdx % (poItemLabels.length || 1)] || defaultFabricLabel) : (b.fabricItemLabel || defaultFabricLabel));
        const pPoMatch = String(assignedQuality || '').match(/^[(.*?)]/);
        const piecePoId = pPoMatch ? pPoMatch[1].trim() : (typeof p === 'object' && p?.poId ? p.poId : (b.poId || resolvedPoId));

        return {
          pieceNo: (typeof p === 'object' && p?.pieceNo) || `Pc ${pIdx + 1}`,
          length: pLen,
          fabricQuality: assignedQuality,
          poId: piecePoId
        };
      });
      const normPieceSum = normPieces.reduce((s, p) => s + (Number(p.length) || 0), 0);
      const bTotal = normPieceSum > 0
        ? normPieceSum
        : (parseFloat(b.declaredBaleMeters) || 0);
      const hasCustom = Boolean(b.hasCustomBaleNo || (b.baleNo && String(b.baleNo).trim() !== '' && String(b.baleNo).trim() !== String(idx + 1)));
      const baleNoVal = hasCustom ? String(b.baleNo).trim() : '';
      const bAssignedLabel = isMixed ? 'MIXED_FABRIC' : (b.fabricItemLabel || defaultFabricLabel);
      const bPoMatch = String(bAssignedLabel || '').match(/^[(.*?)]/);
      const balePoId = bPoMatch ? bPoMatch[1].trim() : (b.poId || resolvedPoId);

      return {
        ...b,
        baleNo: baleNoVal,
        hasCustomBaleNo: hasCustom,
        fabricItemLabel: bAssignedLabel,
        fabricName: isMixed ? 'Mixed Fabric' : (b.fabricItemLabel || defaultFabricLabel),
        isMixedFabric: isMixed,
        poId: balePoId,
        pieces: normPieces,
        totalLength: bTotal,
        piecesCount: (b.piecesCount && b.piecesCount !== '0' && b.piecesCount !== 0) ? String(b.piecesCount) : (normPieces.length > 0 ? String(normPieces.length) : ''),
        isSaved: true
      };
    });

    const liveTotalMeters = Math.round(
      normalizedBales.reduce((sum, b) => sum + (Number(b.totalLength) || 0), 0) * 100
    ) / 100;

    let finalDeclaredTotal = declaredTotal;
    const poMaxPendingAllowed = Math.max(0, poMaxAllowedMeters - alreadyReceivedMeters);
    if (poMaxPendingAllowed > 0 && liveTotalMeters > poMaxPendingAllowed) {
      showToast(
        `Total bale meters (${liveTotalMeters.toLocaleString()}m) cannot exceed max allowed PO balance (${poMaxPendingAllowed.toLocaleString()}m)! Please correct the piece entries.`,
        'danger'
      );
      return;
    }

    if (liveTotalMeters > 0 && finalDeclaredTotal === 0) {
      finalDeclaredTotal = liveTotalMeters;
    }

    const payload = {
      ...formData,
      poId: resolvedPoId,
      linkedPOs: formData.linkedPOs && formData.linkedPOs.length > 0 ? formData.linkedPOs : (resolvedPoId && resolvedPoId !== 'PO-DIRECT' ? [resolvedPoId] : []),
      vendorId: vId,
      vendorName: vName,
      status: 'Draft',
      isSubmittedToQC: false,
      isQcActioned: false,
      isHeaderSaved: true,
      date: formData.receivedDate || new Date().toISOString().split('T')[0],
      fabricName: fabricItem,
      fabricId: fabricIdVal,
      colorName: colorVal,
      colorHex: colorHexVal,
      width: widthVal,
      pannaWidth: widthVal,
      fold: foldVal,
      fabricFolding: foldVal,
      declaredTotalMeters: finalDeclaredTotal > 0 ? finalDeclaredTotal : liveTotalMeters,
      totalQty: finalDeclaredTotal > 0 ? String(finalDeclaredTotal) : (liveTotalMeters > 0 ? String(liveTotalMeters) : (formData.totalQty || '')),
      lrNumber: formData.lrNo || formData.lrNumber || '',
      lrNo: formData.lrNo || formData.lrNumber || '',
      totalMetersEntered: liveTotalMeters,
      poAllocations: poAllocationsMap,
      bales: normalizedBales
    };

    if (onSaveGRN) {
      try {
        onSaveGRN(payload, false, true);
      } catch (err) {
        console.warn('Error saving GRN progress:', err);
      }
    }

    if (onExitToList) {
      onExitToList();
    } else if (onBack) {
      onBack();
    }
  };

  // Point 36: Save This Section (Receipt Details)
  const handleSaveHeaderOnly = () => {
    if (!formData.poId && (!formData.linkedPOs || formData.linkedPOs.length === 0)) {
      showToast('Please select a Source document (Purchase Order).', 'warning');
      return;
    }
    // Requirement 49: Validate Receive Date against PO creation date / Sent to Vendor date
    if (receiveDateValidationMsg) {
      showToast(receiveDateValidationMsg, 'warning');
      return;
    }
    if (isPoAlreadyCompleted) {
      showToast(`Purchase Order ${currentPO?.id} is already 100% fulfilled (${poOrderedMeters.toLocaleString()}m received). No further GRN can be created.`, 'warning');
      return;
    }
    if (isQcActioned) {
      showToast('Receipt details are locked because this GRN has been submitted to QC.', 'warning');
      return;
    }

    const curDeclared = Number(formData.declaredTotalMeters || formData.totalQty || 0);
    const poMaxPendingAllowed = Math.max(0, poMaxAllowedMeters - alreadyReceivedMeters);
    if (poMaxPendingAllowed > 0 && curDeclared > poMaxPendingAllowed) {
      showToast(
        `Declared Total quantity (${curDeclared.toLocaleString()}m) cannot exceed max allowed balance including buffer (${poMaxPendingAllowed.toLocaleString()}m)!`,
        'danger'
      );
      return;
    }

    const resolvedPoId = formData.poId || (formData.linkedPOs && formData.linkedPOs[0]) || grn?.poId || (grn?.linkedPOs && grn.linkedPOs[0]) || currentPO?.id || 'PO-DIRECT';

    const selectedPO = purchaseOrders.find((p) => p.id === resolvedPoId) || currentPO;
    const firstPoItem = selectedPO?.items?.[0];
    const fabricItem = firstPoItem
      ? firstPoItem.fabricName || firstPoItem.fabricQuality
      : (formData.fabricName || (fabrics[0]?.qualityName || 'Fabric'));
    const colorVal = firstPoItem?.colorName || firstPoItem?.color || formData.colorName || '';
    const colorHexVal = firstPoItem?.colorHex || formData.colorHex || '';
    const fabricIdVal = firstPoItem?.fabricId || formData.fabricId || '';
    const widthVal = firstPoItem?.width ? String(firstPoItem.width).replace(/"/g, '').trim() : (formData.width || '44');
    const foldVal = firstPoItem?.fold !== undefined && firstPoItem?.fold !== null ? String(firstPoItem.fold).replace(/%/g, '').trim() : (formData.fold || formData.fabricFolding || '100');
    const vName = formData.vendorName || (selectedPO ? getPoVendorName(selectedPO) : (grn?.vendorName || vendors[0]?.name || 'Direct Vendor'));
    const vId = formData.vendorId || selectedPO?.vendorId || grn?.vendorId || vendors[0]?.id || 'V-DIRECT';

    const count = Math.max(0, parseInt(formData.totalBales, 10) || 0);
    const currentBales = formData.bales || [];
    let nextBales = [...currentBales];

    if (count > 0 && nextBales.length !== count) {
      const generated = [];
      for (let i = 0; i < count; i++) {
        if (nextBales[i]) {
          generated.push(nextBales[i]);
        } else {
          const assignedLabel = (poItemLabels.length > 0 ? (poItemLabels[i % poItemLabels.length] || poItemLabels[0]) : defaultFabricLabel);
          generated.push({
            baleNo: '',
            hasCustomBaleNo: false,
            itemIdx: i % (poItemLabels.length || 1),
            fabricItemLabel: assignedLabel,
            isMixedFabric: false,
            piecesCount: '',
            pieces: [],
            totalLength: 0,
            isSaved: false
          });
        }
      }
      nextBales = generated;
    }

    const payload = {
      ...formData,
      poId: resolvedPoId,
      linkedPOs: formData.linkedPOs && formData.linkedPOs.length > 0 ? formData.linkedPOs : (resolvedPoId && resolvedPoId !== 'PO-DIRECT' ? [resolvedPoId] : []),
      vendorId: vId,
      vendorName: vName,
      status: formData.status === 'Completed' ? 'Completed' : 'Header Saved',
      isSubmittedToQC: formData.status === 'Completed' ? Boolean(formData.isSubmittedToQC) : false,
      isHeaderSaved: true,
      isNew: false,
      date: formData.receivedDate || new Date().toISOString().split('T')[0],
      fabricName: fabricItem,
      fabricId: fabricIdVal,
      colorName: colorVal,
      colorHex: colorHexVal,
      width: widthVal,
      pannaWidth: widthVal,
      fold: foldVal,
      fabricFolding: foldVal,
      declaredTotalMeters: declaredTotal > 0 ? declaredTotal : totalMetersEntered,
      totalQty: declaredTotal > 0 ? String(declaredTotal) : (totalMetersEntered > 0 ? String(totalMetersEntered) : (formData.totalQty || '')),
      lrNumber: formData.lrNo || formData.lrNumber || '',
      lrNo: formData.lrNo || formData.lrNumber || '',
      totalBales: count > 0 ? String(count) : (formData.totalBales || ''),
      totalMetersEntered,
      poAllocations: poAllocationsMap,
      bales: nextBales
    };

    // Update local state immediately with complete saved details
    setFormData((prev) => ({
      ...prev,
      ...payload
    }));
    setIsHeaderEditing(false);
    setIsSectionSaved(true);

    setIsSectionSaved(true);
    // Transition Section 1 to saved summary view mode as per Section 13.3
    setIsHeaderEditing(false);

    if (onSaveGRN) {
      try {
        onSaveGRN(payload, false);
      } catch (err) {
        console.warn('Error saving GRN header:', err);
      }
    }
    showToast('Receipt details saved successfully! Click "Edit" anytime to modify.', 'success');
  };

  // Point 36: Save an individual bale record or all bales
  const handleSaveAllBales = (specificBaleIdx = null) => {
    // Requirement 49: Validate Receive Date against PO creation date / Sent to Vendor date
    if (receiveDateValidationMsg) {
      showToast(receiveDateValidationMsg, 'warning');
      return;
    }
    if (isPoAlreadyCompleted) {
      showToast(`Purchase Order ${currentPO?.id} is already 100% fulfilled (${poOrderedMeters.toLocaleString()}m received). No further GRN can be created.`, 'warning');
      return;
    }
    if (isQcActioned) {
      showToast('Bale entries are locked because this GRN has been submitted to QC.', 'warning');
      return;
    }

    if (specificBaleIdx !== null && specificBaleIdx !== undefined) {
      const targetBale = (formData.bales || [])[specificBaleIdx];
      if (targetBale) {
        const decBale = parseFloat(targetBale.declaredBaleMeters) || 0;
        const actBale = (targetBale.pieces || []).reduce((s, p) => s + (Number(typeof p === 'object' && p !== null ? p.length : p) || 0), 0);
        if (actBale > 0 && decBale > 0 && Math.abs(actBale - decBale) > 0.01) {
          showToast(
            `Container #${specificBaleIdx + 1}: Piece total (${actBale}m) does not match Declared Bale Qty (${decBale}m)!`,
            'danger'
          );
          return;
        }
      }
    }

    // Over-inwarding allowed as per user workflow

    const resolvedPoId = formData.poId || (formData.linkedPOs && formData.linkedPOs[0]) || grn?.poId || (grn?.linkedPOs && grn.linkedPOs[0]) || currentPO?.id || 'PO-DIRECT';

    const selectedPO = purchaseOrders.find((p) => p.id === resolvedPoId) || currentPO;
    const firstPoItem = selectedPO?.items?.[0];
    const fabricItem = firstPoItem
      ? firstPoItem.fabricName || firstPoItem.fabricQuality
      : (formData.fabricName || (fabrics[0]?.qualityName || 'Fabric'));
    const colorVal = firstPoItem?.colorName || firstPoItem?.color || formData.colorName || '';
    const colorHexVal = firstPoItem?.colorHex || formData.colorHex || '';
    const fabricIdVal = firstPoItem?.fabricId || formData.fabricId || '';
    const widthVal = firstPoItem?.width ? String(firstPoItem.width).replace(/"/g, '').trim() : (formData.width || '44');
    const foldVal = firstPoItem?.fold !== undefined && firstPoItem?.fold !== null ? String(firstPoItem.fold).replace(/%/g, '').trim() : (formData.fold || formData.fabricFolding || '100');
    const vName = formData.vendorName || (selectedPO ? getPoVendorName(selectedPO) : (grn?.vendorName || vendors[0]?.name || 'Direct Vendor'));
    const vId = formData.vendorId || selectedPO?.vendorId || grn?.vendorId || vendors[0]?.id || 'V-DIRECT';

    // Normalize bales and mark target bale(s) as saved
    const isSingle = specificBaleIdx !== null && specificBaleIdx !== undefined;

    const normalizedBales = (formData.bales || []).map((b, idx) => {
      const isMixed = isBaleMixed(b);
      const rawPieces = b.pieces || [];
      const normPieces = rawPieces.map((p, pIdx) => {
        const pLen = typeof p === 'object' && p !== null ? (p.length !== undefined && p.length !== null ? p.length : '') : (p !== undefined && p !== null ? p : '');
        const pQuality = typeof p === 'object' && p !== null ? (p.fabricQuality || '') : '';
        const assignedQuality = pQuality || (isMixed ? (poItemLabels[pIdx % (poItemLabels.length || 1)] || defaultFabricLabel) : (b.fabricItemLabel || fabricItem));
        const pPoMatch = String(assignedQuality || '').match(/^\[(.*?)\]/);
        const piecePoId = pPoMatch ? pPoMatch[1].trim() : (typeof p === 'object' && p?.poId ? p.poId : (b.poId || resolvedPoId));

        return {
          pieceNo: (typeof p === 'object' && p?.pieceNo) || `Pc ${pIdx + 1}`,
          length: pLen,
          fabricQuality: assignedQuality,
          poId: piecePoId
        };
      });
      const normPieceSum = normPieces.reduce((s, p) => s + (Number(p.length) || 0), 0);
      const bTotal = normPieceSum > 0
        ? normPieceSum
        : (parseFloat(b.declaredBaleMeters) || 0);
      const isTarget = isSingle ? (idx === specificBaleIdx) : true;
      const hasCustom = Boolean(b.hasCustomBaleNo || (b.baleNo && String(b.baleNo).trim() !== '' && String(b.baleNo).trim() !== String(idx + 1)));
      const baleNoVal = hasCustom ? String(b.baleNo).trim() : '';
      const bAssignedLabel = isMixed ? 'MIXED_FABRIC' : (b.fabricItemLabel || defaultFabricLabel);
      const bPoMatch = String(bAssignedLabel || '').match(/^\[(.*?)\]/);
      const balePoId = bPoMatch ? bPoMatch[1].trim() : (b.poId || resolvedPoId);

      return {
        ...b,
        baleNo: baleNoVal,
        hasCustomBaleNo: hasCustom,
        fabricItemLabel: bAssignedLabel,
        fabricName: isMixed ? 'Mixed Fabric' : bAssignedLabel,
        isMixedFabric: isMixed,
        poId: balePoId,
        pieces: normPieces,
        totalLength: bTotal,
        piecesCount: (b.piecesCount && b.piecesCount !== '0' && b.piecesCount !== 0) ? String(b.piecesCount) : (normPieces.length > 0 ? String(normPieces.length) : ''),
        isSaved: isTarget ? true : Boolean(b.isSaved)
      };
    });

    const liveTotalMeters = Math.round(
      normalizedBales.reduce((sum, b) => sum + (Number(b.totalLength) || 0), 0) * 100
    ) / 100;

    let finalDeclaredTotal = declaredTotal;
    const poMaxPendingAllowed = Math.max(0, poMaxAllowedMeters - alreadyReceivedMeters);
    if (poMaxPendingAllowed > 0 && liveTotalMeters > poMaxPendingAllowed) {
      showToast(
        `Total bale meters (${liveTotalMeters.toLocaleString()}m) cannot exceed max allowed PO balance (${poMaxPendingAllowed.toLocaleString()}m)! Please correct the piece entries.`,
        'danger'
      );
      return;
    }

    if (liveTotalMeters > 0 && finalDeclaredTotal === 0) {
      finalDeclaredTotal = liveTotalMeters;
    }

    const payload = {
      ...formData,
      poId: resolvedPoId,
      linkedPOs: formData.linkedPOs && formData.linkedPOs.length > 0 ? formData.linkedPOs : (resolvedPoId && resolvedPoId !== 'PO-DIRECT' ? [resolvedPoId] : []),
      vendorId: vId,
      vendorName: vName,
      status: formData.status === 'Completed' ? 'Completed' : 'Bale Entry in Progress',
      isSubmittedToQC: formData.status === 'Completed' ? Boolean(formData.isSubmittedToQC) : false,
      date: formData.receivedDate || new Date().toISOString().split('T')[0],
      fabricName: fabricItem,
      fabricId: fabricIdVal,
      colorName: colorVal,
      colorHex: colorHexVal,
      width: widthVal,
      pannaWidth: widthVal,
      fold: foldVal,
      fabricFolding: foldVal,
      declaredTotalMeters: finalDeclaredTotal > 0 ? finalDeclaredTotal : liveTotalMeters,
      totalQty: finalDeclaredTotal > 0 ? String(finalDeclaredTotal) : (liveTotalMeters > 0 ? String(liveTotalMeters) : (formData.totalQty || '')),
      lrNumber: formData.lrNo || formData.lrNumber || '',
      lrNo: formData.lrNo || formData.lrNumber || '',
      totalMetersEntered: liveTotalMeters,
      poAllocations: poAllocationsMap,
      bales: normalizedBales
    };

    setFormData((prev) => ({
      ...prev,
      ...payload
    }));

    if (isSingle) {
      setSavedBaleMap((prev) => ({ ...prev, [specificBaleIdx]: true }));
      setEditingBaleMap((prev) => ({ ...prev, [specificBaleIdx]: false }));
    } else {
      const newMap = {};
      const newEditMap = {};
      normalizedBales.forEach((_, idx) => {
        newMap[idx] = true;
        newEditMap[idx] = false;
      });
      setSavedBaleMap(newMap);
      setEditingBaleMap(newEditMap);
    }

    if (onSaveGRN) {
      try {
        onSaveGRN(payload, false);
      } catch (err) {
        console.warn('Error saving GRN bale record:', err);
      }
    }

    if (isSingle) {
      const targetBale = normalizedBales[specificBaleIdx];
      const bName = targetBale?.baleNo ? `Bale ${targetBale.baleNo}` : `Container #${specificBaleIdx + 1}`;
      const pLen = (targetBale?.pieces || []).length;
      const bTot = targetBale?.totalLength || 0;
      if (pLen > 0) {
        showToast(`${bName} saved successfully! (${pLen} piece${pLen === 1 ? '' : 's'}, ${bTot}m entered)`, 'success');
      } else {
        showToast(`${bName} saved successfully! (Bale Qty: ${bTot}m)`, 'success');
      }
    } else {
      const totalCount = normalizedBales.length;
      const configuredCount = normalizedBales.filter((b) => Number(b.totalLength) > 0).length;
      showToast(`All ${totalCount} Bales saved successfully! (${configuredCount} configured, ${liveTotalMeters}m entered)`, 'success');
    }
  };

  // Point 36: Alias for saving an individual bale record
  const handleSaveSingleBale = (bIdx) => handleSaveAllBales(bIdx);

  // Complete / Submit GRN to QC
  const handleCompleteGRN = () => {
    // Requirement 49: Validate Receive Date against PO creation date / Sent to Vendor date
    if (receiveDateValidationMsg) {
      showToast(receiveDateValidationMsg, 'warning');
      return;
    }
    if (isPoAlreadyCompleted) {
      showToast(`Purchase Order ${currentPO?.id} is already 100% fulfilled (${poOrderedMeters.toLocaleString()}m received). No further GRN can be created.`, 'warning');
      return;
    }
    if (isQcActioned) {
      showToast('This GRN is already completed and submitted to Quality Check (QC).', 'warning');
      return;
    }
    if (!formData.poId && (!formData.linkedPOs || formData.linkedPOs.length === 0)) {
      showToast('Please select a Source document (Purchase Order).', 'warning');
      return;
    }
    if (!formData.receivedDate) {
      showToast('Please enter Received date.', 'warning');
      return;
    }
    if (!declaredTotal || declaredTotal <= 0) {
      showToast('Please enter Total quantity (m) in Receipt Details before submitting.', 'warning');
      return;
    }
    if (!formData.bales || formData.bales.length === 0) {
      showToast('Please generate at least one bale before submitting.', 'warning');
      return;
    }

    // Over-inwarding allowed as per user workflow

    // Check 1: Bales Qty total must match declared quantity (when Bale Qty is entered or no pieces are entered)
    if (hasDeclaredBaleEntries || !hasBaleEntries) {
      if (Math.abs(totalDeclaredBaleMeters - declaredTotal) >= 0.01) {
        const baleDiff = Math.round((declaredTotal - totalDeclaredBaleMeters) * 100) / 100;
        if (baleDiff > 0) {
          showToast(
            `Cannot submit to QC! Bales Qty total (${totalDeclaredBaleMeters}m) is less than declared quantity (${declaredTotal}m). Remaining ${baleDiff}m needs to be entered in Bale Qty.`,
            'danger'
          );
        } else {
          showToast(
            `Cannot submit to QC! Bales Qty total (${totalDeclaredBaleMeters}m) exceeds declared quantity (${declaredTotal}m) by ${Math.abs(baleDiff)}m. Please correct Bale Qty.`,
            'danger'
          );
        }
        return;
      }
    }

    // Check 2: If pieces are entered, piece-wise total must also match each Bale Qty and declared quantity
    if (hasBaleEntries) {
      for (let bIdx = 0; bIdx < (formData.bales || []).length; bIdx++) {
        const b = formData.bales[bIdx];
        const decBale = parseFloat(b.declaredBaleMeters) || 0;
        const bPieces = Array.isArray(b.pieces) ? b.pieces : [];
        const actBale = bPieces.reduce((s, p) => s + (Number(typeof p === 'object' && p !== null ? p.length : p) || 0), 0);
        if (actBale > 0 && decBale > 0) {
          if (Math.abs(actBale - decBale) >= 0.01) {
            showToast(
              `Cannot submit to QC! Container #${bIdx + 1} piece total (${actBale}m) does not match its Bale Qty (${decBale}m).`,
              'danger'
            );
            return;
          }
        }
      }

      if (Math.abs(totalMetersEntered - declaredTotal) >= 0.01) {
        const diff = Math.round((declaredTotal - totalMetersEntered) * 100) / 100;
        if (diff > 0) {
          showToast(
            `Cannot submit to QC! Piece-wise total (${totalMetersEntered}m) is less than declared quantity (${declaredTotal}m). Remaining ${diff}m needs to be entered in pieces.`,
            'danger'
          );
        } else {
          showToast(
            `Cannot submit to QC! Piece-wise total (${totalMetersEntered}m) exceeds declared quantity (${declaredTotal}m) by ${Math.abs(diff)}m. Please correct piece measurements.`,
            'danger'
          );
        }
        return;
      }
    }

    const finalTotalMeters = hasBaleEntries ? totalMetersEntered : totalDeclaredBaleMeters;

    const selectedPO = purchaseOrders.find((p) => p.id === formData.poId);
    const firstPoItem = selectedPO?.items?.[0];
    const fabricItem = firstPoItem
      ? firstPoItem.fabricName || firstPoItem.fabricQuality
      : (formData.fabricName || '');
    const colorVal = firstPoItem?.colorName || firstPoItem?.color || formData.colorName || '';
    const colorHexVal = firstPoItem?.colorHex || formData.colorHex || '';
    const fabricIdVal = firstPoItem?.fabricId || formData.fabricId || '';
    const widthVal = firstPoItem?.width ? String(firstPoItem.width).replace(/"/g, '').trim() : (formData.width || '');
    const foldVal = firstPoItem?.fold !== undefined && firstPoItem?.fold !== null ? String(firstPoItem.fold).replace(/%/g, '').trim() : (formData.fold || formData.fabricFolding || '');

    const finalBales = (formData.bales || []).map((b) => {
      const bPieces = Array.isArray(b.pieces) ? b.pieces : [];
      const bPieceLen = bPieces.reduce((s, p) => s + (Number(typeof p === 'object' && p !== null ? p.length : p) || 0), 0);
      return {
        ...b,
        baleNo: (b.baleNo && String(b.baleNo).trim()) ? String(b.baleNo).trim() : '',
        totalLength: bPieceLen > 0 ? bPieceLen : (parseFloat(b.declaredBaleMeters) || 0)
      };
    });

    const payload = {
      ...formData,
      status: 'Completed',
      isSubmittedToQC: true,
      isQcActioned: false, // Requirement 4: Remains editable until QC inspection actually begins/actions!
      isHeaderSaved: true,
      date: formData.receivedDate,
      fabricName: fabricItem,
      fabricId: fabricIdVal,
      colorName: colorVal,
      colorHex: colorHexVal,
      width: widthVal,
      pannaWidth: widthVal,
      fold: foldVal,
      fabricFolding: foldVal,
      declaredTotalMeters: declaredTotal,
      totalQty: declaredTotal > 0 ? String(declaredTotal) : (formData.totalQty || ''),
      lrNumber: formData.lrNo || formData.lrNumber || '',
      lrNo: formData.lrNo || formData.lrNumber || '',
      totalMetersEntered: finalTotalMeters,
      poAllocations: poAllocationsMap,
      bales: finalBales
    };

    setFormData((prev) => ({
      ...prev,
      status: 'Completed',
      isSubmittedToQC: true,
      isQcActioned: false,
      isHeaderSaved: true
    }));
    setIsHeaderEditing(false);

    if (onSaveGRN) {
      onSaveGRN(payload, true);
      showToast(`GRN ${formData.id} (${finalTotalMeters}m) submitted successfully and sent to Quality Check (QC)!`, 'success');
    }
  };

  return (
    <div className="container-fluid p-0">
      {/* Top Header / Breadcrumb */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div className="d-flex align-items-center gap-3">
          <button
            type="button"
            className="btn btn-white border shadow-sm rounded-circle p-2 d-flex align-items-center justify-content-center"
            style={{ width: '40px', height: '40px' }}
            onClick={onBack}
            title="Back to GRN List"
          >
            <i className="ti ti-arrow-left fs-18 text-secondary"></i>
          </button>
          <div>
            <nav aria-label="breadcrumb">
              <ol className="breadcrumb mb-1 text-muted fs-12">
                <li className="breadcrumb-item">Procurement</li>
                <li className="breadcrumb-item text-secondary">Goods Receipt (GRN)</li>
                <li className="breadcrumb-item active text-primary fw-medium">{formData.id}</li>
              </ol>
            </nav>
            <div className="d-flex align-items-center gap-2">
              <h3 className="fw-bold text-dark mb-0 fs-20">
                {isExisting ? `Goods Receipt Note: ${formData.id}` : 'Goods Received Note'}
              </h3>
              <span
                className={`badge px-2.5 py-1 fs-12 rounded-pill ${formData.status === 'Completed'
                  ? 'bg-success-subtle text-success border border-success border-opacity-25'
                  : 'bg-primary-subtle text-primary border border-primary border-opacity-25'
                  }`}
              >
                {formData.status}
              </span>
            </div>
            <p className="text-secondary mb-0 fs-13 mt-1">
              Recording receipt against{' '}
              <strong>PO-{currentPO ? currentPO.id : (formData.poId || '—')}</strong>
              {formData.vendorName ? ` (${formData.vendorName})` : ''}. Full or partial quantity is allowed.
            </p>
          </div>
        </div>
      </div>

      {/* QC ACTIONED / SUBMITTED LOCK BANNER */}
      {isQcActioned ? (
        <div className="alert alert-warning border border-warning d-flex align-items-center gap-3 rounded-3 shadow-sm mb-4 py-3 bg-warning-subtle text-dark">
          <i className="ti ti-lock fs-24 text-warning"></i>
          <div className="flex-grow-1">
            <div className="fw-bold fs-14">
              GRN Locked — Submitted to Quality Check ({linkedQC ? (linkedQC.qcStatus || 'Pending') : (formData.status || 'Completed')})
            </div>
            <div className="fs-12 text-secondary">
              This shipment has been submitted to Quality Check (QC). Bale entries, piece quantities, and inward receipt details are locked and cannot be edited.
            </div>
          </div>
          <span className="badge bg-warning text-dark px-3 py-1.5 rounded-pill fs-12 fw-semibold">
            Locked (Non-editable)
          </span>
        </div>
      ) : null}

      {/* PO ALREADY FULLY RECEIVED LOCK BANNER */}
      {isPoAlreadyCompleted ? (
        <div className="alert alert-danger border border-danger d-flex align-items-center gap-3 rounded-3 shadow-sm mb-4 py-3 bg-danger-subtle text-danger-emphasis">
          <i className="ti ti-ban fs-28 text-danger flex-shrink-0"></i>
          <div className="flex-grow-1">
            <div className="fw-bold fs-15 text-danger">
              ⛔ Purchase Order Fully Received (0m Pending)
            </div>
            <div className="fs-13 text-secondary mt-0.5">
              All <strong>{poOrderedMeters.toLocaleString()} meters</strong> for Purchase Order <strong>{currentPO?.id}</strong> have already arrived and been received across {previousGrnsForPo.length} previous GRN(s). No further GRN can be created for this completed Purchase Order.
            </div>
            {previousGrnsForPo.length > 0 && (
              <div className="d-flex flex-wrap align-items-center gap-2 mt-2">
                <span className="fs-12 text-muted fw-medium">Completed Inward Deliveries:</span>
                {previousGrnsForPo.map((g) => (
                  <span key={g.id} className="badge bg-white text-dark border px-2.5 py-1 fs-12 rounded-2 shadow-xs fw-semibold">
                    <i className="ti ti-check text-success me-1"></i>
                    {g.id}: {(Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0).toLocaleString()}m
                  </span>
                ))}
              </div>
            )}
          </div>
          <span className="badge bg-danger text-white px-3 py-1.5 rounded-pill fs-12 fw-semibold">
            Locked (Fulfilled)
          </span>
        </div>
      ) : null}

      {/* SECTION 1: RECEIPT DETAILS */}
      <div className="card border-0 shadow-sm rounded-4 p-4 mb-4 bg-white">
        <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
          <h5 className="fw-bold text-dark mb-0 fs-16 d-flex align-items-center gap-2">
            <span>Receipt details</span>
          </h5>
          {!isHeaderEditing ? (
            !isQcActioned ? (
              <button
                type="button"
                className="btn btn-sm btn-white border px-3 py-1 fs-12 fw-semibold rounded-2 text-dark shadow-xs d-inline-flex align-items-center gap-1.5"
                style={{ borderColor: '#cbd5e1' }}
                onClick={() => setIsHeaderEditing(true)}
                title="Edit Receipt Details"
              >
                <i className="ti ti-edit fs-14" style={{ color: '#f97316' }}></i>
                <span>Edit</span>
              </button>
            ) : (
              <span className="badge bg-light text-secondary border px-2.5 py-1 fs-11 rounded-3 d-inline-flex align-items-center gap-1">
                <i className="ti ti-lock text-warning"></i>
                <span>Locked (Submitted to QC &mdash; Non-editable)</span>
              </span>
            )
          ) : (
            isQcActioned && (
              <span className="badge bg-light text-secondary border px-2.5 py-1 fs-11 rounded-pill fw-normal">
                <i className="ti ti-lock me-1 text-warning"></i> Read Only
              </span>
            )
          )}
        </div>

        {!isHeaderEditing ? (
          /* READ-ONLY / SUMMARY VIEW MODE (Matches Image 2 Style & Theme) */
          <div className="row g-4 fs-13 pt-1">
            {/* 1. VENDOR (PO Source) */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '150px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                VENDOR
              </div>
              <div className="fw-bold text-dark fs-13 text-truncate" title={formData.poId ? `PO: ${formData.poId}` : ''}>
                {currentPO && getPoVendorName(currentPO)
                  ? getPoVendorName(currentPO)
                  : (formData.vendorName || (formData.linkedPOs && formData.linkedPOs.length > 1 ? formData.linkedPOs.join(', ') : (formData.poId || '—')))}
              </div>
              {formData.linkedPOs && formData.linkedPOs.length > 1 && (
                <div className="text-primary fs-11 fw-semibold">
                  {formData.linkedPOs.length} POs Consolidated
                </div>
              )}
            </div>

            {/* 2. RECEIVED DATE */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '130px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                RECEIVED DATE
              </div>
              <div className="fw-bold text-dark fs-13">
                {formData.receivedDate || '—'}
              </div>
            </div>

            {/* 3. VENDOR CHALLAN */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '140px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                VENDOR CHALLAN
              </div>
              <div className="fw-bold text-dark fs-13">
                {formData.vendorChallanNo || '—'}
              </div>
              {formData.vendorChallanDate && (
                <div className="text-muted fs-11">{formData.vendorChallanDate}</div>
              )}
            </div>

            {/* 4. VENDOR INVOICE */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '140px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                VENDOR INVOICE
              </div>
              <div className="fw-bold text-dark fs-13">
                {formData.vendorInvoiceNo || '—'}
              </div>
              {formData.vendorInvoiceDate && (
                <div className="text-muted fs-11">{formData.vendorInvoiceDate}</div>
              )}
            </div>

            {/* 5. TRANSPORTER */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '150px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                TRANSPORTER
              </div>
              <div className="fw-bold text-dark fs-13 text-truncate" title={formData.transporterName || (transporters.find((t) => t.id === formData.transporterId)?.name) || '—'}>
                {formData.transporterName || (transporters.find((t) => t.id === formData.transporterId)?.name) || '—'}
              </div>
            </div>

            {/* Row 2 */}
            {/* 6. LR NO. / DATE */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '150px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                LR NO. / DATE
              </div>
              <div className="fw-bold text-dark fs-13">
                {formData.lrNo || formData.lrNumber ? (
                  formData.lrDate ? `${formData.lrNo || formData.lrNumber} / ${formData.lrDate}` : (formData.lrNo || formData.lrNumber)
                ) : '—'}
              </div>
            </div>

            {/* 7. WEIGHT */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '130px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                WEIGHT
              </div>
              <div className="fw-bold text-dark fs-13">
                {formData.weight ? `${formData.weight} kg` : '— kg'}
              </div>
            </div>

            {/* 8. TOTAL QTY / BALES */}
            <div className="col-12 col-sm-6 col-md-3 col-lg" style={{ minWidth: '140px' }}>
              <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                TOTAL QTY / BALES
              </div>
              <div className="fw-bold text-dark fs-13 font-monospace">
                {(() => {
                  const bCount = formData.totalBales || (formData.bales ? formData.bales.length : 0);
                  const dec = Number(formData.declaredTotalMeters) || Number(formData.totalQty) || 0;
                  const finalM = dec > 0 ? dec : (totalMetersEntered > 0 ? totalMetersEntered : 0);
                  return `${Number(finalM).toLocaleString()}m / ${bCount}`;
                })()}</div>
            </div>

            {/* 5th column spacer for alignment on large screens */}
            <div className="col-12 col-sm-6 col-md-3 col-lg d-none d-lg-block" style={{ minWidth: '150px' }}></div>
          </div>
        ) : (
          /* EDITING FORM INPUTS (Image 1) */
          <div>
            <div className="row g-3 mb-2">
              {/* Row 1: PO No. & Received date */}
              <div className="col-12 col-md-8">
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <label className="form-label fs-13 fw-semibold text-secondary mb-0">
                    PO No. (Purchase Order) <span className="text-danger">*</span>
                  </label>
                  {!isQcActioned && (formData.poId || (formData.linkedPOs && formData.linkedPOs.length > 0)) && (
                    <button
                      type="button"
                      className="btn btn-sm btn-link p-0 text-primary text-decoration-none fs-12 fw-semibold d-inline-flex align-items-center gap-1"
                      onClick={() => setShowMultiPoPicker(!showMultiPoPicker)}
                    >
                      <i className="ti ti-link"></i>
                      <span>{showMultiPoPicker ? 'Hide Multi-PO Controls' : '+ Link Multiple POs (Consolidated Shipment)'}</span>
                    </button>
                  )}
                </div>

                {isLinkedFromPO ? (
                  <div
                    className="form-control bg-light fs-13 d-flex align-items-center justify-content-between text-dark fw-medium"
                    style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px', cursor: 'default' }}
                  >
                    <div className="d-flex align-items-center gap-2 text-truncate">
                      <i className="ti ti-file-description text-primary fs-16"></i>
                      <span className="fw-semibold text-dark">
                        {currentPO
                          ? `${currentPO.id} — ${getPoVendorName(currentPO) || 'Vendor'} (fabric purchase)`
                          : (formData.poId ? `${formData.poId} — ${formData.vendorName || 'Vendor'} (fabric purchase)` : 'Purchase Order')}
                      </span>
                    </div>
                    <span className="badge bg-white text-secondary border px-2 py-0.5 fs-11 rounded-pill fw-medium">
                      <i className="ti ti-lock me-1 text-muted"></i> Primary PO
                    </span>
                  </div>
                ) : (
                  <select
                    className="form-select bg-white fs-13"
                    style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                    disabled={isQcActioned}
                    value={formData.poId || ''}
                    onChange={(e) => handlePOChange(e.target.value)}
                  >
                    <option value="">Select Source Document (PO)...</option>
                    <option value="PO-DIRECT">Direct Inward (Without PO)</option>
                    {eligiblePOs.map((po) => {
                      const vName = getPoVendorName(po);
                      const poTotalMtrs = getPoEffectiveOrderedMeters(po);
                      const poPrevReceived = (grns || []).filter(g => (Array.isArray(g.linkedPOs) && g.linkedPOs.includes(po.id)) || g.poId === po.id)
                        .reduce((s, g) => s + (Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0), 0);
                      const poBalPending = Math.max(0, poTotalMtrs - poPrevReceived);
                      const isPoFull = po.status === 'Completed' || (poTotalMtrs > 0 && poBalPending <= 0);
                      const hasBuffer = Boolean(po.bufferAllowed && Number(po.bufferPercent) > 0);

                      return (
                        <option
                          key={po.id}
                          value={po.id}
                          disabled={!isExisting && isPoFull}
                          style={{ color: isPoFull ? '#94a3b8' : '#1e293b' }}
                        >
                          {po.id} — {vName || 'Vendor'} {isPoFull
                            ? `[Fully Received: Complete — 0m Pending]`
                            : `[${poBalPending.toLocaleString()}m Pending / ${poTotalMtrs.toLocaleString()}m Ordered${hasBuffer ? ` (+${po.bufferPercent}% Buffer)` : ''}]`}
                        </option>
                      );
                    })}
                  </select>
                )}

                {/* Requirement 57: Multi-PO FIFO Delivery Breakdown Table */}
                {fifoPoAllocations && fifoPoAllocations.length > 1 && (
                  <div className="mt-3 p-3 rounded-3 bg-white border border-primary border-opacity-25 shadow-xs">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 mb-2.5 border-bottom">
                      <div>
                        <div className="d-flex align-items-center gap-2">
                          <span className="badge bg-primary text-white px-2 py-1 rounded-2 fs-11 fw-bold">
                            <i className="ti ti-layers-intersect me-1"></i>
                            CONSOLIDATED SHIPMENT ({fifoPoAllocations.length} POs)
                          </span>
                          <span className="badge bg-info-subtle text-info border border-info border-opacity-25 px-2 py-1 rounded-2 fs-11 fw-semibold">
                            <i className="ti ti-clock-check me-1"></i>
                            FIFO Auto-Allocation Rule
                          </span>
                        </div>
                        <div className="text-muted fs-11 mt-1">
                          Material is deducted first from the oldest PO. Remaining material is allocated to subsequent POs only after the earlier PO is 100% fulfilled.
                        </div>
                      </div>
                      <div className="text-end">
                        <span className="fs-11 text-muted d-block">Entering in this GRN:</span>
                        <span className="fs-15 fw-bold text-success">
                          {effectiveGrnMeters.toLocaleString()} m
                        </span>
                      </div>
                    </div>

                    <div className="table-responsive">
                      <table className="table table-sm table-bordered align-middle mb-0 fs-12 text-nowrap">
                        <thead className="table-light text-secondary">
                          <tr>
                            <th className="py-2 px-2.5">Priority & PO ID</th>
                            <th className="py-2 px-2.5">Order Date</th>
                            <th className="py-2 px-2.5 text-end">Ordered Qty</th>
                            <th className="py-2 px-2.5 text-end">Previously Recd</th>
                            <th className="py-2 px-2.5 text-end">Pending Before GRN</th>
                            <th className="py-2 px-2.5 text-end bg-success-subtle text-success fw-bold">
                              Receiving in this GRN
                            </th>
                            <th className="py-2 px-2.5 text-end">Remaining Balance</th>
                            <th className="py-2 px-2.5 text-center">Fulfillment Status</th>
                            {!isQcActioned && (
                              <th className="py-2 px-2 text-center" style={{ width: '40px' }}>Action</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {fifoPoAllocations.map((alloc) => {
                            return (
                              <tr key={alloc.poId} className={alloc.isComplete ? 'table-light' : ''}>
                                <td className="py-2 px-2.5">
                                  <div className="d-flex align-items-center gap-2">
                                    <span
                                      className={`badge ${alloc.isFirstOrder ? 'bg-primary text-white' : 'bg-secondary-subtle text-dark border'} rounded-pill fs-10 px-2 py-0.5`}
                                    >
                                      #{alloc.index} {alloc.isFirstOrder ? '1st Priority (Earliest)' : `${alloc.index}nd Priority`}
                                    </span>
                                    <span className="fw-bold text-dark">{alloc.poId}</span>
                                  </div>
                                </td>
                                <td className="py-2 px-2.5 text-muted">{alloc.poDate || '—'}</td>
                                <td className="py-2 px-2.5 text-end fw-semibold text-dark">
                                  {alloc.ordered.toLocaleString()} m
                                  {alloc.bufferPercent > 0 && (
                                    <span className="badge bg-info-subtle text-info border border-info border-opacity-25 ms-1 px-1.5 py-0.5 fs-10 rounded-pill">
                                      +{alloc.bufferPercent}%
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 text-end text-muted">
                                  {alloc.prevReceived > 0 ? `${alloc.prevReceived.toLocaleString()} m` : '0 m'}
                                </td>
                                <td className="py-2 px-2.5 text-end text-dark">
                                  {alloc.pendingBeforeGrn.toLocaleString()} m
                                </td>
                                <td className="py-2 px-2.5 text-end bg-success-subtle text-success fw-bold fs-13">
                                  +{alloc.allocatedInThisGrn.toLocaleString()} m
                                </td>
                                <td className="py-2 px-2.5 text-end fw-bold">
                                  {alloc.remainingBalance === 0 ? (
                                    <span className="text-success">0 m (Nil)</span>
                                  ) : (
                                    <span className="text-danger">{alloc.remainingBalance.toLocaleString()} m</span>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 text-center">
                                  {alloc.isComplete ? (
                                    <span className="badge bg-success-subtle text-success border border-success border-opacity-25 px-2 py-1 rounded-pill fs-11 fw-semibold d-inline-flex align-items-center gap-1">
                                      <i className="ti ti-check"></i> 100% Completed
                                    </span>
                                  ) : alloc.isPartial ? (
                                    <span className="badge bg-warning-subtle text-warning-emphasis border border-warning border-opacity-25 px-2 py-1 rounded-pill fs-11 fw-semibold d-inline-flex align-items-center gap-1">
                                      <i className="ti ti-progress"></i> Partial ({alloc.fulfillmentPercent}%)
                                    </span>
                                  ) : (
                                    <span className="badge bg-light text-secondary border px-2 py-1 rounded-pill fs-11 fw-medium">
                                      Pending (0%)
                                    </span>
                                  )}
                                </td>
                                {!isQcActioned && (
                                  <td className="py-2 px-2 text-center">
                                    {formData.linkedPOs && formData.linkedPOs.length > 1 && (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger p-1 rounded-2"
                                        style={{ lineHeight: 1 }}
                                        title={`Unlink PO ${alloc.poId}`}
                                        onClick={() => handleUnlinkPO(alloc.poId)}
                                      >
                                        <i className="ti ti-x fs-13"></i>
                                      </button>
                                    )}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="table-light fw-bold">
                          <tr>
                            <td colSpan={2} className="py-2 px-2.5 text-dark">Total Consolidated Summary:</td>
                            <td className="py-2 px-2.5 text-end text-dark">
                              {fifoPoAllocations.reduce((s, a) => s + a.ordered, 0).toLocaleString()} m
                            </td>
                            <td className="py-2 px-2.5 text-end text-muted">
                              {fifoPoAllocations.reduce((s, a) => s + a.prevReceived, 0).toLocaleString()} m
                            </td>
                            <td className="py-2 px-2.5 text-end text-dark">
                              {fifoPoAllocations.reduce((s, a) => s + a.pendingBeforeGrn, 0).toLocaleString()} m
                            </td>
                            <td className="py-2 px-2.5 text-end bg-success-subtle text-success fs-13">
                              +{fifoPoAllocations.reduce((s, a) => s + a.allocatedInThisGrn, 0).toLocaleString()} m
                            </td>
                            <td className="py-2 px-2.5 text-end text-dark">
                              {fifoPoAllocations.reduce((s, a) => s + a.remainingBalance, 0).toLocaleString()} m
                            </td>
                            <td colSpan={!isQcActioned ? 2 : 1} className="py-2 px-2.5 text-center text-muted fs-11">
                              {fifoPoAllocations.filter(a => a.isComplete).length} of {fifoPoAllocations.length} POs Completed
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}

                {/* Point 26: Add another PO picker dropdown */}
                {showMultiPoPicker && !isQcActioned && (
                  <div className="p-3 bg-white border rounded-3 mt-2 shadow-xs">
                    <label className="form-label fs-12 fw-semibold text-dark mb-1">
                      Link another PO from {formData.vendorName || 'same vendor'} to this delivery:
                    </label>
                    <div className="d-flex align-items-center gap-2">
                      <select
                        className="form-select fs-13"
                        style={{ height: '38px', borderRadius: '8px' }}
                        value={selectedPoToAdd}
                        onChange={(e) => setSelectedPoToAdd(e.target.value)}
                      >
                        <option value="">-- Select PO to consolidate --</option>
                        {availableVendorPOs.map((p) => {
                          const mtrs = getPoEffectiveOrderedMeters(p);
                          const hasBuf = Boolean(p.bufferAllowed && Number(p.bufferPercent) > 0);
                          return (
                            <option key={p.id} value={p.id}>
                              {p.id} — {p.date} ({mtrs.toLocaleString()}m ordered{hasBuf ? ` +${p.bufferPercent}% buffer` : ''}, status: {p.status})
                            </option>
                          );
                        })}
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm px-3 fw-semibold text-white d-inline-flex align-items-center gap-1 flex-shrink-0"
                        style={{ height: '38px', borderRadius: '8px', backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
                        disabled={!selectedPoToAdd}
                        onClick={() => handleAddLinkedPO(selectedPoToAdd)}
                      >
                        <i className="ti ti-plus"></i>
                        <span>Link PO</span>
                      </button>
                    </div>
                    {availableVendorPOs.length === 0 && (
                      <div className="text-muted fs-11 mt-1.5 d-flex align-items-center gap-1">
                        <i className="ti ti-info-circle text-secondary"></i>
                        <span>No other pending POs found for {formData.vendorName || 'this vendor'} to link.</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Multi-Installment PO Delivery Progress Card */}
                {currentPO && poOrderedMeters > 0 && (
                  <div
                    className="p-3 rounded-3 border mt-2.5 shadow-xs"
                    style={{
                      backgroundColor: isPoAlreadyCompleted ? '#fef2f2' : (alreadyReceivedMeters > 0 ? '#f0fdf4' : '#f8fafc'),
                      borderColor: isPoAlreadyCompleted ? '#fca5a5' : (alreadyReceivedMeters > 0 ? '#bbf7d0' : '#e2e8f0')
                    }}
                  >
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                      <div className="d-flex align-items-center gap-2">
                        <i className={`ti ${isPoAlreadyCompleted ? 'ti-circle-check text-success' : 'ti-truck-delivery text-primary'} fs-17`}></i>
                        <span className="fs-13 fw-bold text-dark">
                          PO Delivery Status: {currentPO.id}
                        </span>
                        {currentPO?.bufferAllowed && Number(currentPO?.bufferPercent) > 0 && (
                          <span className="badge bg-info-subtle text-info border border-info border-opacity-25 px-2 py-0.5 rounded-pill fs-11 fw-semibold">
                            ±{currentPO.bufferPercent}% Buffer Active (Max {poMaxAllowedMeters.toLocaleString()}m)
                          </span>
                        )}
                      </div>
                      <span className={`badge px-2.5 py-1 rounded-pill fs-11 fw-semibold ${isPoAlreadyCompleted
                        ? 'bg-success text-white'
                        : alreadyReceivedMeters > 0
                          ? 'bg-primary text-white'
                          : 'bg-secondary text-white'
                        }`}>
                        {isPoAlreadyCompleted
                          ? '100% Fulfilled (Complete)'
                          : alreadyReceivedMeters > 0
                            ? `Multi-Installment (${Math.round((alreadyReceivedMeters / poOrderedMeters) * 100)}% Received)`
                            : 'Initial Delivery'}
                      </span>
                    </div>

                    <div className="row g-2 text-center fs-12 mb-2">
                      <div className="col-4">
                        <div className="p-2 rounded bg-white border">
                          <div className="text-muted fs-11">
                            Total Ordered
                          </div>
                          <div className="fw-bold text-dark fs-13">{poOrderedMeters.toLocaleString()} m</div>
                        </div>
                      </div>
                      <div className="col-4">
                        <div className="p-2 rounded bg-white border">
                          <div className="text-muted fs-11">Previously Received</div>
                          <div className="fw-bold text-success fs-13">{alreadyReceivedMeters.toLocaleString()} m</div>
                        </div>
                      </div>
                      <div className="col-4">
                        <div className="p-2 rounded bg-white border">
                          <div className="text-muted fs-11">Remaining Pending</div>
                          <div className={`fw-bold fs-13 ${poPendingMeters > 0 ? 'text-primary' : 'text-secondary'}`}>
                            {poPendingMeters.toLocaleString()} m
                          </div>
                        </div>
                      </div>
                    </div>

                    {previousGrnsForPo.length > 0 && (
                      <div className="d-flex flex-wrap align-items-center gap-1.5 pt-1 border-top border-light-subtle fs-12">
                        <span className="text-muted fs-11">Previous GRNs:</span>
                        {previousGrnsForPo.map((g) => (
                          <span key={g.id} className="badge bg-white text-secondary border px-2 py-0.5 fs-11 rounded-pill">
                            {g.id}: {(Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0).toLocaleString()}m
                          </span>
                        ))}
                      </div>
                    )}

                    {!isPoAlreadyCompleted && poPendingMeters > 0 && (
                      <div className="text-muted fs-11 mt-1.5 d-flex align-items-center gap-1">
                        <i className="ti ti-info-circle text-primary"></i>
                        <span>
                          Multiple GRNs are supported for partial shipments. Once all {poOrderedMeters.toLocaleString()}m have arrived, no further GRN can be created.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="col-12 col-md-4">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  Received date <span className="text-danger">*</span>
                </label>
                <div className="position-relative" ref={datePickerRef}>
                  <div
                    className={`input-group bg-white rounded-3 ${receiveDateValidationMsg ? 'border border-danger' : 'border'}`}
                    style={{
                      height: '40px',
                      borderColor: receiveDateValidationMsg ? '#ef4444' : '#cbd5e1',
                      overflow: 'hidden',
                      cursor: 'pointer'
                    }}
                    onClick={handleOpenCalendar}
                  >
                    <input
                      type="text"
                      className="form-control bg-white border-0 fs-13 fw-semibold text-dark ps-3"
                      style={{ height: '38px', cursor: 'pointer' }}
                      value={formData.receivedDate || ''}
                      placeholder="YYYY-MM-DD"
                      readOnly
                    />
                    <button
                      type="button"
                      className="btn btn-light border-0 px-3 d-flex align-items-center justify-content-center text-primary"
                      style={{ background: '#f8fafc' }}
                      title="Open Calendar (Restricted to PO date onwards)"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenCalendar();
                      }}
                    >
                      <i className="ti ti-calendar fs-16"></i>
                    </button>
                  </div>

                  {/* Custom Restricted Calendar Popup (Old dates completely hidden) */}
                  {isDatePickerOpen && (
                    <div
                      className="position-absolute bg-white rounded-3 shadow-lg p-3 border"
                      style={{
                        top: '44px',
                        left: 0,
                        zIndex: 1050,
                        width: '280px',
                        borderColor: '#e2e8f0',
                        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)'
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Month & Year Header */}
                      <div className="d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom">
                        <button
                          type="button"
                          className="btn btn-sm btn-light p-1 px-2 border"
                          disabled={!canGoPrevMonth}
                          style={{
                            opacity: canGoPrevMonth ? 1 : 0.25,
                            cursor: canGoPrevMonth ? 'pointer' : 'not-allowed'
                          }}
                          onClick={handlePrevMonth}
                          title={canGoPrevMonth ? "Previous Month" : "Cannot navigate to past months"}
                        >
                          <i className="ti ti-chevron-left"></i>
                        </button>
                        <span className="fw-bold fs-13 text-dark">
                          {monthNames[calViewMonth]} {calViewYear}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-light p-1 px-2 border"
                          onClick={handleNextMonth}
                          title="Next Month"
                        >
                          <i className="ti ti-chevron-right"></i>
                        </button>
                      </div>

                      {/* Day Names Header */}
                      <div
                        className="mb-1"
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(7, 1fr)',
                          gap: '2px',
                          textAlign: 'center'
                        }}
                      >
                        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                          <span key={d} className="text-muted fw-semibold" style={{ fontSize: '11px' }}>
                            {d}
                          </span>
                        ))}
                      </div>

                      {/* Day Grid */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(7, 1fr)',
                          gap: '2px',
                          justifyItems: 'center'
                        }}
                      >
                        {renderCalendarDays()}
                      </div>

                      {/* Footer Info */}
                      <div className="mt-2 pt-2 border-top d-flex align-items-center justify-content-between">
                        <span className="text-muted" style={{ fontSize: '11px' }}>
                          Min allowed: <strong className="text-primary">{effectiveMinDate}</strong>
                        </span>
                        <button
                          type="button"
                          className="btn btn-link p-0 text-decoration-none fs-11 fw-semibold text-danger"
                          onClick={() => setIsDatePickerOpen(false)}
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {receiveDateValidationMsg ? (
                  <div className="text-danger fs-11 mt-1 fw-medium d-flex align-items-center gap-1">
                    <i className="ti ti-alert-triangle"></i>
                    <span>{receiveDateValidationMsg}</span>
                  </div>
                ) : minAllowedReceiveInfo.minDate ? (
                  <div className="text-muted fs-11 mt-1 d-flex align-items-center gap-1">
                    <i className="ti ti-info-circle text-primary"></i>
                    <span>Cannot be earlier than {minAllowedReceiveInfo.minDate} ({minAllowedReceiveInfo.poId})</span>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="row g-3 mb-2">
              {/* Row 2: Vendor Challan & Invoice */}
              <div className="col-12 col-sm-6 col-lg-3">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  Vendor challan no. (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1360"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.vendorChallanNo}
                  onChange={(e) => setFormData({ ...formData, vendorChallanNo: e.target.value })}
                />
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  Vendor challan date (optional)
                </label>
                <input
                  type="date"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.vendorChallanDate}
                  onChange={(e) => setFormData({ ...formData, vendorChallanDate: e.target.value })}
                />
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  Vendor invoice no. (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. MST/1360/26-27"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.vendorInvoiceNo}
                  onChange={(e) => setFormData({ ...formData, vendorInvoiceNo: e.target.value })}
                />
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  Vendor invoice date (optional)
                </label>
                <input
                  type="date"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.vendorInvoiceDate}
                  onChange={(e) => setFormData({ ...formData, vendorInvoiceDate: e.target.value })}
                />
              </div>
            </div>

            <div className="row g-3 mb-3">
              {/* Row 3: Transporter (with clean + New link), LR No, LR Date */}
              <div className="col-12 col-lg-6">
                <div className="d-flex align-items-center justify-content-between mb-1">
                  <label className="form-label fs-13 fw-semibold text-secondary mb-0">Transporter</label>
                  <button
                    type="button"
                    className="btn btn-link btn-sm p-0 text-decoration-none fs-12 fw-semibold"
                    style={{ color: '#5b47fb' }}
                    onClick={() => setShowInlineTransporterModal(true)}
                  >
                    + New
                  </button>
                </div>
                <select
                  className="form-select bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.transporterId || ''}
                  onChange={(e) => {
                    const trn = transporters.find((t) => t.id === e.target.value);
                    setFormData({
                      ...formData,
                      transporterId: e.target.value,
                      transporterName: trn ? trn.name : ''
                    });
                  }}
                >
                  <option value="">Select Transporter...</option>
                  {transporters.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">LR no.</label>
                <input
                  type="text"
                  placeholder="e.g. LR-98210"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.lrNo}
                  onChange={(e) => setFormData({ ...formData, lrNo: e.target.value })}
                />
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">LR date</label>
                <input
                  type="date"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.lrDate}
                  onChange={(e) => setFormData({ ...formData, lrDate: e.target.value })}
                />
              </div>
            </div>

            {/* Partial Inward Notice Banner */}
            {formData.poId && alreadyReceivedMeters > 0 && (
              <div className="alert alert-info py-2 px-3 rounded-3 fs-13 d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 border-info border-opacity-25 shadow-xs">
                <div className="d-flex align-items-center gap-2">
                  <i className="ti ti-truck-delivery fs-18 text-info"></i>
                  <span>
                    <strong>Partial Inward for PO {formData.poId}:</strong> {alreadyReceivedMeters.toLocaleString()}m already received in {previousGrnsForPo.map(g => g.id).join(', ')}. <strong>Remaining to Inward: {poPendingMeters.toLocaleString()}m</strong> of {poOrderedMeters.toLocaleString()}m ordered.
                  </span>
                </div>
                <span className="badge bg-info text-white fs-11 px-2.5 py-1 rounded-pill">
                  {poPendingMeters.toLocaleString()}m Balance
                </span>
              </div>
            )}

            {/* Row 4: Weight, Total qty, No. of bales, Generate Bales, Save Section */}
            <div className="d-flex flex-wrap align-items-end gap-3 pt-2">
              <div style={{ flex: '1 1 140px', minWidth: '130px', maxWidth: '200px' }}>
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">Weight (kg)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 450"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.weight}
                  onChange={(e) => setFormData({ ...formData, weight: e.target.value })}
                />
              </div>

              <div style={{ flex: '1 1 180px', minWidth: '160px', maxWidth: '240px' }}>
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  Total qty {currentPO?.bufferAllowed && Number(currentPO?.bufferPercent) > 0
                    ? `(±${currentPO.bufferPercent}% Buffer: Max ${Math.max(0, poMaxAllowedMeters - alreadyReceivedMeters).toLocaleString()}m)`
                    : (poPendingMeters > 0 && alreadyReceivedMeters > 0 ? `(${poPendingMeters}m pending)` : (poOrderedMeters > 0 ? `(${poOrderedMeters}m)` : '(m)'))} <span className="text-danger">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  placeholder={poPendingMeters > 0 && alreadyReceivedMeters > 0 ? `e.g. ${poPendingMeters}` : (poOrderedMeters > 0 ? `e.g. ${poOrderedMeters}` : "e.g. 1000")}
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.totalQty}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormData({
                      ...formData,
                      totalQty: val,
                      declaredTotalMeters: Number(val) || 0
                    });
                  }}
                />
              </div>

              <div style={{ flex: '1 1 130px', minWidth: '120px', maxWidth: '180px' }}>
                <label className="form-label fs-13 fw-semibold text-secondary mb-1">
                  No. of bales <span className="text-danger">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="e.g. 2"
                  className="form-control bg-white fs-13"
                  style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                  value={formData.totalBales}
                  onChange={(e) => handleBaleCountChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveHeaderOnly();
                    }
                  }}
                />
              </div>

              <button
                type="button"
                className={`btn d-inline-flex align-items-center justify-content-center gap-2 px-3 fw-semibold fs-13 shadow-sm ${isSectionSaved ? 'btn-success text-white' : 'btn-primary text-white'
                  }`}
                style={{
                  height: '40px',
                  backgroundColor: (isQcActioned || isPoAlreadyCompleted) ? '#94a3b8' : (isSectionSaved ? '#10b981' : '#5b47fb'),
                  borderColor: (isQcActioned || isPoAlreadyCompleted) ? '#94a3b8' : (isSectionSaved ? '#10b981' : '#5b47fb'),
                  borderRadius: '8px',
                  cursor: (isQcActioned || isPoAlreadyCompleted) ? 'not-allowed' : 'pointer',
                  opacity: (isQcActioned || isPoAlreadyCompleted) ? 0.6 : 1,
                  transition: 'all 0.2s ease-in-out'
                }}
                disabled={isQcActioned || isPoAlreadyCompleted}
                onClick={handleSaveHeaderOnly}
                title={isPoAlreadyCompleted ? 'PO is fully received (0m pending)' : (isQcActioned ? 'Receipt details are locked because Quality Check has started' : 'Save Receipt Details and generate bale entries below')}
              >
                <i className={`ti ${isSectionSaved ? 'ti-check' : 'ti-device-floppy'} fs-15`}></i>
                <span>{isSectionSaved ? 'Section Saved' : 'Save This Section'}</span>
              </button>
            </div>

            <p className="text-muted fs-12 mt-2 mb-0">
              Enter the number of bales and click &quot;Save This Section&quot; to save details and generate bale entries below.
            </p>
          </div>
        )}
      </div>

      {/* SECTION 2: BALE-WISE INWARD ENTRY */}
      <div className="card border-0 shadow-sm rounded-4 p-4 mb-4 bg-white">
        <div className="d-flex align-items-center justify-content-between mb-3 pb-3 border-bottom">
          <div>
            <h5 className="fw-bold text-dark mb-1 fs-16 d-flex align-items-center gap-2">
              <i className="ti ti-packages text-primary fs-18"></i>
              <span>Bale-wise Inward Entry</span>
            </h5>
            <p className="text-secondary fs-12 mb-0">
              Enter individual piece lengths (in meters) for each container bale
            </p>
          </div>
          {formData.bales.length > 0 && (
            <div className="d-flex align-items-center gap-2">
              <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 px-3 py-1.5 fs-12 rounded-pill fw-semibold">
                {formData.bales.length} Bale{formData.bales.length > 1 ? 's' : ''} Generated
              </span>
            </div>
          )}
        </div>

        {isQcActioned && (
          <div className="alert alert-secondary py-2.5 px-3 rounded-3 fs-13 d-flex align-items-center gap-2 mb-3 border shadow-xs bg-light">
            <i className="ti ti-lock fs-18 text-secondary"></i>
            <div>
              <strong className="text-dark">Bale Entries Locked:</strong> Quality Check has already started for this GRN. Bale & piece entries cannot be edited.
            </div>
          </div>
        )}

        {/* Empty state when no bales generated */}
        {formData.bales.length === 0 ? (
          <div
            className="p-5 text-center rounded-3 text-muted fs-13 my-2"
            style={{
              border: '2px dashed #cbd5e1',
              backgroundColor: '#f8fafc'
            }}
          >
            <i className="ti ti-package-off fs-36 d-block mb-2 text-secondary opacity-50"></i>
            <span className="fw-medium text-secondary">
              Enter &quot;No. of bales&quot; in Receipt Details above, then click &quot;Generate Bales&quot; to begin entry.
            </span>
          </div>
        ) : (
          <div className="d-flex flex-column gap-3">
            {/* Bale Cards */}
            {formData.bales.map((bale, bIdx) => {
              const currentFabricLabel = bale.fabricItemLabel || (
                poItemLabels[0] || masterFabricLabels[0] || (fabrics[0]?.qualityName || 'Fabric')
              );
              const isBaleSaved = Boolean((savedBaleMap[bIdx] || bale.isSaved) && !editingBaleMap[bIdx]);

              return (
                <div
                  key={bIdx}
                  className="card border rounded-4 bg-white overflow-hidden shadow-sm mb-3"
                  style={{
                    borderColor: '#e2e8f0',
                    borderRadius: '14px'
                  }}
                >
                  {/* Bale Header Bar */}
                  <div
                    className="d-flex align-items-center justify-content-between px-4 px-md-4 py-3 border-bottom"
                    style={{ backgroundColor: '#f8fafc' }}
                  >
                    <div className="d-flex align-items-center flex-wrap gap-2">
                      <div className="d-flex align-items-center gap-2 me-2">
                        <i className="ti ti-package text-primary fs-16"></i>
                        <span className="fw-bold text-dark fs-15 lh-1">
                          {bale.baleNo ? `Bale ${bale.baleNo}` : `Container #${bIdx + 1}`}
                        </span>
                      </div>
                      {bale.baleNo && (
                        <span
                          className="badge bg-white text-secondary border px-3 py-1.5 fs-11 rounded-pill fw-medium me-1"
                          style={{ display: 'inline-flex', alignItems: 'center' }}
                        >
                          Container #{bIdx + 1}
                        </span>
                      )}
                      {isBaleSaved ? (
                        <span
                          className="badge bg-success-subtle text-success border border-success border-opacity-25 px-2.5 py-1 fs-11 rounded-pill fw-semibold d-inline-flex align-items-center gap-1"
                        >
                          <i className="ti ti-check fs-12"></i>
                          <span>Saved</span>
                        </span>
                      ) : (
                        <span
                          className={`badge px-3 py-1.5 fs-11 rounded-pill fw-medium ${isQcActioned
                            ? 'bg-secondary-subtle text-secondary border'
                            : 'bg-primary-subtle text-primary border border-primary border-opacity-25'
                            }`}
                          style={{ display: 'inline-flex', alignItems: 'center' }}
                        >
                          {isQcActioned ? 'Locked (QC Actioned)' : 'Editing'}
                        </span>
                      )}
                    </div>

                    <div className="d-flex align-items-center flex-wrap" style={{ gap: '10px' }}>
                      {/* Declared Bale Qty (Meters) inside Container Header */}
                      {!isBaleSaved ? (
                        <div className="d-flex align-items-center gap-2">
                          <label className="form-label fs-12 fw-semibold text-secondary mb-0 text-nowrap">
                            Bale Qty (m):
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="e.g. 100"
                            className="form-control bg-white text-center fs-13 fw-semibold"
                            style={{ width: '110px', height: '34px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                            value={bale.declaredBaleMeters || ''}
                            disabled={isQcActioned || isPoAlreadyCompleted}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormData((prev) => ({
                                ...prev,
                                bales: (prev.bales || []).map((b, idx) =>
                                  idx === bIdx ? { ...b, declaredBaleMeters: val } : b
                                )
                              }));
                            }}
                          />
                        </div>
                      ) : (parseFloat(bale.declaredBaleMeters) || 0) > 0 ? (
                        <span className="badge bg-white text-dark border px-2.5 py-1.5 fs-11 rounded-pill fw-semibold">
                          Bale Qty: {Number(bale.declaredBaleMeters)}m
                        </span>
                      ) : null}

                      {isBaleSaved && !isQcActioned && !isPoAlreadyCompleted && (
                        <button
                          type="button"
                          className="btn btn-sm btn-white border px-3 py-1 fs-12 fw-semibold rounded-2 text-dark shadow-xs d-inline-flex align-items-center gap-1.5"
                          style={{ borderColor: '#cbd5e1' }}
                          onClick={() => handleEditBale(bIdx)}
                          title={bale.baleNo ? `Edit Bale ${bale.baleNo}` : `Edit Container #${bIdx + 1}`}
                        >
                          <i className="ti ti-edit fs-14" style={{ color: '#f97316' }}></i>
                          <span>Edit</span>
                        </button>
                      )}

                      {!isQcActioned && !isPoAlreadyCompleted && (
                        <button
                          type="button"
                          className="btn btn-link text-muted p-1"
                          onClick={() => handleRemoveBale(bIdx)}
                          title="Remove Bale"
                        >
                          <i className="ti ti-trash text-danger" style={{ fontSize: '16px' }}></i>
                        </button>
                      )}
                    </div>
                  </div>

                  {isBaleSaved ? (
                    /* SAVED SUMMARY VIEW MODE (Matches Image 2 Style & Theme) */
                    <div className="px-4 px-md-4 py-3.5">
                      <div className="row g-4 fs-13 pt-1">
                        {/* 1. BALE NO. */}
                        <div className="col-6 col-sm-4 col-md-2" style={{ minWidth: '100px' }}>
                          <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                            BALE NO.
                          </div>
                          <div className="fw-bold text-dark fs-13 font-monospace">
                            {bale.baleNo ? bale.baleNo : '—'}
                          </div>
                        </div>

                        {/* 2. FABRIC QUALITY */}
                        <div className="col-12 col-sm-6 col-md-3" style={{ minWidth: '170px' }}>
                          <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                            FABRIC QUALITY
                          </div>
                          <div className="fw-bold text-dark fs-13 text-truncate" title={bale.fabricItemLabel || currentFabricLabel}>
                            {bale.isMixedFabric ? (
                              <span className="text-primary fw-semibold">🔀 Mixed Bale</span>
                            ) : (
                              bale.fabricItemLabel || currentFabricLabel
                            )}
                          </div>
                        </div>

                        {/* 3. TOTAL PIECES */}
                        <div className="col-6 col-sm-4 col-md-2" style={{ minWidth: '110px' }}>
                          <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                            NO. OF PIECES
                          </div>
                          <div className="fw-bold text-dark fs-13">
                            {(bale.pieces && bale.pieces.length > 0) ? `${bale.pieces.length} Piece${bale.pieces.length !== 1 ? 's' : ''}` : '—'}
                          </div>
                        </div>

                        {/* 4. PIECE DETAILS (METERS) */}
                        <div className="col-12 col-sm-6 col-md-3" style={{ minWidth: '180px' }}>
                          <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                            PIECE DETAILS
                          </div>
                          <div className="d-flex flex-wrap gap-1.5 align-items-center">
                            {(bale.pieces && bale.pieces.length > 0) ? (
                              bale.pieces.map((p, pIdx) => {
                                const pLen = typeof p === 'object' && p !== null ? p.length : p;
                                return (
                                  <span key={pIdx} className="badge bg-light text-dark border px-2 py-0.5 fs-11 font-monospace fw-semibold">
                                    Pc {pIdx + 1}: {pLen || 0}m
                                  </span>
                                );
                              })
                            ) : (
                              <span className="text-muted fs-12">—</span>
                            )}
                          </div>
                        </div>

                        {/* 5. BALE TOTAL */}
                        <div className="col-6 col-sm-4 col-md-2" style={{ minWidth: '140px' }}>
                          <div className="text-secondary fs-11 text-uppercase fw-semibold mb-1" style={{ letterSpacing: '0.04em' }}>
                            BALE TOTAL
                          </div>
                          <div className="d-flex align-items-center gap-1.5 flex-wrap">
                            {(() => {
                              const decBale = parseFloat(bale.declaredBaleMeters) || 0;
                              const hasPieces = (bale.pieces && bale.pieces.length > 0);
                              const actBale = Number(bale.totalLength) || 0;
                              const displayTot = hasPieces ? actBale : (actBale > 0 ? actBale : decBale);
                              return (
                                <>
                                  <span className="fw-bold text-dark fs-14 font-monospace">
                                    {displayTot > 0 ? `${displayTot.toLocaleString()}m` : '—'}
                                  </span>
                                  {decBale > 0 && hasPieces && (
                                    Math.abs(actBale - decBale) <= 0.01 ? (
                                      <span className="badge bg-success-subtle text-success border border-success-subtle fs-10">
                                        ✓ {decBale}m
                                      </span>
                                    ) : (
                                      <span className="badge bg-danger-subtle text-danger border border-danger-subtle fs-10">
                                        vs {decBale}m
                                      </span>
                                    )
                                  )}
                                  {decBale > 0 && !hasPieces && (
                                    <span className="badge bg-success-subtle text-success border border-success-subtle fs-10">
                                      ✓ Bale Qty
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* EDITING FORM INPUTS (Image 1) */
                    <div className="px-4 px-md-4 py-3.5">
                      {/* Bale Fields: Bale No, Fabric Item, No. of pieces */}
                      <div className="row g-3 align-items-start mb-3">
                        {/* Bale No */}
                        <div className="col-6 col-sm-2" style={{ minWidth: '100px' }}>
                          <label className="form-label fs-12 fw-semibold text-secondary mb-1.5">
                            Bale No.
                          </label>
                          <input
                            type="text"
                            placeholder={`e.g. ${bIdx + 1}`}
                            className="form-control bg-white text-center fs-13 fw-semibold"
                            style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                            value={
                              bale.hasCustomBaleNo
                                ? (bale.baleNo || '')
                                : (bale.baleNo && bale.baleNo !== String(bIdx + 1) ? bale.baleNo : '')
                            }
                            disabled={isQcActioned}
                            onChange={(e) => handleBaleNoChange(bIdx, e.target.value)}
                          />
                        </div>

                        {/* Fabric Item - Supports single fabric or Point 27: Mixed Fabric Bale */}
                        <div className="col-12 col-sm-7 flex-grow-1">
                          <label className="form-label fs-12 fw-semibold text-secondary mb-1.5">
                            Fabric Item / Quality <span className="text-danger">*</span>
                          </label>
                          <select
                            className="form-select bg-white fs-13 px-3"
                            style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                            value={isBaleMixed(bale) ? 'MIXED_FABRIC' : (bale.fabricItemLabel || poItemLabels[0] || defaultFabricLabel)}
                            disabled={isQcActioned}
                            onChange={(e) => handleBaleFabricChange(bIdx, e.target.value)}
                          >
                            {((formData.linkedPOs && formData.linkedPOs.length > 1) || poItemLabels.length > 1 || isBaleMixed(bale)) && (
                              <option value="MIXED_FABRIC" className="fw-bold text-primary">
                                🔀 Mixed Bale (Multiple Fabric Qualities)
                              </option>
                            )}
                            {poItemLabels.length > 0 ? (
                              poItemLabels.map((lbl, oIdx) => (
                                <option key={`po-${oIdx}`} value={lbl}>
                                  {lbl}
                                </option>
                              ))
                            ) : (
                              masterFabricLabels.map((lbl, fIdx) => (
                                <option key={`mf-${fIdx}`} value={lbl}>
                                  {lbl}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        {/* No. of pieces */}
                        <div className="col-6 col-sm-2" style={{ minWidth: '110px', maxWidth: '150px' }}>
                          <label className="form-label fs-12 fw-semibold text-secondary mb-1.5">
                            No. of Pieces
                          </label>
                          <input
                            type="number"
                            min="0"
                            placeholder="e.g. 1"
                            className="form-control bg-white text-center fs-13 fw-semibold"
                            style={{ height: '40px', borderColor: '#cbd5e1', borderRadius: '8px' }}
                            value={
                              (bale.piecesCount && bale.piecesCount !== '0' && bale.piecesCount !== 0)
                                ? bale.piecesCount
                                : (bale.pieces && bale.pieces.length > 0 ? bale.pieces.length : '')
                            }
                            disabled={isQcActioned}
                            onChange={(e) => handleSetPieceCount(bIdx, e.target.value)}
                          />
                        </div>
                      </div>

                      {/* Pieces Inward Entry Grid */}
                      <div
                        className="rounded-3 p-3.5 my-3"
                        style={{ backgroundColor: '#f8fafc', border: '1px solid #eef2f6' }}
                      >
                        <div className="d-flex align-items-center justify-content-between mb-2.5">
                          <span className="fs-12 fw-semibold text-dark text-uppercase" style={{ letterSpacing: '0.04em' }}>
                            Piece-Wise Length (Meters) <span className="text-muted fw-normal" style={{ textTransform: 'none', letterSpacing: 0 }}>(Optional)</span>
                          </span>
                          <span className="fs-11 text-muted fw-medium">
                            {(bale.pieces || []).length > 0
                              ? `${(bale.pieces || []).length} Piece${(bale.pieces || []).length !== 1 ? 's' : ''} configured ${isBaleMixed(bale) ? '(Mixed Qualities Enabled)' : ''}`
                              : ''}
                          </span>
                        </div>

                        {!bale.pieces || bale.pieces.length === 0 ? (
                          <div className="py-3 px-3 text-center text-muted fs-12 bg-white rounded-2 border border-dashed">
                            <i className="ti ti-info-circle me-1.5 text-primary"></i>
                            Optional — Enter number of pieces above only if you want piece-wise length inputs.
                          </div>
                        ) : (
                          <div className="d-flex flex-wrap align-items-end gap-3 pt-1">
                            {bale.pieces.map((piece, pIdx) => {
                              const len = piece.length !== undefined ? piece.length : piece;
                              const pFabric = piece.fabricQuality || poItemLabels[0] || masterFabricLabels[0] || defaultFabricLabel;
                              return (
                                <div
                                  key={pIdx}
                                  className="bg-white p-2.5 rounded-2 border shadow-none"
                                  style={{ width: isBaleMixed(bale) ? '280px' : '115px', minWidth: isBaleMixed(bale) ? '260px' : '115px', borderColor: '#e2e8f0' }}
                                >
                                  <div className="d-flex align-items-center justify-content-between mb-1">
                                    <label className="d-block fs-11 fw-semibold text-secondary text-center mb-0">
                                      Pc {pIdx + 1} (m)
                                    </label>
                                    {isBaleMixed(bale) && (
                                      <span className="badge bg-purple-subtle text-purple border px-1.5 py-0.5 fs-10 rounded fw-semibold">
                                        Quality
                                      </span>
                                    )}
                                  </div>
                                  {isBaleMixed(bale) && (
                                    <select
                                      className="form-select bg-white fs-12 px-2 py-1 mb-1.5"
                                      style={{
                                        minHeight: '36px',
                                        height: '36px',
                                        borderColor: '#cbd5e1',
                                        borderRadius: '6px',
                                        lineHeight: '1.4'
                                      }}
                                      value={pFabric}
                                      disabled={isQcActioned}
                                      onChange={(e) => handlePieceFabricChange(bIdx, pIdx, e.target.value)}
                                    >
                                      {poItemLabels.length > 0 ? (
                                        poItemLabels.map((lbl, oIdx) => (
                                          <option key={`p-po-${oIdx}`} value={lbl} title={lbl}>
                                            {lbl}
                                          </option>
                                        ))
                                      ) : (
                                        masterFabricLabels.map((lbl, fIdx) => (
                                          <option key={`p-mf-${fIdx}`} value={lbl} title={lbl}>{lbl}</option>
                                        ))
                                      )}
                                    </select>
                                  )}
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    className="form-control bg-white text-center fw-semibold fs-13 px-1"
                                    style={{
                                      height: '36px',
                                      borderColor: '#cbd5e1',
                                      backgroundColor: '#ffffff',
                                      borderRadius: '6px'
                                    }}
                                    value={len === 0 ? '0' : (len || '')}
                                    disabled={isQcActioned}
                                    onChange={(e) => handlePieceMeterChange(bIdx, pIdx, e.target.value)}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Bale Summary Footer */}
                      <div className="d-flex flex-wrap align-items-center justify-content-between pt-3 mt-3 border-top text-secondary fs-12 gap-2">
                        <div className="d-flex flex-wrap align-items-center gap-2 text-truncate">
                          {(bale.pieces || []).length > 0 && (
                            <span className="badge bg-primary-subtle text-primary border border-primary border-opacity-25 px-2.5 py-1 rounded-pill fw-semibold">
                              {(bale.pieces || []).length} Piece{(bale.pieces || []).length !== 1 ? 's' : ''}
                            </span>
                          )}
                          {isBaleMixed(bale) ? (
                            <div className="d-flex flex-wrap align-items-center gap-1.5">
                              <span className="badge bg-purple-subtle text-purple border px-2.5 py-1 rounded-pill fs-11 fw-semibold">
                                🔀 Mixed Bale
                              </span>
                              {(() => {
                                const bFabMap = {};
                                (bale.pieces || []).forEach((p, pIdx) => {
                                  const q = p.fabricQuality || (poItemLabels[pIdx % (poItemLabels.length || 1)] || defaultFabricLabel);
                                  const len = Number(typeof p === 'object' ? p.length : p) || 0;
                                  if (!bFabMap[q]) bFabMap[q] = 0;
                                  bFabMap[q] += len;
                                });
                                return Object.entries(bFabMap).map(([fName, mtrs], mIdx) => (
                                  <span
                                    key={mIdx}
                                    className="badge bg-light text-dark border px-2 py-1 rounded-pill fs-11 shadow-xs"
                                  >
                                    <span className="text-secondary">{fName}:</span>{' '}
                                    <strong
                                      className="text-primary"
                                      style={{ fontFamily: 'monospace' }}
                                    >
                                      {Number(mtrs).toFixed(2).replace(/\.00$/, '')}m
                                    </strong>
                                  </span>
                                ));
                              })()}
                            </div>
                          ) : (
                            <span className="text-secondary text-truncate">
                              Assigned: <strong className="text-dark">{bale.fabricItemLabel || currentFabricLabel}</strong>
                            </span>
                          )}
                        </div>
                        <div className="d-flex align-items-center gap-2 flex-wrap">
                          {(() => {
                            const decBale = parseFloat(bale.declaredBaleMeters) || 0;
                            const hasPieces = (bale.pieces || []).length > 0;
                            const actBale = Number(bale.totalLength) || 0;
                            if (decBale <= 0) return null;
                            if (!hasPieces) {
                              return (
                                <span className="badge bg-success-subtle text-success border border-success-subtle px-2.5 py-1 fs-11 fw-semibold">
                                  <i className="ti ti-circle-check me-1"></i>
                                  Bale Qty ({decBale}m)
                                </span>
                              );
                            }
                            const diff = actBale - decBale;
                            return Math.abs(diff) <= 0.01 ? (
                              <span className="badge bg-success-subtle text-success border border-success-subtle px-2.5 py-1 fs-11 fw-semibold">
                                <i className="ti ti-circle-check me-1"></i>
                                Tallied ({decBale}m)
                              </span>
                            ) : (
                              <span className="badge bg-danger-subtle text-danger border border-danger-subtle px-2.5 py-1 fs-11 fw-semibold">
                                <i className="ti ti-alert-triangle me-1"></i>
                                Mismatch: {actBale}m vs {decBale}m ({diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}m)
                              </span>
                            );
                          })()}
                          <span className="text-secondary fs-12 fw-medium">Bale Total:</span>
                          <span className="fs-14 fw-bold text-dark font-monospace px-2.5 py-0.5 rounded bg-light border">
                            {(() => {
                              const hasPieces = (bale.pieces || []).length > 0;
                              const actBale = Number(bale.totalLength) || 0;
                              const decBale = parseFloat(bale.declaredBaleMeters) || 0;
                              const displayTot = hasPieces ? actBale : (actBale > 0 ? actBale : decBale);
                              return displayTot > 0 ? `${displayTot.toFixed(2).replace(/\.00$/, '')} m` : '—';
                            })()}
                          </span>
                          {/* Save button moved to bale footer */}
                          {!isQcActioned && !isPoAlreadyCompleted && (
                            <button
                              type="button"
                              className="btn btn-sm text-white rounded-2 px-3 py-1.5 fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
                              style={{
                                backgroundColor: '#7c3aed',
                                borderColor: '#7c3aed',
                                fontSize: '12.5px',
                                transition: 'all 0.2s ease-in-out'
                              }}
                              onClick={() => handleSaveSingleBale(bIdx)}
                              title={bale.baleNo ? `Save Bale ${bale.baleNo}` : `Save Container #${bIdx + 1}`}
                            >
                              <i className="ti ti-device-floppy" style={{ fontSize: '15px' }}></i>
                              <span>Save</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Fabric-Wise Inward Breakdown Summary when entries exist */}
            {hasBaleEntries && Object.keys(fabricBreakdown).length > 0 && (
              <div
                className="card border rounded-3 p-3 mt-2 bg-white shadow-sm"
                style={{ borderColor: '#e2e8f0', borderRadius: '10px' }}
              >
                <div className="d-flex flex-wrap align-items-center justify-content-between mb-2 pb-1.5 border-bottom gap-2">
                  <div className="d-flex align-items-center gap-2">
                    <i className="ti ti-chart-pie fs-16" style={{ color: '#5b47fb' }}></i>
                    <span className="fs-12 fw-bold text-dark text-uppercase" style={{ letterSpacing: '0.04em' }}>
                      Fabric-Wise Inward Breakdown ({Object.keys(fabricBreakdown).length} Quality{Object.keys(fabricBreakdown).length > 1 ? 's' : ''})
                    </span>
                  </div>
                  <span className="fs-11 text-muted">
                    Mixed items (Cotton, Rayon, Silk, etc.) will generate independent Quality Checks
                  </span>
                </div>
                <div className="d-flex flex-wrap gap-2 pt-1">
                  {Object.entries(fabricBreakdown).map(([fName, data], fIdx) => (
                    <div
                      key={fIdx}
                      className="d-flex align-items-center gap-2 px-3 py-1.5 rounded-pill bg-light border fs-12"
                    >
                      <span className="fw-semibold text-dark">{fName}:</span>
                      <span className="fw-bold font-monospace" style={{ color: '#5b47fb' }}>
                        {data.totalMeters.toFixed(2).replace(/\.00$/, '')} m
                      </span>
                      <span className="text-secondary fs-11">
                        ({data.baleCount} bale{data.baleCount > 1 ? 's' : ''}, {data.pieceCount} pc{data.pieceCount !== 1 ? 's' : ''})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Verification Bar 1: Bales Qty total vs Declared total */}
            {(hasDeclaredBaleEntries || declaredTotal > 0) && (
              <div
                className="p-3 px-4 rounded-3 mt-2 d-flex flex-wrap align-items-center justify-content-between gap-3 border shadow-sm"
                style={{
                  backgroundColor: isBaleQtyMatch ? '#f0fdf4' : '#fef2f2',
                  borderColor: isBaleQtyMatch ? '#bbf7d0' : '#fecaca',
                  color: isBaleQtyMatch ? '#166534' : '#991b1b',
                  borderRadius: '10px'
                }}
              >
                <div className="d-flex align-items-center gap-2 fs-13 fw-semibold">
                  <i className={`ti ${isBaleQtyMatch ? 'ti-circle-check fs-18' : 'ti-alert-triangle fs-18'}`}></i>
                  <span>
                    Bales Qty total: <strong>{totalDeclaredBaleMeters}m</strong> vs. Declared total:{' '}
                    <strong>{declaredTotal}m</strong>
                    {' '}&mdash;{' '}
                    {isBaleQtyMatch ? 'Matches declared quantity' : 'Does not match, recheck Bale Qty entries'}
                  </span>
                </div>
                <div className="fs-15 fw-bold font-monospace">
                  {totalDeclaredBaleMeters} m total
                </div>
              </div>
            )}

            {/* Verification Bar 2: Piece-wise Entered total vs Declared total */}
            {(hasBaleEntries || declaredTotal > 0) && (
              <div
                className="p-3 px-4 rounded-3 mt-2 d-flex flex-wrap align-items-center justify-content-between gap-3 border shadow-sm"
                style={{
                  backgroundColor: !hasBaleEntries ? '#f8fafc' : (isMatch ? '#f0fdf4' : '#fef2f2'),
                  borderColor: !hasBaleEntries ? '#e2e8f0' : (isMatch ? '#bbf7d0' : '#fecaca'),
                  color: !hasBaleEntries ? '#475569' : (isMatch ? '#166534' : '#991b1b'),
                  borderRadius: '10px'
                }}
              >
                <div className="d-flex align-items-center gap-2 fs-13 fw-semibold">
                  <i className={`ti ${!hasBaleEntries ? 'ti-info-circle fs-18' : (isMatch ? 'ti-circle-check fs-18' : 'ti-alert-triangle fs-18')}`}></i>
                  <span>
                    Piece-wise total: <strong>{totalMetersEntered}m</strong> vs. Declared total:{' '}
                    <strong>{declaredTotal}m</strong>
                    {' '}&mdash;{' '}
                    {!hasBaleEntries
                      ? 'Optional (No pieces entered)'
                      : (isMatch ? 'Matches declared quantity' : 'Does not match, recheck entries')}
                  </span>
                </div>
                <div className="fs-15 fw-bold font-monospace">
                  {totalMetersEntered} m total
                </div>
              </div>
            )}

            <p className="text-muted fs-12 mt-2 mb-0">
              {isQcActioned
                ? 'All items in this GRN have been QC-actioned — bale entries are now locked.'
                : 'Bales for items still awaiting Quality Check remain editable. Once QC is actioned on an item, its bales lock automatically.'}
            </p>
          </div>
        )}
      </div>

      {/* SECTION 3: BOTTOM ACTION BUTTONS */}
      {isQcActioned ? (
        <div className="d-flex flex-wrap align-items-center gap-3 pt-1 mb-5">
          <button
            type="button"
            className="btn btn-primary d-inline-flex align-items-center gap-2 px-4 py-2 fw-semibold fs-13 text-white shadow-sm"
            style={{
              backgroundColor: '#5b47fb',
              borderColor: '#5b47fb',
              borderRadius: '8px',
              height: '42px'
            }}
            onClick={onBack}
          >
            <i className="ti ti-arrow-left fs-15"></i>
            <span>Back to GRN Register</span>
          </button>
          <div className="d-flex align-items-center gap-2 text-muted fs-13">
            <i className="ti ti-lock text-warning fs-18"></i>
            <span>This shipment is locked because it has been submitted to Quality Check (Non-editable).</span>
          </div>
        </div>
      ) : isPoAlreadyCompleted ? (
        <div className="d-flex flex-wrap align-items-center gap-3 pt-1 mb-5">
          <span className="badge bg-danger text-white px-3.5 py-2.5 fs-13 rounded-3 d-inline-flex align-items-center gap-2 shadow-xs fw-semibold">
            <i className="ti ti-ban fs-17"></i>
            <span>Purchase Order Fully Received (0m Pending) — GRN Creation Blocked</span>
          </span>
          <button
            type="button"
            className="btn btn-outline-secondary d-inline-flex align-items-center gap-2 px-4 py-2 fw-medium fs-13 shadow-sm bg-white"
            style={{
              borderColor: '#cbd5e1',
              borderRadius: '8px',
              height: '42px'
            }}
            onClick={handleCancel}
          >
            <i className="ti ti-arrow-left fs-15"></i>
            <span>Back to Procurement</span>
          </button>
        </div>
      ) : (
        <div className="d-flex flex-wrap align-items-center gap-3 pt-1 mb-5">
          <button
            type="button"
            className="btn btn-white border d-inline-flex align-items-center gap-2 px-4 py-2 fw-medium fs-13 text-dark shadow-sm"
            style={{
              borderColor: '#cbd5e1',
              borderRadius: '8px',
              height: '42px',
              backgroundColor: '#ffffff'
            }}
            onClick={handleSaveProgress}
            title="Save draft progress and finish entering bales later"
          >
            <i className="ti ti-device-floppy fs-15" style={{ color: '#5b47fb' }}></i>
            <span>Save Progress (Finish Later)</span>
          </button>


          <button
            type="button"
            className="btn btn-primary d-inline-flex align-items-center gap-2 px-4 py-2 fw-semibold fs-13 text-white shadow-sm"
            style={{
              backgroundColor: '#5b47fb',
              borderColor: '#5b47fb',
              borderRadius: '8px',
              height: '42px'
            }}
            onClick={handleCompleteGRN}
          >
            <i className="ti ti-send fs-15"></i>
            <span>Submit GRN &amp; Send to QC</span>
          </button>

          <button
            type="button"
            className="btn btn-outline-danger d-inline-flex align-items-center gap-2 px-4 py-2 fw-medium fs-13 shadow-sm bg-white"
            style={{
              borderColor: '#fca5a5',
              color: '#dc2626',
              borderRadius: '8px',
              height: '42px'
            }}
            onClick={handleCancel}
          >
            <i className="ti ti-x fs-15"></i>
            <span>Cancel</span>
          </button>
        </div>
      )}

      {/* INLINE MODAL: TRANSPORTER MASTER CREATION */}
      {showInlineTransporterModal && (
        <TransporterMasterView
          transporters={transporters}
          isInline={true}
          onCloseInline={() => setShowInlineTransporterModal(false)}
          onSaveTransporter={(newTransporter) => {
            if (onSaveTransporter) {
              onSaveTransporter(newTransporter);
            }
            setFormData((prev) => ({
              ...prev,
              transporterId: newTransporter.id,
              transporterName: newTransporter.name
            }));
            setShowInlineTransporterModal(false);
          }}
        />
      )}

      {/* INLINE TOAST NOTIFICATION */}
      {toastNotification && (
        <div
          className="position-fixed top-0 end-0 p-3"
          style={{ zIndex: 9999 }}
        >
          <div
            className={`toast show border-0 rounded-3 shadow-lg px-3 py-2.5 d-flex align-items-center gap-2.5 text-white ${toastNotification.type === 'danger'
              ? 'bg-danger'
              : toastNotification.type === 'warning'
                ? 'bg-warning text-dark'
                : 'bg-dark'
              }`}
            style={{ minWidth: '280px', animation: 'fadeIn 0.2s ease-in-out' }}
          >
            <i
              className={`fs-16 ${toastNotification.type === 'danger'
                ? 'ti ti-alert-circle text-white'
                : toastNotification.type === 'warning'
                  ? 'ti ti-alert-triangle text-dark'
                  : 'ti ti-circle-check text-success'
                }`}
            ></i>
            <span className="fs-13 fw-medium flex-grow-1">{toastNotification.message}</span>
            <button
              type="button"
              className="btn-close btn-close-white ms-auto"
              style={{ fontSize: '10px' }}
              onClick={() => setToastNotification(null)}
            ></button>
          </div>
        </div>
      )}
    </div>
  );
}
