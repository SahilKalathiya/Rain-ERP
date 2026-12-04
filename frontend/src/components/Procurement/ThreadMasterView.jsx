import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import VendorMasterView from './VendorMasterView';
import { getVendorTypes } from '../../utils/vendorUtils';

// ============================================================
// ThreadMasterView — 3 Sections:
//   1. Thread Quality Master
//   2. Thread Box Size Master (Auto-calc: reels × reel length)
//   3. Thread Brand Master (Brand + Vendors + Rates per box size)
// ============================================================

const LS_QUALITIES = 'raindrop_thread_qualities_v1';
const LS_BOX_SIZES = 'raindrop_thread_box_sizes_v1';
const LS_BRANDS = 'raindrop_thread_brands_v1';

// ---- Default seed data ----
const DEFAULT_QUALITIES = [
  { id: 'TQ-001', name: '2 Ply Poly' },
  { id: 'TQ-002', name: '3 Ply Poly' },
  { id: 'TQ-003', name: '2 Ply Pure Cotton' },
  { id: 'TQ-004', name: '3 Ply Pure Cotton' },
  { id: 'TQ-005', name: 'Embroidery Viscose' },
  { id: 'TQ-006', name: 'Embroidery Poly' },
];

const DEFAULT_BOX_SIZES = [
  { id: 'TBS-001', sizeName: '1', type: 'Box', noOfReels: 15, reelLengthMts: 400, totalThread: 6000 },
  { id: 'TBS-002', sizeName: '2', type: 'Cone', noOfReels: 1, reelLengthMts: 5000, totalThread: 5000 },
  { id: 'TBS-003', sizeName: '3', type: 'Cone', noOfReels: 1, reelLengthMts: 15, totalThread: 15 },
  { id: 'TBS-004', sizeName: '4', type: 'Box', noOfReels: 10, reelLengthMts: 800, totalThread: 8000 },
];

const DEFAULT_BRANDS = [
  {
    id: 'TB-001',
    brandName: 'Sapphire',
    vendors: ['Sapphire Threads Pvt Ltd'],
    rates: [
      { boxSizeId: 'TBS-001', totalMts: 6000, rate: '' },
      { boxSizeId: 'TBS-004', totalMts: 8000, rate: '' },
      { boxSizeId: 'TBS-002', totalMts: 5000, rate: '' },
    ]
  }
];

// Helper to format box/cone size formula for thread rates (e.g. "Box-10*800 = 8,000 mts")
export function formatBoxSizeLabel(bs) {
  if (!bs) return { icon: '📦', sizeName: '', calcBreakdown: '', fullLabel: '' };
  const icon = bs.type === 'Box' ? '📦' : '🧵';
  const typeLabel = bs.type === 'Box' ? 'Box' : 'Cone';
  const reels = Number(bs.noOfReels) || 1;
  const length = Number(bs.reelLengthMts) || 0;
  const total = Number(bs.totalThread || (reels * length)).toLocaleString();

  // "Box-10*800 = 8,000 mts" or "Cone-1*5000 = 5,000 mts"
  const calcBreakdown = `${typeLabel}-${reels}*${length.toLocaleString()} = ${total} mts`;

  return {
    icon,
    sizeName: bs.sizeName,
    typeLabel,
    reels,
    length,
    total,
    calcBreakdown,
    fullLabel: `${icon} ${bs.sizeName} — ${calcBreakdown}`
  };
}

export const autoCapitalizeWords = (text) => {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (char) => char.toUpperCase())
    .replace(/(\d+)\s*L\b/gi, '$1L')
    .replace(/(\d+(?:\.\d+)?)\s*MM\b/gi, '$1 MM')
    .replace(/(\d+(?:\.\d+)?)\s*CM\b/gi, '$1 CM');
};

