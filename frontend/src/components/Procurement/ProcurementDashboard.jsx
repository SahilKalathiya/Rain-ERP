import React, { useState, useEffect, useRef } from 'react';

// Submodules
import GlobalERPOverviewDashboard from './GlobalERPOverviewDashboard';
import PurchaseOrderList from './PurchaseOrderList';
import PurchaseOrderForm from './PurchaseOrderForm';
import PurchaseOrderInvoicePrint from './PurchaseOrderInvoicePrint';
import GRNList from './GRNList';
import GRNForm from './GRNForm';
import GRNDetailView from './GRNDetailView';
import QualityCheckList from './QualityCheckList';
import QualityCheckForm from './QualityCheckForm';
import QCDetailView from './QCDetailView';
import DamagedItemDetailView from './DamagedItemDetailView';
import StockPoolView from './StockPoolView';
import RejectedStockPool from './RejectedStockPool';
import VendorMasterView from './VendorMasterView';
import FabricMasterView from './FabricMasterView';
import ColorMasterView from './ColorMasterView';
import TransporterMasterView from './TransporterMasterView';
import ThreadMasterView from './ThreadMasterView';
import ActivityHistoryModal from './ActivityHistoryModal';
import { getMetersForPoFromGrn, calculateFifoPoAllocations, getPoEffectiveOrderedMeters, getPoMinBufferMeters } from '../../utils/procurementUtils';

// Seed Data
import {
  initialVendors,
  initialFabrics,
  initialColors,
  initialTransporters,
  initialPurchaseOrders,
  initialGRNs,
  initialQualityChecks,
  initialRejectedStock,
  initialAuditLogs
} from '../../data/procurementData';
import { initialSalesOrders, getStoredData, getStoredColorsMaster, setStoredColorsMaster } from '../../data/salesOrderData';

import { api } from '../../services/api';

/**
 * ProcurementDashboard - Master Module 1 (Raw Material Procurement)
 * Unites:
 *   - Global Search across all records (9.1)
 *   - POs with buffer calculation & invoice-style print
 *   - GRN with 3-level hierarchical entry & mismatch checks
 *   - QC with 3-way outcomes & inspection photos
 *   - Rejected Stock Pool with RTV / Scrap / Stock transfer
 *   - Master catalogs (Vendors, Fabrics, Transporters)
 *   - Runtime Activity History audit logging (9.4)
 */
const normGrnId = (id) => String(id || '').trim().toUpperCase().replace(/^GRN-?0*/, '');

