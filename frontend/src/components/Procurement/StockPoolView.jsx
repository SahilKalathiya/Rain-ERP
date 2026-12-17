import React, { useState, useEffect } from 'react';
import { getStoredOpenBales } from '../../data/processData';

// Common color hex lookup dictionary
const COLOR_HEX_MAP = {
  'white': '#FFFFFF',
  'ivory': '#FFFFF0',
  'off white': '#FAF9F6',
  'natural': '#F5F5DC',
  'grey / natural': '#9CA3AF',
  'grey': '#9CA3AF',
  'greige': '#D1D5DB',
  'greige (undyed)': '#D1D5DB',
  'charcoal': '#36454F',
  'black': '#111827',
  'rust light': '#C86D51',
  'rust': '#B7410E',
  'peach': '#FFCBA4',
  'navy blue': '#001F54',
  'royal blue': '#4169E1',
  'blue': '#2563EB',
  'sky blue': '#38BDF8',
  'teal': '#008080',
  'green': '#388E3C',
  'rama green': '#0EB2B2',
  'sea green': '#20C58E',
  'pista green': '#93C572',
  'bottle green': '#004225',
  'red': '#E53935',
  'pastel red': '#FF6A61',
  'maroon': '#800000',
  'wine': '#722F37',
  'pink': '#EC4899',
  'lavendar': '#A811DF',
  'jamun': '#2E0854',
  'mustard': '#EAB308',
  'yellow': '#FACC15',
  'beige': '#E5D3B3'
};

/**
 * Resolve the real color name and hex for a stock item
 */