// ---- Helpers ----
function loadLS(key, def) {
  try {
    const s = localStorage.getItem(key);
    if (s) return JSON.parse(s);
  } catch (e) { }
  return def;
}
function saveLS(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { }
}
function genId(prefix, list) {
  const max = list.reduce((m, item) => {
    const n = parseInt((item.id || '').replace(prefix + '-', '')) || 0;
    return n > m ? n : m;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}
function calcTotal(noOfReels, reelLength) {
  const n = Number(noOfReels) || 0;
  const l = Number(reelLength) || 0;
  return n * l;
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function ThreadMasterView({ vendors: propVendors, onSaveVendor } = {}) {

  // --- State: Active Sub-tab ('qualities' | 'box_sizes' | 'brands') ---
  const [activeTab, setActiveTab] = useState('qualities');

  // --- State: Thread Quality ---
  const [qualities, setQualities] = useState(() => loadLS(LS_QUALITIES, DEFAULT_QUALITIES));
  const [qualityInput, setQualityInput] = useState('');
  const [editingQualityId, setEditingQualityId] = useState(null);
  const [editingQualityName, setEditingQualityName] = useState('');

  // --- State: Thread Box Sizes ---
  const [boxSizes, setBoxSizes] = useState(() =>
    loadLS(LS_BOX_SIZES, DEFAULT_BOX_SIZES).map((bs) => ({
      ...bs,
      sizeName: String(bs.sizeName || '').replace(/^size\s+/i, '').trim()
    }))
  );
  const [bsForm, setBsForm] = useState({ sizeName: null, type: 'Box', noOfReels: '', reelLengthMts: '' });
  const [editingBsId, setEditingBsId] = useState(null);

  // --- State: Thread Brands ---
  const [brands, setBrands] = useState(() => loadLS(LS_BRANDS, DEFAULT_BRANDS));
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);
  const [brandForm, setBrandForm] = useState({
    brandName: '',
    vendors: [''],
    rates: []
  });
  const [brandFormErr, setBrandFormErr] = useState({});
  const [customVendorRows, setCustomVendorRows] = useState({});
  const [showInlineVendorModal, setShowInlineVendorModal] = useState(false);

  // Master Vendors State (loaded strictly from Vendor Master / localStorage / API)
  const [masterVendors, setMasterVendors] = useState(() => {
    try {
      const s = localStorage.getItem('raindrop_vendors_v1');
      if (s) {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) { }
    return [];
  });

  // Keep masterVendors synchronized with Vendor Master in real-time
  useEffect(() => {
    const handleVendorsSync = () => {
      try {
        const s = localStorage.getItem('raindrop_vendors_v1');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) {
            setMasterVendors(parsed);
          }
        }
      } catch (e) { }
    };

    window.addEventListener('storage', handleVendorsSync);
    window.addEventListener('raindrop_vendors_updated', handleVendorsSync);

    async function loadApiVendors() {
      try {
        if (api && api.getVendors) {
          const res = await api.getVendors();
          if (res && res.success && Array.isArray(res.data) && res.data.length > 0) {
            setMasterVendors(res.data);
          }
        }
      } catch (err) { }
    }
    loadApiVendors();

    return () => {
      window.removeEventListener('storage', handleVendorsSync);
      window.removeEventListener('raindrop_vendors_updated', handleVendorsSync);
    };
  }, []);

  // ===================== QUALITY HANDLERS =====================
  const handleAddQuality = () => {
    const name = autoCapitalizeWords(qualityInput.trim());
    if (!name) return;
    const newQ = { id: genId('TQ', qualities), name };
    const updated = [...qualities, newQ];
    setQualities(updated);
    saveLS(LS_QUALITIES, updated);
    setQualityInput('');
  };

  const handleDeleteQuality = (id) => {
    if (!window.confirm('Delete this thread quality?')) return;
    const updated = qualities.filter(q => q.id !== id);
    setQualities(updated);
    saveLS(LS_QUALITIES, updated);
  };

  const handleSaveQualityEdit = (id) => {
    const name = autoCapitalizeWords(editingQualityName.trim());
    if (!name) return;
    const updated = qualities.map(q => q.id === id ? { ...q, name } : q);
    setQualities(updated);
    saveLS(LS_QUALITIES, updated);
    setEditingQualityId(null);
    setEditingQualityName('');
  };

  // ===================== BOX SIZE HANDLERS =====================
  const handleBsChange = (field, value) => {
    const val = field === 'sizeName' ? String(value || '').replace(/[^0-9]/g, '') : value;
    setBsForm(prev => {
      const next = { ...prev, [field]: val };
      next.totalThread = calcTotal(
        field === 'noOfReels' ? val : next.noOfReels,
        field === 'reelLengthMts' ? val : next.reelLengthMts
      );
      return next;
    });
  };

  const getNextBoxSizeNumber = (list = boxSizes) => {
    const nums = (list || [])
      .map((b) => parseInt(String(b.sizeName || '').replace(/[^0-9]/g, ''), 10))
      .filter((n) => !isNaN(n));
    return String((nums.length > 0 ? Math.max(...nums) : 0) + 1);
  };

  const handleAddBoxSize = () => {
    const { sizeName, type, noOfReels, reelLengthMts } = bsForm;
    const rawSize = (sizeName === null || sizeName === undefined || String(sizeName).trim() === '')
      ? getNextBoxSizeNumber(boxSizes)
      : sizeName;
    const cleanSize = String(rawSize || '').replace(/[^0-9]/g, '').trim();
    if (!cleanSize || !type || !noOfReels || !reelLengthMts) {
      alert('Please fill all fields for Box Size.');
      return;
    }
    const totalThread = calcTotal(noOfReels, reelLengthMts);
    const newBs = { id: genId('TBS', boxSizes), sizeName: cleanSize, type, noOfReels: Number(noOfReels), reelLengthMts: Number(reelLengthMts), totalThread };
    const updated = [...boxSizes, newBs];
    setBoxSizes(updated);
    saveLS(LS_BOX_SIZES, updated);
    setBsForm({ sizeName: null, type: 'Box', noOfReels: '', reelLengthMts: '' });
    setEditingBsId(null);
  };

  const handleEditBs = (bs) => {
    setEditingBsId(bs.id);
    setBsForm({ sizeName: String(bs.sizeName || '').replace(/[^0-9]/g, ''), type: bs.type, noOfReels: bs.noOfReels, reelLengthMts: bs.reelLengthMts, totalThread: bs.totalThread });
  };

  const handleSaveBsEdit = () => {
    const { sizeName, type, noOfReels, reelLengthMts } = bsForm;
    const cleanSize = String(sizeName || '').replace(/[^0-9]/g, '').trim();
    if (!cleanSize || !type || !noOfReels || !reelLengthMts) {
      alert('Please fill all fields for Box Size.');
      return;
    }
    const totalThread = calcTotal(noOfReels, reelLengthMts);
    const updated = boxSizes.map(bs => bs.id === editingBsId
      ? { ...bs, sizeName: cleanSize, type, noOfReels: Number(noOfReels), reelLengthMts: Number(reelLengthMts), totalThread }
      : bs
    );
    setBoxSizes(updated);
    saveLS(LS_BOX_SIZES, updated);
    setEditingBsId(null);
    setBsForm({ sizeName: '', type: 'Box', noOfReels: '', reelLengthMts: '' });
  };

  const handleDeleteBs = (id) => {
    if (!window.confirm('Delete this box size?')) return;
    const updated = boxSizes.filter(bs => bs.id !== id);
    setBoxSizes(updated);
    saveLS(LS_BOX_SIZES, updated);
  };

  // ===================== BRAND MODAL HELPERS =====================
  const getVendorSlots = (vendorsList = []) => {
    const seen = new Set();
    const clean = [];
    (vendorsList || []).forEach((v) => {
      const name = String(v || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        clean.push(name);
      }
    });
    return clean.length > 0 ? clean : [''];
  };

  const buildBrandRatesGrid = (existingRates = [], vendorsList = ['']) => {
    const qList = qualities.length > 0 ? qualities : [{ id: '', name: 'Standard' }];
    const vendorSlots = getVendorSlots(vendorsList);
    const grid = [];
    vendorSlots.forEach((vName, vIdx) => {
      qList.forEach((q, qIdx) => {
        boxSizes.forEach((bs) => {
          const match = existingRates.find(
            (r) =>
              (r.vendorName || '') === vName &&
              (r.qualityId ? r.qualityId === q.id : qIdx === 0) &&
              r.boxSizeId === bs.id
          ) || (vIdx === 0
            ? existingRates.find(
                (r) =>
                  !r.vendorName &&
                  (r.qualityId ? r.qualityId === q.id : qIdx === 0) &&
                  r.boxSizeId === bs.id
              )
            : null);
          grid.push({
            vendorName: vName,
            qualityId: q.id,
            qualityName: q.name,
            boxSizeId: bs.id,
            totalMts: bs.totalThread,
            rate: match ? match.rate : ''
          });
        });
      });
    });
    return grid;
  };

  const openNewBrand = () => {
    setEditingBrand(null);
    setCustomVendorRows({});
    setBrandForm({
      brandName: '',
      vendors: [''],
      rates: buildBrandRatesGrid([], [''])
    });
    setBrandFormErr({});
    setShowBrandModal(true);
  };

  const openEditBrand = (brand) => {
    setEditingBrand(brand);
    setCustomVendorRows({});
    const initialVendors = brand.vendors && brand.vendors.length > 0 ? [...brand.vendors] : [''];
    setBrandForm({
      brandName: brand.brandName,
      vendors: initialVendors,
      rates: buildBrandRatesGrid(brand.rates || [], initialVendors)
    });
    setBrandFormErr({});
    setShowBrandModal(true);
  };

  const handleBrandVendorChange = (idx, val) => {
    setBrandForm(prev => {
      const oldName = String(prev.vendors[idx] || '').trim();
      const newName = autoCapitalizeWords(val);
      const cleanNewName = String(newName || '').trim();
      const vendors = [...prev.vendors];
      vendors[idx] = newName;
      const migratedRates = (prev.rates || []).map(r =>
        (r.vendorName || '') === oldName && cleanNewName
          ? { ...r, vendorName: cleanNewName }
          : r
      );
      return {
        ...prev,
        vendors,
        rates: buildBrandRatesGrid(migratedRates, vendors)
      };
    });
  };

  const handleAddVendorField = () => {
    setBrandForm(prev => {
      const vendors = [...prev.vendors, ''];
      return {
        ...prev,
        vendors,
        rates: buildBrandRatesGrid(prev.rates || [], vendors)
      };
    });
  };

  const handleNewVendorCreatedFromMaster = (newVendor) => {
    if (!newVendor) return;
    const vName = newVendor.name || newVendor.vendorName || newVendor.companyName || '';

    setMasterVendors(prev => {
      const exists = prev.some(item => item.id === newVendor.id);
      const next = exists
        ? prev.map(item => (item.id === newVendor.id ? newVendor : item))
        : [newVendor, ...prev];
      try {
        localStorage.setItem('raindrop_vendors_v1', JSON.stringify(next));
        window.dispatchEvent(new Event('raindrop_vendors_updated'));
      } catch (e) { }
      return next;
    });

    if (onSaveVendor) {
      onSaveVendor(newVendor);
    } else if (api && api.saveVendor) {
      api.saveVendor(newVendor).catch(e => console.warn('Vendor save sync error:', e));
    }

    if (vName) {
      setBrandForm(prev => {
        const curVendors = Array.isArray(prev.vendors) ? [...prev.vendors] : [''];
        const emptyIdx = curVendors.findIndex(v => !String(v || '').trim());
        let nextVendors;
        if (emptyIdx >= 0) {
          curVendors[emptyIdx] = vName;
          nextVendors = curVendors;
        } else if (!curVendors.includes(vName)) {
          nextVendors = [...curVendors, vName];
        } else {
          nextVendors = curVendors;
        }
        return {
          ...prev,
          vendors: nextVendors,
          rates: buildBrandRatesGrid(prev.rates || [], nextVendors)
        };
      });
    }

    setShowInlineVendorModal(false);
  };

  const handleRemoveVendorField = (idx) => {
    setBrandForm(prev => {
      const filtered = prev.vendors.filter((_, i) => i !== idx);
      const vendors = filtered.length > 0 ? filtered : [''];
      return {
        ...prev,
        vendors,
        rates: buildBrandRatesGrid(prev.rates || [], vendors)
      };
    });
  };

  const handleBrandRateChange = (vendorName, qualityId, boxSizeId, val) => {
    setBrandForm(prev => ({
      ...prev,
      rates: prev.rates.map(r =>
        (r.vendorName || '') === (vendorName || '') &&
        (r.qualityId || '') === (qualityId || '') &&
        r.boxSizeId === boxSizeId
          ? { ...r, rate: val }
          : r
      )
    }));
  };

  const handleSaveBrand = () => {
    const errs = {};
    if (!brandForm.brandName.trim()) errs.brandName = 'Brand name is required';
    if (Object.keys(errs).length > 0) { setBrandFormErr(errs); return; }

    const cleanVendors = brandForm.vendors.map(v => autoCapitalizeWords(v.trim())).filter(Boolean);
    const saved = {
      id: editingBrand ? editingBrand.id : genId('TB', brands),
      brandName: autoCapitalizeWords(brandForm.brandName.trim()),
      vendors: cleanVendors,
      rates: brandForm.rates
    };

    let updated;
    if (editingBrand) {
      updated = brands.map(b => b.id === editingBrand.id ? saved : b);
    } else {
      updated = [saved, ...brands];
    }
    setBrands(updated);
    saveLS(LS_BRANDS, updated);
    setShowBrandModal(false);
  };

  const handleDeleteBrand = (id) => {
    if (!window.confirm('Delete this thread brand?')) return;
    const updated = brands.filter(b => b.id !== id);
    setBrands(updated);
    saveLS(LS_BRANDS, updated);
  };

  // ===================== RENDER =====================
  return (
    <div className="container-fluid p-0">

      {/* PAGE HEADER */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <nav aria-label="breadcrumb">
            <ol className="breadcrumb mb-1 text-muted fs-12">
              <li className="breadcrumb-item">Masters</li>
              <li className="breadcrumb-item active text-primary fw-medium">Thread Master</li>
            </ol>
          </nav>
          <h2 className="fw-bold text-dark mb-1 fs-24">Thread Master</h2>
          <p className="text-secondary mb-0 fs-13">Manage Thread Qualities, Box Sizes, and Brand Rates</p>
        </div>
      </div>

      {/* SUBTABS NAVIGATION (Exact styling matching Order Masters / Image 2) */}
      <div
        className="d-flex align-items-center mb-4"
        style={{
          gap: '4px',
          borderBottom: '1px solid #DED3C6',
          flexWrap: 'wrap',
        }}
      >
        {[
          { id: 'qualities', label: 'Thread Qualities' },
          { id: 'box_sizes', label: 'Sizes (Series)' },
          { id: 'brands', label: 'Brands & Rates' },
        ].map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                background: 'none',
                border: 'none',
                padding: '9px 18px',
                fontSize: '14.5px',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#263A54' : '#5B6B84',
                borderBottom: isActive ? '2px solid #8E6A2F' : '2px solid transparent',
                marginBottom: '-1px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                outline: 'none',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ===================================================
          TAB 1: THREAD QUALITY MASTER
      =================================================== */}
      {activeTab === 'qualities' && (
        <div className="row">
          <div className="col-12 col-lg-8 col-xl-6">
            <div className="card border-0 shadow-sm rounded-4 bg-white">
              <div className="card-header bg-transparent border-bottom d-flex align-items-center justify-content-between py-3 px-4">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge bg-primary-subtle text-primary p-2 rounded-3">
                    <i className="ti ti-list fs-15"></i>
                  </span>
                  <div>
                    <h6 className="fw-bold text-dark mb-0 fs-15">Thread Quality Master</h6>
                    <div className="text-muted fs-11">Manually add list of qualities</div>
                  </div>
                </div>
                <span className="badge bg-light text-secondary border px-2 py-1 fs-12">
                  {qualities.length} entries
                </span>
              </div>

              <div className="card-body px-4 py-3">
                {/* Add new quality */}
                <div className="d-flex gap-2 mb-3">
                  <input
                    type="text"
                    className="form-control form-control-sm fs-13"
                    placeholder="e.g. 2 Ply Poly, Embroidery Viscose..."
                    value={qualityInput}
                    onChange={e => setQualityInput(autoCapitalizeWords(e.target.value))}
                    onKeyDown={e => { if (e.key === 'Enter') handleAddQuality(); }}
                    style={{ borderColor: '#cbd5e1' }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm px-3 fw-semibold fs-13 rounded-3 flex-shrink-0 d-flex align-items-center gap-1"
                    style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
                    onClick={handleAddQuality}
                    title="Add Quality"
                  >
                    <i className="ti ti-plus fs-14"></i>
                    <span>Add</span>
                  </button>
                </div>

                {/* List */}
                <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
                  {qualities.length === 0 ? (
                    <div className="text-center text-muted py-5 fs-13">
                      <i className="ti ti-list-check fs-28 d-block mb-2 text-muted opacity-50"></i>
                      No thread qualities added yet.
                    </div>
                  ) : (
                    <ul className="list-unstyled mb-0">
                      {qualities.map((q, idx) => (
                        <li
                          key={q.id}
                          className="d-flex align-items-center justify-content-between py-2.5 border-bottom"
                          style={{ borderColor: '#f1f5f9' }}
                        >
                          {editingQualityId === q.id ? (
                            <div className="d-flex gap-2 flex-grow-1 me-2">
                              <input
                                type="text"
                                className="form-control form-control-sm fs-13"
                                value={editingQualityName}
                                onChange={e => setEditingQualityName(autoCapitalizeWords(e.target.value))}
                                onKeyDown={e => { if (e.key === 'Enter') handleSaveQualityEdit(q.id); if (e.key === 'Escape') { setEditingQualityId(null); } }}
                                autoFocus
                                style={{ borderColor: '#6366f1' }}
                              />
                              <button className="btn btn-sm btn-success rounded-2 px-2" onClick={() => handleSaveQualityEdit(q.id)} title="Save">
                                <i className="ti ti-check fs-13"></i>
                              </button>
                              <button className="btn btn-sm btn-light rounded-2 px-2" onClick={() => setEditingQualityId(null)} title="Cancel">
                                <i className="ti ti-x fs-13"></i>
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="d-flex align-items-center gap-2">
                                <span className="badge bg-secondary-subtle text-secondary border fs-11 fw-normal px-2 py-1">{idx + 1}</span>
                                <span className="text-dark fs-13 fw-semibold">{q.name}</span>
                              </div>
                              <div className="d-flex gap-1">
                                <button
                                  type="button"
                                  className="btn btn-sm btn-light text-primary p-1.5 rounded-2"
                                  title="Edit"
                                  onClick={() => { setEditingQualityId(q.id); setEditingQualityName(q.name); }}
                                >
                                  <i className="ti ti-edit fs-14"></i>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-light text-danger p-1.5 rounded-2"
                                  title="Delete"
                                  onClick={() => handleDeleteQuality(q.id)}
                                >
                                  <i className="ti ti-trash fs-14"></i>
                                </button>
                              </div>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          TAB 2: THREAD BOX SIZE MASTER (Sizes (Series))
      =================================================== */}
      {activeTab === 'box_sizes' && (
        <div className="row">
          <div className="col-12">
            <div className="card border-0 shadow-sm rounded-4 bg-white">
              <div className="card-header bg-transparent border-bottom d-flex align-items-center justify-content-between py-3 px-4">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge bg-success-subtle text-success p-2 rounded-3">
                    <i className="ti ti-box fs-15"></i>
                  </span>
                  <div>
                    <h6 className="fw-bold text-dark mb-0 fs-15">Thread Box Size Master</h6>
                    <div className="text-muted fs-11">Total = No. of Reels × Reel Length (auto-calculated)</div>
                  </div>
                </div>
                <span className="badge bg-light text-secondary border px-2 py-1 fs-12">
                  {boxSizes.length} sizes
                </span>
              </div>

              <div className="card-body px-4 py-3">
                <div className="table-responsive">
                  <table className="table table-bordered align-middle mb-0 fs-13" style={{ border: '1px solid #dee2e6', borderCollapse: 'collapse' }}>
                    <thead style={{ background: '#f8fafc', borderBottom: '2px solid #dee2e6' }}>
                      <tr style={{ color: '#475569', fontSize: '11.5px', fontWeight: 600 }}>
                        <th style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>SIZE NAME</th>
                        <th style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>BOX / CONE</th>
                        <th className="text-center" style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>NO. OF REELS</th>
                        <th className="text-center" style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>REEL LENGTH (MTS)</th>
                        <th className="text-center" style={{ padding: '8px 10px', border: '1px solid #dee2e6', background: '#f0fdf4' }}>TOTAL THREAD (MTS) ⚡</th>
                        <th style={{ width: '80px', padding: '8px 6px', border: '1px solid #dee2e6' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {boxSizes.map(bs => (
                        <tr key={bs.id} style={{ borderBottom: '1px solid #dee2e6' }}>
                          {editingBsId === bs.id ? (
                            <>
                              <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  className="form-control form-control-sm fs-12"
                                  placeholder="e.g. 5"
                                  value={bsForm.sizeName}
                                  onChange={e => handleBsChange('sizeName', e.target.value)}
                                  style={{ borderColor: '#6366f1', height: '30px' }}
                                />
                              </td>
                              <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                                <select
                                  className="form-select form-select-sm fs-12"
                                  value={bsForm.type}
                                  onChange={e => handleBsChange('type', e.target.value)}
                                  style={{ borderColor: '#6366f1', height: '30px', minHeight: '30px', paddingTop: '2px', paddingBottom: '2px', lineHeight: '1.3', minWidth: '82px' }}
                                >
                                  <option value="Box">Box</option>
                                  <option value="Cone">Cone</option>
                                </select>
                              </td>
                              <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                                <input
                                  type="number"
                                  className="form-control form-control-sm fs-12 text-center no-spinner"
                                  value={bsForm.noOfReels}
                                  onChange={e => handleBsChange('noOfReels', e.target.value)}
                                  style={{ borderColor: '#6366f1', height: '30px' }}
                                />
                              </td>
                              <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                                <input
                                  type="number"
                                  className="form-control form-control-sm fs-12 text-center no-spinner"
                                  value={bsForm.reelLengthMts}
                                  onChange={e => handleBsChange('reelLengthMts', e.target.value)}
                                  style={{ borderColor: '#6366f1', height: '30px' }}
                                />
                              </td>
                              <td className="text-center" style={{ padding: '6px 8px', border: '1px solid #dee2e6', background: '#f0fdf4' }}>
                                <span className="fw-bold text-success fs-13">
                                  {(Number(bsForm.noOfReels) || 0) * (Number(bsForm.reelLengthMts) || 0)} mts
                                </span>
                              </td>
                              <td style={{ padding: '6px 4px', border: '1px solid #dee2e6' }}>
                                <div className="d-flex gap-1 justify-content-center">
                                  <button className="btn btn-sm btn-success p-1 rounded-2" onClick={handleSaveBsEdit} title="Save">
                                    <i className="ti ti-check fs-12"></i>
                                  </button>
                                  <button className="btn btn-sm btn-light p-1 rounded-2" onClick={() => { setEditingBsId(null); setBsForm({ sizeName: '', type: 'Box', noOfReels: '', reelLengthMts: '' }); }} title="Cancel">
                                    <i className="ti ti-x fs-12"></i>
                                  </button>
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>
                                <span className="fw-semibold text-dark fs-13">{bs.sizeName}</span>
                              </td>
                              <td style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>
                                <span className={`badge fs-11 fw-medium px-2 py-1 ${bs.type === 'Box' ? 'bg-primary-subtle text-primary border border-primary border-opacity-25' : 'bg-warning-subtle text-warning border border-warning border-opacity-25'}`}>
                                  {bs.type}
                                </span>
                              </td>
                              <td className="text-center fw-medium text-dark fs-13" style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>
                                {bs.noOfReels}
                              </td>
                              <td className="text-center text-dark fs-13" style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>
                                {Number(bs.reelLengthMts).toLocaleString()} mts
                              </td>
                              <td className="text-center" style={{ padding: '8px 10px', border: '1px solid #dee2e6', background: '#f0fdf4' }}>
                                <span className="fw-bold text-success fs-13">{Number(bs.totalThread).toLocaleString()} mts</span>
                              </td>
                              <td style={{ padding: '6px 4px', border: '1px solid #dee2e6' }}>
                                <div className="d-flex gap-1 justify-content-center">
                                  <button className="btn btn-sm btn-light text-primary p-1 rounded-2" onClick={() => handleEditBs(bs)} title="Edit">
                                    <i className="ti ti-edit fs-13"></i>
                                  </button>
                                  <button className="btn btn-sm btn-light text-danger p-1 rounded-2" onClick={() => handleDeleteBs(bs.id)} title="Delete">
                                    <i className="ti ti-trash fs-13"></i>
                                  </button>
                                </div>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}

                      {/* Add New Row (inline) */}
                      {editingBsId === null && (
                        <tr style={{ background: '#fafbfc' }}>
                          <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              className="form-control form-control-sm fs-12 fw-semibold"
                              placeholder={`Auto: ${getNextBoxSizeNumber(boxSizes)}`}
                              value={bsForm.sizeName === null || bsForm.sizeName === undefined ? getNextBoxSizeNumber(boxSizes) : bsForm.sizeName}
                              onChange={e => handleBsChange('sizeName', e.target.value)}
                              style={{ borderColor: '#cbd5e1', height: '30px' }}
                            />
                          </td>
                          <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                            <select
                              className="form-select form-select-sm fs-12"
                              value={bsForm.type}
                              onChange={e => handleBsChange('type', e.target.value)}
                              style={{ borderColor: '#cbd5e1', height: '30px', minHeight: '30px', paddingTop: '2px', paddingBottom: '2px', lineHeight: '1.3', minWidth: '82px' }}
                            >
                              <option value="Box">Box</option>
                              <option value="Cone">Cone</option>
                            </select>
                          </td>
                          <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                            <input
                              type="number"
                              className="form-control form-control-sm fs-12 text-center no-spinner"
                              placeholder="15"
                              value={bsForm.noOfReels}
                              onChange={e => handleBsChange('noOfReels', e.target.value)}
                              style={{ borderColor: '#cbd5e1', height: '30px' }}
                            />
                          </td>
                          <td style={{ padding: '6px 8px', border: '1px solid #dee2e6' }}>
                            <input
                              type="number"
                              className="form-control form-control-sm fs-12 text-center no-spinner"
                              placeholder="400"
                              value={bsForm.reelLengthMts}
                              onChange={e => handleBsChange('reelLengthMts', e.target.value)}
                              style={{ borderColor: '#cbd5e1', height: '30px' }}
                            />
                          </td>
                          <td className="text-center" style={{ padding: '6px 8px', border: '1px solid #dee2e6', background: '#f0fdf4' }}>
                            {bsForm.noOfReels && bsForm.reelLengthMts ? (
                              <span className="fw-bold text-success fs-13">
                                {calcTotal(bsForm.noOfReels, bsForm.reelLengthMts).toLocaleString()} mts
                              </span>
                            ) : (
                              <span className="text-muted fs-12">—</span>
                            )}
                          </td>
                          <td style={{ padding: '6px 4px', border: '1px solid #dee2e6' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary rounded-2 px-2"
                              style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb', height: '28px' }}
                              onClick={handleAddBoxSize}
                              title="Add Box Size"
                            >
                              <i className="ti ti-plus fs-12"></i>
                            </button>
                          </td>
                        </tr>
                      )}

                      {boxSizes.length === 0 && editingBsId !== null && (
                        <tr>
                          <td colSpan={6} className="text-center text-muted py-3 fs-13">
                            No box sizes added yet. Use the row above to add.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          TAB 3: THREAD BRAND MASTER (Brands & Rates)
      =================================================== */}
      {activeTab === 'brands' && (
        <div className="row">
          <div className="col-12">
            <div className="card border-0 shadow-sm rounded-4 bg-white">
              <div className="card-header bg-transparent border-bottom d-flex align-items-center justify-content-between py-3 px-4">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge bg-warning-subtle text-warning p-2 rounded-3">
                    <i className="ti ti-tag fs-15"></i>
                  </span>
                  <div>
                    <h6 className="fw-bold text-dark mb-0 fs-15">Thread Brand Master</h6>
                    <div className="text-muted fs-11">Brand Name (Mandatory), Vendor (optional, multiple), Thread Rates per box size (optional)</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm px-3 fw-semibold fs-13 rounded-3 d-flex align-items-center gap-1"
                  style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
                  onClick={openNewBrand}
                >
                  <i className="ti ti-plus fs-14"></i>
                  <span>New Brand</span>
                </button>
              </div>

              <div className="card-body px-4 py-3">
                {brands.length === 0 ? (
                  <div className="text-center text-muted py-5 fs-13">
                    <i className="ti ti-tag fs-30 d-block mb-2 opacity-40"></i>
                    No brands added yet. Click "+ New Brand" to add.
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-bordered align-middle mb-0 fs-13" style={{ border: '1px solid #dee2e6' }}>
                      <thead style={{ background: '#f8fafc', borderBottom: '2px solid #dee2e6' }}>
                        <tr style={{ color: '#475569', fontSize: '11.5px', fontWeight: 600 }}>
                          <th style={{ padding: '8px 10px', border: '1px solid #dee2e6', minWidth: '120px' }}>BRAND NAME</th>
                          <th style={{ padding: '8px 10px', border: '1px solid #dee2e6' }}>VENDOR(S)</th>
                          <th style={{ padding: '8px 10px', border: '1px solid #dee2e6', minWidth: '130px', background: '#f1f5f9' }}>QUALITY</th>
                          {boxSizes.map(bs => {
                            const info = formatBoxSizeLabel(bs);
                            return (
                              <th key={bs.id} className="text-center" style={{ padding: '8px 8px', border: '1px solid #dee2e6', minWidth: '130px', background: '#fffbeb' }}>
                                <div className="fw-bold">{info.icon} {bs.sizeName}</div>
                                <div className="fw-semibold text-secondary font-monospace" style={{ fontSize: '10.5px' }}>
                                  {info.calcBreakdown}
                                </div>
                              </th>
                            );
                          })}
                          <th style={{ width: '80px', padding: '8px 6px', border: '1px solid #dee2e6' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {brands.map(brand => {
                          const brandRates = brand.rates || [];
                          const hasQualityRates = brandRates.some(r => r.qualityId);
                          const hasVendorRates = brandRates.some(r => r.vendorName);
                          const brandVendors = (brand.vendors || []).map(v => String(v || '').trim()).filter(Boolean);
                          const vendorListForRows = brandVendors.length > 0 ? brandVendors : [''];
                          const allQualities = qualities.length > 0 ? qualities : [{ id: '', name: 'Standard' }];

                          // Build flat list of (vendor, quality) rows for this brand
                          const flatRows = [];
                          vendorListForRows.forEach((vName, vIdx) => {
                            const vQualities = hasQualityRates
                              ? allQualities.filter(q =>
                                  brandRates.some(r =>
                                    r.qualityId === q.id &&
                                    r.rate &&
                                    (hasVendorRates ? ((r.vendorName || '') === vName || (vIdx === 0 && !r.vendorName)) : true)
                                  )
                                )
                              : [allQualities[0]];
                            const qRows = vQualities.length > 0 ? vQualities : [allQualities[0]];
                            qRows.forEach((q, qIdx) => {
                              flatRows.push({ vName, vIdx, q, qIdx, vRowSpan: qRows.length });
                            });
                          });

                          return flatRows.map((row, rowIdx) => (
                            <tr key={`${brand.id}_${row.vName || 'none'}_${row.q.id || row.qIdx}_${rowIdx}`} style={{ borderBottom: '1px solid #dee2e6' }}>
                              {rowIdx === 0 && (
                                <td rowSpan={flatRows.length} style={{ padding: '10px 12px', border: '1px solid #dee2e6', verticalAlign: 'middle' }}>
                                  <div className="fw-bold text-dark fs-14">{brand.brandName}</div>
                                  <div className="text-muted fs-11 font-monospace">{brand.id}</div>
                                </td>
                              )}
                              {row.qIdx === 0 && (
                                <td rowSpan={row.vRowSpan} style={{ padding: '10px 12px', border: '1px solid #dee2e6', verticalAlign: 'middle' }}>
                                  {row.vName ? (
                                    <span className="badge bg-light text-dark border fs-12 fw-semibold px-2 py-1">
                                      <i className="ti ti-building-store text-primary me-1"></i>
                                      {row.vName}
                                    </span>
                                  ) : (
                                    <span className="text-muted fs-12">— None —</span>
                                  )}
                                </td>
                              )}
                              <td style={{ padding: '8px 10px', border: '1px solid #dee2e6', background: '#f8fafc' }}>
                                <span className="fw-semibold text-dark fs-12">{row.q.name}</span>
                              </td>
                              {boxSizes.map(bs => {
                                const rateEntry = brandRates.find(r => {
                                  const vendorMatch = hasVendorRates
                                    ? ((r.vendorName || '') === row.vName || (row.vIdx === 0 && !r.vendorName))
                                    : true;
                                  const qualityMatch = hasQualityRates ? (r.qualityId === row.q.id) : true;
                                  return vendorMatch && qualityMatch && r.boxSizeId === bs.id;
                                });
                                return (
                                  <td key={bs.id} className="text-center" style={{ padding: '8px 8px', border: '1px solid #dee2e6', background: '#fffbeb' }}>
                                    {rateEntry && rateEntry.rate ? (
                                      <span className="fw-semibold text-dark fs-13">₹{rateEntry.rate}</span>
                                    ) : (
                                      <span className="badge bg-secondary-subtle text-secondary border fs-11 fw-normal px-2 py-1">—</span>
                                    )}
                                  </td>
                                );
                              })}
                              {rowIdx === 0 && (
                                <td rowSpan={flatRows.length} style={{ padding: '8px 6px', border: '1px solid #dee2e6', verticalAlign: 'middle' }}>
                                  <div className="d-flex gap-1 justify-content-center">
                                    <button className="btn btn-sm btn-light text-primary p-1 rounded-2" onClick={() => openEditBrand(brand)} title="Edit Brand">
                                      <i className="ti ti-edit fs-13"></i>
                                    </button>
                                    <button className="btn btn-sm btn-light text-danger p-1 rounded-2" onClick={() => handleDeleteBrand(brand.id)} title="Delete Brand">
                                      <i className="ti ti-trash fs-13"></i>
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================
          BRAND MODAL: Create / Edit Brand
      ===================================================== */}
      {showBrandModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15,23,42,0.6)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow-lg rounded-4 p-4 bg-white">

              {/* Modal Header */}
              <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge bg-warning-subtle text-warning p-2 rounded-3">
                    <i className="ti ti-tag fs-16"></i>
                  </span>
                  <h5 className="fw-bold text-dark mb-0 fs-18">
                    {editingBrand ? `Edit Brand — ${editingBrand.brandName}` : 'Create New Thread Brand'}
                  </h5>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowBrandModal(false)}></button>
              </div>

              <div style={{ maxHeight: 'calc(80vh - 150px)', overflowY: 'auto', paddingRight: '4px' }}>

                {/* Brand Name */}
                <div className="mb-3 p-3 bg-light rounded-3">
                  <label className="form-label fs-12 fw-bold  text-secondary mb-1">Brand Name <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className={`form-control bg-white fs-13 text-uppercase ${brandFormErr.brandName ? 'is-invalid' : ''}`}
                    placeholder="e.g. Sapphire, Coats, Madura..."
                    value={brandForm.brandName}
                    onChange={e => setBrandForm(prev => ({ ...prev, brandName: autoCapitalizeWords(e.target.value) }))}
                    style={{ borderColor: brandFormErr.brandName ? '#dc3545' : '#cbd5e1' }}
                  />
                  {brandFormErr.brandName && <div className="invalid-feedback">{brandFormErr.brandName}</div>}
                  {/* <div className="form-text fs-11 mt-1">Manual Entry — e.g. "Sapphire"</div> */}
                </div>

                {/* Vendor Names */}
                <div className="mb-3 p-3 bg-light rounded-3">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <label className="form-label fs-12 fw-bold text-uppercase text-secondary mb-0">
                      VENDOR NAME(S) (OPTIONAL, CAN BE MULTIPLE)
                    </label>
                    <div className="d-flex align-items-center gap-3">
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-secondary fs-12 text-decoration-none fw-medium"
                        onClick={handleAddVendorField}
                        title="Add another vendor dropdown row"
                      >
                        + Add Row
                      </button>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-primary fs-12 text-decoration-none fw-semibold"
                        onClick={() => setShowInlineVendorModal(true)}
                        title="Create a new vendor in Vendor Master"
                      >
                        + Add Another Vendor
                      </button>
                    </div>
                  </div>
                  <div className="d-flex flex-column gap-2">
                    {brandForm.vendors.map((v, i) => {
                      const isCustom = customVendorRows[i];
                      return (
                        <div key={i} className="d-flex gap-2 align-items-center">
                          {isCustom ? (
                            <input
                              type="text"
                              className="form-control form-control-sm bg-white fs-13"
                              placeholder={`Vendor ${i + 1} name...`}
                              value={v}
                              onChange={e => handleBrandVendorChange(i, e.target.value)}
                              style={{ borderColor: '#cbd5e1' }}
                              autoFocus
                            />
                          ) : (
                            <select
                              className="form-select form-select-sm bg-white fs-13"
                              value={v}
                              onChange={e => {
                                if (e.target.value === '__CUSTOM__') {
                                  setCustomVendorRows(prev => ({ ...prev, [i]: true }));
                                  handleBrandVendorChange(i, '');
                                } else {
                                  handleBrandVendorChange(i, e.target.value);
                                }
                              }}
                              style={{ borderColor: '#cbd5e1' }}
                            >
                              <option value="">Select vendor from Vendor Master...</option>
                              {(() => {
                                const threadVendors = masterVendors.filter(vnd =>
                                  getVendorTypes(vnd).some(t => /thread/i.test(String(t)))
                                );
                                return (
                                  <>
                                    {threadVendors.map((vnd, vIdx) => {
                                      const vName = vnd.name || vnd.vendorName || vnd.companyName;
                                      return (
                                        <option key={vnd.id || `${vName}_${vIdx}`} value={vName}>
                                          {vName} {vnd.type ? `(${vnd.type})` : ''} {vnd.city ? `• ${vnd.city}` : ''}
                                        </option>
                                      );
                                    })}
                                    {v && !threadVendors.some(m => (m.name || m.vendorName || m.companyName) === v) && (
                                      <option value={v}>{v}</option>
                                    )}
                                  </>
                                );
                              })()}
                              <option value="__CUSTOM__">✍️ + Type Custom Vendor Name...</option>
                            </select>
                          )}

                          {/* Toggle between Master Vendor Dropdown and Custom Input */}
                          <button
                            type="button"
                            className="btn btn-sm btn-light border px-2 py-1 fs-12 text-secondary flex-shrink-0"
                            title={isCustom ? "Select from Master list" : "Type custom vendor name"}
                            onClick={() => {
                              setCustomVendorRows(prev => ({ ...prev, [i]: !isCustom }));
                            }}
                          >
                            <i className={isCustom ? "ti ti-list" : "ti ti-pencil"}></i>
                          </button>

                          {brandForm.vendors.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-sm btn-light text-danger p-1 rounded-2 flex-shrink-0"
                              onClick={() => handleRemoveVendorField(i)}
                              title="Remove vendor"
                            >
                              <i className="ti ti-x fs-13"></i>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Thread Rates (Per Vendor × Quality × Box/Cone Size) */}
                <div className="mb-3 p-3 bg-light rounded-3">
                  <label className="form-label fs-12 fw-bold text-uppercase text-secondary mb-2">
                    THREAD RATES (OPTIONAL — PER VENDOR, QUALITY &amp; SIZE)
                  </label>
                  {boxSizes.length === 0 ? (
                    <div className="text-muted fs-12 py-2">
                      <i className="ti ti-info-circle me-1"></i>
                      No box sizes defined yet. Add box sizes in Section 2 first.
                    </div>
                  ) : (
                    <div className="d-flex flex-column gap-3">
                      {getVendorSlots(brandForm.vendors).map((vName, vIdx) => (
                        <div key={vName || `gen_${vIdx}`} className="p-2.5 rounded-3 bg-white border" style={{ borderColor: '#cbd5e1' }}>
                          <div className="d-flex align-items-center justify-content-between mb-2 pb-1.5 border-bottom">
                            <span className="fw-bold text-primary fs-13 d-flex align-items-center gap-1.5">
                              <i className="ti ti-building-store fs-15"></i>
                              <span>{vName ? `Vendor: ${vName}` : 'General (No Vendor Selected)'}</span>
                            </span>
                            {vName && (
                              <span className="badge bg-primary-subtle text-primary border border-primary-subtle fs-11">
                                Linked Vendor #{vIdx + 1}
                              </span>
                            )}
                          </div>
                          <div className="d-flex flex-column gap-2.5">
                            {(qualities.length > 0 ? qualities : [{ id: '', name: 'Standard' }]).map((q) => {
                              const qRates = brandForm.rates.filter(
                                r => (r.vendorName || '') === vName && (r.qualityId || '') === (q.id || '')
                              );
                              return (
                                <div key={`${vName}_${q.id || 'std'}`} className="p-2.5 rounded-3 bg-light border">
                                  <div className="d-flex align-items-center justify-content-between mb-2 pb-1 border-bottom">
                                    <span className="fw-bold text-dark fs-13">
                                      <i className="ti ti-layers-intersect text-primary me-1.5"></i>
                                      Quality: {q.name}
                                    </span>
                                  </div>
                                  <div className="d-flex flex-column gap-2">
                                    {qRates.map(rateRow => {
                                      const bs = boxSizes.find(b => b.id === rateRow.boxSizeId);
                                      if (!bs) return null;
                                      const info = formatBoxSizeLabel(bs);
                                      return (
                                        <div key={`${vName}_${q.id}_${rateRow.boxSizeId}`} className="row align-items-center g-2 py-0.5">
                                          <div className="col-12 col-sm-7">
                                            <div className="text-dark fs-12 fw-medium d-flex align-items-center gap-1.5 flex-wrap">
                                              <span>{info.icon}</span>
                                              <span className="fw-bold text-dark">{bs.sizeName}</span>
                                              <span className="text-muted fw-normal">—</span>
                                              <span
                                                className="badge bg-white text-dark border px-2 py-1 font-monospace fw-semibold"
                                                style={{ borderColor: '#cbd5e1', fontSize: '11px' }}
                                              >
                                                {info.calcBreakdown}
                                              </span>
                                            </div>
                                          </div>
                                          <div className="col-12 col-sm-5">
                                            <div className="input-group input-group-sm">
                                              <span className="input-group-text bg-white fs-13 fw-semibold text-muted">₹</span>
                                              <input
                                                type="number"
                                                className="form-control form-control-sm bg-white fs-13 text-end no-spinner fw-semibold"
                                                placeholder="Enter rate..."
                                                value={rateRow.rate}
                                                onChange={e => handleBrandRateChange(vName, q.id, rateRow.boxSizeId, e.target.value)}
                                                style={{ borderColor: '#cbd5e1' }}
                                              />
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="d-flex justify-content-end gap-2 mt-3 pt-3 border-top">
                <button
                  type="button"
                  className="btn btn-light border px-4 py-2 fs-13 rounded-3 text-secondary"
                  onClick={() => setShowBrandModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary px-4 py-2 fw-semibold fs-13 rounded-3"
                  style={{ backgroundColor: '#5b47fb', borderColor: '#5b47fb' }}
                  onClick={handleSaveBrand}
                >
                  <i className="ti ti-device-floppy me-1 fs-15"></i>
                  {editingBrand ? 'Save Changes' : 'Create Brand'}
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Inline Modal: Vendor Master Creation */}
      {showInlineVendorModal && (
        <VendorMasterView
          vendors={masterVendors}
          isInline={true}
          onSaveVendor={(newVendor) => {
            handleNewVendorCreatedFromMaster(newVendor);
          }}
          onCloseInline={(savedVendor) => {
            if (savedVendor) {
              handleNewVendorCreatedFromMaster(savedVendor);
            } else {
              setShowInlineVendorModal(false);
            }
          }}
        />
      )}

    </div>
  );
}