export default function ProcurementDashboard({ initialSubmodule = 'overview', onNavigate, sidebarClickCount = 0, extraData = null }) {
  // Tabs: 'overview', 'pos', 'grn', 'qc', 'rejected_stock', 'vendors', 'fabrics', 'transporters'
  const [activeTab, setActiveTab] = useState(initialSubmodule);

  const tabToRouteMap = {
    overview: '/dashboard',
    pos: '/procurement-pos',
    grn: '/goods-inward',
    qc: '/quality-batches',
    stock_pool: '/stock-pool',
    rejected_stock: '/rejected-stock',
    vendors: '/vendors',
    fabrics: '/fabrics',
    colors: '/colors',
    transporters: '/transporters',
    thread_master: '/thread-master'
  };

  // Sync active tab whenever initialSubmodule route changes
  useEffect(() => {
    setActiveTab(initialSubmodule);
  }, [initialSubmodule]);

  const prevSidebarCount = useRef(sidebarClickCount);

  // When user explicitly clicks in the sidebar menu, reset to that submodule's main list page
  useEffect(() => {
    if (sidebarClickCount > prevSidebarCount.current) {
      prevSidebarCount.current = sidebarClickCount;
      setActiveTab(initialSubmodule);
      if (initialSubmodule === 'pos') {
        setActivePoView('list');
        setSelectedPO(null);
      }
      if (initialSubmodule === 'grn') {
        setActiveGrnView('list');
        setSelectedGRN(null);
      }
      if (initialSubmodule === 'qc') {
        setActiveQcView('list');
        setSelectedQC(null);
      }
      if (initialSubmodule === 'stock_pool') {
        setSelectedStockGroupKey(null);
      }
    }
  }, [sidebarClickCount, initialSubmodule]);


  const [activeGrnView, setActiveGrnView] = useState('list'); // 'list', 'detail', 'form'
  const [selectedGRN, setSelectedGRN] = useState(null);

  const [activeQcView, setActiveQcView] = useState('list'); // 'list', 'form', 'detail', 'damaged'
  const [selectedQC, setSelectedQC] = useState(null);
  const [selectedDamagedItem, setSelectedDamagedItem] = useState(null);
  const [selectedStockGroupKey, setSelectedStockGroupKey] = useState(null);

  const [showAuditModal, setShowAuditModal] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // 1. Vendors State
  const [vendors, setVendors] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_vendors_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialVendors;
  });

  // Initial Fetch from MySQL Backend Server
  useEffect(() => {
    async function loadDataFromMySQL() {
      try {
        const [vRes, fRes, cRes, tRes, poRes, grnRes, qcRes, rejRes, logRes] = await Promise.allSettled([
          api.getVendors(),
          api.getFabrics(),
          api.getColors(),
          api.getTransporters(),
          api.getPurchaseOrders(),
          api.getGRNs(),
          api.getQualityChecks(),
          api.getRejectedStock(),
          api.getAuditLogs()
        ]);

        if (vRes.status === 'fulfilled' && vRes.value?.success) {
          setVendors(vRes.value.data || []);
        }
        if (fRes.status === 'fulfilled' && fRes.value?.success) {
          setFabrics(fRes.value.data || []);
        }
        if (cRes.status === 'fulfilled' && cRes.value?.success && cRes.value.data?.length > 0) {
          setColors(cRes.value.data);
          setColors((prevLocal) => {
            const backendData = (cRes.value.data || []).filter(Boolean);
            const merged = [...backendData];
            (prevLocal || []).filter(Boolean).forEach((locItem) => {
              const locName = String(locItem.name || '').trim().toLowerCase();
              const exists = merged.some(
                (b) => b.id === locItem.id || (locName && String(b.name || '').trim().toLowerCase() === locName)
              );
              if (!exists) {
                merged.push(locItem);
              }
            });
            return merged;
          });
        }
        if (tRes.status === 'fulfilled' && tRes.value?.success) {
          setTransporters(tRes.value.data || []);
        }
        if (poRes.status === 'fulfilled' && poRes.value?.success && poRes.value.data?.length > 0) {
          setPurchaseOrders(poRes.value.data);
        }
        if (grnRes.status === 'fulfilled' && grnRes.value?.success && grnRes.value.data?.length > 0) {
          setGrns((prevLocal) => {
            const backendData = (grnRes.value.data || []).filter(Boolean);
            const merged = [...backendData];
            (prevLocal || []).filter(Boolean).forEach((locItem) => {
              if (!locItem || !locItem.id) return;
              const idx = merged.findIndex((b) => b && b.id === locItem.id);
              if (idx >= 0) {
                if (locItem.isQcActioned && !merged[idx].isQcActioned) {
                  merged[idx] = { ...merged[idx], ...locItem };
                }
              } else {
                merged.push(locItem);
              }
            });
            return merged.filter(Boolean);
          });
        }
        if (qcRes.status === 'fulfilled' && qcRes.value?.success && qcRes.value.data?.length > 0) {
          setQualityChecks((prevLocal) => {
            const backendData = (qcRes.value.data || []).filter(Boolean);
            const merged = [...backendData];
            (prevLocal || []).filter(Boolean).forEach((locItem) => {
              if (!locItem || !locItem.id) return;
              const idx = merged.findIndex((b) => b && b.id === locItem.id);
              if (idx >= 0) {
                if (locItem.adminDecision && !merged[idx].adminDecision) {
                  merged[idx] = { ...merged[idx], ...locItem };
                }
              } else {
                merged.push(locItem);
              }
            });
            return merged.filter(Boolean);
          });
        }
        if (rejRes.status === 'fulfilled' && rejRes.value?.success && rejRes.value.data?.length > 0) {
          setRejectedStock((prevLocal) => {
            const backendData = (rejRes.value.data || []).filter(Boolean);
            const merged = [...backendData];
            (prevLocal || []).filter(Boolean).forEach((locItem) => {
              if (!locItem || !locItem.id) return;
              const idx = merged.findIndex((b) => b && (b.id === locItem.id || (locItem.sourceQcRef && b.sourceQcRef === locItem.sourceQcRef)));
              if (idx >= 0) {
                if (locItem.status && locItem.status !== 'Pending Admin Review' && merged[idx].status === 'Pending Admin Review') {
                  merged[idx] = { ...merged[idx], ...locItem };
                }
              } else {
                merged.push(locItem);
              }
            });
            return merged.filter(Boolean);
          });
        }
        if (logRes.status === 'fulfilled' && logRes.value?.success && logRes.value.data?.length > 0) {
          setAuditLogs(logRes.value.data);
        }
      } catch (err) {
        console.warn('Backend server offline, running in fallback mode:', err);
      }
    }
    loadDataFromMySQL();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_vendors_v1', JSON.stringify(vendors));
    } catch (e) { }
  }, [vendors]);

  // 2. Fabrics State
  const [fabrics, setFabrics] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_fabrics_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialFabrics;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_fabrics_v1', JSON.stringify(fabrics));
    } catch (e) { }
  }, [fabrics]);

  // Colors State (Color Master)
  // Colors State (Color Master - synced with erp_colors_master_v1 & raindrop_colors_v1)
  const [colors, setColors] = useState(() => {
    try {
      const masterColors = getStoredColorsMaster();
      if (Array.isArray(masterColors) && masterColors.length > 0) return masterColors;
      const s = localStorage.getItem('raindrop_colors_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialColors;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_colors_v1', JSON.stringify(colors));
      setStoredColorsMaster(colors);
    } catch (e) { }
  }, [colors]);

  useEffect(() => {
    const syncColorsFromMaster = () => {
      try {
        const masterColors = getStoredColorsMaster();
        if (Array.isArray(masterColors)) {
          setColors((prev) => {
            if (JSON.stringify(prev) === JSON.stringify(masterColors)) return prev;
            return masterColors;
          });
        }
      } catch (e) { }
    };
    window.addEventListener('erp_colors_updated', syncColorsFromMaster);
    return () => window.removeEventListener('erp_colors_updated', syncColorsFromMaster);
  }, []);

  // 3. Transporters State
  const [transporters, setTransporters] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_transporters_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialTransporters;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_transporters_v1', JSON.stringify(transporters));
    } catch (e) { }
  }, [transporters]);

  // 4. Purchase Orders State
  const [purchaseOrders, setPurchaseOrders] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_pos_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialPurchaseOrders;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_pos_v1', JSON.stringify(purchaseOrders));
    } catch (e) { }
  }, [purchaseOrders]);

  // Sales Orders State (for linking in Purchase Orders)
  const [salesOrders, setSalesOrders] = useState(() => {
    return getStoredData('erp_sales_orders_v1', initialSalesOrders);
  });

  useEffect(() => {
    const handleSyncOrders = () => {
      setSalesOrders(getStoredData('erp_sales_orders_v1', initialSalesOrders));
    };
    const handleSyncVendors = () => {
      try {
        const s = localStorage.getItem('raindrop_vendors_v1');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed) && parsed.length > 0) setVendors(parsed);
        }
      } catch (e) { }
    };
    window.addEventListener('storage', handleSyncOrders);
    window.addEventListener('erp_sales_order_updated', handleSyncOrders);
    window.addEventListener('raindrop_vendors_updated', handleSyncVendors);
    return () => {
      window.removeEventListener('storage', handleSyncOrders);
      window.removeEventListener('erp_sales_order_updated', handleSyncOrders);
      window.removeEventListener('raindrop_vendors_updated', handleSyncVendors);
    };
  }, []);

  const createAutoPO = (data) => {
    if (!data) return null;
    const defaultFabric = (fabrics && fabrics.length > 0 ? fabrics[0] : null) || initialFabrics?.[0] || null;
    const defaultVendor = (vendors && vendors.length > 0 ? vendors[0] : null) || initialVendors?.[0] || null;
    const orderGreigeQty = Number(data.totalFabricGreige) || 0;
    const orderStyle = data.styleName || 'Sample Style';
    const orderIdStr = data.id || data.orderId || '';
    return {
      id: `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      isAutoGenerated: true,
      vendorId: defaultVendor?.id || 'VEN-001',
      vendorName: defaultVendor?.name || 'Apex Textiles',
      linkedOrder: data.id || data.orderId || '',
      date: new Date().toISOString().split('T')[0],
      expectedDeliveryDate: '',
      status: 'Draft',
      bufferAllowed: true,
      bufferPercent: 5,
      items: [
        {
          id: `item-${Date.now()}`,
          fabricId: defaultFabric?.id || 'FAB-001',
          fabricName: defaultFabric?.qualityName || data.fabricName || 'Cotton Cambric 60x60',
          colorName: data.color || 'Greige / Raw',
          width: '44"',
          quantity: orderGreigeQty > 0 ? orderGreigeQty : 500,
          rate: 85,
          foldPercent: 0,
          amount: (orderGreigeQty > 0 ? orderGreigeQty : 500) * 85
        }
      ],
      notes: `Auto-populated from Sales Order ${orderIdStr} (${orderStyle}) - Total Greige Fabric Required: ${orderGreigeQty}m`
    };
  };

  // Subviews: If extraData is present, start directly in 'form' view
  const [consumedExtraData, setConsumedExtraData] = useState(false);
  const [activePoView, setActivePoView] = useState(() => (extraData ? 'form' : 'list'));
  const [selectedPO, setSelectedPO] = useState(() => (extraData ? createAutoPO(extraData) : null));

  // Auto-populate & open PO form when navigated with extraData
  useEffect(() => {
    if (extraData && !consumedExtraData && (initialSubmodule === 'pos' || activeTab === 'pos')) {
      const autoPO = createAutoPO(extraData);
      setSelectedPO(autoPO);
      setActivePoView('form');
    }
  }, [extraData, consumedExtraData, initialSubmodule, activeTab]);

  const handleExitPOForm = () => {
    setConsumedExtraData(true);
    setSelectedPO(null);
    setActivePoView('list');
    try {
      sessionStorage.removeItem('erp_route_extra_data');
    } catch (e) { }
    if (onNavigate) {
      onNavigate('/procurement-pos', null);
    }
  };


  // 5. GRNs State
  const [grns, setGrns] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_grns_v1');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          return parsed.map((g) => {
            if (!g) return g;
            const bLen = (g.bales || []).reduce((sum, b) => {
              const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
              return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
            }, 0);
            const liveEntered = Number(g.totalMetersEntered) || bLen;
            const decM = Number(g.declaredTotalMeters);
            if (liveEntered > 0 && !decM) {
              return {
                ...g,
                declaredTotalMeters: liveEntered,
                totalQty: String(liveEntered),
                totalMetersEntered: liveEntered
              };
            }
            return g;
          });
        }
      }
    } catch (e) { }
    return initialGRNs;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_grns_v1', JSON.stringify(grns));
    } catch (e) { }
  }, [grns]);

  // 6. Quality Checks State
  const [qualityChecks, setQualityChecks] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_qcs_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialQualityChecks;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_qcs_v1', JSON.stringify(qualityChecks));
    } catch (e) { }
  }, [qualityChecks]);

  // Requirement 38: Automatic synchronization to ensure multi-fabric GRNs have distinct QC records for each fabric quality
  useEffect(() => {
    if (!grns || grns.length === 0 || !purchaseOrders || purchaseOrders.length === 0) return;

    let hasUpdates = false;
    let updatedQCs = [...(qualityChecks || [])];

    grns.forEach((g) => {
      if (!g || !g.id) return;

      // Requirement 51: A GRN is appearing in the QC Inspection queue even though it has not yet been submitted for QC.
      // QC inspection records should ONLY be visible after the GRN has been explicitly sent for QC.
      const isExplicitlySent = Boolean(
        g.isSubmittedToQC === true ||
        ['Submitted to QC', 'QC In Progress', 'QC Approved', 'QC Passed', 'QC Rejected', 'Pending Admin Approval'].includes(g.status)
      ) && !['Draft', 'Bale Entry in Progress', 'Header Saved'].includes(g.status);

      if (!isExplicitlySent) {
        // If GRN is not yet submitted to QC, remove any unsubmitted QC records!
        const matchingPendingQCs = updatedQCs.filter((q) => q && (normGrnId(q.grnRef) === normGrnId(g.id)));
        if (matchingPendingQCs.length > 0) {
          updatedQCs = updatedQCs.filter((q) => !matchingPendingQCs.includes(q));
          hasUpdates = true;
        }
        return;
      }

      const linkedPO = (g.linkedPOs && g.linkedPOs.length > 0)
        ? purchaseOrders.find((p) => g.linkedPOs.includes(p.id))
        : purchaseOrders.find((p) => p.id === g.poId);

      const poItems = linkedPO?.items || [];
      const baleFabrics = Array.from(new Set((g.bales || []).map((b) => b.fabricItemLabel).filter(Boolean)));

      if (poItems.length > 1 || baleFabrics.length > 1) {
        const matchingQCs = updatedQCs.filter((q) => q && (q.grnRef === g.id || (g.id && q.id && q.id.startsWith(`QC-${g.id.replace('GRN-', '')}`))));
        const hasPartitions = matchingQCs.some((q) => q.id && q.id.includes('-F'));

        // If only 1 unpartitioned QC exists for a multi-fabric GRN, expand it into separate fabric records!
        if (!hasPartitions && matchingQCs.length > 0) {
          const originalQC = matchingQCs[0];
          const partitions = [];

          if (poItems.length > 1) {
            poItems.forEach((it, idx) => {
              const fName = it.fabricName || it.fabricQuality || `Fabric Quality ${idx + 1}`;
              let fMeters = 0;
              (g.bales || []).forEach((b) => {
                const bLbl = (b.fabricItemLabel || '').toLowerCase();
                const itLbl = fName.toLowerCase();
                if (b.itemIdx === idx || (bLbl && (bLbl.includes(itLbl) || itLbl.includes(bLbl)))) {
                  const bLen = (b.pieces || []).reduce((ps, p) => ps + (Number(typeof p === 'object' ? p.length : p) || 0), 0);
                  fMeters += bLen > 0 ? bLen : (Number(b.totalLength) || 0);
                }
              });
              if (fMeters <= 0) {
                fMeters = Number(it.quantity) || Math.round((Number(g.declaredTotalMeters || g.totalQty || 0)) / poItems.length);
              }
              partitions.push({
                ...originalQC,
                id: `QC-${g.id.replace('GRN-', '')}-F${idx + 1}`,
                grnRef: g.id,
                againstRef: linkedPO?.id || g.poId || '',
                fabricName: fName,
                fabricId: it.fabricId || '',
                colorName: it.color || it.colorName || it.shade || g.colorName || 'Grey / Natural',
                expectedWidth: String(it.width || '44'),
                expectedFold: String(it.fold || '100'),
                totalReceivedMeters: fMeters,
                receivedQty: fMeters,
                qcStatus: originalQC.qcStatus || 'Pending'
              });
            });
          } else if (baleFabrics.length > 1) {
            baleFabrics.forEach((fLbl, idx) => {
              let fMeters = 0;
              (g.bales || []).forEach((b) => {
                if (b.fabricItemLabel === fLbl) {
                  const bLen = (b.pieces || []).reduce((ps, p) => ps + (Number(typeof p === 'object' ? p.length : p) || 0), 0);
                  fMeters += bLen > 0 ? bLen : (Number(b.totalLength) || 0);
                }
              });
              if (fMeters <= 0) {
                fMeters = Math.round((Number(g.declaredTotalMeters || g.totalQty || 0)) / baleFabrics.length);
              }
              const cleanBaleFabric = fLbl.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\([^)]*\)/g, '').replace(/\s*—.*$/, '').trim().toLowerCase();
              const matchedPoItem = poItems.find((it) => {
                const itName = (it.fabricName || it.fabricQuality || '').replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\([^)]*\)/g, '').replace(/\s*—.*$/, '').trim().toLowerCase();
                return itName === cleanBaleFabric || cleanBaleFabric.includes(itName) || itName.includes(cleanBaleFabric);
              }) || poItems[idx] || poItems[0];

              const expWidth = matchedPoItem?.width || g.width || g.pannaWidth || '44';
              const expFold = matchedPoItem?.fold !== undefined ? matchedPoItem.fold : (g.fold || g.fabricFolding || '100');

              partitions.push({
                ...originalQC,
                id: `QC-${g.id.replace('GRN-', '')}-F${idx + 1}`,
                grnRef: g.id,
                againstRef: linkedPO?.id || g.poId || '',
                fabricName: fLbl,
                expectedWidth: String(expWidth).replace(/"/g, ''),
                expectedFold: String(expFold).replace(/%/g, ''),
                totalReceivedMeters: fMeters,
                receivedQty: fMeters,
                qcStatus: originalQC.qcStatus || 'Pending'
              });
            });
          }

          if (partitions.length > 1) {
            updatedQCs = updatedQCs.filter((q) => q.id !== originalQC.id && q.grnRef !== g.id);
            updatedQCs = [...partitions, ...updatedQCs];
            hasUpdates = true;
            partitions.forEach((p) => {
              api.saveQualityCheck(p).catch((err) => console.warn('Partition QC auto-sync error:', err));
            });
          }
        }
      }
    });

    if (hasUpdates) {
      setQualityChecks(updatedQCs);
    }
  }, [grns, purchaseOrders]);

  // 7. Rejected Stock State
  const [rejectedStock, setRejectedStock] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_rejected_stock_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialRejectedStock;
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_rejected_stock_v1', JSON.stringify(rejectedStock));
    } catch (e) { }
  }, [rejectedStock]);

  // 7.1 Stock Pool State (Step 5: Approved fabric available for production allocation)
  const [stockPool, setStockPool] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_stock_pool_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('raindrop_stock_pool_v1', JSON.stringify(stockPool));
    } catch (e) { }
  }, [stockPool]);

  // 8. Audit Logs State
  const [auditLogs, setAuditLogs] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_audit_logs_v1');
      if (s) return JSON.parse(s);
    } catch (e) { }
    return initialAuditLogs;
  });

  const addAuditLog = (action, module, recordNo, field, prevVal, nextVal, remarks = '') => {
    const newLog = {
      id: `LOG-${Date.now()}`,
      dateTime: new Date().toLocaleString('en-GB'),
      user: 'Saksham Garg',
      role: 'Procurement Admin',
      action,
      module,
      recordNo,
      field,
      previousValue: String(prevVal),
      updatedValue: String(nextVal),
      remarks
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  // Handlers
  const handleSavePO = (poData, stayInView = false) => {
    const isEdit = purchaseOrders.some((p) => p.id === poData.id);
    const existingPo = purchaseOrders.find((p) => p.id === poData.id);

    // Check if PO is locked against edits (only if completed/cancelled)
    if (existingPo) {
      const curStatus = String(existingPo.status || '').trim();
      if (curStatus === 'Completed') {
        alert('This Purchase Order is completed and cannot be edited.');
        return;
      }
    }

    const now = Date.now();
    const enrichedPO = {
      ...poData,
      createdAt: poData.createdAt || (isEdit ? purchaseOrders.find((p) => p.id === poData.id)?.createdAt : null) || now,
      updatedAt: now
    };
    if (isEdit) {
      setPurchaseOrders((prev) => prev.map((p) => (p.id === enrichedPO.id ? enrichedPO : p)));
      addAuditLog('Update', 'Purchase Order', enrichedPO.id, 'PO Details', 'Previous State', 'Updated State');
    } else {
      setPurchaseOrders((prev) => [enrichedPO, ...prev]);
      addAuditLog('Create', 'Purchase Order', enrichedPO.id, 'PO Creation', 'None', `${enrichedPO.id} (${enrichedPO.totalAmount})`);
    }
    api.savePurchaseOrder(enrichedPO).catch((e) => console.warn('PO save sync error:', e));
    setSelectedPO(enrichedPO);
    if (!stayInView) {
      setActivePoView('list');
    }
  };

  const handleViewGRN = (grn) => {
    if (!grn) return;
    setSelectedGRN(grn);
    setActiveGrnView('detail');
    setActiveTab('grn');
    if (onNavigate) onNavigate('/goods-inward');
  };

  const handleViewQC = (qc) => {
    if (!qc) return;
    setSelectedQC(qc);
    setActiveQcView('detail');
    setActiveTab('qc');
    if (onNavigate) onNavigate('/fabric-qc');
  };

  const handleInwardFromPO = (po) => {
    if (!po) return;

    // Check existing GRNs for this PO
    const existingGrnsForPo = (grns || []).filter((g) =>
      g && (
        (g.linkedPOs && g.linkedPOs.includes(po.id)) ||
        g.poId === po.id ||
        g.poNumber === po.id ||
        g.againstPo === po.id
      )
    );

    const orderedMeters = getPoEffectiveOrderedMeters(po);
    const alreadyReceived = existingGrnsForPo.reduce(
      (sum, g) => sum + (Number(g.totalMetersEntered) || Number(g.declaredTotalMeters) || 0),
      0
    );
    const pendingMeters = Math.max(0, orderedMeters - alreadyReceived);

    // If PO is already 100% fulfilled, block further GRN creation
    if ((orderedMeters > 0 && pendingMeters <= 0) || po.status === 'Completed') {
      alert(`Purchase Order ${po.id} is already fully received (${alreadyReceived.toLocaleString()}m received). All ordered goods have arrived and no further GRN can be created.`);
      return;
    }

    const fabricItem = po.items && po.items[0] ? po.items[0].fabricName || po.items[0].fabricQuality : '';
    const vMatch = vendors.find((v) => v.id === po.vendorId);
    const resolvedVendorName = po.vendorName || (vMatch ? vMatch.name : (po.vendorId || ''));
    const now = Date.now();

    const newGrn = {
      id: `GRN-${String(Math.floor(1000 + Math.random() * 9000))}`,
      date: new Date().toISOString().split('T')[0],
      createdAt: now,
      updatedAt: now,
      linkedPOs: [po.id],
      poId: po.id,
      vendorId: po.vendorId,
      vendorName: resolvedVendorName,
      fabricName: fabricItem,
      status: 'Draft',
      isSubmittedToQC: false,
      isNew: true,
      isHeaderSaved: false,
      totalBales: '',
      poOrderedMeters: orderedMeters,
      totalQty: '',
      declaredTotalMeters: 0,
      pendingQtyToReceive: pendingMeters,
      bales: []
    };
    setSelectedGRN(newGrn);
    setActiveGrnView('form');
    setActiveTab('grn');
    if (onNavigate) onNavigate('/goods-inward');
  };

  const handleSaveGRN = (grnData, isCompleted = false, shouldExitToList = false) => {
    const isEdit = grns.some((g) => g.id === grnData.id);
    const now = Date.now();
    const liveM = (grnData.bales || []).reduce((sum, b) => {
      const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
      return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
    }, 0);
    const liveEntered = Number(grnData.totalMetersEntered) || liveM;
    let resolvedDecMeters = Number(grnData.declaredTotalMeters) || Number(grnData.totalQty) || 0;
    if (liveEntered > 0 && resolvedDecMeters === 0) {
      resolvedDecMeters = liveEntered;
    }
    // Requirement 57: Calculate FIFO poAllocations across linked POs
    const targetLinkedPoIds = (grnData.linkedPOs && grnData.linkedPOs.length > 0)
      ? grnData.linkedPOs
      : (grnData.poId ? [grnData.poId] : []);

    let poAllocations = grnData.poAllocations || {};
    if (targetLinkedPoIds.length > 1) {
      const linkedPoObjs = targetLinkedPoIds
        .map((id) => purchaseOrders.find((p) => p && String(p.id).trim() === String(id).trim()))
        .filter(Boolean);
      const priorGrns = grns.filter((g) => g && g.id !== grnData.id);
      const fifoAllocs = calculateFifoPoAllocations(linkedPoObjs, liveEntered > 0 ? liveEntered : resolvedDecMeters, priorGrns);
      poAllocations = {};
      fifoAllocs.forEach((a) => {
        poAllocations[a.poId] = a.allocatedInThisGrn;
      });
    }

    const enrichedGRN = {
      ...grnData,
      poAllocations: Object.keys(poAllocations).length > 0 ? poAllocations : grnData.poAllocations,
      declaredTotalMeters: resolvedDecMeters,
      totalQty: resolvedDecMeters > 0 ? String(resolvedDecMeters) : (grnData.totalQty || ''),
      totalMetersEntered: liveEntered > 0 ? liveEntered : (grnData.totalMetersEntered || resolvedDecMeters),
      createdAt: grnData.createdAt || (isEdit ? grns.find((g) => g.id === grnData.id)?.createdAt : null) || now,
      updatedAt: now
    };
    let updated;
    if (isEdit) {
      updated = grns.map((g) => (g.id === enrichedGRN.id ? enrichedGRN : g));
      addAuditLog('Update', 'GRN', enrichedGRN.id, 'GRN Progress', 'Draft', enrichedGRN.status);
    } else {
      updated = [enrichedGRN, ...grns];
      addAuditLog('Create', 'GRN', enrichedGRN.id, 'Inward Delivery', 'None', `${enrichedGRN.id} (${enrichedGRN.totalMetersEntered}m)`);
    }
    setGrns(updated);
    api.saveGRN(enrichedGRN).catch((e) => console.warn('GRN save sync error:', e));

    // Requirement 57: Update Linked PO Status & Quantities according to FIFO Allocation
    if (targetLinkedPoIds.length > 0) {
      const updatedPoMap = {};
      targetLinkedPoIds.forEach((linkedPoId) => {
        const targetPo = purchaseOrders.find((p) => p.id === linkedPoId);
        if (targetPo) {
          const poOrderedMeters = getPoEffectiveOrderedMeters(targetPo);
          const poMinCompleteMeters = getPoMinBufferMeters(targetPo);
          const isSubmittedGrn = (g) =>
            g &&
            g.status !== 'Draft' &&
            g.status !== 'Header Saved' &&
            g.status !== 'Bale Entry in Progress';
          const allGrnsForPo = updated.filter((g) => isSubmittedGrn(g) && (
            (g.linkedPOs && g.linkedPOs.includes(linkedPoId)) ||
            g.poId === linkedPoId
          ));

          let totalReceivedForPo = 0;
          allGrnsForPo.forEach((g) => {
            totalReceivedForPo += getMetersForPoFromGrn(g, linkedPoId, targetPo.items, purchaseOrders);
          });

          let newPoStatus = targetPo.status;
          if (totalReceivedForPo >= poMinCompleteMeters && poOrderedMeters > 0) {
            newPoStatus = 'Completed';
          } else if (totalReceivedForPo > 0) {
            newPoStatus = 'Partially Received';
          }

          const updatedPo = {
            ...targetPo,
            status: newPoStatus,
            receivedQty: totalReceivedForPo,
            pendingQty: newPoStatus === 'Completed' ? 0 : Math.max(0, poOrderedMeters - totalReceivedForPo),
            isSystemSync: true
          };
          updatedPoMap[linkedPoId] = updatedPo;
          api.savePurchaseOrder(updatedPo).catch((e) => console.warn('PO status sync error:', e));
        }
      });
      if (Object.keys(updatedPoMap).length > 0) {
        setPurchaseOrders((prev) => prev.map((p) => updatedPoMap[p.id] || p));
      }
    }

    // Requirement 51: A GRN is appearing in the QC Inspection queue even though it has not yet been submitted for QC.
    // QC records must ONLY exist if the GRN has been explicitly submitted to QC!
    const isExplicitlySubmitted = Boolean(
      isCompleted &&
      enrichedGRN.isSubmittedToQC === true &&
      !['Draft', 'Bale Entry in Progress', 'Header Saved'].includes(enrichedGRN.status)
    );

    if (!isExplicitlySubmitted) {
      // Purge any QC records for this unsubmitted GRN
      setQualityChecks((prev) => (prev || []).filter((q) => {
        if (!q) return false;
        return normGrnId(q.grnRef) !== normGrnId(enrichedGRN.id);
      }));
      setSelectedGRN(enrichedGRN);
      if (shouldExitToList) {
        setActiveGrnView('list');
        setActiveTab('grn');
      }
      return;
    }

    // Point 27 & Requirement 51: Automatically generate QC records ONLY when explicitly submitted to QC
    if (isCompleted && enrichedGRN.isSubmittedToQC === true && (enrichedGRN.status === 'Completed' || enrichedGRN.status === 'Submitted to QC')) {
      const fabricBatches = [];
      const fabricMap = {}; // fName -> { meters, pieces, bales }

      (enrichedGRN.bales || []).forEach((b, bIdx) => {
        const bNo = b.baleNo || (bIdx + 1);
        if (b.isMixedFabric && b.pieces && b.pieces.length > 0) {
          // Point 27: Mixed fabric bale - scan pieces for individual fabric qualities
          b.pieces.forEach((p, pIdx) => {
            const fLbl = p.fabricQuality || b.fabricItemLabel || enrichedGRN.fabricName || 'Fabric';
            const pLen = Number(p.length) || 0;
            if (!fabricMap[fLbl]) {
              fabricMap[fLbl] = { meters: 0, pieces: [], bales: new Set() };
            }
            fabricMap[fLbl].meters += pLen;
            fabricMap[fLbl].pieces.push({ pieceNo: p.pieceNo || `Pc ${pIdx + 1}`, length: pLen, baleNo: bNo });
            fabricMap[fLbl].bales.add(bNo);
          });
        } else {
          const fLbl = b.fabricItemLabel || enrichedGRN.fabricName || 'Fabric';
          const bLen = Number(b.totalLength) || (b.pieces || []).reduce((s, p) => s + (Number(typeof p === 'object' ? p.length : p) || 0), 0);
          if (!fabricMap[fLbl]) {
            fabricMap[fLbl] = { meters: 0, pieces: [], bales: new Set() };
          }
          fabricMap[fLbl].meters += bLen;
          (b.pieces || []).forEach((p, pIdx) => {
            const pLen = Number(typeof p === 'object' ? p.length : p) || 0;
            fabricMap[fLbl].pieces.push({ pieceNo: (typeof p === 'object' ? p.pieceNo : null) || `Pc ${pIdx + 1}`, length: pLen, baleNo: bNo });
          });
          fabricMap[fLbl].bales.add(bNo);
        }
      });

      const poIds = (enrichedGRN.linkedPOs && enrichedGRN.linkedPOs.length > 0)
        ? enrichedGRN.linkedPOs
        : (enrichedGRN.poId ? [enrichedGRN.poId] : []);
      const linkedPO = purchaseOrders.find((p) => poIds.includes(p.id));
      const poItems = linkedPO?.items || [];

      const uniqueFabrics = Object.keys(fabricMap);
      if (uniqueFabrics.length > 0) {
        uniqueFabrics.forEach((fLbl, idx) => {
          const data = fabricMap[fLbl];
          const cleanFabricName = fLbl.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\([^)]*\)/g, '').replace(/\s*—.*$/, '').trim();
          const cleanLower = cleanFabricName.toLowerCase();
          const matchingFabric = fabrics.find((f) => f.qualityName === fLbl || f.qualityName === cleanFabricName || fLbl.includes(f.qualityName));

          const matchedPoItem = poItems.find((it) => {
            const itName = (it.fabricName || it.fabricQuality || '')
              .replace(/^\[[^\]]+\]\s*/, '')
              .replace(/\s*\([^)]*\)/g, '')
              .replace(/\s*—.*$/, '')
              .trim()
              .toLowerCase();
            return itName === cleanLower || cleanLower.includes(itName) || itName.includes(cleanLower);
          }) || poItems[idx] || poItems[0];

          let expWidth = '44';
          if (matchedPoItem?.width !== undefined && matchedPoItem?.width !== null && String(matchedPoItem.width).trim() !== '') {
            expWidth = String(matchedPoItem.width).replace(/"/g, '').trim();
          } else if (enrichedGRN.width) {
            expWidth = String(enrichedGRN.width).replace(/"/g, '').trim();
          } else if (enrichedGRN.pannaWidth) {
            expWidth = String(enrichedGRN.pannaWidth).replace(/"/g, '').trim();
          } else if (matchingFabric?.pannaWidth) {
            expWidth = String(matchingFabric.pannaWidth).replace(/"/g, '').trim();
          }

          let expFold = '100';
          if (matchedPoItem?.fold !== undefined && matchedPoItem?.fold !== null && String(matchedPoItem.fold).trim() !== '') {
            expFold = String(matchedPoItem.fold).replace(/%/g, '').trim();
          } else if (enrichedGRN.fold) {
            expFold = String(enrichedGRN.fold).replace(/%/g, '').trim();
          } else if (enrichedGRN.fabricFolding) {
            expFold = String(enrichedGRN.fabricFolding).replace(/%/g, '').trim();
          }

          fabricBatches.push({
            fabricName: fLbl,
            fabricId: matchingFabric?.id || matchedPoItem?.fabricId || '',
            colorName: matchedPoItem?.colorName || matchedPoItem?.color || (enrichedGRN.colorName && enrichedGRN.colorName !== 'Natural' ? enrichedGRN.colorName : ''),
            expectedWidth: expWidth,
            expectedFold: expFold,
            totalReceivedMeters: Math.round(data.meters * 100) / 100,
            pieces: data.pieces,
            baleRefs: Array.from(data.bales).join(', '),
            itemIdx: idx
          });
        });
      }

      // Fallback if no bales entered
      if (fabricBatches.length === 0) {
        let expFold = '100';
        let expWidth = '44';
        let singleFabricName = enrichedGRN.fabricName || '';
        let singleColorName = enrichedGRN.colorName || '';

        if (poItems.length > 0) {
          const item = poItems[0];
          if (item.fold !== undefined && item.fold !== null && String(item.fold).trim() !== '') {
            expFold = String(item.fold).replace(/%/g, '').trim();
          }
          if (item.width !== undefined && item.width !== null && String(item.width).trim() !== '') {
            expWidth = String(item.width).replace(/"/g, '').trim();
          }
          if (item.fabricName || item.fabricQuality) singleFabricName = item.fabricName || item.fabricQuality;
          if (item.color || item.colorName) singleColorName = item.color || item.colorName;
        } else if (enrichedGRN.width || enrichedGRN.pannaWidth) {
          expWidth = String(enrichedGRN.width || enrichedGRN.pannaWidth).replace(/"/g, '').trim();
        }

        if (expWidth === '44' && singleFabricName) {
          const matchingFabric = fabrics.find((f) => f.qualityName === singleFabricName);
          if (matchingFabric && matchingFabric.pannaWidth) {
            expWidth = String(matchingFabric.pannaWidth).replace(/"/g, '').trim();
          }
        }

        fabricBatches.push({
          fabricName: singleFabricName || 'Grey Cotton Fabrics (100*100)',
          fabricId: enrichedGRN.fabricId || '',
          colorName: singleColorName && singleColorName !== 'Natural' ? singleColorName : '',
          expectedWidth: expWidth,
          expectedFold: expFold,
          totalReceivedMeters: Number(enrichedGRN.declaredTotalMeters) || Number(enrichedGRN.totalQty) || 2000,
          pieces: [],
          baleRefs: '',
          itemIdx: 0
        });
      }

      // Create or update QC records for each fabric batch
      const newOrUpdatedQCs = [];
      fabricBatches.forEach((batch, bIdx) => {
        const qcId = fabricBatches.length > 1
          ? `QC-${enrichedGRN.id.replace('GRN-', '')}-F${bIdx + 1}`
          : `QC-${String(Math.floor(1000 + Math.random() * 9000))}`;

        const existingQC = qualityChecks.find((q) => q.id === qcId || (fabricBatches.length === 1 && q.grnRef === enrichedGRN.id));

        const qcRecord = {
          id: existingQC ? existingQC.id : qcId,
          grnRef: enrichedGRN.id,
          againstRef: (enrichedGRN.linkedPOs && enrichedGRN.linkedPOs.join(', ')) || enrichedGRN.poId || '',
          fabricName: batch.fabricName,
          fabricId: batch.fabricId,
          colorName: batch.colorName,
          inspectionScope: 'Whole Shipment',
          baleRef: batch.baleRefs ? `Bale ${batch.baleRefs}` : '',
          pieceRef: batch.pieces && batch.pieces.length > 0 ? `${batch.pieces.length} Piece(s)` : '',
          pieces: batch.pieces || [],
          inspectorName: '',
          expectedWidth: batch.expectedWidth,
          actualWidth: '',
          expectedFold: batch.expectedFold,
          actualFold: '',
          totalReceivedMeters: batch.totalReceivedMeters,
          receivedQty: batch.totalReceivedMeters,
          photos: [],
          notes: '',
          qcStatus: existingQC?.qcStatus || 'Pending',
          adminDecision: '',
          adminRemarks: '',
          createdAt: existingQC?.createdAt || now,
          updatedAt: now,
          dateTime: new Date().toLocaleString('en-GB'),
          createdBy: 'System QC Agent'
        };

        newOrUpdatedQCs.push(qcRecord);
        api.saveQualityCheck(qcRecord).catch((e) => console.warn('Auto QC save sync error:', e));
        addAuditLog('Create', 'Quality Check', qcRecord.id, 'Auto QC Record', 'None', `Generated from ${enrichedGRN.id} (${batch.fabricName})`);
      });

      setQualityChecks((prev) => {
        const targetIds = new Set(newOrUpdatedQCs.map((q) => q.id));
        const filteredPrev = prev.filter((q) => !targetIds.has(q.id) && q.grnRef !== enrichedGRN.id);
        return [...newOrUpdatedQCs, ...filteredPrev];
      });

      // Open GRN Detail View with full QC status and inspection section
      setSelectedGRN(enrichedGRN);
      setSelectedQC(newOrUpdatedQCs[0]);
      setActiveTab('grn');
      setActiveGrnView('detail');
      return;
    }

    // If saving draft progress (e.g. Save Bale, Save All Bales, Save Header) without requesting exit, keep user on current form!
    if (!isCompleted && !shouldExitToList) {
      setSelectedGRN(enrichedGRN);
      return;
    }

    // Exiting out to GRN List (Save Progress, Complete, etc.)
    setSelectedGRN(null);
    setActiveGrnView('list');
    setActiveTab('grn');
    if (onNavigate) onNavigate('/goods-inward');
  };

  const handleSaveQC = (qcData) => {
    const isEdit = qualityChecks.some((q) => q.id === qcData.id);
    const now = Date.now();
    const enrichedQC = {
      ...qcData,
      createdAt: qcData.createdAt || (isEdit ? qualityChecks.find((q) => q.id === qcData.id)?.createdAt : null) || now,
      updatedAt: now
    };
    if (isEdit) {
      setQualityChecks((prev) => prev.map((q) => (q.id === enrichedQC.id ? enrichedQC : q)));
    } else if (qcData.originalQcId) {
      const targetGrn = grns.find((g) => g && (g.id === qcData.grnRef || (qcData.grnRef && g.id.includes(qcData.grnRef.replace('GRN-', '')))));
      const linkedPO = targetGrn ? purchaseOrders.find((p) => p && (p.id === targetGrn.poId || (targetGrn.linkedPOs && targetGrn.linkedPOs.includes(p.id)))) : null;
      const poItems = linkedPO?.items || [];
      const baleFabrics = Array.from(new Set((targetGrn?.bales || []).map((b) => b.fabricItemLabel).filter(Boolean)));

      const siblingBatches = [];
      if (poItems.length > 1) {
        poItems.forEach((it, idx) => {
          const sId = `QC-${(targetGrn?.id || qcData.grnRef || '').replace('GRN-', '')}-F${idx + 1}`;
          if (sId !== enrichedQC.id) {
            let sMeters = 0;
            (targetGrn?.bales || []).forEach((b) => {
              const bLbl = (b.fabricItemLabel || '').toLowerCase();
              const itLbl = (it.fabricName || it.fabricQuality || '').toLowerCase();
              if (b.itemIdx === idx || (bLbl && (bLbl.includes(itLbl) || itLbl.includes(bLbl)))) {
                const bLen = (b.pieces || []).reduce((ps, p) => ps + (Number(typeof p === 'object' ? p.length : p) || 0), 0);
                sMeters += bLen > 0 ? bLen : (Number(b.totalLength) || 0);
              }
            });
            if (sMeters <= 0) {
              sMeters = Number(it.quantity) || Math.round((Number(targetGrn?.declaredTotalMeters || targetGrn?.totalQty || 0)) / poItems.length);
            }
            siblingBatches.push({
              id: sId,
              grnRef: targetGrn?.id || qcData.grnRef,
              againstRef: linkedPO?.id || targetGrn?.poId || '',
              fabricName: it.fabricName || it.fabricQuality || `Fabric Quality ${idx + 1}`,
              fabricId: it.fabricId || '',
              colorName: it.color || it.colorName || it.shade || '',
              expectedWidth: String(it.width || '44'),
              expectedFold: String(it.fold || '100'),
              totalReceivedMeters: sMeters,
              receivedQty: sMeters,
              qcStatus: 'Pending',
              createdAt: now,
              updatedAt: now,
              dateTime: new Date().toLocaleString('en-GB'),
              createdBy: 'System QC Agent'
            });
          }
        });
      } else if (baleFabrics.length > 1) {
        baleFabrics.forEach((fLbl, idx) => {
          const sId = `QC-${(targetGrn?.id || qcData.grnRef || '').replace('GRN-', '')}-F${idx + 1}`;
          if (sId !== enrichedQC.id) {
            let sMeters = 0;
            (targetGrn?.bales || []).forEach((b) => {
              if (b.fabricItemLabel === fLbl) {
                const bLen = (b.pieces || []).reduce((ps, p) => ps + (Number(typeof p === 'object' ? p.length : p) || 0), 0);
                sMeters += bLen > 0 ? bLen : (Number(b.totalLength) || 0);
              }
            });
            if (sMeters <= 0) {
              sMeters = Math.round((Number(targetGrn?.declaredTotalMeters || targetGrn?.totalQty || 0)) / baleFabrics.length);
            }
            siblingBatches.push({
              id: sId,
              grnRef: targetGrn?.id || qcData.grnRef,
              againstRef: targetGrn?.poId || '',
              fabricName: fLbl,
              expectedWidth: String(targetGrn?.pannaWidth || '44'),
              expectedFold: String(targetGrn?.fabricFolding || '100'),
              totalReceivedMeters: sMeters,
              receivedQty: sMeters,
              qcStatus: 'Pending',
              createdAt: now,
              updatedAt: now,
              dateTime: new Date().toLocaleString('en-GB'),
              createdBy: 'System QC Agent'
            });
          }
        });
      }

      setQualityChecks((prev) => {
        const remaining = prev.filter((q) => q.id !== qcData.originalQcId && q.id !== enrichedQC.id);
        const missingSiblings = siblingBatches.filter((s) => !remaining.some((r) => r.id === s.id));
        missingSiblings.forEach((s) => {
          api.saveQualityCheck(s).catch((e) => console.warn('Sibling QC auto-save error:', e));
        });
        return [enrichedQC, ...missingSiblings, ...remaining];
      });
    } else {
      setQualityChecks((prev) => [enrichedQC, ...prev]);
    }

    api.saveQualityCheck(enrichedQC).catch((e) => console.warn('QC save sync error:', e));
    addAuditLog('Update', 'Quality Check', qcData.id, 'QC Status', 'Pending', qcData.qcStatus);

    // Lock the linked GRN once QC is actioned (OK, Partial OK, Reject, Send for Admin Approval)
    const linkedGrn = grns.find((g) => g.id === qcData.grnRef);
    if (linkedGrn) {
      let finalGrnStatus = 'QC In Progress';
      if (qcData.qcStatus === 'OK' || qcData.qcStatus === 'Partial OK') {
        finalGrnStatus = qcData.heldBackQty > 0 ? 'QC Approved (Partial Holdback)' : 'QC Approved';
      } else if (qcData.qcStatus === 'Reject') {
        finalGrnStatus = 'QC Rejected';
      } else if (qcData.qcStatus === 'Send for Admin Approval' || qcData.qcStatus === 'Pending Admin Approval') {
        finalGrnStatus = 'Pending Admin Approval';
      }

      const updatedGrn = {
        ...linkedGrn,
        status: finalGrnStatus,
        qcStatus: qcData.qcStatus,
        isQcActioned: true, // LOCK the GRN: Bales and inward quantities can no longer be edited!
        qcDecidedAt: new Date().toLocaleString('en-GB')
      };

      setGrns((prev) => prev.map((g) => (g.id === updatedGrn.id ? updatedGrn : g)));
      api.saveGRN(updatedGrn).catch((e) => console.warn('GRN lock status sync error:', e));
      addAuditLog('Lock', 'GRN', linkedGrn.id, 'QC Processing Lock', 'Editable', `Locked (${finalGrnStatus})`);
    }

    // 1. ADD APPROVED PORTION DIRECTLY TO STOCK POOL
    const goodMeters = Number(qcData.goodQty) || 0;
    if (goodMeters > 0) {
      const linkedPO = purchaseOrders.find((p) => p.id === linkedGrn?.poId || (linkedGrn?.linkedPOs && linkedGrn.linkedPOs.includes(p.id)));
      const poItem = linkedPO?.items?.find((it) => it.fabricName === linkedGrn?.fabricName || it.fabricQuality === linkedGrn?.fabricName) || linkedPO?.items?.[0];

      let fabricName = linkedGrn?.fabricName || poItem?.fabricName || poItem?.fabricQuality || 'Fabric Quality';
      const widthVal = qcData.actualWidth ? `${qcData.actualWidth}"` : (qcData.expectedWidth ? `${qcData.expectedWidth}"` : (poItem?.width ? `${poItem.width}"` : '44"'));

      // Check bale label for color if present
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

      let colorVal = qcData.colorName || linkedGrn?.colorName || baleColor || poItem?.colorName || poItem?.color || '';
      // If it was defaulted to 'White' upstream but PO/GRN had no color specified, do not force 'White'
      if (colorVal.toLowerCase() === 'white' && !poItem?.colorName && !poItem?.color && !linkedGrn?.colorName && !baleColor) {
        colorVal = '';
      }
      if (colorVal === 'Ivory' && (baleColor || poItem?.colorName)) {
        colorVal = baleColor || poItem?.colorName;
      }

      const matchedFabric = fabrics.find((f) => (f.qualityName || f.name)?.toLowerCase() === fabricName.toLowerCase());
      const resolvedFabricId = linkedGrn?.fabricId || matchedFabric?.id || poItem?.fabricId || 'FAB-0001';

      if (!colorVal) {
        const lowerFab = (fabricName || '').toLowerCase();
        if (lowerFab.includes('grey') || lowerFab.includes('greige') || lowerFab.includes('raw') || lowerFab.includes('kora') || lowerFab.includes('undyed')) {
          colorVal = 'Raw / Greige';
        } else {
          colorVal = '';
        }
      }

      // Match hex
      const lowerCol = (colorVal || '').toLowerCase();
      const matchedColor = colors.find((c) => c.name?.toLowerCase() === lowerCol || c.hex?.toLowerCase() === lowerCol);
      let colorHexVal = matchedColor?.hex || linkedGrn?.colorHex || poItem?.colorHex || null;
      if (!colorHexVal) {
        if (lowerCol === 'white') colorHexVal = '#FFFFFF';
        else if (lowerCol === 'ivory') colorHexVal = '#FFFFF0';
        else if (lowerCol.includes('grey') || lowerCol.includes('greige') || lowerCol.includes('natural')) colorHexVal = '#DCD7CE';
        else colorHexVal = colorVal ? '#C86D51' : null;
      }

      const newStockLot = {
        id: `SP-${Date.now()}`,
        fabricId: resolvedFabricId,
        fabricName: fabricName,
        width: widthVal,
        colorId: matchedColor?.id || linkedGrn?.colorId || null,
        colorName: colorVal,
        colorHex: colorHexVal,
        qty: goodMeters,
        source: 'QC approved',
        sourceType: 'GRN',
        poId: linkedGrn?.linkedPOs?.[0] || linkedPO?.id || 'PO-1001',
        grnId: qcData.grnRef,
        decidedAt: new Date().toLocaleDateString('en-GB')
      };

      setStockPool((prev) => [newStockLot, ...prev]);
      addAuditLog('Inward', 'Stock Pool', newStockLot.id, 'Approved Stock Inward', 'None', `${goodMeters}m (${fabricName} - ${colorVal})`);
    }

    // 2. DEFECT / FLAGGED PIECES HELD BACK FOR ADMIN REVIEW OR REJECTION
    const heldBackMeters = Number(qcData.heldBackQty) || 0;
    const isWholeRejected = qcData.qcStatus === 'Reject';
    const isSentToAdmin = qcData.qcStatus === 'Send for Admin Approval' || qcData.qcStatus === 'Pending Admin Approval';
    const hasDefectivePieces = Array.isArray(qcData.issuePieces) && qcData.issuePieces.length > 0;

    if (heldBackMeters > 0 || isWholeRejected || isSentToAdmin) {
      const rejQty = heldBackMeters > 0 ? heldBackMeters : (Number(linkedGrn?.declaredTotalMeters) || 100);
      const pieceLabel = hasDefectivePieces
        ? qcData.issuePieces.map((p) => `Bale ${p.baleNo} - Piece ${p.pieceNo} (${p.status})`).join(', ')
        : (isWholeRejected ? 'Whole Shipment Rejected' : (isSentToAdmin ? 'Whole Shipment to Admin' : 'Defect Qty Held Back'));

      const allQcPhotos = [
        ...(qcData.photos || []),
        ...Object.values(qcData.pieceInspections || {}).flatMap((p) => p?.photos || [])
      ];
      const uniqueQcPhotos = Array.from(new Map(allQcPhotos.map((p) => [p.url || p.name, p])).values());

      const newRej = {
        id: `REJ-${String(Math.floor(1000 + Math.random() * 9000))}`,
        sourceQcRef: qcData.id,
        grnRef: qcData.grnRef,
        poRef: linkedGrn?.linkedPOs?.[0] || 'PO-0001',
        vendorName: linkedGrn?.vendorName || 'M.S. Textiles',
        baleRef: qcData.baleRef || 'Multiple Bales',
        pieceRef: pieceLabel,
        fabricName: linkedGrn?.fabricName || 'Fabric Quality',
        quantity: rejQty,
        reason: qcData.defectReason || qcData.notes || 'Defective fabric identified during QC inspection.',
        dateFlagged: new Date().toLocaleDateString('en-GB'),
        status: isWholeRejected ? 'In Pool' : 'Pending Admin Review',
        heldBackPieces: qcData.issuePieces || [],
        photos: uniqueQcPhotos,
        actionDetails: null
      };

      setRejectedStock((prev) => [newRej, ...prev]);
      api.saveRejectedStock(newRej).catch((e) => console.warn('Rejected stock sync error:', e));
      addAuditLog('Holdback', 'Rejected Stock', newRej.id, 'Held Back for Admin', 'QC Inspection', `${rejQty}m (${newRej.status})`);
    }
  };

  // Admin Resolution of Damaged / Held-back Items (Matches Screenshot 5)
  const handleDamagedResolve = (damagedItem, decision, note = '') => {
    const targetId = (damagedItem.id && String(damagedItem.id).startsWith('REJ-'))
      ? damagedItem.id
      : (damagedItem.sourceQcRef ? `REJ-${damagedItem.sourceQcRef}` : (damagedItem.id ? `REJ-${damagedItem.id}` : `REJ-${Date.now()}`));

    const sourceQc = damagedItem.sourceQcRef || (damagedItem.id && String(damagedItem.id).startsWith('QC-') ? damagedItem.id : selectedQC?.id);
    const grnRef = damagedItem.grnRef || selectedQC?.grnRef;
    const poRef = damagedItem.poRef || selectedGRN?.linkedPOs?.[0] || 'PO-1001';
    const fabricName = damagedItem.fabricName || selectedGRN?.fabricName || 'Tussar Silk';
    const vendorName = damagedItem.vendorName || selectedGRN?.vendorName || 'M.S. Textiles';
    const lotQty = Number(damagedItem.quantity) || Number(damagedItem.defectiveQty) || Number(damagedItem.heldBackQty) || 100;

    // 1. Remove previous entry tied to this damaged item from stockPool if any to prevent double-counting
    let updatedStockPool = stockPool.filter((s) => s.damagedItemId !== targetId && s.damagedItemId !== damagedItem.id);

    // 2. Check if decision is an approval / transfer to stock pool
    const isApprovalDecision =
      decision === 'Reversed (treated as good)' ||
      decision === 'Approve' ||
      decision === 'Approved' ||
      decision === 'Accept' ||
      decision === 'Accepted' ||
      decision === 'Transfer to Main Stock Pool' ||
      decision === 'Approve — Add to Stock Pool' ||
      String(decision).toLowerCase().includes('stock pool') ||
      String(decision).toLowerCase().includes('good') ||
      String(decision).toLowerCase().includes('approve');

    if (isApprovalDecision) {
      const newLot = {
        id: `SP-${Date.now()}`,
        fabricId: damagedItem.fabricId || selectedGRN?.fabricId || 'FAB-001',
        fabricName: fabricName,
        width: damagedItem.width || selectedGRN?.width || '42"',
        colorId: damagedItem.colorId || selectedGRN?.colorId || null,
        colorName: damagedItem.colorName || selectedGRN?.colorName || 'Ivory',
        colorHex: damagedItem.colorHex || selectedGRN?.colorHex || '#FFFFF0',
        qty: lotQty,
        source: 'Admin Approved — Added to Stock Pool',
        sourceType: 'Damaged Reversal',
        poId: poRef,
        grnId: grnRef,
        qcId: sourceQc,
        damagedItemId: targetId,
        decidedAt: new Date().toLocaleDateString('en-GB')
      };
      updatedStockPool = [newLot, ...updatedStockPool];
      addAuditLog('Resolution', 'Damaged Item', targetId, 'Resolution Decision', damagedItem.status || 'Pending Admin Review', `${decision} (${lotQty}m added to Stock Pool)`, note);
    } else {
      addAuditLog('Resolution', 'Damaged Item', targetId, 'Resolution Decision', damagedItem.status || 'Pending Admin Review', decision, note);
    }

    setStockPool(updatedStockPool);
    try {
      localStorage.setItem('raindrop_stock_pool_v1', JSON.stringify(updatedStockPool));
    } catch (e) { }

    // 3. Update or Add damagedItem in rejectedStock
    const updatedDamaged = {
      ...damagedItem,
      id: targetId,
      sourceQcRef: sourceQc,
      grnRef: grnRef,
      poRef: poRef,
      fabricName: fabricName,
      vendorName: vendorName,
      quantity: lotQty,
      status: decision,
      resolutionNote: note,
      resolvedAt: new Date().toLocaleDateString('en-GB'),
      actionDetails: {
        decision,
        note,
        resolvedAt: new Date().toLocaleDateString('en-GB')
      }
    };

    setRejectedStock((prev) => {
      const exists = prev.some(
        (item) => item.id === targetId || item.id === damagedItem.id || (sourceQc && item.sourceQcRef === sourceQc)
      );
      let nextList;
      if (exists) {
        nextList = prev.map((item) =>
          (item.id === targetId || item.id === damagedItem.id || (sourceQc && item.sourceQcRef === sourceQc))
            ? updatedDamaged
            : item
        );
      } else {
        nextList = [updatedDamaged, ...prev];
      }
      try {
        localStorage.setItem('raindrop_rejected_stock_v1', JSON.stringify(nextList));
      } catch (e) { }
      return nextList;
    });

    setSelectedDamagedItem(updatedDamaged);

    // 4. Sync to MySQL Backend API
    api.saveRejectedStock(updatedDamaged).catch((e) => console.warn('Rejected stock sync error:', e));

    // 5. Update linked Quality Check state & MySQL API
    setQualityChecks((prev) => {
      const nextQcs = prev.map((q) => {
        if (q.id === sourceQc || (grnRef && q.grnRef === grnRef)) {
          const nextQc = {
            ...q,
            adminDecision: decision,
            adminRemarks: note || `Admin resolution: ${decision}`,
            qcStatus: isApprovalDecision ? 'OK' : q.qcStatus
          };
          api.saveQualityCheck(nextQc).catch((e) => console.warn('QC save sync error:', e));
          if (selectedQC && (selectedQC.id === q.id || selectedQC.grnRef === grnRef)) {
            setSelectedQC(nextQc);
          }
          return nextQc;
        }
        return q;
      });
      try {
        localStorage.setItem('raindrop_qcs_v1', JSON.stringify(nextQcs));
      } catch (e) { }
      return nextQcs;
    });

    // 6. Update linked GRN state & MySQL API if applicable
    if (grnRef) {
      setGrns((prev) => {
        const nextGrns = prev.map((g) => {
          if (g.id === grnRef) {
            const nextG = {
              ...g,
              status: isApprovalDecision ? 'QC Approved' : g.status,
              qcStatus: isApprovalDecision ? 'OK' : g.qcStatus,
              isQcActioned: true
            };
            api.saveGRN(nextG).catch((e) => console.warn('GRN sync error:', e));
            if (selectedGRN && selectedGRN.id === g.id) {
              setSelectedGRN(nextG);
            }
            return nextG;
          }
          return g;
        });
        try {
          localStorage.setItem('raindrop_grns_v1', JSON.stringify(nextGrns));
        } catch (e) { }
        return nextGrns;
      });
    }
  };

  return (
    <div className="p-4" style={{ minHeight: '100vh', background: '#f8f9fa' }}>
      <style>{`
        input.no-spinner::-webkit-outer-spin-button,
        input.no-spinner::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        input.no-spinner {
          -moz-appearance: textfield;
        }
      `}</style>


      {/* RENDER ACTIVE MODULE / SUBMODULE */}
      {/* TAB 0: OVERVIEW DASHBOARD (Synchronized in Real-Time) */}
      {activeTab === 'overview' && (
        <GlobalERPOverviewDashboard
          vendors={vendors}
          fabrics={fabrics}
          transporters={transporters}
          purchaseOrders={purchaseOrders}
          grns={grns}
          qualityChecks={qualityChecks}
          rejectedStock={rejectedStock}
          auditLogs={auditLogs}
          onNavigateTab={(tab, extra) => {
            if (tab === 'orders' || (typeof tab === 'string' && tab.startsWith('/orders'))) {
              if (onNavigate) {
                onNavigate(tab.startsWith('/') ? tab : '/orders', extra);
              }
              return;
            }
            setActiveTab(tab);
            if (tab === 'pos') setActivePoView('list');
            if (tab === 'grn') setActiveGrnView('list');
            if (tab === 'qc') setActiveQcView('list');
            if (onNavigate && tabToRouteMap[tab]) {
              onNavigate(tabToRouteMap[tab]);
            }
          }}
          onOpenAuditModal={() => setShowAuditModal(true)}
        />
      )}

      {/* TAB 1: PURCHASE ORDERS */}
      {activeTab === 'pos' && (
        <>
          {activePoView === 'list' && (
            <PurchaseOrderList
              purchaseOrders={purchaseOrders}
              vendors={vendors}
              grns={grns}
              onNewPO={() => {
                setSelectedPO(null);
                setActivePoView('form');
              }}
              onSelectPO={(po) => {
                setSelectedPO(po);
                setActivePoView('form');
              }}
              onPrintPO={(po) => {
                setSelectedPO(po);
                setActivePoView('print');
              }}
              onInwardGRN={handleInwardFromPO}
              onViewGRN={handleViewGRN}
            />
          )}

          {activePoView === 'form' && (
            <PurchaseOrderForm
              po={selectedPO}
              purchaseOrders={purchaseOrders}
              vendors={vendors}
              fabrics={fabrics}
              orders={salesOrders}
              grns={grns}
              qualityChecks={qualityChecks}
              onBack={handleExitPOForm}
              onCancel={handleExitPOForm}
              onSavePO={(savedPo, stayInView = false) => {
                handleSavePO(savedPo, stayInView);
                if (!stayInView) {
                  handleExitPOForm();
                }
              }}
              onPrintPO={(po) => {
                setSelectedPO(po);
                setActivePoView('print');
              }}
              onInwardGRN={handleInwardFromPO}
              onViewGRN={handleViewGRN}
              onViewQC={handleViewQC}
              onSaveVendor={(v) => {
                setVendors((prev) => {
                  const exists = prev.some((item) => item.id === v.id);
                  return exists ? prev.map((item) => (item.id === v.id ? v : item)) : [v, ...prev];
                });
                api.saveVendor(v).catch((e) => console.warn('Vendor save sync error:', e));
                addAuditLog('Save', 'Vendor Master', v.id, 'Vendor Details', 'Record', v.name);
              }}
              onSaveFabric={(f) => {
                setFabrics((prev) => {
                  const exists = prev.some((item) => item.id === f.id);
                  return exists ? prev.map((item) => (item.id === f.id ? f : item)) : [f, ...prev];
                });
                api.saveFabric(f).catch((e) => console.warn('Fabric save sync error:', e));
                addAuditLog('Save', 'Fabric Master', f.id, 'Fabric Quality', 'Record', f.qualityName);
              }}
              colors={colors}
              onSaveColor={(c) => {
                const normalizedColor = {
                  ...c,
                  hex: c.hex || c.hexCode || '#333333',
                  hexCode: c.hexCode || c.hex || '#333333',
                  pantone: c.pantone || c.pantoneCode || '',
                  pantoneCode: c.pantoneCode || c.pantone || '',
                  active: c.active !== false
                };
                setColors((prev) => {
                  const exists = prev.some((item) => item.id === normalizedColor.id);
                  const next = exists ? prev.map((item) => (item.id === normalizedColor.id ? normalizedColor : item)) : [normalizedColor, ...prev];
                  setStoredColorsMaster(next);
                  return next;
                });
                api.saveColor(normalizedColor).catch((e) => console.warn('Color save sync error:', e));
                addAuditLog('Save', 'Color Master', normalizedColor.id, 'Color Definition', 'Record', normalizedColor.name);
              }}
            />
          )}

          {activePoView === 'print' && (
            <PurchaseOrderInvoicePrint po={selectedPO} onBack={() => setActivePoView('form')} />
          )}
        </>
      )}

      {/* TAB 2: GOODS RECEIPT (GRN) */}
      {activeTab === 'grn' && (
        <>
          {activeGrnView === 'list' && (
            <GRNList
              grns={grns}
              qualityChecks={qualityChecks}
              onNewGRN={() => {
                setSelectedGRN(null);
                setActiveGrnView('form');
              }}
              onSelectGRN={(g) => {
                setSelectedGRN(g);
                setActiveGrnView('detail');
              }}
              onEditGRN={(g) => {
                const isDraft = ['Draft', 'Bale Entry in Progress', 'Header Saved'].includes(g.status) || !g.status;
                const isLocked = !isDraft && Boolean(
                  g.isQcActioned ||
                  (g.qcStatus && g.qcStatus !== 'Pending') ||
                  ['QC Approved', 'QC Rejected', 'QC Passed', 'QC In Progress', 'Pending Admin Approval'].includes(g.status) ||
                  (qualityChecks || []).some((q) => q && (q.grnRef === g.id || q.grnId === g.id) && ((q.qcStatus && q.qcStatus !== 'Pending') || ['In Progress', 'Completed', 'Approved', 'Rejected', 'Passed'].includes(q.status)))
                );
                if (isLocked) {
                  alert(`GRN ${g.id} is locked because Quality Check (QC) inspection has already started or been actioned. It cannot be edited.`);
                  setSelectedGRN(g);
                  setActiveGrnView('detail');
                  return;
                }
                const liveM = (g.bales || []).reduce((sum, b) => {
                  const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
                  return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
                }, 0);
                const liveEntered = Number(g.totalMetersEntered) || liveM;
                let resolvedDecMeters = Number(g.declaredTotalMeters) || Number(g.totalQty) || 0;
                if (liveEntered > 0 && resolvedDecMeters === 0) {
                  resolvedDecMeters = liveEntered;
                }
                setSelectedGRN({
                  ...g,
                  declaredTotalMeters: resolvedDecMeters,
                  totalQty: resolvedDecMeters > 0 ? String(resolvedDecMeters) : (g.totalQty || ''),
                  totalMetersEntered: liveEntered > 0 ? liveEntered : g.totalMetersEntered,
                  openFullEdit: true,
                  forceEditHeader: true
                });
                setActiveGrnView('form');
              }}
            />
          )}

          {activeGrnView === 'detail' && (
            <GRNDetailView
              grn={selectedGRN || (grns || []).find((g) => g && (g.id === selectedQC?.grnRef || (selectedQC?.grnRef && String(g.id || '').includes(String(selectedQC.grnRef).replace('GRN-', ''))))) || (grns && grns[0])}
              vendors={vendors}
              transporters={transporters}
              purchaseOrders={purchaseOrders}
              qualityChecks={qualityChecks}
              allGRNs={grns}
              onBack={() => {
                setSelectedGRN(null);
                setActiveGrnView('list');
              }}
              onEditGRN={(g) => {
                const isDraft = ['Draft', 'Bale Entry in Progress', 'Header Saved'].includes(g.status) || !g.status;
                const isLocked = !isDraft && Boolean(
                  g.isQcActioned ||
                  (g.qcStatus && g.qcStatus !== 'Pending') ||
                  ['QC Approved', 'QC Rejected', 'QC Passed', 'QC In Progress', 'Pending Admin Approval'].includes(g.status) ||
                  (qualityChecks || []).some((q) => q && (q.grnRef === g.id || q.grnId === g.id) && ((q.qcStatus && q.qcStatus !== 'Pending') || ['In Progress', 'Completed', 'Approved', 'Rejected', 'Passed'].includes(q.status)))
                );
                if (isLocked) {
                  alert(`GRN ${g.id} is locked because Quality Check (QC) inspection has already started or been actioned. It cannot be edited.`);
                  setSelectedGRN(g);
                  setActiveGrnView('detail');
                  return;
                }
                const liveM = (g.bales || []).reduce((sum, b) => {
                  const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
                  return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
                }, 0);
                const liveEntered = Number(g.totalMetersEntered) || liveM;
                let resolvedDecMeters = Number(g.declaredTotalMeters) || Number(g.totalQty) || 0;
                if (liveEntered > 0 && resolvedDecMeters === 0) {
                  resolvedDecMeters = liveEntered;
                }
                setSelectedGRN({
                  ...g,
                  declaredTotalMeters: resolvedDecMeters,
                  totalQty: resolvedDecMeters > 0 ? String(resolvedDecMeters) : (g.totalQty || ''),
                  totalMetersEntered: liveEntered > 0 ? liveEntered : g.totalMetersEntered,
                  openFullEdit: true,
                  forceEditHeader: true
                });
                setActiveGrnView('form');
              }}
              onEditHeader={(updatedGrn) => {
                const isLocked = Boolean(
                  !updatedGrn ||
                  updatedGrn.isQcActioned ||
                  (updatedGrn.qcStatus && updatedGrn.qcStatus !== 'Pending') ||
                  ['QC Approved', 'QC Rejected', 'QC Passed', 'QC In Progress', 'Pending Admin Approval'].includes(updatedGrn.status) ||
                  (qualityChecks || []).some((q) => q && (q.grnRef === updatedGrn.id || q.grnId === updatedGrn.id) && ((q.qcStatus && q.qcStatus !== 'Pending') || ['In Progress', 'Completed', 'Approved', 'Rejected', 'Passed'].includes(q.status)))
                );
                if (isLocked) {
                  alert('Receipt details cannot be edited because Quality Check (QC) inspection has already started or been actioned.');
                  return;
                }
                const resolvedDecMeters = Number(updatedGrn.declaredTotalMeters) || Number(updatedGrn.totalQty) || 0;
                const normalized = {
                  ...updatedGrn,
                  declaredTotalMeters: resolvedDecMeters,
                  totalQty: resolvedDecMeters > 0 ? String(resolvedDecMeters) : (updatedGrn.totalQty || ''),
                  lrNumber: updatedGrn.lrNumber || updatedGrn.lrNo || '',
                  lrNo: updatedGrn.lrNumber || updatedGrn.lrNo || ''
                };
                setGrns((prev) => (prev || []).map((g) => (g && g.id === normalized.id ? normalized : g)));
                setSelectedGRN(normalized);
                api.saveGRN(normalized).catch((e) => console.warn('GRN header save sync error:', e));

                // Synchronize linked Quality Checks
                setQualityChecks((prev) =>
                  (prev || []).map((q) => {
                    if (q && q.grnRef === normalized.id) {
                      const updatedQC = {
                        ...q,
                        vendorChallanNo: normalized.vendorChallanNo,
                        vendorInvoiceNo: normalized.vendorInvoiceNo,
                        transporterName: normalized.transporterName,
                        lrNumber: normalized.lrNumber,
                        expectedFold: normalized.foldingCms || normalized.expectedFold || q.expectedFold
                      };
                      api.saveQualityCheck(updatedQC).catch((err) => console.warn('QC sync error:', err));
                      return updatedQC;
                    }
                    return q;
                  })
                );

                addAuditLog('Update', 'GRN', normalized.id, 'GRN Header Details', 'Previous', `Updated Receipt Details (${normalized.vendorChallanNo || normalized.vendorInvoiceNo || normalized.id})`);
              }}
              onEditBales={(g) => {
                const isLocked = Boolean(
                  g.isQcActioned ||
                  (g.qcStatus && g.qcStatus !== 'Pending') ||
                  ['QC Approved', 'QC Rejected', 'QC Passed', 'QC In Progress', 'Pending Admin Approval'].includes(g.status) ||
                  (qualityChecks || []).some((q) => q && (q.grnRef === g.id || q.grnId === g.id) && ((q.qcStatus && q.qcStatus !== 'Pending') || ['In Progress', 'Completed', 'Approved', 'Rejected', 'Passed'].includes(q.status)))
                );
                if (isLocked) {
                  alert(`GRN ${g.id} is locked because Quality Check (QC) inspection has already started or been actioned. It cannot be edited.`);
                  setSelectedGRN(g);
                  setActiveGrnView('detail');
                  return;
                }
                const liveM = (g.bales || []).reduce((sum, b) => {
                  const pLen = (b.pieces || []).reduce((ps, p) => ps + (Number(p.length) || 0), 0);
                  return sum + (pLen > 0 ? pLen : (Number(b.totalLength) || 0));
                }, 0);
                const liveEntered = Number(g.totalMetersEntered) || liveM;
                let resolvedDecMeters = Number(g.declaredTotalMeters) || Number(g.totalQty) || 0;
                if (liveEntered > 0 && resolvedDecMeters === 0) {
                  resolvedDecMeters = liveEntered;
                }
                setSelectedGRN({
                  ...g,
                  declaredTotalMeters: resolvedDecMeters,
                  totalQty: resolvedDecMeters > 0 ? String(resolvedDecMeters) : (g.totalQty || ''),
                  totalMetersEntered: liveEntered > 0 ? liveEntered : g.totalMetersEntered,
                  openFullEdit: true,
                  forceEditHeader: true
                });
                setActiveGrnView('form');
              }}
              onSelectQCItem={(qcItem) => {
                setSelectedQC(qcItem);
                if (['Pending', 'Pending Admin Approval', 'Send for Admin Approval'].includes(qcItem.qcStatus)) {
                  setActiveTab('qc');
                  setActiveQcView('form');
                } else {
                  setActiveTab('qc');
                  setActiveQcView('detail');
                }
                if (onNavigate) onNavigate('/quality-batches');
              }}
            />
          )}

          {activeGrnView === 'form' && (
            <GRNForm
              key={selectedGRN ? selectedGRN.id : 'new-grn'}
              grn={selectedGRN}
              purchaseOrders={purchaseOrders}
              vendors={vendors}
              fabrics={fabrics}
              transporters={transporters}
              qualityChecks={qualityChecks}
              grns={grns}
              onBack={() => {
                setSelectedGRN(null);
                setActiveGrnView('list');
                setActiveTab('grn');
                if (onNavigate) onNavigate('/goods-inward');
              }}
              onExitToList={() => {
                setSelectedGRN(null);
                setActiveGrnView('list');
                setActiveTab('grn');
                if (onNavigate) onNavigate('/goods-inward');
              }}
              onSaveGRN={(grnData, isCompleted, shouldExitToList = false) => {
                handleSaveGRN(grnData, isCompleted, shouldExitToList);
              }}
              onSaveTransporter={(t) => {
                setTransporters((prev) => {
                  const exists = prev.some((item) => item.id === t.id);
                  return exists ? prev.map((item) => (item.id === t.id ? t : item)) : [t, ...prev];
                });
                api.saveTransporter(t).catch((e) => console.warn('Transporter save sync error:', e));
                addAuditLog('Save', 'Transporter Master', t.id, 'Logistics Carrier', 'Record', t.name);
              }}
            />
          )}
        </>
      )}

      {/* TAB 3: QUALITY CHECK (QC) */}
      {activeTab === 'qc' && (
        <>
          {activeQcView === 'list' && (
            <QualityCheckList
              qcRecords={qualityChecks}
              grns={grns}
              purchaseOrders={purchaseOrders}
              damagedItems={rejectedStock}
              onSelectQC={(qc) => {
                setSelectedQC(qc);
                if (['Pending', 'Pending Admin Approval', 'Send for Admin Approval'].includes(qc.qcStatus)) {
                  setActiveQcView('form');
                } else {
                  setActiveQcView('detail');
                }
                if (onNavigate) onNavigate('/quality-batches');
              }}
            />
          )}

          {activeQcView === 'detail' && (
            <QCDetailView
              qc={selectedQC || (qualityChecks && qualityChecks[0])}
              grn={(grns || []).find((g) => g && (g.id === selectedQC?.grnRef || (selectedQC?.grnRef && String(g.id || '').includes(String(selectedQC.grnRef).replace('GRN-', ''))))) || selectedGRN || (grns && grns[0])}
              purchaseOrder={(() => {
                const matchedGrn = (grns || []).find((g) => g && (g.id === selectedQC?.grnRef || (selectedQC?.grnRef && String(g.id || '').includes(String(selectedQC.grnRef).replace('GRN-', ''))))) || selectedGRN;
                const poId = matchedGrn?.linkedPOs?.[0] || matchedGrn?.poId || selectedQC?.againstRef || selectedQC?.poId;
                return purchaseOrders.find((p) => p.id === poId) || purchaseOrders[0];
              })()}
              stockEntries={stockPool}
              damagedItem={(rejectedStock || []).find((r) => r && (r.sourceQcRef === selectedQC?.id || r.grnRef === selectedQC?.grnRef))}
              onBackToGRN={() => {
                let targetGrn = (grns || []).find((g) => g && (g.id === selectedQC?.grnRef || (selectedQC?.grnRef && String(g.id || '').includes(String(selectedQC.grnRef).replace('GRN-', '')))))
                  || selectedGRN;
                if (!targetGrn) {
                  targetGrn = {
                    id: selectedQC?.grnRef || 'GRN-0001',
                    poId: 'PO-1001',
                    linkedPOs: ['PO-1001'],
                    vendorName: 'M.S. Textiles',
                    fabricName: 'Tussar Silk (42") — Ivory',
                    date: '2026-10-07',
                    status: 'QC Approved',
                    totalMetersEntered: 2000,
                    declaredTotalMeters: 2000,
                    bales: []
                  };
                }
                setSelectedGRN(targetGrn);
                setActiveTab('grn');
                setActiveGrnView('detail');
                if (onNavigate) onNavigate('/goods-inward');
              }}
              onBackToQC={() => {
                setActiveQcView('list');
              }}
              onViewResolveDamaged={(dItem) => {
                setSelectedDamagedItem(dItem);
                setActiveQcView('damaged');
              }}
              onViewStockPool={(stockTarget) => {
                setSelectedStockGroupKey(stockTarget || null);
                setActiveTab('stock_pool');
                if (onNavigate) onNavigate('/stock-pool');
              }}
            />
          )}

          {activeQcView === 'damaged' && (
            <DamagedItemDetailView
              damagedItem={selectedDamagedItem}
              qualityChecks={qualityChecks}
              onBack={() => setActiveQcView('detail')}
              onResolveDecision={handleDamagedResolve}
            />
          )}

          {activeQcView === 'form' && (
            <QualityCheckForm
              qc={selectedQC}
              grns={grns}
              purchaseOrders={purchaseOrders}
              fabrics={fabrics}
              onBack={() => setActiveQcView('list')}
              onSaveQC={(savedQC) => {
                handleSaveQC(savedQC);
                setSelectedQC(savedQC);
              }}
              onNavigateToStockPool={(stockTarget) => {
                setSelectedStockGroupKey(stockTarget || null);
                setActiveTab('stock_pool');
                if (onNavigate) onNavigate('/stock-pool');
              }}
              onNavigateToGRN={(grnId) => {
                const targetGrn = grns.find((g) => g.id === grnId);
                if (targetGrn) setSelectedGRN(targetGrn);
                setActiveGrnView('detail');
                setActiveTab('grn');
                if (onNavigate) onNavigate('/goods-inward');
              }}
            />
          )}
        </>
      )}

      {/* TAB: STOCK POOL (Step 5) */}
      {activeTab === 'stock_pool' && (
        <StockPoolView
          stockPool={stockPool}
          grns={grns}
          purchaseOrders={purchaseOrders}
          qualityChecks={qualityChecks}
          colors={colors}
          fabrics={fabrics}
          selectedGroupKey={selectedStockGroupKey}
          onSelectGroupKey={(k) => setSelectedStockGroupKey(k)}
          onNavigateToGRN={(grnIdOrLot) => {
            const rawId = typeof grnIdOrLot === 'string' ? grnIdOrLot : (grnIdOrLot?.grnId || grnIdOrLot?.grnRef || grnIdOrLot?.id);
            const cleanId = String(rawId || '').replace('GRN-', '').trim();

            let targetGrn = grns.find((g) => g && (
              g.id === rawId ||
              g.id === `GRN-${cleanId}` ||
              (cleanId && g.id.includes(cleanId))
            ));

            if (!targetGrn && grnIdOrLot) {
              const poRef = typeof grnIdOrLot === 'object' ? (grnIdOrLot.poId || 'PO-1001') : 'PO-1001';
              const fabName = typeof grnIdOrLot === 'object' ? (grnIdOrLot.fabricName || 'Modal Satin Premium') : 'Modal Satin Premium';
              const vendor = typeof grnIdOrLot === 'object' ? (grnIdOrLot.vendorName || 'M.S. Textiles') : 'M.S. Textiles';
              targetGrn = {
                id: rawId?.startsWith('GRN-') ? rawId : `GRN-${rawId || '9237'}`,
                poId: poRef,
                linkedPOs: [poRef],
                vendorName: vendor,
                fabricName: fabName,
                date: '2026-10-07',
                status: 'QC Approved',
                totalMetersEntered: typeof grnIdOrLot === 'object' ? (Number(grnIdOrLot.qty) || 2000) : 2000,
                declaredTotalMeters: typeof grnIdOrLot === 'object' ? (Number(grnIdOrLot.qty) || 2000) : 2000,
                bales: []
              };
            }

            if (targetGrn) setSelectedGRN(targetGrn);
            setActiveGrnView('detail');
            setActiveTab('grn');
            if (onNavigate) onNavigate('/goods-inward');
          }}
          onNavigateToPO={(poId) => {
            const targetPo = purchaseOrders.find((p) => p.id === poId);
            if (targetPo) setSelectedPO(targetPo);
            setActivePoView('list');
            setActiveTab('pos');
            if (onNavigate) onNavigate('/procurement-pos');
          }}
        />
      )}

      {/* TAB 4: REJECTED STOCK POOL */}
      {activeTab === 'rejected_stock' && (
        <RejectedStockPool
          rejectedItems={rejectedStock}
          onUpdateItemStatus={(updatedItems) => setRejectedStock(updatedItems)}
          onRTVChallanGenerated={(ch) =>
            addAuditLog('Create', 'RTV Challan', ch.challanNo, 'Return to Vendor', 'In Pool', 'Dispatched')
          }
          onScrapSaleCompleted={(sale) =>
            addAuditLog('Create', 'Scrap Sale', sale.saleId, 'Scrap Liquidation', 'To Be Sold', `Sold (₹${sale.settlementAmount})`)
          }
          onTransferToStock={(tr) => {
            const itemsToAdd = (tr.itemsIncluded || []).map((it, idx) => ({
              id: `SP-TR-${Date.now()}-${idx}`,
              fabricId: it.fabricId || 'FAB-001',
              fabricName: it.fabricName || 'Transferred Fabric',
              width: it.width || '42"',
              colorId: it.colorId || null,
              colorName: it.colorName || 'Greige',
              colorHex: it.colorHex || '#CBD5E1',
              qty: Number(it.quantity) || 0,
              source: `Transferred from Rejected (${tr.targetGrade || 'Stock'})`,
              sourceType: 'Stock Transfer',
              poId: it.poRef || 'PO-0001',
              grnId: it.grnRef || 'GRN-0001',
              decidedAt: new Date().toLocaleDateString('en-GB')
            }));

            if (itemsToAdd.length > 0) {
              setStockPool((prev) => [...itemsToAdd, ...prev]);
            }
            addAuditLog('Update', 'Stock Ledger', 'Stock Pool', 'Transfer from Rejected', 'Defective', tr.targetGrade);
          }}
        />
      )}

      {/* TAB 5: VENDORS */}
      {activeTab === 'vendors' && (
        <VendorMasterView
          vendors={vendors}
          onSaveVendor={(v) => {
            setVendors((prev) => {
              const exists = prev.some((item) => item.id === v.id);
              return exists ? prev.map((item) => (item.id === v.id ? v : item)) : [v, ...prev];
            });
            api.saveVendor(v).catch((e) => console.warn('Vendor save sync error:', e));
            addAuditLog('Save', 'Vendor Master', v.id, 'Vendor Details', 'Record', v.name);
          }}
          onDeleteVendor={(id) => {
            setVendors((prev) => prev.filter((item) => item.id !== id));
            api.deleteVendor(id).catch((e) => console.warn('Vendor delete sync error:', e));
            addAuditLog('Delete', 'Vendor Master', id, 'Vendor Details', 'Record', id);
          }}
        />
      )}

      {/* TAB 6: FABRICS */}
      {activeTab === 'fabrics' && (
        <FabricMasterView
          fabrics={fabrics}
          onSaveFabric={(f) => {
            setFabrics((prev) => {
              const exists = prev.some((item) => item.id === f.id);
              return exists ? prev.map((item) => (item.id === f.id ? f : item)) : [f, ...prev];
            });
            api.saveFabric(f).catch((e) => console.warn('Fabric save sync error:', e));
            addAuditLog('Save', 'Fabric Master', f.id, 'Fabric Quality', 'Record', f.qualityName);
          }}
          onDeleteFabric={(id) => {
            setFabrics((prev) => prev.filter((item) => item.id !== id));
            api.deleteFabric(id).catch((e) => console.warn('Fabric delete sync error:', e));
            addAuditLog('Delete', 'Fabric Master', id, 'Fabric Quality', 'Record', id);
          }}
        />
      )}

      {/* TAB: COLORS */}
      {activeTab === 'colors' && (
        <ColorMasterView
          colors={colors}
          onSaveColor={(c) => {
            setColors((prev) => {
              const exists = prev.some((item) => item.id === c.id);
              return exists ? prev.map((item) => (item.id === c.id ? c : item)) : [c, ...prev];
            });
            api.saveColor(c).catch((e) => console.warn('Color save sync error:', e));
            addAuditLog('Save', 'Color Master', c.id, 'Color Definition', 'Record', c.name);
          }}
          onDeleteColor={(id) => {
            setColors((prev) => prev.filter((item) => item.id !== id));
            api.deleteColor(id).catch((e) => console.warn('Color delete sync error:', e));
            addAuditLog('Delete', 'Color Master', id, 'Color Definition', 'Record', id);
          }}
        />
      )}

      {/* TAB 7: TRANSPORTERS */}
      {activeTab === 'transporters' && (
        <TransporterMasterView
          transporters={transporters}
          onSaveTransporter={(t) => {
            setTransporters((prev) => {
              const exists = prev.some((item) => item.id === t.id);
              return exists ? prev.map((item) => (item.id === t.id ? t : item)) : [t, ...prev];
            });
            api.saveTransporter(t).catch((e) => console.warn('Transporter save sync error:', e));
            addAuditLog('Save', 'Transporter Master', t.id, 'Logistics Carrier', 'Record', t.name);
          }}
          onDeleteTransporter={(id) => {
            setTransporters((prev) => prev.filter((item) => item.id !== id));
            api.deleteTransporter(id).catch((e) => console.warn('Transporter delete sync error:', e));
            addAuditLog('Delete', 'Transporter Master', id, 'Logistics Carrier', 'Record', id);
          }}
        />
      )}

      {/* TAB: THREAD MASTER */}
      {activeTab === 'thread_master' && (
        <ThreadMasterView
          vendors={vendors}
          onSaveVendor={(v) => {
            setVendors((prev) => {
              const exists = prev.some((item) => item.id === v.id);
              return exists ? prev.map((item) => (item.id === v.id ? v : item)) : [v, ...prev];
            });
            api.saveVendor(v).catch((e) => console.warn('Vendor save sync error:', e));
            addAuditLog('Save', 'Vendor Master', v.id, 'Vendor Details', 'Record', v.name);
          }}
        />
      )}

      {/* MODAL: Global Activity History & Audit Trail (9.4) */}
      {showAuditModal && (
        <ActivityHistoryModal logs={auditLogs} onClose={() => setShowAuditModal(false)} />
      )}
    </div>
  );
}
