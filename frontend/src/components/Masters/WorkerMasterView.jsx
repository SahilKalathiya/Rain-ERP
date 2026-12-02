import React, { useState, useEffect } from 'react';

export const WORKER_MASTER_STORAGE_KEY = 'erp_workers_master_v1';

const DEFAULT_WORKERS_SEED = [
  { id: 'WRK-001', name: 'E2E Worker A', phone: '', address: '', skill: 'Stitching', active: true },
  { id: 'WRK-002', name: 'E2E Worker B', phone: '', address: '', skill: 'Stitching', active: true },
  { id: 'WRK-003', name: 'Abbas', phone: '', address: '', skill: 'Stitching', active: true },
  { id: 'WRK-004', name: 'Ramesh Tailor', phone: '', address: '', skill: 'Stitching', active: true },
  { id: 'WRK-005', name: 'Suresh Master', phone: '', address: '', skill: 'Stitching', active: true }
];

const autoCapitalizeWords = (text) => {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
};

export function getStoredWorkersMaster() {
  try {
    const raw = localStorage.getItem(WORKER_MASTER_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    }
    localStorage.setItem(WORKER_MASTER_STORAGE_KEY, JSON.stringify(DEFAULT_WORKERS_SEED));
    return DEFAULT_WORKERS_SEED;
  } catch (e) {}
  return DEFAULT_WORKERS_SEED;
}

export function saveStoredWorkersMaster(list) {
  try {
    localStorage.setItem(WORKER_MASTER_STORAGE_KEY, JSON.stringify(list || []));
    window.dispatchEvent(new Event('erp_workers_master_updated'));
  } catch (e) {}
}

