import React, { useState } from 'react';

/**
 * ProcessPOList - List view for Process Purchase Orders
 * Theme-aligned KPI cards with high-contrast text (Zero invisible white text)
 * Screen-fitted responsive table with ZERO horizontal overflow (No left-right scroll)
 * Fully clickable table rows to view/edit record directly
 */
export default function ProcessPOList({ pos = [], onNewPO, onViewPO, onPrintPO, onIssuePO, onDeletePO, onCreateChallanFromPO, challans = [] }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [vendorFilter, setVendorFilter] = useState('ALL');

  const isPoLocked = (po) => {
    if (po.status === 'Completed') return true;
    if (po.status === 'Partially Dispatched' || po.status === 'Draft') return false;
    if (getPendingItemsSummary(po).length > 0) return false;
    if (po.is_locked || po.status === 'Sent to Vendor') return true;
    return false;
  };

  const getOrderRemainingMeters = (po) => {
    if (!po?.linked_sales_order_id) return 0;
    try {
      const orders = JSON.parse(localStorage.getItem('erp_sales_orders_v1') || '[]');
      const ord = orders.find(o => o.id === po.linked_sales_order_id);
      if (!ord) return 0;

      const poProc = String(po.process_type || po.process_name || po.items?.[0]?.process || po.items?.[0]?.process_type || '').toLowerCase().trim();
      const poItems = Array.isArray(po.items) ? po.items : [];
      const hasSpecificProc = poProc && poProc !== 'all processes' && poProc !== 'job work';

      // If PO items already carry exact required_meters from the Order Requirement table, sum them (deduped by order_item_id)
      let totalReq = 0;
      const seenReqIds = new Set();
      poItems.forEach((it, idx) => {
        const rm = parseFloat(it?.required_meters) || 0;
        if (rm > 0) {
          const key = it.order_item_id || `row_${idx}`;
          if (!seenReqIds.has(key)) {
            seenReqIds.add(key);
            totalReq += rm;
          }
        }
      });

      const getArticleFabricProcess = (artName, fabQuality) => {
        const art = (ord.articles || []).find(a => String(a.name || '').toLowerCase().trim() === String(artName || '').toLowerCase().trim());
        if (!art || !Array.isArray(art.fabrics)) return '';
        const fab = art.fabrics.find(f => String(f.fabricQuality || f.fabricName || '').toLowerCase().trim() === String(fabQuality || '').toLowerCase().trim()) || art.fabrics[0];
        return String(fab?.process || '').toLowerCase().trim();
      };

      const consRows = Array.isArray(ord.fabricConsumptions) ? ord.fabricConsumptions : [];
      if (totalReq <= 0) consRows.forEach(fc => {
        const fcProc = String(fc.process || getArticleFabricProcess(fc.articleName, fc.fabricQuality) || '').toLowerCase().trim();
        if (hasSpecificProc && fcProc && fcProc !== poProc) return;

        // If PO has specific line items and no distinct process filter matched, match by item attributes
        if (!hasSpecificProc && poItems.length > 0) {
          const fcFab = String(fc.fabricQuality || '').toLowerCase().trim();
          const fcCol = String(fc.colorName || '').toLowerCase().trim();
          const fcArt = String(fc.articleName || '').toLowerCase().trim();
          const matchesItem = poItems.some(it => {
            const itFab = String(it.fabric_name || it.fabric || '').toLowerCase().trim();
            const itCol = String(it.color_name || it.color || '').toLowerCase().trim();
            const itArt = String(it.article_name || it.article || '').toLowerCase().trim();
            return (!itFab || itFab === fcFab) && (!itCol || itCol === fcCol) && (!itArt || itArt === fcArt);
          });
          if (!matchesItem) return;
        }

        const pcs = parseInt(fc.pcs || fc.quantity_pieces || 0, 10) || 0;
        const dyed = parseFloat(fc.dyedRate || fc.dyedPerPiece || 0) || 0;
        const shrink = parseFloat(fc.shrinkPct || fc.shrinkage || 0) || 0;
        const isDyedSrc = String(fc.source || '').toLowerCase().includes('dyed');
        const greige = parseFloat(fc.greigeRate || 0) || (isDyedSrc ? dyed : dyed * (1 + shrink / 100));
        totalReq += (greige > 0 ? greige : dyed) * pcs;
      });
      if (totalReq <= 0 && !hasSpecificProc) {
        totalReq = parseFloat(ord.totalFabricGreige || ord.totalFabricDyed || 0) || 0;
      }
      if (totalReq <= 0) return 0;

      const totalOrd = (pos || [])
        .filter(p => {
          if (p.linked_sales_order_id !== ord.id || p.status === 'Cancelled') return false;
          if (!hasSpecificProc) return p.id === po.id || poItems.length === 0;
          const pProc = String(p.process_type || p.process_name || p.items?.[0]?.process || p.items?.[0]?.process_type || '').toLowerCase().trim();
          return !pProc || pProc === poProc;
        })
        .reduce((s, p) => s + (parseFloat(p.total_meters) || 0), 0);

      return Math.max(0, Number((totalReq - totalOrd).toFixed(1)));
    } catch (e) {
      return 0;
    }
  };

  const getPendingItemsSummary = (po) => {
    const items = po.items || [];
    if (items.length === 0) return [];
    const linkedChallans = (challans || []).filter(c => c.linked_pos && (
      c.linked_pos.includes(po.id) || c.linked_pos.includes(po.po_number) || c.linked_pos.includes(`PPO-${po.po_number}`)
    ));
    const pending = [];
    items.forEach((it) => {
      const req = parseFloat(it.quantity_meters) || 0;
      let sent = parseFloat(it.dispatched_meters) || 0;
      if (sent === 0 && linkedChallans.length > 0) {
        linkedChallans.forEach((c) => {
          (c.items || []).forEach((ci) => {
            const sameFab = String(ci.fabric_name || '').toLowerCase() === String(it.fabric_name || '').toLowerCase();
            const sameCol = !ci.color_name || !it.color_name || String(ci.color_name).toLowerCase() === String(it.color_name).toLowerCase();
            const sameWidth = !ci.width || !it.width || String(ci.width).replace(/"/g, '') === String(it.width).replace(/"/g, '');
            if (sameFab && sameCol && sameWidth) {
              sent += parseFloat(ci.dispatched_meters || ci.meters || ci.quantity_meters) || 0;
            }
          });
        });
      }
      const rem = Math.max(0, Number((req - sent).toFixed(1)));
      if (rem > 0.5 && (po.status === 'Partially Dispatched' || linkedChallans.length > 0)) {
        const w = it.width ? `${String(it.width).replace(/"/g, '')}"` : '';
        pending.push(`${it.fabric_name || 'Fabric'} ${w} (${rem}m)`.trim());
      }
    });
    return pending;
  };

  const filtered = pos.filter((po) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      (po.po_number && po.po_number.toLowerCase().includes(term)) ||
      (po.vendor_name && po.vendor_name.toLowerCase().includes(term)) ||
      (po.customer_brand_name && po.customer_brand_name.toLowerCase().includes(term)) ||
      (Array.isArray(po.style_names) && po.style_names.some(s => s.toLowerCase().includes(term)));

    const matchesStatus = statusFilter === 'ALL' || po.status === statusFilter;
    const matchesVendor = vendorFilter === 'ALL' || po.vendor_name.includes(vendorFilter);

    return matchesSearch && matchesStatus && matchesVendor;
  });

  return (
    <div>

      {/* ========================================================================= */}
      {/* 2. MAIN TABLE CARD (FITTED TO SCREEN - ZERO HORIZONTAL SCROLL - CLICKABLE) */}
      {/* ========================================================================= */}
      <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
        {/* Controls Bar */}
        <div className="card-header bg-white py-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div className="d-flex align-items-center gap-2 flex-grow-1" style={{ maxWidth: '600px' }}>
            <div className="input-group input-group-sm">
              <span className="input-group-text bg-light border-end-0 text-muted">
                <i className="ti ti-search fs-14"></i>
              </span>
              <input
                type="text"
                className="form-control border-start-0 fs-13"
                placeholder="Search PO number, style name, vendor..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <select
              className="form-select form-select-sm fs-13"
              style={{ width: '160px', borderColor: '#cbd5e1' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Issued">Issued (Ready for Challan)</option>
              <option value="Sent to Vendor">Sent to Vendor</option>
              <option value="Partially Dispatched">Partially Dispatched</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm px-3 shadow-xs d-flex align-items-center gap-1.5 rounded-2"
            style={{ background: '#4f46e5', borderColor: '#4f46e5' }}
            onClick={onNewPO}
          >
            <i className="ti ti-plus fs-14"></i>
            <span className="fw-semibold">New Process PO</span>
          </button>
        </div>

        {/* Table fitting 100% width with compact columns */}
        <div className="table-responsive p-0">
          <style>{`
            .process-po-table th, .process-po-table td {
              padding: 8px 6px !important;
              vertical-align: middle;
            }
          `}</style>
          <table className="table table-sm table-hover align-middle mb-0 w-100 process-po-table" style={{ fontSize: '12px' }}>
            <thead className="table-light">
              <tr className="text-secondary fw-semibold" style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>
                <th>PO &amp; Date</th>
                <th>Vendor</th>
                <th>Style(s)</th>
                <th className="text-center">Order Link</th>
                <th className="text-end">Quantity</th>
                <th className="text-end">Amount (₹)</th>
                <th className="text-center">Status</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-5 text-muted">
                    <i className="ti ti-inbox fs-32 d-block mb-2 text-muted opacity-50"></i>
                    <span>No Process Purchase Orders found matching criteria.</span>
                  </td>
                </tr>
              ) : (
                filtered.map((po) => {
                  let badgeClass = 'bg-secondary text-white';
                  if (po.status === 'Sent to Vendor') badgeClass = 'bg-primary-subtle text-primary border border-primary-subtle';
                  if (po.status === 'Partially Dispatched') badgeClass = 'bg-warning-subtle text-warning border border-warning-subtle';
                  if (po.status === 'Completed') badgeClass = 'bg-success-subtle text-success border border-success-subtle';
                  if (po.status === 'Issued' || po.status === 'Open' || po.status === 'Approved') badgeClass = 'bg-success-subtle text-success border border-success-subtle';
                  if (po.status === 'Draft') badgeClass = 'bg-light text-secondary border';

                  return (
                    <tr
                      key={po.id}
                      onClick={() => onViewPO(po)}
                      style={{ cursor: 'pointer' }}
                      className="transition-all"
                      title="Click row to open and view/edit details"
                    >
                      {/* PO Number & Date Combined (Saves width, prevents horizontal scroll) */}
                      <td>
                        <div className="d-flex align-items-center gap-1.5 flex-wrap">
                          <span className="badge bg-primary-subtle text-primary border border-primary-subtle font-monospace fw-bold fs-12">
                            #{po.po_number || po.id}
                          </span>
                          {(() => {
                            const itemProcs = [...new Set((po.items || []).map((it) => it.process || it.process_type).filter(Boolean))];
                            const displayProcs = itemProcs.length > 0
                              ? itemProcs
                              : (po.process_type && po.process_type !== 'Job Work' ? [po.process_type] : []);
                            return displayProcs.map((proc) => (
                              <span key={proc} className="badge bg-info-subtle text-info border border-info-subtle fs-10 fw-medium">
                                {proc}
                              </span>
                            ));
                          })()}
                        </div>
                        <div className="text-muted fs-11 mt-1 d-flex align-items-center gap-1">
                          <i className="ti ti-calendar fs-12"></i>
                          <span>{po.date}</span>
                        </div>
                      </td>

                      {/* Vendor */}
                      <td style={{ maxWidth: '135px' }}>
                        <div className="fw-semibold text-dark fs-12 text-truncate" title={po.vendor_name}>{po.vendor_name}</div>
                        <small className="text-muted fs-10 d-block text-truncate" title={po.customer_brand_name || 'Raindrop Signature'}>
                          {po.customer_brand_name || 'Raindrop Signature'}
                        </small>
                      </td>

                      {/* Styles Bundled */}
                      <td style={{ maxWidth: '125px' }}>
                        <div className="fw-medium text-dark fs-12 text-truncate" title={po.style_names?.[0] || '—'}>
                          {po.style_names?.[0] || '—'}
                        </div>
                        {po.style_names && po.style_names.length > 1 && (
                          <span className="badge bg-light text-secondary border fs-10 mt-0.5">
                            +{po.style_names.length - 1} more
                          </span>
                        )}
                      </td>

                      {/* Order Link */}
                      <td className="text-center">
                        {po.linked_sales_order_id ? (
                          <span className="badge bg-indigo-subtle text-primary border border-indigo-200 fs-11 font-monospace">
                            {po.linked_sales_order_id}
                          </span>
                        ) : (
                          <span className="badge bg-light text-muted border fs-11">
                            Stock PO
                          </span>
                        )}
                      </td>

                      {/* Quantity: Metres & Pieces */}
                      <td className="text-end" style={{ whiteSpace: 'nowrap' }}>
                        <span className="fw-bold text-dark fs-12">
                          {Number(po.total_meters || 0).toFixed(1)} m
                        </span>
                        <div className="text-muted fs-10">{po.total_pieces || 0} pcs</div>
                        {(() => {
                          const ordRem = getOrderRemainingMeters(po);
                          if (ordRem <= 0.5) return null;
                          return (
                            <div className="mt-0.5">
                              <span
                                className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-semibold"
                                style={{ fontSize: '9.5px', padding: '2px 5px' }}
                              >
                                Pending: {ordRem.toFixed(1)} m
                              </span>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Total Amount */}
                      <td className="text-end fw-bold text-dark fs-12" style={{ whiteSpace: 'nowrap' }}>
                        ₹{Number(po.total_estimated_cost || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>

                      {/* Status */}
                      <td className="text-center">
                        {(() => {
                          const pendingDetails = getPendingItemsSummary(po);
                          const locked = isPoLocked(po);
                          const displayStatus = !locked && pendingDetails.length > 0 && po.status === 'Sent to Vendor'
                            ? 'Partially Dispatched'
                            : po.status;
                          return (
                            <>
                              {locked ? (
                                <span className="badge rounded-pill fs-11 fw-semibold bg-secondary-subtle text-secondary border border-secondary-subtle d-inline-flex align-items-center gap-1">
                                  <i className="ti ti-lock fs-11"></i> Locked ({displayStatus})
                                </span>
                              ) : (
                                <span className={`badge rounded-pill fs-11 fw-semibold ${pendingDetails.length > 0 ? 'bg-warning-subtle text-warning border border-warning-subtle' : badgeClass}`}>
                                  {displayStatus}
                                </span>
                              )}
                              {pendingDetails.length > 0 && (
                                <div className="mt-1 text-warning-emphasis bg-warning-subtle border border-warning-subtle rounded-2 px-2 py-0.5 fs-10 fw-semibold">
                                  Pending: {pendingDetails.join(', ')}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </td>

                      {/* Actions with stopPropagation */}
                      <td className="text-end" style={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <div className="d-flex align-items-center justify-content-end gap-1">
                          {/* Show + Challan whenever PO is not Completed/Draft and either unlocked or has pending items */}
                          {po.status !== 'Draft' && po.status !== 'Completed' && (!isPoLocked(po) || getPendingItemsSummary(po).length > 0) && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm px-2 py-0.5 rounded-2 d-flex align-items-center gap-1 shadow-xs"
                              style={{
                                background: '#4f46e5',
                                borderColor: '#4f46e5',
                                fontSize: '11px',
                                height: '26px',
                                whiteSpace: 'nowrap'
                              }}
                              title="Dispatch fabric to vendor via Process Challan"
                              onClick={() => onCreateChallanFromPO && onCreateChallanFromPO(po)}
                            >
                              <i className="ti ti-truck-delivery fs-12"></i>
                              <span className="fw-semibold">+ Challan</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm p-1 rounded-2"
                            style={{ width: '26px', height: '26px' }}
                            title="Print Paper Format"
                            onClick={() => onPrintPO(po)}
                          >
                            <i className="ti ti-printer fs-13"></i>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm p-1 rounded-2"
                            style={{ width: '26px', height: '26px' }}
                            title={isPoLocked(po) ? "View Locked PO" : (po.status === 'Draft' ? "Edit Draft PO" : "View / Edit PO")}
                            onClick={() => onViewPO(po)}
                          >
                            <i className={`ti ${isPoLocked(po) ? 'ti-lock-access' : (po.status === 'Draft' ? 'ti-pencil' : 'ti-eye')} fs-13`}></i>
                          </button>
                          {onDeletePO && (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm p-1 rounded-2"
                              style={{ width: '26px', height: '26px' }}
                              title="Delete PO"
                              onClick={() => onDeletePO(po)}
                            >
                              <i className="ti ti-trash fs-13"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer */}
        <div className="card-footer bg-white border-top py-2.5 px-4 d-flex justify-content-between align-items-center text-muted fs-12">
          <span>
            Showing <strong>{filtered.length}</strong> of <strong>{pos.length}</strong> records
          </span>
          <span className="d-flex align-items-center gap-1">
            <i className="ti ti-pointer text-primary"></i> Click any row to view &amp; edit full PO details
          </span>
        </div>
      </div>
    </div>
  );
}
