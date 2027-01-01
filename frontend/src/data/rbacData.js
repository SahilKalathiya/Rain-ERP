import { getStoredData, setStoredData } from './salesOrderData';

export const RBAC_USERS_KEY = 'erp_rbac_users_v1';
export const RBAC_APPROVALS_KEY = 'erp_admin_approvals_v1';

// Granular Module & Sub-Module Tree matching Sidebar menuConfig.js
export const RBAC_MODULE_GROUPS = [
  {
    id: 'direct',
    label: 'Core Pages',
    items: [
      { id: '/dashboard', label: 'Dashboard' },
      { id: '/merchandiser', label: 'Merchandiser Hub' },
      { id: '/orders', label: 'Orders' },
      { id: '/activity-log', label: 'Activity Log' }
    ]
  },
  {
    id: 'procurement',
    label: 'Procurement',
    items: [
      { id: '/procurement-pos', label: 'Purchase Orders' },
      { id: '/goods-inward', label: 'Goods Receipt (GRN)' },
      { id: '/quality-batches', label: 'Quality Check (QC)' },
      { id: '/stock-pool', label: 'Stock Pool' },
      { id: '/rejected-stock', label: 'Rejected Stock Pool' }
    ]
  },
  {
    id: 'processing',
    label: 'Processing (Dye/Print)',
    items: [
      { id: '/process-po', label: 'Purchase Orders' },
      { id: '/process-challan', label: 'Challans' },
      { id: '/process-return', label: 'Record Inward (GRN)' },
      { id: '/process-qc', label: 'QC & Lot Division' }
    ]
  },
  {
    id: 'cutting',
    label: 'Cutting & Consumption',
    items: [
      { id: '/cutting-orders', label: 'Cutting PO (P1)' },
      { id: '/cutting-checklist', label: 'Checklist Gate' },
      { id: '/cutting-sheet', label: 'Cutting Sheet' },
      { id: '/cutting-consumption', label: 'Consumption & Stock' }
    ]
  },
  {
    id: 'stitching',
    label: 'Stitching (Module 5)',
    items: [
      { id: '/stitching-cutting', label: 'Cutting Challans' },
      { id: '/stitching-supervisor', label: 'Stitching Supervisor' },
      { id: '/stitching-finishing', label: 'Finishing Supervisor' },
      { id: '/stitching-all', label: 'All Challans' }
    ]
  },
  {
    id: 'masters',
    label: 'Masters',
    items: [
      { id: '/customers', label: 'Customer' },
      { id: '/articles', label: 'Article' },
      { id: '/colors', label: 'Color' },
      { id: '/sizes', label: 'Size Series' },
      { id: '/accessories', label: 'Accessories' },
      { id: '/fabrics', label: 'Fabrics' },
      { id: '/vendors', label: 'Vendors' },
      { id: '/transporters', label: 'Transporters' },
      { id: '/thread-master', label: 'Thread Master' },
      { id: '/layer-men', label: 'Layer Man' },
      { id: '/workers', label: 'Worker' }
    ]
  }
];

export const ALL_MODULE_ROUTES = RBAC_MODULE_GROUPS.flatMap((g) => g.items.map((i) => i.id));

export const DEFAULT_RBAC_USERS = [
  {
    id: 'u_admin',
    name: 'Rohan Patel',
    role: 'Master Admin',
    merchRole: 'master_admin',
    email: 'admin@erprain.com',
    password: 'admin123',
    isAdmin: true,
    requireApproval: false,
    permissions: [...ALL_MODULE_ROUTES]
  },
  {
    id: 'u_head_rekha',
    name: 'Rekha',
    role: 'Head Merchandiser',
    merchRole: 'head_merchandiser',
    email: 'rekha@erprain.com',
    password: 'rekha123',
    isAdmin: false,
    requireApproval: false,
    permissions: ['/dashboard', '/merchandiser', '/orders', '/process-po', '/procurement-pos']
  },
  {
    id: 'u_jr_lovely',
    name: 'Lovely',
    role: 'Junior Merchandiser',
    merchRole: 'junior_merchandiser',
    email: 'lovely@erprain.com',
    password: 'lovely123',
    isAdmin: false,
    requireApproval: true,
    permissions: ['/dashboard', '/merchandiser', '/orders', '/process-po', '/procurement-pos', '/goods-inward', '/quality-batches']
  },
  {
    id: 'u_jr_mamta',
    name: 'Mamta',
    role: 'Junior Merchandiser',
    merchRole: 'junior_merchandiser',
    email: 'mamta@erprain.com',
    password: 'mamta123',
    isAdmin: false,
    requireApproval: true,
    permissions: ['/dashboard', '/merchandiser', '/orders', '/process-po', '/procurement-pos', '/goods-inward', '/quality-batches']
  }
];

