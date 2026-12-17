import { getStoredData, setStoredData } from './salesOrderData';

export const MERCHANDISER_USERS_KEY = 'erp_merchandiser_users_v1';
export const ACTIVE_MERCHANDISER_KEY = 'erp_active_merchandiser_id';
export const MERCHANDISER_TODOS_KEY = 'erp_merchandiser_todos_v1';
export const MERCHANDISER_NOTIFS_KEY = 'erp_merchandiser_notifications_v1';
export const ALLOCATION_LOGS_KEY = 'erp_order_allocation_logs_v1';

export const DEFAULT_PROCESS_CATALOG = [
  'Fabric Procurement',
  'Dyeing',
  'Printing',
  'Cutting',
  'Embroidery',
  'Couching',
  'Katha',
  'Single Cutting',
  'Tassel',
  'Button',
  'Dori',
  'Stitching'
];

export const DEFAULT_MERCHANDISER_USERS = [
  {
    id: 'USR-ADMIN-1',
    name: 'Rohan',
    email: 'rohan@rainerp.com',
    role: 'master_admin',
    roleLabel: 'Master Admin',
    phone: '+91 98765 00001'
  },
  {
    id: 'USR-HEAD-1',
    name: 'Rekha',
    email: 'rekha@rainerp.com',
    role: 'head_merchandiser',
    roleLabel: 'Head Merchandiser',
    phone: '+91 98765 00002'
  },
  {
    id: 'USR-JR-1',
    name: 'Lovely',
    email: 'lovely@rainerp.com',
    role: 'junior_merchandiser',
    roleLabel: 'Junior Merchandiser',
    phone: '+91 98765 00003'
  },
  {
    id: 'USR-JR-2',
    name: 'Mamta',
    email: 'mamta@rainerp.com',
    role: 'junior_merchandiser',
    roleLabel: 'Junior Merchandiser',
    phone: '+91 98765 00004'
  }
];

export const todayStr = () => new Date().toISOString().split('T')[0];

export const addDaysToDate = (dateStr, days) => {
  const d = dateStr ? new Date(dateStr) : new Date();
  d.setDate(d.getDate() + Number(days || 0));
  return d.toISOString().split('T')[0];
};

const emitSync = () => {
  try {
    window.dispatchEvent(new Event('erp_sales_order_updated'));
    window.dispatchEvent(new Event('erp_merchandiser_updated'));
    window.dispatchEvent(new Event('storage'));
  } catch (e) {}
};

// 1. Dynamic Users Management
export const getMerchandiserUsers = () => {
  const users = getStoredData(MERCHANDISER_USERS_KEY, null);
  if (!Array.isArray(users) || users.length === 0) {
    setStoredData(MERCHANDISER_USERS_KEY, DEFAULT_MERCHANDISER_USERS);
    return DEFAULT_MERCHANDISER_USERS;
  }
  return users;
};

export const getActiveMerchandiserUser = () => {
  const users = getMerchandiserUsers();
  try {
    const savedId = localStorage.getItem(ACTIVE_MERCHANDISER_KEY);
    if (savedId) {
      const found = users.find((u) => u.id === savedId);
      if (found) return found;
    }
  } catch (e) {}
  return users.find((x) => x.role === 'head_merchandiser') || users[0] || null;
};

export const setActiveMerchandiserUser = (userId) => {
  try {
    localStorage.setItem(ACTIVE_MERCHANDISER_KEY, userId);
  } catch (e) {}
  emitSync();
};

export const saveMerchandiserUsers = (users) => {
  setStoredData(MERCHANDISER_USERS_KEY, users);
  emitSync();
  return users;
};

export const addMerchandiserUser = ({ name, email, role, phone }) => {
  const users = getMerchandiserUsers();
  const roleLabelMap = {
    master_admin: 'Master Admin',
    head_merchandiser: 'Head Merchandiser',
    junior_merchandiser: 'Junior Merchandiser'
  };
  const newUser = {
    id: `USR-${Date.now().toString().slice(-5)}`,
    name: name.trim(),
    email: (email || `${name.trim().toLowerCase().replace(/\s+/g, '.')}@rainerp.com`).trim(),
    role: role || 'junior_merchandiser',
    roleLabel: roleLabelMap[role] || 'Junior Merchandiser',
    phone: phone || ''
  };
  const next = [...users, newUser];
  saveMerchandiserUsers(next);
  return newUser;
};

