import {
  getStoredData,
  setStoredData,
  getStoredArticlesMaster,
  getStoredColorsMaster,
  initialSizeSeries
} from './salesOrderData';
import { getStoredWorkersMaster } from '../components/Masters/WorkerMasterView';

export const LS_STITCHING_CHALLANS = 'raindrop_stitching_challans_v1';
export const LS_STITCHING_WORKERS = 'raindrop_stitching_workers_v1';

export const DEFAULT_STITCHING_WORKERS = [
  'E2E Worker A',
  'E2E Worker B',
  'Abbas',
  'Ramesh Tailor',
  'Suresh Master'
];

export const DEFAULT_STITCHING_BRANDS = [
  'Black Label',
  'Blue Label',
  'Rain Drop',
  'Red Label'
];

export const DEFAULT_STITCHING_ARTICLES = [
  'Pant',
  'Stole',
  'Classic Kurta',
  'Anarkali Kurta',
  'Palazzo Pant',
  'Straight Pant',
  'Churidar',
  'Dupatta',
  'Jacket',
  'K+P Set',
  'K+P+D Set'
];

export const DEFAULT_STITCHING_SIZE_SERIES = [
  {
    id: 'basic_9',
    name: 'Basic (9)',
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL']
  },
  {
    id: 'mix_3',
    name: 'MIX SIZES (3)',
    sizes: ['S', 'M', 'L']
  },
  {
    id: 'numeric_5',
    name: 'Numeric (5)',
    sizes: ['36', '38', '40', '42', '44']
  }
];

export function getStitchingArticles() {
  const master = getStoredArticlesMaster();
  const masterNames = Array.isArray(master)
    ? master
        .filter((a) => a && a.active !== false && (a.name || a.articleName))
        .map((a) => String(a.name || a.articleName).trim())
        .filter(Boolean)
    : [];
  if (masterNames.length > 0) {
    return Array.from(new Set(masterNames));
  }
  return [...DEFAULT_STITCHING_ARTICLES];
}

export function getStitchingColors() {
  const master = getStoredColorsMaster();
  const seen = new Set();
  const result = [];
  (Array.isArray(master) ? master : []).forEach((c) => {
    if (!c || c.active === false) return;
    const name = String(c.name || c.colorName || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      id: c.id || key,
      name,
      hex: c.hexCode || c.hex || '#64748b'
    });
  });
  return result;
}

export function getStitchingSizeSeries() {
  const stored = getStoredData('erp_size_series_v1', null);
  const rawList =
    Array.isArray(stored) && stored.length > 0
      ? stored
      : Array.isArray(initialSizeSeries) && initialSizeSeries.length > 0
        ? initialSizeSeries
        : DEFAULT_STITCHING_SIZE_SERIES;

  const mapped = rawList
    .filter((s) => s && s.active !== false && (s.name || s.alias))
    .map((s) => {
      const rawName = String(s.name || s.alias || '').trim();
      const sizes =
        Array.isArray(s.sizes) && s.sizes.length > 0
          ? s.sizes
          : Array.isArray(s.sizeRecords)
            ? s.sizeRecords.map((r) => r.sizeName || r.size).filter(Boolean)
            : [];
      return {
        id: s.id || rawName.toLowerCase().replace(/\s+/g, '_'),
        name: `${rawName} (${sizes.length})`,
        rawName,
        sizes
      };
    })
    .filter((s) => s.sizes.length > 0);

  return mapped.length > 0 ? mapped : [...DEFAULT_STITCHING_SIZE_SERIES];
}

export function getStitchingWorkers() {
  const master = getStoredWorkersMaster();
  const masterNames = Array.isArray(master)
    ? master.filter((w) => w && w.active !== false && w.name).map((w) => w.name)
    : DEFAULT_STITCHING_WORKERS;
  const saved = getStoredData(LS_STITCHING_WORKERS, []);
  const extra = Array.isArray(saved) ? saved : [];
  const vendors = getStoredData('erp_vendors_v1', []);
  const vendorWorkers = Array.isArray(vendors)
    ? vendors
        .filter((v) => v && v.name && /stitch|tailor|job/i.test(String(v.type || v.category || '')))
        .map((v) => v.name)
    : [];
  return Array.from(new Set([...masterNames, ...extra, ...vendorWorkers]));
}

