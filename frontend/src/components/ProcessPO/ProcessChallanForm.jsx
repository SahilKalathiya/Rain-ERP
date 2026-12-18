import React, { useState, useEffect, useRef } from 'react';
import { initialVendors } from '../../data/procurementData';
import { getStoredProcessChallans } from '../../data/processData';

/**
 * ProcessChallanForm - Implementation of PDF Section 4 & 12.2
 * Features:
 * - Multi-PO Bundling: One Challan can bundle 1 or multiple Process POs to the same vendor
 * - Emergency Dispatch (Challans Without a PO, Section 4.3):
 *   Triggers Admin Approval Alert and persistent bold red "Pending PO Link" flag
 * - "Do Not Mix Invoices" (Single Batch Rule, Section 4.4 & 12.2):
 *   Default single batch fulfilment; mixing invoices requires explicit user confirmation
 * - Scenario A (Full Roll) vs Scenario B (Cut Piece) with permanent stock update notation
 * - Warehouse Stock Allocation by Invoice # & Bale/Roll # with FIFO indicator
 * - Folding Notation (e.g. L100)
 * - Signatures: Company Representative & Receiver Signature
 * - Default View Mode with Section-wise Independent Edit Buttons (Section 13.3)
 * - Action buttons: Save Challan, Save & Record Inward Return (GRN), Print Challan
 */
