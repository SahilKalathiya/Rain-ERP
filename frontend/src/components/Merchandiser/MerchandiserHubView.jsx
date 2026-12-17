import React, { useState, useEffect, useMemo } from 'react';
import { getStoredData } from '../../data/salesOrderData';
import { isUserAdmin } from '../../data/rbacData';
import {
  DEFAULT_PROCESS_CATALOG,
  todayStr,
  addDaysToDate,
  getMerchandiserUsers,
  getActiveMerchandiserUser,
  setActiveMerchandiserUser,
  addMerchandiserUser,
  deleteMerchandiserUser,
  getMerchandiserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getAllTodos,
  isChecklistComplete,
  quickCreateAllocatedOrder,
  reallocateOrderMerchandiser,
  updateOrderSampleChecklist,
  saveOrderProcessFlow,
  startOrderProcessWorkflow,
  advanceProcessStepStage
} from '../../data/merchandiserData';

const STAGE_BADGES = {
  PENDING_START: { label: 'Not Started', cls: 'bg-secondary-subtle text-secondary' },
  CREATE_PO: { label: '1. Create PO', cls: 'bg-primary-subtle text-primary' },
  DISPATCH_PENDING: { label: '2. Dispatch Pending', cls: 'bg-warning-subtle text-warning' },
  EXPECTED_DATE_PENDING: { label: '3. Expected Date Pending', cls: 'bg-info-subtle text-info' },
  FOLLOWUP_PENDING: { label: '4-5. Follow-up / GRN Pending', cls: 'bg-orange-subtle text-danger' },
  QC_PENDING: { label: '6. QC Pending', cls: 'bg-purple-subtle text-primary' },
  COMPLETED: { label: '7. Completed (QC OK)', cls: 'bg-success-subtle text-success' }
};

