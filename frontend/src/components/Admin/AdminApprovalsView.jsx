import React, { useState, useEffect } from 'react';
import { getApprovalsQueue, updateApprovalStatus } from '../../data/rbacData';
import { getStoredData, setStoredData } from '../../data/salesOrderData';

export default function AdminApprovalsView() {
  const [approvals, setApprovals] = useState(() => getApprovalsQueue());
  const [tab, setTab] = useState('pending'); // 'pending' | 'history'
  const [rejectModal, setRejectModal] = useState({ open: false, id: null, remark: '' });
  const [toast, setToast] = useState({ show: false, message: '' });

  const showToast = (message) => {
    setToast({ show: true, message });
    setTimeout(() => setToast({ show: false, message: '' }), 3000);
  };

  useEffect(() => {
    const sync = () => setApprovals(getApprovalsQueue());
    window.addEventListener('erp_rbac_updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('erp_rbac_updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const pendingList = approvals.filter((a) => a.status === 'Pending Approval');
  const historyList = approvals.filter((a) => a.status !== 'Pending Approval');
  const activeList = tab === 'pending' ? pendingList : historyList;

  const handleApprove = (id) => {
    const targetItem = approvals.find((a) => a.id === id);
    if (targetItem?.proposedOrder && targetItem.moduleName === 'Sales Orders') {
      const existingOrders = getStoredData('erp_sales_orders_v1', []);
      const updatedOrders = [
        targetItem.proposedOrder,
        ...existingOrders.filter((o) => o.id !== targetItem.proposedOrder.id)
      ];
      setStoredData('erp_sales_orders_v1', updatedOrders);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new Event('erp_orders_updated'));
        window.dispatchEvent(new CustomEvent('erp_sales_order_updated', { detail: updatedOrders }));
      }
    }
    const next = updateApprovalStatus(id, 'Approved', 'Approved by Master Admin.');
    setApprovals(next);
    showToast(targetItem?.proposedOrder ? 'Changes approved and saved to Sales Order!' : 'Submission approved successfully!');
  };

  const handleConfirmReject = (e) => {
    e.preventDefault();
    if (!rejectModal.id) return;
    const next = updateApprovalStatus(rejectModal.id, 'Rejected', rejectModal.remark.trim());
    setApprovals(next);
    setRejectModal({ open: false, id: null, remark: '' });
    showToast('Submission rejected with Admin remark.');
  };

  return (
    <div className="container-fluid p-4">
      {toast.show && (
        <div
          className="alert alert-success shadow position-fixed bottom-0 end-0 m-4"
          style={{ zIndex: 2000, minWidth: 260 }}
        >
          {toast.message}
        </div>
      )}

      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h4 className="fw-bold text-dark mb-1">Admin Approvals Queue</h4>
          <p className="text-muted fs-13 mb-0">
            Review, approve, or reject staff submissions across ERP modules
          </p>
        </div>

        <div className="btn-group bg-white p-1 rounded-3 border">
          <button
            className={`btn btn-sm rounded-3 px-3 fw-semibold ${tab === 'pending' ? 'btn-primary' : 'btn-light text-dark'}`}
            onClick={() => setTab('pending')}
          >
            Pending ({pendingList.length})
          </button>
          <button
            className={`btn btn-sm rounded-3 px-3 fw-semibold ${tab === 'history' ? 'btn-primary' : 'btn-light text-dark'}`}
            onClick={() => setTab('history')}
          >
            History ({historyList.length})
          </button>
        </div>
      </div>

      {activeList.length === 0 ? (
        <div className="card border-0 shadow-sm rounded-4 p-5 text-center bg-white">
          <i className="ti ti-circle-check fs-40 text-success mb-2 d-block"></i>
          <h6 className="fw-bold text-dark mb-1">
            {tab === 'pending' ? 'All caught up! No pending approvals.' : 'No approval history yet.'}
          </h6>
        </div>
      ) : (
        <div className="d-flex flex-column gap-3">
          {activeList.map((item) => (
            <div key={item.id} className="card border-0 shadow-sm rounded-4 bg-white">
              <div className="card-body p-4 d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div>
                  <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                    <span className="badge bg-primary-subtle text-primary">{item.moduleName}</span>
                    <span className="font-monospace fw-bold text-dark fs-13">{item.recordId}</span>
                    <span
                      className={`badge ${
                        item.status === 'Approved'
                          ? 'bg-success-subtle text-success'
                          : item.status === 'Rejected'
                          ? 'bg-danger-subtle text-danger'
                          : 'bg-warning-subtle text-warning'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div className="fw-semibold text-dark fs-14">{item.title}</div>
                  {Array.isArray(item.changes) && item.changes.length > 0 ? (
                    <div className="mt-2 p-2.5 rounded-3 border" style={{ backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }}>
                      <div className="fs-11 fw-bold text-secondary text-uppercase mb-1">Changes Requested:</div>
                      <ul className="mb-0 ps-3 fs-12 text-dark">
                        {item.changes.map((chg, ci) => (
                          <li key={ci}>{chg}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    item.details && <div className="text-muted fs-12">{item.details}</div>
                  )}
                  <div className="text-muted fs-11 mt-1">
                    Submitted by <strong>{item.submittedByName}</strong> ({item.submittedByEmail}) on {item.createdAt}
                  </div>
                  {item.adminRemark && (
                    <div className="text-secondary fs-12 mt-1">
                      <strong>Admin Remark:</strong> {item.adminRemark}
                    </div>
                  )}
                </div>

                {tab === 'pending' && (
                  <div className="d-flex gap-2">
                    <button
                      className="btn btn-success btn-sm rounded-3 px-3 fw-semibold"
                      onClick={() => handleApprove(item.id)}
                    >
                      Approve
                    </button>
                    <button
                      className="btn btn-outline-danger btn-sm rounded-3 px-3 fw-semibold"
                      onClick={() => setRejectModal({ open: true, id: item.id, remark: '' })}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {rejectModal.open && (
        <div className="modal show d-block" style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1055 }}>
          <div className="modal-dialog modal-dialog-centered">
            <form className="modal-content rounded-4 border-0 shadow" onSubmit={handleConfirmReject}>
              <div className="modal-header border-bottom">
                <h5 className="modal-title fw-bold">Reject Submission</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setRejectModal({ open: false, id: null, remark: '' })}
                ></button>
              </div>
              <div className="modal-body p-4">
                <label className="form-label fs-12 fw-semibold">Admin Remark (Required — visible to staff) *</label>
                <textarea
                  className="form-control"
                  rows="3"
                  required
                  placeholder="Explain what needs to be corrected..."
                  value={rejectModal.remark}
                  onChange={(e) => setRejectModal((p) => ({ ...p, remark: e.target.value }))}
                ></textarea>
              </div>
              <div className="modal-footer border-top">
                <button
                  type="button"
                  className="btn btn-light btn-sm"
                  onClick={() => setRejectModal({ open: false, id: null, remark: '' })}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger btn-sm px-4 fw-semibold">
                  Confirm Reject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
