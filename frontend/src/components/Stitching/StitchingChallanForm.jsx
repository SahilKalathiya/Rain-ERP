import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  DEFAULT_STITCHING_BRANDS,
  getStitchingArticles,
  getStitchingColors,
  getStitchingSizeSeries
} from '../../data/stitchingData';
import { getStoredData, getStoredColorsMaster, setStoredColorsMaster } from '../../data/salesOrderData';
import AddColorModal from '../Procurement/AddColorModal';

const capitalizeWords = (str) =>
  String(str || '').replace(/\b\w/g, (c) => c.toUpperCase());

export default function StitchingChallanForm({
  initialChallan = null,
  nextChallanNo = '#0001',
  onCancel,
  onSaveDraft,
  onSendToStitching
}) {
  const isEditing = Boolean(initialChallan && initialChallan.id);
  const [articles, setArticles] = useState(() => getStitchingArticles());
  const [masterColors, setMasterColors] = useState(() => getStitchingColors());
  const [sizeSeriesList, setSizeSeriesList] = useState(() => getStitchingSizeSeries());
  const vendors = useMemo(() => getStoredData('erp_vendors_v1', []), []);
  const todayStr = new Date().toISOString().split('T')[0];

  useEffect(() => {
    const syncMasters = () => {
      setArticles(getStitchingArticles());
      setMasterColors(getStitchingColors());
      setSizeSeriesList(getStitchingSizeSeries());
    };
    window.addEventListener('erp_articles_updated', syncMasters);
    window.addEventListener('erp_colors_updated', syncMasters);
    window.addEventListener('erp_size_series_updated', syncMasters);
    window.addEventListener('storage', syncMasters);
    return () => {
      window.removeEventListener('erp_articles_updated', syncMasters);
      window.removeEventListener('erp_colors_updated', syncMasters);
      window.removeEventListener('erp_size_series_updated', syncMasters);
      window.removeEventListener('storage', syncMasters);
    };
  }, []);

  const [formData, setFormData] = useState(() => ({
    style: initialChallan?.style || '',
    date: initialChallan?.date || todayStr,
    colour: initialChallan?.colour || '',
    lot: initialChallan?.lot || '',
    article: initialChallan?.article || '',
    brand: initialChallan?.brand || '',
    jobWorkerType: initialChallan?.jobWorkerType || 'In-House',
    vendorName: initialChallan?.vendorName || '',
    sizeSeriesId: initialChallan?.sizeSeriesId || '',
    sizeQuantities: initialChallan?.sizeQuantities ? { ...initialChallan.sizeQuantities } : {},
    notes: initialChallan?.notes || ''
  }));

  const [errors, setErrors] = useState({});
  const [showColourDropdown, setShowColourDropdown] = useState(false);
  const [colourSearch, setColourSearch] = useState('');
  const [showAddColorModal, setShowAddColorModal] = useState(false);
  const colourDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (colourDropdownRef.current && !colourDropdownRef.current.contains(e.target)) {
        setShowColourDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const articleOptions = useMemo(() => {
    const base = [...articles];
    if (formData.article && !base.includes(formData.article)) {
      base.unshift(formData.article);
    }
    return base;
  }, [articles, formData.article]);

  const colorOptions = useMemo(() => {
    const base = [...masterColors];
    if (
      formData.colour &&
      !base.some((c) => c.name.toLowerCase() === formData.colour.trim().toLowerCase())
    ) {
      base.unshift({ id: 'existing-colour', name: formData.colour, hex: '#64748b' });
    }
    return base;
  }, [masterColors, formData.colour]);

  const selectedColorObj = useMemo(
    () =>
      colorOptions.find(
        (c) => c.name.toLowerCase() === String(formData.colour || '').trim().toLowerCase()
      ) || null,
    [colorOptions, formData.colour]
  );

  const filteredColorOptions = useMemo(() => {
    const q = colourSearch.trim().toLowerCase();
    if (!q) return colorOptions;
    return colorOptions.filter((c) => c.name.toLowerCase().includes(q));
  }, [colorOptions, colourSearch]);

  const handleSaveNewMasterColor = (savedColor) => {
    if (!savedColor) return;
    const cleanHex = (savedColor.hex || savedColor.hexCode || '#000000').toUpperCase().trim();
    const cleanName = capitalizeWords(String(savedColor.name || '').trim());
    if (!cleanName) return;

    const existingList = getStoredColorsMaster();
    const existingMatch = existingList.find(
      (c) => (c.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    const nextNum = existingList.length + 1;
    const colorObj = {
      ...savedColor,
      id: existingMatch?.id || savedColor.id || `COL-${String(nextNum).padStart(3, '0')}`,
      name: cleanName,
      hex: cleanHex,
      hexCode: cleanHex,
      pantone: (savedColor.pantone || savedColor.pantoneCode || '').trim(),
      pantoneCode: (savedColor.pantone || savedColor.pantoneCode || '').trim(),
      quarterTag: savedColor.quarterTag || 'All Season',
      isTrending: Boolean(savedColor.isTrending),
      active: true,
      lastModified: new Date().toISOString()
    };

    const updatedList = existingMatch
      ? existingList.map((c) => (c.id === existingMatch.id ? colorObj : c))
      : [colorObj, ...existingList];

    setStoredColorsMaster(updatedList);
    setMasterColors(getStitchingColors());
    setFormData((prev) => ({ ...prev, colour: colorObj.name }));
    if (errors.colour) setErrors((prev) => ({ ...prev, colour: null }));
    setShowAddColorModal(false);
    setShowColourDropdown(false);
    setColourSearch('');
  };

  const selectedSeries = useMemo(
    () => sizeSeriesList.find((s) => s.id === formData.sizeSeriesId) || null,
    [sizeSeriesList, formData.sizeSeriesId]
  );

  const totalPcs = useMemo(
    () =>
      Object.values(formData.sizeQuantities || {}).reduce(
        (sum, q) => sum + (parseInt(q, 10) || 0),
        0
      ),
    [formData.sizeQuantities]
  );

  const handleSeriesChange = (seriesId) => {
    const found = sizeSeriesList.find((s) => s.id === seriesId);
    const nextQty = {};
    if (found) {
      found.sizes.forEach((sz) => {
        if (formData.sizeQuantities[sz]) {
          nextQty[sz] = formData.sizeQuantities[sz];
        }
      });
    }
    setFormData((prev) => ({
      ...prev,
      sizeSeriesId: seriesId,
      sizeQuantities: nextQty
    }));
    if (errors.sizeSeriesId) setErrors((prev) => ({ ...prev, sizeSeriesId: null }));
  };

  const handleSizeQtyChange = (size, rawVal) => {
    const clean = String(rawVal || '').replace(/[^0-9]/g, '');
    setFormData((prev) => {
      const next = { ...prev.sizeQuantities };
      if (!clean || Number(clean) === 0) {
        delete next[size];
      } else {
        next[size] = Number(clean);
      }
      return { ...prev, sizeQuantities: next };
    });
    if (errors.totalPcs) setErrors((prev) => ({ ...prev, totalPcs: null }));
  };

  const validate = () => {
    const nextErr = {};
    if (!formData.style.trim()) nextErr.style = 'Style is required';
    if (!formData.date) nextErr.date = 'Date is required';
    if (!formData.colour.trim()) nextErr.colour = 'Colour is required';
    if (!formData.lot.trim()) nextErr.lot = 'Lot is required';
    if (!formData.article) nextErr.article = 'Article is required';
    if (!formData.sizeSeriesId) nextErr.sizeSeriesId = 'Select a size series';
    if (totalPcs <= 0) nextErr.totalPcs = 'Enter quantity for at least one size';
    setErrors(nextErr);
    return Object.keys(nextErr).length === 0;
  };

  const buildPayload = () => ({
    ...formData,
    style: formData.style.trim(),
    colour: formData.colour.trim(),
    lot: formData.lot.trim(),
    sizeSeriesName: selectedSeries?.name || '',
    totalQty: totalPcs
  });

  const handleSubmit = (mode) => {
    if (!validate()) return;
    const payload = buildPayload();
    if (mode === 'draft') {
      onSaveDraft(payload);
    } else {
      onSendToStitching(payload);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 bg-white overflow-hidden">
      {/* Header */}
      <div className="card-header bg-white border-bottom px-4 py-3 d-flex align-items-center justify-content-between">
        <div className="d-flex align-items-center gap-3">
          <button
            type="button"
            className="btn btn-light btn-sm rounded-3 border px-2.5 py-1.5"
            onClick={onCancel}
            title="Back"
          >
            <i className="ti ti-arrow-left fs-16"></i>
          </button>
          <div>
            <div className="d-flex align-items-center gap-2">
              <h5 className="fw-bold text-dark mb-0">
                {isEditing ? 'Edit Challan' : 'New Stitching Challan'}
              </h5>
              <span
                className="badge fw-bold px-2.5 py-1 fs-12"
                style={{ backgroundColor: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe' }}
              >
                {initialChallan?.challanNo || nextChallanNo}
              </span>
            </div>
            <div className="text-muted fs-12">
              Cutting Department → Prepare garment bundle quantities &amp; dispatch to Stitching
            </div>
          </div>
        </div>

        <div className="d-flex align-items-center gap-2">
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm px-3 py-2 fw-medium"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-light border btn-sm px-3 py-2 fw-semibold text-dark"
            onClick={() => handleSubmit('draft')}
          >
            <i className="ti ti-device-floppy me-1"></i>
            {isEditing ? 'Save' : 'Save Draft'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm px-4 py-2 fw-semibold shadow-sm"
            style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
            onClick={() => handleSubmit('send')}
          >
            <i className="ti ti-send me-1"></i>
            Send to Stitching
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="card-body p-4">
        <div className="row g-3 mb-4">
          <div className="col-md-4">
            <label className="form-label fs-12 fw-semibold text-dark">
              Style <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              className={`form-control bg-white ${errors.style ? 'is-invalid' : ''}`}
              placeholder="e.g. Ajrakh Shirt"
              value={formData.style}
              onChange={(e) => {
                setFormData({ ...formData, style: capitalizeWords(e.target.value) });
                if (errors.style) setErrors((prev) => ({ ...prev, style: null }));
              }}
            />
            {errors.style && <div className="invalid-feedback fs-11">{errors.style}</div>}
          </div>

          <div className="col-md-4">
            <label className="form-label fs-12 fw-semibold text-dark">
              Date <span className="text-danger">*</span>
            </label>
            <input
              type="date"
              className={`form-control bg-white ${errors.date ? 'is-invalid' : ''}`}
              value={formData.date}
              onChange={(e) => {
                setFormData({ ...formData, date: e.target.value });
                if (errors.date) setErrors((prev) => ({ ...prev, date: null }));
              }}
            />
            {errors.date && <div className="invalid-feedback fs-11">{errors.date}</div>}
          </div>

          <div className="col-md-4" ref={colourDropdownRef}>
            <label className="form-label fs-12 fw-semibold text-dark">
              Colour <span className="text-danger">*</span>
            </label>
            <div className="position-relative">
              <button
                type="button"
                className={`form-select bg-white text-start d-flex align-items-center gap-2 ${errors.colour ? 'is-invalid' : ''}`}
                onClick={() => setShowColourDropdown((prev) => !prev)}
              >
                <span
                  className="rounded-circle flex-shrink-0"
                  style={{
                    width: '12px',
                    height: '12px',
                    display: 'inline-block',
                    backgroundColor: selectedColorObj?.hex || '#e2e8f0',
                    border: '1px solid #cbd5e1'
                  }}
                />
                <span className={formData.colour ? 'text-dark fw-medium' : 'text-muted'}>
                  {formData.colour || 'Select Colour'}
                </span>
              </button>

              {showColourDropdown && (
                <div
                  className="position-absolute start-0 w-100 mt-1 bg-white border rounded-3 shadow-lg p-2"
                  style={{ zIndex: 1055, borderColor: '#cbd5e1' }}
                >
                  <div className="d-flex align-items-center gap-1.5 pb-2 mb-1.5 border-bottom">
                    <div className="position-relative flex-grow-1">
                      <i
                        className="ti ti-search text-muted"
                        style={{
                          position: 'absolute',
                          left: '10px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          fontSize: '13px',
                          pointerEvents: 'none'
                        }}
                      />
                      <input
                        type="text"
                        className="form-control form-control-sm fs-12"
                        style={{ paddingLeft: '30px' }}
                        placeholder="Search colour..."
                        value={colourSearch}
                        onChange={(e) => setColourSearch(e.target.value)}
                        autoFocus
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm text-white px-2.5 py-1 fs-13 fw-bold flex-shrink-0"
                      style={{ backgroundColor: '#2e37a4', borderColor: '#2e37a4' }}
                      title="Add new colour to Color Master"
                      onClick={() => {
                        setShowColourDropdown(false);
                        setShowAddColorModal(true);
                      }}
                    >
                      +
                    </button>
                  </div>

                  <div style={{ maxHeight: '195px', overflowY: 'auto' }} className="d-flex flex-column gap-1">
                    {filteredColorOptions.length === 0 ? (
                      <div className="text-muted fs-11 text-center py-2">
                        No colours found. Click <strong>+</strong> to add in Color Master.
                      </div>
                    ) : (
                      filteredColorOptions.map((col) => {
                        const isSelected =
                          col.name.toLowerCase() === String(formData.colour || '').trim().toLowerCase();
                        return (
                          <button
                            key={col.id || col.name}
                            type="button"
                            onClick={() => {
                              setFormData((prev) => ({ ...prev, colour: col.name }));
                              if (errors.colour) setErrors((prev) => ({ ...prev, colour: null }));
                              setShowColourDropdown(false);
                              setColourSearch('');
                            }}
                            className={`btn btn-sm border-0 text-start justify-content-start d-flex align-items-center gap-2 fs-12 fw-semibold py-1.5 px-2 w-100 ${
                              isSelected ? 'bg-primary-subtle text-primary' : 'btn-light bg-transparent text-dark'
                            }`}
                          >
                            <span
                              className="rounded-circle d-inline-block flex-shrink-0"
                              style={{
                                width: '11px',
                                height: '11px',
                                backgroundColor: col.hex || '#64748b',
                                border: '1px solid #cbd5e1'
                              }}
                            />
                            <span className="flex-grow-1 text-truncate">{col.name}</span>
                            {isSelected && <i className="ti ti-check fs-13 text-primary"></i>}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
              {errors.colour && <div className="invalid-feedback d-block fs-11">{errors.colour}</div>}
            </div>
          </div>

          <div className="col-md-3">
            <label className="form-label fs-12 fw-semibold text-dark">
              Lot <span className="text-danger">*</span>
            </label>
            <input
              type="text"
              className={`form-control bg-white ${errors.lot ? 'is-invalid' : ''}`}
              placeholder="e.g. 1"
              value={formData.lot}
              onChange={(e) => {
                setFormData({ ...formData, lot: e.target.value });
                if (errors.lot) setErrors((prev) => ({ ...prev, lot: null }));
              }}
            />
            {errors.lot && <div className="invalid-feedback fs-11">{errors.lot}</div>}
          </div>

          <div className="col-md-3">
            <label className="form-label fs-12 fw-semibold text-dark">
              Article <span className="text-danger">*</span>
            </label>
            <select
              className={`form-select bg-white ${errors.article ? 'is-invalid' : ''}`}
              value={formData.article}
              onChange={(e) => {
                setFormData({ ...formData, article: e.target.value });
                if (errors.article) setErrors((prev) => ({ ...prev, article: null }));
              }}
            >
              <option value="">-- Select Article --</option>
              {articleOptions.map((art) => (
                <option key={art} value={art}>
                  {art}
                </option>
              ))}
            </select>
            {errors.article && <div className="invalid-feedback fs-11">{errors.article}</div>}
          </div>

          <div className="col-md-3">
            <label className="form-label fs-12 fw-semibold text-dark">Brand (optional)</label>
            <select
              className="form-select bg-white"
              value={formData.brand}
              onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
            >
              <option value="">— none —</option>
              {DEFAULT_STITCHING_BRANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="col-md-3">
            <label className="form-label fs-12 fw-semibold text-dark">Stitching Unit</label>
            <div className="btn-group w-100" role="group">
              <button
                type="button"
                className={`btn btn-sm py-2 fw-semibold ${
                  formData.jobWorkerType === 'In-House'
                    ? 'btn-primary'
                    : 'btn-outline-secondary bg-white text-dark'
                }`}
                style={
                  formData.jobWorkerType === 'In-House'
                    ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' }
                    : {}
                }
                onClick={() => setFormData({ ...formData, jobWorkerType: 'In-House', vendorName: '' })}
              >
                {formData.jobWorkerType === 'In-House' && <i className="ti ti-check me-1"></i>}
                In-House
              </button>
              <button
                type="button"
                className={`btn btn-sm py-2 fw-semibold ${
                  formData.jobWorkerType === 'Vendor'
                    ? 'btn-primary'
                    : 'btn-outline-secondary bg-white text-dark'
                }`}
                style={
                  formData.jobWorkerType === 'Vendor'
                    ? { backgroundColor: '#2e37a4', borderColor: '#2e37a4' }
                    : {}
                }
                onClick={() => setFormData({ ...formData, jobWorkerType: 'Vendor' })}
              >
                {formData.jobWorkerType === 'Vendor' && <i className="ti ti-check me-1"></i>}
                Vendor
              </button>
            </div>
          </div>

          {formData.jobWorkerType === 'Vendor' && (
            <div className="col-md-4">
              <label className="form-label fs-12 fw-semibold text-dark">Vendor Name (optional)</label>
              <select
                className="form-select bg-white"
                value={formData.vendorName}
                onChange={(e) => setFormData({ ...formData, vendorName: e.target.value })}
              >
                <option value="">Select vendor...</option>
                {(Array.isArray(vendors) ? vendors : []).map((v) => (
                  <option key={v.id || v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={formData.jobWorkerType === 'Vendor' ? 'col-md-8' : 'col-md-12'}>
            <label className="form-label fs-12 fw-semibold text-dark">
              Size Series <span className="text-danger">*</span>
            </label>
            <select
              className={`form-select bg-white ${errors.sizeSeriesId ? 'is-invalid' : ''}`}
              value={formData.sizeSeriesId}
              onChange={(e) => handleSeriesChange(e.target.value)}
            >
              <option value="">-- Choose Size Series --</option>
              {sizeSeriesList.map((series) => (
                <option key={series.id} value={series.id}>
                  {series.name}
                </option>
              ))}
            </select>
            {errors.sizeSeriesId && <div className="invalid-feedback fs-11">{errors.sizeSeriesId}</div>}
          </div>
        </div>

        {/* Size & Quantity Grid */}
        <div className="p-3 rounded-3 border bg-light mb-4" style={{ borderColor: '#e2e8f0' }}>
          <div className="d-flex align-items-center justify-content-between mb-3">
            <div>
              <h6 className="fw-bold text-dark mb-0 fs-14">Size &amp; Quantity</h6>
              <span className="text-muted fs-12">
                {selectedSeries
                  ? `Enter quantity (pcs) for each size in ${selectedSeries.name}`
                  : 'Choose a size series first.'}
              </span>
            </div>
            <span
              className="badge px-3 py-2 fs-13 fw-bold"
              style={{ backgroundColor: '#eef2ff', color: '#2e37a4', border: '1px solid #c7d2fe' }}
            >
              Total: {totalPcs} pcs
            </span>
          </div>

          {selectedSeries ? (
            <div className="row g-2">
              {selectedSeries.sizes.map((sz) => {
                const qtyVal = formData.sizeQuantities[sz] || '';
                const hasQty = Number(qtyVal) > 0;
                return (
                  <div key={sz} className="col-6 col-sm-4 col-md-3 col-lg-2">
                    <div
                      className="p-2.5 rounded-3 bg-white text-center"
                      style={{
                        border: hasQty ? '1.5px solid #2e37a4' : '1px solid #cbd5e1',
                        backgroundColor: hasQty ? '#f5f7ff' : '#ffffff'
                      }}
                    >
                      <div className="fw-bold text-dark fs-13 mb-1.5">{sz}</div>
                      <input
                        type="text"
                        inputMode="numeric"
                        className="form-control form-control-sm text-center fw-bold font-monospace"
                        placeholder="0"
                        value={qtyVal}
                        onChange={(e) => handleSizeQtyChange(sz, e.target.value)}
                        style={{
                          borderColor: hasQty ? '#2e37a4' : '#e2e8f0',
                          color: hasQty ? '#2e37a4' : '#64748b'
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-3 text-muted fs-13">
              Select a Size Series above to enter size-wise quantities.
            </div>
          )}

          {errors.totalPcs && (
            <div className="text-danger fs-12 fw-semibold mt-2">
              <i className="ti ti-alert-circle me-1"></i>
              {errors.totalPcs}
            </div>
          )}
        </div>

        {/* Notes */}
        <div>
          <label className="form-label fs-12 fw-semibold text-dark">Notes</label>
          <textarea
            rows={2}
            className="form-control bg-white"
            placeholder="Optional stitching instructions, thread/button notes..."
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
          />
        </div>
      </div>

      {showAddColorModal && (
        <AddColorModal
          initialColor={null}
          colors={getStoredColorsMaster()}
          isModalEditMode={true}
          onToggleEditMode={() => {}}
          onSave={handleSaveNewMasterColor}
          onClose={() => setShowAddColorModal(false)}
        />
      )}
    </div>
  );
}