export default function MerchandiserHubView({ onNavigate, currentUser = null }) {
  const [users, setUsers] = useState(() => getMerchandiserUsers());
  const [activeUserId, setActiveUserId] = useState(() => {
    if (currentUser?.id) return currentUser.id;
    const active = getActiveMerchandiserUser();
    return active?.id || '';
  });

  const [orders, setOrders] = useState(() => getStoredData('erp_sales_orders_v1', []));
  const [todos, setTodos] = useState(() => getAllTodos());
  const [notifications, setNotifications] = useState(() => getMerchandiserNotifications());

  const [activeTab, setActiveTab] = useState('todos'); // 'todos' | 'orders' | 'flow'
  const [selectedOrderId, setSelectedOrderId] = useState('');

  // Quick Create Order Modal (Head Merchandiser / Master Admin)
  const [showQuickOrderModal, setShowQuickOrderModal] = useState(false);
  const [quickStyleName, setQuickStyleName] = useState('');
  const [quickOrderDate, setQuickOrderDate] = useState(todayStr());
  const [quickMerchandiserId, setQuickMerchandiserId] = useState('');

  // Re-allocate Modal
  const [reallocateModal, setReallocateModal] = useState({ open: false, order: null, newMerchId: '', reason: '' });

  // Team Manager Modal
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState('junior_merchandiser');
  const [newUserPhone, setNewUserPhone] = useState('');

  // Inline action inputs for To-Do cards (keyed by todoId)
  const [todoInputs, setTodoInputs] = useState({});

  // Process Flow Builder state
  const [flowDraft, setFlowDraft] = useState([]);
  const [newStepNum, setNewStepNum] = useState(1);
  const [joinPrevParallel, setJoinPrevParallel] = useState(false);
  const [newProcessName, setNewProcessName] = useState('Dyeing');
  const [customProcessName, setCustomProcessName] = useState('');

  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3500);
  };

  const refreshAll = () => {
    setUsers(getMerchandiserUsers());
    setOrders(getStoredData('erp_sales_orders_v1', []));
    setTodos(getAllTodos());
    setNotifications(getMerchandiserNotifications());
  };

  useEffect(() => {
    const handler = () => refreshAll();
    window.addEventListener('erp_merchandiser_updated', handler);
    window.addEventListener('erp_sales_order_updated', handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('erp_merchandiser_updated', handler);
      window.removeEventListener('erp_sales_order_updated', handler);
      window.removeEventListener('storage', handler);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const match = users.find(
      (u) =>
        u.id === currentUser.id ||
        (u.email && currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase()) ||
        (u.name && currentUser.name && u.name.toLowerCase() === currentUser.name.toLowerCase())
    );
    if (match && match.id !== activeUserId) {
      setActiveUserId(match.id);
      setActiveMerchandiserUser(match.id);
    }
  }, [currentUser, users]);

  const activeUser = useMemo(() => users.find((u) => u.id === activeUserId) || users[0], [users, activeUserId]);
  const juniorMerchandisers = useMemo(() => users.filter((u) => u.role === 'junior_merchandiser'), [users]);
  const isMasterAdmin = isUserAdmin(currentUser) && activeUser?.role === 'master_admin';
  const isHeadOrAdmin = activeUser?.role === 'master_admin' || activeUser?.role === 'head_merchandiser';

  // Per Excel workflow: Admin / Head Merchandiser only handles Orders & Allocation;
  // Junior Merchandiser handles Daily To-Do List, Order Form, and Production Flow Builder.
  useEffect(() => {
    if (isHeadOrAdmin) {
      setActiveTab('orders');
    } else if (activeTab === 'orders') {
      setActiveTab('todos');
    }
  }, [isHeadOrAdmin]);

  const scopedOrders = useMemo(() => {
    if (isHeadOrAdmin) return orders;
    const myName = (activeUser?.name || '').toLowerCase();
    return orders.filter((o) => (o.allocatedMerchandiserName || '').toLowerCase() === myName);
  }, [orders, isHeadOrAdmin, activeUser]);

  // Auto-select default junior merchandiser in quick-create modal
  useEffect(() => {
    if (!quickMerchandiserId && juniorMerchandisers.length > 0) {
      setQuickMerchandiserId(juniorMerchandisers[0].id);
    }
  }, [juniorMerchandisers, quickMerchandiserId]);

  // Notifications for active user (strictly their own notifications)
  const myNotifications = useMemo(() => {
    if (!activeUser) return [];
    return notifications.filter((n) => (n.userName || '').toLowerCase() === activeUser.name.toLowerCase());
  }, [notifications, activeUser]);

  const unreadNotifs = useMemo(() => myNotifications.filter((n) => !n.isRead), [myNotifications]);

  // Active & Snoozed To-Dos for active user (Master Admin sees all; others see only their own allocated work)
  const { visibleTodos, snoozedTodos, upcomingFollowups } = useMemo(() => {
    const today = todayStr();
    const myList = isMasterAdmin
      ? todos
      : todos.filter((t) => (t.merchandiserName || '').toLowerCase() === (activeUser?.name || '').toLowerCase());

    const active = [];
    const snoozed = [];
    const upcoming = [];

    myList.forEach((t) => {
      if (t.status === 'COMPLETED') return;
      if (t.status === 'SNOOZED' && t.snoozeUntil && t.snoozeUntil > today) {
        snoozed.push(t);
        return;
      }
      if (t.stage === 'FOLLOWUP_PENDING' && t.dueDate && t.dueDate > today) {
        upcoming.push(t);
        return;
      }
      active.push(t);
    });

    return { visibleTodos: active, snoozedTodos: snoozed, upcomingFollowups: upcoming };
  }, [todos, activeUser, isHeadOrAdmin]);

  const selectedOrder = useMemo(() => orders.find((o) => o.id === selectedOrderId) || null, [orders, selectedOrderId]);

  useEffect(() => {
    if (selectedOrder) {
      setFlowDraft(selectedOrder.processFlow || []);
      const maxStep = (selectedOrder.processFlow || []).reduce((m, s) => Math.max(m, Number(s.stepNumber || 0)), 0);
      setNewStepNum(maxStep + 1);
    } else {
      setFlowDraft([]);
    }
  }, [selectedOrder]);

  // Handlers
  const handleQuickCreateSubmit = (e) => {
    e.preventDefault();
    if (!quickStyleName.trim()) return showToast('Please enter Style Name.', 'warning');
    const merch = users.find((u) => u.id === quickMerchandiserId);
    if (!merch) return showToast('Please select a Junior Merchandiser.', 'warning');

    const created = quickCreateAllocatedOrder({
      styleName: quickStyleName,
      orderDate: quickOrderDate,
      merchandiserUser: merch,
      createdBy: activeUser?.name || 'Head Merchandiser',
      createdByRole: activeUser?.roleLabel || 'Head Merchandiser'
    });

    setShowQuickOrderModal(false);
    setQuickStyleName('');
    setQuickOrderDate(todayStr());
    refreshAll();
    showToast(`Style "${created.styleName}" allocated to ${merch.name}! ${merch.name} has received a notification.`);
  };

  const handleReallocateSubmit = (e) => {
    e.preventDefault();
    const merch = users.find((u) => u.id === reallocateModal.newMerchId);
    if (!merch || !reallocateModal.order) return;

    reallocateOrderMerchandiser({
      orderId: reallocateModal.order.id,
      newMerchandiserUser: merch,
      changedBy: activeUser?.name || 'Head Merchandiser',
      changedByRole: activeUser?.roleLabel || 'Head Merchandiser',
      reason: reallocateModal.reason || 'Re-allocated by Head Merchandiser'
    });

    setReallocateModal({ open: false, order: null, newMerchId: '', reason: '' });
    refreshAll();
    showToast(`Order re-allocated to ${merch.name}. ${merch.name} notified & To-Dos transferred!`);
  };

  const handleAddTeamMember = (e) => {
    e.preventDefault();
    if (!newUserName.trim()) return;
    addMerchandiserUser({ name: newUserName, role: newUserRole, phone: newUserPhone });
    setNewUserName('');
    setNewUserPhone('');
    refreshAll();
    showToast('Team member added!');
  };

  const setTodoInputVal = (todoId, field, value) => {
    setTodoInputs((prev) => ({
      ...prev,
      [todoId]: { ...(prev[todoId] || {}), [field]: value }
    }));
  };

  const renumberFlowSteps = (steps) => {
    const sorted = [...steps].sort((a, b) => Number(a.stepNumber) - Number(b.stepNumber));
    const uniqueNums = [...new Set(sorted.map((s) => Number(s.stepNumber)))];
    const numMap = new Map();
    uniqueNums.forEach((oldNum, idx) => numMap.set(oldNum, idx + 1));
    return sorted.map((s) => ({
      ...s,
      stepNumber: numMap.get(Number(s.stepNumber)) || 1
    }));
  };

  const handleAddFlowStep = () => {
    const procName = (newProcessName === '__CUSTOM__' ? customProcessName : newProcessName).trim();
    if (!procName) return showToast('Enter process name.', 'warning');
    const rawNext = [
      ...flowDraft,
      {
        id: `FLOW-${selectedOrder.id}-${Date.now().toString().slice(-4)}-${flowDraft.length + 1}`,
        stepNumber: Number(newStepNum) || 1,
        processName: procName,
        stage: 'PENDING_START'
      }
    ];
    const next = renumberFlowSteps(rawNext);
    setFlowDraft(next);
    setCustomProcessName('');
    setJoinPrevParallel(false);
    const maxStep = next.reduce((m, s) => Math.max(m, Number(s.stepNumber || 0)), 0);
    setNewStepNum(maxStep + 1);
  };

  const handleToggleRowParallel = (idx, makeParallel) => {
    if (idx <= 0) return;
    const prevStepNum = Number(flowDraft[idx - 1].stepNumber);
    const updated = flowDraft.map((s, i) => {
      if (i !== idx) return s;
      return {
        ...s,
        stepNumber: makeParallel ? prevStepNum : prevStepNum + 0.5
      };
    });
    const next = renumberFlowSteps(updated);
    setFlowDraft(next);
    const maxStep = next.reduce((m, s) => Math.max(m, Number(s.stepNumber || 0)), 0);
    setNewStepNum(maxStep + 1);
  };

  const handleRemoveFlowStep = (id) => {
    const remaining = flowDraft.filter((s) => s.id !== id);
    const next = renumberFlowSteps(remaining);
    setFlowDraft(next);
    const maxStep = next.reduce((m, s) => Math.max(m, Number(s.stepNumber || 0)), 0);
    setNewStepNum(maxStep + 1);
  };

  const handleSaveFlow = () => {
    if (!selectedOrder) return;
    saveOrderProcessFlow(selectedOrder.id, flowDraft);
    refreshAll();
    showToast('Garment production flow saved!');
  };

  const handleStartOrder = () => {
    if (!selectedOrder) return;
    saveOrderProcessFlow(selectedOrder.id, flowDraft);
    const res = startOrderProcessWorkflow(selectedOrder.id);
    if (!res.success) {
      showToast(res.message, 'warning');
      return;
    }
    refreshAll();
    showToast(`Order started! ${res.activatedCount} initial process To-Do(s) added.`);
    setActiveTab('todos');
  };

  return (
    <div className="container-fluid p-4">
      {toast.show && (
        <div
          className={`alert alert-${toast.type === 'warning' ? 'warning' : 'success'} shadow position-fixed top-0 end-0 m-4`}
          style={{ zIndex: 2000, minWidth: 300 }}
        >
          <i className={`ti ${toast.type === 'warning' ? 'ti-alert-circle' : 'ti-circle-check'} me-2`}></i>
          {toast.message}
        </div>
      )}

      {/* Header & Dynamic User Switcher */}
      <div className="card border-0 shadow-sm rounded-4 mb-4 bg-white">
        <div className="card-body p-3 p-md-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
          <div>
            <h4 className="fw-bold text-dark mb-1">
              <i className="ti ti-checklist text-primary me-2"></i>
              Merchandiser Workflow & Daily To-Do Hub
            </h4>
            <p className="text-muted fs-13 mb-0">
              Order allocation, sample checklist, sequential/parallel process flow & automated PO/GRN/QC reminders
            </p>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            {/* Active Logged-in User Badge */}
            <div className="d-flex align-items-center gap-2 bg-light px-3 py-2 rounded-3 border">
              <span className="fs-12 text-muted fw-semibold">Logged in as:</span>
              <span className="fw-bold text-primary fs-13">
                {activeUser?.name} ({activeUser?.roleLabel})
              </span>
            </div>

            {isUserAdmin(currentUser) && onNavigate && (
              <button
                className="btn btn-outline-secondary btn-sm rounded-3 px-3"
                onClick={() => onNavigate('/admin-users')}
              >
                <i className="ti ti-lock-access me-1"></i> Users & Access Control ({users.length})
              </button>
            )}

            {isHeadOrAdmin && (
              <button
                className="btn btn-primary btn-sm rounded-3 px-3 fw-semibold"
                onClick={() => setShowQuickOrderModal(true)}
              >
                <i className="ti ti-plus me-1"></i> Create & Allocate Order
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unread Notifications Banner ("New Order rcd") */}
      {unreadNotifs.length > 0 && (
        <div className="card border-0 shadow-sm rounded-4 mb-4 border-start border-4 border-primary bg-white">
          <div className="card-body p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <span className="fw-bold text-primary fs-14">
                <i className="ti ti-bell-ringing me-2"></i>
                Notifications ({unreadNotifs.length} New)
              </span>
              <button
                className="btn btn-link btn-sm text-muted p-0"
                onClick={() => {
                  markAllNotificationsRead(isHeadOrAdmin ? null : activeUser?.name);
                  refreshAll();
                }}
              >
                Mark all read
              </button>
            </div>
            <div className="d-flex flex-column gap-2">
              {unreadNotifs.slice(0, 5).map((n) => (
                <div
                  key={n.id}
                  className="d-flex flex-wrap align-items-center justify-content-between gap-2 bg-primary-subtle bg-opacity-25 px-3 py-2 rounded-3"
                >
                  <div>
                    <span className="badge bg-primary me-2">{n.title}</span>
                    <span className="fs-13 text-dark fw-medium">{n.message}</span>
                  </div>
                  <div className="d-flex gap-2">
                    {n.orderId && onNavigate && (
                      <button
                        className="btn btn-sm btn-primary rounded-3"
                        onClick={() => {
                          markNotificationRead(n.id);
                          onNavigate(`/orders/edit/${n.orderId}`);
                        }}
                      >
                        Open Order Form
                      </button>
                    )}
                    <button
                      className="btn btn-sm btn-outline-secondary rounded-3"
                      onClick={() => {
                        markNotificationRead(n.id);
                        refreshAll();
                      }}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs — Role-Based per Excel Workflow */}
      <ul className="nav nav-pills gap-2 mb-4">
        {!isHeadOrAdmin && (
          <li className="nav-item">
            <button
              className={`nav-link rounded-3 px-4 fw-semibold ${activeTab === 'todos' ? 'active' : 'bg-white text-dark border'}`}
              onClick={() => setActiveTab('todos')}
            >
              <i className="ti ti-list-check me-2"></i>
              Daily To-Do List
              <span className="badge bg-danger ms-2">{visibleTodos.length}</span>
            </button>
          </li>
        )}
        <li className="nav-item">
          <button
            className={`nav-link rounded-3 px-4 fw-semibold ${activeTab === 'orders' ? 'active' : 'bg-white text-dark border'}`}
            onClick={() => setActiveTab('orders')}
          >
            <i className="ti ti-shopping-bag me-2"></i>
            {isHeadOrAdmin ? `Orders & Allocation (${scopedOrders.length})` : `My Allocated Orders (${scopedOrders.length})`}
          </button>
        </li>
        {!isHeadOrAdmin && (
          <li className="nav-item">
            <button
              className={`nav-link rounded-3 px-4 fw-semibold ${activeTab === 'flow' ? 'active' : 'bg-white text-dark border'}`}
              onClick={() => {
                if (!selectedOrderId && scopedOrders.length > 0) setSelectedOrderId(scopedOrders[0].id);
                setActiveTab('flow');
              }}
            >
              <i className="ti ti-git-branch me-2"></i>
              Production Flow Builder
            </button>
          </li>
        )}
      </ul>

      {/* TAB 1: DAILY TO-DO LIST */}
      {activeTab === 'todos' && (
        <div className="row g-4">
          <div className="col-12">
            {visibleTodos.length === 0 ? (
              <div className="card border-0 shadow-sm rounded-4 p-5 text-center bg-white">
                <i className="ti ti-circle-check fs-40 text-success mb-2 d-block"></i>
                <h5 className="fw-bold text-dark">All caught up!</h5>
                <p className="text-muted fs-13 mb-0">
                  No active To-Do reminders right now for {isHeadOrAdmin ? 'the team' : activeUser?.name}.
                </p>
              </div>
            ) : (
              <div className="d-flex flex-column gap-3">
                {visibleTodos.map((t) => {
                  const inp = todoInputs[t.id] || {};
                  const orderObj = orders.find((o) => o.id === t.orderId);

                  return (
                    <div key={t.id} className="card border-0 shadow-sm rounded-4 bg-white">
                      <div className="card-body p-3 p-md-4">
                        <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
                          <div>
                            <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                              <span className="badge bg-dark-subtle text-dark">{t.orderId}</span>
                              <span className="badge bg-info-subtle text-info">
                                <i className="ti ti-user me-1"></i>
                                {t.merchandiserName}
                              </span>
                              <span className={`badge ${(STAGE_BADGES[t.stage] || {}).cls || 'bg-primary-subtle text-primary'}`}>
                                {(STAGE_BADGES[t.stage] || {}).label || t.stage}
                              </span>
                            </div>
                            <h6 className="fw-bold text-dark mb-1">{t.title}</h6>
                            <p className="text-muted fs-12 mb-0">{t.description}</p>
                          </div>

                          {onNavigate && (
                            <button
                              className="btn btn-outline-primary btn-sm rounded-3"
                              onClick={() => onNavigate(`/orders/edit/${t.orderId}`)}
                            >
                              <i className="ti ti-external-link me-1"></i> Open Order Form
                            </button>
                          )}
                        </div>

                        {/* SAMPLE CHECKLIST ACTION */}
                        {t.todoType === 'SAMPLE_CHECKLIST' && orderObj && (
                          <div className="mt-3 p-3 bg-light rounded-3 border">
                            <div className="row g-3">
                              <div className="col-md-6">
                                <label className="form-label fs-12 fw-semibold">
                                  1. Collected dye/print matching fabrics for all colours?
                                </label>
                                <div className="d-flex gap-2 mb-2">
                                  {['Yes', 'Not applicable'].map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      className={`btn btn-sm rounded-3 ${
                                        orderObj.sampleChecklist?.dyePrintFabricsStatus === opt
                                          ? 'btn-success'
                                          : 'btn-outline-secondary'
                                      }`}
                                      onClick={() => {
                                        const next = {
                                          ...(orderObj.sampleChecklist || {}),
                                          dyePrintFabricsStatus: opt
                                        };
                                        updateOrderSampleChecklist(orderObj.id, next);
                                        refreshAll();
                                      }}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="Remark (optional)..."
                                  value={orderObj.sampleChecklist?.dyePrintFabricsRemark || ''}
                                  onChange={(e) => {
                                    const next = {
                                      ...(orderObj.sampleChecklist || {}),
                                      dyePrintFabricsRemark: e.target.value
                                    };
                                    updateOrderSampleChecklist(orderObj.id, next);
                                    refreshAll();
                                  }}
                                />
                              </div>

                              <div className="col-md-6">
                                <label className="form-label fs-12 fw-semibold">
                                  2. Collected thread details of all embroidery / handwork / tassels?
                                </label>
                                <div className="d-flex gap-2 mb-2">
                                  {['Yes', 'Not applicable'].map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      className={`btn btn-sm rounded-3 ${
                                        orderObj.sampleChecklist?.threadDetailsStatus === opt
                                          ? 'btn-success'
                                          : 'btn-outline-secondary'
                                      }`}
                                      onClick={() => {
                                        const next = {
                                          ...(orderObj.sampleChecklist || {}),
                                          threadDetailsStatus: opt
                                        };
                                        updateOrderSampleChecklist(orderObj.id, next);
                                        refreshAll();
                                      }}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="Remark (optional)..."
                                  value={orderObj.sampleChecklist?.threadDetailsRemark || ''}
                                  onChange={(e) => {
                                    const next = {
                                      ...(orderObj.sampleChecklist || {}),
                                      threadDetailsRemark: e.target.value
                                    };
                                    updateOrderSampleChecklist(orderObj.id, next);
                                    refreshAll();
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* PROCESS STAGE 1: CREATE PO */}
                        {t.todoType === 'PROCESS_STAGE' && t.stage === 'CREATE_PO' && (
                          <div className="mt-3 d-flex flex-wrap align-items-center gap-2 bg-light p-3 rounded-3 border">
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              style={{ maxWidth: 220 }}
                              placeholder="Enter PO Number (e.g. PPO-101)"
                              value={inp.poId || ''}
                              onChange={(e) => setTodoInputVal(t.id, 'poId', e.target.value)}
                            />
                            <button
                              className="btn btn-primary btn-sm rounded-3"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'CREATE_PO',
                                  linkedPoId: inp.poId || `PPO-${Date.now().toString().slice(-4)}`
                                });
                                refreshAll();
                                showToast('PO recorded! Reminder moved to Dispatch Pending.');
                              }}
                            >
                              <i className="ti ti-file-plus me-1"></i> Mark PO Created
                            </button>
                            {onNavigate && (
                              <button
                                className="btn btn-outline-secondary btn-sm rounded-3"
                                onClick={() => onNavigate('/process-po')}
                              >
                                Go to Process PO Module
                              </button>
                            )}
                          </div>
                        )}

                        {/* PROCESS STAGE 2: DISPATCH PENDING + CUSTOM SNOOZE */}
                        {t.todoType === 'PROCESS_STAGE' && t.stage === 'DISPATCH_PENDING' && (
                          <div className="mt-3 d-flex flex-wrap align-items-center gap-2 bg-light p-3 rounded-3 border">
                            <span className="fs-12 fw-semibold text-dark">Dispatch Date:</span>
                            <input
                              type="date"
                              className="form-control form-control-sm"
                              style={{ maxWidth: 170 }}
                              value={inp.dispatchDate || todayStr()}
                              onChange={(e) => setTodoInputVal(t.id, 'dispatchDate', e.target.value)}
                            />
                            <button
                              className="btn btn-success btn-sm rounded-3"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'ENTER_DISPATCH_DATE',
                                  poDispatchDate: inp.dispatchDate || todayStr()
                                });
                                refreshAll();
                                showToast('Dispatch date saved! Now asking for Expected Receiving Date.');
                              }}
                            >
                              Save Dispatch Date
                            </button>

                            <div className="vr mx-1"></div>
                            <span className="fs-12 text-muted">Remind me after:</span>
                            <button
                              className="btn btn-outline-warning btn-sm rounded-3"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'SNOOZE_DISPATCH',
                                  snoozeDays: 3
                                });
                                refreshAll();
                                showToast('Reminder snoozed for 3 days.');
                              }}
                            >
                              3 Days
                            </button>
                            <button
                              className="btn btn-outline-warning btn-sm rounded-3"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'SNOOZE_DISPATCH',
                                  snoozeDays: 7
                                });
                                refreshAll();
                                showToast('Reminder snoozed for 7 days.');
                              }}
                            >
                              7 Days
                            </button>
                            <div className="input-group input-group-sm" style={{ maxWidth: 155 }}>
                              <input
                                type="number"
                                min="1"
                                className="form-control"
                                placeholder="Days"
                                value={inp.customDays || ''}
                                onChange={(e) => setTodoInputVal(t.id, 'customDays', e.target.value)}
                              />
                              <button
                                className="btn btn-outline-warning"
                                onClick={() => {
                                  const d = Number(inp.customDays);
                                  if (!d || d < 1) return showToast('Enter valid days.', 'warning');
                                  advanceProcessStepStage({
                                    orderId: t.orderId,
                                    flowStepId: t.flowStepId,
                                    action: 'SNOOZE_DISPATCH',
                                    snoozeDays: d
                                  });
                                  refreshAll();
                                  showToast(`Reminder snoozed for ${d} days.`);
                                }}
                              >
                                Set
                              </button>
                            </div>
                          </div>
                        )}

                        {/* PROCESS STAGE 3: EXPECTED RECEIVING DATE */}
                        {t.todoType === 'PROCESS_STAGE' && t.stage === 'EXPECTED_DATE_PENDING' && (
                          <div className="mt-3 d-flex flex-wrap align-items-center gap-2 bg-light p-3 rounded-3 border">
                            <span className="fs-12 fw-semibold text-dark">Expected Date of Receiving:</span>
                            <input
                              type="date"
                              className="form-control form-control-sm"
                              style={{ maxWidth: 170 }}
                              value={inp.expectedDate || addDaysToDate(todayStr(), 5)}
                              onChange={(e) => setTodoInputVal(t.id, 'expectedDate', e.target.value)}
                            />
                            <button
                              className="btn btn-primary btn-sm rounded-3"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'ENTER_EXPECTED_DATE',
                                  expectedReceivingDate: inp.expectedDate || addDaysToDate(todayStr(), 5)
                                });
                                refreshAll();
                                showToast('Expected date saved! 2-day pre-delivery follow-up scheduled.');
                              }}
                            >
                              Save Expected Date
                            </button>
                          </div>
                        )}

                        {/* PROCESS STAGE 4-5: FOLLOW-UP & GRN FULL */}
                        {t.todoType === 'PROCESS_STAGE' && t.stage === 'FOLLOWUP_PENDING' && (
                          <div className="mt-3 d-flex flex-wrap align-items-center gap-2 bg-light p-3 rounded-3 border">
                            <input
                              type="text"
                              className="form-control form-control-sm"
                              style={{ maxWidth: 200 }}
                              placeholder="GRN Number (e.g. GRN-001)"
                              value={inp.grnId || ''}
                              onChange={(e) => setTodoInputVal(t.id, 'grnId', e.target.value)}
                            />
                            <button
                              className="btn btn-success btn-sm rounded-3"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'MARK_GRN_FULL',
                                  grnId: inp.grnId || `GRN-${Date.now().toString().slice(-4)}`
                                });
                                refreshAll();
                                showToast('GRN Full Received! QC reminder started.');
                              }}
                            >
                              <i className="ti ti-package me-1"></i> Received in Full (GRN Created)
                            </button>
                          </div>
                        )}

                        {/* PROCESS STAGE 6: QC PENDING */}
                        {t.todoType === 'PROCESS_STAGE' && t.stage === 'QC_PENDING' && (
                          <div className="mt-3 d-flex flex-wrap align-items-center gap-2 bg-light p-3 rounded-3 border">
                            <button
                              className="btn btn-success btn-sm rounded-3 fw-semibold"
                              onClick={() => {
                                const res = advanceProcessStepStage({
                                  orderId: t.orderId,
                                  flowStepId: t.flowStepId,
                                  action: 'MARK_QC_OK',
                                  qcStatus: 'OK'
                                });
                                refreshAll();
                                const nextCount = res?.nextTodosToAdd?.length || 0;
                                showToast(
                                  nextCount > 0
                                    ? `QC OK! Automatically triggered ${nextCount} next process step(s)!`
                                    : 'QC OK! Process completed.'
                                );
                              }}
                            >
                              <i className="ti ti-shield-check me-1"></i> Mark QC OK (Trigger Next Process)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Upcoming 2-Day Pre-Delivery Follow-ups & Snoozed Reminders */}
            {(upcomingFollowups.length > 0 || snoozedTodos.length > 0) && (
              <div className="row g-3 mt-3">
                {upcomingFollowups.length > 0 && (
                  <div className="col-md-6">
                    <div className="card border-0 shadow-sm rounded-4 bg-white">
                      <div className="card-body p-3">
                        <h6 className="fw-bold text-info mb-2">
                          <i className="ti ti-calendar-time me-2"></i>
                          Scheduled 2-Day Pre-Delivery Follow-ups ({upcomingFollowups.length})
                        </h6>
                        {upcomingFollowups.map((u) => (
                          <div key={u.id} className="d-flex justify-content-between align-items-center border-top py-2 fs-12">
                            <div>
                              <div className="fw-semibold text-dark">{u.title}</div>
                              <div className="text-muted">Reminder activates on: {u.dueDate}</div>
                            </div>
                            <button
                              className="btn btn-outline-success btn-sm"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: u.orderId,
                                  flowStepId: u.flowStepId,
                                  action: 'MARK_GRN_FULL'
                                });
                                refreshAll();
                                showToast('GRN Full Received! QC reminder started.');
                              }}
                            >
                              GRN Full
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {snoozedTodos.length > 0 && (
                  <div className="col-md-6">
                    <div className="card border-0 shadow-sm rounded-4 bg-white">
                      <div className="card-body p-3">
                        <h6 className="fw-bold text-warning mb-2">
                          <i className="ti ti-alarm-snooze me-2"></i>
                          Snoozed Dispatch Reminders ({snoozedTodos.length})
                        </h6>
                        {snoozedTodos.map((s) => (
                          <div key={s.id} className="d-flex justify-content-between align-items-center border-top py-2 fs-12">
                            <div>
                              <div className="fw-semibold text-dark">{s.title}</div>
                              <div className="text-muted">Snoozed until: {s.snoozeUntil}</div>
                            </div>
                            <button
                              className="btn btn-outline-primary btn-sm"
                              onClick={() => {
                                advanceProcessStepStage({
                                  orderId: s.orderId,
                                  flowStepId: s.flowStepId,
                                  action: 'ENTER_DISPATCH_DATE',
                                  poDispatchDate: todayStr()
                                });
                                refreshAll();
                                showToast('Dispatch date entered!');
                              }}
                            >
                              Dispatched Today
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ORDERS & ALLOCATION */}
      {activeTab === 'orders' && (
        <div className="card border-0 shadow-sm rounded-4 bg-white">
          <div className="card-body p-0">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="bg-light">
                  <tr>
                    <th className="ps-4">Order ID</th>
                    <th>Style Name</th>
                    <th>Order Date</th>
                    <th>Allocated Merchandiser</th>
                    <th>Sample Checklist</th>
                    <th>Process Flow</th>
                    <th className="text-end pe-4">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {scopedOrders.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="text-center py-5 text-muted">
                        No orders yet. Click <strong>Create & Allocate Order</strong> to start!
                      </td>
                    </tr>
                  ) : (
                    scopedOrders.map((ord) => {
                      const chkDone = isChecklistComplete(ord.sampleChecklist);
                      const flow = ord.processFlow || [];
                      const doneFlow = flow.filter((f) => f.stage === 'COMPLETED').length;
                      return (
                        <tr key={ord.id}>
                          <td className="ps-4 fw-bold text-primary">{ord.id}</td>
                          <td className="fw-semibold text-dark">{ord.styleName || '-'}</td>
                          <td>{ord.orderDate || '-'}</td>
                          <td>
                            <span className="badge bg-info-subtle text-info px-2 py-1">
                              {ord.allocatedMerchandiserName || 'Unassigned'}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${chkDone ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'}`}>
                              {chkDone ? 'Completed' : 'Pending'}
                            </span>
                          </td>
                          <td>
                            {flow.length === 0 ? (
                              <span className="text-muted fs-12">Not Configured</span>
                            ) : (
                              <span className="badge bg-primary-subtle text-primary">
                                {ord.workflowStarted ? `Active (${doneFlow}/${flow.length} Done)` : `Draft (${flow.length} Steps)`}
                              </span>
                            )}
                          </td>
                          <td className="text-end pe-4">
                            <div className="d-flex justify-content-end gap-2">
                              {isHeadOrAdmin && (
                                <button
                                  className="btn btn-outline-warning btn-sm rounded-3"
                                  onClick={() =>
                                    setReallocateModal({
                                      open: true,
                                      order: ord,
                                      newMerchId: ord.allocatedMerchandiserId || juniorMerchandisers[0]?.id || '',
                                      reason: ''
                                    })
                                  }
                                >
                                  Change Merchandiser
                                </button>
                              )}
                              {!isHeadOrAdmin && (
                                <button
                                  className="btn btn-outline-primary btn-sm rounded-3"
                                  onClick={() => {
                                    setSelectedOrderId(ord.id);
                                    setActiveTab('flow');
                                  }}
                                >
                                  Flow Builder
                                </button>
                              )}
                              {onNavigate && (
                                <button
                                  className="btn btn-primary btn-sm rounded-3"
                                  onClick={() => onNavigate(`/orders/edit/${ord.id}`)}
                                >
                                  Order Form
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
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCTION FLOW BUILDER (SEQUENTIAL + PARALLEL) */}
      {activeTab === 'flow' && (
        <div className="card border-0 shadow-sm rounded-4 bg-white">
          <div className="card-body p-4">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4 pb-3 border-bottom">
              <div className="d-flex align-items-center gap-3">
                <label className="fw-bold text-dark mb-0">Select Style / Order:</label>
                <select
                  className="form-select form-select-sm"
                  style={{ minWidth: 280 }}
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                >
                  <option value="">-- Select Order --</option>
                  {scopedOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.styleName} ({o.id}) — {o.allocatedMerchandiserName || 'Unassigned'}
                    </option>
                  ))}
                </select>
              </div>

              {selectedOrder && (
                <div className="d-flex gap-2">
                  <button className="btn btn-outline-primary btn-sm rounded-3 px-3" onClick={handleSaveFlow}>
                    <i className="ti ti-device-floppy me-1"></i> Save Flow
                  </button>
                  {!selectedOrder.workflowStarted && (
                    <button className="btn btn-success btn-sm rounded-3 px-4 fw-bold" onClick={handleStartOrder}>
                      <i className="ti ti-player-play me-1"></i> Start Order
                    </button>
                  )}
                </div>
              )}
            </div>

            {!selectedOrder ? (
              <div className="text-center py-5 text-muted">Please select an order to configure its Garment Production Flow.</div>
            ) : (
              <>
                <div className="alert alert-info fs-12 mb-4">
                  <i className="ti ti-info-circle me-2"></i>
                  Tip: Use the <strong>same Step</strong> number for processes that run in <strong>parallel</strong> (e.g. Step 6: Tassel and Step 6: Button).
                </div>

                {/* Add Step Row */}
                <div className="row g-2 align-items-end mb-4 bg-light p-3 rounded-3 border">
                  <div className="col-md-2">
                    <label className="form-label fs-12 fw-semibold">Step</label>
                    <input
                      type="number"
                      min="1"
                      className="form-control form-control-sm"
                      value={newStepNum}
                      onChange={(e) => setNewStepNum(e.target.value)}
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label fs-12 fw-semibold">Process</label>
                    <select
                      className="form-select form-select-sm"
                      value={newProcessName}
                      onChange={(e) => setNewProcessName(e.target.value)}
                    >
                      {DEFAULT_PROCESS_CATALOG.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Process...</option>
                    </select>
                  </div>
                  {newProcessName === '__CUSTOM__' && (
                    <div className="col-md-3">
                      <label className="form-label fs-12 fw-semibold">Custom Process Name</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="e.g. Handwork"
                        value={customProcessName}
                        onChange={(e) => setCustomProcessName(e.target.value)}
                      />
                    </div>
                  )}
                  <div className="col-md-3 d-flex align-items-center gap-2">
                    {flowDraft.length > 0 && (
                      <label
                        className="d-flex align-items-center gap-1.5 bg-white border rounded-3 px-2.5 py-1.5 fs-12 fw-semibold text-dark flex-shrink-0 mb-0"
                        style={{ cursor: 'pointer', height: '31px' }}
                        title="Join with previous step as Parallel"
                      >
                        <input
                          type="checkbox"
                          className="form-check-input m-0"
                          checked={joinPrevParallel}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setJoinPrevParallel(checked);
                            const lastStep = Number(flowDraft[flowDraft.length - 1]?.stepNumber || 1);
                            const maxStep = flowDraft.reduce((m, s) => Math.max(m, Number(s.stepNumber || 0)), 0);
                            setNewStepNum(checked ? lastStep : maxStep + 1);
                          }}
                        />
                        <span>Parallel (Join Step {flowDraft[flowDraft.length - 1]?.stepNumber})</span>
                      </label>
                    )}
                    <button className="btn btn-primary btn-sm rounded-3 w-100" onClick={handleAddFlowStep}>
                      <i className="ti ti-plus me-1"></i> Add to Sequence
                    </button>
                  </div>
                </div>

                {/* Flow Steps Table */}
                {flowDraft.length === 0 ? (
                  <div className="text-center py-4 text-muted">No steps added yet. Add Dyeing, Printing, Cutting, etc. above.</div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered align-middle">
                      <thead className="bg-light">
                        <tr>
                          <th style={{ width: 150 }}>Step</th>
                          <th>Process Name</th>
                          <th>Stage / Status</th>
                          <th>PO / Dispatch / Expected / GRN</th>
                          <th style={{ width: 90 }}>Remove</th>
                        </tr>
                      </thead>
                      <tbody>
                        {flowDraft.map((st, idx) => {
                          const badge = STAGE_BADGES[st.stage] || STAGE_BADGES.PENDING_START;
                          const isParallelGroup = flowDraft.filter((x) => Number(x.stepNumber) === Number(st.stepNumber)).length > 1;
                          const isJoinedWithPrev = idx > 0 && Number(flowDraft[idx - 1].stepNumber) === Number(st.stepNumber);
                          return (
                            <tr key={st.id}>
                              <td className="fw-bold text-center">
                                Step {st.stepNumber}
                                {isParallelGroup && (
                                  <span className="badge bg-warning-subtle text-warning d-block mt-1 fs-10">Parallel</span>
                                )}
                                {idx > 0 && st.stage === 'PENDING_START' && (
                                  <label
                                    className="d-inline-flex align-items-center gap-1.5 fs-12 text-primary fw-semibold mt-2 px-2 py-1 rounded-2 bg-primary-subtle bg-opacity-50"
                                    style={{ cursor: 'pointer' }}
                                  >
                                    <input
                                      type="checkbox"
                                      className="form-check-input m-0"
                                      style={{ width: '17px', height: '17px', cursor: 'pointer' }}
                                      checked={isJoinedWithPrev}
                                      onChange={(e) => handleToggleRowParallel(idx, e.target.checked)}
                                    />
                                    <span>Join ↑</span>
                                  </label>
                                )}
                              </td>
                              <td className="fw-semibold text-dark">{st.processName}</td>
                              <td>
                                <span className={`badge ${badge.cls}`}>{badge.label}</span>
                              </td>
                              <td className="fs-12 text-muted">
                                {st.linkedPoId && <span className="me-3">PO: <strong>{st.linkedPoId}</strong></span>}
                                {st.poDispatchDate && <span className="me-3">Dispatched: <strong>{st.poDispatchDate}</strong></span>}
                                {st.expectedReceivingDate && <span className="me-3">Expected: <strong>{st.expectedReceivingDate}</strong></span>}
                                {st.grnId && <span className="me-3">GRN: <strong>{st.grnId}</strong></span>}
                                {!st.linkedPoId && !st.poDispatchDate && !st.expectedReceivingDate && !st.grnId && '—'}
                              </td>
                              <td className="text-center">
                                {st.stage === 'PENDING_START' && (
                                  <button
                                    className="btn btn-outline-danger btn-sm"
                                    onClick={() => handleRemoveFlowStep(st.id)}
                                  >
                                    <i className="ti ti-trash"></i>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: QUICK CREATE & ALLOCATE ORDER */}
      {showQuickOrderModal && (
        <div className="modal show d-block" style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered">
            <form className="modal-content rounded-4 border-0 shadow" onSubmit={handleQuickCreateSubmit}>
              <div className="modal-header border-bottom">
                <h5 className="modal-title fw-bold">Create New Order & Allocate</h5>
                <button type="button" className="btn-close" onClick={() => setShowQuickOrderModal(false)}></button>
              </div>
              <div className="modal-body p-4">
                <div className="mb-3">
                  <label className="form-label fw-semibold">Style Name *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Enter Style Name (manual entry)"
                    value={quickStyleName}
                    onChange={(e) => setQuickStyleName(e.target.value)}
                    required
                  />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-semibold">Date of Order Received</label>
                  <input
                    type="date"
                    className="form-control"
                    value={quickOrderDate}
                    onChange={(e) => setQuickOrderDate(e.target.value)}
                  />
                </div>
                <div className="mb-2">
                  <label className="form-label fw-semibold">Allocate Merchandiser *</label>
                  <select
                    className="form-select"
                    value={quickMerchandiserId}
                    onChange={(e) => setQuickMerchandiserId(e.target.value)}
                    required
                  >
                    {juniorMerchandisers.map((jm) => (
                      <option key={jm.id} value={jm.id}>
                        {jm.name} ({jm.email})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer border-top">
                <button type="button" className="btn btn-light" onClick={() => setShowQuickOrderModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary px-4 fw-semibold">
                  Save & Allocate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RE-ALLOCATE MERCHANDISER ANYTIME */}
      {reallocateModal.open && (
        <div className="modal show d-block" style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1050 }}>
          <div className="modal-dialog modal-dialog-centered">
            <form className="modal-content rounded-4 border-0 shadow" onSubmit={handleReallocateSubmit}>
              <div className="modal-header border-bottom">
                <h5 className="modal-title fw-bold">Change Merchandiser — {reallocateModal.order?.styleName}</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setReallocateModal({ open: false, order: null, newMerchId: '', reason: '' })}
                ></button>
              </div>
              <div className="modal-body p-4">
                <p className="fs-13 text-muted">
                  Current Merchandiser: <strong>{reallocateModal.order?.allocatedMerchandiserName}</strong>. All pending To-Dos will automatically transfer to the new merchandiser.
                </p>
                <div className="mb-3">
                  <label className="form-label fw-semibold">New Junior Merchandiser *</label>
                  <select
                    className="form-select"
                    value={reallocateModal.newMerchId}
                    onChange={(e) => setReallocateModal((p) => ({ ...p, newMerchId: e.target.value }))}
                    required
                  >
                    {juniorMerchandisers.map((jm) => (
                      <option key={jm.id} value={jm.id}>{jm.name}</option>
                    ))}
                  </select>
                </div>
                <div className="mb-2">
                  <label className="form-label fw-semibold">Reason (Optional)</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Workload balancing"
                    value={reallocateModal.reason}
                    onChange={(e) => setReallocateModal((p) => ({ ...p, reason: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-footer border-top">
                <button
                  type="button"
                  className="btn btn-light"
                  onClick={() => setReallocateModal({ open: false, order: null, newMerchId: '', reason: '' })}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-warning px-4 fw-semibold">
                  Update Merchandiser
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: DYNAMIC TEAM MANAGER */}
      {showTeamModal && (
        <div className="modal show d-block" style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1050 }}>
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content rounded-4 border-0 shadow">
              <div className="modal-header border-bottom">
                <h5 className="modal-title fw-bold">Merchandiser Team Management (Dynamic Users)</h5>
                <button type="button" className="btn-close" onClick={() => setShowTeamModal(false)}></button>
              </div>
              <div className="modal-body p-4">
                <form className="row g-2 align-items-end mb-4 bg-light p-3 rounded-3 border" onSubmit={handleAddTeamMember}>
                  <div className="col-md-4">
                    <label className="form-label fs-12 fw-semibold">Name *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Priya"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label fs-12 fw-semibold">Role</label>
                    <select
                      className="form-select form-select-sm"
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                    >
                      <option value="junior_merchandiser">Junior Merchandiser</option>
                      <option value="head_merchandiser">Head Merchandiser</option>
                      <option value="master_admin">Master Admin</option>
                    </select>
                  </div>
                  <div className="col-md-2">
                    <label className="form-label fs-12 fw-semibold">Phone</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Optional"
                      value={newUserPhone}
                      onChange={(e) => setNewUserPhone(e.target.value)}
                    />
                  </div>
                  <div className="col-md-2">
                    <button type="submit" className="btn btn-primary btn-sm w-100">Add</button>
                  </div>
                </form>

                <table className="table table-sm align-middle">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Role</th>
                      <th>Email</th>
                      <th className="text-end">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="fw-semibold">{u.name}</td>
                        <td><span className="badge bg-secondary-subtle text-dark">{u.roleLabel}</span></td>
                        <td className="fs-12 text-muted">{u.email}</td>
                        <td className="text-end">
                          {users.length > 1 && (
                            <button
                              className="btn btn-outline-danger btn-sm"
                              onClick={() => {
                                deleteMerchandiserUser(u.id);
                                refreshAll();
                              }}
                            >
                              <i className="ti ti-trash"></i>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