function resolveItemColorAndFabric(item, { grns = [], purchaseOrders = [], qualityChecks = [], colors = [], fabrics = [] }) {
  // 1. Linked records
  const linkedGrn = (grns || []).find((g) => g.id === item.grnId || g.id === item.grnRef);
  const linkedPO = (purchaseOrders || []).find(
    (p) => p.id === item.poId || p.id === linkedGrn?.poId || (linkedGrn?.linkedPOs && linkedGrn.linkedPOs.includes(p.id))
  );
  const linkedQC = (qualityChecks || []).find(
    (q) => q.id === item.qcId || q.grnRef === item.grnId || (item.sourceQcRef && q.id === item.sourceQcRef)
  );

  // 2. Fabric Name
  let fabricName = item.fabricName || linkedGrn?.fabricName || linkedPO?.items?.[0]?.fabricName || linkedPO?.items?.[0]?.fabricQuality || 'Modal Satin Premium';
  if (fabricName === 'Fabric Quality' && linkedPO?.items?.[0]) {
    fabricName = linkedPO.items[0].fabricName || linkedPO.items[0].fabricQuality || fabricName;
  }

  // 3. Width
  let rawWidth = item.width || linkedQC?.actualWidth || linkedQC?.expectedWidth || linkedPO?.items?.[0]?.width || linkedGrn?.pannaWidth || '44';
  const widthClean = String(rawWidth).replace(/[^\d.]/g, '');
  const width = widthClean ? `${widthClean}"` : '44"';

  // 4. Fabric ID
  const matchedFabric = (fabrics || []).find(
    (f) => (f.qualityName || f.name)?.toLowerCase() === fabricName.toLowerCase()
  );
  let fabricId = item.fabricId;
  if (!fabricId || fabricId === 'FAB-001') {
    if (matchedFabric?.id) {
      fabricId = matchedFabric.id;
    } else if (linkedGrn?.fabricId && linkedGrn.fabricId !== 'FAB-001') {
      fabricId = linkedGrn.fabricId;
    } else if (linkedPO?.items?.[0]?.fabricId && linkedPO.items[0].fabricId !== 'FAB-001') {
      fabricId = linkedPO.items[0].fabricId;
    } else {
      const codeNum = Math.abs(fabricName.split('').reduce((acc, c) => acc + c.charCodeAt(0) * 19, 0) % 9000) + 1000;
      fabricId = `FAB-${codeNum}`;
    }
  }

  // 5. Check PO items matching fabric and width
  const matchingPoItem = linkedPO?.items?.find(
    (it) =>
      ((it.fabricName || it.fabricQuality)?.toLowerCase() === fabricName.toLowerCase()) &&
      (String(it.width).replace(/[^\d.]/g, '') === widthClean || !widthClean)
  ) || linkedPO?.items?.find(
    (it) => (it.fabricName || it.fabricQuality)?.toLowerCase() === fabricName.toLowerCase()
  ) || linkedPO?.items?.[0];

  // 6. Check bale label for color on GRN
  let baleColor = '';
  if (linkedGrn?.bales && Array.isArray(linkedGrn.bales)) {
    for (const b of linkedGrn.bales) {
      const lbl = b.fabricItemLabel || b.fabric || '';
      if (lbl.includes('—')) {
        baleColor = lbl.split('—')[1].trim();
        break;
      } else if (lbl.includes(' - ')) {
        baleColor = lbl.split(' - ')[1].trim();
        break;
      }
    }
  }

  // 7. Determine accurate Color Name
  let resolvedColor = '';
  const defaultAutoColors = ['ivory', 'natural', 'grey / natural', 'raw / greige', 'greige (undyed)'];
  const poHasExplicitColor = matchingPoItem && (matchingPoItem.colorName || matchingPoItem.color);
  const isPoGreigeNoColor = Boolean(
    matchingPoItem &&
    !poHasExplicitColor &&
    (String(matchingPoItem.fabricType || '').toLowerCase().includes('greige') ||
      String(matchingPoItem.fabricType || '').toLowerCase().includes('raw'))
  );
  const grnColorClean = String(linkedGrn?.colorName || '').trim().toLowerCase();
  const grnHasExplicitColor = (linkedGrn?.colorName && !defaultAutoColors.includes(grnColorClean)) || baleColor;
  const qcColorClean = String(linkedQC?.colorName || '').trim().toLowerCase();
  const qcHasExplicitColor = linkedQC?.colorName && !defaultAutoColors.includes(qcColorClean) && qcColorClean !== 'white';

  if (isPoGreigeNoColor) {
    resolvedColor = '';
  } else if (poHasExplicitColor) {
    resolvedColor = matchingPoItem.colorName || matchingPoItem.color;
  } else if (grnHasExplicitColor) {
    resolvedColor = baleColor || linkedGrn?.colorName;
  } else if (qcHasExplicitColor) {
    resolvedColor = linkedQC.colorName;
  } else if (item.colorName && !defaultAutoColors.includes(String(item.colorName).trim().toLowerCase())) {
    // If stock lot has 'White' but neither PO nor GRN entered any color, it was auto-assigned: clear it!
    if (item.colorName.toLowerCase() === 'white' && !poHasExplicitColor && !grnHasExplicitColor) {
      resolvedColor = '';
    } else {
      resolvedColor = item.colorName;
    }
  }

  // Keep empty when no color was specified (e.g. Greige fabric)
  if (!resolvedColor) {
    resolvedColor = '';
  }

  // 8. Determine accurate Color Hex
  const lowerColor = (resolvedColor || '').toLowerCase().trim();
  const masterColorMatch = (colors || []).find(
    (c) => c.name?.toLowerCase() === lowerColor || c.hex?.toLowerCase() === lowerColor
  );

  let resolvedHex = null;
  if (!resolvedColor) {
    resolvedHex = null;
  } else if (resolvedColor === 'Raw / Greige' || resolvedColor === 'Grey / Natural') {
    resolvedHex = '#DCD7CE';
  } else if (masterColorMatch?.hex) {
    resolvedHex = masterColorMatch.hex;
  } else if (COLOR_HEX_MAP[lowerColor]) {
    resolvedHex = COLOR_HEX_MAP[lowerColor];
  } else if (resolvedColor.startsWith('#')) {
    resolvedHex = resolvedColor;
  } else if (item.colorHex && item.colorHex !== '#FFFFFF' && item.colorHex !== '#FFFFF0') {
    resolvedHex = item.colorHex;
  } else {
    resolvedHex = lowerColor === 'white' ? '#FFFFFF' : (lowerColor === 'ivory' ? '#FFFFF0' : '#E2E8F0');
  }

  return {
    ...item,
    fabricName,
    fabricId,
    width,
    colorName: resolvedColor,
    colorHex: resolvedHex,
    linkedGrn,
    linkedPO,
    linkedQC
  };
}

/**
 * StockPoolView - Step 5: Stock Pool
 * Fabric that has passed quality check (directly, or via admin approval),
 * or returned from processing/dyeing, and is now available for use.
 * Tracked separately by fabric, width and colour so nothing gets lumped together.
 */