export function saveStitchingWorker(name) {
  const clean = String(name || '').trim();
  if (!clean) return getStitchingWorkers();
  const current = getStitchingWorkers();
  if (!current.some((w) => w.toLowerCase() === clean.toLowerCase())) {
    const next = [...current, clean];
    setStoredData(LS_STITCHING_WORKERS, next);
    return next;
  }
  return current;
}

export function getNextChallanNumber(challans = []) {
  const nums = (challans || [])
    .map((c) => parseInt(String(c.challanNo || '').replace(/[^0-9]/g, ''), 10))
    .filter((n) => !isNaN(n));
  const nextNum = (nums.length > 0 ? Math.max(...nums) : 0) + 1;
  return `#${String(nextNum).padStart(4, '0')}`;
}

export function computeChallanMetrics(challan) {
  const sizeEntries = Object.entries(challan?.sizeQuantities || {}).filter(([, q]) => Number(q) > 0);
  const totalQty = sizeEntries.reduce((s, [, q]) => s + (Number(q) || 0), 0);
  const assignments = Array.isArray(challan?.assignments) ? challan.assignments : [];

  const assignedQty = assignments.reduce((s, a) => s + (Number(a.assignedQty) || 0), 0);
  const okReceived = assignments.reduce((s, a) => s + (Number(a.okReceived) || 0), 0);
  const rejectReceived = assignments.reduce((s, a) => s + (Number(a.rejectReceived) || 0), 0);
  const totalReceived = okReceived + rejectReceived;
  const toAssign = Math.max(0, totalQty - assignedQty);
  const pendingFromWorker = Math.max(0, assignedQty - totalReceived);

  const finishingSubmissions = Array.isArray(challan?.finishingSubmissions) ? challan.finishingSubmissions : [];
  const alterations = Array.isArray(challan?.alterations) ? challan.alterations : [];

  const perSize = sizeEntries.map(([size, qty]) => {
    const sizeTotal = Number(qty) || 0;
    const sizeAssignments = assignments.filter((a) => a.size === size);
    const sizeAssigned = sizeAssignments.reduce((s, a) => s + (Number(a.assignedQty) || 0), 0);
    const sizeOk = sizeAssignments.reduce((s, a) => s + (Number(a.okReceived) || 0), 0);
    const sizeReject = sizeAssignments.reduce((s, a) => s + (Number(a.rejectReceived) || 0), 0);
    const sizeReceived = sizeOk + sizeReject;

    const acceptedOk = finishingSubmissions
      .filter((s) => s.size === size && s.type === 'ok' && s.status === 'accepted')
      .reduce((sum, s) => sum + (Number(s.qty) || 0), 0);
    const acceptedReject = finishingSubmissions
      .filter((s) => s.size === size && s.type === 'reject' && s.status === 'accepted')
      .reduce((sum, s) => sum + (Number(s.qty) || 0), 0);

    const pendingOkToSubmit = Math.max(0, sizeOk - acceptedOk);
    const pendingRejectToSubmit = Math.max(0, sizeReject - acceptedReject);

    const alterQty = alterations
      .filter((a) => a.size === size && a.status === 'in_alteration')
      .reduce((sum, a) => sum + (Number(a.qty) || 0), 0);
    const alterReturnedQty = alterations
      .filter((a) => a.size === size && a.status === 'rework_returned')
      .reduce((sum, a) => sum + (Number(a.qty) || 0), 0);
    const rawAcceptedAlterFixed = finishingSubmissions
      .filter((s) => s.size === size && s.type === 'alter_fixed' && s.status === 'accepted')
      .reduce((sum, s) => sum + (Number(s.qty) || 0), 0);
    const acceptedAlterFixed = Math.min(sizeTotal, rawAcceptedAlterFixed);
    const pendingAlterFixedToSubmit = alterReturnedQty;
    const netOkReceived = Math.max(0, sizeOk - alterQty);
    const netReceived = Math.max(0, sizeReceived - alterQty);
    const finishingAcceptedTotal = acceptedOk + acceptedReject;
    const finishingPending = Math.max(0, sizeTotal - finishingAcceptedTotal);

    return {
      size,
      total: sizeTotal,
      assigned: sizeAssigned,
      pendingAssign: Math.max(0, sizeTotal - sizeAssigned),
      okReceived: sizeOk,
      netOkReceived,
      rejectReceived: sizeReject,
      received: sizeReceived,
      netReceived,
      pendingTotal: Math.max(0, sizeTotal - sizeReceived),
      pendingFromWorker: Math.max(0, sizeAssigned - sizeReceived),
      acceptedOk,
      pendingOkToSubmit,
      acceptedReject,
      pendingRejectToSubmit,
      finishingAcceptedTotal,
      finishingPending,
      alterQty,
      alterReturnedQty,
      acceptedAlterFixed,
      pendingAlterFixedToSubmit,
      assignments: sizeAssignments
    };
  });

  const totalPending = Math.max(0, totalQty - totalReceived);
  const totalAlter = perSize.reduce((s, sz) => s + sz.alterQty, 0);
  const netOkReceived = Math.max(0, okReceived - totalAlter);
  const netTotalReceived = Math.max(0, totalReceived - totalAlter);
  const finishingAcceptedOk = perSize.reduce((s, sz) => s + sz.acceptedOk, 0);
  const finishingAcceptedReject = perSize.reduce((s, sz) => s + sz.acceptedReject, 0);
  const finishingAcceptedTotal = finishingAcceptedOk + finishingAcceptedReject;
  const finishingPending = Math.max(0, totalQty - finishingAcceptedTotal);
  const pendingOkToSubmit = perSize.reduce((s, sz) => s + sz.pendingOkToSubmit, 0);
  const pendingRejectToSubmit = perSize.reduce((s, sz) => s + sz.pendingRejectToSubmit, 0);
  const pendingAlterFixedToSubmit = perSize.reduce((s, sz) => s + sz.pendingAlterFixedToSubmit, 0);

  return {
    totalQty,
    assignedQty,
    okReceived,
    netOkReceived,
    rejectReceived,
    totalReceived,
    netTotalReceived,
    totalPending,
    totalAlter,
    finishingAcceptedOk,
    finishingAcceptedReject,
    finishingAcceptedTotal,
    finishingPending,
    pendingOkToSubmit,
    pendingRejectToSubmit,
    pendingAlterFixedToSubmit,
    toAssign,
    pendingFromWorker,
    perSize
  };
}