export const deleteMerchandiserUser = (userId) => {
  const users = getMerchandiserUsers().filter((u) => u.id !== userId);
  saveMerchandiserUsers(users);
  return users;
};

// 2. Notifications
export const getMerchandiserNotifications = (userName = null) => {
  const all = getStoredData(MERCHANDISER_NOTIFS_KEY, []);
  if (!userName) return all;
  return all.filter((n) => (n.userName || '').toLowerCase() === userName.toLowerCase());
};

export const pushNotification = ({ userId, userName, orderId, title, message }) => {
  const all = getStoredData(MERCHANDISER_NOTIFS_KEY, []);
  const notif = {
    id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: userId || null,
    userName,
    orderId,
    title,
    message,
    isRead: false,
    createdAt: new Date().toISOString()
  };
  setStoredData(MERCHANDISER_NOTIFS_KEY, [notif, ...all]);
  emitSync();
  return notif;
};

export const markNotificationRead = (notifId) => {
  const all = getStoredData(MERCHANDISER_NOTIFS_KEY, []);
  const next = all.map((n) => (n.id === notifId ? { ...n, isRead: true } : n));
  setStoredData(MERCHANDISER_NOTIFS_KEY, next);
  emitSync();
};

export const markAllNotificationsRead = (userName) => {
  const all = getStoredData(MERCHANDISER_NOTIFS_KEY, []);
  const next = all.map((n) =>
    !userName || (n.userName || '').toLowerCase() === userName.toLowerCase()
      ? { ...n, isRead: true }
      : n
  );
  setStoredData(MERCHANDISER_NOTIFS_KEY, next);
  emitSync();
};

// 3. To-Do List Store
export const getAllTodos = () => getStoredData(MERCHANDISER_TODOS_KEY, []);

export const saveAllTodos = (todos) => {
  setStoredData(MERCHANDISER_TODOS_KEY, todos);
  emitSync();
};

export const createEmptyChecklist = () => ({
  dyePrintFabricsStatus: 'Pending', // 'Pending' | 'Yes' | 'Not applicable'
  dyePrintFabricsRemark: '',
  threadDetailsStatus: 'Pending', // 'Pending' | 'Yes' | 'Not applicable'
  threadDetailsRemark: '',
  completedAt: null
});

export const isChecklistComplete = (checklist) => {
  if (!checklist) return false;
  const q1 = checklist.dyePrintFabricsStatus === 'Yes' || checklist.dyePrintFabricsStatus === 'Not applicable';
  const q2 = checklist.threadDetailsStatus === 'Yes' || checklist.threadDetailsStatus === 'Not applicable';
  return q1 && q2;
};

