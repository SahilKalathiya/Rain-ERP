import React, { useState, useEffect } from 'react';
import { navigationMenu } from './menuConfig';
import { isUserAdmin, isRouteAllowedForUser, getApprovalsQueue } from '../../data/rbacData';

/**
 * Sidebar Navigation Component - Matches Authentic Preclinic / Rain Drop ERP Theme
 */
export default function Sidebar({ currentRoute = '/orders', onNavigate, currentUser = null, onLogout }) {
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(
    () => getApprovalsQueue().filter((a) => a.status === 'Pending Approval').length
  );

  useEffect(() => {
    const syncApprovals = () => {
      setPendingApprovalsCount(getApprovalsQueue().filter((a) => a.status === 'Pending Approval').length);
    };
    window.addEventListener('erp_rbac_updated', syncApprovals);
    window.addEventListener('storage', syncApprovals);
    return () => {
      window.removeEventListener('erp_rbac_updated', syncApprovals);
      window.removeEventListener('storage', syncApprovals);
    };
  }, []);

  const userIsAdmin = isUserAdmin(currentUser);
  // Submenus state: load from localStorage if previously toggled, otherwise closed by default
  const [openMenus, setOpenMenus] = useState(() => {
    try {
      const saved = localStorage.getItem('erp_sidebar_open_menus');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {
      'Processing (Dye/Print)': false,
      'Procurement': false,
      'Masters': false
    };
  });

  const toggleSubmenu = (label) => {
    setOpenMenus((prev) => {
      const next = {
        ...prev,
        [label]: !prev[label]
      };
      try {
        localStorage.setItem('erp_sidebar_open_menus', JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  };

  return (
    <aside
      className="sidebar bg-white border-end d-flex flex-column"
      style={{
        width: '260px',
        minWidth: '260px',
        height: '100vh',
        position: 'sticky',
        top: 0,
        zIndex: 1020,
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {/* Brand Header */}
      <div
        className="p-3 border-bottom d-flex align-items-center justify-content-between flex-shrink-0"
        style={{ height: '70px' }}
      >
        <div className="d-flex align-items-center gap-2">
          <div
            className="rounded-3 text-white d-flex align-items-center justify-content-center fw-bold fs-16 shadow-sm"
            style={{
              width: '38px',
              height: '38px',
              background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)'
            }}
          >
            RD
          </div>
          <div>
            <div className="fw-bold fs-15 line-height-1" style={{ color: '#0f172a' }}>
              Rain Drop ERP
            </div>
            <div className="text-muted fs-11 mt-1">Garment Manufacturing</div>
          </div>
        </div>
      </div>

      {/* Nav Menu Items */}
      <div
        className="flex-grow-1 p-3"
        style={{
          overflowY: 'auto',
          flex: '1 1 auto',
          display: 'block'
        }}
      >
        {navigationMenu.map((section, sIdx) => (
          <div key={sIdx} className="mb-3">
            <div
              className="text-uppercase fw-bold fs-10 px-2 mb-2 tracking-wider"
              style={{ color: '#94a3b8', letterSpacing: '0.8px' }}
            >
              {section.title}
            </div>

            <ul className="list-unstyled mb-0 d-flex flex-column gap-1">
              {section.items.map((item, idx) => {
                const hasSub = item.submenu && item.submenu.length > 0;
                const visibleSubmenu = hasSub
                  ? item.submenu.filter((sub) => isRouteAllowedForUser(currentUser, sub.link))
                  : [];
                if (hasSub && visibleSubmenu.length === 0) return null;
                if (!hasSub && !isRouteAllowedForUser(currentUser, item.link)) return null;

                const isOpen = !!openMenus[item.label];
                const isActive =
                  item.link === currentRoute ||
                  (item.link === '/orders' && currentRoute.startsWith('/orders')) ||
                  (item.link === '/activity-log' && currentRoute.startsWith('/activity-log')) ||
                  (item.link === '/dashboard' && (currentRoute === '/dashboard' || currentRoute === '/'));

                return (
                  <li key={idx}>
                    {hasSub ? (
                      <div>
                        <button
                          type="button"
                          className="btn w-100 text-start d-flex align-items-center justify-content-between px-3 py-2 rounded-3 fs-13 border-0 bg-transparent hover-bg-light transition-all"
                          onClick={() => toggleSubmenu(item.label)}
                          style={{
                            color: '#334155',
                            fontWeight: 600
                          }}
                        >
                          <div className="d-flex align-items-center gap-2">
                            <i className={`${item.icon} fs-16`} style={{ color: '#6366f1' }}></i>
                            <span>{item.label}</span>
                          </div>
                          <i
                            className={`ti ti-chevron-${
                              isOpen ? 'down' : 'right'
                            } fs-12 text-secondary transition-all`}
                          ></i>
                        </button>

                        {isOpen && (
                          <ul className="list-unstyled ms-3 ps-2 border-start mt-1 d-flex flex-column gap-1">
                            {visibleSubmenu.map((sub, subIdx) => {
                              const isSubActive =
                                sub.link === currentRoute ||
                                (sub.link === '/orders' && currentRoute.startsWith('/orders')) ||
                                (sub.link === '/customers' && currentRoute.startsWith('/customers')) ||
                                (sub.link === '/articles' && currentRoute.startsWith('/articles')) ||
                                (sub.link === '/colors' && currentRoute.startsWith('/colors')) ||
                                (sub.link === '/sizes' && currentRoute.startsWith('/sizes')) ||
                                (sub.link === '/accessories' && currentRoute.startsWith('/accessories')) ||
                                (sub.link === '/procurement-pos' && currentRoute.startsWith('/procurement-pos')) ||
                                (sub.link === '/goods-inward' && currentRoute.startsWith('/goods-inward')) ||
                                (sub.link === '/quality-batches' && currentRoute.startsWith('/quality-batches')) ||
                                (sub.link === '/rejected-stock' && currentRoute.startsWith('/rejected-stock')) ||
                                (sub.link === '/vendors' && currentRoute.startsWith('/vendors')) ||
                                (sub.link === '/fabrics' && currentRoute.startsWith('/fabrics')) ||
                                (sub.link === '/transporters' && currentRoute.startsWith('/transporters')) ||
                                (sub.link === '/thread-master' && currentRoute.startsWith('/thread-master')) ||
                                (sub.link === '/layer-men' && currentRoute.startsWith('/layer-men')) ||
                                (sub.link === '/process-po' && (currentRoute === '/process-po' || currentRoute.startsWith('/processing/pos') || currentRoute === '/process')) ||
                                (sub.link === '/process-challan' && currentRoute.startsWith('/process-challan')) ||
                                (sub.link === '/process-return' && (currentRoute.startsWith('/process-return') || currentRoute.includes('inward'))) ||
                                (sub.link === '/process-qc' && currentRoute.startsWith('/process-qc')) ||
                                (sub.link === '/process-tracking' && currentRoute.startsWith('/process-tracking'));

                              return (
                                <li key={subIdx}>
                                  <a
                                    href={sub.link}
                                    className={`sidebar-sub-link d-block px-3 py-2 fs-13 rounded-3 text-decoration-none transition-all ${
                                      isSubActive ? 'sidebar-sub-link-active' : ''
                                    }`}
                                    style={{
                                      background: isSubActive ? '#4f46e5' : 'transparent',
                                      color: isSubActive ? '#ffffff' : '#475569',
                                      fontWeight: isSubActive ? 600 : 500
                                    }}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      if (onNavigate) onNavigate(sub.link);
                                    }}
                                  >
                                    {sub.label}
                                  </a>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <a
                        href={item.link}
                        className={`sidebar-main-link d-flex align-items-center gap-2 px-3 py-2 rounded-3 text-decoration-none fs-13 transition-all ${
                          isActive ? 'sidebar-main-link-active' : ''
                        }`}
                        style={{
                          background: isActive ? '#4f46e5' : 'transparent',
                          color: isActive ? '#ffffff' : '#334155',
                          fontWeight: isActive ? 600 : 500
                        }}
                        onClick={(e) => {
                          e.preventDefault();
                          if (onNavigate) onNavigate(item.link);
                        }}
                      >
                        <i
                          className={`${item.icon} fs-16`}
                          style={{ color: isActive ? '#ffffff' : '#4f46e5' }}
                        ></i>
                        <span>{item.label}</span>
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {/* ADMINISTRATION SECTION (ADMIN ONLY) */}
        {userIsAdmin && (
          <div className="mb-3 pt-2 border-top">
            <div
              className="text-uppercase fw-bold fs-10 px-2 mb-2 tracking-wider"
              style={{ color: '#94a3b8', letterSpacing: '0.8px' }}
            >
              ADMINISTRATION
            </div>
            <ul className="list-unstyled mb-0 d-flex flex-column gap-1">
              <li>
                <a
                  href="/admin-approvals"
                  className="sidebar-main-link d-flex align-items-center justify-content-between px-3 py-2 rounded-3 text-decoration-none fs-13 transition-all"
                  style={{
                    background: currentRoute === '/admin-approvals' ? '#4f46e5' : 'transparent',
                    color: currentRoute === '/admin-approvals' ? '#ffffff' : '#334155',
                    fontWeight: currentRoute === '/admin-approvals' ? 600 : 500
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    if (onNavigate) onNavigate('/admin-approvals');
                  }}
                >
                  <span className="d-flex align-items-center gap-2">
                    <i
                      className="ti ti-shield-check fs-16"
                      style={{ color: currentRoute === '/admin-approvals' ? '#ffffff' : '#4f46e5' }}
                    ></i>
                    <span>Admin Approvals</span>
                  </span>
                  {pendingApprovalsCount > 0 && (
                    <span
                      className={`badge rounded-pill ${
                        currentRoute === '/admin-approvals' ? 'bg-white text-primary' : 'bg-danger text-white'
                      }`}
                    >
                      {pendingApprovalsCount}
                    </span>
                  )}
                </a>
              </li>
              <li>
                <a
                  href="/admin-users"
                  className="sidebar-main-link d-flex align-items-center gap-2 px-3 py-2 rounded-3 text-decoration-none fs-13 transition-all"
                  style={{
                    background: currentRoute === '/admin-users' ? '#4f46e5' : 'transparent',
                    color: currentRoute === '/admin-users' ? '#ffffff' : '#334155',
                    fontWeight: currentRoute === '/admin-users' ? 600 : 500
                  }}
                  onClick={(e) => {
                    e.preventDefault();
                    if (onNavigate) onNavigate('/admin-users');
                  }}
                >
                  <i
                    className="ti ti-lock-access fs-16"
                    style={{ color: currentRoute === '/admin-users' ? '#ffffff' : '#4f46e5' }}
                  ></i>
                  <span>Users & Access Control</span>
                </a>
              </li>
            </ul>
          </div>
        )}
      </div>

      {/* User Footer - Anchored at the bottom */}
      <div
        className="p-3 border-top d-flex align-items-center justify-content-between mt-auto flex-shrink-0"
        style={{ background: '#f8fafc' }}
      >
        <div className="d-flex align-items-center gap-2 min-w-0">
          <div
            className="rounded-circle text-white d-flex align-items-center justify-content-center fw-bold fs-12 flex-shrink-0"
            style={{ width: '34px', height: '34px', background: '#2e37a4' }}
          >
            {(currentUser?.name || 'RD')
              .split(' ')
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="fw-semibold text-dark fs-12 text-truncate">{currentUser?.name || 'Raindrop Admin'}</div>
            <div className="text-muted fs-11 text-truncate">{currentUser?.role || 'Sales & Procurement'}</div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-light text-danger p-1 rounded-2 flex-shrink-0"
          title="Logout"
          onClick={() => onLogout && onLogout()}
        >
          <i className="ti ti-power fs-15"></i>
        </button>
      </div>
    </aside>
  );
}