export function deriveAcknowledgedStatus(challan) {
  const { totalQty, assignedQty } = computeChallanMetrics(challan);
  if (challan.status === 'Sent to Finishing') return 'Sent to Finishing';
  if (assignedQty <= 0) return 'Not Issued';
  if (assignedQty < totalQty) return 'Partly Issued';
  return 'Fully Issued';
}

export function getInitialStitchingChallans() {
  const saved = getStoredData(LS_STITCHING_CHALLANS, null);
  if (Array.isArray(saved)) return saved;
  return [
    {
      id: 'SC-0001',
      challanNo: '#0001',
      style: 'Guard Test',
      date: new Date().toISOString().split('T')[0],
      colour: 'Red',
      lot: '1',
      article: 'Pant',
      brand: '',
      jobWorkerType: 'In-House',
      vendorName: '',
      sizeSeriesId: 'mix_3',
      sizeSeriesName: 'MIX SIZES (3)',
      sizeQuantities: { S: 5, M: 5 },
      notes: '',
      status: 'Draft',
      ratePerPiece: null,
      assignments: [],
      conversation: [],
      activityLog: [
        {
          id: 'act-init-1',
          action: 'Created Draft',
          detail: 'Challan #0001 created in Cutting Department',
          by: 'Cutting Master',
          timestamp: new Date().toLocaleString()
        }
      ],
      createdAt: new Date().toLocaleString()
    }
  ];
}
