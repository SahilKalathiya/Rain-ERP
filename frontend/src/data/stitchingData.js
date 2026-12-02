import { getStoredData, setStoredData, getStoredArticlesMaster } from './salesOrderData';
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
    ? master.map((a) => a?.name).filter(Boolean)
    : [];
  return Array.from(new Set([...DEFAULT_STITCHING_ARTICLES, ...masterNames]));
}

export function getStitchingSizeSeries() {
  const customSeries = getStoredData('erp_size_series_v1', []);
  const mappedCustom = Array.isArray(customSeries)
    ? customSeries
        .filter((s) => s && s.name && Array.isArray(s.sizes) && s.sizes.length > 0)
        .map((s) => ({
          id: s.id || s.name.toLowerCase().replace(/\s+/g, '_'),
          name: `${s.name} (${s.sizes.length})`,
          sizes: s.sizes
        }))
    : [];
  return [...DEFAULT_STITCHING_SIZE_SERIES, ...mappedCustom];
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

  const perSize = sizeEntries.map(([size, qty]) => {
    const sizeTotal = Number(qty) || 0;
    const sizeAssignments = assignments.filter((a) => a.size === size);
    const sizeAssigned = sizeAssignments.reduce((s, a) => s + (Number(a.assignedQty) || 0), 0);
    const sizeOk = sizeAssignments.reduce((s, a) => s + (Number(a.okReceived) || 0), 0);
    const sizeReject = sizeAssignments.reduce((s, a) => s + (Number(a.rejectReceived) || 0), 0);
    const sizeReceived = sizeOk + sizeReject;
    return {
      size,
      total: sizeTotal,
      assigned: sizeAssigned,
      pendingAssign: Math.max(0, sizeTotal - sizeAssigned),
      okReceived: sizeOk,
      rejectReceived: sizeReject,
      received: sizeReceived,
      pendingFromWorker: Math.max(0, sizeAssigned - sizeReceived),
      assignments: sizeAssignments
    };
  });

  return {
    totalQty,
    assignedQty,
    okReceived,
    rejectReceived,
    totalReceived,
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