// 4. Quick Create Order (Master Admin / Head Merchandiser)
export const quickCreateAllocatedOrder = ({
  styleName,
  orderDate,
  merchandiserUser,
  createdBy = 'Head Merchandiser',
  createdByRole = 'Head Merchandiser'
}) => {
  const orders = getStoredData('erp_sales_orders_v1', []);
  const orderId = `ORD-${new Date().getFullYear()}-${String(orders.length + 1).padStart(3, '0')}`;
  const dateVal = orderDate || todayStr();

  const newOrder = {
    id: orderId,
    styleName: styleName.trim(),
    orderDate: dateVal,
    expectedDelivery: '',
    priority: 'Normal',
    status: 'Allocated',
    stage: 'Allocated to Merchandiser',
    totalGarments: 0,
    totalFabricGreige: 0,
    totalFabricDyed: 0,
    estimatedCost: 0,
    createdBy,
    allocatedMerchandiserId: merchandiserUser.id,
    allocatedMerchandiserName: merchandiserUser.name,
    workflowStarted: false,
    workflowStartedAt: null,
    sampleChecklist: createEmptyChecklist(),
    processFlow: [],
    articles: [],
    customers: [],
    quantities: {},
    fabricConsumption: [],
    accessories: [],
    createdAt: new Date().toISOString()
  };

  setStoredData('erp_sales_orders_v1', [newOrder, ...orders]);

  // Log allocation
  const logs = getStoredData(ALLOCATION_LOGS_KEY, []);
  setStoredData(ALLOCATION_LOGS_KEY, [
    {
      id: `ALLOC-${Date.now()}`,
      orderId,
      styleName: newOrder.styleName,
      fromMerchandiserName: null,
      toMerchandiserName: merchandiserUser.name,
      changedBy: createdBy,
      reason: 'Initial Order Allocation',
      createdAt: new Date().toISOString()
    },
    ...logs
  ]);

  // Create Sample Collection Checklist To-Do
  const todos = getAllTodos();
  const checklistTodo = {
    id: `TODO-CHK-${orderId}`,
    orderId,
    styleName: newOrder.styleName,
    merchandiserId: merchandiserUser.id,
    merchandiserName: merchandiserUser.name,
    flowStepId: null,
    todoType: 'SAMPLE_CHECKLIST',
    stage: 'CHECKLIST_PENDING',
    title: `Collect fabric & thread samples for "${newOrder.styleName}"`,
    description: 'Complete the 2-item Sample Collection Checklist (after Accessories section in Order Form).',
    snoozeUntil: null,
    dueDate: null,
    status: 'ACTIVE',
    createdAt: new Date().toISOString()
  };
  saveAllTodos([checklistTodo, ...todos]);

  // Send "New Order rcd" Notification to allocated merchandiser (e.g. Sahil)
  pushNotification({
    userId: merchandiserUser.id,
    userName: merchandiserUser.name,
    orderId,
    title: 'New Order rcd',
    message: `${createdBy} (${createdByRole}) has allocated Style "${newOrder.styleName}" (${orderId}) to you. Please open the Order Form & fill in the details.`
  });

  // Also log confirmation notification for the Admin / Head Merchandiser who allocated it
  if ((createdBy || '').toLowerCase() !== (merchandiserUser.name || '').toLowerCase()) {
    pushNotification({
      userId: null,
      userName: createdBy,
      orderId,
      title: 'Order Allocated',
      message: `You allocated Style "${newOrder.styleName}" (${orderId}) to ${merchandiserUser.name}.`
    });
  }

  emitSync();
  return newOrder;
};

// 5. Re-allocate Merchandiser anytime (even after work has started)
export const reallocateOrderMerchandiser = ({
  orderId,
  newMerchandiserUser,
  changedBy = 'Head Merchandiser',
  changedByRole = 'Head Merchandiser',
  reason = 'Re-allocated by Head Merchandiser'
}) => {
  const orders = getStoredData('erp_sales_orders_v1', []);
  let targetOrder = null;
  let oldName = '';

  const nextOrders = orders.map((o) => {
    if (o.id === orderId) {
      oldName = o.allocatedMerchandiserName || 'Unassigned';
      targetOrder = {
        ...o,
        allocatedMerchandiserId: newMerchandiserUser.id,
        allocatedMerchandiserName: newMerchandiserUser.name
      };
      return targetOrder;
    }
    return o;
  });

  if (!targetOrder) return null;
  setStoredData('erp_sales_orders_v1', nextOrders);

  // Transfer all non-completed To-Dos to the new merchandiser
  const todos = getAllTodos().map((t) =>
    t.orderId === orderId && t.status !== 'COMPLETED'
      ? { ...t, merchandiserId: newMerchandiserUser.id, merchandiserName: newMerchandiserUser.name }
      : t
  );
  saveAllTodos(todos);

  // Log re-allocation
  const logs = getStoredData(ALLOCATION_LOGS_KEY, []);
  setStoredData(ALLOCATION_LOGS_KEY, [
    {
      id: `ALLOC-${Date.now()}`,
      orderId,
      styleName: targetOrder.styleName,
      fromMerchandiserName: oldName,
      toMerchandiserName: newMerchandiserUser.name,
      changedBy,
      reason,
      createdAt: new Date().toISOString()
    },
    ...logs
  ]);

  // Notify new merchandiser
  pushNotification({
    userId: newMerchandiserUser.id,
    userName: newMerchandiserUser.name,
    orderId,
    title: 'New Order rcd (Re-allocated)',
    message: `${changedBy} (${changedByRole}) has allocated Style "${targetOrder.styleName}" (${orderId}) to you (re-allocated from ${oldName}).`
  });

  // Confirmation notification for allocator
  if ((changedBy || '').toLowerCase() !== (newMerchandiserUser.name || '').toLowerCase()) {
    pushNotification({
      userId: null,
      userName: changedBy,
      orderId,
      title: 'Order Re-allocated',
      message: `You re-allocated Style "${targetOrder.styleName}" (${orderId}) to ${newMerchandiserUser.name}.`
    });
  }

  emitSync();
  return targetOrder;
};

