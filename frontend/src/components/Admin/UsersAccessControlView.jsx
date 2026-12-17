import React, { useState, useEffect } from 'react';
import {
  RBAC_MODULE_GROUPS,
  ALL_MODULE_ROUTES,
  DEFAULT_RBAC_USERS,
  getRbacUsers,
  saveRbacUsers
} from '../../data/rbacData';

export default function UsersAccessControlView({ currentUser }) {
  const [users, setUsers] = useState(() => getRbacUsers());
  const [revealedPasswords, setRevealedPasswords] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [toast, setToast] = useState({ show: false, message: '', type: 'success' });

  // Form state
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState('staff'); // 'staff' | 'admin'
  const [requireApproval, setRequireApproval] = useState(true);
  const [permissions, setPermissions] = useState([]);

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3200);
  };

  useEffect(() => {
    const sync = () => setUsers(getRbacUsers());
    window.addEventListener('erp_rbac_updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('erp_rbac_updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const openUserModal = (user = null) => {
    setEditingUser(user);
    if (user) {
      setName(user.name || '');
      setRole(user.role || '');
      setEmail(user.email || '');
      setPassword(user.password || '');
      setAccountType(user.isAdmin ? 'admin' : 'staff');
      setRequireApproval(Boolean(user.requireApproval));
      setPermissions(Array.isArray(user.permissions) ? user.permissions : []);
    } else {
      setName('');
      setRole('');
      setEmail('');
      setPassword('');
      setAccountType('staff');
      setRequireApproval(true);
      setPermissions(['/dashboard', '/merchandiser', '/orders']);
    }
    setModalOpen(true);
  };

  const generatePassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let pass = 'erp';
    for (let i = 0; i < 5; i++) pass += chars[Math.floor(Math.random() * chars.length)];
    setPassword(pass);
  };

  const togglePerm = (routeId) => {
    setPermissions((prev) =>
      prev.includes(routeId) ? prev.filter((p) => p !== routeId) : [...prev, routeId]
    );
  };

  const toggleGroupAll = (groupItems, checked) => {
    const ids = groupItems.map((i) => i.id);
    if (checked) {
      setPermissions((prev) => [...new Set([...prev, ...ids])]);
    } else {
      setPermissions((prev) => prev.filter((p) => !ids.includes(p)));
    }
  };

  const handleSaveUser = (e) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const dup = users.find((u) => (u.email || '').toLowerCase() === cleanEmail && u.id !== editingUser?.id);
    if (dup) {
      showToast('A user with this Email ID already exists.', 'warning');
      return;
    }

    const isAdmin = accountType === 'admin';
    const finalPerms = isAdmin ? [...ALL_MODULE_ROUTES] : permissions;
    const roleLower = role.trim().toLowerCase();
    let merchRole = 'junior_merchandiser';
    if (isAdmin || roleLower.includes('admin')) merchRole = 'master_admin';
    else if (roleLower.includes('head')) merchRole = 'head_merchandiser';

    let nextUsers;
    if (editingUser) {
      nextUsers = users.map((u) =>
        u.id === editingUser.id
          ? {
              ...u,
              name: name.trim(),
              role: role.trim(),
              merchRole,
              email: cleanEmail,
              password,
              isAdmin,
              requireApproval: isAdmin ? false : requireApproval,
              permissions: finalPerms
            }
          : u
      );
    } else {
      nextUsers = [
        ...users,
        {
          id: 'u_' + Date.now(),
          name: name.trim(),
          role: role.trim(),
          merchRole,
          email: cleanEmail,
          password,
          isAdmin,
          requireApproval: isAdmin ? false : requireApproval,
          permissions: finalPerms
        }
      ];
    }

    saveRbacUsers(nextUsers);
    setUsers(nextUsers);
    setModalOpen(false);
    showToast(editingUser ? 'User updated successfully.' : 'New staff user created! Copy credentials to test login.');
  };

  const toggleUserApproval = (userId) => {
    const nextUsers = users.map((u) =>
      u.id === userId && !u.isAdmin ? { ...u, requireApproval: !u.requireApproval } : u
    );
    saveRbacUsers(nextUsers);
    setUsers(nextUsers);
    const target = nextUsers.find((u) => u.id === userId);
    if (target) {
      showToast(`Admin Approval ${target.requireApproval ? 'ENABLED' : 'DISABLED'} for ${target.name}.`);
    }
  };

  const deleteUser = (userId) => {
    if (userId === currentUser?.id) return;
    const nextUsers = users.filter((u) => u.id !== userId);
    saveRbacUsers(nextUsers);
    setUsers(nextUsers);
    showToast('User deleted.');
  };

  const copyCredentials = (u) => {
    const text = `ERP Rain Login — ${u.name}\nEmail: ${u.email}\nPassword: ${u.password}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    showToast(`Copied credentials for ${u.name}!`);
  };

  const handleResetDemo = () => {
    saveRbacUsers(DEFAULT_RBAC_USERS);
    setUsers(DEFAULT_RBAC_USERS);
    showToast('Demo RBAC users restored.');
  };

  return (
    <div className="container-fluid p-4">
      {toast.show && (
        <div
          className={`alert alert-${toast.type === 'warning' ? 'warning' : 'success'} shadow position-fixed bottom-0 end-0 m-4`}
          style={{ zIndex: 2000, minWidth: 280 }}
        >
          {toast.message}
        </div>
      )}

      {/* Header */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h4 className="fw-bold text-dark mb-1">Users & Access Control</h4>
          <p className="text-muted fs-13 mb-0">
            Assign Email ID, Password, exact sub-module visibility & Admin Approval gates
          </p>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-secondary btn-sm rounded-3 px-3" onClick={handleResetDemo}>
            Reset Demo Data
          </button>
          <button className="btn btn-primary btn-sm rounded-3 px-3 fw-semibold" onClick={() => openUserModal(null)}>
            <i className="ti ti-plus me-1"></i> Add Staff User
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="card border-0 shadow-sm rounded-4 bg-white">
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="bg-light">
                <tr>
                  <th className="ps-4">User & Role</th>
                  <th>Email ID</th>
                  <th>Password</th>
                  <th>Assigned Sub-Modules</th>
                  <th>Admin Approval</th>
                  <th className="text-end pe-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isShown = !!revealedPasswords[u.id];
                  return (
                    <tr key={u.id}>
                      <td className="ps-4">
                        <div className="fw-semibold text-dark d-flex align-items-center gap-2">
                          {u.name}
                          {u.isAdmin && <span className="badge bg-primary-subtle text-primary">Admin</span>}
                        </div>
                        <div className="text-muted fs-12">{u.role}</div>
                      </td>
                      <td className="font-monospace fs-13 text-dark">{u.email}</td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <span className="font-monospace fs-13">{isShown ? u.password : '••••••••'}</span>
                          <button
                            type="button"
                            className="btn btn-sm btn-link text-muted p-0"
                            title="Show/Hide Password"
                            onClick={() => setRevealedPasswords((p) => ({ ...p, [u.id]: !p[u.id] }))}
                          >
                            <i className={`ti ${isShown ? 'ti-eye-off' : 'ti-eye'}`}></i>
                          </button>
                          <button
                            type="button"
                            className="btn btn-light btn-sm py-0 px-2 fs-11 border"
                            onClick={() => copyCredentials(u)}
                          >
                            Copy
                          </button>
                        </div>
                      </td>
                      <td>
                        {u.isAdmin ? (
                          <span className="badge bg-primary-subtle text-primary px-3 py-1">
                            All {ALL_MODULE_ROUTES.length} Sub-Modules
                          </span>
                        ) : (
                          <span className="badge bg-secondary-subtle text-dark px-3 py-1">
                            {(u.permissions || []).length} assigned
                          </span>
                        )}
                      </td>
                      <td>
                        {u.isAdmin ? (
                          <span className="text-muted fs-12">Auto-Approved</span>
                        ) : (
                          <button
                            type="button"
                            className={`btn btn-sm rounded-pill px-3 fs-11 fw-semibold ${
                              u.requireApproval ? 'btn-outline-warning' : 'btn-outline-success'
                            }`}
                            onClick={() => toggleUserApproval(u.id)}
                          >
                            {u.requireApproval ? 'Required (ON)' : 'Auto (OFF)'}
                          </button>
                        )}
                      </td>
                      <td className="text-end pe-4">
                        <div className="d-flex justify-content-end gap-2">
                          <button
                            className="btn btn-outline-secondary btn-sm rounded-3"
                            onClick={() => openUserModal(u)}
                          >
                            Edit
                          </button>
                          {u.email !== currentUser?.email && (
                            <button
                              className="btn btn-outline-danger btn-sm rounded-3"
                              onClick={() => deleteUser(u.id)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div className="modal show d-block" style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1055 }}>
          <div className="modal-dialog modal-lg modal-dialog-scrollable modal-dialog-centered">
            <form className="modal-content rounded-4 border-0 shadow" onSubmit={handleSaveUser}>
              <div className="modal-header border-bottom">
                <h5 className="modal-title fw-bold">
                  {editingUser ? `Edit User — ${editingUser.name}` : 'Create New Staff User'}
                </h5>
                <button type="button" className="btn-close" onClick={() => setModalOpen(false)}></button>
              </div>
              <div className="modal-body p-4">
                <div className="row g-3 mb-3">
                  <div className="col-md-6">
                    <label className="form-label fs-12 fw-semibold">Full Name *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g., Amit Verma"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fs-12 fw-semibold">Role / Department *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g., Junior Merchandiser"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fs-12 fw-semibold">Email ID (Login) *</label>
                    <input
                      type="email"
                      className="form-control form-control-sm"
                      placeholder="amit@erprain.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fs-12 fw-semibold">Password *</label>
                    <div className="input-group input-group-sm">
                      <input
                        type="text"
                        className="form-control font-monospace"
                        placeholder="Set password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="btn btn-outline-primary"
                        onClick={generatePassword}
                      >
                        Generate
                      </button>
                    </div>
                  </div>
                </div>

                <div className="row g-3 align-items-center bg-light p-3 rounded-3 border mb-4">
                  <div className="col-md-6">
                    <label className="form-label fs-12 fw-semibold">Account Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value)}
                    >
                      <option value="staff">Staff (Isolated Modules)</option>
                      <option value="admin">Master Admin (Full Access)</option>
                    </select>
                  </div>
                  <div className="col-md-6 pt-md-3">
                    <div className="form-check">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        id="reqApprovalCheck"
                        checked={requireApproval}
                        disabled={accountType === 'admin'}
                        onChange={(e) => setRequireApproval(e.target.checked)}
                      />
                      <label className="form-check-label fs-12 fw-medium" htmlFor="reqApprovalCheck">
                        Require Admin Approval on Submissions
                      </label>
                    </div>
                  </div>
                </div>

                {accountType !== 'admin' && (
                  <div>
                    <h6 className="fw-bold text-dark fs-13 mb-3">Granular Sub-Module Permissions</h6>
                    <div className="row g-3">
                      {RBAC_MODULE_GROUPS.map((grp) => {
                        const allChecked = grp.items.every((it) => permissions.includes(it.id));
                        return (
                          <div key={grp.id} className="col-md-6">
                            <div className="p-3 bg-light rounded-3 border h-100">
                              <div className="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom">
                                <span className="fw-bold fs-12 text-dark">{grp.label}</span>
                                <label className="d-flex align-items-center gap-1 fs-11 text-primary fw-semibold" style={{ cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={allChecked}
                                    onChange={(e) => toggleGroupAll(grp.items, e.target.checked)}
                                  />
                                  Select All
                                </label>
                              </div>
                              <div className="d-flex flex-column gap-1">
                                {grp.items.map((it) => (
                                  <label key={it.id} className="d-flex align-items-center gap-2 fs-12 text-dark" style={{ cursor: 'pointer' }}>
                                    <input
                                      type="checkbox"
                                      checked={permissions.includes(it.id)}
                                      onChange={() => togglePerm(it.id)}
                                    />
                                    <span>{it.label}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer border-top">
                <button type="button" className="btn btn-light btn-sm" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm px-4 fw-semibold">
                  {editingUser ? 'Update User' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