const emitRbacSync = () => {
  try {
    window.dispatchEvent(new Event('erp_rbac_updated'));
    window.dispatchEvent(new Event('erp_merchandiser_updated'));
    window.dispatchEvent(new Event('storage'));
  } catch (e) {}
};

export const getRbacUsers = () => {
  const users = getStoredData(RBAC_USERS_KEY, null);
  if (!Array.isArray(users) || users.length === 0) {
    setStoredData(RBAC_USERS_KEY, DEFAULT_RBAC_USERS);
    return DEFAULT_RBAC_USERS;
  }
  return users;
};

export const saveRbacUsers = (users) => {
  setStoredData(RBAC_USERS_KEY, users);
  // Also sync to merchandiser users list so Allocate Merchandiser dropdown stays in sync
  const merchMapped = users.map((u) => {
    const r = (u.role || '').toLowerCase();
    let merchRole = u.merchRole;
    if (!merchRole) {
      if (u.isAdmin || r.includes('admin')) merchRole = 'master_admin';
      else if (r.includes('head')) merchRole = 'head_merchandiser';
      else merchRole = 'junior_merchandiser';
    }
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: merchRole,
      roleLabel: u.role,
      phone: u.phone || ''
    };
  });
  setStoredData('erp_merchandiser_users_v1', merchMapped);
  emitRbacSync();
  return users;
};

export const isUserAdmin = (user) => {
  if (!user) return false;
  if (user.isAdmin) return true;
  const r = (user.role || '').toLowerCase();
  return r.includes('master admin') || r === 'admin' || r === 'master_admin' || r.includes('procurement & quality manager');
};

export const isRouteAllowedForUser = (user, route) => {
  if (!user || isUserAdmin(user)) return true;
  const perms = user.permissions;
  // Legacy users without explicit permissions array retain full access
  if (!Array.isArray(perms)) return true;
  if (route === '/profile-settings' || route === '/settings' || route === '/profile') return true;
  return perms.some((p) => route === p || route.startsWith(p + '/'));
};

// Admin Approvals Queue
export const getApprovalsQueue = () => getStoredData(RBAC_APPROVALS_KEY, []);

export const saveApprovalsQueue = (list) => {
  setStoredData(RBAC_APPROVALS_KEY, list);
  emitRbacSync();
  return list;
};

export const addApprovalSubmission = ({
  moduleName,
  recordId,
  title,
  details,
  changes = [],
  proposedOrder = null,
  submittedByName,
  submittedByEmail
}) => {
  const list = getApprovalsQueue();
  const item = {
    id: `APR-${Date.now()}`,
    moduleName,
    recordId,
    title,
    details,
    changes: Array.isArray(changes) ? changes : [],
    proposedOrder: proposedOrder || null,
    submittedByName,
    submittedByEmail,
    status: 'Pending Approval',
    adminRemark: '',
    createdAt: new Date().toISOString().split('T')[0]
  };
  saveApprovalsQueue([item, ...list]);
  return item;
};

export const updateApprovalStatus = (approvalId, status, adminRemark = '') => {
  const list = getApprovalsQueue().map((item) =>
    item.id === approvalId
      ? { ...item, status, adminRemark, reviewedAt: new Date().toISOString() }
      : item
  );
  saveApprovalsQueue(list);
  return list;
};