// 6. Update Sample Collection Checklist (syncs Order + To-Do)
export const updateOrderSampleChecklist = (orderId, checklistData) => {
  const orders = getStoredData('erp_sales_orders_v1', []);
  const completed = isChecklistComplete(checklistData);
  const updatedChecklist = {
    ...checklistData,
    completedAt: completed ? (checklistData.completedAt || new Date().toISOString()) : null
  };

  let targetOrder = null;
  const nextOrders = orders.map((o) => {
    if (o.id === orderId) {
      targetOrder = { ...o, sampleChecklist: updatedChecklist };
      return targetOrder;
    }
    return o;
  });
  setStoredData('erp_sales_orders_v1', nextOrders);

  // Update or create To-Do
  const todos = getAllTodos();
  const hasTodo = todos.some((t) => t.orderId === orderId && t.todoType === 'SAMPLE_CHECKLIST');
  let nextTodos;
  if (hasTodo) {
    nextTodos = todos.map((t) =>
      t.orderId === orderId && t.todoType === 'SAMPLE_CHECKLIST'
        ? { ...t, status: completed ? 'COMPLETED' : 'ACTIVE' }
        : t
    );
  } else if (!completed && targetOrder) {
    nextTodos = [
      {
        id: `TODO-CHK-${orderId}`,
        orderId,
        styleName: targetOrder.styleName,
        merchandiserId: targetOrder.allocatedMerchandiserId || null,
        merchandiserName: targetOrder.allocatedMerchandiserName || 'Unassigned',
        flowStepId: null,
        todoType: 'SAMPLE_CHECKLIST',
        stage: 'CHECKLIST_PENDING',
        title: `Collect fabric & thread samples for "${targetOrder.styleName}"`,
        description: 'Complete the 2-item Sample Collection Checklist.',
        snoozeUntil: null,
        dueDate: null,
        status: 'ACTIVE',
        createdAt: new Date().toISOString()
      },
      ...todos
    ];
  } else {
    nextTodos = todos;
  }

  saveAllTodos(nextTodos);
  emitSync();
  return { order: targetOrder, completed };
};

// 7. Save Process Flow (Sequential + Parallel)
export const saveOrderProcessFlow = (orderId, flowSteps) => {
  const orders = getStoredData('erp_sales_orders_v1', []);
  const normalized = (flowSteps || []).map((s, idx) => ({
    id: s.id || `FLOW-${orderId}-${idx + 1}-${Date.now().toString().slice(-4)}`,
    stepNumber: Number(s.stepNumber),
    processName: s.processName.trim(),
    stage: s.stage || 'PENDING_START',
    linkedPoId: s.linkedPoId || '',
    poDispatchDate: s.poDispatchDate || '',
    expectedReceivingDate: s.expectedReceivingDate || '',
    snoozeUntil: s.snoozeUntil || '',
    grnId: s.grnId || '',
    qcStatus: s.qcStatus || '',
    startedAt: s.startedAt || null,
    completedAt: s.completedAt || null
  }));

  const nextOrders = orders.map((o) => (o.id === orderId ? { ...o, processFlow: normalized } : o));
  setStoredData('erp_sales_orders_v1', nextOrders);
  emitSync();
  return normalized;
};