export default function StockPoolView({
  stockPool = [],
  grns = [],
  purchaseOrders = [],
  qualityChecks = [],
  colors = [],
  fabrics = [],
  selectedGroupKey: propSelectedGroupKey = null,
  onSelectGroupKey,
  onNavigateToGRN,
  onNavigateToPO
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [stockSectionTab, setStockSectionTab] = useState('all'); // 'all' | 'greige' | 'finished'
  const [openBalesList, setOpenBalesList] = useState(getStoredOpenBales);
  const [activeAuditBale, setActiveAuditBale] = useState(null);

  // Sync open bales on updates
  useEffect(() => {
    const handleOpenBalesUpdate = () => setOpenBalesList(getStoredOpenBales());
    window.addEventListener('raindrop_open_bales_updated', handleOpenBalesUpdate);
    window.addEventListener('storage', handleOpenBalesUpdate);
    return () => {
      window.removeEventListener('raindrop_open_bales_updated', handleOpenBalesUpdate);
      window.removeEventListener('storage', handleOpenBalesUpdate);
    };
  }, []);
  const [internalSelectedKey, setInternalSelectedKey] = useState(propSelectedGroupKey || null);

  useEffect(() => {
    if (propSelectedGroupKey !== undefined) {
      setInternalSelectedKey(propSelectedGroupKey);
    }
  }, [propSelectedGroupKey]);

  const activeKey = propSelectedGroupKey !== undefined && propSelectedGroupKey !== null ? propSelectedGroupKey : internalSelectedKey;

  const handleSelectGroup = (keyOrObj) => {
    setInternalSelectedKey(keyOrObj);
    if (onSelectGroupKey) onSelectGroupKey(keyOrObj);
  };

  const handleClearSelection = () => {
    setInternalSelectedKey(null);
    if (onSelectGroupKey) onSelectGroupKey(null);
  };

  // Group identical fabric + width + colour together
  const groups = {};
  stockPool.forEach((rawItem) => {
    const item = resolveItemColorAndFabric(rawItem, { grns, purchaseOrders, qualityChecks, colors, fabrics });
    const fabricName = item.fabricName;
    const width = item.width;
    const color = item.colorName;
    const key = `${fabricName}_${width}_${color}`;

    if (!groups[key]) {
      groups[key] = {
        key,
        fabricName,
        fabricId: item.fabricId,
        width,
        colorName: color,
        colorHex: item.colorHex,
        isGreige:
          !color ||
          color.toLowerCase().includes('greige') ||
          color.toLowerCase().includes('grey') ||
          color.toLowerCase().includes('natural'),
        totalQty: 0,
        lots: []
      };
    }
    groups[key].totalQty += Number(item.qty) || 0;
    groups[key].lots.push(item);
  });

  // Section 5.3: Integrate Open Bales (unprocessed grey fabric returned from job work dyeing)
  (openBalesList || []).forEach((b) => {
    if (b.status === 'Available' || !b.status || Number(b.remaining_meters) > 0) {
      const bMeters = Number(b.remaining_meters !== undefined ? b.remaining_meters : b.returned_meters) || 0;
      if (bMeters <= 0) return;
      const bFab = b.fabric_name || '100x100 Voile (Grey)';
      const bWidthClean = b.width ? String(b.width).replace(/[^\d.]/g, '') : '48';
      const bWidth = `${bWidthClean}"`;
      const bColor = 'Raw / Greige';
      const key = `${bFab}_${bWidth}_${bColor}`;

      if (!groups[key]) {
        groups[key] = {
          key,
          fabricName: bFab,
          fabricId: b.fabric_id || 'FAB-001',
          width: bWidth,
          colorName: bColor,
          colorHex: '#DCD7CE',
          isGreige: true,
          totalQty: 0,
          lots: [],
          openBalesCount: 0
        };
      }
      groups[key].totalQty += bMeters;
      groups[key].openBalesCount = (groups[key].openBalesCount || 0) + 1;
      groups[key].lots.push({
        id: b.id,
        lotNo: b.id,
        grnId: b.return_id || 'Job Work Return',
        poId: b.original_vendor_invoice_ref || 'Original Vendor Invoice',
        originalInvoiceRef: b.original_vendor_invoice_ref,
        qty: bMeters,
        source: 'Open Bale (Grey Return)',
        isOpenBale: true,
        auditTrail: b.audit_trail || [
          { date: '2026-08-12', action: 'Issued under Process Challan #4903' },
          { date: '2026-08-27', action: `Returned unutilised under Inward Return ${b.return_id || '#PRN-2196'} as Open Bale` }
        ],
        decidedAt: b.created_at ? new Date(b.created_at).toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB')
      });
    }
  });

  const groupList = Object.values(groups).filter((g) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      g.fabricName.toLowerCase().includes(q) ||
      g.width.toLowerCase().includes(q) ||
      (g.colorName && g.colorName.toLowerCase().includes(q)) ||
      (g.fabricId && g.fabricId.toLowerCase().includes(q))
    );
  });

  // Calculate high level summaries
  const totalAvailableMeters = Object.values(groups).reduce((sum, g) => sum + g.totalQty, 0);
  const totalLotsCount = stockPool.length;

  // Resolve active selected group
  let selectedGroup = null;
  if (activeKey) {
    if (typeof activeKey === 'string' && groups[activeKey]) {
      selectedGroup = groups[activeKey];
    } else {
      const cleanW = (w) => String(w || '').replace(/[^\d.]/g, '');
      const cleanStr = (s) => String(s || '').toLowerCase().trim();

      const targetKeyStr = typeof activeKey === 'string' ? activeKey : '';
      const targetObj = typeof activeKey === 'object' && activeKey !== null ? activeKey : {};
      const targetGrnId = targetObj.grnId || targetObj.grnRef || targetKeyStr;
      const targetQcId = targetObj.qcId || targetObj.sourceQcRef || targetKeyStr;
      const targetId = targetObj.id || targetKeyStr;
      const targetFab = cleanStr(targetObj.fabricName || targetKeyStr);
      const targetWidth = cleanW(targetObj.width);

      // 1. Direct lot match by id, grnId, or qcId
      selectedGroup = Object.values(groups).find((g) =>
        g.lots.some(
          (lot) =>
            (targetId && (lot.id === targetId || lot.lotNo === targetId)) ||
            (targetGrnId && (lot.grnId === targetGrnId || lot.grnRef === targetGrnId)) ||
            (targetQcId && (lot.qcId === targetQcId || lot.sourceQcRef === targetQcId))
        )
      );

      // 2. Exact or partial fabric name + width
      if (!selectedGroup && targetFab) {
        selectedGroup = Object.values(groups).find((g) => {
          const gFab = cleanStr(g.fabricName);
          const matchFab = gFab === targetFab || gFab.includes(targetFab) || targetFab.includes(gFab);
          const matchW = !targetWidth || cleanW(g.width) === targetWidth;
          return matchFab && matchW;
        });
      }

      // 3. Fallback: match by fabric name only
      if (!selectedGroup && targetFab) {
        selectedGroup = Object.values(groups).find((g) => {
          const gFab = cleanStr(g.fabricName);
          return gFab === targetFab || gFab.includes(targetFab) || targetFab.includes(gFab);
        });
      }

      // 4. Synthetic fallback group if targetObj has specific information
      if (!selectedGroup && typeof activeKey === 'object' && activeKey !== null) {
        const resolved = resolveItemColorAndFabric(targetObj, { grns, purchaseOrders, qualityChecks, colors, fabrics });
        const qtyVal = Number(targetObj.qty || targetObj.passedQty || targetObj.totalReceivedMeters || 2000);
        selectedGroup = {
          key: `${resolved.fabricName}_${resolved.width}_${resolved.colorName}`,
          fabricName: resolved.fabricName,
          fabricId: resolved.fabricId,
          width: resolved.width,
          colorName: resolved.colorName,
          colorHex: resolved.colorHex,
          isGreige: !resolved.colorName || resolved.colorName.toLowerCase().includes('greige') || resolved.colorName.toLowerCase().includes('natural'),
          totalQty: qtyVal,
          lots: [
            {
              id: targetObj.id || `LOT-${targetGrnId || '9237'}`,
              grnId: targetGrnId || 'GRN-9237',
              poId: targetObj.poId || 'PO-1001',
              qty: qtyVal,
              source: targetObj.source || 'QC approved',
              decidedAt: targetObj.decidedAt || targetObj.date || new Date().toLocaleDateString('en-GB')
            }
          ]
        };
      }
    }
  }

  // =========================================================================
  // VIEW 2: DEDICATED LOT DETAIL VIEW
  // =========================================================================
  if (selectedGroup) {
    return (
      <div className="container-fluid p-0">
        {/* Detail View Header */}
        <div className="mb-4">
          <button
            type="button"
            className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold d-inline-flex align-items-center gap-1.5 mb-2 fs-13"
            style={{ color: '#5b47fb' }}
            onClick={handleClearSelection}
          >
            <i className="ti ti-arrow-left"></i>
            <span>Back to Stock Pool</span>
          </button>

          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div>
              <h3 className="fw-bold text-dark mb-1 fs-22 d-flex align-items-center gap-2 flex-wrap">
                <span>{selectedGroup.fabricName}</span>
                <span className="text-muted">·</span>
                <span>{selectedGroup.width}</span>
                <span className="text-muted">·</span>
                {selectedGroup.colorName ? (
                  <span className="d-inline-flex align-items-center gap-1.5">
                    {selectedGroup.colorHex && (
                      <span
                        className="rounded-circle shadow-sm"
                        style={{
                          width: '15px',
                          height: '15px',
                          backgroundColor: selectedGroup.colorHex,
                          border: selectedGroup.colorHex?.toLowerCase() === '#ffffff' || selectedGroup.colorHex?.toLowerCase() === '#fffff0' ? '1px solid #cbd5e1' : '1px solid rgba(0,0,0,0.1)',
                          display: 'inline-block'
                        }}
                      />
                    )}
                    <span>{selectedGroup.colorName}</span>
                  </span>
                ) : (
                  <span className="text-muted">—</span>
                )}
                {selectedGroup.fabricId && (
                  <span className="badge bg-light text-secondary border px-2 py-0.5 fs-12 fw-medium rounded-2 ms-1">
                    {selectedGroup.fabricId}
                  </span>
                )}
              </h3>
              <p className="text-secondary fs-13 mb-0">
                <strong>{selectedGroup.totalQty.toFixed(1)}m</strong> currently available across {selectedGroup.lots.length} lot(s).
              </p>
            </div>

            <button
              type="button"
              className="btn btn-outline-secondary btn-sm px-3 py-1.5 rounded-3 fs-13 fw-medium"
              onClick={handleClearSelection}
            >
              Close Details
            </button>
          </div>
        </div>

        {/* Lots making up this balance Card */}
        <div className="card border-0 shadow-sm rounded-4 overflow-hidden mb-4 bg-white">
          <div className="card-header bg-light border-bottom p-3.5">
            <h6 className="fw-bold text-dark mb-0 fs-14">Lots making up this balance</h6>
          </div>

          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 fs-13">
              <thead className="table-light text-secondary fs-12 text-uppercase fw-bold" style={{ letterSpacing: '0.3px' }}>
                <tr>
                  <th className="ps-4 py-3" style={{ minWidth: '140px' }}>QUANTITY</th>
                  <th className="py-3" style={{ minWidth: '140px' }}>SOURCE</th>
                  <th className="py-3" style={{ minWidth: '200px' }}>DOCUMENT</th>
                  <th className="py-3" style={{ minWidth: '130px' }}>DATE</th>
                  <th className="pe-4 py-3 text-end" style={{ minWidth: '120px' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {selectedGroup.lots.map((lot, idx) => {
                  const docLabel = lot.grnId
                    ? `${lot.grnId} / ${lot.poId || 'PO-1001'}`
                    : (lot.sourceType === 'challan' ? `Challan-${lot.poId}` : `Manual Entry`);

                  return (
                    <tr
                      key={lot.id || idx}
                      style={{ cursor: (lot.grnId || lot.grnRef) && onNavigateToGRN ? 'pointer' : 'default' }}
                      onClick={() => {
                        if ((lot.grnId || lot.grnRef) && onNavigateToGRN) {
                          onNavigateToGRN(lot);
                        }
                      }}
                    >
                      <td className="ps-4 py-3 fw-bold text-dark fs-14">
                        {Number(lot.qty).toFixed(1)}m
                      </td>
                      <td className="py-3">
                        {lot.isOpenBale ? (
                          <span className="badge bg-warning-subtle text-warning-emphasis border border-warning px-2.5 py-1 fs-11 rounded-pill fw-bold d-inline-flex align-items-center gap-1 shadow-xs" style={{ background: '#fef3c7', color: '#92400e' }}>
                            <i className="ti ti-package-import fs-12"></i>
                            <span>Open Bale (Grey Return)</span>
                          </span>
                        ) : (
                          <span className="badge bg-success-subtle text-success border border-success border-opacity-25 px-2.5 py-1 fs-11 rounded-pill fw-semibold">
                            {lot.source || 'QC approved'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 fw-semibold text-secondary">
                        {docLabel}
                      </td>
                      <td className="py-3 text-muted">
                        {lot.decidedAt || lot.date || new Date().toLocaleDateString('en-GB')}
                      </td>
                      <td className="pe-4 py-3 text-end">
                        {lot.isOpenBale ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-warning border fw-semibold px-2 py-1 fs-11 rounded-2 d-inline-flex align-items-center gap-1 shadow-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveAuditBale(lot);
                            }}
                          >
                            <i className="ti ti-history fs-12"></i>
                            <span>Audit Trail</span>
                          </button>
                        ) : (lot.grnId || lot.grnRef) && onNavigateToGRN ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-link text-decoration-none fw-semibold p-0 text-primary d-inline-flex align-items-center gap-1"
                            style={{ color: '#5b47fb' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateToGRN(lot);
                            }}
                          >
                            <span>View GRN</span>
                            <i className="ti ti-arrow-right fs-12"></i>
                          </button>
                        ) : (
                          <span className="text-muted fs-12">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: MAIN STOCK POOL TABLE VIEW
  // =========================================================================
  return (
    <div className="container-fluid p-0">
      {/* Top Breadcrumb & Header */}
      <div className="mb-4">
        <div className="d-flex align-items-center gap-2 mb-1">
          <span
            className="badge px-2.5 py-1 fs-11 fw-bold text-uppercase rounded-pill"
            style={{ backgroundColor: '#e0e7ff', color: '#4338ca', letterSpacing: '0.5px' }}
          >
            STEP 5
          </span>
          <span className="text-muted fs-12 fw-medium">Inventory &amp; Allocation</span>
        </div>

        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div>
            <h3 className="fw-bold text-dark mb-1 fs-22">Stock Pool</h3>
            <p className="text-secondary fs-13 mb-0" style={{ maxWidth: '850px' }}>
              Fabric that has passed quality check (directly, or via admin approval), or returned from processing/dyeing, and is now available for use — tracked separately by fabric, width <strong>and colour</strong>, so nothing gets lumped together.
            </p>
          </div>

          {/* Quick Metrics Badges */}
          <div className="d-flex align-items-center gap-2">
            <div className="px-3 py-2 bg-white rounded-3 border shadow-sm text-end">
              <span className="d-block fs-11 text-muted fw-medium">Available Fabric</span>
              <span className="fs-16 fw-bold text-success">
                {totalAvailableMeters.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}m
              </span>
            </div>
            <div className="px-3 py-2 bg-white rounded-3 border shadow-sm text-end">
              <span className="d-block fs-11 text-muted fw-medium">Active Lots</span>
              <span className="fs-16 fw-bold text-primary" style={{ color: '#5b47fb' }}>
                {totalLotsCount} lot(s)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Stock Pool Table Card */}
      <div className="card border-0 shadow-sm rounded-4 overflow-hidden bg-white">
        {/* Table Search & Toolbar */}
        <div className="card-header bg-white border-bottom p-3.5 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div className="d-flex align-items-center gap-2 flex-grow-1" style={{ maxWidth: '420px' }}>
            <div className="position-relative w-100">
              <i
                className="ti ti-search position-absolute text-muted fs-14"
                style={{
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  pointerEvents: 'none',
                  zIndex: 2
                }}
              ></i>
              <input
                type="text"
                className="form-control form-control-sm bg-light fs-13 search-input-integrated"
                style={{
                  borderRadius: '8px',
                  borderColor: '#e2e8f0'
                }}
                placeholder="Search fabric name, width, or colour..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="btn btn-sm btn-link position-absolute text-muted border-0 p-0"
                  style={{
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 2
                  }}
                  onClick={() => setSearchQuery('')}
                >
                  <i className="ti ti-x fs-12"></i>
                </button>
              )}
            </div>
          </div>

          <div className="text-muted fs-12">
            Showing <strong>{groupList.length}</strong> fabric group(s)
          </div>
        </div>

        {/* Underline Tabs (Matching Thread Master style) */}
        <div className="px-4 pt-2 border-bottom bg-white d-flex gap-4">
          {[
            { id: 'all', label: `All Fabrics (${groupList.length})` },
            { id: 'greige', label: `Grey / Greige (${groupList.filter((g) => g.isGreige).length})` },
            { id: 'finished', label: `Dyed / Finished (${groupList.filter((g) => !g.isGreige).length})` }
          ].map((tab) => {
            const active = stockSectionTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className="btn btn-link text-decoration-none px-1 py-2.5 fs-13 fw-semibold rounded-0 border-0"
                style={{
                  color: active ? '#0f172a' : '#64748b',
                  borderBottom: active ? '2px solid #4f46e5' : '2px solid transparent',
                  marginBottom: '-1px'
                }}
                onClick={() => setStockSectionTab(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Separate Sections: Grey / Greige Fabric vs Dyed / Finished Fabric */}
        {(() => {
          const greigeGroups = groupList.filter((g) => g.isGreige);
          const finishedGroups = groupList.filter((g) => !g.isGreige);

          const renderGroupRows = (rows, emptyLabel) => (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 fs-13">
                <thead className="table-light text-secondary fs-12 text-uppercase fw-bold" style={{ letterSpacing: '0.3px' }}>
                  <tr>
                    <th className="ps-4 py-3" style={{ minWidth: '180px' }}>FABRIC</th>
                    <th className="py-3" style={{ minWidth: '100px' }}>WIDTH</th>
                    <th className="py-3" style={{ minWidth: '140px' }}>COLOUR</th>
                    <th className="py-3 text-end" style={{ minWidth: '160px' }}>AVAILABLE QUANTITY</th>
                    <th className="py-3 text-center" style={{ minWidth: '110px' }}>LOTS</th>
                    <th className="pe-4 py-3 text-end" style={{ width: '60px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length > 0 ? (
                    rows.map((g) => (
                      <tr
                        key={g.key}
                        style={{ cursor: 'pointer' }}
                        onClick={() => handleSelectGroup(g.key)}
                      >
                        <td className="ps-4 py-3">
                          <div className="fw-bold text-dark fs-14">{g.fabricName}</div>
                          {g.fabricId && <div className="text-muted fs-11">{g.fabricId}</div>}
                        </td>
                        <td className="py-3 text-secondary fw-semibold">{g.width}</td>
                        <td className="py-3">
                          {g.colorName && g.colorName !== '—' && g.colorName.toLowerCase() !== 'none' ? (
                            <div className="d-flex align-items-center gap-2">
                              {g.colorHex ? (
                                <span
                                  className="rounded-circle shadow-sm"
                                  style={{
                                    width: '14px',
                                    height: '14px',
                                    backgroundColor: g.colorHex,
                                    border: g.colorHex?.toLowerCase() === '#ffffff' || g.colorHex?.toLowerCase() === '#fffff0' ? '1px solid #cbd5e1' : '1px solid rgba(0,0,0,0.1)',
                                    display: 'inline-block',
                                    flexShrink: 0
                                  }}
                                />
                              ) : null}
                              <span className="fw-medium text-dark">{g.colorName}</span>
                            </div>
                          ) : (
                            <span className="badge bg-secondary-subtle text-dark">Grey / Greige</span>
                          )}
                        </td>
                        <td className="py-3 text-end">
                          <span className="fw-bold text-dark fs-14">{g.totalQty.toFixed(1)}m</span>
                        </td>
                        <td className="py-3 text-center">
                          <span className="badge bg-light text-secondary border px-2.5 py-1 fs-11 rounded-pill fw-semibold">
                            {g.lots.length} lot(s)
                          </span>
                        </td>
                        <td className="pe-4 py-3 text-end text-muted">
                          <i className="ti ti-chevron-right fs-16 text-secondary"></i>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" className="text-center py-4 text-muted fs-13">
                        {emptyLabel}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          );

          return (
            <div className="d-flex flex-column gap-4 p-3">
              {(stockSectionTab === 'all' || stockSectionTab === 'greige') && (
                <div className="border rounded-3 overflow-hidden bg-white">
                  <div className="px-4 py-2.5 bg-light border-bottom d-flex justify-content-between align-items-center">
                    <span className="fw-bold text-dark fs-13">
                      <i className="ti ti-layers-subtract text-secondary me-2"></i>
                      Grey / Greige Fabric Stock ({greigeGroups.length})
                    </span>
                    <span className="badge bg-secondary-subtle text-dark fw-semibold">
                      {greigeGroups.reduce((s, g) => s + g.totalQty, 0).toFixed(1)}m Total
                    </span>
                  </div>
                  {renderGroupRows(greigeGroups, 'No Grey / Greige fabric in stock.')}
                </div>
              )}

              {(stockSectionTab === 'all' || stockSectionTab === 'finished') && (
                <div className="border rounded-3 overflow-hidden bg-white">
                  <div className="px-4 py-2.5 bg-light border-bottom d-flex justify-content-between align-items-center">
                    <span className="fw-bold text-dark fs-13">
                      <i className="ti ti-palette text-primary me-2"></i>
                      Dyed / Finished Fabric Stock ({finishedGroups.length})
                    </span>
                    <span className="badge bg-primary-subtle text-primary fw-semibold">
                      {finishedGroups.reduce((s, g) => s + g.totalQty, 0).toFixed(1)}m Total
                    </span>
                  </div>
                  {renderGroupRows(finishedGroups, 'No Dyed / Finished fabric in stock.')}
                </div>
              )}
            </div>
          );
        })()}

        {false && (
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0 fs-13">
            <thead className="table-light text-secondary fs-12 text-uppercase fw-bold" style={{ letterSpacing: '0.3px' }}>
              <tr>
                <th className="ps-4 py-3" style={{ minWidth: '180px' }}>FABRIC</th>
                <th className="py-3" style={{ minWidth: '100px' }}>WIDTH</th>
                <th className="py-3" style={{ minWidth: '140px' }}>COLOUR</th>
                <th className="py-3 text-end" style={{ minWidth: '160px' }}>AVAILABLE QUANTITY</th>
                <th className="py-3 text-center" style={{ minWidth: '110px' }}>LOTS</th>
                <th className="pe-4 py-3 text-end" style={{ width: '60px' }}></th>
              </tr>
            </thead>
            <tbody>
              {groupList.length > 0 ? (
                groupList.map((g) => (
                  <tr
                    key={g.key}
                    style={{ cursor: 'pointer' }}
                    onClick={() => handleSelectGroup(g.key)}
                  >
                    {/* Fabric Quality */}
                    <td className="ps-4 py-3">
                      <div className="fw-bold text-dark fs-14">{g.fabricName}</div>
                      {g.fabricId && (
                        <div className="text-muted fs-11">{g.fabricId}</div>
                      )}
                    </td>

                    {/* Width */}
                    <td className="py-3 text-secondary fw-semibold">
                      {g.width}
                    </td>

                    {/* Colour */}
                    <td className="py-3">
                      {g.colorName && g.colorName !== '—' && g.colorName.toLowerCase() !== 'none' ? (
                        <div className="d-flex align-items-center gap-2">
                          {g.colorHex ? (
                            <span
                              className="rounded-circle shadow-sm"
                              style={{
                                width: '14px',
                                height: '14px',
                                backgroundColor: g.colorHex,
                                border: g.colorHex?.toLowerCase() === '#ffffff' || g.colorHex?.toLowerCase() === '#fffff0' ? '1px solid #cbd5e1' : '1px solid rgba(0,0,0,0.1)',
                                display: 'inline-block',
                                flexShrink: 0
                              }}
                            />
                          ) : null}
                          <span className="fw-medium text-dark">{g.colorName}</span>
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>

                    {/* Available Quantity */}
                    <td className="py-3 text-end">
                      <span className="fw-bold text-dark fs-14">
                        {g.totalQty.toFixed(1)}m
                      </span>
                    </td>

                    {/* Lots */}
                    <td className="py-3 text-center">
                      <span className="badge bg-light text-secondary border px-2.5 py-1 fs-11 rounded-pill fw-semibold">
                        {g.lots.length} lot(s)
                      </span>
                    </td>

                    {/* Chevron */}
                    <td className="pe-4 py-3 text-end text-muted">
                      <i className="ti ti-chevron-right fs-16 text-secondary"></i>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="text-center py-5 text-muted">
                    <div className="d-flex flex-column align-items-center justify-content-center">
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center mb-3"
                        style={{ width: '56px', height: '56px', backgroundColor: '#f1f5f9' }}
                      >
                        <i className="ti ti-archive fs-24 text-secondary"></i>
                      </div>
                      <h6 className="fw-bold text-dark mb-1">Nothing in stock yet</h6>
                      <p className="fs-12 text-secondary mb-0" style={{ maxWidth: '340px' }}>
                        Complete a Quality Check (QC) with approved status to see fabric land here automatically.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>
    
      {/* Modal: Open Bale Full Audit Trail (PDF Section 5.3) */}
      {activeAuditBale && (
        <div
          className="modal show d-block"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', zIndex: 1055 }}
          tabIndex="-1"
          onClick={() => setActiveAuditBale(null)}
        >
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header bg-warning bg-opacity-10 py-3 px-4 border-bottom">
                <div className="d-flex align-items-center gap-2">
                  <div className="bg-warning text-dark p-2 rounded-3 fs-16 d-flex align-items-center justify-content-center" style={{ width: '36px', height: '36px' }}>
                    <i className="ti ti-package-import"></i>
                  </div>
                  <div>
                    <h5 className="modal-title fw-bold text-dark fs-16 mb-0">Open Bale Audit Trail: {activeAuditBale.id}</h5>
                    <small className="text-muted fs-12">PDF Section 5.3 &bull; Unutilised Grey Fabric Return</small>
                  </div>
                </div>
                <button type="button" className="btn-close" onClick={() => setActiveAuditBale(null)}></button>
              </div>
              <div className="modal-body p-4">
                <div className="p-3 bg-light rounded-3 mb-3 border">
                  <div className="row g-2 fs-13">
                    <div className="col-6">
                      <span className="text-muted d-block fs-11">Original Purchase Invoice</span>
                      <strong className="text-dark">{activeAuditBale.originalInvoiceRef || 'INV-MS-0091 (M.S. Textiles)'}</strong>
                    </div>
                    <div className="col-6">
                      <span className="text-muted d-block fs-11">Unutilised Meterage</span>
                      <strong className="text-primary fs-15">{Number(activeAuditBale.qty).toFixed(1)} metres</strong>
                    </div>
                  </div>
                </div>

                <h6 className="fw-bold text-secondary text-uppercase fs-11 mb-2.5" style={{ letterSpacing: '0.5px' }}>
                  Lifecycle History &amp; Traceability
                </h6>
                <div className="position-relative ps-3 border-start border-2 border-warning ms-2">
                  {(activeAuditBale.auditTrail || []).map((step, sIdx) => (
                    <div key={sIdx} className="mb-3 position-relative">
                      <div className="position-absolute rounded-circle bg-warning" style={{ width: '10px', height: '10px', left: '-20px', top: '4px' }}></div>
                      <div className="fs-12 fw-bold text-dark">{step.date}</div>
                      <div className="fs-13 text-secondary">{step.action}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="modal-footer bg-light px-4 py-2.5 border-top">
                <button type="button" className="btn btn-secondary btn-sm px-3 rounded-2" onClick={() => setActiveAuditBale(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

</div>
  );
}