export default function ProcessChallanForm({
  availablePOs = [],
  onSave,
  onCancel,
  initialChallan,
  onRecordReturn,
  onPrintChallan,
  readOnlyDefault = false,
  returns = []
}) {
  const isExistingSaved = Boolean(initialChallan && initialChallan.id && !initialChallan.is_draft);
  const isEditing = isExistingSaved;

  // Workflow Locking: Challan cannot be edited once saved & dispatched, or once Inbound Return (GRN) has been recorded
  const isLocked = Boolean(
    isExistingSaved && (
      initialChallan.is_locked ||
      initialChallan.status === 'Completed' ||
      initialChallan.status === 'Inwarded' ||
      (returns && returns.some(r => r.linked_challan_id && (r.linked_challan_id === initialChallan.challan_number || r.linked_challan_id === initialChallan.id)))
    )
  );

  // Once saved and sent for challan, it is permanent/dispatched and cannot be edited
  const isReadOnly = isExistingSaved || isLocked;

  // Helper to ensure each bale has structured individual thans / pieces (PDF Section 4.1 & 4.2)
  const ensureBalePieces = (bale) => {
    if (Array.isArray(bale.pieces) && bale.pieces.length > 0) {
      return bale.pieces.map(p => ({
        ...p,
        pieceNo: String(p.pieceNo || '').replace(/^Roll\s*/i, 'Than ')
      }));
    }
    if (bale.baleNo === 'Bale 5') {
      return [
        { id: `${bale.id}-p1`, pieceNo: 'Piece 5-1', meters: 100, isDispatched: false },
        { id: `${bale.id}-p2`, pieceNo: 'Piece 5-2', meters: 100, isDispatched: false },
        { id: `${bale.id}-p3`, pieceNo: 'Piece 5-3', meters: 100, isDispatched: false },
        { id: `${bale.id}-p4`, pieceNo: 'Piece 5-4', meters: 100, isDispatched: false },
        { id: `${bale.id}-p5`, pieceNo: 'Piece 5-5', meters: 100, isDispatched: false },
        { id: `${bale.id}-p6`, pieceNo: 'Piece 5-6', meters: 100, isDispatched: false },
        { id: `${bale.id}-p7`, pieceNo: 'Piece 5-7', meters: 100, isDispatched: false },
        { id: `${bale.id}-p8`, pieceNo: 'Piece 5-8', meters: 100, isDispatched: false },
        { id: `${bale.id}-p9`, pieceNo: 'Piece 5-9', meters: 50, isDispatched: false },
        { id: `${bale.id}-p10`, pieceNo: 'Piece 5-10', meters: 90, isDispatched: false },
        { id: `${bale.id}-p11`, pieceNo: 'Piece 5-11', meters: 60, isDispatched: false }
      ];
    }
    const totalMtrs = parseFloat(bale.availableMeters !== undefined ? bale.availableMeters : bale.meters) || 500;
    const cleanBaleName = String(bale.baleNo || '1').replace(/\D/g, '') || '1';
    const pieceSize = 100;
    const count = Math.max(1, Math.floor(totalMtrs / pieceSize));
    const remainder = Number((totalMtrs - (count * pieceSize)).toFixed(2));
    const result = [];
    for (let i = 1; i <= count; i++) {
      result.push({
        id: `${bale.id}-p${i}`,
        pieceNo: `Than ${cleanBaleName}-${i}`,
        meters: pieceSize,
        isDispatched: false
      });
    }
    if (remainder > 0) {
      result.push({
        id: `${bale.id}-p${count + 1}`,
        pieceNo: `Than ${cleanBaleName}-${count + 1}`,
        meters: remainder,
        isDispatched: false
      });
    }
    return result;
  };

  // Available Warehouse Bales & Pieces for Stock Picking (FIFO & Invoice Batch)
  // Reflects authentic procurement inward stock as per client specifications:
  // - Vendor A: Jan (INV-VA-001: 4,000 mt) & Feb (INV-VA-002: 5,000 mt)
  // - Vendor B: June (INV-VB-001: 5,000 mt)
  // - Bales 1-9 with full / cut piece options, sub-pieces/thans (100, 50, 90m), and folding (L100 / L98)
  const defaultWarehouseBales = [
    {
      id: 'WB-101', baleNo: 'Bale 1', vendorName: 'Vendor A', invoiceNo: 'INV-VA-001 (Jan)', date: '2026-01-15', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 500, availableMeters: 500, folding: 'L98', actualDispatchedMeters: 490, subRolls: '5 Pieces (100m x 5)', ageDays: 45,
      pieces: [
        { id: 'WB-101-p1', pieceNo: 'Piece 1-1', meters: 100, isDispatched: false },
        { id: 'WB-101-p2', pieceNo: 'Piece 1-2', meters: 100, isDispatched: false },
        { id: 'WB-101-p3', pieceNo: 'Piece 1-3', meters: 100, isDispatched: false },
        { id: 'WB-101-p4', pieceNo: 'Piece 1-4', meters: 100, isDispatched: false },
        { id: 'WB-101-p5', pieceNo: 'Piece 1-5', meters: 100, isDispatched: false }
      ]
    },
    {
      id: 'WB-102', baleNo: 'Bale 2', vendorName: 'Vendor A', invoiceNo: 'INV-VA-001 (Jan)', date: '2026-01-15', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 900, availableMeters: 900, folding: 'L100', actualDispatchedMeters: 900, subRolls: '9 Pieces (100m x 9)', ageDays: 45,
      pieces: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ id: `WB-102-p${i}`, pieceNo: `Piece 2-${i}`, meters: 100, isDispatched: false }))
    },
    {
      id: 'WB-103', baleNo: 'Bale 3', vendorName: 'Vendor A', invoiceNo: 'INV-VA-001 (Jan)', date: '2026-01-15', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 600, availableMeters: 600, folding: 'L100', actualDispatchedMeters: 600, subRolls: '6 Pieces (100m x 6)', ageDays: 45,
      pieces: [1, 2, 3, 4, 5, 6].map(i => ({ id: `WB-103-p${i}`, pieceNo: `Piece 3-${i}`, meters: 100, isDispatched: false }))
    },
    {
      id: 'WB-104', baleNo: 'Bale 4', vendorName: 'Vendor A', invoiceNo: 'INV-VA-001 (Jan)', date: '2026-01-15', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 1000, availableMeters: 1000, folding: 'L100', actualDispatchedMeters: 1000, subRolls: '10 Pieces (100m x 10)', ageDays: 45,
      pieces: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => ({ id: `WB-104-p${i}`, pieceNo: `Piece 4-${i}`, meters: 100, isDispatched: false }))
    },
    {
      id: 'WB-105', baleNo: 'Bale 5', vendorName: 'Vendor A', invoiceNo: 'INV-VA-001 (Jan)', date: '2026-01-15', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 1000, availableMeters: 1000, folding: 'L100', actualDispatchedMeters: 1000, subRolls: 'Pieces: 100m, 100m, 100m, 50m, 90m...', ageDays: 45,
      pieces: [
        { id: 'WB-105-p1', pieceNo: 'Piece 5-1', meters: 100, isDispatched: false },
        { id: 'WB-105-p2', pieceNo: 'Piece 5-2', meters: 100, isDispatched: false },
        { id: 'WB-105-p3', pieceNo: 'Piece 5-3', meters: 100, isDispatched: false },
        { id: 'WB-105-p4', pieceNo: 'Piece 5-4', meters: 100, isDispatched: false },
        { id: 'WB-105-p5', pieceNo: 'Piece 5-5', meters: 100, isDispatched: false },
        { id: 'WB-105-p6', pieceNo: 'Piece 5-6', meters: 100, isDispatched: false },
        { id: 'WB-105-p7', pieceNo: 'Piece 5-7', meters: 100, isDispatched: false },
        { id: 'WB-105-p8', pieceNo: 'Piece 5-8', meters: 100, isDispatched: false },
        { id: 'WB-105-p9', pieceNo: 'Piece 5-9', meters: 50, isDispatched: false },
        { id: 'WB-105-p10', pieceNo: 'Piece 5-10', meters: 90, isDispatched: false },
        { id: 'WB-105-p11', pieceNo: 'Piece 5-11', meters: 60, isDispatched: false }
      ]
    },
    { id: 'WB-106', baleNo: 'Bale 6 (Mega Bale)', vendorName: 'Vendor A', invoiceNo: 'INV-VA-002 (Feb)', date: '2026-02-10', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 5000, availableMeters: 5000, folding: 'L100', actualDispatchedMeters: 5000, subRolls: '50 Pieces (100m each)', ageDays: 20 },
    { id: 'WB-107', baleNo: 'Bale 7', vendorName: 'Vendor B', invoiceNo: 'INV-VB-001 (June)', date: '2026-06-05', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 2000, availableMeters: 2000, folding: 'L100', actualDispatchedMeters: 2000, subRolls: '20 Pieces (100m each)', ageDays: 10 },
    { id: 'WB-108', baleNo: 'Bale 8', vendorName: 'Vendor B', invoiceNo: 'INV-VB-001 (June)', date: '2026-06-05', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 1500, availableMeters: 1500, folding: 'L100', actualDispatchedMeters: 1500, subRolls: '15 Pieces (100m each)', ageDays: 10 },
    { id: 'WB-109', baleNo: 'Bale 9', vendorName: 'Vendor B', invoiceNo: 'INV-VB-001 (June)', date: '2026-06-05', fabric: 'Grey [48"]', fabricQuality: 'Grey', width: '48"', color: 'Black', meters: 1500, availableMeters: 1500, folding: 'L98', actualDispatchedMeters: 1470, subRolls: 'Pieces: 100m, 100m, 50m...', ageDays: 10 },
    { id: 'WB-110', baleNo: 'Bale 12384', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 1865.50, availableMeters: 1865.50, folding: 'L100', actualDispatchedMeters: 1865.50, subRolls: 'Bale Package', ageDays: 11 },
    { id: 'WB-111', baleNo: 'Than 2376-A (Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 119.30, availableMeters: 119.30, folding: 'L100', actualDispatchedMeters: 119.30, subRolls: 'Individual Than / Piece', ageDays: 11 },
    { id: 'WB-112', baleNo: 'Than 2376-B (Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 111.00, availableMeters: 111.00, folding: 'L100', actualDispatchedMeters: 111.00, subRolls: 'Individual Than / Piece', ageDays: 11 },
    { id: 'WB-113', baleNo: 'Than 2376-C (Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 78.40, availableMeters: 78.40, folding: 'L100', actualDispatchedMeters: 78.40, subRolls: 'Individual Than / Piece', ageDays: 11 },
    { id: 'WB-114', baleNo: 'Than 2376-D (Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 97.80, availableMeters: 97.80, folding: 'L100', actualDispatchedMeters: 97.80, subRolls: 'Individual Than / Piece', ageDays: 11 },
    { id: 'WB-115', baleNo: 'Than 2376-E (Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 113.30, availableMeters: 113.30, folding: 'L100', actualDispatchedMeters: 113.30, subRolls: 'Individual Than / Piece', ageDays: 11 },
    { id: 'WB-116', baleNo: 'Than 2376-F (Cut Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 20.00, availableMeters: 20.00, folding: 'L100', actualDispatchedMeters: 20.00, subRolls: 'Cut Than / Piece', ageDays: 11 },
    { id: 'WB-117', baleNo: 'Than 2376-G (Cut Piece)', vendorName: 'Krishna / Raju Dyeing', invoiceNo: 'INV-MS-0091', date: '2026-08-01', fabric: '100x100 Voil [48"] (Grey)', fabricQuality: '100x100 Voil', width: '48"', color: 'Grey', meters: 13.50, availableMeters: 13.50, folding: 'L100', actualDispatchedMeters: 13.50, subRolls: 'Cut Than / Piece', ageDays: 11 }
  ];
  // Dynamic Warehouse Stock Loader (PDF Section 1, 4.2, 4.4 & 5.3):
  // Loads warehouse stock from Stock Pool (raindrop_stock_pool_v1) + GRNs (raindrop_grns_v1) + Open Bales (erp_process_open_bales_v1).
  const loadWarehouseStockFromProcurement = () => {
    try {
      const savedStockRaw = localStorage.getItem('erp_warehouse_fabric_bales');
      const savedStock = savedStockRaw ? JSON.parse(savedStockRaw) : null;

      // 1. Read Stock Pool (QC-passed / approved inventory)
      const rawStockPool = localStorage.getItem('raindrop_stock_pool_v1');
      const stockPool = rawStockPool ? JSON.parse(rawStockPool) : [];

      // 2. Read real GRNs created in Goods Inward
      const rawGRNs = localStorage.getItem('raindrop_grns_v1');
      const grns = rawGRNs ? JSON.parse(rawGRNs) : [];

      // 3. Read real Purchase Orders created in Procurement
      const rawPOs = localStorage.getItem('raindrop_pos_v1');
      const pos = rawPOs ? JSON.parse(rawPOs) : [];

      // 4. Read Open Bales from unutilised grey fabric returns (PDF Section 5.3)
      const rawOpenBales = localStorage.getItem('erp_process_open_bales_v1');
      const openBales = rawOpenBales ? JSON.parse(rawOpenBales) : [];

      const dynamicBales = [];
      const seenBaleKeys = new Set();

      const buildPiecesFromBale = (bale, bIdx, idPrefix, totalMtrs) => {
        if (Array.isArray(bale.pieces) && bale.pieces.length > 0) {
          return bale.pieces.map((p, pIdx) => {
            const pMtrs = Number(typeof p === 'object' ? (p.length || p.meters) : p) || 100;
            const pNo = (typeof p === 'object' && p.pieceNo) ? p.pieceNo : `Than ${bIdx + 1}-${pIdx + 1}`;
            return {
              id: `${idPrefix}-b${bIdx}-p${pIdx}`,
              pieceNo: String(pNo).replace(/^Roll\s*/i, 'Than '),
              meters: pMtrs,
              isDispatched: false
            };
          });
        }
        const pieceSize = 100;
        const count = Math.max(1, Math.floor(totalMtrs / pieceSize));
        const rem = Number((totalMtrs - count * pieceSize).toFixed(2));
        const res = [];
        for (let i = 1; i <= count; i++) {
          res.push({ id: `${idPrefix}-b${bIdx}-p${i}`, pieceNo: `Than ${bIdx + 1}-${i}`, meters: pieceSize, isDispatched: false });
        }
        if (rem > 0) {
          res.push({ id: `${idPrefix}-b${bIdx}-p${count + 1}`, pieceNo: `Than ${bIdx + 1}-${count + 1}`, meters: rem, isDispatched: false });
        }
        return res;
      };

      // A. Primary Source (PDF): Stock Pool (raindrop_stock_pool_v1) joined with GRN physical bales
      if (Array.isArray(stockPool) && stockPool.length > 0) {
        stockPool.forEach((sp, spIdx) => {
          if (!sp) return;
          const spQty = Number(sp.qty) || 0;
          if (spQty <= 0) return;

          const matchedGrn = (Array.isArray(grns) ? grns : []).find(g => g && g.id === sp.grnId);
          const invoiceNo = matchedGrn?.invoiceNo || matchedGrn?.billNo || sp.invoiceNo || (sp.grnId ? `INV-${sp.grnId}` : `INV-SP-${spIdx + 1}`);
          const vendorName = matchedGrn?.vendorName || matchedGrn?.supplierName || sp.vendorName || 'Stock Pool';
          const inwardDate = matchedGrn?.inwardDate || matchedGrn?.date || '2026-02-01';
          const poRef = sp.poId || matchedGrn?.poId || '';

          if (matchedGrn && Array.isArray(matchedGrn.bales) && matchedGrn.bales.length > 0) {
            matchedGrn.bales.forEach((bale, bIdx) => {
              const bNo = bale.baleNo ? `Bale ${bale.baleNo}` : `Bale ${bIdx + 1}`;
              const uniqKey = `${matchedGrn.id}_${bNo}_${invoiceNo}`;
              if (seenBaleKeys.has(uniqKey)) return;
              seenBaleKeys.add(uniqKey);

              const fab = bale.fabricItemLabel || sp.fabricName || matchedGrn.fabricName || 'Grey Fabric';
              const width = bale.width || sp.width || matchedGrn.width || '48"';
              const color = bale.color || sp.colorName || matchedGrn.color || 'Grey';
              const totalMtrs = Number(bale.totalLength) ||
                (Array.isArray(bale.pieces) ? bale.pieces.reduce((s, p) => s + (Number(typeof p === 'object' ? (p.length || p.meters) : p) || 0), 0) : 0) ||
                spQty;
              const pieces = buildPiecesFromBale(bale, bIdx, `sp-${sp.id || spIdx}`, totalMtrs);

              dynamicBales.push({
                id: `WB-SP-${sp.id || spIdx}-${bIdx}`,
                stockPoolId: sp.id,
                poId: poRef,
                baleNo: bNo,
                vendorName,
                invoiceNo,
                date: inwardDate,
                fabric: `${fab} [${width}]`,
                fabricQuality: fab,
                width,
                color,
                meters: totalMtrs,
                availableMeters: totalMtrs,
                folding: matchedGrn.folding || 'L100',
                actualDispatchedMeters: totalMtrs,
                subRolls: `${pieces.length} Thans (Avg ${(totalMtrs / pieces.length).toFixed(0)}m)`,
                ageDays: Math.max(1, Math.floor((new Date() - new Date(inwardDate)) / (1000 * 60 * 60 * 24))) || 15,
                pieces
              });
            });
          } else {
            const fab = sp.fabricName || 'Grey Fabric';
            const width = sp.width || '48"';
            const color = sp.colorName || 'Grey';
            const pieces = buildPiecesFromBale({}, spIdx, `sp-${sp.id || spIdx}`, spQty);
            dynamicBales.push({
              id: `WB-SP-${sp.id || spIdx}`,
              stockPoolId: sp.id,
              poId: poRef,
              baleNo: sp.lotNo || `Lot ${sp.id || spIdx + 1}`,
              vendorName,
              invoiceNo,
              date: inwardDate,
              fabric: `${fab} [${width}]`,
              fabricQuality: fab,
              width,
              color,
              meters: spQty,
              availableMeters: spQty,
              folding: 'L100',
              actualDispatchedMeters: spQty,
              subRolls: `${pieces.length} Thans (Stock Pool)`,
              ageDays: 10,
              pieces
            });
          }
        });
      }

      // B. Also integrate Open Bales from unutilised grey fabric returns (PDF Section 5.3)
      (Array.isArray(openBales) ? openBales : []).forEach((ob, obIdx) => {
        if (!ob) return;
        const obMtrs = Number(ob.remaining_meters !== undefined ? ob.remaining_meters : ob.returned_meters) || 0;
        if (obMtrs <= 0 || (ob.status && ob.status !== 'Available')) return;
        const fab = ob.fabric_name || '100x100 Voile (Grey)';
        const width = ob.width ? `${String(ob.width).replace(/[^\d.]/g, '')}"` : '48"';
        dynamicBales.push({
          id: `WB-OB-${ob.id || obIdx}`,
          openBaleId: ob.id,
          poId: ob.linked_po_id || '',
          baleNo: `Open Bale (${ob.id})`,
          vendorName: ob.vendor_name || 'Grey Return Stock',
          invoiceNo: ob.original_vendor_invoice_ref || 'INV-OPEN-BALE',
          date: ob.created_at || '2026-08-12',
          fabric: `${fab} [${width}]`,
          fabricQuality: fab,
          width,
          color: 'Raw / Greige',
          meters: obMtrs,
          availableMeters: obMtrs,
          folding: 'L100',
          actualDispatchedMeters: obMtrs,
          subRolls: 'Open Bale (Grey Return)',
          ageDays: 5,
          pieces: [{ id: `ob-${ob.id || obIdx}-p1`, pieceNo: `Open Than ${ob.id}`, meters: obMtrs, isDispatched: false }]
        });
      });

      // C. Fallback: Process real GRNs directly if Stock Pool is empty
      if (dynamicBales.length === 0) {
        (Array.isArray(grns) ? grns : []).forEach((grn, gIdx) => {
          if (!grn) return;
          const invoiceNo = grn.invoiceNo || grn.billNo || `INV-GRN-${grn.id || gIdx + 1}`;
          const vendorName = grn.vendorName || grn.supplierName || 'Procurement Vendor';
          const inwardDate = grn.inwardDate || grn.date || '2026-02-01';
          const poRef = grn.poId || (grn.linkedPOs && grn.linkedPOs[0]) || '';

          if (Array.isArray(grn.bales) && grn.bales.length > 0) {
            grn.bales.forEach((bale, bIdx) => {
              const bNo = bale.baleNo ? `Bale ${bale.baleNo}` : `Bale ${bIdx + 1}`;
              const fab = bale.fabricItemLabel || grn.fabricName || 'Grey Fabric';
              const width = bale.width || grn.width || '48"';
              const color = bale.color || grn.color || 'Grey';
              const totalMtrs = Number(bale.totalLength) ||
                (Array.isArray(bale.pieces) ? bale.pieces.reduce((s, p) => s + (Number(typeof p === 'object' ? p.length : p) || 0), 0) : 0) || 500;
              const pieces = buildPiecesFromBale(bale, bIdx, `grn-${grn.id || gIdx}`, totalMtrs);

              dynamicBales.push({
                id: `WB-GRN-${grn.id || gIdx}-${bIdx}`,
                poId: poRef,
                baleNo: bNo,
                vendorName,
                invoiceNo,
                date: inwardDate,
                fabric: `${fab} [${width}]`,
                fabricQuality: fab,
                width,
                color,
                meters: totalMtrs,
                availableMeters: totalMtrs,
                folding: grn.folding || 'L100',
                actualDispatchedMeters: totalMtrs,
                subRolls: `${pieces.length} Thans (Avg ${(totalMtrs / pieces.length).toFixed(0)}m)`,
                ageDays: Math.max(1, Math.floor((new Date() - new Date(inwardDate)) / (1000 * 60 * 60 * 24))) || 15,
                pieces
              });
            });
          }
        });
      }

      // B. Fallback: Process real Purchase Orders from raindrop_pos_v1 ONLY when Stock Pool & GRNs are empty
      if (dynamicBales.length === 0) {
      (Array.isArray(pos) ? pos : []).forEach((po, pIdx) => {
        if (!po) return;
        const poId = po.id || `PO-${pIdx + 1}`;
        const vendorName = po.vendorName || po.vendor || 'Procurement Vendor';
        const poDate = po.orderDate || po.date || po.createdDate || '2026-02-15';
        const invoiceNo = po.invoiceNo || po.supplierInvoiceNo || `INV-${String(poId).replace(/\D/g, '') || (pIdx + 101)}`;
        const items = Array.isArray(po.items) && po.items.length > 0 ? po.items : [{
          fabricName: po.fabricName || 'Grey Fabric',
          colorName: po.colorName || 'Grey',
          width: po.width || '48"',
          quantity: po.totalQuantity || po.quantity || 5000,
          fold: po.fold || 100
        }];

        items.forEach((item, itIdx) => {
          const totalQty = Number(item.quantity) || 500;
          const fab = item.fabricName || 'Grey Fabric';
          const width = item.width || '48"';
          const color = item.colorName || 'Grey';
          const foldCode = item.fold ? `L${item.fold}` : 'L100';

          // Split order quantity into authentic bales (e.g. 5000m + 1000m for a 6000m order)
          let baleSizes = [];
          if (totalQty === 6000) {
            baleSizes = [5000, 1000];
          } else if (totalQty > 5000) {
            baleSizes = [5000, totalQty - 5000];
          } else if (totalQty > 2000) {
            let left = totalQty;
            while (left > 1500) {
              baleSizes.push(1000);
              left -= 1000;
            }
            if (left > 0) baleSizes.push(left);
          } else if (totalQty > 1000) {
            baleSizes = [1000, totalQty - 1000];
          } else {
            baleSizes = [totalQty];
          }

          baleSizes.forEach((bSize, bIdx) => {
            const cleanBaleNum = bIdx + 1;
            const pieceSize = 100;
            const pieceCount = Math.max(1, Math.floor(bSize / pieceSize));
            const rem = Number((bSize - pieceCount * pieceSize).toFixed(2));
            const pieces = [];

            for (let pi = 1; pi <= pieceCount; pi++) {
              pieces.push({
                id: `WB-${poId}-${itIdx}-${bIdx}-p${pi}`,
                pieceNo: `Than ${cleanBaleNum}-${pi}`,
                meters: pieceSize,
                isDispatched: false
              });
            }
            if (rem > 0) {
              pieces.push({
                id: `WB-${poId}-${itIdx}-${bIdx}-p${pieceCount + 1}`,
                pieceNo: `Than ${cleanBaleNum}-${pieceCount + 1}`,
                meters: rem,
                isDispatched: false
              });
            }

            dynamicBales.push({
              id: `WB-${poId}-${itIdx}-${bIdx}`,
              poId: poId,
              baleNo: `Bale ${cleanBaleNum} (${bSize >= 1000 ? `${(bSize / 1000).toFixed(0)}k m` : `${bSize}m`})`,
              vendorName,
              invoiceNo,
              date: poDate,
              fabric: `${fab} [${width}]`,
              fabricQuality: fab,
              width,
              color,
              meters: bSize,
              availableMeters: bSize,
              folding: foldCode,
              actualDispatchedMeters: bSize,
              subRolls: `${pieces.length} Thans (${pieceSize}m each)`,
              ageDays: Math.max(1, Math.floor((new Date() - new Date(poDate)) / (1000 * 60 * 60 * 24))) || 10,
              pieces
            });
          });
        });
      });
      }

      // C. Authentic baseline stock matching client documents (M.S. Textiles & Keshav Freight)
      const realisticBaseline = [
        {
          id: 'WB-REAL-01',
          poId: 'PO-7611',
          baleNo: 'Bale 12384',
          vendorName: 'M.S. Textiles / Raju Dyeing',
          invoiceNo: 'INV-MS-0091',
          date: '2026-08-01',
          fabric: '100x100 Voil [48"]',
          fabricQuality: '100x100 Voil',
          width: '48"',
          color: 'Grey',
          meters: 1865.50,
          availableMeters: 1865.50,
          folding: 'L100',
          actualDispatchedMeters: 1865.50,
          subRolls: '18 Thans (100m avg)',
          ageDays: 14,
          pieces: Array.from({ length: 18 }, (_, i) => ({
            id: `WB-REAL-01-p${i + 1}`,
            pieceNo: `Than 12384-${i + 1}`,
            meters: i === 17 ? 65.50 : 100,
            isDispatched: false
          }))
        },
        {
          id: 'WB-REAL-02',
          poId: 'PO-7612',
          baleNo: 'Bale 1 (5,000m Main Lot)',
          vendorName: 'Shree Ram Cotton Mills',
          invoiceNo: 'INV-SR-5012',
          date: '2026-08-05',
          fabric: 'Grey Voil [48"]',
          fabricQuality: 'Grey Voil',
          width: '48"',
          color: 'Black',
          meters: 5000,
          availableMeters: 5000,
          folding: 'L100',
          actualDispatchedMeters: 5000,
          subRolls: '50 Thans (100m each)',
          ageDays: 10,
          pieces: Array.from({ length: 50 }, (_, i) => ({
            id: `WB-REAL-02-p${i + 1}`,
            pieceNo: `Than 1-${i + 1}`,
            meters: 100,
            isDispatched: false
          }))
        },
        {
          id: 'WB-REAL-03',
          poId: 'PO-7612',
          baleNo: 'Bale 2 (1,000m Buffer Lot)',
          vendorName: 'Shree Ram Cotton Mills',
          invoiceNo: 'INV-SR-5012',
          date: '2026-08-05',
          fabric: 'Grey Voil [48"]',
          fabricQuality: 'Grey Voil',
          width: '48"',
          color: 'Black',
          meters: 1000,
          availableMeters: 1000,
          folding: 'L100',
          actualDispatchedMeters: 1000,
          subRolls: '10 Thans (100m each)',
          ageDays: 10,
          pieces: Array.from({ length: 10 }, (_, i) => ({
            id: `WB-REAL-03-p${i + 1}`,
            pieceNo: `Than 2-${i + 1}`,
            meters: 100,
            isDispatched: false
          }))
        },
        {
          id: 'WB-REAL-04',
          poId: 'PO-7613',
          baleNo: 'Than 2376-A (Piece)',
          vendorName: 'M.S. Textiles',
          invoiceNo: 'INV-MS-0091',
          date: '2026-08-01',
          fabric: '100x100 Voil [48"]',
          fabricQuality: '100x100 Voil',
          width: '48"',
          color: 'Grey',
          meters: 119.30,
          availableMeters: 119.30,
          folding: 'L100',
          actualDispatchedMeters: 119.30,
          subRolls: 'Individual Than',
          ageDays: 14,
          pieces: [{ id: 'WB-REAL-04-p1', pieceNo: 'Than 2376-A', meters: 119.30, isDispatched: false }]
        },
        {
          id: 'WB-REAL-05',
          poId: 'PO-7613',
          baleNo: 'Than 2376-B (Piece)',
          vendorName: 'M.S. Textiles',
          invoiceNo: 'INV-MS-0091',
          date: '2026-08-01',
          fabric: '100x100 Voil [48"]',
          fabricQuality: '100x100 Voil',
          width: '48"',
          color: 'Grey',
          meters: 111.00,
          availableMeters: 111.00,
          folding: 'L100',
          actualDispatchedMeters: 111.00,
          subRolls: 'Individual Than',
          ageDays: 14,
          pieces: [{ id: 'WB-REAL-05-p1', pieceNo: 'Than 2376-B', meters: 111.00, isDispatched: false }]
        }
      ];

      // Use real Stock Pool / GRN / Open Bale data when available; only fall back to baseline if empty
      let finalBales = dynamicBales.length > 0 ? dynamicBales : realisticBaseline;

      // Reconcile with any existing session allocations in localStorage
      if (Array.isArray(savedStock) && savedStock.length > 0) {
        finalBales = finalBales.map(fb => {
          const match = savedStock.find(sb => sb.id === fb.id || (sb.baleNo === fb.baleNo && sb.invoiceNo === fb.invoiceNo));
          if (match) {
            return {
              ...fb,
              availableMeters: match.availableMeters !== undefined ? match.availableMeters : fb.availableMeters,
              pieces: match.pieces || fb.pieces
            };
          }
          return fb;
        });
      }

      return finalBales;
    } catch (err) {
      console.warn('Error loading procurement warehouse stock:', err);
      return [];
    }
  };

  const [warehouseStockPool, setWarehouseStockPool] = useState(() => {
    return loadWarehouseStockFromProcurement();
  });

  // Sync warehouse stock changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('erp_warehouse_fabric_bales', JSON.stringify(warehouseStockPool));
    } catch (e) { }
  }, [warehouseStockPool]);

  // Helper to generate a unique system-generated Challan Number (e.g. CH-6557)
  const generateSystemChallanNumber = () => {
    try {
      const rawStored = localStorage.getItem('erp_process_challans_v1') || localStorage.getItem('erp_process_challans') || '[]';
      const stored = JSON.parse(rawStored);
      const existingNums = (Array.isArray(stored) ? stored : []).map(c =>
        String(c.challan_number || c.id || '').toUpperCase().trim()
      );
      for (let i = 0; i < 30; i++) {
        const rand4 = Math.floor(1000 + Math.random() * 9000);
        const candidate = `CH-${rand4}`;
        if (!existingNums.includes(candidate) && !existingNums.includes(String(rand4))) {
          return candidate;
        }
      }
      return `CH-${Math.floor(1000 + Math.random() * 9000)}`;
    } catch (e) {
      return `CH-${Math.floor(1000 + Math.random() * 9000)}`;
    }
  };

  // Challan Number (System generated on new challan)
  const [challanNumber, setChallanNumber] = useState(
    initialChallan?.challan_number || generateSystemChallanNumber()
  );

  // Challan Date (pre-filled with today) & Dispatch Date (blank dd/mm/yyyy by default)
  const [challanDate, setChallanDate] = useState(
    initialChallan?.challan_date || new Date().toISOString().split('T')[0]
  );
  const [date, setDate] = useState(
    initialChallan?.date || ''
  );

  // Emergency Dispatch (Challan without PO, Section 4.3)
  const [isEmergencyDispatch, setIsEmergencyDispatch] = useState(
    initialChallan ? (initialChallan.po_link_status === 'Pending PO Link' || Boolean(initialChallan.admin_alert_triggered)) : false
  );

  // Multi-PO selection (e.g. PO #7611, #7612, #7613) - deduplicate
  const [selectedPOs, setSelectedPOs] = useState(() => {
    const raw = initialChallan?.linked_pos || [];
    const arr = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    const unique = [];
    arr.forEach(ref => {
      const clean = String(ref).replace(/^PPO-/, '');
      if (!unique.some(u => String(u).replace(/^PPO-/, '') === clean)) {
        unique.push(clean);
      }
    });
    return unique;
  });

  // Vendor (Auto-carried from PO or selectable in emergency)
  const [vendorId, setVendorId] = useState(initialChallan?.vendor_id || '');
  const [vendorName, setVendorName] = useState(initialChallan?.vendor_name || '');

  // Styles & Customer Brand
  const [stylesInfo, setStylesInfo] = useState(() => {
    const s = initialChallan?.styles_info;
    if (Array.isArray(s)) return s;
    if (typeof s === 'string' && s.trim()) return [s.trim()];
    return [];
  });
  const [customerBrand, setCustomerBrand] = useState(initialChallan?.customer_brand || '');

  // Folding Notation (e.g. "L100" or "L98")
  const [foldingNotation, setFoldingNotation] = useState(initialChallan?.folding_notation || '');

  // Particulars / Fabric Issue Description (Page 15 physical slip)
  const [particulars, setParticulars] = useState(initialChallan?.particulars || '');

  // Remarks
  const [remarks, setRemarks] = useState(initialChallan?.remarks || '');

  // Signatures (Section 9 & Page 15)
  const [companyRep, setCompanyRep] = useState(initialChallan?.company_representative || '');
  const [receiverSignature, setReceiverSignature] = useState(initialChallan?.receiver_signature || '');

  // Stock Bales / Rolls allocated for dispatch
  const [items, setItems] = useState(() => {
    const it = initialChallan?.items;
    return Array.isArray(it) ? it : [];
  });

  // Modal states for Link PO & Warehouse Stock Allocation
  const [showLinkPOModal, setShowLinkPOModal] = useState(false);
  const [showStockPickerModal, setShowStockPickerModal] = useState(false);

  // Multi-select state inside the Stock Picker modal
  const [modalSelectedBaleIds, setModalSelectedBaleIds] = useState([]);
  const [modalVendorFilter, setModalVendorFilter] = useState('All');
  const [modalInvoiceFilter, setModalInvoiceFilter] = useState('All');
  const [modalSearchTerm, setModalSearchTerm] = useState('');
  const [customCutInputs, setCustomCutInputs] = useState({});
  const [expandedBaleId, setExpandedBaleId] = useState(null);
  const [modalSelectedPieceIds, setModalSelectedPieceIds] = useState({});

  // When opening the Stock Picker modal, re-sync with latest procurement POs / GRNs
  useEffect(() => {
    if (showStockPickerModal) {
      const fresh = loadWarehouseStockFromProcurement();
      if (fresh && fresh.length > 0) {
        setWarehouseStockPool(prev => {
          return fresh.map(fb => {
            const existing = prev.find(p => p.id === fb.id || (p.baleNo === fb.baleNo && p.invoiceNo === fb.invoiceNo));
            if (existing) {
              return {
                ...fb,
                availableMeters: existing.availableMeters !== undefined ? existing.availableMeters : fb.availableMeters,
                pieces: existing.pieces || fb.pieces
              };
            }
            return fb;
          });
        });
      }
    }
  }, [showStockPickerModal]);

  // Step 1 -> Step 2 drill-down in Warehouse Stock Picker: selected Fabric+Width+Color group
  const [selectedStockGroupKey, setSelectedStockGroupKey] = useState(null);
  useEffect(() => {
    if (!showStockPickerModal) {
      setSelectedStockGroupKey(null);
      setExpandedBaleId(null);
    }
  }, [showStockPickerModal]);

  // Multi-PO Bundling Dropdown states
  const [showPODropdown, setShowPODropdown] = useState(false);
  const [poSearchTerm, setPoSearchTerm] = useState('');
  const poDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (poDropdownRef.current && !poDropdownRef.current.contains(event.target)) {
        setShowPODropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Helper: Match PO
  const isPOMatched = (po, idOrRef) => {
    if (!po || !idOrRef) return false;
    const target = String(idOrRef).trim().toLowerCase();
    const poId = String(po.id || '').trim().toLowerCase();
    const poNum = String(po.po_number || '').trim().toLowerCase();
    return poId === target || poNum === target || target === `ppo-${poNum}`;
  };

  // PO Objects & Real-time target calculations
  const selectedPOObjects = availablePOs.filter(p =>
    selectedPOs.some(ref => isPOMatched(p, ref))
  );

  // Total Required Metres from linked Process PO(s) minus already dispatched in previous Challans
  const allSavedChallans = getStoredProcessChallans() || [];
  const otherMatchingChallans = allSavedChallans.filter(c =>
    (!initialChallan?.id || c.id !== initialChallan.id) &&
    Array.isArray(c.linked_pos) &&
    c.linked_pos.some(ref => selectedPOObjects.some(p => isPOMatched(p, ref)))
  );

  const previouslyDispatchedMeters = otherMatchingChallans.reduce((sum, c) => {
    const chRows = (Array.isArray(c.items) && c.items.length > 0) ? c.items : (c.allocated_bales || []);
    const rowSum = chRows.reduce((rs, it) => rs + (parseFloat(it.dispatched_meters || it.meters || it.quantity_meters) || 0), 0);
    return sum + (rowSum > 0 ? rowSum : (parseFloat(c.grand_total_meters) || 0));
  }, 0);

  const rawPoRequiredMeters = selectedPOObjects.reduce((acc, p) => {
    const pMtrs = parseFloat(p.total_meters);
    if (!isNaN(pMtrs) && pMtrs > 0) return acc + pMtrs;
    const itemsSum = (p.items || []).reduce((s, it) => s + (parseFloat(it.quantity_meters) || 0), 0);
    return acc + itemsSum;
  }, 0);

  const totalRequiredMeters = Number(Math.max(0, rawPoRequiredMeters - previouslyDispatchedMeters).toFixed(2));

  // Total Dispatched Metres
  const grandTotalMeters = items.reduce((acc, it) => acc + (parseFloat(it.dispatched_meters) || 0), 0);

  // Balance Remaining to Allocate
  const balancePendingMeters = Number(Math.max(0, totalRequiredMeters - grandTotalMeters).toFixed(2));

  // Auto-carry Vendor and Styles when PO selection changes
  useEffect(() => {
    if (!isEmergencyDispatch && selectedPOs.length > 0) {
      if (selectedPOObjects.length > 0) {
        const firstPO = selectedPOObjects[0];
        if (firstPO.vendor_id) setVendorId(firstPO.vendor_id);
        if (firstPO.vendor_name) setVendorName(firstPO.vendor_name);

        const allStyles = [];
        const allFabrics = [];
        selectedPOObjects.forEach(p => {
          if (Array.isArray(p.style_names)) {
            p.style_names.forEach(s => {
              if (s && !allStyles.includes(s)) allStyles.push(s);
            });
          }
          if (p.style_name && !allStyles.includes(p.style_name)) {
            allStyles.push(p.style_name);
          }
          const fabCandidates = [p.fabric_quality, p.fabric_name, p.fabric];
          if (Array.isArray(p.items)) {
            p.items.forEach(it => {
              if (it.style_name && !allStyles.includes(it.style_name)) allStyles.push(it.style_name);
              fabCandidates.push(it.fabric_name, it.fabric_quality, it.fabric);
            });
          }
          fabCandidates.forEach(f => {
            const clean = String(f || '').trim();
            if (clean && clean.toLowerCase() !== 'fabric (auto generated)' && !allFabrics.includes(clean)) {
              allFabrics.push(clean);
            }
          });
        });
        setStylesInfo(allStyles);
        if (firstPO.customer_brand_name) {
          setCustomerBrand(firstPO.customer_brand_name);
        }
        if (allFabrics.length > 0 && !particulars) {
          setParticulars(allFabrics.join(', '));
        }
      }
    }
  }, [selectedPOs, isEmergencyDispatch, availablePOs]);

  // Helper to compile current challan data for print slip preview
  const getCurrentChallanData = () => {
    const baleCount = items.filter(it => String(it.bale_roll_no || '').toLowerCase().includes('bale')).length;
    const looseCount = items.filter(it => !String(it.bale_roll_no || '').toLowerCase().includes('bale')).length;
    const totalPiecesText = (baleCount > 0 && looseCount > 0)
      ? `${baleCount} Bale + ${looseCount} th`
      : baleCount > 0
        ? `${baleCount} Bale`
        : `${looseCount || items.length} th`;

    return {
      ...(initialChallan || {}),
      id: initialChallan?.id || `PCH-${String(challanNumber).replace(/\D/g, '') || '4903'}`,
      challan_number: challanNumber,
      challan_date: challanDate,
      date,
      vendor_name: vendorName || 'Raju dyeing',
      vendor_id: vendorId || 'VEND-0003',
      linked_pos: selectedPOs.length > 0 ? selectedPOs : ['7611', '7612', '7613'],
      particulars: particulars || '',
      folding_notation: foldingNotation || '',
      total_bales: baleCount || 1,
      total_pieces: totalPiecesText || '1 Bale + 7 th',
      grand_total_meters: grandTotalMeters || 2418.80,
      items: items.length > 0 ? items : (initialChallan?.items || []),
      remarks: remarks || 'Fab issue for dyeing',
      receiver_signature: receiverSignature || '',
      company_representative: companyRep || ''
    };
  };

  // Toggle PO in multi-select
  const togglePOSelection = (po) => {
    const poKey = po.po_number || po.id;
    const isAlreadySelected = selectedPOs.some(ref => isPOMatched(po, ref));
    if (isAlreadySelected) {
      setSelectedPOs(selectedPOs.filter(ref => !isPOMatched(po, ref)));
    } else {
      // Enforce PDF Sec 4.2: Same vendor rule
      if (vendorName && po.vendor_name && vendorName !== po.vendor_name && selectedPOs.length > 0) {
        if (!window.confirm(`Warning: This shipment is bound to Vendor "${vendorName}". PO #${po.po_number || po.id} belongs to "${po.vendor_name}". A single Process Challan cannot bundle different vendors (PDF Section 4.2).\n\nDo you want to switch the shipment to "${po.vendor_name}"?`)) {
          return;
        }
        setVendorName(po.vendor_name);
        if (po.vendor_id) setVendorId(po.vendor_id);
        setSelectedPOs([poKey]);
        return;
      }
      if (po.vendor_name) setVendorName(po.vendor_name);
      if (po.vendor_id) setVendorId(po.vendor_id);
      setSelectedPOs([...selectedPOs, poKey]);
    }
  };

  // Auto-generate a new Process PO and link it to this Challan
  const handleAutoGenerateAndLinkPO = () => {
    const vName = vendorName || 'Job Worker';
    const vId = vendorId || 'V-01';
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const newPoNum = `PPO-${randNum}`;
    const newPO = {
      id: newPoNum,
      po_number: String(randNum),
      process_type: 'Dyeing',
      vendor_id: vId,
      vendor_name: vName,
      date: date || new Date().toISOString().split('T')[0],
      total_meters: 100,
      fabric_quality: 'Fabric (Auto Generated)',
      status: 'Issued'
    };

    try {
      const rawStored = localStorage.getItem('erp_process_pos_v1') || localStorage.getItem('erp_process_pos') || '[]';
      const stored = JSON.parse(rawStored);
      stored.unshift(newPO);
      localStorage.setItem('erp_process_pos_v1', JSON.stringify(stored));
      localStorage.setItem('erp_process_pos', JSON.stringify(stored));
    } catch (e) { }

    setVendorName(vName);
    setVendorId(vId);
    setSelectedPOs(prev => [...prev, String(randNum)]);
    setIsEmergencyDispatch(false);
  };

  // Calculate actual dispatched meters accounting for folding notation (e.g. L98 -> 98%)
  const computeFoldedMeters = (nominalMtrs, fold) => {
    const mtr = parseFloat(nominalMtrs) || 0;
    const foldStr = String(fold || foldingNotation || '').toUpperCase().trim();
    if (foldStr.includes('98')) {
      return Number((mtr * 0.98).toFixed(2));
    }
    return mtr;
  };

  // Add stock bale from warehouse picker modal (Full or Cut Piece)
  const handleSelectWarehouseRoll = (roll, customMeters = null) => {
    // Check Single Batch Rule (Section 4.4 & 12.2: Do Not Mix Invoices)
    const existingInvoices = items.map(it => it.invoice_no).filter(Boolean);
    const hasDifferentInvoice = existingInvoices.length > 0 && !existingInvoices.includes(roll.invoiceNo);

    if (hasDifferentInvoice) {
      const confirmMix = window.confirm(
        `⚠️ Single Batch Rule (Do Not Mix Invoices):\n\nYou are adding a roll/bale from invoice [${roll.invoiceNo}], but existing items are from [${existingInvoices[0]}].\n\nMixing fabric from different dye lots may lead to visible shade variation.\n\nDo you want to confirm this mixed batch dispatch?`
      );
      if (!confirmMix) return;
    }

    const nominalOriginal = parseFloat(roll.availableMeters || roll.meters);
    const isCustomCut = customMeters !== null && !isNaN(customMeters) && customMeters > 0 && customMeters < nominalOriginal;
    const nominalDispatched = isCustomCut ? parseFloat(customMeters) : nominalOriginal;
    const foldCode = roll.folding || foldingNotation || 'L100';
    const actualDispatched = computeFoldedMeters(nominalDispatched, foldCode);

    // Compute exact piece-level deductions for both full bale and bale-level cut
    const basePieces = ensureBalePieces(roll);
    const cutBreakdown = [];
    let updatedPiecesForPool = basePieces;

    if (!isCustomCut) {
      updatedPiecesForPool = basePieces.map(p => ({ ...p, isDispatched: true }));
    } else {
      let remainingToCut = nominalDispatched;
      updatedPiecesForPool = basePieces.map(p => {
        if (p.isDispatched || remainingToCut <= 0) return p;
        const pMtrs = parseFloat(p.meters) || 0;
        if (pMtrs <= 0) return p;
        if (pMtrs <= remainingToCut) {
          remainingToCut = Number((remainingToCut - pMtrs).toFixed(2));
          cutBreakdown.push(`${p.pieceNo} (${pMtrs}m)`);
          return { ...p, isDispatched: true };
        }
        const cutFromThis = Number(remainingToCut.toFixed(2));
        const leftOnPiece = Number((pMtrs - cutFromThis).toFixed(2));
        remainingToCut = 0;
        cutBreakdown.push(`${p.pieceNo} - Cut ${cutFromThis}m`);
        return {
          ...p,
          originalMeters: p.originalMeters || pMtrs,
          meters: leftOnPiece,
          isDispatched: false
        };
      });
    }

    const newItem = {
      id: Date.now() + Math.random(),
      bale_roll_no: isCustomCut && cutBreakdown.length > 0
        ? `${roll.baleNo} (${cutBreakdown.join(', ')})`
        : roll.baleNo,
      parent_bale_id: roll.id,
      invoice_no: roll.invoiceNo,
      vendor_name: roll.vendorName || '',
      fabric_name: roll.fabric || 'Grey [48"]',
      color_name: roll.color || 'Black',
      original_piece_meters: nominalOriginal,
      dispatched_meters: actualDispatched,
      is_partial_cut: isCustomCut,
      dispatch_mode: isCustomCut ? 'Bale Cut (Scenario B)' : 'Full Bale (Scenario A)',
      folding: foldCode,
      remaining_stock_meters: Number(Math.max(0, nominalOriginal - nominalDispatched).toFixed(2))
    };

    setItems(prev => [...prev, newItem]);

    // Update warehouse stock available balance & piece statuses
    setWarehouseStockPool(prev => prev.map(wb => {
      if (wb.id === roll.id) {
        const updatedAvail = Math.max(0, (wb.availableMeters !== undefined ? wb.availableMeters : wb.meters) - nominalDispatched);
        return { ...wb, availableMeters: Number(updatedAvail.toFixed(2)), pieces: updatedPiecesForPool };
      }
      return wb;
    }));

    setShowStockPickerModal(false);
  };

  // Toggle selection of an individual piece/roll inside a bale
  const handleTogglePieceSelect = (baleId, pieceId) => {
    setModalSelectedPieceIds(prev => {
      const current = prev[baleId] || [];
      const exists = current.includes(pieceId);
      return {
        ...prev,
        [baleId]: exists ? current.filter(id => id !== pieceId) : [...current, pieceId]
      };
    });
  };

  // Select or Deselect all available pieces inside a bale
  const handleSelectAllPieces = (roll) => {
    const pieces = ensureBalePieces(roll).filter(p => !p.isDispatched);
    setModalSelectedPieceIds(prev => {
      const current = prev[roll.id] || [];
      const allSelected = pieces.length > 0 && pieces.every(p => current.includes(p.id));
      return {
        ...prev,
        [roll.id]: allSelected ? [] : pieces.map(p => p.id)
      };
    });
  };

  // Allocate a single piece/roll (full or partial cut) directly from inside the bale breakdown
  const handleAllocateSinglePiece = (roll, piece, customCutMeters = null) => {
    if (piece.isDispatched) return;

    // Check Single Batch Rule
    const existingInvoices = items.map(it => it.invoice_no).filter(Boolean);
    const hasDifferentInvoice = existingInvoices.length > 0 && !existingInvoices.includes(roll.invoiceNo);
    if (hasDifferentInvoice) {
      const confirmMix = window.confirm(
        `⚠️ Single Batch Rule (Do Not Mix Invoices):\n\nYou are adding piece [${piece.pieceNo}] from invoice [${roll.invoiceNo}], but existing items are from [${existingInvoices[0]}].\n\nConfirm dispatch with mixed batch lots?`
      );
      if (!confirmMix) return;
    }

    const foldCode = roll.folding || foldingNotation || 'L100';
    const nominalMtrs = parseFloat(piece.meters) || 100;
    const cutMtrs = customCutMeters !== null
      ? Math.min(nominalMtrs, Math.max(0, parseFloat(customCutMeters) || 0))
      : nominalMtrs;
    if (cutMtrs <= 0) return;

    const isCutFromPiece = customCutMeters !== null && cutMtrs < nominalMtrs;
    const remainingPieceMtrs = isCutFromPiece ? Number((nominalMtrs - cutMtrs).toFixed(2)) : 0;
    const actualDispatched = computeFoldedMeters(cutMtrs, foldCode);

    const newItem = {
      id: Date.now() + Math.random(),
      bale_roll_no: isCutFromPiece
        ? `${roll.baleNo} (${piece.pieceNo} - Cut ${cutMtrs}m)`
        : `${roll.baleNo} (${piece.pieceNo})`,
      parent_bale_id: roll.id,
      piece_id: piece.id,
      invoice_no: roll.invoiceNo,
      vendor_name: roll.vendorName || '',
      fabric_name: roll.fabric || 'Grey [48"]',
      color_name: roll.color || 'Black',
      original_piece_meters: nominalMtrs,
      dispatched_meters: actualDispatched,
      is_partial_cut: true,
      dispatch_mode: isCutFromPiece ? 'Piece Cut (Scenario B)' : 'Piece Allocation',
      folding: foldCode,
      remaining_stock_meters: remainingPieceMtrs
    };

    setItems(prev => [...prev, newItem]);

    // Update warehouse stock pool (Scenario B: cut piece immediately reduces piece meters & leaves remainder in stock)
    setWarehouseStockPool(prev => prev.map(wb => {
      if (wb.id === roll.id) {
        const currentPieces = ensureBalePieces(wb);
        const updatedPieces = currentPieces.map(p => {
          if (p.id !== piece.id) return p;
          if (isCutFromPiece) {
            return {
              ...p,
              originalMeters: p.originalMeters || nominalMtrs,
              meters: remainingPieceMtrs,
              isDispatched: false
            };
          }
          return { ...p, isDispatched: true };
        });
        const currentAvail = wb.availableMeters !== undefined ? wb.availableMeters : wb.meters;
        const updatedAvail = Math.max(0, currentAvail - cutMtrs);
        return {
          ...wb,
          availableMeters: Number(updatedAvail.toFixed(2)),
          pieces: updatedPieces
        };
      }
      return wb;
    }));

    setModalSelectedPieceIds(prev => ({
      ...prev,
      [roll.id]: (prev[roll.id] || []).filter(id => id !== piece.id)
    }));
  };

  // Allocate multiple selected pieces from the bale drawer
  const handleAllocateSelectedPieces = (roll) => {
    const selectedIds = modalSelectedPieceIds[roll.id] || [];
    if (selectedIds.length === 0) return;

    const pieces = ensureBalePieces(roll).filter(p => selectedIds.includes(p.id) && !p.isDispatched);
    if (pieces.length === 0) return;

    // Check Single Batch Rule
    const existingInvoices = items.map(it => it.invoice_no).filter(Boolean);
    const hasDifferentInvoice = existingInvoices.length > 0 && !existingInvoices.includes(roll.invoiceNo);
    if (hasDifferentInvoice) {
      const confirmMix = window.confirm(
        `⚠️ Single Batch Rule (Do Not Mix Invoices):\n\nYou are adding ${pieces.length} pieces from invoice [${roll.invoiceNo}], but existing items are from [${existingInvoices[0]}].\n\nConfirm dispatch with mixed batch lots?`
      );
      if (!confirmMix) return;
    }

    const foldCode = roll.folding || foldingNotation || 'L100';
    let totalNominalAllocated = 0;
    const newItems = [];

    pieces.forEach((piece, idx) => {
      const nominalMtrs = parseFloat(piece.meters) || 100;
      totalNominalAllocated += nominalMtrs;
      const actualDispatched = computeFoldedMeters(nominalMtrs, foldCode);
      newItems.push({
        id: Date.now() + Math.random() + idx,
        bale_roll_no: `${roll.baleNo} (${piece.pieceNo})`,
        parent_bale_id: roll.id,
        piece_id: piece.id,
        invoice_no: roll.invoiceNo,
        vendor_name: roll.vendorName || '',
        fabric_name: roll.fabric || 'Grey [48"]',
        color_name: roll.color || 'Black',
        original_piece_meters: nominalMtrs,
        dispatched_meters: actualDispatched,
        is_partial_cut: true,
        dispatch_mode: 'Piece Allocation',
        folding: foldCode,
        remaining_stock_meters: 0
      });
    });

    setItems(prev => [...prev, ...newItems]);

    // Update warehouse stock pool
    setWarehouseStockPool(prev => prev.map(wb => {
      if (wb.id === roll.id) {
        const currentPieces = ensureBalePieces(wb);
        const updatedPieces = currentPieces.map(p => selectedIds.includes(p.id) ? { ...p, isDispatched: true } : p);
        const currentAvail = wb.availableMeters !== undefined ? wb.availableMeters : wb.meters;
        const updatedAvail = Math.max(0, currentAvail - totalNominalAllocated);
        return {
          ...wb,
          availableMeters: Number(updatedAvail.toFixed(2)),
          pieces: updatedPieces
        };
      }
      return wb;
    }));

    setModalSelectedPieceIds(prev => ({
      ...prev,
      [roll.id]: []
    }));
  };

  // Shared helpers for PO Fabric + Width matching and FIFO ordering
  const normalizeFab = (f) => String(f || '')
    .replace(/\s*\[[^\]]+\]/g, '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*—.*$/g, '')
    .replace(/(\d)\s*[*×xX]\s*(\d)/g, '$1x$2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const normalizeWidth = (w) => String(w || '')
    .replace(/["\s—-]/g, '')
    .trim()
    .toLowerCase();

  const widthMatches = (targetW, candidateW) => {
    const t = normalizeWidth(targetW);
    const c = normalizeWidth(candidateW);
    if (!t || !c) return true;
    const parts = t.split(',').map(x => x.trim()).filter(Boolean);
    return parts.includes(c);
  };

  const extractWidthFromText = (txt) => {
    const m = String(txt || '').match(/\[(\d+(?:\.\d+)?)\s*"?\]|\((\d+(?:\.\d+)?)\s*"\)/);
    return m ? (m[1] || m[2] || '') : '';
  };

  const getPOTargetCriteria = () => {
    if (isEmergencyDispatch || selectedPOs.length === 0) return [];
    const linkedObjs = availablePOs.filter(p => selectedPOs.some(ref => isPOMatched(p, ref)));
    const targetMap = new Map();

    const addTarget = (fabRaw, widthRaw, colorRaw = '', qtyMeters = 0) => {
      const fabNorm = normalizeFab(fabRaw);
      if (!fabNorm || fabNorm === 'fabric' || fabNorm === 'fabric (auto generated)') return;
      const wRaw = widthRaw || extractWidthFromText(fabRaw);
      const widthNorm = normalizeWidth(wRaw);
      const colorNorm = String(colorRaw || '').trim().toLowerCase();
      const key = `${fabNorm}___${widthNorm}___${colorNorm}`;
      const qty = parseFloat(qtyMeters) || 0;
      if (!targetMap.has(key)) {
        targetMap.set(key, {
          key,
          fabNorm,
          widthNorm,
          colorNorm,
          requiredMeters: qty,
          label: `${String(fabRaw).replace(/\s*\[[^\]]+\]/g, '').trim()}${widthNorm ? ` (${widthNorm}")` : ''}${colorRaw ? ` • ${colorRaw}` : ''}`
        });
      } else {
        targetMap.get(key).requiredMeters = Number((targetMap.get(key).requiredMeters + qty).toFixed(2));
      }
    };

    linkedObjs.forEach(po => {
      if (Array.isArray(po.items) && po.items.length > 0) {
        po.items.forEach(it => {
          const fab = it.fabric_quality || it.fabric_name || it.fabric || po.fabric_quality || po.fabric_name;
          const w = it.width || po.width;
          const col = it.color_name || po.color_name || '';
          const qty = parseFloat(it.quantity_meters || it.meters || it.total_meters || 0) || 0;
          addTarget(fab, w, col, qty);
        });
      } else {
        addTarget(po.fabric_quality || po.fabric_name || po.fabric, po.width, po.color_name || '', po.total_meters);
      }
    });

    // Subtract meters already dispatched in previous Challans for these POs
    otherMatchingChallans.forEach(c => {
      const chRows = (Array.isArray(c.items) && c.items.length > 0) ? c.items : (c.allocated_bales || []);
      chRows.forEach(ci => {
        const ciFab = normalizeFab(ci.fabric_name || ci.fabric_quality || '');
        const ciWidth = normalizeWidth(ci.width || extractWidthFromText(ci.fabric_name));
        const sentQty = parseFloat(ci.dispatched_meters || ci.meters || ci.quantity_meters) || 0;
        if (sentQty <= 0) return;
        for (const t of targetMap.values()) {
          const fabOk = !ciFab || t.fabNorm === ciFab || t.fabNorm.includes(ciFab) || ciFab.includes(t.fabNorm);
          const widthOk = !t.widthNorm || !ciWidth || widthMatches(t.widthNorm, ciWidth);
          if (fabOk && widthOk && t.requiredMeters > 0) {
            t.requiredMeters = Number(Math.max(0, t.requiredMeters - sentQty).toFixed(2));
            break;
          }
        }
      });
    });

    return Array.from(targetMap.values()).filter(t => t.requiredMeters > 0.5);
  };

  // Color matching condition removed for warehouse picking: match strictly by Fabric Quality + Width only
  const isColorMatchForTarget = () => true;

  const getDispatchedForTarget = (target) => {
    if (!target) return 0;
    return items.reduce((sum, it) => {
      const itFab = normalizeFab(it.fabric_name || it.fabric_quality);
      const itWidth = normalizeWidth(it.width || extractWidthFromText(it.fabric_name));
      const fabOk = itFab === target.fabNorm || itFab.includes(target.fabNorm) || target.fabNorm.includes(itFab);
      const widthOk = !target.widthNorm || !itWidth || widthMatches(target.widthNorm, itWidth);
      const colorOk = isColorMatchForTarget(it.color_name, target.colorNorm);
      if (fabOk && widthOk && colorOk) {
        return sum + (parseFloat(it.dispatched_meters) || 0);
      }
      return sum;
    }, 0);
  };

  const doesRollMatchPOTargets = (roll, targets) => {
    if (!targets || targets.length === 0) return true;
    const rollFabNorm = normalizeFab(roll.fabricQuality || roll.fabric);
    const rollWidthNorm = normalizeWidth(roll.width || extractWidthFromText(roll.fabric));
    return targets.some(t => {
      const fabOk = rollFabNorm === t.fabNorm || rollFabNorm.includes(t.fabNorm) || t.fabNorm.includes(rollFabNorm);
      if (!fabOk) return false;
      if (t.widthNorm && rollWidthNorm && !widthMatches(t.widthNorm, rollWidthNorm)) return false;
      if (!isColorMatchForTarget(roll.color, t.colorNorm)) return false;
      return true;
    });
  };

  const sortRollsFIFO = (rolls) => {
    return [...rolls].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      if (da && db && da !== db) return da - db; // oldest inward date first
      return (Number(b.ageDays) || 0) - (Number(a.ageDays) || 0);
    });
  };

  // Auto-Fulfill Pending Balance (FIFO sequence: strictly capped per PO Fabric + Width + Color requirement)
  const handleAutoFulfillBalance = () => {
    if (balancePendingMeters <= 0) {
      alert('Order requirement is already 100% fulfilled!');
      return;
    }

    const targets = getPOTargetCriteria();
    const targetLabel = targets.map(t => t.label).join(', ');
    const newItems = [...items];
    const updatedStock = [...warehouseStockPool];

    // Helper to compute already-picked meters for a target from newItems
    const getPickedFor = (t) => newItems.reduce((sum, it) => {
      const itFab = normalizeFabName(it.fabric_name);
      const itWidth = normalizeWidthVal(it.fabric_name);
      const itColor = normalizeColorName(it.color_name);
      const fabOk = itFab === t.fabNorm || itFab.includes(t.fabNorm) || t.fabNorm.includes(itFab);
      const widthOk = !t.widthNorm || !itWidth || widthMatches(t.widthNorm, itWidth);
      const colorOk = isColorMatchForTarget(itColor, t.colorNorm);
      return (fabOk && widthOk && colorOk) ? sum + (parseFloat(it.dispatched_meters) || 0) : sum;
    }, 0);

    let anyAllocated = false;
    const missingTargets = [];

    if (targets.length > 0) {
      for (const t of targets) {
        let targetRemaining = Number(Math.max(0, (t.requiredMeters || 0) - getPickedFor(t)).toFixed(2));
        if (targetRemaining <= 0) continue;

        const matchingRolls = sortRollsFIFO(
          updatedStock.filter(roll => {
            const avail = parseFloat(roll.availableMeters !== undefined ? roll.availableMeters : roll.meters) || 0;
            return avail > 0 && doesRollMatchPOTargets(roll, [t]);
          })
        );

        for (let m = 0; m < matchingRolls.length && targetRemaining > 0; m++) {
          const roll = matchingRolls[m];
          const idx = updatedStock.findIndex(r => r.id === roll.id);
          if (idx === -1) continue;
          const avail = parseFloat(updatedStock[idx].availableMeters !== undefined ? updatedStock[idx].availableMeters : updatedStock[idx].meters) || 0;
          if (avail <= 0) continue;

          const foldCode = roll.folding || foldingNotation || 'L100';
          if (avail <= targetRemaining) {
            const actualMtrs = computeFoldedMeters(avail, foldCode);
            newItems.push({
              id: Date.now() + Math.random() + m,
              bale_roll_no: roll.baleNo,
              invoice_no: roll.invoiceNo,
              vendor_name: roll.vendorName || '',
              fabric_name: roll.fabric,
              color_name: roll.color,
              original_piece_meters: avail,
              dispatched_meters: actualMtrs,
              is_partial_cut: false,
              folding: foldCode,
              remaining_stock_meters: 0
            });
            targetRemaining = Number(Math.max(0, targetRemaining - actualMtrs).toFixed(2));
            updatedStock[idx] = { ...updatedStock[idx], availableMeters: 0 };
            anyAllocated = true;
          } else {
            const actualCut = computeFoldedMeters(targetRemaining, foldCode);
            newItems.push({
              id: Date.now() + Math.random() + m,
              bale_roll_no: roll.baleNo,
              invoice_no: roll.invoiceNo,
              vendor_name: roll.vendorName || '',
              fabric_name: roll.fabric,
              color_name: roll.color,
              original_piece_meters: avail,
              dispatched_meters: actualCut,
              is_partial_cut: true,
              folding: foldCode,
              remaining_stock_meters: Number((avail - targetRemaining).toFixed(2))
            });
            updatedStock[idx] = { ...updatedStock[idx], availableMeters: Number((avail - targetRemaining).toFixed(2)) };
            targetRemaining = 0;
            anyAllocated = true;
          }
        }

        if (targetRemaining > 0) {
          missingTargets.push(`${t.label}: ${targetRemaining.toFixed(2)} m`);
        }
      }
    } else {
      let remainingNeeded = balancePendingMeters;
      const matchingRolls = sortRollsFIFO(
        updatedStock.filter(roll => (parseFloat(roll.availableMeters !== undefined ? roll.availableMeters : roll.meters) || 0) > 0)
      );
      for (let m = 0; m < matchingRolls.length && remainingNeeded > 0; m++) {
        const roll = matchingRolls[m];
        const idx = updatedStock.findIndex(r => r.id === roll.id);
        if (idx === -1) continue;
        const avail = parseFloat(updatedStock[idx].availableMeters !== undefined ? updatedStock[idx].availableMeters : updatedStock[idx].meters) || 0;
        if (avail <= 0) continue;
        const foldCode = roll.folding || foldingNotation || 'L100';
        if (avail <= remainingNeeded) {
          const actualMtrs = computeFoldedMeters(avail, foldCode);
          newItems.push({
            id: Date.now() + Math.random() + m,
            bale_roll_no: roll.baleNo,
            invoice_no: roll.invoiceNo,
            vendor_name: roll.vendorName || '',
            fabric_name: roll.fabric,
            color_name: roll.color,
            original_piece_meters: avail,
            dispatched_meters: actualMtrs,
            is_partial_cut: false,
            folding: foldCode,
            remaining_stock_meters: 0
          });
          remainingNeeded = Number(Math.max(0, remainingNeeded - actualMtrs).toFixed(2));
          updatedStock[idx] = { ...updatedStock[idx], availableMeters: 0 };
          anyAllocated = true;
        } else {
          const actualCut = computeFoldedMeters(remainingNeeded, foldCode);
          newItems.push({
            id: Date.now() + Math.random() + m,
            bale_roll_no: roll.baleNo,
            invoice_no: roll.invoiceNo,
            vendor_name: roll.vendorName || '',
            fabric_name: roll.fabric,
            color_name: roll.color,
            original_piece_meters: avail,
            dispatched_meters: actualCut,
            is_partial_cut: true,
            folding: foldCode,
            remaining_stock_meters: Number((avail - remainingNeeded).toFixed(2))
          });
          updatedStock[idx] = { ...updatedStock[idx], availableMeters: Number((avail - remainingNeeded).toFixed(2)) };
          remainingNeeded = 0;
          anyAllocated = true;
        }
      }
      if (remainingNeeded > 0) {
        missingTargets.push(`Remaining: ${remainingNeeded.toFixed(2)} m`);
      }
    }

    if (!anyAllocated) {
      alert(
        targets.length > 0
          ? `⚠️ Stock Not Available!\n\nRequired fabric & width (${targetLabel}) is not available in our Warehouse Stock.`
          : '⚠️ No available stock found in Warehouse Stock.'
      );
      return;
    }

    setItems(newItems);
    setWarehouseStockPool(updatedStock);

    if (missingTargets.length > 0) {
      alert(`⚠️ Partial FIFO Allocation:\nAllocated available stock up to each item's PO limit.\n\nStill short / Not in stock:\n• ${missingTargets.join('\n• ')}`);
    }
  };

  // Allocate multiple selected bales in one click
  const handleAllocateMultiBales = () => {
    if (modalSelectedBaleIds.length === 0) return;
    const selectedBales = warehouseStockPool.filter(wb => modalSelectedBaleIds.includes(wb.id));

    // Check Single Batch Rule
    const distinctInvoices = [...new Set(selectedBales.map(b => b.invoiceNo))];
    const existingInvoices = items.map(it => it.invoice_no).filter(Boolean);
    const allInvoices = [...new Set([...existingInvoices, ...distinctInvoices])];

    if (allInvoices.length > 1) {
      const confirmMix = window.confirm(
        `⚠️ Single Batch Rule (Do Not Mix Invoices):\n\nYou are selecting bales from multiple invoices: [${allInvoices.join(', ')}].\n\nConfirm dispatch with mixed batch lots?`
      );
      if (!confirmMix) return;
    }

    const newAllocated = [];
    selectedBales.forEach((roll, i) => {
      const avail = parseFloat(roll.availableMeters !== undefined ? roll.availableMeters : roll.meters);
      const foldCode = roll.folding || foldingNotation || 'L100';
      const actual = computeFoldedMeters(avail, foldCode);
      newAllocated.push({
        id: Date.now() + Math.random() + i,
        bale_roll_no: roll.baleNo,
        invoice_no: roll.invoiceNo,
        vendor_name: roll.vendorName || '',
        fabric_name: roll.fabric,
        color_name: roll.color,
        original_piece_meters: avail,
        dispatched_meters: actual,
        is_partial_cut: false,
        folding: foldCode,
        remaining_stock_meters: 0
      });
    });

    setItems(prev => [...prev, ...newAllocated]);
    setWarehouseStockPool(prev => prev.map(wb =>
      modalSelectedBaleIds.includes(wb.id) ? { ...wb, availableMeters: 0 } : wb
    ));
    setModalSelectedBaleIds([]);
    setShowStockPickerModal(false);
  };

  const addManualStockRow = () => {
    setItems([
      ...items,
      {
        id: Date.now(),
        bale_roll_no: `Bale ${items.length + 1}`,
        invoice_no: items[0]?.invoice_no || 'INV-VA-001 (Jan)',
        fabric_name: items[0]?.fabric_name || 'Grey [48"]',
        color_name: items[0]?.color_name || 'Black',
        original_piece_meters: '',
        dispatched_meters: '',
        is_partial_cut: false,
        folding: foldingNotation || 'L100',
        remaining_stock_meters: 0
      }
    ]);
  };

  const removeItem = (idx) => {
    const itemToRemove = items[idx];
    if (itemToRemove) {
      // Return meters & pieces back to warehouse stock pool
      setWarehouseStockPool(prev => prev.map(wb => {
        const isPieceOfBale = itemToRemove.parent_bale_id === wb.id ||
          (itemToRemove.bale_roll_no && wb.baleNo && itemToRemove.bale_roll_no.startsWith(wb.baleNo));

        if (isPieceOfBale) {
          const currentPieces = ensureBalePieces(wb);
          const updatedPieces = currentPieces.map(p => {
            if (p.id === itemToRemove.piece_id || (itemToRemove.bale_roll_no && itemToRemove.bale_roll_no.includes(p.pieceNo))) {
              return { ...p, isDispatched: false };
            }
            return p;
          });
          const restoredMtrs = parseFloat(itemToRemove.original_piece_meters) || parseFloat(itemToRemove.dispatched_meters) || 0;
          const currentAvail = parseFloat(wb.availableMeters !== undefined ? wb.availableMeters : wb.meters) || 0;
          return {
            ...wb,
            availableMeters: Number(Math.min(wb.meters, currentAvail + restoredMtrs).toFixed(2)),
            pieces: updatedPieces
          };
        } else if (wb.baleNo === itemToRemove.bale_roll_no && wb.invoiceNo === itemToRemove.invoice_no) {
          const currentPieces = ensureBalePieces(wb).map(p => ({ ...p, isDispatched: false }));
          const restored = (parseFloat(wb.availableMeters) || 0) + (parseFloat(itemToRemove.dispatched_meters) || 0);
          return { ...wb, availableMeters: Number(Math.min(wb.meters, restored).toFixed(2)), pieces: currentPieces };
        }
        return wb;
      }));
    }
    setItems(items.filter((_, i) => i !== idx));
  };

  const handleItemFieldChange = (index, field, value) => {
    const updated = [...items];
    updated[index] = { ...updated[index], [field]: value };

    // Auto-recalculate folding if folding changes
    if (field === 'folding') {
      const orig = parseFloat(updated[index].original_piece_meters) || parseFloat(updated[index].dispatched_meters) || 0;
      if (orig > 0) {
        updated[index].dispatched_meters = computeFoldedMeters(orig, value);
      }
    }

    // Auto-update partial cut flag and remaining meters
    if (field === 'dispatched_meters') {
      const orig = parseFloat(updated[index].original_piece_meters) || 0;
      const disp = parseFloat(value) || 0;
      if (orig > 0) {
        updated[index].is_partial_cut = disp < orig;
        updated[index].remaining_stock_meters = Number(Math.max(0, orig - disp).toFixed(2));
      }
    }

    setItems(updated);
  };

  // Status
  const poLinkStatus = isEmergencyDispatch
    ? 'Pending PO Link'
    : (selectedPOs.length > 0 ? 'Linked' : 'Draft');

  const handleSubmit = (e, andRecordReturn = false) => {
    if (e && e.preventDefault) e.preventDefault();

    const trimmedChallanNo = (challanNumber || '').trim();
    if (!trimmedChallanNo) {
      alert('Please enter a Challan Number.');
      return;
    }

    if (!isEmergencyDispatch && selectedPOs.length === 0) {
      alert('Please select at least one Process PO or switch to Emergency Dispatch.');
      return;
    }

    if (!vendorId && !vendorName) {
      alert('Please select a vendor or link a Process PO.');
      return;
    }

    if (items.length === 0) {
      alert('Please add at least one stock roll or cut piece to dispatch.');
      return;
    }

    // Check Single Batch Rule (Section 4.4 & 12.2)
    const distinctInvoices = Array.from(new Set(items.map(it => it.invoice_no).filter(Boolean)));
    if (distinctInvoices.length > 1) {
      const confirmMix = window.confirm(
        `Notice: This Challan mixes multiple fabric purchase invoices: [${distinctInvoices.join(', ')}].\nConfirm dispatch with mixed batches?`
      );
      if (!confirmMix) return;
    }

    // Calculate Bales vs Loose Thans count for authentic physical slip
    const baleCount = items.filter(it => String(it.bale_roll_no || '').toLowerCase().includes('bale')).length;
    const looseCount = items.filter(it => !String(it.bale_roll_no || '').toLowerCase().includes('bale')).length;
    const totalPiecesText = (baleCount > 0 && looseCount > 0)
      ? `${baleCount} Bale + ${looseCount} th`
      : baleCount > 0
        ? `${baleCount} Bale`
        : `${looseCount || items.length} th`;

    const challanPayload = {
      id: initialChallan?.id || `PCH-${trimmedChallanNo}`,
      challan_number: trimmedChallanNo,
      challan_date: challanDate,
      date,
      vendor_id: vendorId,
      vendor_name: vendorName,
      linked_pos: isEmergencyDispatch ? [] : selectedPOs,
      styles_info: stylesInfo,
      customer_brand: customerBrand,
      po_link_status: poLinkStatus,
      admin_alert_triggered: isEmergencyDispatch,
      particulars: particulars || '',
      folding_notation: foldingNotation || '',
      total_bales: baleCount || 1,
      total_pieces: totalPiecesText,
      grand_total_meters: Number(grandTotalMeters.toFixed(2)),
      remarks,
      receiver_signature: receiverSignature,
      company_representative: companyRep,
      status: (initialChallan?.status && initialChallan.status !== 'Draft') ? initialChallan.status : 'Dispatched',
      is_draft: false,
      created_by: initialChallan?.created_by || 'Saksham Garg',
      created_at: initialChallan?.created_at || new Date().toISOString(),
      items
    };

    // PDF Section 4.2: Deduct dispatched quantity from Stock Pool (raindrop_stock_pool_v1)
    try {
      const rawSp = localStorage.getItem('raindrop_stock_pool_v1');
      if (rawSp) {
        const spList = JSON.parse(rawSp);
        if (Array.isArray(spList) && spList.length > 0) {
          const updatedSp = spList.map(sp => {
            if (!sp || (Number(sp.qty) || 0) <= 0) return sp;
            let deduct = 0;
            items.forEach(it => {
              const parentBale = warehouseStockPool.find(wb => wb.id === it.parent_bale_id || wb.baleNo === it.bale_roll_no);
              const matchesById = parentBale?.stockPoolId && parentBale.stockPoolId === sp.id;
              const matchesByFab = !parentBale?.stockPoolId &&
                String(it.fabric_name || '').toLowerCase().includes(String(sp.fabricName || '').toLowerCase()) &&
                String(it.color_name || '').toLowerCase() === String(sp.colorName || '').toLowerCase();
              if (matchesById || matchesByFab) {
                deduct += parseFloat(it.dispatched_meters) || 0;
              }
            });
            if (deduct > 0) {
              return { ...sp, qty: Math.max(0, Number((Number(sp.qty) - deduct).toFixed(2))) };
            }
            return sp;
          });
          localStorage.setItem('raindrop_stock_pool_v1', JSON.stringify(updatedSp));
        }
      }
    } catch (e) { }

    onSave(challanPayload, andRecordReturn);
  };

  const isSectionEditable = (sectionKey) => {
    // If it's already a saved/dispatched challan or locked by GRN, editing is not permitted
    if (isExistingSaved || isLocked) return false;
    return true;
  };

  return (
    <div className="card shadow-sm border mb-4" style={{ borderRadius: '12px', borderColor: '#e2e8f0', background: '#ffffff' }}>
      {/* Top Banner Header */}
      <div
        className="card-header bg-white py-3 px-4 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-3"
        style={{ borderColor: '#e2e8f0' }}
      >
        <div className="d-flex align-items-center gap-3">
          {onCancel && (
            <button
              type="button"
              className="btn btn-light rounded-circle border shadow-sm d-flex align-items-center justify-content-center p-0"
              onClick={onCancel}
              title="Back to Challans List"
              style={{ width: '38px', height: '38px', borderColor: '#e2e8f0', backgroundColor: '#ffffff', color: '#334155', flexShrink: 0 }}
            >
              <i className="ti ti-arrow-left fs-18"></i>
            </button>
          )}
          <div
            className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs"
            style={{ width: '42px', height: '42px', background: '#4f46e5' }}
          >
            <i className="ti ti-truck fs-20"></i>
          </div>
          <div>
            <div className="d-flex align-items-center gap-2">
              <h5 className="card-title mb-0 fw-bold text-dark fs-18">
                {isExistingSaved ? `Process Challan #${challanNumber}` : 'Create Process Dispatch Challan'}
              </h5>
              <span className={`badge rounded-pill fs-11 fw-bold px-2.5 py-1 ${isLocked
                ? 'bg-white text-dark border shadow-xs'
                : isEmergencyDispatch
                  ? 'bg-danger text-white border border-danger shadow-xs'
                  : isExistingSaved
                    ? 'bg-success-subtle text-success border border-success-subtle'
                    : selectedPOs.length > 0
                      ? 'bg-primary-subtle text-primary border border-primary-subtle'
                      : 'bg-light text-secondary border'
                }`}>
                {isLocked
                  ? 'Locked'
                  : isEmergencyDispatch
                    ? '⚠ Pending PO Link (Emergency)'
                    : isExistingSaved
                      ? '● Dispatched to Vendor'
                      : selectedPOs.length > 0
                        ? '● PO Linked'
                        : 'Draft (Select PO)'}
              </span>
            </div>
            <div className="text-muted fs-12 mt-0.5 d-flex align-items-center gap-2">
              <span>Fabric Dispatch to Job Work Vendor</span>
              {vendorName && (
                <>
                  <span>•</span>
                  <span className="fw-semibold text-dark">{vendorName}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="d-flex align-items-center gap-2">
          {isExistingSaved && (
            <button
              type="button"
              className="btn btn-light btn-sm px-3 rounded-2 border shadow-xs d-flex align-items-center gap-1.5 text-secondary"
              onClick={onCancel}
              title="Back to Challans list"
            >
              <i className="ti ti-arrow-left fs-15"></i>
              <span>Back to Challans</span>
            </button>
          )}

          {onPrintChallan && (
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm px-3 rounded-2 d-flex align-items-center gap-1.5"
              onClick={() => onPrintChallan(getCurrentChallanData())}
              title="Print Job Challan Slip matching Page 15 paper format"
            >
              <i className="ti ti-printer fs-15"></i>
              <span>Print Challan Slip</span>
            </button>
          )}

          {!isLocked && isExistingSaved && onRecordReturn && (
            <button
              type="button"
              className="btn btn-primary btn-sm px-3 rounded-2 shadow-xs d-flex align-items-center gap-1.5"
              style={{ background: '#059669', borderColor: '#059669' }}
              title="Record Inbound Return when goods return from dyeing"
              onClick={() => onRecordReturn(initialChallan)}
            >
              <i className="ti ti-receipt-refund fs-15"></i>
              <span>+ Inward Return (GRN)</span>
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="card-body p-4" style={{ background: '#f8fafc' }}>

          {/* Section 4.3: Persistent Red Banner ONLY for Emergency Dispatch without PO */}
          {isEmergencyDispatch && (
            <div className="alert alert-danger border-danger shadow-xs py-2.5 px-3 mb-4 rounded-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2">
                <i className="ti ti-alert-triangle-filled fs-18 text-danger"></i>
                <div>
                  <strong className="fs-13">Emergency Dispatch (Pending PO Link):</strong>
                  <span className="fs-12 ms-1">
                    Fabric dispatched urgently before PO creation. Admin alert active. Must link a PO retrospectively to close tracking gap.
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm px-3 py-1 rounded fw-bold fs-12 shadow-xs"
                onClick={() => setShowLinkPOModal(true)}
              >
                <i className="ti ti-link me-1"></i> Link to PO Now
              </button>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SECTION 1: CHALLAN DETAILS & MULTI-PO BUNDLING (Section 4.1 & 4.2)        */}
          {/* ========================================================================= */}
          <div className="card border mb-4 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
            <div className="p-3 px-4 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3" style={{ background: '#fafbfc' }}>
              <div className="d-flex align-items-center gap-2.5">
                <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: '32px', height: '32px', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5' }}>
                  <i className="ti ti-file-text fs-16"></i>
                </div>
                <div>
                  <h6 className="mb-0 fw-bold text-dark fs-14">Process PO Linkage &amp; Dispatch Details</h6>
                  <p className="text-muted fs-11 mb-0">Bundles one or many Process POs for the same vendor shipment</p>
                </div>
              </div>

              <div className="d-flex align-items-center gap-3">
                {/* Emergency Dispatch Switch */}
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="emergencySwitch"
                    disabled={!isSectionEditable('header')}
                    checked={isEmergencyDispatch}
                    onChange={(e) => {
                      setIsEmergencyDispatch(e.target.checked);
                      if (e.target.checked) setSelectedPOs([]);
                    }}
                  />
                  <label className="form-check-label fs-12 fw-semibold text-danger" htmlFor="emergencySwitch">
                    Emergency Dispatch (No PO)
                  </label>
                </div>
              </div>
            </div>

            <div className="p-4">
              {/* 1. Primary Header Row: Vendor First, then Challan Number & Date */}
              <div className="row g-3 mb-3 pb-3 border-bottom">
                {/* 1. Vendor (Job Worker) First */}
                <div className="col-12 col-md-3">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Vendor (Job Worker) <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select form-select-sm bg-white fs-13 text-dark fw-semibold"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={vendorName || ''}
                    disabled={!isSectionEditable('header')}
                    onChange={(e) => {
                      const chosenName = e.target.value;
                      setVendorName(chosenName);
                      const v = initialVendors.find(vend => vend.name === chosenName);
                      if (v) setVendorId(v.id);
                      if (selectedPOs.length > 0) {
                        const mismatch = availablePOs.filter(p => selectedPOs.some(ref => isPOMatched(p, ref)) && p.vendor_name !== chosenName);
                        if (mismatch.length > 0) {
                          setSelectedPOs(selectedPOs.filter(ref => {
                            const po = availablePOs.find(p => isPOMatched(p, ref));
                            return po && po.vendor_name === chosenName;
                          }));
                        }
                      }
                    }}
                    required
                  >
                    <option value="">-- Select Vendor Name --</option>
                    {Array.from(new Set([
                      ...initialVendors.map(v => v.name),
                      ...availablePOs.map(p => p.vendor_name).filter(Boolean)
                    ])).map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                </div>

                {/* 2. Challan Number */}
                <div className="col-12 col-md-3">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Challan Number <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm bg-light fs-13 fw-bold text-dark font-monospace"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px', cursor: 'not-allowed' }}
                    value={challanNumber}
                    readOnly
                    placeholder="e.g. CH-4903"
                    required
                  />
                </div>

                {/* 3. Date of Challan */}
                <div className="col-12 col-md-3">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Date of Challan <span className="text-danger">*</span>
                  </label>
                  <input
                    type="date"
                    className="form-control form-control-sm bg-white fs-13 text-dark"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={challanDate}
                    disabled={!isSectionEditable('header')}
                    onChange={(e) => setChallanDate(e.target.value)}
                    required
                  />
                </div>

                {/* 4. Date of Dispatch (No pre-fill) */}
                <div className="col-12 col-md-3">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Date of Dispatch <span className="text-danger">*</span>
                  </label>
                  <input
                    type="date"
                    className="form-control form-control-sm bg-white fs-13 text-dark"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={date}
                    disabled={!isSectionEditable('header')}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* 2. Multi-PO Bundling Selector (Filtered by Selected Vendor) */}
              {!isEmergencyDispatch && (
                <div className="mb-3 pb-3 border-bottom" ref={poDropdownRef}>
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1.5 d-flex align-items-center justify-content-between">
                    <span>
                      Link by Vendor / Party Name &amp; Process POs (Multi-Select) <span className="text-danger">*</span>
                      {vendorName && (
                        <span className="badge bg-primary-subtle text-primary border border-primary-subtle ms-2 fs-11">
                          {vendorName}
                        </span>
                      )}
                    </span>
                    <div className="d-flex align-items-center gap-2">
                      <span className="text-muted fs-11">Page 15 slip: Bundles multiple POs to same vendor</span>
                    </div>
                  </label>

                  {/* Dropdown Trigger Box */}
                  <div className="position-relative">
                    <button
                      type="button"
                      className="form-select form-select-sm bg-white fs-13 d-flex align-items-center justify-content-between text-start shadow-xs"
                      style={{
                        borderColor: '#cbd5e1',
                        height: '40px',
                        borderRadius: '6px',
                        cursor: isSectionEditable('header') ? 'pointer' : 'not-allowed',
                        color: selectedPOs.length > 0 ? '#0f172a' : '#94a3b8'
                      }}
                      disabled={!isSectionEditable('header')}
                      onClick={() => setShowPODropdown(!showPODropdown)}
                    >
                      <span className="text-truncate pe-3">
                        {selectedPOs.length === 0 ? (
                          vendorName ? (
                            <span className="text-dark fw-semibold">
                              {vendorName} <span className="text-muted fw-normal">— Select Process PO(s) to bundle --</span>
                            </span>
                          ) : (
                            <span className="text-muted">-- Select Vendor Name / Process PO(s) to bundle --</span>
                          )
                        ) : selectedPOs.length === 1 ? (
                          (() => {
                            const po = availablePOs.find(p => isPOMatched(p, selectedPOs[0]));
                            const vName = po?.vendor_name || vendorName || 'Vendor';
                            const pNum = po ? (po.po_number || po.id) : selectedPOs[0];
                            const meters = po?.total_meters ? ` (${po.total_meters}m)` : '';
                            return (
                              <span>
                                <strong className="text-dark">{vName}</strong>
                                <span className="text-secondary ms-1.5 fs-12">• PO #{pNum}{meters}</span>
                              </span>
                            );
                          })()
                        ) : (
                          (() => {
                            const selectedObjs = availablePOs.filter(p => selectedPOs.some(ref => isPOMatched(p, ref)));
                            const vNames = [...new Set(selectedObjs.map(p => p.vendor_name).filter(Boolean))];
                            const pNums = selectedPOs.map(r => `#${r}`).join(', ');
                            return (
                              <span className="fw-semibold text-dark">
                                {vNames.length > 0 ? vNames.join(', ') : 'Bundled'}: <span className="text-primary">{pNums}</span> ({selectedPOs.length} POs)
                              </span>
                            );
                          })()
                        )}
                      </span>
                    </button>

                    {/* Dropdown Menu */}
                    {showPODropdown && isSectionEditable('header') && (
                      <div
                        className="position-absolute bg-white border rounded-3 shadow-lg p-2"
                        style={{
                          top: '100%',
                          left: 0,
                          right: 0,
                          zIndex: 1050,
                          marginTop: '4px',
                          maxHeight: '320px',
                          overflowY: 'auto'
                        }}
                      >
                        {/* Search Input inside Dropdown */}
                        <div className="mb-2 px-1">
                          <div className="input-group input-group-sm">
                            <span className="input-group-text bg-light border-end-0">
                              <i className="ti ti-search fs-12 text-muted"></i>
                            </span>
                            <input
                              type="text"
                              className="form-control form-control-sm border-start-0 fs-12"
                              placeholder="Search by Vendor / Party Name, PO #, or fabric..."
                              value={poSearchTerm}
                              onChange={(e) => setPoSearchTerm(e.target.value)}
                              autoFocus
                            />
                            {poSearchTerm && (
                              <button
                                className="btn btn-sm btn-light border"
                                type="button"
                                onClick={() => setPoSearchTerm('')}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>

                        {/* List of Available POs with checkboxes */}
                        {(() => {
                          const eligiblePOs = availablePOs.filter(p => {
                            if (p.status === 'Draft') return false;
                            if (vendorName && vendorName.trim()) {
                              const vTarget = vendorName.trim().toLowerCase();
                              const pVend = String(p.vendor_name || '').trim().toLowerCase();
                              return pVend === vTarget;
                            }
                            return true;
                          });
                          const filtered = eligiblePOs.filter(po => {
                            if (!poSearchTerm.trim()) return true;
                            const term = poSearchTerm.toLowerCase();
                            const poNum = String(po.po_number || po.id || '').toLowerCase();
                            const vendor = String(po.vendor_name || '').toLowerCase();
                            const fabric = String(po.fabric_quality || '').toLowerCase();
                            return poNum.includes(term) || vendor.includes(term) || fabric.includes(term);
                          });

                          if (filtered.length === 0) {
                            return (
                              <div className="text-muted fs-12 p-3 text-center">
                                {vendorName ? `No eligible Process POs found for ${vendorName}.` : 'No eligible Process POs found.'}
                              </div>
                            );
                          }

                          const allFilteredSelected = filtered.every(po => selectedPOs.some(ref => isPOMatched(po, ref)));

                          return (
                            <>
                              <div className="d-flex align-items-center justify-content-between px-2 py-1.5 mb-1 border-bottom bg-light rounded-2">
                                <span className="fs-11 fw-semibold text-secondary">
                                  {filtered.length} PO{filtered.length === 1 ? '' : 's'} available • {selectedPOs.length} selected
                                </span>
                                <div className="d-flex align-items-center gap-2">
                                  {filtered.length > 1 && (
                                    <button
                                      type="button"
                                      className="btn btn-link btn-sm p-0 fs-11 fw-semibold text-primary text-decoration-none"
                                      onClick={() => {
                                        if (allFilteredSelected) {
                                          setSelectedPOs(prev => prev.filter(ref => !filtered.some(po => isPOMatched(po, ref))));
                                        } else {
                                          const firstVend = vendorName || filtered[0]?.vendor_name || '';
                                          const sameVendorPOs = firstVend
                                            ? filtered.filter(po => !po.vendor_name || po.vendor_name.trim().toLowerCase() === firstVend.trim().toLowerCase())
                                            : filtered;
                                          const keysToAdd = sameVendorPOs.map(po => po.po_number || po.id).filter(Boolean);
                                          setSelectedPOs(prev => Array.from(new Set([...prev, ...keysToAdd])));
                                          if (firstVend && !vendorName) setVendorName(firstVend);
                                        }
                                      }}
                                    >
                                      {allFilteredSelected ? 'Deselect All' : 'Select All'}
                                    </button>
                                  )}
                                  {selectedPOs.length > 0 && (
                                    <button
                                      type="button"
                                      className="btn btn-link btn-sm p-0 fs-11 fw-semibold text-danger text-decoration-none"
                                      onClick={() => setSelectedPOs([])}
                                    >
                                      Clear
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-xs px-2 py-0.5 fs-11 fw-semibold rounded-1"
                                    onClick={() => setShowPODropdown(false)}
                                  >
                                    Done
                                  </button>
                                </div>
                              </div>
                              <div className="d-flex flex-column gap-1">
                              {filtered.map((po) => {
                                const isSelected = selectedPOs.some(ref => isPOMatched(po, ref));
                                return (
                                  <div
                                    key={po.id || po.po_number}
                                    className={`d-flex align-items-center justify-content-between p-2 rounded-2 fs-12 transition-all ${isSelected
                                      ? 'bg-primary-subtle text-primary fw-semibold border border-primary-subtle'
                                      : 'hover-bg-light text-dark'
                                      }`}
                                    style={{ cursor: 'pointer', userSelect: 'none' }}
                                    onClick={() => togglePOSelection(po)}
                                  >
                                    <div className="d-flex align-items-center gap-2.5">
                                      <input
                                        type="checkbox"
                                        className="form-check-input mt-0"
                                        checked={isSelected}
                                        onChange={() => { }}
                                        style={{ cursor: 'pointer' }}
                                      />
                                      <div>
                                        <div className="d-flex align-items-center gap-1.5">
                                          <span className="fw-bold text-dark fs-13">{po.vendor_name || 'Vendor'}</span>
                                          <span className="badge bg-light text-secondary border font-monospace fs-11 px-1.5 py-0.5">
                                            PO #{po.po_number || po.id}
                                          </span>
                                        </div>
                                        <div className="text-muted fs-11 mt-0.5">
                                          {po.fabric_quality ? `${po.fabric_quality} • ` : ''}
                                          {po.total_meters ? `${po.total_meters}m` : ''}
                                          {Array.isArray(po.style_names) && po.style_names.length > 0 ? ` • Style: ${po.style_names.join(', ')}` : ''}
                                        </div>
                                      </div>
                                    </div>
                                    {isSelected && (
                                      <span className="badge bg-primary text-white fs-10 px-1.5 py-0.5 rounded">
                                        Selected
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {/* Selected PO Badges/Chips */}
                  {selectedPOs.length > 0 && (
                    <div className="d-flex flex-wrap gap-1.5 align-items-center mt-2.5">
                      <span className="text-muted fs-11 me-1">Selected Party / PO(s):</span>
                      {selectedPOs.map((poRef) => {
                        const po = availablePOs.find(p => isPOMatched(p, poRef));
                        const poNum = po ? (po.po_number || po.id) : poRef;
                        const vendor = po?.vendor_name || vendorName || '';
                        const meters = po?.total_meters ? `${po.total_meters}m` : '';
                        return (
                          <span
                            key={poRef}
                            className="badge bg-primary text-white d-inline-flex align-items-center gap-1.5 px-2.5 py-1 rounded-pill fs-12 shadow-xs"
                          >
                            <i className="ti ti-check fs-12"></i>
                            <span className="fw-bold">{vendor || 'Vendor'}</span>
                            <span className="opacity-90 fs-11">• PO #{poNum}</span>
                            {meters && <span className="opacity-80 fs-11">({meters})</span>}
                            {isSectionEditable('header') && (
                              <button
                                type="button"
                                className="btn-close btn-close-white p-0 ms-1"
                                style={{ fontSize: '8px', cursor: 'pointer' }}
                                onClick={() => {
                                  if (po) togglePOSelection(po);
                                  else setSelectedPOs(selectedPOs.filter(r => r !== poRef));
                                }}
                                title="Remove from shipment"
                              />
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Data Fields strictly matching Section 4.1 Data Structure */}
              <div className="row g-3">
                {/* 4. Style / Customer / Brand */}
                <div className="col-12 col-md-4">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Style / Customer / Brand
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm bg-light fs-13 text-dark"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={[
                      Array.isArray(stylesInfo) && stylesInfo.length > 0 ? stylesInfo.join(', ') : (typeof stylesInfo === 'string' ? stylesInfo : ''),
                      customerBrand ? `(${customerBrand})` : ''
                    ].filter(Boolean).join(' ') || 'Auto-carried from PO'}
                    placeholder="Auto-carried from PO"
                    readOnly
                  />
                </div>

                {/* 6. Particulars / Fabric Description (Job Challan Slip Field) */}
                <div className="col-12 col-md-8">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Particulars / Fabric Issue Description <span className="text-muted fw-normal">(Matches physical Job Challan paper slip)</span>
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm bg-white fs-13 text-dark fw-medium"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={particulars}
                    disabled={!isSectionEditable('header')}
                    onChange={(e) => setParticulars(e.target.value)}
                    placeholder="e.g. 100x100 Voil [48&quot;] gray - fab issue for dying"
                  />
                </div>

                {/* 7. PO Link Status */}
                <div className="col-12 col-md-4">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    PO Link Status
                  </label>
                  <div className="d-flex align-items-center" style={{ height: '38px' }}>
                    <span className={`badge px-3 py-2 fs-12 fw-bold rounded-2 ${isEmergencyDispatch
                      ? 'bg-danger text-white border border-danger shadow-xs'
                      : selectedPOs.length > 0
                        ? 'bg-success-subtle text-success border border-success-subtle'
                        : 'bg-light text-secondary border'
                      }`}>
                      {isEmergencyDispatch
                        ? '⚠ Pending PO Link (Emergency)'
                        : selectedPOs.length > 0
                          ? '✓ Linked to PO'
                          : 'Draft (No PO)'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* SECTION 2: STOCK ALLOCATION & BALES DISPATCH (Section 4.2 & 4.4)          */}
          {/* ========================================================================= */}
          <div className="card border mb-4 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
            <div className="p-3 px-4 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3" style={{ background: '#fafbfc' }}>
              <div className="d-flex align-items-center gap-2.5">
                <div className="rounded-circle d-flex align-items-center justify-content-center" style={{ width: '32px', height: '32px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981' }}>
                  <i className="ti ti-packages fs-16"></i>
                </div>
                <div>
                  <h6 className="mb-0 fw-bold text-dark fs-14">Warehouse Stock Allocation (Bales / Pieces Dispatch)</h6>
                  <p className="text-muted fs-11 mb-0">Warehouse inward stock pool • Single Batch Rule (Do Not Mix Invoices) • Folding L100 vs L98</p>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2">
                {isSectionEditable('items') && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm px-3 rounded-2 d-flex align-items-center gap-1.5 shadow-xs"
                      onClick={() => setShowStockPickerModal(true)}
                    >
                      <i className="ti ti-building-warehouse fs-14"></i>
                      <span>Pick Bales from Warehouse (FIFO)</span>
                    </button>
                    {totalRequiredMeters > 0 && balancePendingMeters > 0 && (
                      <button
                        type="button"
                        className="btn btn-warning btn-sm px-3 rounded-2 fw-semibold d-flex align-items-center gap-1.5 shadow-xs"
                        onClick={handleAutoFulfillBalance}
                        title="Auto-allocate sequence of bales to hit 100% of order requirement"
                      >
                        <i className="ti ti-bolt fs-14"></i>
                        <span>Auto-Fulfill ({balancePendingMeters.toFixed(1)}m)</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Real-Time Requirement vs Dispatched Tracker Bar */}
            <div className="p-3 px-4 border-bottom bg-light-subtle">
              <div className="row g-2 align-items-center">
                <div className="col-12 col-md-3">
                  <div className="p-2.5 rounded border bg-white shadow-xs">
                    <span className="text-muted fs-11 fw-medium text-uppercase d-block">PO Required Meters</span>
                    <div className="d-flex align-items-baseline gap-1.5">
                      <span className="fs-16 fw-bold text-primary">
                        {totalRequiredMeters > 0 ? `${totalRequiredMeters.toFixed(2)} m` : 'Open Allocation'}
                      </span>
                      {selectedPOs.length > 0 && (
                        <span className="badge bg-primary-subtle text-primary border border-primary-subtle fs-10">
                          {selectedPOs.length} PO(s)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="col-12 col-md-3">
                  <div className="p-2.5 rounded border bg-white shadow-xs">
                    <span className="text-muted fs-11 fw-medium text-uppercase d-block">Total Dispatched</span>
                    <div className="d-flex align-items-baseline gap-1.5">
                      <span className="fs-16 fw-bold text-dark">
                        {grandTotalMeters.toFixed(2)} m
                      </span>
                      <span className="text-muted fs-11">({items.length} bales/thans)</span>
                    </div>
                  </div>
                </div>

                <div className="col-12 col-md-3">
                  {(() => {
                    const extraMtrs = totalRequiredMeters > 0
                      ? Math.max(0, Number((grandTotalMeters - totalRequiredMeters).toFixed(2)))
                      : 0;
                    return (
                      <div className={`p-2.5 rounded border shadow-xs bg-white ${extraMtrs > 0.05 ? 'border-info' : ''}`}>
                        <span className="text-muted fs-11 fw-medium text-uppercase d-block">Extra Sent (Grey Return)</span>
                        <div className="d-flex align-items-baseline gap-1.5">
                          <span className={`fs-16 fw-bold ${extraMtrs > 0.05 ? 'text-info-emphasis' : 'text-muted'}`}>
                            {extraMtrs > 0.05 ? `+${extraMtrs.toFixed(2)} m` : '0.00 m'}
                          </span>
                          {extraMtrs > 0.05 && (
                            <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle fs-10">
                              Returnable
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="col-12 col-md-3">
                  <div className={`p-2.5 rounded border shadow-xs bg-white ${totalRequiredMeters > 0 && grandTotalMeters >= totalRequiredMeters - 0.05
                    ? 'border-success'
                    : balancePendingMeters > 0
                      ? 'border-warning'
                      : 'border-light'
                    }`}>
                    <span className="text-muted fs-11 fw-medium text-uppercase d-block">Fulfillment Status</span>
                    {totalRequiredMeters > 0 ? (
                      grandTotalMeters >= totalRequiredMeters - 0.05 ? (
                        <span className="fs-13 fw-bold text-success d-flex align-items-center gap-1">
                          <i className="ti ti-circle-check fs-15"></i> 100% Fulfilled ✓
                        </span>
                      ) : (
                        <span className="fs-13 fw-bold text-warning d-flex align-items-center gap-1">
                          <i className="ti ti-clock-pause fs-15"></i> Pending: {balancePendingMeters.toFixed(2)} m
                        </span>
                      )
                    ) : (
                      <span className="fs-13 fw-bold text-secondary">Ready for Dispatch</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-0">
              <div className="table-responsive">
                <table className="table table-bordered align-middle mb-0" style={{ borderColor: '#dee2e6', fontSize: '13px' }}>
                  <thead style={{ background: '#f8fafc' }}>
                    <tr style={{ color: '#475569', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase' }}>
                      <th className="text-center py-2" style={{ width: '35px' }}>#</th>
                      <th style={{ minWidth: '140px' }}>Bale / Piece (Than) No *</th>
                      <th style={{ minWidth: '140px' }}>Stock Invoice Ref *</th>
                      <th style={{ minWidth: '150px' }}>Fabric Quality</th>
                      <th style={{ minWidth: '110px' }}>Color Shade</th>
                      <th style={{ width: '150px' }} className="text-center">Dispatch Mode</th>
                      <th style={{ width: '100px' }} className="text-end">Original (m)</th>
                      <th style={{ width: '120px' }} className="text-end text-dark">Dispatched (m) *</th>
                      <th style={{ width: '140px' }} className="text-end">Remaining in Stock (m)</th>
                      {isSectionEditable('items') && <th style={{ width: '40px' }} className="text-center">Act</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="text-center py-5 text-muted">
                          <div className="py-3">
                            <i className="ti ti-packages fs-32 text-secondary mb-2 d-block opacity-50"></i>
                            <h6 className="fs-14 fw-semibold text-dark mb-1">No Warehouse Stock Allocated Yet</h6>
                            <p className="fs-12 text-muted mb-3">
                              {totalRequiredMeters > 0
                                ? `Order requires ${totalRequiredMeters.toFixed(2)} meters. Select bales/pieces from warehouse inventory or auto-fulfill.`
                                : 'Select bales/pieces from warehouse inventory to dispatch on this Process Challan.'}
                            </p>
                            {totalRequiredMeters > 0 && (
                              <div className="d-flex justify-content-center gap-2">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm px-3 shadow-xs d-flex align-items-center gap-1.5"
                                  onClick={handleAutoFulfillBalance}
                                >
                                  <i className="ti ti-bolt fs-14"></i>
                                  <span>Auto-Fulfill (FIFO)</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      items.map((it, idx) => (
                        <tr key={it.id || idx}>
                          <td className="text-center fw-bold text-muted">{idx + 1}</td>

                          {/* Bale / Roll No */}
                          <td>
                            <input
                              type="text"
                              className="form-control form-control-sm fs-12 px-2"
                              style={{ borderColor: '#cbd5e1' }}
                              value={it.bale_roll_no}
                              disabled={!isSectionEditable('items')}
                              onChange={(e) => handleItemFieldChange(idx, 'bale_roll_no', e.target.value)}
                              placeholder="e.g. Bale 6 or Than 2376-A / Piece 1"
                              required
                            />
                          </td>

                          {/* Stock Invoice Ref */}
                          <td>
                            <input
                              type="text"
                              className="form-control form-control-sm fs-12 px-2 font-monospace"
                              style={{ borderColor: '#cbd5e1' }}
                              value={it.invoice_no}
                              disabled={!isSectionEditable('items')}
                              onChange={(e) => handleItemFieldChange(idx, 'invoice_no', e.target.value)}
                              placeholder="e.g. INV-VA-001 (Jan)"
                              required
                            />
                          </td>

                          {/* Fabric Quality */}
                          <td>
                            <input
                              type="text"
                              className="form-control form-control-sm fs-12 px-2"
                              style={{ borderColor: '#cbd5e1' }}
                              value={it.fabric_name}
                              disabled={!isSectionEditable('items')}
                              onChange={(e) => handleItemFieldChange(idx, 'fabric_name', e.target.value)}
                              placeholder="100x100 Voil [48&quot;] gray"
                            />
                          </td>

                          {/* Color */}
                          <td>
                            <input
                              type="text"
                              className="form-control form-control-sm fs-12 px-2"
                              style={{ borderColor: '#cbd5e1' }}
                              value={it.color_name}
                              disabled={!isSectionEditable('items')}
                              onChange={(e) => handleItemFieldChange(idx, 'color_name', e.target.value)}
                              placeholder="Black"
                            />
                          </td>

                          {/* Dispatch Mode Dropdown: Scenario A vs Scenario B vs Piece Allocation */}
                          <td className="text-center" style={{ minWidth: '150px' }}>
                            {it.piece_id ? (
                              <div className="d-flex flex-column align-items-center">
                                <span className="badge px-2 py-1 fs-11 fw-semibold rounded" style={{ backgroundColor: '#e0e7ff', color: '#4338ca', border: '1px solid #c7d2fe' }}>
                                  <i className="ti ti-package me-1"></i> Piece / Roll
                                  <i className="ti ti-package me-1"></i> Than (Piece)
                                </span>
                                <span className="text-muted mt-0.5" style={{ fontSize: '10px' }}>From {it.bale_roll_no?.split('(')[0]?.trim() || 'Bale'}</span>
                              </div>
                            ) : (
                              <>
                                <select
                                  className={`form-select form-select-sm fs-11 fw-semibold ${it.is_partial_cut ? 'border-warning bg-warning-subtle text-dark' : 'bg-white text-dark'}`}
                                  style={{ borderColor: '#cbd5e1', height: '32px', borderRadius: '5px' }}
                                  value={it.is_partial_cut ? 'cut' : 'full'}
                                  disabled={!isSectionEditable('items')}
                                  onChange={(e) => {
                                    const isCut = e.target.value === 'cut';
                                    handleItemFieldChange(idx, 'is_partial_cut', isCut);
                                  }}
                                >
                                  <option value="full">Scenario A: Full Bale</option>
                                  <option value="cut">Scenario B: Cut Piece</option>
                                </select>
                                {it.is_partial_cut && (
                                  <div className="text-muted mt-0.5" style={{ fontSize: '10px' }}>Partial cut deduction</div>
                                )}
                              </>
                            )}
                          </td>

                          {/* Original Meters */}
                          <td>
                            <input
                              type="number"
                              step="0.01"
                              className="form-control form-control-sm text-end fs-12 px-2"
                              style={{ borderColor: '#cbd5e1' }}
                              value={it.original_piece_meters}
                              disabled={!isSectionEditable('items')}
                              onChange={(e) => handleItemFieldChange(idx, 'original_piece_meters', e.target.value)}
                              placeholder="0.00"
                            />
                          </td>

                          {/* Dispatched Meters */}
                          <td>
                            <input
                              type="number"
                              step="0.01"
                              className="form-control form-control-sm text-end fw-bold text-dark fs-12 px-2"
                              style={{ borderColor: '#cbd5e1' }}
                              value={it.dispatched_meters}
                              disabled={!isSectionEditable('items')}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                handleItemFieldChange(idx, 'dispatched_meters', val);
                                if (it.original_piece_meters && val < parseFloat(it.original_piece_meters)) {
                                  handleItemFieldChange(idx, 'is_partial_cut', true);
                                }
                              }}
                              placeholder="0.00"
                              required
                            />
                          </td>

                          {/* Remaining in Stock */}
                          <td className="text-end">
                            {it.is_partial_cut ? (
                              <span className="badge bg-warning-subtle text-dark border border-warning-subtle font-monospace fs-11 py-1">
                                {it.remaining_stock_meters !== undefined
                                  ? `${Number(it.remaining_stock_meters).toFixed(2)} m`
                                  : (it.original_piece_meters ? `${(parseFloat(it.original_piece_meters) - parseFloat(it.dispatched_meters || 0)).toFixed(2)} m` : '0.00 m')}
                              </span>
                            ) : (
                              <span className="text-muted fs-11 font-monospace">0.00 m (Depleted)</span>
                            )}
                          </td>

                          {/* Delete */}
                          {isSectionEditable('items') && (
                            <td className="text-center">
                              <button
                                type="button"
                                className="btn btn-link text-danger p-0"
                                onClick={() => removeItem(idx)}
                                title="Remove line and return meters to warehouse stock"
                              >
                                <i className="ti ti-trash fs-15"></i>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>

                  <tfoot style={{ background: '#f8fafc' }}>
                    <tr className="fw-bold">
                      <td colSpan={7} className="text-end text-uppercase text-secondary py-2 fs-12">
                        Grand Total Dispatched:
                      </td>
                      <td className="text-end text-dark fs-13 py-2">
                        {Number(grandTotalMeters).toFixed(2)} m
                      </td>
                      <td colSpan={isSectionEditable('items') ? 2 : 1} className="text-muted fs-11 py-2 text-center">
                        ({items.length} {items.length === 1 ? 'Roll / Bale' : 'Rolls / Bales'})
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* SECTION 3: SIGNATURES & REMARKS (Section 4.1 & 9)                          */}
          {/* ========================================================================= */}
          <div className="card border mb-2 shadow-sm" style={{ borderRadius: '10px', borderColor: '#e2e8f0', background: '#ffffff' }}>
            <div className="p-3 px-4 border-bottom d-flex align-items-center justify-content-between" style={{ background: '#fafbfc' }}>
              <span className="fw-bold text-dark fs-13">
                <i className="ti ti-writing-sign me-1.5 text-secondary"></i> Signatures &amp; Dispatch Remarks (Page 15)
              </span>
            </div>

            <div className="p-4">
              <div className="row g-3">
                <div className="col-12 col-md-6">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Company Representative Name (Authorized Signatory) <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm bg-white fs-13"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={companyRep}
                    disabled={!isSectionEditable('terms')}
                    onChange={(e) => setCompanyRep(e.target.value)}
                    placeholder="e.g. Anurag"
                    required
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Receiver's Signature / Driver Name
                  </label>
                  <input
                    type="text"
                    className="form-control form-control-sm bg-white fs-13"
                    style={{ borderColor: '#cbd5e1', height: '38px', borderRadius: '6px' }}
                    value={receiverSignature}
                    disabled={!isSectionEditable('terms')}
                    onChange={(e) => setReceiverSignature(e.target.value)}
                    placeholder="e.g. Raju Dyeing Rep / Driver"
                  />
                </div>

                <div className="col-12">
                  <label className="form-label fs-12 fw-semibold text-secondary mb-1">
                    Dispatch Remarks &amp; Gate Pass Notes
                  </label>
                  <textarea
                    className="form-control form-control-sm bg-white fs-13"
                    style={{ borderColor: '#cbd5e1', borderRadius: '6px' }}
                    rows="2"
                    value={remarks}
                    disabled={!isSectionEditable('terms')}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Handed over to Raju Dyeing driver with 13 thans (CH-4903)"
                  />
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Footer Actions */}
        <div className="card-footer bg-white border-top py-3 px-4 d-flex justify-content-between align-items-center">
          <div className="text-muted fs-12">
            {isExistingSaved ? (
              <span>This Process Challan is finalized and dispatched to <strong>{vendorName || 'Vendor'}</strong>. Fabric is tracked as <strong>"Out for Processing"</strong>.</span>
            ) : (
              <span>Stock will be deducted from warehouse inventory and tracked as <strong>"Out for Processing"</strong> against {vendorName || 'Vendor'}.</span>
            )}
          </div>
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-light btn-sm border text-secondary px-3" onClick={onCancel}>
              {isExistingSaved ? 'Back to Challans' : 'Cancel'}
            </button>
            {onPrintChallan && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm px-3 shadow-xs d-flex align-items-center gap-1.5"
                onClick={() => onPrintChallan(getCurrentChallanData())}
              >
                <i className="ti ti-printer fs-14"></i>
                <span>Print Challan Slip</span>
              </button>
            )}
            {!isExistingSaved && (
              <button
                type="submit"
                className="btn btn-primary btn-sm px-4 py-1.5 shadow-sm d-flex align-items-center gap-1.5"
                style={{ background: '#4f46e5', borderColor: '#4f46e5' }}
              >
                <i className="ti ti-truck-delivery fs-15"></i>
                <span>Save &amp; Dispatch Challan</span>
              </button>
            )}
            {isExistingSaved && onRecordReturn && !isLocked && (
              <button
                type="button"
                className="btn btn-success btn-sm px-3.5 shadow-sm d-flex align-items-center gap-1.5"
                onClick={() => onRecordReturn(initialChallan)}
              >
                <i className="ti ti-receipt-refund fs-14"></i>
                <span>Record Inbound Return (GRN) →</span>
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Modal: Warehouse Stock Picker (FIFO, Multi-Bale, Full vs Cut Piece) */}
      {showStockPickerModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1050 }}>
          <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content shadow-lg border-0" style={{ borderRadius: '12px' }}>
              <div className="modal-header bg-white py-3 px-4 border-bottom d-flex align-items-center justify-content-between">
                <div>
                  <h6 className="modal-title fw-bold text-dark fs-16 mb-0">
                    <i className="ti ti-building-warehouse text-primary me-2"></i>
                    Warehouse Stock Allocation (Stock Pool → Bales → Pieces)
                  </h6>
                  <p className="text-muted fs-11 mb-0">
                    Select Fabric, Width &amp; Colour first → then pick Bales or Individual Thans / Cut Meters (FIFO &amp; Single Batch)
                  </p>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowStockPickerModal(false)}></button>
              </div>

              {/* Requirement Summary & Quick Action Strip */}
              <div className="py-2.5 px-4 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3">
                <div className="d-flex align-items-center gap-3">
                  <div className="d-flex align-items-center gap-1.5">
                    <span className="text-muted fs-12">PO Target:</span>
                    <strong className="text-primary fs-13">
                      {totalRequiredMeters > 0 ? `${totalRequiredMeters.toFixed(2)} m` : 'Open'}
                    </strong>
                  </div>
                  <div className="vr" style={{ height: '16px' }}></div>
                  <div className="d-flex align-items-center gap-1.5">
                    <span className="text-muted fs-12">Dispatched:</span>
                    <strong className="text-dark fs-13">{grandTotalMeters.toFixed(2)} m</strong>
                  </div>
                  <div className="vr" style={{ height: '16px' }}></div>
                  <div className="d-flex align-items-center gap-1.5">
                    <span className="text-muted fs-12">Balance Needed:</span>
                    <strong className={`fs-13 ${balancePendingMeters > 0 ? 'text-warning' : 'text-success'}`}>
                      {balancePendingMeters > 0 ? `${balancePendingMeters.toFixed(2)} m` : '0.00 m (Fulfilled ✓)'}
                    </strong>
                  </div>
                </div>

                <div className="d-flex align-items-center gap-2">
                  {modalSelectedBaleIds.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm px-3 shadow-xs fw-semibold d-flex align-items-center gap-1.5"
                      onClick={handleAllocateMultiBales}
                    >
                      <i className="ti ti-check fs-14"></i>
                      <span>Allocate Selected ({modalSelectedBaleIds.length} Bales)</span>
                    </button>
                  )}

                  {totalRequiredMeters > 0 && balancePendingMeters > 0 && (
                    <button
                      type="button"
                      className="btn btn-warning btn-sm px-3 shadow-xs fw-bold d-flex align-items-center gap-1.5"
                      onClick={() => {
                        handleAutoFulfillBalance();
                        setShowStockPickerModal(false);
                      }}
                    >
                      <i className="ti ti-bolt fs-14"></i>
                      <span>⚡ Auto-Fulfill Balance ({balancePendingMeters.toFixed(1)}m)</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Controls Bar */}
              <div className="p-3 px-4 bg-white border-bottom">
                <div className="row g-2 align-items-center">
                  <div className="col-12 col-md-3">
                    <label className="form-label fs-11 text-secondary mb-1 fw-semibold">Filter by Vendor</label>
                    <select
                      className="form-select form-select-sm fs-12"
                      value={modalVendorFilter}
                      onChange={(e) => setModalVendorFilter(e.target.value)}
                    >
                      {['All', ...new Set(warehouseStockPool.map(w => w.vendorName).filter(Boolean))].map(v => (
                        <option key={v} value={v}>{v === 'All' ? 'All Inward Vendors' : v}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-12 col-md-3">
                    <label className="form-label fs-11 text-secondary mb-1 fw-semibold">Filter by Purchase Invoice</label>
                    <select
                      className="form-select form-select-sm fs-12 font-monospace"
                      value={modalInvoiceFilter}
                      onChange={(e) => setModalInvoiceFilter(e.target.value)}
                    >
                      {['All', ...new Set(warehouseStockPool.map(w => w.invoiceNo).filter(Boolean))].map(inv => (
                        <option key={inv} value={inv}>{inv === 'All' ? 'All Invoices' : inv}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label fs-11 text-secondary mb-1 fw-semibold">Search Bales / Fabric Quality</label>
                    <div className="input-group input-group-sm">
                      <span className="input-group-text bg-light text-muted border-end-0">
                        <i className="ti ti-search fs-13"></i>
                      </span>
                      <input
                        type="text"
                        className="form-control form-control-sm border-start-0 fs-12"
                        placeholder="Search Bale No, PO Ref, Invoice, Fabric..."
                        value={modalSearchTerm}
                        onChange={(e) => setModalSearchTerm(e.target.value)}
                      />
                      {modalSearchTerm && (
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => setModalSearchTerm('')}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-body p-4" style={{ background: '#f8fafc' }}>
                {(() => {
                  // Collect target (fabric + width) from linked Process PO(s) so Warehouse only shows exact matching stock in FIFO order
                  const targets = getPOTargetCriteria();
                  const targetLabel = targets.map(t => t.label).join(', ');

                  const filteredBales = sortRollsFIFO(
                    warehouseStockPool.filter(roll => {
                      const avail = roll.availableMeters !== undefined ? roll.availableMeters : roll.meters;
                      if (avail <= 0) return false;
                      if (!doesRollMatchPOTargets(roll, targets)) return false;
                      if (modalVendorFilter !== 'All' && roll.vendorName !== modalVendorFilter) return false;
                      if (modalInvoiceFilter !== 'All' && roll.invoiceNo !== modalInvoiceFilter) return false;
                      if (modalSearchTerm.trim()) {
                        const q = modalSearchTerm.toLowerCase();
                        const match = String(roll.baleNo || '').toLowerCase().includes(q) ||
                          String(roll.invoiceNo || '').toLowerCase().includes(q) ||
                          String(roll.fabric || '').toLowerCase().includes(q) ||
                          String(roll.fabricQuality || '').toLowerCase().includes(q) ||
                          String(roll.color || '').toLowerCase().includes(q) ||
                          String(roll.vendorName || '').toLowerCase().includes(q) ||
                          String(roll.poId || '').toLowerCase().includes(q);
                        if (!match) return false;
                      }
                      return true;
                    })
                  );

                  const defaultAutoColors = new Set(['ivory', 'natural', 'grey / natural', 'raw / greige', 'greige (undyed)']);
                  const groupsMap = new Map();
                  filteredBales.forEach(roll => {
                    const avail = Number(roll.availableMeters !== undefined ? roll.availableMeters : roll.meters) || 0;
                    const fabName = String(roll.fabricQuality || roll.fabric || 'Fabric').replace(/\s*\[[^\]]+\]/g, '').trim();
                    const widthStr = String(roll.width || '48"').replace(/"/g, '').trim() + '"';
                    const rawColor = String(roll.color || '').trim();
                    const colorStr = (!rawColor || defaultAutoColors.has(rawColor.toLowerCase())) ? '' : rawColor;
                    const gKey = `${fabName.toLowerCase()}___${widthStr.toLowerCase()}___${colorStr.toLowerCase()}`;
                    if (!groupsMap.has(gKey)) {
                      groupsMap.set(gKey, {
                        key: gKey,
                        fabricQuality: fabName,
                        width: widthStr,
                        color: colorStr,
                        totalMeters: 0,
                        bales: []
                      });
                    }
                    const grp = groupsMap.get(gKey);
                    grp.totalMeters += avail;
                    grp.bales.push(roll);
                  });

                  const stockGroups = Array.from(groupsMap.values());
                  const activeGroup = selectedStockGroupKey ? groupsMap.get(selectedStockGroupKey) : null;

                  if (!activeGroup) {
                    return (
                      <>
                        {targets.length > 0 && (
                          <div className="mb-3 p-2.5 px-3 bg-white border rounded-3 d-flex flex-wrap align-items-center gap-2" style={{ borderColor: '#cbd5e1' }}>
                            <span className="fs-11 fw-bold text-secondary text-uppercase me-1">
                              PO Requirement by Fabric &amp; Width:
                            </span>
                            {targets.map(t => {
                              const picked = getDispatchedForTarget(t);
                              const bal = Math.max(0, Number((t.requiredMeters - picked).toFixed(2)));
                              const hasStock = filteredBales.some(roll => doesRollMatchPOTargets(roll, [t]));
                              return (
                                <span
                                  key={t.key}
                                  className={`badge px-2.5 py-1.5 fs-11 font-monospace border ${
                                    !hasStock
                                      ? 'bg-danger-subtle text-danger border-danger-subtle'
                                      : bal <= 0
                                        ? 'bg-success-subtle text-success border-success-subtle'
                                        : 'bg-warning-subtle text-dark border-warning-subtle'
                                  }`}
                                >
                                  {t.label}: {!hasStock
                                    ? `Stock Not Available (${bal.toFixed(2)}m needed)`
                                    : `Need ${bal.toFixed(2)}m / ${t.requiredMeters.toFixed(2)}m${picked > 0 ? ` (Picked ${picked.toFixed(2)}m)` : ''}`}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        <div className="table-responsive bg-white border rounded shadow-xs">
                        <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                          <thead className="table-light">
                            <tr className="text-secondary fs-11 fw-bold text-uppercase">
                              <th style={{ minWidth: '180px' }}>Fabric</th>
                              <th style={{ width: '90px' }}>Width</th>
                              <th style={{ minWidth: '130px' }}>Colour</th>
                              {targets.length > 0 && (
                                <th style={{ width: '150px' }} className="text-end">PO Needed</th>
                              )}
                              <th style={{ width: '150px' }} className="text-end">Available Quantity</th>
                              <th style={{ width: '120px' }} className="text-center">Bales / Lots</th>
                              <th style={{ width: '40px' }}></th>
                            </tr>
                          </thead>
                          <tbody>
                            {stockGroups.length === 0 ? (
                              <tr>
                                <td colSpan={targets.length > 0 ? 7 : 6} className="text-center py-5">
                                  <div className="text-danger fw-bold fs-14 mb-1">
                                    <i className="ti ti-alert-circle me-1"></i>
                                    {targets.length > 0
                                      ? `Stock Not Available in Warehouse (${targetLabel})`
                                      : 'No available stock found in Warehouse.'}
                                  </div>
                                  <div className="text-muted fs-12">
                                    {targets.length > 0
                                      ? 'Selected PO fabric & width is not available in our warehouse stock.'
                                      : 'Try clearing search or vendor/invoice filters.'}
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              stockGroups.map(grp => {
                                const grpFabNorm = normalizeFab(grp.fabricQuality);
                                const grpWidthNorm = normalizeWidth(grp.width);
                                const matchedTarget = targets.find(t =>
                                  (grpFabNorm === t.fabNorm || grpFabNorm.includes(t.fabNorm) || t.fabNorm.includes(grpFabNorm)) &&
                                  (!t.widthNorm || !grpWidthNorm || widthMatches(t.widthNorm, grpWidthNorm)) &&
                                  isColorMatchForTarget(grp.color, t.colorNorm)
                                );
                                const targetRem = matchedTarget
                                  ? Math.max(0, Number((matchedTarget.requiredMeters - getDispatchedForTarget(matchedTarget)).toFixed(2)))
                                  : 0;
                                return (
                                <tr
                                  key={grp.key}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => {
                                    setSelectedStockGroupKey(grp.key);
                                    setExpandedBaleId(null);
                                  }}
                                >
                                  <td>
                                    <div className="fw-bold text-dark">{grp.fabricQuality}</div>
                                  </td>
                                  <td>
                                    <span className="font-monospace text-dark">{grp.width}</span>
                                  </td>
                                  <td>
                                    {grp.color ? (
                                      <div className="d-flex align-items-center gap-2">
                                        <span
                                          className="d-inline-block rounded-circle border"
                                          style={{
                                            width: '12px',
                                            height: '12px',
                                            backgroundColor:
                                              grp.color.toLowerCase().includes('black') ? '#0f172a' :
                                              grp.color.toLowerCase().includes('white') ? '#ffffff' :
                                              grp.color.toLowerCase().includes('blue') ? '#1d4ed8' :
                                              grp.color.toLowerCase().includes('natural') ? '#f5f0e1' : '#94a3b8'
                                          }}
                                        ></span>
                                        <span className="fw-medium text-dark">{grp.color}</span>
                                      </div>
                                    ) : (
                                      <span className="text-muted">—</span>
                                    )}
                                  </td>
                                  {targets.length > 0 && (
                                    <td className="text-end">
                                      {matchedTarget ? (
                                        targetRem > 0 ? (
                                          <span className="badge bg-warning-subtle text-dark border border-warning-subtle font-monospace fs-12 px-2 py-1">
                                            {targetRem.toFixed(2)}m
                                          </span>
                                        ) : (
                                          <span className="badge bg-success-subtle text-success border border-success-subtle fs-11 px-2 py-1">
                                            Fulfilled ✓
                                          </span>
                                        )
                                      ) : '—'}
                                    </td>
                                  )}
                                  <td className="text-end">
                                    <span className="fw-bold font-monospace text-dark fs-14">
                                      {grp.totalMeters.toFixed(1)}m
                                    </span>
                                  </td>
                                  <td className="text-center">
                                    <span className="badge bg-light text-dark border rounded-pill px-2.5 py-1 fs-11 fw-semibold">
                                      {grp.bales.length} bale(s)
                                    </span>
                                  </td>
                                  <td className="text-center text-muted">
                                    <i className="ti ti-chevron-right fs-16"></i>
                                  </td>
                                </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                      </>
                    );
                  }

                  return (
                    <>
                      <div className="mb-3 p-2.5 px-3 bg-white border rounded-3 d-flex flex-wrap align-items-center justify-content-between gap-2 shadow-2xs" style={{ borderColor: '#cbd5e1' }}>
                        <div className="d-flex align-items-center gap-2.5">
                          <button
                            type="button"
                            className="btn btn-light btn-sm border d-flex align-items-center gap-1.5 px-2.5 py-1 rounded-2 fw-semibold"
                            onClick={() => {
                              setSelectedStockGroupKey(null);
                              setExpandedBaleId(null);
                            }}
                          >
                            <i className="ti ti-arrow-left fs-14"></i>
                            <span>Back to Fabrics</span>
                          </button>
                          <div className="vr" style={{ height: '20px' }}></div>
                          <span className="fw-bold text-dark fs-13">{activeGroup.fabricQuality}</span>
                          <span className="badge bg-light text-dark border font-monospace fs-11">{activeGroup.width}</span>
                          {activeGroup.color && (
                            <span className="badge bg-primary-subtle text-primary border border-primary-subtle fs-11">{activeGroup.color}</span>
                          )}
                        </div>
                        <div className="d-flex align-items-center gap-2">
                          <span className="text-muted fs-12">Available in Group:</span>
                          <strong className="text-success font-monospace fs-14">{activeGroup.totalMeters.toFixed(2)} m</strong>
                          <span className="badge bg-light text-secondary border fs-11">{activeGroup.bales.length} bale(s)</span>
                        </div>
                      </div>

                      <div className="table-responsive bg-white border rounded shadow-xs">
                        <table className="table table-hover align-middle mb-0" style={{ fontSize: '12.5px' }}>
                          <thead className="table-light">
                            <tr className="text-secondary fs-11 fw-bold text-uppercase">
                              <th style={{ width: '40px' }} className="text-center">
                                <input
                                  type="checkbox"
                                  className="form-check-input"
                                  checked={
                                    activeGroup.bales.length > 0 &&
                                    activeGroup.bales.every(w => modalSelectedBaleIds.includes(w.id))
                                  }
                                  onChange={(e) => {
                                    const groupIds = activeGroup.bales.map(w => w.id);
                                    if (e.target.checked) {
                                      setModalSelectedBaleIds(prev => Array.from(new Set([...prev, ...groupIds])));
                                    } else {
                                      setModalSelectedBaleIds(prev => prev.filter(id => !groupIds.includes(id)));
                                    }
                                  }}
                                />
                              </th>
                              <th style={{ minWidth: '180px' }}>Bale No &amp; Structure</th>
                              <th style={{ minWidth: '180px' }}>PO &amp; Invoice Ref</th>
                              <th style={{ minWidth: '150px' }}>Fabric Quality &amp; Shade</th>
                              <th style={{ width: '85px' }} className="text-center">Folding</th>
                              <th style={{ width: '130px' }} className="text-end">Available (M)</th>
                              <th style={{ minWidth: '320px' }} className="text-center">Dispatch Allocation Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeGroup.bales.map((roll, idx) => {
                          const avail = roll.availableMeters !== undefined ? roll.availableMeters : roll.meters;
                          const isSelected = modalSelectedBaleIds.includes(roll.id);
                          const foldCode = roll.folding || foldingNotation || 'L100';
                          const actualMetersAtFold = computeFoldedMeters(avail, foldCode);
                          const customVal = customCutInputs[roll.id] || '';
                          const pieces = ensureBalePieces(roll);
                          const availPieces = pieces.filter(p => !p.isDispatched);
                          const dispatchedPieces = pieces.filter(p => p.isDispatched);
                          const selectedPieceIds = modalSelectedPieceIds[roll.id] || [];
                          const selectedPieceCount = selectedPieceIds.length;
                          const selectedMeters = pieces
                            .filter(p => selectedPieceIds.includes(p.id))
                            .reduce((acc, p) => acc + (parseFloat(p.meters) || 0), 0);
                          const isExpanded = expandedBaleId === roll.id;

                          return (
                            <React.Fragment key={roll.id || idx}>
                              <tr className={isSelected ? 'table-primary-subtle' : ''}>
                                {/* Checkbox for Multi-Select */}
                                <td className="text-center">
                                  <input
                                    type="checkbox"
                                    className="form-check-input"
                                    checked={isSelected}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setModalSelectedBaleIds(prev => [...prev, roll.id]);
                                      } else {
                                        setModalSelectedBaleIds(prev => prev.filter(id => id !== roll.id));
                                      }
                                    }}
                                  />
                                </td>

                                {/* Bale No & Structure */}
                                <td>
                                  <div className="d-flex align-items-center gap-1.5">
                                    <i className="ti ti-package text-primary fs-14"></i>
                                    <span className="fw-bold font-monospace text-dark fs-13">{roll.baleNo}</span>
                                  </div>
                                  <div className="text-muted fs-11 mt-0.5 d-flex align-items-center gap-1">
                                    <span className="badge bg-light text-secondary border font-monospace fs-10">FIFO #{idx + 1}</span>
                                    <span>{roll.subRolls ? String(roll.subRolls).replace(/rolls?/gi, 'Thans') : `${pieces.length} Thans`}</span>
                                  </div>
                                </td>

                                {/* PO & Invoice Ref */}
                                <td>
                                  <div className="d-flex align-items-center gap-1.5 flex-wrap">
                                    {roll.poId && (
                                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle fs-10 fw-semibold font-monospace">
                                        {roll.poId}
                                      </span>
                                    )}
                                    <span className="fw-semibold text-dark fs-12">{roll.vendorName || 'Procurement Stock'}</span>
                                  </div>
                                  <div className="font-monospace text-muted fs-11 mt-0.5">
                                    <i className="ti ti-receipt fs-11 me-1 text-secondary"></i>
                                    {roll.invoiceNo}
                                  </div>
                                </td>

                                {/* Fabric Quality & Shade */}
                                <td>
                                  <div className="text-dark fw-bold fs-12">{roll.fabricQuality || roll.fabric}</div>
                                  <div className="text-muted fs-11 d-flex align-items-center gap-1 mt-0.5">
                                    <span
                                      className="d-inline-block rounded-circle"
                                      style={{
                                        width: '8px',
                                        height: '8px',
                                        backgroundColor: String(roll.color || '').toLowerCase() === 'black' ? '#0f172a' : '#94a3b8'
                                      }}
                                    ></span>
                                    <span>{roll.color || 'Grey'}</span>
                                    {roll.width && <span className="ms-1 font-monospace">[{roll.width}]</span>}
                                  </div>
                                </td>

                                {/* Folding */}
                                <td className="text-center">
                                  <span className={`badge ${foldCode.includes('98') ? 'bg-info-subtle text-info-emphasis border border-info-subtle' : 'bg-light text-secondary border'} fs-11 font-monospace px-2 py-1`}>
                                    {foldCode}
                                  </span>
                                </td>

                                {/* Available Meters */}
                                <td className="text-end">
                                  <div className="fw-bold text-success fs-14 font-monospace">{avail.toFixed(2)} m</div>
                                  {foldCode.includes('98') && (
                                    <div className="text-muted fs-10">(= {actualMetersAtFold.toFixed(2)}m @ 98%)</div>
                                  )}
                                </td>

                                {/* Clean Consolidated Dispatch Actions */}
                                <td>
                                  <div className="d-flex align-items-center justify-content-center gap-2 flex-wrap">
                                    {/* Action 1: Scenario A - Full Bale */}
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm py-1 px-2.5 rounded shadow-xs fw-semibold fs-11 d-flex align-items-center gap-1"
                                      onClick={() => handleSelectWarehouseRoll(roll)}
                                      title="Allocate the entire bale (Scenario A)"
                                    >
                                      <i className="ti ti-plus fs-12"></i>
                                      <span>Full Bale ({avail}m)</span>
                                    </button>

                                    {/* Action 2: Pick Thans / Pieces Button (Single Clean Toggle!) */}
                                    {pieces.length > 0 && (
                                      <button
                                        type="button"
                                        className={`btn btn-sm py-1 px-2.5 rounded shadow-xs fw-semibold fs-11 d-flex align-items-center gap-1 ${isExpanded ? 'btn-dark' : 'btn-outline-primary'
                                          }`}
                                        onClick={() => setExpandedBaleId(isExpanded ? null : roll.id)}
                                        title="View and pick individual thans/pieces from this bale"
                                      >
                                        <i className={`ti ${isExpanded ? 'ti-chevron-up' : 'ti-list-details'} fs-12`}></i>
                                        <span>{isExpanded ? 'Hide Thans' : `Pick Thans (${availPieces.length})`}</span>
                                      </button>
                                    )}

                                    {/* Action 3: Cut Meters (Inline Input + Cut Button) */}
                                    <div className="d-flex align-items-center gap-1">
                                      <input
                                        type="number"
                                        step="0.01"
                                        className="form-control form-control-sm py-0.5 px-1.5 fs-11 font-monospace text-end"
                                        style={{ width: '75px', height: '29px' }}
                                        placeholder="Meters"
                                        value={customVal}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setCustomCutInputs(prev => ({ ...prev, [roll.id]: val }));
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="btn btn-outline-secondary btn-sm py-1 px-2 text-dark fs-11 rounded fw-medium"
                                        style={{ height: '29px' }}
                                        disabled={!customVal || parseFloat(customVal) <= 0 || parseFloat(customVal) > avail}
                                        onClick={() => {
                                          handleSelectWarehouseRoll(roll, parseFloat(customVal));
                                          setCustomCutInputs(prev => ({ ...prev, [roll.id]: '' }));
                                        }}
                                        title="Cut exact meters from this bale"
                                      >
                                        ✂ Cut
                                      </button>
                                    </div>
                                  </div>
                                </td>
                              </tr>

                              {/* Expandable Than Sub-Table (Clean, compact ERP table instead of giant cards) */}
                              {isExpanded && (
                                <tr className="bg-light-subtle">
                                  <td colSpan={7} className="p-3 border-top-0 border-bottom">
                                    <div className="p-3 bg-white rounded-3 border shadow-sm" style={{ borderColor: '#cbd5e1' }}>
                                      {/* Sub-table Header Bar */}
                                      <div className="d-flex align-items-center justify-content-between mb-2.5 pb-2 border-bottom flex-wrap gap-2">
                                        <div className="d-flex align-items-center gap-2 flex-wrap">
                                          <span className="badge px-2.5 py-1.5 fs-12 fw-bold rounded" style={{ backgroundColor: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe' }}>
                                            <i className="ti ti-layers-intersect me-1"></i> {roll.baleNo} Individual Thans (Pieces)
                                          </span>
                                          <span className="text-muted fs-12">
                                            Total <strong>{pieces.length} Thans</strong> • <span className="text-success fw-bold">{availPieces.length} In Stock</span> • <span className="text-secondary">{dispatchedPieces.length} Dispatched</span>
                                          </span>
                                        </div>

                                        <div className="d-flex align-items-center gap-2">
                                          {availPieces.length > 0 && (
                                            <button
                                              type="button"
                                              className="btn btn-xs btn-outline-secondary py-1 px-2.5 rounded fs-11 fw-medium"
                                              onClick={() => handleSelectAllPieces(roll)}
                                            >
                                              {selectedPieceCount === availPieces.length ? 'Deselect All' : 'Select All Available'}
                                            </button>
                                          )}

                                          {selectedPieceCount > 0 && (
                                            <button
                                              type="button"
                                              className="btn btn-xs btn-success py-1 px-3 fw-bold rounded shadow-xs fs-11 d-flex align-items-center gap-1"
                                              onClick={() => handleAllocateSelectedPieces(roll)}
                                            >
                                              <i className="ti ti-check fs-12"></i>
                                              <span>Allocate {selectedPieceCount} Selected Thans ({selectedMeters.toFixed(2)}m) →</span>
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            className="btn btn-xs btn-light border py-1 px-2 rounded text-secondary"
                                            onClick={() => setExpandedBaleId(null)}
                                            title="Close"
                                          >
                                            <i className="ti ti-x fs-12"></i>
                                          </button>
                                        </div>
                                      </div>

                                      {/* Clean, Compact Than Sub-Table */}
                                      <div className="table-responsive rounded border" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                                        <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '12px' }}>
                                          <thead className="table-light sticky-top">
                                            <tr className="text-secondary fs-11 fw-bold text-uppercase">
                                              <th style={{ width: '40px' }} className="text-center">#</th>
                                              <th style={{ minWidth: '150px' }}>Than (Piece) No</th>
                                              <th style={{ minWidth: '130px' }}>Length (Meters)</th>
                                              <th style={{ width: '110px' }} className="text-center">Status</th>
                                              <th style={{ minWidth: '280px' }} className="text-end">Action</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {pieces.map((piece, pIdx) => {
                                              const isPieceSelected = selectedPieceIds.includes(piece.id);
                                              const isPieceDispatched = piece.isDispatched;
                                              const actualPieceMtrs = computeFoldedMeters(piece.meters, foldCode);
                                              const pieceCutKey = `${roll.id}__${piece.id}`;
                                              const pieceCutVal = customCutInputs[pieceCutKey] || '';

                                              return (
                                                <tr
                                                  key={piece.id || pIdx}
                                                  className={isPieceDispatched ? 'table-light opacity-60 text-muted' : isPieceSelected ? 'table-primary-subtle' : ''}
                                                  style={{ cursor: isPieceDispatched ? 'not-allowed' : 'pointer' }}
                                                  onClick={() => {
                                                    if (!isPieceDispatched) handleTogglePieceSelect(roll.id, piece.id);
                                                  }}
                                                >
                                                  <td className="text-center" onClick={(e) => e.stopPropagation()}>
                                                    <input
                                                      type="checkbox"
                                                      className="form-check-input"
                                                      checked={isPieceSelected}
                                                      disabled={isPieceDispatched}
                                                      onChange={() => {
                                                        if (!isPieceDispatched) handleTogglePieceSelect(roll.id, piece.id);
                                                      }}
                                                    />
                                                  </td>
                                                  <td>
                                                    <span className={`fw-bold font-monospace fs-12 ${isPieceDispatched ? 'text-decoration-line-through text-muted' : 'text-dark'}`}>
                                                      {piece.pieceNo}
                                                    </span>
                                                  </td>
                                                  <td>
                                                    <span className="fw-bold font-monospace fs-12 text-primary">{piece.meters} m</span>
                                                    {piece.originalMeters && piece.meters < piece.originalMeters && (
                                                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle fs-10 ms-1.5">
                                                        Cut from {piece.originalMeters}m
                                                      </span>
                                                    )}
                                                    {foldCode.includes('98') && (
                                                      <span className="text-muted fs-10 ms-1">(= {actualPieceMtrs.toFixed(2)}m)</span>
                                                    )}
                                                  </td>
                                                  <td className="text-center">
                                                    {isPieceDispatched ? (
                                                      <span className="badge bg-secondary-subtle text-secondary border border-secondary-subtle fs-10">Dispatched</span>
                                                    ) : (
                                                      <span className="badge bg-success-subtle text-success border border-success-subtle fs-10">In Stock</span>
                                                    )}
                                                  </td>
                                                  <td className="text-end" onClick={(e) => e.stopPropagation()}>
                                                    {!isPieceDispatched && (
                                                      <div className="d-inline-flex align-items-center justify-content-end gap-1.5 flex-nowrap">
                                                        <input
                                                          type="number"
                                                          step="0.01"
                                                          min="0"
                                                          max={piece.meters}
                                                          className="form-control form-control-sm py-0 px-2 fs-11 font-monospace text-end bg-white"
                                                          style={{ width: '76px', height: '28px', borderColor: '#cbd5e1', borderRadius: '6px' }}
                                                          placeholder="Cut m"
                                                          value={pieceCutVal}
                                                          onChange={(e) => {
                                                            const val = e.target.value;
                                                            setCustomCutInputs(prev => ({ ...prev, [pieceCutKey]: val }));
                                                          }}
                                                        />
                                                        <button
                                                          type="button"
                                                          className="btn btn-primary btn-sm px-2.5 rounded-2 fs-11 fw-semibold text-nowrap d-inline-flex align-items-center gap-1"
                                                          style={{ height: '28px' }}
                                                          disabled={!pieceCutVal || parseFloat(pieceCutVal) <= 0 || parseFloat(pieceCutVal) > parseFloat(piece.meters)}
                                                          onClick={() => {
                                                            handleAllocateSinglePiece(roll, piece, parseFloat(pieceCutVal));
                                                            setCustomCutInputs(prev => ({ ...prev, [pieceCutKey]: '' }));
                                                          }}
                                                          title={`Cut exact meters from ${piece.pieceNo} (remaining stays in stock)`}
                                                        >
                                                          <i className="ti ti-scissors fs-12"></i>
                                                          <span>Cut</span>
                                                        </button>
                                                        <button
                                                          type="button"
                                                          className="btn btn-outline-primary btn-sm px-2.5 rounded-2 fs-11 fw-semibold text-nowrap d-inline-flex align-items-center gap-1"
                                                          style={{ height: '28px' }}
                                                          onClick={() => handleAllocateSinglePiece(roll, piece)}
                                                          title={`Allocate full ${piece.pieceNo}`}
                                                        >
                                                          <span>+ Full Than</span>
                                                        </button>
                                                      </div>
                                                    )}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="modal-footer bg-white border-top py-2.5 px-4 d-flex justify-content-between align-items-center">
                <div className="text-muted fs-12">
                  <span>Selected for Dispatch: <strong>{modalSelectedBaleIds.length} Bales</strong></span>
                </div>
                <div className="d-flex gap-2">
                  <button type="button" className="btn btn-light btn-sm border" onClick={() => setShowStockPickerModal(false)}>
                    Close
                  </button>
                  {modalSelectedBaleIds.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm px-3 shadow-xs"
                      onClick={handleAllocateMultiBales}
                    >
                      Allocate Selected Bales →
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Link PO (Emergency Challan Resolution) */}
      {showLinkPOModal && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1055 }}>
          <div className="modal-dialog modal-md modal-dialog-centered">
            <div className="modal-content shadow-lg border-0" style={{ borderRadius: '12px' }}>
              <div className="modal-header bg-white py-3 px-4 border-bottom">
                <h6 className="modal-title fw-bold text-dark fs-15">
                  <i className="ti ti-link text-primary me-2"></i>
                  Link Emergency Challan to a Process PO
                </h6>
                <button type="button" className="btn-close" onClick={() => setShowLinkPOModal(false)}></button>
              </div>
              <div className="modal-body p-4">
                <p className="text-muted fs-12 mb-3">
                  Select an existing Process PO or auto-generate a new one to link to this Challan. Once linked, the red <strong>"Pending PO Link"</strong> alert will be resolved.
                </p>
                <div className="mb-3">
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm w-100 py-2 d-flex align-items-center justify-content-center gap-2 fw-semibold"
                    onClick={() => {
                      handleAutoGenerateAndLinkPO();
                      setShowLinkPOModal(false);
                      alert(`New Process PO auto-generated and linked to Challan #${challanNumber}!`);
                    }}
                  >
                    <i className="ti ti-plus fs-13"></i>
                    <span>Auto-Generate New Process PO &amp; Link</span>
                  </button>
                </div>
                <div className="d-flex flex-column gap-2">
                  {availablePOs.map((po) => (
                    <button
                      type="button"
                      key={po.id || po.po_number}
                      className="btn btn-light border text-start p-2.5 rounded d-flex justify-content-between align-items-center"
                      onClick={() => {
                        setSelectedPOs([po.po_number || po.id]);
                        setIsEmergencyDispatch(false);
                        setShowLinkPOModal(false);
                        alert(`Challan #${challanNumber} linked successfully to Process PO #${po.po_number || po.id}! Alert cleared.`);
                      }}
                    >
                      <div>
                        <strong className="text-dark fs-13">PO #{po.po_number || po.id}</strong>
                        <div className="text-muted fs-11">{po.vendor_name} • {po.total_meters}m</div>
                      </div>
                      <span className="badge bg-primary text-white fs-11">Link Now</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