// 8. Start Order Workflow (Activates Step 1 processes -> CREATE_PO)
export const startOrderProcessWorkflow = (orderId) => {
  const orders = getStoredData('erp_sales_orders_v1', []);
  const order = orders.find((o) => o.id === orderId);
  if (!order) return { success: false, message: 'Order not found' };

  const flow = order.processFlow || [];
  if (flow.length === 0) {
    return { success: false, message: 'Please add at least one process in the Garment Production Flow first.' };
  }

  const sortedSteps = [...new Set(flow.map((f) => Number(f.stepNumber)))].sort((a, b) => a - b);
  const firstStepNum = sortedSteps[0];

  const todos = getAllTodos();
  const newTodos = [];

  const updatedFlow = flow.map((step) => {
    if (Number(step.stepNumber) === firstStepNum && step.stage === 'PENDING_START') {
      const activated = {
        ...step,
        stage: 'CREATE_PO',
        startedAt: new Date().toISOString()
      };
      newTodos.push({
        id: `TODO-FLOW-${step.id}`,
        orderId: order.id,
        styleName: order.styleName,
        merchandiserId: order.allocatedMerchandiserId || null,
        merchandiserName: order.allocatedMerchandiserName || 'Unassigned',
        flowStepId: step.id,
        processName: step.processName,
        stepNumber: step.stepNumber,
        todoType: 'PROCESS_STAGE',
        stage: 'CREATE_PO',
        title: `Create ${step.processName} PO for "${order.styleName}"`,
        description: `Step ${step.stepNumber}: Create Purchase Order / Process PO for ${step.processName}.`,
        snoozeUntil: null,
        dueDate: null,
        status: 'ACTIVE',
        createdAt: new Date().toISOString()
      });
      return activated;
    }
    return step;
  });

  const nextOrders = orders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          workflowStarted: true,
          workflowStartedAt: new Date().toISOString(),
          status: o.status === 'Allocated' || o.status === 'Draft' ? 'In Production' : o.status,
          processFlow: updatedFlow
        }
      : o
  );

  setStoredData('erp_sales_orders_v1', nextOrders);
  saveAllTodos([...newTodos, ...todos.filter((t) => !newTodos.some((nt) => nt.flowStepId === t.flowStepId))]);
  emitSync();
  return { success: true, activatedCount: newTodos.length };
};

