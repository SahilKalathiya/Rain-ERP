import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export function loadManageableOptions(storageKey, defaultOptions = []) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [...defaultOptions];
}

export function saveManageableOptions(storageKey, list) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(list));
  } catch (e) {}
}

export function addManageableOption(storageKey, defaultOptions, value) {
  const clean = String(value || '').trim();
  if (!clean || clean.toLowerCase() === 'other') return loadManageableOptions(storageKey, defaultOptions);
  const current = loadManageableOptions(storageKey, defaultOptions);
  if (!current.some((opt) => opt.toLowerCase() === clean.toLowerCase())) {
    const next = [...current, clean];
    saveManageableOptions(storageKey, next);
    return next;
  }
  return current;
}

/**
 * Dropdown with "Other" custom input (persisted to localStorage) and a right-side Delete button per option.
 */
export default function ManageableSelect({
  value = '',
  customValue = '',
  storageKey,
  defaultOptions = [],
  placeholder = 'Select...',
  otherPlaceholder = 'Specify custom value...',
  onChange,
  onCustomChange,
  formatCustom = (v) => v,
  disabled = false,
  isInvalid = false,
  usePortal = false,
  menuMinWidth = 0,
  style = {}
}) {
  const [options, setOptions] = useState(() => loadManageableOptions(storageKey, defaultOptions));
  const [isOpen, setIsOpen] = useState(false);
  const [draftOther, setDraftOther] = useState(customValue || '');
  const [menuCoords, setMenuCoords] = useState({ top: 0, left: 0, width: 0 });
  const containerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    setDraftOther(customValue || '');
  }, [customValue]);

  useEffect(() => {
    const handleOutside = (e) => {
      const inContainer = containerRef.current && containerRef.current.contains(e.target);
      const inMenu = menuRef.current && menuRef.current.contains(e.target);
      if (!inContainer && !inMenu) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const updateMenuPosition = () => {
    if (!usePortal || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setMenuCoords({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, menuMinWidth || 0)
    });
  };

  useEffect(() => {
    if (!isOpen || !usePortal) return;
    updateMenuPosition();
    window.addEventListener('scroll', updateMenuPosition, true);
    window.addEventListener('resize', updateMenuPosition);
    return () => {
      window.removeEventListener('scroll', updateMenuPosition, true);
      window.removeEventListener('resize', updateMenuPosition);
    };
  }, [isOpen, usePortal]);

  const handleSelectOption = (opt) => {
    setIsOpen(false);
    if (onChange) onChange(opt);
  };

  const handleDeleteOption = (e, optToDelete) => {
    e.stopPropagation();
    const next = options.filter((o) => o !== optToDelete);
    setOptions(next);
    saveManageableOptions(storageKey, next);
    if (value === optToDelete && onChange) {
      onChange('');
    }
  };

  const handleAddCustom = () => {
    const formatted = formatCustom(draftOther).trim();
    if (!formatted) return;
    const next = addManageableOption(storageKey, defaultOptions, formatted);
    setOptions(next);
    setDraftOther('');
    if (onCustomChange) onCustomChange('');
    if (onChange) onChange(formatted);
    setIsOpen(false);
  };

  const displayLabel = value === 'Other' ? 'Other' : (value || placeholder);

  const dropdownMenu = isOpen && !disabled ? (
    <div
      ref={menuRef}
      className={`${usePortal ? '' : 'position-absolute start-0 end-0 mt-1 '}bg-white border rounded-3 shadow-sm overflow-auto`}
      style={
        usePortal
          ? {
              position: 'fixed',
              top: menuCoords.top,
              left: menuCoords.left,
              width: menuCoords.width || 'auto',
              zIndex: 9999,
              maxHeight: 240,
              borderColor: '#cbd5e1'
            }
          : { zIndex: 1080, maxHeight: 240, borderColor: '#cbd5e1' }
      }
    >
      <div
        onClick={() => handleSelectOption('')}
        className={`px-3 py-2 fs-13 text-muted border-bottom ${!value ? 'bg-light fw-semibold' : ''}`}
        style={{ cursor: 'pointer' }}
      >
        {placeholder}
      </div>

      {options.map((opt) => {
        const isSelected = value === opt;
        return (
          <div
            key={opt}
            onClick={() => handleSelectOption(opt)}
            className={`px-3 py-2 fs-13 d-flex align-items-center justify-content-between gap-2 border-bottom ${
              isSelected ? 'bg-primary-subtle text-dark fw-semibold' : 'text-dark'
            }`}
            style={{ cursor: 'pointer' }}
          >
            <span className="text-truncate">{opt}</span>
            <button
              type="button"
              title={`Remove "${opt}"`}
              onClick={(e) => handleDeleteOption(e, opt)}
              className="btn btn-xs btn-outline-danger border-0 px-1.5 py-0.5 flex-shrink-0"
              style={{ lineHeight: 1 }}
            >
              <i className="ti ti-trash fs-13"></i>
            </button>
          </div>
        );
      })}

      <div
        onClick={() => handleSelectOption('Other')}
        className={`px-3 py-2 fs-13 fw-semibold d-flex align-items-center gap-1.5 ${
          value === 'Other' ? 'bg-primary-subtle text-primary' : 'text-primary'
        }`}
        style={{ cursor: 'pointer' }}
      >
        <i className="ti ti-plus fs-14"></i>
        <span>Other</span>
      </div>
    </div>
  ) : null;

  return (
    <div ref={containerRef} className="position-relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (!isOpen) {
            setOptions(loadManageableOptions(storageKey, defaultOptions));
            updateMenuPosition();
          }
          setIsOpen((prev) => !prev);
        }}
        className={`form-select text-start d-flex align-items-center justify-content-between ${
          isInvalid ? 'is-invalid border-danger' : ''
        } ${!value ? 'text-muted' : 'text-dark'}`}
        style={{
          backgroundColor: disabled ? '#f8fafc' : '#ffffff',
          cursor: disabled ? 'not-allowed' : 'pointer',
          ...style
        }}
      >
        <span className="text-truncate">{displayLabel}</span>
      </button>

      {usePortal && dropdownMenu ? createPortal(dropdownMenu, document.body) : dropdownMenu}

      {value === 'Other' && !disabled && (
        <div className="mt-2 d-flex gap-2">
          <input
            type="text"
            className="form-control"
            placeholder={otherPlaceholder}
            value={draftOther}
            onChange={(e) => {
              const formatted = formatCustom(e.target.value);
              setDraftOther(formatted);
              if (onCustomChange) onCustomChange(formatted);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustom();
              }
            }}
            autoFocus
          />
          <button
            type="button"
            onClick={handleAddCustom}
            disabled={!draftOther.trim()}
            className="btn btn-primary px-3 fw-semibold flex-shrink-0"
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}