export default function WorkerMasterView() {
  const [workers, setWorkers] = useState(getStoredWorkersMaster);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    skill: 'Stitching',
    address: '',
    active: true
  });
  const [formError, setFormError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    const handleSync = () => setWorkers(getStoredWorkersMaster());
    window.addEventListener('erp_workers_master_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('erp_workers_master_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const showToastMsg = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const openAddModal = () => {
    setEditingId(null);
    setFormData({ name: '', phone: '', skill: 'Stitching', address: '', active: true });
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (item) => {
    setEditingId(item.id);
    setFormData({
      name: item.name || '',
      phone: item.phone || '',
      skill: item.skill || 'Stitching',
      address: item.address || '',
      active: item.active !== false
    });
    setFormError('');
    setShowModal(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    const trimmedName = formData.name.trim();
    const trimmedPhone = formData.phone.replace(/\D/g, '').slice(0, 10);
    if (!trimmedName) {
      setFormError('Worker Name is required.');
      return;
    }
    if (trimmedPhone && trimmedPhone.length !== 10) {
      setFormError('Phone Number must be exactly 10 digits.');
      return;
    }
    const duplicate = workers.some(
      (w) => w.id !== editingId && (w.name || '').trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setFormError(`Worker "${trimmedName}" already exists.`);
      return;
    }

    const payload = {
      id: editingId || `WRK-${Date.now()}`,
      name: trimmedName,
      phone: trimmedPhone,
      skill: formData.skill.trim() || 'Stitching',
      address: formData.address.trim(),
      active: formData.active !== false,
      updatedAt: new Date().toISOString()
    };

    const next = editingId
      ? workers.map((w) => (w.id === editingId ? payload : w))
      : [payload, ...workers];

    setWorkers(next);
    saveStoredWorkersMaster(next);
    setShowModal(false);
    showToastMsg(editingId ? `Updated "${trimmedName}"` : `Added "${trimmedName}"`);
  };

  const handleDelete = (item) => {
    if (!window.confirm(`Delete worker "${item.name}"?`)) return;
    const next = workers.filter((w) => w.id !== item.id);
    setWorkers(next);
    saveStoredWorkersMaster(next);
    showToastMsg(`Deleted "${item.name}"`);
  };

  const filtered = workers.filter((w) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      (w.name || '').toLowerCase().includes(q) ||
      (w.phone || '').toLowerCase().includes(q) ||
      (w.skill || '').toLowerCase().includes(q) ||
      (w.address || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="container-fluid p-0">
      {toast && (
        <div
          className="position-fixed bottom-0 end-0 m-4 px-4 py-2.5 rounded-3 shadow-lg text-white fw-semibold fs-13 d-flex align-items-center gap-2"
          style={{ backgroundColor: '#15803d', zIndex: 9999 }}
        >
          <i className="ti ti-circle-check fs-16"></i>
          <span>{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <nav aria-label="breadcrumb">
            <ol className="breadcrumb mb-1 text-muted fs-12">
              <li className="breadcrumb-item">Masters</li>
              <li className="breadcrumb-item active text-primary fw-medium">Worker Master</li>
            </ol>
          </nav>
          <h2 className="fw-bold text-dark mb-1 fs-24">Worker Master</h2>
          <p className="text-secondary mb-0 fs-13">
            Manage Stitching &amp; Production Workers (used in Stitching Challan Assignment)
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary d-flex align-items-center gap-2 px-3 py-2 fw-semibold shadow-sm rounded-3"
          style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
          onClick={openAddModal}
        >
          <i className="ti ti-plus fs-16"></i>
          <span>Add Worker</span>
        </button>
      </div>

      {/* Table Card */}
      <div className="card border-0 shadow-sm rounded-4 bg-white p-3">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
          <div className="position-relative" style={{ maxWidth: '340px', width: '100%' }}>
            <i
              className="ti ti-search position-absolute text-muted fs-15"
              style={{ left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            ></i>
            <input
              type="text"
              className="form-control bg-light fs-13 search-input-integrated"
              placeholder="Search worker name, phone, skill..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <span className="badge bg-light text-secondary border px-2.5 py-1.5 fs-12">
            {filtered.length} Workers
          </span>
        </div>

        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0 fs-13">
            <thead className="table-light text-secondary" style={{ fontSize: '11.5px', textTransform: 'uppercase' }}>
              <tr>
                <th>Worker Name</th>
                <th>Phone</th>
                <th>Department / Skill</th>
                <th>Address</th>
                <th className="text-center">Status</th>
                <th className="text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-5 text-muted">
                    <i className="ti ti-users fs-32 d-block mb-2"></i>
                    No workers found.
                  </td>
                </tr>
              ) : (
                filtered.map((w) => (
                  <tr key={w.id}>
                    <td className="fw-bold text-dark">
                      <i className="ti ti-user me-1.5 text-primary"></i>
                      {w.name}
                    </td>
                    <td className="text-secondary">{w.phone || '—'}</td>
                    <td>
                      <span className="badge bg-primary-subtle text-primary border fs-11">
                        {w.skill || 'Stitching'}
                      </span>
                    </td>
                    <td className="text-muted fs-12">{w.address || '—'}</td>
                    <td className="text-center">
                      <span
                        className={`badge px-2 py-1 fs-11 ${
                          w.active !== false
                            ? 'bg-success-subtle text-success'
                            : 'bg-secondary-subtle text-secondary'
                        }`}
                      >
                        {w.active !== false ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="text-end">
                      <button
                        type="button"
                        className="btn btn-sm btn-light text-primary p-1.5 rounded-2 me-1"
                        title="Edit Worker"
                        onClick={() => openEditModal(w)}
                      >
                        <i className="ti ti-edit fs-5"></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-light text-danger p-1.5 rounded-2"
                        title="Delete Worker"
                        onClick={() => handleDelete(w)}
                      >
                        <i className="ti ti-trash fs-5"></i>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1065 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">
              <div className="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
                <h5 className="fw-bold text-dark mb-0">
                  {editingId ? 'Edit Worker' : 'Add New Worker'}
                </h5>
                <button type="button" className="btn-close" onClick={() => setShowModal(false)}></button>
              </div>

              <form onSubmit={handleSave}>
                {formError && (
                  <div className="alert alert-danger py-2 fs-12 mb-3">{formError}</div>
                )}

                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold">
                    Worker Name <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Ramesh Tailor"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: autoCapitalizeWords(e.target.value) })}
                    autoFocus
                  />
                </div>

                <div className="row g-3 mb-3">
                  <div className="col-6">
                    <label className="form-label fs-12 fw-semibold">Phone (10 digits)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="form-control"
                      placeholder="e.g. 9876543210"
                      value={formData.phone}
                      onChange={(e) =>
                        setFormData({ ...formData, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })
                      }
                    />
                  </div>
                  <div className="col-6">
                    <label className="form-label fs-12 fw-semibold">Department / Skill</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Stitching"
                      value={formData.skill}
                      onChange={(e) => setFormData({ ...formData, skill: autoCapitalizeWords(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="mb-3">
                  <label className="form-label fs-12 fw-semibold">Address / Notes</label>
                  <textarea
                    rows={2}
                    className="form-control"
                    placeholder="Optional address or notes..."
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  />
                </div>

                <div className="form-check form-switch mb-4">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="workerActiveSwitch"
                    checked={formData.active !== false}
                    onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                  />
                  <label className="form-check-label fs-12 fw-semibold" htmlFor="workerActiveSwitch">
                    Active Worker (Selectable in Stitching Assign dropdown)
                  </label>
                </div>

                <div className="d-flex justify-content-end gap-2">
                  <button
                    type="button"
                    className="btn btn-light border px-3"
                    onClick={() => setShowModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary fw-semibold px-4"
                    style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                  >
                    {editingId ? 'Save Changes' : 'Save Worker'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