// 9. Advance 7-Stage Process Lifecycle (+ Snooze + Auto-Trigger Next Step)
export const advanceProcessStepStage = ({
  orderId,
  flowStepId,
  action, // 'CREATE_PO' | 'SNOOZE_DISPATCH' | 'ENTER_DISPATCH_DATE' | 'ENTER_EXPECTED_DATE' | 'MARK_GRN_FULL' | 'MARK_QC_OK'
  linkedPoId,
  poDispatchDate,
  expectedReceivingDate,
  snoozeDays,
  snoozeUntil,
  grnId,
  qcStatus
}) => {
  const orders = getStoredData('erp_sales_orders_v1', []);
  const order = orders.find((o) => o.id === orderId);
  if (!order) return null;

  let flow = [...(order.processFlow || [])];
  const stepIdx = flow.findIndex((f) => f.id === flowStepId);
  if (stepIdx === -1) return null;

  const step = { ...flow[stepIdx] };
  let todos = getAllTodos();
  const nextTodosToAdd = [];

  if (action === 'CREATE_PO') {
    const poRef = linkedPoId || `PO-${Date.now().toString().slice(-4)}`;
    step.stage = 'DISPATCH_PENDING';
    step.linkedPoId = poRef;
    flow[stepIdx] = step;

    todos = todos.map((t) =>
      t.flowStepId === flowStepId && t.status !== 'COMPLETED'
        ? {
            ...t,
            stage: 'DISPATCH_PENDING',
            status: 'ACTIVE',
            snoozeUntil: null,
            title: `Dispatch of ${step.processName} PO (${poRef}) is pending — "${order.styleName}"`,
            description: 'Appears daily until PO Dispatch Date is entered. You can also set a custom reminder (3 / 7 days).'
          }
        : t
    );
  } else if (action === 'SNOOZE_DISPATCH') {
    const targetDate = snoozeUntil || addDaysToDate(todayStr(), snoozeDays || 3);
    step.snoozeUntil = targetDate;
    flow[stepIdx] = step;

    todos = todos.map((t) =>
      t.flowStepId === flowStepId && t.status !== 'COMPLETED'
        ? { ...t, status: 'SNOOZED', snoozeUntil: targetDate }
        : t
    );
  } else if (action === 'ENTER_DISPATCH_DATE') {
    step.stage = 'EXPECTED_DATE_PENDING';
    step.poDispatchDate = poDispatchDate || todayStr();
    step.snoozeUntil = '';
    flow[stepIdx] = step;

    todos = todos.map((t) =>
      t.flowStepId === flowStepId && t.status !== 'COMPLETED'
        ? {
            ...t,
            stage: 'EXPECTED_DATE_PENDING',
            status: 'ACTIVE',
            snoozeUntil: null,
            title: `When are you expecting ${step.processName} to come? — "${order.styleName}"`,
            description: `PO ${step.linkedPoId || ''} dispatched on ${step.poDispatchDate}. Enter Expected Date of Receiving.`
          }
        : t
    );
  } else if (action === 'ENTER_EXPECTED_DATE') {
    const expDate = expectedReceivingDate || addDaysToDate(todayStr(), 5);
    const remindFrom = addDaysToDate(expDate, -2);
    step.stage = 'FOLLOWUP_PENDING';
    step.expectedReceivingDate = expDate;
    flow[stepIdx] = step;

    todos = todos.map((t) =>
      t.flowStepId === flowStepId && t.status !== 'COMPLETED'
        ? {
            ...t,
            stage: 'FOLLOWUP_PENDING',
            status: 'ACTIVE',
            dueDate: remindFrom,
            expectedReceivingDate: expDate,
            title: `Have you followed up for ${step.processName}? Expected in 2 days (${expDate}) — "${order.styleName}"`,
            description: `Reminder active from ${remindFrom} (2 days before ${expDate}) until fabric/material is received in full & GRN is created.`
          }
        : t
    );
  } else if (action === 'MARK_GRN_FULL') {
    const grnRef = grnId || `GRN-${Date.now().toString().slice(-4)}`;
    step.stage = 'QC_PENDING';
    step.grnId = grnRef;
    flow[stepIdx] = step;

    todos = todos.map((t) =>
      t.flowStepId === flowStepId && t.status !== 'COMPLETED'
        ? {
            ...t,
            stage: 'QC_PENDING',
            status: 'ACTIVE',
            dueDate: null,
            title: `Do QC for ${step.processName} (Received in Full - ${grnRef}) — "${order.styleName}"`,
            description: `Material received in full. Perform Quality Check (QC) to unlock the next process.`
          }
        : t
    );
  } else if (action === 'MARK_QC_OK') {
    step.stage = 'COMPLETED';
    step.qcStatus = qcStatus || 'OK';
    step.completedAt = new Date().toISOString();
    flow[stepIdx] = step;

    todos = todos.map((t) =>
      t.flowStepId === flowStepId ? { ...t, stage: 'COMPLETED', status: 'COMPLETED' } : t
    );

    // Check if all parallel steps in this stepNumber are completed
    const sameStepDone = flow
      .filter((f) => Number(f.stepNumber) === Number(step.stepNumber))
      .every((f) => f.stage === 'COMPLETED');

    if (sameStepDone) {
      const remainingSteps = flow
        .filter((f) => Number(f.stepNumber) > Number(step.stepNumber) && f.stage === 'PENDING_START')
        .sort((a, b) => Number(a.stepNumber) - Number(b.stepNumber));

      if (remainingSteps.length > 0) {
        const nextStepNum = Number(remainingSteps[0].stepNumber);
        flow = flow.map((f) => {
          if (Number(f.stepNumber) === nextStepNum && f.stage === 'PENDING_START') {
            nextTodosToAdd.push({
              id: `TODO-FLOW-${f.id}`,
              orderId: order.id,
              styleName: order.styleName,
              merchandiserId: order.allocatedMerchandiserId || null,
              merchandiserName: order.allocatedMerchandiserName || 'Unassigned',
              flowStepId: f.id,
              processName: f.processName,
              stepNumber: f.stepNumber,
              todoType: 'PROCESS_STAGE',
              stage: 'CREATE_PO',
              title: `Create ${f.processName} PO for "${order.styleName}"`,
              description: `Step ${f.stepNumber}: Previous step QC OK. Create PO for ${f.processName}.`,
              snoozeUntil: null,
              dueDate: null,
              status: 'ACTIVE',
              createdAt: new Date().toISOString()
            });
            return { ...f, stage: 'CREATE_PO', startedAt: new Date().toISOString() };
          }
          return f;
        });
      }
    }
  }

  const allFlowDone = flow.length > 0 && flow.every((f) => f.stage === 'COMPLETED');
  const nextOrders = orders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          processFlow: flow,
          status: allFlowDone ? 'Completed' : o.status
        }
      : o
  );

  setStoredData('erp_sales_orders_v1', nextOrders);
  saveAllTodos([...nextTodosToAdd, ...todos]);
  emitSync();
  return { flow, nextTodosToAdd };
};
