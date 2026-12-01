import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  initialAccessoryMasters,
  getStoredData,
  setStoredData,
  getStoredAccessoriesMaster,
  getStoredAccessoryCategories,
  initialThreadSizes,
  getStoredThreadSizes,
  setStoredThreadSizes,
  initialThreadBrandColors,
  getStoredThreadBrandColors,
  setStoredThreadBrandColors,
  initialArticles
} from '../../data/salesOrderData';
import { initialFabrics } from '../../data/procurementData';
import ArticleMasterView from './ArticleMasterView';

export const DEFAULT_TARGETED_ARTICLES = [
  { id: 'ART-001', name: 'Kurta', icon: '👘', sortOrder: 1, active: true },
  { id: 'ART-002', name: 'Pant', icon: '👖', sortOrder: 2, active: true },
  { id: 'ART-003', name: 'Dupatta', icon: '🎀', sortOrder: 3, active: true },
  { id: 'ART-004', name: 'Shirt', icon: '👔', sortOrder: 4, active: true },
  { id: 'ART-005', name: 'Top', icon: '👚', sortOrder: 5, active: true },
  { id: 'ART-006', name: 'Tunic', icon: '👗', sortOrder: 6, active: true },
  { id: 'ART-007', name: 'Jacket', icon: '🧥', sortOrder: 7, active: true }
];

export const getStoredArticlesList = () => {
  try {
    const stored = getStoredData('erp_articles_v1', null) !== null
      ? getStoredData('erp_articles_v1', null)
      : getStoredData('erp_articles_master', null);
    if (Array.isArray(stored)) {
      return stored
        .filter((a) => a && a.active !== false)
        .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
        .map((a, idx) => ({
          id: a.id || `ART-${idx + 1}`,
          name: a.name || a.label || `Article ${idx + 1}`,
          icon: a.icon || a.emoji || '👕',
          sortOrder: a.sortOrder || idx + 1,
          active: a.active !== false
        }));
    }
  } catch (e) { }
  return DEFAULT_TARGETED_ARTICLES;
};

const autoCapitalizeWords = (text) => {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (char) => char.toUpperCase())
    .replace(/(\d+)\s*L\b/gi, '$1L')
    .replace(/(\d+(?:\.\d+)?)\s*MM\b/gi, '$1 MM')
    .replace(/(\d+(?:\.\d+)?)\s*CM\b/gi, '$1 CM');
};

const ACCESSORY_CATEGORIES = [
  'Button',
  'Lace',
  'Tassel',
  'Thread',
  'Dori',
  'Elastic',
  'Beads & Sequins',
  'Hook',
  'Zipper',
  'Label',
  'Packaging',
  'Other'
];

const BASE_CATEGORIES = [
  'Buttons',
  'Lace',
  'Tassels',
  'Thread',
  'Dori',
  'Elastic',
  'Beads & Sequins',
  'Hook',
  'Zipper',
  'Label',
  'Packaging',
  'Other'
];

const ALL_TABS = [
  'All',
  ...BASE_CATEGORIES,
  'Thread Sizes',
  'Thread Brand & Colors'
];

const matchesCategory = (itemCat, tabCat) => {
  if (!tabCat || tabCat === 'All') return true;
  if (!itemCat) return false;
  if (itemCat === tabCat) return true;
  const normItem = itemCat.toLowerCase().replace(/s$/, '');
  const normTab = tabCat.toLowerCase().replace(/s$/, '');
  return normItem === normTab;
};

const getCategoryIcon = (cat) => {
  switch (cat) {
    case 'Button':
    case 'Buttons': return 'ti ti-circle-dot';
    case 'Lace': return 'ti ti-cut';
    case 'Tassel':
    case 'Tassels': return 'ti ti-archive';
    case 'Thread': return 'ti ti-needle-thread';
    case 'Dori': return 'ti ti-wave-sine';
    case 'Elastic': return 'ti ti-arrows-horizontal';
    case 'Beads & Sequins': return 'ti ti-sparkles';
    case 'Hook': return 'ti ti-anchor';
    case 'Zipper': return 'ti ti-link';
    case 'Label': return 'ti ti-tag';
    case 'Packaging': return 'ti ti-package';
    case 'Other': return 'ti ti-paperclip';
    default: return 'ti ti-tag';
  }
};

const getCategoryColor = (cat) => {
  switch (cat) {
    case 'Button':
    case 'Buttons': return '#2e37a4';
    case 'Lace': return '#2563eb';
    case 'Tassel':
    case 'Tassels': return '#ea580c';
    case 'Thread': return '#0284c7';
    case 'Dori': return '#9333ea';
    case 'Elastic': return '#0284c7';
    case 'Beads & Sequins': return '#db2777';
    case 'Hook': return '#0d9488';
    case 'Zipper': return '#4f46e5';
    case 'Label': return '#b45309';
    case 'Packaging': return '#0369a1';
    case 'Other': return '#64748b';
    default: return '#2e37a4';
  }
};

const THREAD_SIZE_OPTIONS = ['40/2', '30/2', '20/2', '20/3', '120s', 'Tex 40', 'Ticket 120'];
const THREAD_UNIT_OPTIONS = ['Meter', 'Cone', 'Reel', 'Box', 'Kilogram', 'Dozen', 'Gross'];

const THREAD_PATTERNS = [
  'Stitching',
  'Kantha',
  'Couching',
  'Embroidery',
  'Button Tacking',
  'Handwork'
];

const ACCESSORY_UNITS = ['Piece', 'Meter', 'Packet', 'Box', 'Cone', 'Kilogram', 'Dozen', 'Gross'];
const CONTINUOUS_UNITS = ['Meter', 'Kilogram', 'Cone', 'Box', 'Packet'];
const SIZE_UNITS = ['mm', 'cm', 'inch'];

const FABRIC_QUALITIES = [];

const STANDARD_WIDTHS = ['42"', '44"', '48"', '58"'];

function TagInput({ label, tags = [], onChange, placeholder = 'Type a value, press Enter', suggestions = [], disabled = false }) {
  const [inputValue, setInputValue] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const inputRef = React.useRef(null);

  const handleTagDragStart = (e, idx) => {
    if (disabled) return;
    setDragIdx(idx);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleTagDragOver = (e, idx) => {
    if (disabled || dragIdx === null) return;
    e.preventDefault();
    if (dragOverIdx !== idx) setDragOverIdx(idx);
  };

  const handleTagDrop = (e, dropIdx) => {
    if (disabled || dragIdx === null) return;
    e.preventDefault();
    if (dragIdx !== dropIdx) {
      const reordered = [...tags];
      const [moved] = reordered.splice(dragIdx, 1);
      reordered.splice(dropIdx, 0, moved);
      onChange(reordered);
    }
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const handleTagDragEnd = () => {
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const addTag = (val) => {
    if (disabled) return;
    const items = (val || '')
      .split(',')
      .map((s) => autoCapitalizeWords(s.trim()))
      .filter(Boolean);
    if (!items.length) return;
    const newTags = [...tags];
    items.forEach((item) => {
      if (!newTags.includes(item)) {
        newTags.push(item);
      }
    });
    onChange(newTags);
    setInputValue('');
  };

  const removeTag = (indexToRemove, e) => {
    if (disabled) return;
    e?.stopPropagation();
    onChange(tags.filter((_, idx) => idx !== indexToRemove));
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(inputValue);
    } else if (e.key === 'Backspace' && !inputValue && tags.length > 0) {
      removeTag(tags.length - 1);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (inputValue.trim()) {
      addTag(inputValue);
    }
  };

  return (
    <div className="mb-3">
      {label && (
        <label className="form-label fw-semibold text-dark small mb-1.5" style={{ fontSize: '13px' }}>
          {label}
        </label>
      )}
      <div
        className="form-control d-flex flex-wrap align-items-center gap-2"
        style={{
          minHeight: '42px',
          cursor: disabled ? 'default' : 'text',
          borderRadius: '8px',
          borderColor: isFocused ? '#6366f1' : '#cbd5e1',
          backgroundColor: disabled ? '#f8fafc' : '#ffffff',
          boxShadow: isFocused ? '0 0 0 3px rgba(99, 102, 241, 0.15)' : 'none',
          padding: '6px 12px',
          transition: 'all 0.15s ease'
        }}
        onClick={() => !disabled && inputRef.current?.focus()}
      >
        {tags.map((tag, idx) => (
          <span
            key={`${tag}-${idx}`}
            draggable={!disabled}
            onDragStart={(e) => handleTagDragStart(e, idx)}
            onDragOver={(e) => handleTagDragOver(e, idx)}
            onDrop={(e) => handleTagDrop(e, idx)}
            onDragEnd={handleTagDragEnd}
            className="d-inline-flex align-items-center px-2.5 py-1 rounded-pill"
            style={{
              backgroundColor: dragOverIdx === idx && dragIdx !== idx ? '#c7d2fe' : '#eef2ff',
              border: dragOverIdx === idx && dragIdx !== idx ? '1.5px dashed #4f46e5' : '1px solid #c7d2fe',
              color: '#4338ca',
              fontSize: '12px',
              fontWeight: 600,
              lineHeight: 1.2,
              cursor: disabled ? 'default' : 'grab',
              opacity: dragIdx === idx ? 0.5 : 1,
              userSelect: 'none'
            }}
          >
            {!disabled && <i className="ti ti-grip-vertical me-1 opacity-75" style={{ fontSize: '11px' }}></i>}
            <span>{tag}</span>
            {!disabled && (
              <span
                role="button"
                tabIndex={0}
                className="d-inline-flex align-items-center justify-content-center rounded-circle ms-1.5"
                style={{
                  width: '16px',
                  height: '16px',
                  fontSize: '12px',
                  lineHeight: 1,
                  cursor: 'pointer',
                  backgroundColor: 'rgba(79, 70, 229, 0.12)',
                  color: '#4338ca',
                  transition: 'all 0.15s ease'
                }}
                onClick={(e) => removeTag(idx, e)}
                title={`Remove ${tag}`}
              >
                &times;
              </span>
            )}
          </span>
        ))}

        {!disabled && (
          <input
            ref={inputRef}
            type="text"
            className="border-0 bg-transparent flex-grow-1 shadow-none text-dark"
            style={{
              minWidth: '160px',
              outline: 'none',
              fontSize: '13.5px',
              padding: '2px 4px'
            }}
            placeholder={tags.length === 0 ? placeholder : 'Type a value, press Enter'}
            value={inputValue}
            onFocus={() => setIsFocused(true)}
            onBlur={handleBlur}
            onChange={(e) => setInputValue(autoCapitalizeWords(e.target.value))}
            onKeyDown={handleKeyDown}
          />
        )}
      </div>
    </div>
  );
}

export const parseTasselTypes = (val) => {
  if (Array.isArray(val)) {
    return val.map((v) => (typeof v === 'string' ? v.trim() : v)).filter(Boolean);
  }
  if (typeof val === 'string' && val.trim()) {
    return val.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

export const hasTasselType = (val, type) => {
  const list = parseTasselTypes(val);
  return list.some((t) => t.toLowerCase() === (type || '').toLowerCase());
};

export function TasselTypeMultiSelect({ value, onChange, disabled = false }) {
  const selectedList = parseTasselTypes(value);
  const options = ['Ready Made', 'Job Work'];

  const toggleOption = (opt) => {
    if (disabled) return;
    let next;
    const isSelected = selectedList.some((s) => s.toLowerCase() === opt.toLowerCase());
    if (isSelected) {
      next = selectedList.filter((x) => x.toLowerCase() !== opt.toLowerCase());
    } else {
      next = [...selectedList, opt];
    }
    onChange?.(next);
  };

  return (
    <div className="d-flex align-items-center gap-2 flex-wrap">
      {options.map((opt) => {
        const isSelected = selectedList.some((s) => s.toLowerCase() === opt.toLowerCase());
        return (
          <button
            key={opt}
            type="button"
            disabled={disabled}
            onClick={() => toggleOption(opt)}
            className="btn btn-sm d-inline-flex align-items-center gap-2 fw-semibold shadow-none"
            style={{
              minHeight: '40px',
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              backgroundColor: isSelected ? '#e0e7ff' : '#ffffff',
              color: isSelected ? '#3730a3' : '#475569',
              border: isSelected ? '1.5px solid #6366f1' : '1.5px solid #cbd5e1',
              cursor: disabled ? 'not-allowed' : 'pointer',
              transition: 'all 0.15s ease'
            }}
          >
            <i
              className={`ti ti-${isSelected ? 'square-check-filled' : 'square'}`}
              style={{
                fontSize: '16px',
                color: isSelected ? '#4f46e5' : '#94a3b8'
              }}
            ></i>
            <span>{opt}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function AccessoriesMasterView({ isInline = false, onSaveInline, onCloseInline, initialCategory = '' }) {
  const [accessories, setAccessories] = useState(() => getStoredAccessoriesMaster());
  const [customCategories, setCustomCategories] = useState(() => getStoredAccessoryCategories());
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [isEditing, setIsEditing] = useState(isInline);
  const [isCreatingNew, setIsCreatingNew] = useState(isInline);
  const [isModalEditMode, setIsModalEditMode] = useState(isInline);
  const [toastMessage, setToastMessage] = useState('');

  // Section 11.2 & 11.5 View Mode with Section-wise Edit State
  const [selectedAccessory, setSelectedAccessory] = useState(null);
  const [editingSection, setEditingSection] = useState(null);
  const [sectionFormData, setSectionFormData] = useState({});

  // Section 8 State: Thread Sizes & Thread Brand Colors
  const [threadSizes, setThreadSizes] = useState(() => getStoredThreadSizes());
  const [threadColors, setThreadColors] = useState(() => getStoredThreadBrandColors());
  const [articlesList, setArticlesList] = useState(() => getStoredArticlesList());
  const [customArticleInput, setCustomArticleInput] = useState('');
  const [showAddArticleModal, setShowAddArticleModal] = useState(false);
  const [newArticleModalForm, setNewArticleModalForm] = useState({
    name: '',
    articleType: 'Kurta',
    icon: '👘',
    description: ''
  });

  const [masterFabrics, setMasterFabrics] = useState(() => {
    try {
      const stored = getStoredData('raindrop_fabrics_v1', null);
      if (Array.isArray(stored)) return stored;
    } catch (e) { }
    return initialFabrics || [];
  });

  useEffect(() => {
    const handleFabricsUpdate = () => {
      try {
        const stored = getStoredData('raindrop_fabrics_v1', null);
        if (Array.isArray(stored)) {
          setMasterFabrics(stored);
        }
      } catch (e) { }
    };
    const handleAccessoriesUpdate = () => {
      try {
        setAccessories(getStoredAccessoriesMaster());
        setThreadSizes(getStoredThreadSizes());
        setThreadColors(getStoredThreadBrandColors());
      } catch (e) { }
    };
    const handleArticlesUpdate = () => {
      try {
        setArticlesList(getStoredArticlesList());
      } catch (e) { }
    };
    window.addEventListener('storage', handleFabricsUpdate);
    window.addEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
    window.addEventListener('storage', handleAccessoriesUpdate);
    window.addEventListener('erp_accessories_master_updated', handleAccessoriesUpdate);
    window.addEventListener('storage', handleArticlesUpdate);
    window.addEventListener('erp_articles_updated', handleArticlesUpdate);
    return () => {
      window.removeEventListener('storage', handleFabricsUpdate);
      window.removeEventListener('raindrop_fabrics_updated', handleFabricsUpdate);
      window.removeEventListener('storage', handleAccessoriesUpdate);
      window.removeEventListener('erp_accessories_master_updated', handleAccessoriesUpdate);
      window.removeEventListener('storage', handleArticlesUpdate);
      window.removeEventListener('erp_articles_updated', handleArticlesUpdate);
    };
  }, []);

  // Save new article directly from popup modal into Article Master
  const handleSaveNewArticleFromModal = () => {
    const rawName = (newArticleModalForm.name || '').trim();
    if (!rawName) {
      alert('Please enter Article Name.');
      return;
    }
    const formatted = autoCapitalizeWords(rawName);
    const existingArticles = getStoredData('erp_articles_v1', []) || [];
    const isDup = existingArticles.some(a => (a.name || '').trim().toLowerCase() === formatted.toLowerCase())
      || articlesList.some(a => (a.name || '').trim().toLowerCase() === formatted.toLowerCase());

    let targetArticle;
    if (isDup) {
      targetArticle = existingArticles.find(a => (a.name || '').trim().toLowerCase() === formatted.toLowerCase())
        || articlesList.find(a => (a.name || '').trim().toLowerCase() === formatted.toLowerCase());
    } else {
      const nextSortOrder = existingArticles.length + 1;
      targetArticle = {
        id: `ART-${String(nextSortOrder).padStart(3, '0')}`,
        name: formatted,
        articleType: newArticleModalForm.articleType || 'Other',
        icon: newArticleModalForm.icon || '👕',
        description: (newArticleModalForm.description || '').trim(),
        active: true,
        sortOrder: nextSortOrder,
        createdBy: 'Saksham Garg (Procurement & Quality Manager)',
        createdDate: new Date().toISOString()
      };
      const updatedList = [...existingArticles, targetArticle];
      setStoredData('erp_articles_v1', updatedList);
      try {
        window.dispatchEvent(new Event('erp_articles_updated'));
        window.dispatchEvent(new Event('storage'));
      } catch (e) { }
      setArticlesList(prev => [...prev.filter(a => (a.name || '').toLowerCase() !== formatted.toLowerCase()), targetArticle]);
    }

    // Auto-select this newly created article in formData.stitchingArticles without touching other articles' values
    setFormData(prev => {
      const current = Array.isArray(prev.stitchingArticles) ? prev.stitchingArticles : [];
      const artName = targetArticle.name;
      const nextArticles = current.some(a => String(a).toLowerCase().trim() === String(artName).toLowerCase().trim())
        ? current
        : [...current, artName];
      const newPerPiece = { ...(prev.consumptionPerPiece || {}) };
      if (newPerPiece[artName] === undefined) {
        newPerPiece[artName] = '';
      }
      return {
        ...prev,
        stitchingArticles: nextArticles,
        consumptionPerPiece: newPerPiece
      };
    });

    setShowAddArticleModal(false);
    setNewArticleModalForm({ name: '', articleType: 'Kurta', icon: '👘', description: '' });
    setCustomArticleInput('');
  };

  const formatWidthTag = (w) => {
    if (w === undefined || w === null || w === '') return '';
    const clean = String(w).trim().replace(/"/g, '');
    return clean ? `${clean}"` : '';
  };

  const getFabricWidths = (qualityName) => {
    if (!qualityName) return [];
    const norm = qualityName.trim().toLowerCase();
    const found = masterFabrics.find(f =>
      (f.qualityName && f.qualityName.trim().toLowerCase() === norm) ||
      (f.quality && f.quality.trim().toLowerCase() === norm) ||
      (f.name && f.name.trim().toLowerCase() === norm)
    );
    let wArr = [];
    if (found) {
      if (Array.isArray(found.widths) && found.widths.length > 0) {
        wArr = found.widths;
      } else if (found.pannaWidth) {
        wArr = [found.pannaWidth];
      } else if (found.width) {
        wArr = [found.width];
      }
    }
    if (wArr.length === 0) {
      const match = qualityName.match(/(\d{2,3})"/);
      if (match) {
        wArr = [match[1]];
      }
    }
    return Array.from(new Set(wArr.map(formatWidthTag).filter(Boolean)));
  };

  const allAvailableFabrics = useMemo(() => {
    const names = [];
    masterFabrics.forEach(f => {
      const n = f.qualityName || f.quality || f.name;
      if (n && !names.includes(n)) names.push(n);
    });
    return names;
  }, [masterFabrics]);

  // Thread Suggestion Engine State (Section 8.1)
  const [calcMetres, setCalcMetres] = useState(1100);
  const [calcSuggestions, setCalcSuggestions] = useState(null);

  // Custom Input Mode with Dropdown Toggle Button (Matching Fabric Type design)
  const [isCustomThreadSize, setIsCustomThreadSize] = useState(false);
  const [isCustomThreadUnit, setIsCustomThreadUnit] = useState(false);
  const [isCustomPackaging, setIsCustomPackaging] = useState(false);

  useEffect(() => {
    const handleUpdate = () => {
      setAccessories(getStoredAccessoriesMaster());
      setCustomCategories(getStoredAccessoryCategories());
      setThreadSizes(getStoredThreadSizes());
      setThreadColors(getStoredThreadBrandColors());
    };
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('erp_accessories_master_updated', handleUpdate);
    window.addEventListener('erp_accessory_categories_updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('erp_accessories_master_updated', handleUpdate);
      window.removeEventListener('erp_accessory_categories_updated', handleUpdate);
    };
  }, []);

  const customCategoryNames = useMemo(() => {
    const baseLower = new Set([
      ...ACCESSORY_CATEGORIES.map((c) => c.toLowerCase()),
      ...BASE_CATEGORIES.map((c) => c.toLowerCase())
    ]);
    return (customCategories || [])
      .map((c) => (typeof c === 'string' ? c : c?.name || '').trim())
      .filter((name) => name && !baseLower.has(name.toLowerCase()));
  }, [customCategories]);

  const dynamicAccessoryCategories = useMemo(
    () => [...ACCESSORY_CATEGORIES, ...customCategoryNames],
    [customCategoryNames]
  );

  const dynamicTabs = useMemo(
    () => ['All', ...BASE_CATEGORIES, ...customCategoryNames, 'Thread Sizes', 'Thread Brand & Colors'],
    [customCategoryNames]
  );

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2500);
  };

  // Form State for Accessories (Matching Demo 5) - Starts completely clean and blank
  const getEmptyAccessoryForm = (cat = 'Buttons') => ({
    id: isInline ? `ACC-${Date.now().toString().slice(-4)}` : '',
    name: '',
    category: cat,
    unit: ['Thread', 'Lace', 'Laces', 'Dori', 'Elastic'].includes(cat) ? 'Meter' : (cat === 'Beads & Sequins' ? 'Gram' : (CONTINUOUS_UNITS.includes(cat) ? 'Meter' : 'Piece')),
    piecesPerUnit: ['Lace', 'Laces', 'Button', 'Buttons', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(cat) ? '' : 1,
    maxBuffer: '',
    hsnCode: '',
    description: '',
    active: true,

    // Buttons
    buttonSizesList: [],
    buttonColorsList: [],
    variants: [],
    colors: [],

    // Lace
    laceSizeValue: '',
    laceSizeUnit: 'mm',
    laceSizesList: [],
    defaultShrinkage: '',
    fabricPerMeterLace: '',

    // Tassels
    tasselType: [],
    tasselSizesList: [],
    jobWorkRows: [],

    // Dori (Section 6.4)
    doriRequiredSize: '',
    doriUnit: 'Meter',
    doriFabricEntries: [{ fabricQuality: '', widthSizes: [], consumptions: {} }],

    // Elastic (Section 6.5) & Beads & Sequins (Section 6.6)
    fabricRows: [{ fabricQuality: '', fabricName: '', size: '', unit: cat === 'Beads & Sequins' ? 'Gram' : 'Meter', consumption: '' }],
    fabricEntries: [],

    // Thread (PDF Section 7.1 - 7.5): Start clean without hardcoded prefilled values
    threadSize: '',
    threadSizeCustom: '',
    threadPattern: '',
    metersPerMeterStitching: '',
    threadPerPiece: '',
    articlePlacements: [],
    stitchingArticles: [],
    consumptionPerPiece: {},
    consumptionPer100Pcs: {},
    processRemarks: ''
  });

  const [formData, setFormData] = useState(() => getEmptyAccessoryForm(initialCategory || 'Buttons'));
  const [laceSizeInput, setLaceSizeInput] = useState('');

  // Requirement 25: Duplicate names (including singular/plural forms) should not be allowed across Accessories
  const normalizeAccessoryKey = (raw) => {
    const clean = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!clean) return '';
    if (clean.length > 4 && clean.endsWith('ies')) return `${clean.slice(0, -3)}y`;
    if (clean.length > 4 && /(s|x|z|ch|sh)es$/.test(clean)) return clean.slice(0, -2);
    if (clean.length > 2 && clean.endsWith('s') && !clean.endsWith('ss')) return clean.slice(0, -1);
    return clean;
  };

  const isDuplicateAccessoryName = (name, excludeId = null) => {
    if (!name || typeof name !== 'string') return false;
    const targetKey = normalizeAccessoryKey(name);
    if (!targetKey) return false;
    return accessories.some(
      (a) => a && a.id !== excludeId && normalizeAccessoryKey(a.name) === targetKey
    );
  };

  const isNameDuplicate = Boolean(
    formData?.name &&
    formData.name.trim() &&
    isDuplicateAccessoryName(formData.name, formData.id)
  );

  const isSectionNameDuplicate = Boolean(
    sectionFormData?.name &&
    sectionFormData.name.trim() &&
    selectedAccessory &&
    isDuplicateAccessoryName(sectionFormData.name, selectedAccessory.id)
  );

  // Available target articles strictly synchronized with Article Master
  const availableTargetArticles = useMemo(() => {
    return (articlesList || []).filter((a) => a && a.active !== false);
  }, [articlesList]);

  // Ensure selected stitching articles strictly exist in Article Master (without force pre-selection)
  useEffect(() => {
    if (availableTargetArticles.length > 0) {
      const validNames = availableTargetArticles.map((a) => (a.name || '').toLowerCase().trim());
      setFormData((prev) => {
        const cur = Array.isArray(prev.stitchingArticles) ? prev.stitchingArticles : [];
        const filtered = cur.filter((name) => validNames.includes(String(name).toLowerCase().trim()));
        if (
          cur.length === filtered.length &&
          cur.every((val, idx) => val.toLowerCase().trim() === filtered[idx].toLowerCase().trim())
        ) {
          return prev;
        }
        return {
          ...prev,
          stitchingArticles: filtered
        };
      });

      setSectionFormData((prev) => {
        const cur = Array.isArray(prev.stitchingArticles) ? prev.stitchingArticles : [];
        const filtered = cur.filter((name) => validNames.includes(String(name).toLowerCase().trim()));
        if (
          cur.length === filtered.length &&
          cur.every((val, idx) => val.toLowerCase().trim() === filtered[idx].toLowerCase().trim())
        ) {
          return prev;
        }
        return {
          ...prev,
          stitchingArticles: filtered
        };
      });
    }
  }, [availableTargetArticles]);

  const handleAddCustomArticle = () => {
    const trimmed = (customArticleInput || '').trim();
    if (!trimmed) return;
    const formatted = autoCapitalizeWords(trimmed);
    const exists = articlesList.some(a => (a.name || '').toLowerCase() === formatted.toLowerCase());
    if (!exists) {
      const newArt = { id: `ART-custom-${Date.now()}`, name: formatted, icon: '👕' };
      setArticlesList(prev => [...prev, newArt]);
      try {
        const stored = getStoredData('erp_articles_v1', []) || [];
        if (!stored.some(a => (a.name || '').toLowerCase() === formatted.toLowerCase())) {
          const updated = [...stored, newArt];
          setStoredData('erp_articles_v1', updated);
          window.dispatchEvent(new Event('storage'));
          window.dispatchEvent(new CustomEvent('erp_articles_updated', { detail: updated }));
        }
      } catch (e) { }
    }

    setFormData(prev => {
      const current = Array.isArray(prev.stitchingArticles) ? prev.stitchingArticles : [];
      const currentPiece = { ...(prev.consumptionPerPiece || {}) };
      const currentCons = { ...(prev.consumptionPer100Pcs || {}) };
      return {
        ...prev,
        stitchingArticles: current.includes(formatted) ? current : [...current, formatted],
        consumptionPerPiece: {
          ...currentPiece,
          [formatted]: currentPiece[formatted] !== undefined ? currentPiece[formatted] : ''
        },
        consumptionPer100Pcs: {
          ...currentCons,
          [formatted]: currentCons[formatted] !== undefined ? currentCons[formatted] : ''
        }
      };
    });
    setCustomArticleInput('');
  };

  const handleAddLaceSize = () => {
    if (!laceSizeInput.trim()) return;
    const items = laceSizeInput.split(',').map((s) => s.trim()).filter(Boolean);
    const unit = formData.laceSizeUnit || 'mm';
    const newSizes = [...(formData.laceSizesList || [])];
    items.forEach((it) => {
      const formatted = it.endsWith('mm') || it.endsWith('cm') || it.endsWith('inch') || it.endsWith('"')
        ? it
        : `${it} ${unit}`;
      if (!newSizes.includes(formatted)) {
        newSizes.push(formatted);
      }
    });
    setFormData((prev) => ({
      ...prev,
      laceSizesList: newSizes,
      laceSizeValue: newSizes[0] ? parseFloat(newSizes[0]) || '' : ''
    }));
    setLaceSizeInput('');
  };

  const handleRemoveLaceSize = (idxToRemove) => {
    setFormData((prev) => ({
      ...prev,
      laceSizesList: (prev.laceSizesList || []).filter((_, i) => i !== idxToRemove)
    }));
  };

  // Modal State for Section 8
  const [threadSizeModal, setThreadSizeModal] = useState(false);
  const [threadSizeForm, setThreadSizeForm] = useState({
    id: '',
    brandName: '',
    packagingType: 'Reel',
    packagingTypeOther: '',
    piecesPerBox: '',
    threadLengthPerPiece: '',
    boxCapacity: '',
    cones: '',
    active: true
  });

  const [threadColorModal, setThreadColorModal] = useState(false);
  const [threadColorForm, setThreadColorForm] = useState({
    id: '',
    brandName: '',
    colorNumber: '',
    colorCode: '',
    active: true
  });

  const handleCategoryChange = (cat) => {
    setSelectedCategory(cat);
  };

  const handleAddNew = () => {
    const targetCat = dynamicTabs.includes(selectedCategory) && selectedCategory !== 'Thread Sizes' && selectedCategory !== 'Thread Brand & Colors' && selectedCategory !== 'All'
      ? (selectedCategory === 'Tassels' ? 'Tassel' : (selectedCategory === 'Buttons' ? 'Button' : selectedCategory))
      : 'Button';

    setFormData(getEmptyAccessoryForm(targetCat));
    setLaceSizeInput('');
    setIsCustomThreadSize(false);
    setIsCustomThreadUnit(false);
    setIsCreatingNew(true);
    setIsEditing(true);
    setIsModalEditMode(true);
    setSelectedAccessory(null);
  };

  const handleEditAccessory = (acc, forceEdit = false) => {
    const szList = acc.buttonSizesList?.length
      ? acc.buttonSizesList
      : (acc.buttonSizes ? acc.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : (acc.sizes?.length ? acc.sizes : (acc.size ? [acc.size] : [])));
    const clList = acc.buttonColorsList?.length
      ? acc.buttonColorsList
      : (acc.buttonColors ? acc.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : (acc.colors?.length ? acc.colors : (acc.color ? [acc.color] : [])));

    const laceList = acc.laceSizesList?.length
      ? acc.laceSizesList
      : (acc.laceSize ? acc.laceSize.split(',').map((s) => s.trim()).filter(Boolean) : (acc.sizes?.length ? acc.sizes : (acc.laceSizeValue ? [`${acc.laceSizeValue} ${acc.laceSizeUnit || 'mm'}`] : [])));

    const isCustomSz = Boolean(acc.threadSize && !THREAD_SIZE_OPTIONS.includes(acc.threadSize) && !(threadSizes || []).some(ts => {
      const label = `${ts.brandName ? ts.brandName + ' - ' : ''}${ts.packagingType || 'Reel'}${ts.threadLengthPerPiece ? ` (${ts.threadLengthPerPiece}m)` : ''}`;
      return ts.id === acc.threadSize || label === acc.threadSize;
    }));
    const isCustomU = Boolean(acc.unit && !THREAD_UNIT_OPTIONS.includes(acc.unit));
    setIsCustomThreadSize(isCustomSz);
    setIsCustomThreadUnit(isCustomU);
    setLaceSizeInput('');

    setFormData({
      ...acc,
      name: acc.name || '',
      category: acc.category || 'Buttons',
      laceSizesList: laceList,
      laceSizeValue: acc.laceSizeValue !== undefined ? acc.laceSizeValue : (acc.laceSize ? parseFloat(acc.laceSize) || '' : ''),
      laceSizeUnit: acc.laceSizeUnit || (acc.laceSize && acc.laceSize.includes('cm') ? 'cm' : (acc.laceSize && acc.laceSize.includes('inch') ? 'inch' : 'mm')),
      defaultShrinkage: acc.defaultShrinkage || '',
      fabricPerMeterLace: acc.fabricPerMeterLace || '',
      sizeValue: acc.sizeValue !== undefined ? acc.sizeValue : (acc.threadSize ? parseFloat(acc.threadSize) || '' : ''),
      sizeUnit: acc.sizeUnit || 'mm',
      unit: acc.unit || (['Thread', 'Lace', 'Laces', 'Dori', 'Elastic'].includes(acc.category) ? 'Meter' : (acc.category === 'Beads & Sequins' ? 'Gram' : (CONTINUOUS_UNITS.includes(acc.category) ? 'Meter' : 'Piece'))),
      piecesPerUnit: ['Lace', 'Laces', 'Button', 'Buttons', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(acc.category) ? '' : (acc.piecesPerUnit !== undefined && acc.piecesPerUnit !== '' ? acc.piecesPerUnit : 1),
      threadPattern: acc.threadPattern || '',
      threadSize: acc.threadSize || acc.size || '',
      threadSizeCustom: acc.threadSizeCustom || '',
      articlePlacements: acc.articlePlacements || [],
      metersPerMeterStitching: acc.metersPerMeterStitching !== undefined ? acc.metersPerMeterStitching : '',
      stitchingArticles: Array.isArray(acc.stitchingArticles) && acc.stitchingArticles.length > 0
        ? acc.stitchingArticles
        : (typeof acc.stitchingArticles === 'string' && acc.stitchingArticles.trim()
          ? acc.stitchingArticles.split(',').map(s => s.trim()).filter(Boolean)
          : (acc.consumptionPer100Pcs && typeof acc.consumptionPer100Pcs === 'object' && Object.keys(acc.consumptionPer100Pcs).length > 0
            ? Object.keys(acc.consumptionPer100Pcs)
            : (acc.threadPattern === 'Stitching' ? ['Kurta'] : []))),
      consumptionPerPiece: (acc.consumptionPerPiece && typeof acc.consumptionPerPiece === 'object')
        ? acc.consumptionPerPiece
        : (acc.consumptionPer100Pcs && typeof acc.consumptionPer100Pcs === 'object' && Object.keys(acc.consumptionPer100Pcs).length > 0
          ? Object.fromEntries(Object.entries(acc.consumptionPer100Pcs).map(([k, v]) => [k, Number(v) / 100]))
          : (acc.threadPattern === 'Stitching' ? (acc.threadPerPiece ? { Kurta: acc.threadPerPiece } : {}) : {})),
      consumptionPer100Pcs: (acc.consumptionPer100Pcs && typeof acc.consumptionPer100Pcs === 'object' && !Array.isArray(acc.consumptionPer100Pcs))
        ? acc.consumptionPer100Pcs
        : (acc.threadPattern === 'Stitching' ? (acc.threadPerPiece ? { Kurta: Number(acc.threadPerPiece) * 100 } : {}) : {}),
      threadPerPiece: acc.threadPerPiece !== undefined && acc.threadPerPiece !== '' ? acc.threadPerPiece : '',
      processRemarks: acc.processRemarks || '',
      tasselType: parseTasselTypes(acc.tasselType),
      tasselSizesList: acc.tasselSizesList?.length
        ? acc.tasselSizesList
        : (acc.tasselSizes ? acc.tasselSizes.split(',').map(s => s.trim()).filter(Boolean) : (acc.sizes?.length ? acc.sizes : (acc.size ? acc.size.split(',').map(s => s.trim()).filter(Boolean) : (acc.jobWorkRows?.length ? acc.jobWorkRows.map(r => r.size).filter(Boolean) : [])))),
      jobWorkRows: (acc.jobWorkRows && acc.jobWorkRows.length > 0)
        ? acc.jobWorkRows
        : [],
      doriRequiredSize: acc.doriRequiredSize || acc.requiredSize || acc.size || '',
      doriUnit: acc.doriUnit || acc.unit || 'Meter',
      doriFabricEntries: (acc.doriFabricEntries && acc.doriFabricEntries.length > 0)
        ? acc.doriFabricEntries
        : (acc.category === 'Dori' && acc.fabricEntries && acc.fabricEntries.length > 0
          ? acc.fabricEntries
          : [{ fabricQuality: '', widthSizes: [], consumptions: {} }]),
      fabricRows: (acc.fabricRows && acc.fabricRows.length > 0)
        ? acc.fabricRows
        : (acc.fabricEntries && acc.fabricEntries.length > 0 && acc.category !== 'Dori'
          ? acc.fabricEntries
          : [{ fabricQuality: '', fabricName: '', size: acc.requiredSize || '', unit: acc.category === 'Beads & Sequins' ? 'Gram' : 'Meter', consumption: acc.fabricConsumption || '' }]),
      buttonSizesList: szList,
      buttonColorsList: clList,
      variants: acc.variants || szList,
      colors: acc.colors || clList
    });
    setIsCreatingNew(false);
    setIsEditing(true);
    setIsModalEditMode(forceEdit);
  };

  const handleDeleteAccessory = (accId) => {
    if (!window.confirm('Are you sure you want to delete this accessory?')) return;
    const updated = accessories.filter((a) => a.id !== accId);
    setAccessories(updated);
    setStoredData('erp_accessories_master_v1', updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('erp_accessories_master_updated', { detail: updated }));
    }
    showToast('Accessory deleted');
  };

  const saveAccessory = (e) => {
    e?.preventDefault();
    if (!formData.name.trim()) {
      alert('Accessory Name is required');
      return;
    }

    const capitalizedName = formData.name.replace(/\b\w/g, (c) => c.toUpperCase()).trim();

    // Requirement 25: Prevent duplicate names across accessories
    if (isDuplicateAccessoryName(capitalizedName, formData.id)) {
      alert(`Duplicate Error: An accessory with the name "${capitalizedName}" already exists. Duplicate names are not allowed across Accessories.`);
      showToast(`Accessory name "${capitalizedName}" already exists!`, 'error');
      return;
    }

    const accObj = {
      ...formData,
      buttonSizes: (formData.buttonSizesList || []).join(', '),
      buttonColors: (formData.buttonColorsList || []).join(', '),
      buttonSizesList: formData.buttonSizesList || [],
      buttonColorsList: formData.buttonColorsList || [],
      variants: formData.variants || formData.buttonSizesList || [],
      colors: formData.colors || formData.buttonColorsList || [],
      laceSizesList: formData.laceSizesList || [],
      laceSize: (formData.laceSizesList && formData.laceSizesList.length > 0)
        ? formData.laceSizesList.join(', ')
        : (formData.laceSizeValue ? `${formData.laceSizeValue} ${formData.laceSizeUnit || 'mm'}` : (formData.laceSize || '')),
      sizes: (formData.category === 'Tassel' || formData.category === 'Tassels')
        ? (formData.tasselSizesList || [])
        : ((formData.laceSizesList && formData.laceSizesList.length > 0) ? formData.laceSizesList : (formData.sizes || [])),
      jobWorkRows: (formData.category === 'Tassel' || formData.category === 'Tassels') ? (formData.jobWorkRows || []) : [],
      metersPerMeterStitching: (formData.metersPerMeterStitching !== undefined && formData.metersPerMeterStitching !== '') ? formData.metersPerMeterStitching : '',
      threadPerPiece: (formData.category === 'Thread' && formData.threadPattern === 'Stitching')
        ? (formData.consumptionPerPiece?.[(formData.stitchingArticles || [])[0]] || formData.threadPerPiece || '')
        : ((formData.threadPerPiece !== undefined && formData.threadPerPiece !== '') ? (parseFloat(formData.threadPerPiece) || 0) : ''),
      articlePlacements: formData.articlePlacements || [],
      stitchingArticles: Array.isArray(formData.stitchingArticles) && formData.stitchingArticles.length > 0
        ? formData.stitchingArticles
        : (formData.category === 'Thread' && formData.threadPattern === 'Stitching' ? ['Kurta'] : []),
      consumptionPerPiece: formData.consumptionPerPiece || {},
      consumptionPer100Pcs: (formData.category === 'Thread' && formData.threadPattern === 'Stitching')
        ? (formData.consumptionPer100Pcs && Object.keys(formData.consumptionPer100Pcs).length > 0
          ? formData.consumptionPer100Pcs
          : Object.fromEntries((formData.stitchingArticles || []).filter(art => formData.consumptionPerPiece?.[art]).map(art => [art, (Number(formData.consumptionPerPiece[art]) * 100)])))
        : ((formData.consumptionPer100Pcs && typeof formData.consumptionPer100Pcs === 'object') ? formData.consumptionPer100Pcs : {}),
      doriRequiredSize: formData.doriRequiredSize || formData.size || '',
      doriUnit: formData.doriUnit || formData.unit || 'Meter',
      doriFabricEntries: formData.doriFabricEntries || [],
      fabricRows: formData.fabricRows || [],
      fabricEntries: formData.category === 'Dori'
        ? (formData.doriFabricEntries || [])
        : (formData.fabricRows || []),
      name: capitalizedName,
      id: formData.id || `ACC-${Date.now().toString().slice(-4)}`
    };

    let updated;
    if (accessories.some((a) => a.id === accObj.id)) {
      updated = accessories.map((a) => (a.id === accObj.id ? accObj : a));
      showToast(`Accessory "${accObj.name}" updated`);
    } else {
      updated = [accObj, ...accessories];
      showToast(`Accessory "${accObj.name}" created`);
    }

    setAccessories(updated);
    setStoredData('erp_accessories_master_v1', updated);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('erp_accessories_master_updated', { detail: updated }));
    }

    if (isInline && onSaveInline) {
      onSaveInline(accObj);
      return;
    }

    // Return straight to accessories grid
    setSelectedAccessory(null);
    setIsEditing(false);
    setIsCreatingNew(false);
    setIsModalEditMode(false);
    setEditingSection(null);
  };

  // Section 11.2 & 11.5 Section-wise Save in View Mode
  const saveAccessorySection = (secName) => {
    if (!selectedAccessory) return;
    const updated = {
      ...selectedAccessory,
      ...sectionFormData,
      tasselType: (selectedAccessory.category === 'Tassel' || selectedAccessory.category === 'Tassels')
        ? (Array.isArray(sectionFormData.tasselType)
          ? sectionFormData.tasselType.join(', ')
          : (sectionFormData.tasselType || selectedAccessory.tasselType || ''))
        : (selectedAccessory.tasselType || ''),
      tasselSizesList: (selectedAccessory.category === 'Tassel' || selectedAccessory.category === 'Tassels')
        ? (sectionFormData.tasselSizesList || selectedAccessory.tasselSizesList || [])
        : (selectedAccessory.tasselSizesList || []),
      size: (selectedAccessory.category === 'Tassel' || selectedAccessory.category === 'Tassels')
        ? ((sectionFormData.tasselSizesList || []).join(', ') || sectionFormData.size || selectedAccessory.size || '')
        : (sectionFormData.size || selectedAccessory.size || ''),
      jobWorkRows: (selectedAccessory.category === 'Tassel' || selectedAccessory.category === 'Tassels')
        ? (sectionFormData.jobWorkRows || selectedAccessory.jobWorkRows || [])
        : (selectedAccessory.jobWorkRows || []),
      buttonSizes: sectionFormData.buttonSizesList ? sectionFormData.buttonSizesList.join(', ') : selectedAccessory.buttonSizes,
      buttonColors: sectionFormData.buttonColorsList ? sectionFormData.buttonColorsList.join(', ') : selectedAccessory.buttonColors,
      buttonSizesList: sectionFormData.buttonSizesList || selectedAccessory.buttonSizesList || [],
      buttonColorsList: sectionFormData.buttonColorsList || selectedAccessory.buttonColorsList || [],
      laceSizesList: sectionFormData.laceSizesList || selectedAccessory.laceSizesList || [],
      laceSize: (sectionFormData.laceSizesList && sectionFormData.laceSizesList.length > 0)
        ? sectionFormData.laceSizesList.join(', ')
        : (sectionFormData.laceSize || selectedAccessory.laceSize),
      sizes: sectionFormData.laceSizesList || sectionFormData.buttonSizesList || selectedAccessory.sizes || [],
      lastModified: new Date().toISOString()
    };
    if (sectionFormData.name) {
      const cleanSecName = sectionFormData.name.replace(/\b\w/g, (c) => c.toUpperCase()).trim();
      if (!cleanSecName) {
        alert('Accessory Name is required');
        return;
      }
      if (isDuplicateAccessoryName(cleanSecName, selectedAccessory.id)) {
        alert(`Duplicate Error: An accessory with the name "${cleanSecName}" already exists. Duplicate names are not allowed across Accessories.`);
        showToast(`Accessory name "${cleanSecName}" already exists!`, 'error');
        return;
      }
      updated.name = cleanSecName;
    }

    const updatedList = accessories.map((a) => (a.id === updated.id ? updated : a));
    setAccessories(updatedList);
    setStoredData('erp_accessories_master_v1', updatedList);
    setSelectedAccessory(updated);
    setEditingSection(null);
    showToast(`Accessory ${secName.toUpperCase()} section saved`);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('erp_accessories_master_updated', { detail: updatedList }));
    }
  };

  // Section 8.1 Intelligent Procurement Suggestion Engine (Page 14 & 22)
  const calculateThreadProcurement = (metres) => {
    const req = parseFloat(metres) || 0;
    if (req <= 0) return null;

    const results = [];
    threadSizes.forEach((tsz) => {
      const pieceLen = parseFloat(tsz.threadLengthPerPiece) || 20;
      const pcsPerBox = parseInt(tsz.piecesPerBox) || 1;
      const boxTotalLen = pcsPerBox * pieceLen;

      if (tsz.packagingType === 'Cone') {
        const conesNeeded = Math.ceil(req / pieceLen);
        const totalYield = conesNeeded * pieceLen;
        results.push({
          type: 'Cones',
          brand: tsz.brandName,
          text: `Order ${conesNeeded} Cone(s) of ${pieceLen}m (${tsz.brandName})`,
          totalMetres: totalYield,
          surplus: totalYield - req,
          optimal: totalYield >= req && (totalYield - req) < pieceLen
        });
      } else {
        const boxesNeeded = Math.ceil(req / boxTotalLen);
        const totalYield = boxesNeeded * boxTotalLen;
        results.push({
          type: 'Boxes',
          brand: tsz.brandName,
          text: `Order ${boxesNeeded} Box(es) of ${pcsPerBox} reels (${boxTotalLen}m/box, ${tsz.brandName})`,
          totalMetres: totalYield,
          surplus: totalYield - req,
          optimal: totalYield >= req && (totalYield - req) < boxTotalLen
        });
      }
    });

    results.sort((a, b) => a.surplus - b.surplus);
    return results;
  };

  // Filtered Accessories
  const filteredAccessories = useMemo(() => {
    return accessories.filter((acc) => {
      const matchCat =
        selectedCategory === 'All' ||
        selectedCategory === 'Thread Sizes' ||
        selectedCategory === 'Thread Brand & Colors' ||
        matchesCategory(acc.category, selectedCategory);

      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        (acc.name && acc.name.toLowerCase().includes(q)) ||
        (acc.category && acc.category.toLowerCase().includes(q)) ||
        (acc.subType && acc.subType.toLowerCase().includes(q)) ||
        (acc.color && acc.color.toLowerCase().includes(q)) ||
        (acc.size && acc.size.toLowerCase().includes(q)) ||
        (acc.hsnCode && acc.hsnCode.toLowerCase().includes(q));

      return matchCat && matchSearch;
    });
  }, [accessories, selectedCategory, searchQuery]);

  return (
    <div className={isInline ? '' : 'p-4'} style={isInline ? undefined : { backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      {!isInline && (
        <>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className="position-fixed top-0 end-0 p-3"
          style={{ zIndex: 1100, transform: 'translateY(10px)' }}
        >
          <div className="toast show align-items-center text-white bg-dark border-0 rounded-3 shadow px-3 py-2">
            <div className="d-flex align-items-center gap-2">
              <i className="ti ti-check text-success"></i>
              <span className="small fw-medium">{toastMessage}</span>
            </div>
          </div>
        </div>
      )}

      {/* Top Header & Search Bar (Matching Image 2 & Section 11.1) */}
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-3">
        {/* Search Bar */}
        <div className="position-relative" style={{ minWidth: '280px', maxWidth: '380px', flex: 1 }}>
          <i
            className="ti ti-search text-muted"
            style={{
              position: 'absolute',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: '15px',
              pointerEvents: 'none',
              zIndex: 2
            }}
          ></i>
          <input
            type="text"
            className="form-control rounded-pill bg-white search-input-integrated"
            placeholder="Search accessories, sub types, HSN..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ borderColor: '#cbd5e1', fontSize: '13.5px', height: '40px', paddingLeft: '44px' }}
          />
          {searchQuery && (
            <button
              type="button"
              className="btn btn-sm btn-link position-absolute top-50 end-0 translate-middle-y me-2 text-muted p-0 text-decoration-none"
              onClick={() => setSearchQuery('')}
            >
              &times;
            </button>
          )}
        </div>

        {/* Category Dropdown & Add Button */}
        <div className="d-flex align-items-center gap-2">
          <div
            className="d-flex align-items-center bg-white border rounded-pill px-3 py-1.5 shadow-xs"
            style={{ borderColor: '#cbd5e1', height: '40px' }}
          >
            <span
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: '#9333ea',
                display: 'inline-block',
                marginRight: '8px'
              }}
            />
            <select
              className="form-select border-0 bg-transparent p-0 pe-3 fw-semibold text-dark"
              style={{ boxShadow: 'none', cursor: 'pointer', fontSize: '13.5px', outline: 'none' }}
              value={selectedCategory}
              onChange={(e) => handleCategoryChange(e.target.value)}
            >
              {dynamicTabs.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {!isEditing && selectedCategory !== 'Thread Sizes' && selectedCategory !== 'Thread Brand & Colors' && (
            <button
              className="btn btn-primary d-flex align-items-center gap-2 rounded-pill px-3.5 py-2 fw-semibold"
              onClick={handleAddNew}
              style={{ height: '40px', fontSize: '13px' }}
            >
              <i className="ti ti-plus"></i> Add New Accessory
            </button>
          )}

          {selectedCategory === 'Thread Sizes' && (
            <button
              className="btn btn-primary d-flex align-items-center gap-2 rounded-pill px-3.5 py-2 fw-semibold"
              onClick={() => {
                setThreadSizeForm({
                  id: `TSZ-${String(threadSizes.length + 1).padStart(3, '0')}`,
                  brandName: '',
                  packagingType: 'Reel',
                  packagingTypeOther: '',
                  piecesPerBox: 15,
                  threadLengthPerPiece: 20,
                  boxCapacity: 300,
                  cones: 0,
                  active: true
                });
                setThreadSizeModal(true);
              }}
              style={{ height: '40px', fontSize: '13px' }}
            >
              <i className="ti ti-plus"></i> Add Thread Size
            </button>
          )}

          {selectedCategory === 'Thread Brand & Colors' && (
            <button
              className="btn btn-primary d-flex align-items-center gap-2 rounded-pill px-3.5 py-2 fw-semibold"
              onClick={() => {
                setThreadColorForm({
                  id: `TBC-${String(threadColors.length + 1).padStart(3, '0')}`,
                  brandName: 'Coats Astra',
                  colorNumber: '',
                  colorCode: '#2e37a4',
                  active: true
                });
                setThreadColorModal(true);
              }}
              style={{ height: '40px', fontSize: '13px' }}
            >
              <i className="ti ti-plus"></i> Add Thread Color
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="d-flex gap-2 mb-4 overflow-auto pb-2">
        {dynamicTabs.map((cat) => {
          const isThreadTab = cat === 'Thread Sizes' || cat === 'Thread Brand & Colors';
          const count = cat === 'All'
            ? accessories.length
            : !isThreadTab
              ? accessories.filter(a => matchesCategory(a.category, cat)).length
              : null;
          return (
            <button
              key={cat}
              className={`btn rounded-4 px-3.5 py-2 fw-semibold transition ${selectedCategory === cat ? 'btn-primary shadow-sm' : 'btn-white border text-secondary bg-white'
                }`}
              onClick={() => handleCategoryChange(cat)}
              style={{ fontSize: '13px', whiteSpace: 'nowrap' }}
            >
              {cat} {count !== null ? `(${count})` : ''}
            </button>
          );
        })}
      </div>
        </>
      )}

      {/* ========================================================================= */}
      {/* ========================================================================= */}
      {/* EDIT / ADD FORM MODAL FOR ACCESSORIES (THEME-WISE PRECLINIC ERP REPLICA)  */}
      {/* ========================================================================= */}
      {isEditing && (
        <div
          className="modal show d-block"
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            zIndex: 1060,
            overflowY: 'auto'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              if (isInline && onCloseInline) {
                onCloseInline();
              } else {
                setIsEditing(false);
              }
            }
          }}
        >
          <div className="modal-dialog modal-dialog-centered" style={{ maxWidth: '620px', width: '100%' }}>
            <div className="modal-content shadow-lg border-0 rounded-4 bg-white overflow-hidden">
              {/* Modal Header */}
              <div className="modal-header border-bottom py-3 px-4 d-flex justify-content-between align-items-center bg-white">
                <h5 className="modal-title fw-bold text-dark mb-0 fs-18">
                  {isCreatingNew
                    ? 'New Accessory'
                    : (isModalEditMode ? 'Edit Accessory' : `Accessory: ${formData.name || ''}`)}
                </h5>
                <div className="d-flex align-items-center gap-2">
                  {!isCreatingNew && (
                    !isModalEditMode ? (
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm rounded-3 px-3 fw-semibold d-flex align-items-center gap-1.5"
                        onClick={() => setIsModalEditMode(true)}
                      >
                        <i className="ti ti-edit"></i>
                        <span>Edit</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-light border text-secondary btn-sm rounded-3 px-3 fw-semibold d-flex align-items-center gap-1.5"
                        onClick={() => setIsModalEditMode(false)}
                      >
                        <i className="ti ti-eye"></i>
                        <span>View Mode</span>
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    className="btn-close shadow-none"
                    onClick={() => {
                      if (isInline && onCloseInline) {
                        onCloseInline();
                      } else {
                        setIsEditing(false);
                        setIsModalEditMode(false);
                      }
                    }}
                    aria-label="Close"
                  ></button>
                </div>
              </div>

              <form onSubmit={saveAccessory}>
                <div className="modal-body p-4" style={{ maxHeight: 'calc(85vh - 130px)', overflowY: 'auto' }}>
                  <fieldset disabled={!isModalEditMode} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                    {/* Row 1: Accessory Name & Category */}
                    <div className="row g-3 mb-3">
                      <div className="col-md-6">
                        <label className="form-label fw-semibold text-dark small mb-1.5">
                          Accessory name <span className="text-danger">*</span>
                        </label>
                        <input
                          type="text"
                          className={`form-control ${isNameDuplicate ? 'is-invalid border-danger' : ''}`}
                          required
                          placeholder="e.g. Shell Button, Metallic Lace"
                          value={formData.name || ''}
                          onChange={(e) => setFormData({ ...formData, name: autoCapitalizeWords(e.target.value) })}
                          style={{ height: '42px', borderRadius: '8px' }}
                        />
                        {isNameDuplicate && (
                          <div className="invalid-feedback d-block text-danger fw-semibold small mt-1">
                            <i className="ti ti-alert-circle me-1"></i>
                            Duplicate name not allowed: An accessory named &quot;{formData.name.trim()}&quot; already exists.
                          </div>
                        )}
                      </div>
                      <div className="col-md-6">
                        <label className="form-label fw-semibold text-dark small mb-1.5">
                          Category <span className="text-danger">*</span>
                        </label>
                        <select
                          className="form-select"
                          value={formData.category === 'Buttons' ? 'Button' : (formData.category === 'Tassels' ? 'Tassel' : formData.category)}
                          onChange={(e) => {
                            const cat = e.target.value;
                            setFormData({
                              ...formData,
                              category: cat,
                              unit: ['Thread', 'Lace', 'Laces', 'Dori', 'Elastic'].includes(cat) ? 'Meter' : (cat === 'Beads & Sequins' ? 'Gram' : (CONTINUOUS_UNITS.includes(cat) ? 'Meter' : 'Piece')),
                              piecesPerUnit: ['Lace', 'Laces', 'Button', 'Buttons', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(cat) ? '' : (formData.piecesPerUnit || 1),
                              fabricRows: (!formData.fabricRows || formData.fabricRows.length === 0)
                                ? [{ fabricName: '', fabricQuality: '', size: '', unit: cat === 'Beads & Sequins' ? 'Gram' : 'Meter', consumption: '' }]
                                : formData.fabricRows,
                              doriFabricEntries: (!formData.doriFabricEntries || formData.doriFabricEntries.length === 0)
                                ? [{ fabricQuality: '', widthSizes: [], consumptions: {} }]
                                : formData.doriFabricEntries
                            });
                          }}
                          style={{ height: '42px', borderRadius: '8px' }}
                        >
                          {dynamicAccessoryCategories.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* ============================================================== */}
                    {/* CATEGORY 1: BUTTON / BUTTONS                                   */}
                    {/* ============================================================== */}
                    {(formData.category === 'Button' || formData.category === 'Buttons') && (
                      <>
                        <div className="mb-3">
                          <label className="form-label fw-semibold text-dark small mb-1.5">Unit</label>
                          <select
                            className="form-select"
                            value={formData.unit || 'Piece'}
                            onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                            style={{ height: '42px', borderRadius: '8px' }}
                          >
                            {ACCESSORY_UNITS.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </div>
                        <div className="mb-3">
                          <TagInput
                            label="Button variants (sizes, e.g. 18L, 20L, 22L)"
                            tags={formData.variants?.length ? formData.variants : (formData.buttonSizesList || [])}
                            onChange={(newTags) => setFormData({ ...formData, variants: newTags, buttonSizesList: newTags })}
                            placeholder="Type a value, press Enter"
                            disabled={!isModalEditMode}
                          />
                        </div>
                        <div className="mb-3">
                          <TagInput
                            label="Button colors"
                            tags={formData.colors?.length ? formData.colors : (formData.buttonColorsList || [])}
                            onChange={(newTags) => setFormData({ ...formData, colors: newTags, buttonColorsList: newTags })}
                            placeholder="Type a value, press Enter"
                            disabled={!isModalEditMode}
                          />
                        </div>
                      </>
                    )}

                    {/* ============================================================== */}
                    {/* CATEGORY 2: LACE (SCREENSHOT 1)                                */}
                    {/* ============================================================== */}
                    {(formData.category === 'Lace' || formData.category === 'Laces') && (
                      <>
                        <div className="mb-3">
                          <TagInput
                            label="Lace variants (sizes, e.g. 10 mm, 20 mm, 1 inch)"
                            tags={formData.variants?.length ? formData.variants : (formData.laceSizesList || [])}
                            onChange={(newTags) => setFormData({ ...formData, variants: newTags, laceSizesList: newTags })}
                            placeholder="Type a value, press Enter"
                            suggestions={['10 mm', '15 mm', '20 mm', '25 mm', '30 mm', '40 mm', '50 mm', '1 inch']}
                            disabled={!isModalEditMode}
                          />
                        </div>

                        <div className="row g-3 mb-3">
                          <div className="col-md-7">
                            <label className="form-label fw-semibold text-dark small mb-1.5">Ordering unit</label>
                            <select
                              className="form-select"
                              value={formData.unit || 'Meter'}
                              onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                              style={{ height: '42px', borderRadius: '8px' }}
                            >
                              {CONTINUOUS_UNITS.map((u) => (
                                <option key={u} value={u}>{u}</option>
                              ))}
                            </select>
                          </div>
                          <div className="col-md-5">
                            <label className="form-label fw-semibold text-dark small mb-1.5">Default shrinkage (%)</label>
                            <input
                              type="number"
                              className="form-control"
                              placeholder="e.g. 2"
                              value={formData.defaultShrinkage ?? ''}
                              onChange={(e) => setFormData({ ...formData, defaultShrinkage: e.target.value })}
                              style={{ height: '42px', borderRadius: '8px' }}
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {/* ============================================================== */}
                    {/* CATEGORY 3: TASSEL (SCREENSHOT 2 & DEMO)                       */}
                    {/* ============================================================== */}
                    {(formData.category === 'Tassel' || formData.category === 'Tassels') && (
                      <>
                        <div className="row g-3 mb-3">
                          <div className="col-md-7">
                            <label className="form-label fw-semibold text-dark small mb-1.5">
                              Tassel Type <span className="text-danger">*</span>
                            </label>
                            <TasselTypeMultiSelect
                              value={formData.tasselType || []}
                              onChange={(val) => setFormData({ ...formData, tasselType: val })}
                            />
                          </div>
                          <div className="col-md-5">
                            <label className="form-label fw-semibold text-dark small mb-1.5">Unit</label>
                            <select
                              className="form-select"
                              value={formData.unit || 'Piece'}
                              onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                              style={{ height: '42px', borderRadius: '8px' }}
                            >
                              {ACCESSORY_UNITS.map((u) => (
                                <option key={u} value={u}>{u}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {hasTasselType(formData.tasselType, 'Ready Made') && (
                          <div className="mb-3">
                            <TagInput
                              label="Size / Length (Enter Multiple Sizes)"
                              placeholder="Type a size (e.g. 2 INCH, 3 INCH, MEDIUM) and press Enter"
                              tags={formData.tasselSizesList?.length ? formData.tasselSizesList : (formData.size ? formData.size.split(',').map(s => s.trim()).filter(Boolean) : [])}
                              onChange={(newTags) => {
                                const existingRows = formData.jobWorkRows || [];
                                const updatedRows = newTags.map((sz) => {
                                  const found = existingRows.find((r) => (r.size || '').trim().toLowerCase() === sz.trim().toLowerCase());
                                  return found ? found : { size: sz, threadConsumption: '' };
                                });
                                setFormData({
                                  ...formData,
                                  tasselSizesList: newTags,
                                  size: newTags.join(', '),
                                  sizes: newTags,
                                  jobWorkRows: updatedRows
                                });
                              }}
                            />
                            <div className="form-text small text-muted" style={{ marginTop: '-8px', fontSize: '11.5px' }}>
                              Type size and press <kbd>Enter</kbd> or comma. Multiple sizes supported.
                            </div>
                          </div>
                        )}

                        {hasTasselType(formData.tasselType, 'Job Work') && (() => {
                          const isBoth = hasTasselType(formData.tasselType, 'Ready Made');
                          const rows = (formData.jobWorkRows && formData.jobWorkRows.length > 0)
                            ? formData.jobWorkRows
                            : [{ size: '', threadConsumption: '' }];

                          return (
                            <div className="p-3 bg-light rounded-3 border mb-3">
                              <div className="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-2">
                                <div>
                                  <span className="fw-semibold text-dark small d-flex align-items-center gap-1.5">
                                    <i className="ti ti-needle-thread text-primary"></i>
                                    Job Work - Size &amp; Thread Consumption:
                                  </span>
                                  <div className="text-muted fs-11 mt-0.5">
                                    {isBoth
                                      ? 'Unified: Sizes entered above automatically map here for Thread Consumption.'
                                      : 'Thread consumption required per piece for each size.'}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-outline-primary rounded-2 px-2 py-1 small fw-semibold"
                                  onClick={() => {
                                    setFormData({
                                      ...formData,
                                      jobWorkRows: [...rows, { size: '', threadConsumption: '' }]
                                    });
                                  }}
                                >
                                  <i className="ti ti-plus me-1"></i> Add Size Row
                                </button>
                              </div>

                              {rows.map((r, i) => (
                                <div key={i} className="row g-2 align-items-center mb-2">
                                  <div className="col-5">
                                    <label className="form-label text-muted fs-11 mb-1">Size / Length</label>
                                    <input
                                      type="text"
                                      className="form-control form-control-sm bg-white"
                                      placeholder="e.g. 2 INCH / MEDIUM"
                                      value={r.size || ''}
                                      onChange={(e) => {
                                        const val = autoCapitalizeWords(e.target.value);
                                        const nextRows = [...rows];
                                        nextRows[i] = { ...(nextRows[i] || {}), size: val };

                                        const validSizes = nextRows.map(row => (row.size || '').trim()).filter(Boolean);
                                        setFormData({
                                          ...formData,
                                          jobWorkRows: nextRows,
                                          tasselSizesList: validSizes,
                                          size: validSizes.join(', '),
                                          sizes: validSizes
                                        });
                                      }}
                                    />
                                  </div>
                                  <div className="col-5">
                                    <label className="form-label text-muted fs-11 mb-1">Thread Consumption</label>
                                    <input
                                      type="text"
                                      className="form-control form-control-sm bg-white"
                                      placeholder="e.g. 15m / pc"
                                      value={r.threadConsumption || ''}
                                      onChange={(e) => {
                                        const nextRows = [...rows];
                                        nextRows[i] = { ...(nextRows[i] || {}), threadConsumption: e.target.value };
                                        setFormData({ ...formData, jobWorkRows: nextRows });
                                      }}
                                    />
                                  </div>
                                  <div className="col-2 text-end pt-3">
                                    {rows.length > 1 && (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-light text-danger p-1"
                                        onClick={() => {
                                          const nextRows = rows.filter((_, idx) => idx !== i);
                                          const validSizes = nextRows.map(row => (row.size || '').trim()).filter(Boolean);
                                          setFormData({
                                            ...formData,
                                            jobWorkRows: nextRows,
                                            tasselSizesList: validSizes,
                                            size: validSizes.join(', '),
                                            sizes: validSizes
                                          });
                                        }}
                                        title="Remove row"
                                      >
                                        <i className="ti ti-trash fs-6"></i>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          );
                        })()}

                        {!hasTasselType(formData.tasselType, 'Ready Made') && !hasTasselType(formData.tasselType, 'Job Work') && (
                          <div className="text-muted small p-3 text-center bg-light rounded-3 border border-dashed mb-3">
                            <i className="ti ti-info-circle me-1 text-primary"></i>
                            Please select <strong>Ready Made</strong>, <strong>Job Work</strong>, or both to configure specifications.
                          </div>
                        )}
                      </>
                    )}

                    {/* ============================================================== */}
                    {/* CATEGORY 4: THREAD CONFIGURATION (PDF SECTION 7.1 - 7.5)       */}
                    {/* ============================================================== */}
                    {formData.category === 'Thread' && (() => {
                      const isKanthaCouching = formData.threadPattern === 'Kantha' || formData.threadPattern === 'Couching';
                      const isStitching = formData.threadPattern === 'Stitching';
                      const isProcessOnly = formData.threadPattern === 'Button Tacking' || formData.threadPattern === 'Handwork';

                      return (
                        <>
                          {/* 7.1 Base Thread Configuration (Data Structure) */}
                          <div className="card p-3 rounded-3 mb-3 border bg-white shadow-2xs" style={{ borderColor: '#e2e8f0' }}>
                            <div className="fw-bold text-dark fs-14 mb-2.5 d-flex align-items-center gap-2">
                              <i className="ti ti-needle-thread text-primary"></i>
                              <span>Base Thread Configuration</span>
                            </div>

                            <div className="mb-2.5">
                              {/* Unit (Dropdown with Other - Default: Meter) */}
                              <label className="form-label fw-semibold text-dark small mb-1">
                                Unit <span className="text-danger">*</span>
                              </label>
                              {isCustomThreadUnit ? (
                                <div className="input-group input-group-sm">
                                  <input
                                    type="text"
                                    className="form-control form-control-sm bg-white fw-bold"
                                    placeholder="Type custom unit..."
                                    autoFocus
                                    value={formData.unitCustom ?? (formData.unit === 'Other' ? '' : (formData.unit || 'Meter'))}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setFormData({ ...formData, unitCustom: val, unit: val });
                                    }}
                                    style={{ height: '38px', borderRadius: '7px 0 0 7px' }}
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-outline-secondary d-flex align-items-center justify-content-center px-2.5"
                                    onClick={() => {
                                      setIsCustomThreadUnit(false);
                                      setFormData({ ...formData, unit: 'Meter', unitCustom: '' });
                                    }}
                                    title="Switch back to dropdown list"
                                    style={{ borderRadius: '0 7px 7px 0', borderColor: '#cbd5e1' }}
                                  >
                                    <i className="ti ti-chevron-down"></i>
                                  </button>
                                </div>
                              ) : (
                                <select
                                  className="form-select form-select-sm"
                                  value={formData.unit || 'Meter'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val === 'Other') {
                                      setIsCustomThreadUnit(true);
                                      setFormData({ ...formData, unit: '', unitCustom: '' });
                                    } else {
                                      setIsCustomThreadUnit(false);
                                      setFormData({ ...formData, unit: val, unitCustom: '' });
                                    }
                                  }}
                                  style={{ height: '38px', borderRadius: '7px' }}
                                >
                                  {THREAD_UNIT_OPTIONS.map((u) => (
                                    <option key={u} value={u}>{u}</option>
                                  ))}
                                  <option value="Other">Other (Custom Unit)...</option>
                                </select>
                              )}
                            </div>

                            {/* Thread Pattern (Dropdown - Mandatory: Yes, drives pattern-specific fields below) */}
                            <div className="mt-2 pt-2 border-top">
                              <label className="form-label fw-semibold text-dark small mb-1">
                                Thread Pattern <span className="text-danger">*</span> (Kantha / Couching / Stitching / Embroidery / Button Tacking / Handwork)
                              </label>
                              <select
                                className="form-select form-select-sm fw-bold"
                                value={formData.threadPattern || ''}
                                onChange={(e) => {
                                  const pat = e.target.value;
                                  // Section 12.4: Changing thread pattern must not carry incompatible data across
                                  setFormData(prev => {
                                    const next = { ...prev, threadPattern: pat };
                                    if (pat === 'Stitching' && (!prev.stitchingArticles || prev.stitchingArticles.length === 0)) {
                                      next.stitchingArticles = prev.stitchingArticles || [];
                                      next.consumptionPerPiece = prev.consumptionPerPiece || {};
                                      next.threadPerPiece = prev.threadPerPiece || '';
                                      next.consumptionPer100Pcs = prev.consumptionPer100Pcs || {};
                                    }
                                    return next;
                                  });
                                }}
                                style={{ height: '40px', borderRadius: '7px', borderColor: '#2e37a4', color: '#1e293b' }}
                              >
                                <option value="">-- Select Thread Pattern --</option>
                                {THREAD_PATTERNS.map((p) => (
                                  <option key={p} value={p}>{p}</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* 7.2 Kantha & 7.3 Couching Pattern (Shared Configuration Definition - Section 12.4) */}
                          {isKanthaCouching && (
                            <div className="card p-3.5 rounded-3 mb-3 border shadow-2xs" style={{ backgroundColor: '#f8faff', borderColor: '#c7d2fe' }}>
                              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-2">
                                <div className="d-flex align-items-center gap-2">
                                  <span className="badge rounded-pill px-2.5 py-1 text-white" style={{ backgroundColor: '#2e37a4' }}>
                                    {formData.threadPattern}
                                  </span>
                                  <span className="fw-bold text-dark fs-14">Pattern Configuration</span>
                                </div>
                                <span className="small text-muted" style={{ fontSize: '11.5px' }}>
                                  {formData.threadPattern === 'Kantha' ? 'Running Stitch Pattern' : 'Surface Thread Pattern'}
                                </span>
                              </div>


                              {/* Article -> Placement -> Thread Line Chain (Section 7.2 table, Page 12 functional points, Section 10.2 wireframe) */}
                              <div className="mb-3 p-3 bg-white rounded-3 border" style={{ borderColor: '#e2e8f0' }}>
                                <div className="d-flex align-items-center justify-content-between mb-2">
                                  <div>
                                    <span className="fw-bold text-dark fs-13 d-block">
                                      Article &rarr; Placement &rarr; Thread Line Chain
                                    </span>
                                    <span className="text-muted small" style={{ fontSize: '11px' }}>
                                      Section 10.2: Configure thread required per placement line for each article
                                    </span>
                                  </div>
                                </div>

                                {/* Repeatable Article Blocks */}
                                {(!formData.articlePlacements || formData.articlePlacements.length === 0) ? (
                                  <div className="text-muted small py-2.5 mb-2.5 bg-light rounded-2 p-3 border" style={{ fontSize: '12px', borderColor: '#e2e8f0' }}>
                                    No article placement blocks configured yet. Click &quot;+ Add Article Block&quot; below to configure thread requirements per placement line for an article.
                                  </div>
                                ) : (
                                  formData.articlePlacements.map((artBlock, abIdx, allBlocks) => (
                                    <div key={abIdx} className="p-3 mb-2.5 rounded-3 border bg-light position-relative" style={{ borderColor: '#cbd5e1' }}>
                                      <div className="d-flex align-items-center justify-content-between mb-2.5 flex-wrap gap-2">
                                        <div className="d-flex align-items-center gap-2">
                                          <span className="badge rounded-circle p-1.5" style={{ backgroundColor: '#2e37a4', color: '#fff', fontSize: '11px', width: '22px', height: '22px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                            {abIdx + 1}
                                          </span>
                                          <label className="form-label fw-bold text-dark small mb-0">Article:</label>
                                          <select
                                            className="form-select form-select-sm fw-semibold"
                                            value={artBlock.article || ''}
                                            onChange={(e) => {
                                              const updated = [...allBlocks];
                                              updated[abIdx] = { ...updated[abIdx], article: e.target.value };
                                              setFormData({ ...formData, articlePlacements: updated });
                                            }}
                                            style={{ width: '160px', height: '34px' }}
                                          >
                                            {articlesList.map(a => (
                                              <option key={a.id || a.name} value={a.name}>{a.icon || '👕'} {a.name}</option>
                                            ))}
                                          </select>
                                        </div>
                                        <button
                                          type="button"
                                          className="btn btn-xs btn-outline-danger d-inline-flex align-items-center gap-1"
                                          style={{ fontSize: '11px' }}
                                          onClick={() => {
                                            const updated = allBlocks.filter((_, idx) => idx !== abIdx);
                                            setFormData({ ...formData, articlePlacements: updated });
                                          }}
                                        >
                                          <i className="ti ti-trash"></i> Remove Article Block
                                        </button>
                                      </div>

                                      {/* Placements for this article */}
                                      <div className="table-responsive bg-white rounded-2 border mb-2">
                                        <table className="table table-sm align-middle mb-0" style={{ fontSize: '12px' }}>
                                          <thead className="bg-light">
                                            <tr>
                                              <th style={{ width: '50%' }}>Placement (e.g. Sleeves, Front)</th>
                                              <th style={{ width: '35%' }}>Thread Required (metres)</th>
                                              <th style={{ width: '15%' }} className="text-center">Action</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {(artBlock.placements || []).map((pLine, plIdx, plArr) => (
                                              <tr key={plIdx}>
                                                <td>
                                                  <input
                                                    type="text"
                                                    className="form-control form-control-sm"
                                                    placeholder="e.g. Sleeves"
                                                    value={pLine.placement || ''}
                                                    onChange={(e) => {
                                                      const updatedBlocks = [...allBlocks];
                                                      const updatedPlacements = [...artBlock.placements];
                                                      updatedPlacements[plIdx] = { ...updatedPlacements[plIdx], placement: autoCapitalizeWords(e.target.value) };
                                                      updatedBlocks[abIdx] = { ...updatedBlocks[abIdx], placements: updatedPlacements };
                                                      setFormData({ ...formData, articlePlacements: updatedBlocks });
                                                    }}
                                                  />
                                                </td>
                                                <td>
                                                  <div className="input-group input-group-sm">
                                                    <input
                                                      type="number"
                                                      step="0.1"
                                                      className="form-control fw-bold"
                                                      placeholder="e.g. 4.5"
                                                      value={pLine.threadRequired || ''}
                                                      onChange={(e) => {
                                                        const updatedBlocks = [...allBlocks];
                                                        const updatedPlacements = [...artBlock.placements];
                                                        updatedPlacements[plIdx] = { ...updatedPlacements[plIdx], threadRequired: e.target.value };
                                                        updatedBlocks[abIdx] = { ...updatedBlocks[abIdx], placements: updatedPlacements };
                                                        setFormData({ ...formData, articlePlacements: updatedBlocks });
                                                      }}
                                                    />
                                                    <span className="input-group-text bg-white text-muted">m</span>
                                                  </div>
                                                </td>
                                                <td className="text-center">
                                                  {plArr.length > 1 && (
                                                    <button
                                                      type="button"
                                                      className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
                                                      onClick={() => {
                                                        const updatedBlocks = [...allBlocks];
                                                        const updatedPlacements = artBlock.placements.filter((_, idx) => idx !== plIdx);
                                                        updatedBlocks[abIdx] = { ...updatedBlocks[abIdx], placements: updatedPlacements };
                                                        setFormData({ ...formData, articlePlacements: updatedBlocks });
                                                      }}
                                                    >
                                                      <i className="ti ti-x"></i>
                                                    </button>
                                                  )}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>

                                      <button
                                        type="button"
                                        className="btn btn-xs btn-link text-primary p-0 fw-semibold text-decoration-none d-inline-flex align-items-center gap-1"
                                        style={{ fontSize: '11.5px' }}
                                        onClick={() => {
                                          const updatedBlocks = [...allBlocks];
                                          const updatedPlacements = [...(artBlock.placements || []), { placement: '', threadRequired: '' }];
                                          updatedBlocks[abIdx] = { ...updatedBlocks[abIdx], placements: updatedPlacements };
                                          setFormData({ ...formData, articlePlacements: updatedBlocks });
                                        }}
                                      >
                                        <i className="ti ti-plus"></i> Add Placement Line
                                      </button>
                                    </div>
                                  ))
                                )}

                                {/* Add More Article Button */}
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1.5 fw-semibold"
                                  style={{ fontSize: '12px' }}
                                  onClick={() => {
                                    const current = formData.articlePlacements || [];
                                    const nextArticleName = articlesList[current.length % articlesList.length]?.name || (articlesList[0]?.name || '');
                                    setFormData({
                                      ...formData,
                                      articlePlacements: [
                                        ...current,
                                        { article: nextArticleName, placements: [{ placement: '', threadRequired: '' }] }
                                      ]
                                    });
                                  }}
                                >
                                  <i className="ti ti-plus"></i> Add Article Block
                                </button>
                              </div>

                            </div>
                          )}

                          {/* 7.4 Stitching Pattern */}
                          {isStitching && (
                            <div className="card p-3.5 rounded-3 mb-3 border shadow-2xs" style={{ backgroundColor: '#f8faff', borderColor: '#c7d2fe' }}>
                              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom pb-2">
                                <div className="d-flex align-items-center gap-2">
                                  <span className="badge rounded-pill px-2.5 py-1 text-white" style={{ backgroundColor: '#2e37a4' }}>
                                    Stitching
                                  </span>
                                  <span className="fw-bold text-dark fs-14">Pattern Configuration</span>
                                </div>
                                <span className="small text-muted" style={{ fontSize: '11.5px' }}>Garment Assembly</span>
                              </div>

                              {/* select Article - for ex Kurta */}
                              <div className="p-3 bg-white rounded-3 border mb-3" style={{ borderColor: '#e2e8f0' }}>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                                  <label className="form-label fw-bold text-dark small mb-0">
                                    select Article <span className="text-danger">*</span>
                                  </label>
                                  <div className="d-flex align-items-center gap-1.5 flex-wrap">
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline-secondary py-0.5 px-2"
                                      style={{ fontSize: '11px' }}
                                      onClick={() => {
                                        const allNames = availableTargetArticles.map(a => a.name);
                                        const newPerPiece = { ...(formData.consumptionPerPiece || {}) };
                                        const new100 = { ...(formData.consumptionPer100Pcs || {}) };
                                        allNames.forEach(name => {
                                          if (newPerPiece[name] === undefined) {
                                            newPerPiece[name] = '';
                                          }
                                        });
                                        setFormData(prev => ({
                                          ...prev,
                                          stitchingArticles: allNames,
                                          consumptionPerPiece: newPerPiece,
                                          consumptionPer100Pcs: new100
                                        }));
                                      }}
                                    >
                                      Select All
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-outline-secondary py-0.5 px-2"
                                      style={{ fontSize: '11px' }}
                                      onClick={() => {
                                        setFormData(prev => ({
                                          ...prev,
                                          stitchingArticles: [],
                                          consumptionPerPiece: {}, consumptionPer100Pcs: {}, threadPerPiece: ''
                                        }));
                                      }}
                                    >
                                      Reset Selection
                                    </button>
                                  </div>
                                </div>
                                <div className="form-text text-muted mb-2.5" style={{ fontSize: '11.5px' }}>
                                  Choose article type ({availableTargetArticles.slice(0, 3).map(a => a.name).join(', ') || 'from Article Master'}). You can select one or multiple articles.
                                </div>

                                {/* Multi-select chips for articles */}
                                <div className="d-flex flex-wrap gap-1.5 mb-2.5">
                                  {availableTargetArticles.map((art) => {
                                    const currentArticles = Array.isArray(formData.stitchingArticles)
                                      ? formData.stitchingArticles.filter(name => availableTargetArticles.some(a => a.name.toLowerCase() === String(name).toLowerCase()))
                                      : [];
                                    const isSelected = currentArticles.some(a => String(a).toLowerCase().trim() === String(art.name).toLowerCase().trim());
                                    return (
                                      <button
                                        key={art.id || art.name}
                                        type="button"
                                        className={`btn btn-sm d-inline-flex align-items-center gap-1.5 py-1 px-2.5 rounded-pill border transition-all ${isSelected ? 'btn-primary text-white shadow-xs fw-semibold' : 'bg-light text-secondary'
                                          }`}
                                        style={{ fontSize: '12px' }}
                                        onClick={() => {
                                          let next;
                                          if (isSelected) {
                                            next = currentArticles.filter(a => String(a).toLowerCase().trim() !== String(art.name).toLowerCase().trim());
                                          } else {
                                            next = [...currentArticles, art.name];
                                          }
                                          const newPerPiece = { ...(formData.consumptionPerPiece || {}) };
                                          const new100 = { ...(formData.consumptionPer100Pcs || {}) };
                                          if (newPerPiece[art.name] === undefined) {
                                            newPerPiece[art.name] = '';
                                          }
                                          setFormData(prev => ({
                                            ...prev,
                                            stitchingArticles: next,
                                            consumptionPerPiece: newPerPiece,
                                            consumptionPer100Pcs: new100
                                          }));
                                        }}
                                      >
                                        <span>{art.icon || '👕'}</span>
                                        <span>{art.name}</span>
                                        <i className={`ti ti-${isSelected ? 'check' : 'plus'} small`}></i>
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Add custom article button opening popup */}
                                <div className="d-flex align-items-center gap-2 flex-wrap">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1.5 fw-semibold px-3 py-1.5 rounded-3 shadow-2xs"
                                    onClick={() => {
                                      // Open Master Modal directly
                                      setShowAddArticleModal(true);
                                    }}
                                  >
                                    <i className="ti ti-plus"></i>
                                    <span>Add Article</span>
                                  </button>
                                  <span className="text-muted" style={{ fontSize: '11px' }}>
                                    (Click to add a new garment type to Article Master)
                                  </span>
                                </div>
                              </div>

                              {/* qty (in mts) of thread required to stitch 1 [Article] article - <Enter 60> mts */}
                              {(Array.isArray(formData.stitchingArticles) && formData.stitchingArticles.length > 0) ? (
                                <div className="d-flex flex-column gap-2.5">
                                  {formData.stitchingArticles
                                    .filter(name => availableTargetArticles.some(a => a.name.toLowerCase() === String(name).toLowerCase()))
                                    .map((artName) => {
                                      const val = (formData.consumptionPerPiece?.[artName] !== undefined && formData.consumptionPerPiece?.[artName] !== null)
                                        ? String(formData.consumptionPerPiece[artName])
                                        : '';
                                      return (
                                        <div key={artName} className="p-3 bg-white rounded-3 border shadow-2xs" style={{ borderColor: '#e2e8f0' }}>
                                          <div className="d-flex align-items-center justify-content-between mb-1.5">
                                            <label className="form-label fw-bold text-dark small mb-0">
                                              qty (in mts) of thread required to stitch 1 <span className="text-primary">{artName}</span> article - <span className="text-muted fw-normal">&lt;Enter 60&gt; mts</span> <span className="text-danger">*</span>
                                            </label>
                                            {formData.stitchingArticles && formData.stitchingArticles.length > 0 && (
                                              <button
                                                type="button"
                                                className="btn btn-xs btn-link text-danger p-0 text-decoration-none"
                                                title={`Remove ${artName}`}
                                                onClick={() => {
                                                  const next = formData.stitchingArticles.filter(a => a !== artName);
                                                  const newPerPiece = { ...(formData.consumptionPerPiece || {}) };
                                                  delete newPerPiece[artName];
                                                  const new100 = { ...(formData.consumptionPer100Pcs || {}) };
                                                  delete new100[artName];
                                                  setFormData(prev => ({
                                                    ...prev,
                                                    stitchingArticles: next,
                                                    consumptionPerPiece: newPerPiece,
                                                    consumptionPer100Pcs: new100
                                                  }));
                                                }}
                                              >
                                                <i className="ti ti-x"></i>
                                              </button>
                                            )}
                                          </div>
                                          <div className="input-group" style={{ maxWidth: '280px' }}>
                                            <input
                                              type="text"
                                              inputMode="decimal"
                                              className="form-control fw-bold fs-14"
                                              placeholder="e.g. 60"
                                              value={val}
                                              onChange={(e) => {
                                                const numVal = e.target.value.replace(/[^0-9.]/g, '');
                                                setFormData(prev => {
                                                  const newPerPiece = { ...(prev.consumptionPerPiece || {}), [artName]: numVal };
                                                  const new100 = { ...(prev.consumptionPer100Pcs || {}) };
                                                  if (numVal !== '') {
                                                    new100[artName] = Number(numVal) * 100;
                                                  } else {
                                                    delete new100[artName];
                                                  }
                                                  return {
                                                    ...prev,
                                                    consumptionPerPiece: newPerPiece,
                                                    consumptionPer100Pcs: new100
                                                  };
                                                });
                                              }}
                                              style={{ height: '38px' }}
                                            />
                                            <span className="input-group-text bg-light text-dark fw-semibold">mts</span>
                                          </div>
                                          <div className="form-text text-muted" style={{ fontSize: '11.5px' }}>
                                            Thread requirement in metres to stitch 1 {artName} article.
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>
                              ) : null}
                            </div>
                          )}

                          {/* 7.5 Embroidery, Button Tacking & Handwork */}
                          {formData.threadPattern === 'Embroidery' && (
                            <div className="alert alert-info py-2.5 px-3 rounded-3 small mb-3 d-flex align-items-center gap-2">
                              <i className="ti ti-info-circle fs-5"></i>
                              <span>No additional measurements are required for <strong>Embroidery</strong>.</span>
                            </div>
                          )}

                          {isProcessOnly && (
                            <div className="card p-3 rounded-3 mb-3 border bg-light shadow-2xs" style={{ borderColor: '#e2e8f0' }}>
                              <div className="fw-bold text-dark small mb-1">
                                {formData.threadPattern}
                              </div>
                              <p className="form-text text-muted mb-2" style={{ fontSize: '12px' }}>
                                No special measurements required — the BOM only records that this process is required.
                              </p>
                              <label className="form-label fw-semibold text-dark small mb-1">Remarks (optional)</label>
                              <input
                                type="text"
                                className="form-control form-control-sm"
                                placeholder={`Optional remarks for ${formData.threadPattern}`}
                                value={formData.processRemarks || ''}
                                onChange={(e) => setFormData({ ...formData, processRemarks: e.target.value })}
                                style={{ height: '38px', borderRadius: '7px' }}
                              />
                            </div>
                          )}
                        </>
                      );
                    })()}

                    {/* ============================================================== */}
                    {/* CATEGORY 5: DORI (DRAWSTRING) CONFIGURATION (SECTION 6.4 & 10.1) */}
                    {/* ============================================================== */}
                    {formData.category === 'Dori' && (() => {
                      const doriEntries = (formData.doriFabricEntries && formData.doriFabricEntries.length > 0)
                        ? formData.doriFabricEntries
                        : [{ fabricQuality: '', widthSizes: [], consumptions: {} }];

                      return (
                        <div className="mb-3">
                          {/* Top Level: Required Size & Unit */}
                          <div className="row g-3 mb-3">
                            <div className="col-md-6">
                              <TagInput
                                label={<span>Required size <span className="text-danger">*</span></span>}
                                tags={
                                  Array.isArray(formData.doriRequiredSize)
                                    ? formData.doriRequiredSize
                                    : String(formData.doriRequiredSize || formData.size || '')
                                        .split(',')
                                        .map((s) => s.trim())
                                        .filter(Boolean)
                                }
                                onChange={(newTags) => {
                                  const joined = newTags.join(', ');
                                  setFormData({ ...formData, doriRequiredSize: joined, size: joined });
                                }}
                                placeholder="Type a value, press Enter (e.g. 35 cm, 40 cm)"
                              />
                            </div>
                            <div className="col-md-6">
                              <label className="form-label fw-semibold text-dark small mb-1.5">
                                Unit <span className="text-danger">*</span>
                              </label>
                              <select
                                className="form-select"
                                value={formData.doriUnit || formData.unit || 'Meter'}
                                onChange={(e) => setFormData({ ...formData, doriUnit: e.target.value, unit: e.target.value })}
                                style={{ height: '42px', borderRadius: '8px' }}
                              >
                                <option value="Meter">Meter</option>
                                <option value="Piece">Piece</option>
                                <option value="cm">cm</option>
                                <option value="inch">inch</option>
                              </select>
                            </div>
                          </div>

                          {/* Fabric Entry Section (Step 1 -> Step 2 -> Step 3) */}
                          <div className="p-3 bg-light rounded-3 border mb-3">
                            <div className="fw-semibold text-dark small mb-2 d-flex justify-content-between align-items-center">
                              <span>Fabric Entry Flow (Fabric Quality &rarr; Widths &rarr; Consumption):</span>
                              <span className="badge bg-purple-subtle text-purple border" style={{ fontSize: '11px' }}>
                                Section 6.4
                              </span>
                            </div>

                            {doriEntries.map((fe, idx) => {
                              const selectedWidths = fe.widthSizes || [];
                              return (
                                <div key={idx} className="p-3 bg-white rounded-3 border mb-3 shadow-2xs">
                                  <div className="d-flex justify-content-between align-items-center mb-2.5 pb-2 border-bottom">
                                    <span className="fw-bold text-dark small">
                                      Fabric Entry #{idx + 1}
                                    </span>
                                    {doriEntries.length > 1 && (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
                                        onClick={() => {
                                          const updated = doriEntries.filter((_, i) => i !== idx);
                                          setFormData({ ...formData, doriFabricEntries: updated });
                                        }}
                                      >
                                        <i className="ti ti-trash me-1"></i> Remove Fabric
                                      </button>
                                    )}
                                  </div>

                                  {/* Step 1: Fabric Quality */}
                                  <div className="mb-3">
                                    <label className="form-label text-muted small mb-1 fw-medium">
                                      Step 1: Fabric Quality <span className="text-danger">*</span>
                                    </label>
                                    <select
                                      className="form-select form-select-sm"
                                      value={fe.fabricQuality || ''}
                                      onChange={(e) => {
                                        const selectedQuality = e.target.value;
                                        const widthsForFab = getFabricWidths(selectedQuality);
                                        const updated = [...doriEntries];
                                        const curSelected = fe.widthSizes || [];
                                        let newSelectedWidths = curSelected.filter(w =>
                                          widthsForFab.some(wf => wf.replace(/"/g, '') === String(w).replace(/"/g, ''))
                                        );
                                        if (newSelectedWidths.length === 0 && widthsForFab.length === 1) {
                                          newSelectedWidths = [widthsForFab[0]];
                                        }
                                        updated[idx] = {
                                          ...updated[idx],
                                          fabricQuality: selectedQuality,
                                          widthSizes: newSelectedWidths
                                        };
                                        setFormData({ ...formData, doriFabricEntries: updated });
                                      }}
                                      style={{ height: '38px', borderRadius: '7px' }}
                                    >
                                      <option value="">-- Select Fabric Quality --</option>
                                      {allAvailableFabrics.map((fq) => {
                                        const wList = getFabricWidths(fq);
                                        const wLabel = wList.length > 0 ? ` (${wList.join(', ')})` : '';
                                        return (
                                          <option key={fq} value={fq}>
                                            {fq}{wLabel}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </div>

                                  {/* Step 2: Width Size(s) Multi-select Chips */}
                                  <div className="mb-3">
                                    <div className="d-flex justify-content-between align-items-center mb-1">
                                      <label className="form-label text-muted small mb-0 fw-medium">
                                        Step 2: Width Size(s) <span className="text-danger">*</span>
                                      </label>
                                      {fe.fabricQuality && (
                                        <span className="text-muted" style={{ fontSize: '11px' }}>
                                          {getFabricWidths(fe.fabricQuality).length > 0
                                            ? `Configured in Master: ${getFabricWidths(fe.fabricQuality).join(', ')}`
                                            : 'Standard Widths'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="d-flex flex-wrap gap-2">
                                      {(() => {
                                        if (!fe.fabricQuality) {
                                          return (
                                            <span className="text-muted small fst-italic" style={{ fontSize: '12px' }}>
                                              Please select a Fabric Quality in Step 1 first
                                            </span>
                                          );
                                        }
                                        const availableWidths = getFabricWidths(fe.fabricQuality);
                                        const displayWidths = availableWidths.length > 0 ? availableWidths : STANDARD_WIDTHS;
                                        return displayWidths.map((w) => {
                                          const cleanW = String(w).replace(/"/g, '');
                                          const isSelected = selectedWidths.some(
                                            (sw) => String(sw).replace(/"/g, '') === cleanW
                                          );
                                          return (
                                            <button
                                              key={w}
                                              type="button"
                                              className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold font-monospace ${isSelected ? 'btn-primary text-white' : 'btn-outline-secondary bg-white text-dark'
                                                }`}
                                              style={{ fontSize: '12px' }}
                                              onClick={() => {
                                                const updated = [...doriEntries];
                                                const curWidths = fe.widthSizes || [];
                                                const curCons = { ...(fe.consumptions || {}) };
                                                if (isSelected) {
                                                  const nextWidths = curWidths.filter(
                                                    (x) => String(x).replace(/"/g, '') !== cleanW
                                                  );
                                                  delete curCons[w];
                                                  delete curCons[cleanW];
                                                  delete curCons[`${cleanW}"`];
                                                  updated[idx] = { ...updated[idx], widthSizes: nextWidths, consumptions: curCons };
                                                } else {
                                                  const nextWidths = [...curWidths, w];
                                                  updated[idx] = { ...updated[idx], widthSizes: nextWidths, consumptions: curCons };
                                                }
                                                setFormData({ ...formData, doriFabricEntries: updated });
                                              }}
                                            >
                                              {isSelected ? `✓ ${w}` : `+ ${w}`}
                                            </button>
                                          );
                                        });
                                      })()}
                                    </div>
                                  </div>

                                  {/* Step 3: Consumption per Width (cm) */}
                                  {selectedWidths.length > 0 && (
                                    <div className="p-3 rounded-3 bg-light border">
                                      <div className="d-flex justify-content-between align-items-center mb-2">
                                        <label className="form-label text-dark small mb-0 fw-semibold">
                                          Step 3: Fabric required per 1m Dori <span className="text-danger">*</span>
                                        </label>
                                        {/* <span className="text-muted" style={{ fontSize: '11px' }}>
                                        Enter consumption in cm per dori
                                      </span> */}
                                      </div>
                                      <div className="d-flex flex-column gap-3">
                                        {(() => {
                                          const doriSizes = (
                                            Array.isArray(formData.doriRequiredSize)
                                              ? formData.doriRequiredSize
                                              : String(formData.doriRequiredSize || formData.size || '')
                                                  .split(',')
                                                  .map((s) => s.trim())
                                                  .filter(Boolean)
                                          );
                                          return selectedWidths.map((w) => (
                                            <div key={w} className="p-2.5 rounded-2 bg-white border">
                                              <div className="fw-bold font-monospace text-primary mb-2" style={{ fontSize: '12.5px' }}>
                                                Width: {w}
                                              </div>
                                              {doriSizes.length > 0 ? (
                                                <div className="row g-2">
                                                  {doriSizes.map((sz) => {
                                                    const consKey = `${w}__${sz}`;
                                                    return (
                                                      <div key={consKey} className="col-12 col-sm-6">
                                                        <div className="input-group shadow-xs rounded-2 overflow-hidden border bg-white">
                                                          <span
                                                            className="input-group-text bg-light fw-bold font-monospace text-dark border-0 border-end px-2.5"
                                                            style={{ fontSize: '12px', minWidth: '88px', justifyContent: 'center' }}
                                                          >
                                                            {w} · {sz}
                                                          </span>
                                                          <input
                                                            type="number"
                                                            step="any"
                                                            className="form-control border-0 text-center font-monospace fw-semibold px-2"
                                                            placeholder="e.g. 1"
                                                            value={fe.consumptions?.[consKey] ?? ''}
                                                            onChange={(e) => {
                                                              const updated = [...doriEntries];
                                                              const cons = { ...(fe.consumptions || {}) };
                                                              cons[consKey] = e.target.value;
                                                              updated[idx] = { ...updated[idx], consumptions: cons };
                                                              setFormData({ ...formData, doriFabricEntries: updated });
                                                            }}
                                                            style={{ height: '36px', fontSize: '13px' }}
                                                          />
                                                          <span
                                                            className="input-group-text bg-light text-muted border-0 border-start px-2.5 fw-medium"
                                                            style={{ fontSize: '12px' }}
                                                          >
                                                            cm
                                                          </span>
                                                        </div>
                                                      </div>
                                                    );
                                                  })}
                                                </div>
                                              ) : (
                                                <div className="input-group shadow-xs rounded-2 overflow-hidden border bg-white" style={{ maxWidth: 260 }}>
                                                  <span
                                                    className="input-group-text bg-white fw-bold font-monospace text-primary border-0 border-end px-3"
                                                    style={{ fontSize: '13px', minWidth: '52px', justifyContent: 'center' }}
                                                  >
                                                    {w}
                                                  </span>
                                                  <input
                                                    type="number"
                                                    step="any"
                                                    className="form-control border-0 text-center font-monospace fw-semibold px-2"
                                                    placeholder="e.g. 0.025"
                                                    value={fe.consumptions?.[w] ?? ''}
                                                    onChange={(e) => {
                                                      const updated = [...doriEntries];
                                                      const cons = { ...(fe.consumptions || {}) };
                                                      cons[w] = e.target.value;
                                                      updated[idx] = { ...updated[idx], consumptions: cons };
                                                      setFormData({ ...formData, doriFabricEntries: updated });
                                                    }}
                                                    style={{ height: '38px', fontSize: '13px' }}
                                                  />
                                                  <span
                                                    className="input-group-text bg-light text-muted border-0 border-start px-3 fw-medium"
                                                    style={{ fontSize: '12px' }}
                                                  >
                                                    cm
                                                  </span>
                                                </div>
                                              )}
                                            </div>
                                          ));
                                        })()}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            <button
                              type="button"
                              className="btn btn-sm btn-link text-primary p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                              onClick={() => {
                                setFormData({
                                  ...formData,
                                  doriFabricEntries: [
                                    ...doriEntries,
                                    { fabricQuality: '', widthSizes: [], consumptions: {} }
                                  ]
                                });
                              }}
                            >
                              <i className="ti ti-plus"></i> Add More Fabric
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* ============================================================== */}
                    {/* CATEGORY 6: ELASTIC CONFIGURATION (SECTION 6.5)                */}
                    {/* ============================================================== */}
                    {formData.category === 'Elastic' && (() => {
                      const elasticEntries = (formData.fabricRows && formData.fabricRows.length > 0)
                        ? formData.fabricRows
                        : [{ fabricQuality: '', fabricName: '', size: '', unit: 'Meter', consumption: '' }];

                      return (
                        <div className="mb-3">
                          <div className="d-flex justify-content-between align-items-center mb-2">
                            <div>
                              <div className="fw-semibold text-dark small">
                                Elastic Configuration (per 1m fabric):
                              </div>
                              <div className="text-muted" style={{ fontSize: '11.5px' }}>
                                Define associated fabric and elastic consumption required per 1 metre of fabric
                              </div>
                            </div>
                            <span className="badge bg-primary-subtle text-primary border" style={{ fontSize: '11px' }}>
                              Section 6.5
                            </span>
                          </div>

                          {elasticEntries.map((r, i, arr) => (
                            <div key={i} className="row g-2 align-items-end mb-2 p-2.5 bg-light rounded-3 border">
                              <div className="col-md-4">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Associated fabric <span className="text-danger">*</span>
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={r.fabricQuality || r.fabricName || ''}
                                  onChange={(e) => {
                                    const updated = [...elasticEntries];
                                    updated[i] = { ...updated[i], fabricQuality: e.target.value, fabricName: e.target.value };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                >
                                  <option value="">-- Select Associated Fabric --</option>
                                  {allAvailableFabrics.map((fq) => {
                                    const wList = getFabricWidths(fq);
                                    const wLabel = wList.length > 0 ? ` (${wList.join(', ')})` : '';
                                    return (
                                      <option key={fq} value={fq}>{fq}{wLabel}</option>
                                    );
                                  })}
                                </select>
                              </div>
                              <div className="col-md-2">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Required size <span className="text-danger">*</span>
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="e.g. 1/2&quot;, 1&quot;, 20mm"
                                  value={r.size || ''}
                                  onChange={(e) => {
                                    const updated = [...elasticEntries];
                                    updated[i] = { ...updated[i], size: autoCapitalizeWords(e.target.value) };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                />
                              </div>
                              <div className="col-md-2">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Unit <span className="text-danger">*</span>
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={r.unit || 'Meter'}
                                  onChange={(e) => {
                                    const updated = [...elasticEntries];
                                    updated[i] = { ...updated[i], unit: e.target.value };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                >
                                  <option value="Meter">Meter</option>
                                  <option value="Piece">Piece</option>
                                  <option value="Yard">Yard</option>
                                  <option value="Roll">Roll</option>
                                  <option value="Packet">Packet</option>
                                </select>
                              </div>
                              <div className="col-md-3">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Elastic consumption <span className="text-danger">*</span>
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  className="form-control form-control-sm"
                                  placeholder="e.g. 0.85"
                                  value={r.consumption ?? ''}
                                  onChange={(e) => {
                                    const updated = [...elasticEntries];
                                    updated[i] = { ...updated[i], consumption: e.target.value };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                />
                              </div>
                              <div className="col-md-1 pb-1 text-end">
                                {arr.length > 1 ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
                                    onClick={() => {
                                      const updated = elasticEntries.filter((_, idx) => idx !== i);
                                      setFormData({ ...formData, fabricRows: updated });
                                    }}
                                  >
                                    Remove
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-link text-muted p-0 text-decoration-none"
                                    title="Clear row"
                                    onClick={() => {
                                      setFormData({
                                        ...formData,
                                        fabricRows: [{ fabricQuality: '', fabricName: '', size: '', unit: 'Meter', consumption: '' }]
                                      });
                                    }}
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="btn btn-sm btn-link text-primary p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                            onClick={() => {
                              setFormData({
                                ...formData,
                                fabricRows: [
                                  ...elasticEntries,
                                  { fabricQuality: '', fabricName: '', size: '', unit: 'Meter', consumption: '' }
                                ]
                              });
                            }}
                          >
                            <i className="ti ti-plus"></i> Add More Entry
                          </button>
                        </div>
                      );
                    })()}

                    {/* ============================================================== */}
                    {/* CATEGORY 7: BEADS & SEQUINS CONFIGURATION (SECTION 6.6)         */}
                    {/* ============================================================== */}
                    {formData.category === 'Beads & Sequins' && (() => {
                      const beadsEntries = (formData.fabricRows && formData.fabricRows.length > 0)
                        ? formData.fabricRows
                        : [{ fabricQuality: '', fabricName: '', size: '', unit: 'Gram', consumption: '' }];

                      return (
                        <div className="mb-3">
                          <div className="d-flex justify-content-between align-items-center mb-2">
                            <div>
                              <div className="fw-semibold text-dark small">
                                Beads &amp; Sequins Configuration (per 1m fabric):
                              </div>
                              <div className="text-muted" style={{ fontSize: '11.5px' }}>
                                Define associated fabric and beads &amp; sequins consumption required per 1 metre of fabric
                              </div>
                            </div>
                            <span className="badge bg-danger-subtle text-danger border" style={{ fontSize: '11px' }}>
                              Section 6.6
                            </span>
                          </div>

                          {beadsEntries.map((r, i, arr) => (
                            <div key={i} className="row g-2 align-items-end mb-2 p-2.5 bg-light rounded-3 border">
                              <div className="col-md-4">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Associated fabric <span className="text-danger">*</span>
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={r.fabricQuality || r.fabricName || ''}
                                  onChange={(e) => {
                                    const updated = [...beadsEntries];
                                    updated[i] = { ...updated[i], fabricQuality: e.target.value, fabricName: e.target.value };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                >
                                  <option value="">-- Select Associated Fabric --</option>
                                  {allAvailableFabrics.map((fq) => {
                                    const wList = getFabricWidths(fq);
                                    const wLabel = wList.length > 0 ? ` (${wList.join(', ')})` : '';
                                    return (
                                      <option key={fq} value={fq}>{fq}{wLabel}</option>
                                    );
                                  })}
                                </select>
                              </div>
                              <div className="col-md-2">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Required size <span className="text-danger">*</span>
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="e.g. 2mm, 4mm, Size 11/0"
                                  value={r.size || ''}
                                  onChange={(e) => {
                                    const updated = [...beadsEntries];
                                    updated[i] = { ...updated[i], size: autoCapitalizeWords(e.target.value) };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                />
                              </div>
                              <div className="col-md-2">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Unit <span className="text-danger">*</span>
                                </label>
                                <select
                                  className="form-select form-select-sm"
                                  value={r.unit || 'Gram'}
                                  onChange={(e) => {
                                    const updated = [...beadsEntries];
                                    updated[i] = { ...updated[i], unit: e.target.value };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                >
                                  <option value="Gram">Gram</option>
                                  <option value="Packet">Packet</option>
                                  <option value="Piece">Piece</option>
                                  <option value="Gross">Gross</option>
                                  <option value="Meter">Meter</option>
                                </select>
                              </div>
                              <div className="col-md-3">
                                <label className="form-label text-muted mb-1" style={{ fontSize: '11.5px' }}>
                                  Consumption / 1m fabric <span className="text-danger">*</span>
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  className="form-control form-control-sm"
                                  placeholder="e.g. 25"
                                  value={r.consumption ?? ''}
                                  onChange={(e) => {
                                    const updated = [...beadsEntries];
                                    updated[i] = { ...updated[i], consumption: e.target.value };
                                    setFormData({ ...formData, fabricRows: updated });
                                  }}
                                  style={{ height: '36px', borderRadius: '6px' }}
                                />
                              </div>
                              <div className="col-md-1 pb-1 text-end">
                                {arr.length > 1 ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
                                    onClick={() => {
                                      const updated = beadsEntries.filter((_, idx) => idx !== i);
                                      setFormData({ ...formData, fabricRows: updated });
                                    }}
                                  >
                                    Remove
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-link text-muted p-0 text-decoration-none"
                                    title="Clear row"
                                    onClick={() => {
                                      setFormData({
                                        ...formData,
                                        fabricRows: [{ fabricQuality: '', fabricName: '', size: '', unit: 'Gram', consumption: '' }]
                                      });
                                    }}
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="btn btn-sm btn-link text-primary p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                            onClick={() => {
                              setFormData({
                                ...formData,
                                fabricRows: [
                                  ...beadsEntries,
                                  { fabricQuality: '', fabricName: '', size: '', unit: 'Gram', consumption: '' }
                                ]
                              });
                            }}
                          >
                            <i className="ti ti-plus"></i> Add More Entry
                          </button>
                        </div>
                      );
                    })()}

                    {/* ============================================================== */}
                    {/* OTHER CATEGORIES (HOOK, ZIPPER, LABEL, PACKAGING, OTHER)       */}
                    {/* ============================================================== */}
                    {!['Button', 'Buttons', 'Lace', 'Laces', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(formData.category) && (
                      <div className="row g-3 mb-3">
                        <div className="col-md-7">
                          <label className="form-label fw-semibold text-dark small mb-1.5">Unit</label>
                          <select
                            className="form-select"
                            value={formData.unit || 'Piece'}
                            onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                            style={{ height: '42px', borderRadius: '8px' }}
                          >
                            {ACCESSORY_UNITS.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </div>
                        <div className="col-md-5">
                          <label className="form-label fw-semibold text-dark small mb-1.5">Pieces per unit</label>
                          <input
                            type="number"
                            className="form-control"
                            value={formData.piecesPerUnit ?? 1}
                            onChange={(e) => setFormData({ ...formData, piecesPerUnit: e.target.value })}
                            style={{ height: '42px', borderRadius: '8px' }}
                          />
                        </div>
                      </div>
                    )}

                    {/* ============================================================== */}
                    {/* COMMON FIELDS: MAXIMUM BUFFER, HSN, ACTIVE                     */}
                    {/* ============================================================== */}
                    <div className="row g-3 mb-3 align-items-end">
                      <div className="col-md-4">
                        <label className="form-label fw-semibold text-dark small mb-1.5">Maximum buffer (%)</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="form-control"
                          placeholder="e.g. 5"
                          value={formData.maxBuffer ?? ''}
                          onKeyDown={(e) => {
                            if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                          }}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                              setFormData({ ...formData, maxBuffer: '' });
                              return;
                            }
                            const num = parseFloat(val);
                            if (isNaN(num)) {
                              setFormData({ ...formData, maxBuffer: '' });
                            } else if (num < 0) {
                              setFormData({ ...formData, maxBuffer: 0 });
                            } else {
                              setFormData({ ...formData, maxBuffer: val });
                            }
                          }}
                          style={{ height: '42px', borderRadius: '8px' }}
                        />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label fw-semibold text-dark small mb-1.5">HSN code</label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="e.g. 9606"
                          value={formData.hsnCode || formData.hsn || ''}
                          onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value, hsn: e.target.value })}
                          style={{ height: '42px', borderRadius: '8px' }}
                        />
                      </div>
                      <div className="col-md-4 pb-2">
                        <div className="form-check d-flex align-items-center gap-2 m-0">
                          <input
                            className="form-check-input mt-0"
                            type="checkbox"
                            id="accThemeActiveCheckbox"
                            checked={!!formData.active}
                            onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                          />
                          <label className="form-check-label fw-semibold text-dark small" htmlFor="accThemeActiveCheckbox">
                            Active
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Description */}
                    <div className="mb-1">
                      <label className="form-label fw-semibold text-dark small mb-1.5">Description</label>
                      <textarea
                        className="form-control"
                        rows={3}
                        placeholder="Enter accessory notes or details..."
                        value={formData.description || formData.desc || ''}
                        onChange={(e) => setFormData({ ...formData, description: e.target.value, desc: e.target.value })}
                        style={{ borderRadius: '8px' }}
                      />
                    </div>
                  </fieldset>
                </div>

                {/* Modal Footer with Clean Theme Buttons (Visible only during edit/creation mode) */}
                {isModalEditMode && (
                  <div className="modal-footer border-top py-3 px-4 d-flex justify-content-end gap-2 bg-light">
                    <button
                      type="button"
                      className="btn btn-theme-close rounded-3 px-4 fw-medium"
                      onClick={() => {
                        if (isInline && onCloseInline) {
                          onCloseInline();
                        } else if (isCreatingNew) {
                          setIsEditing(false);
                          setIsModalEditMode(false);
                        } else {
                          setIsModalEditMode(false);
                        }
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary rounded-3 px-4 fw-semibold"
                      disabled={isNameDuplicate}
                      title={isNameDuplicate ? 'Duplicate accessory names are not allowed' : ''}
                    >
                      <i className="ti ti-check me-1"></i> Save Accessory
                    </button>
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {!isInline && (
        <>
      {/* ========================================================================= */}
      {/* THREAD SIZES MASTER (PACKAGING & UNITS)                                   */}
      {/* ========================================================================= */}
      {selectedCategory === 'Thread Sizes' && (
        <div className="card border-0 shadow-sm rounded-4 p-4 mb-4 bg-white">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <div>
              <h5 className="fw-bold text-dark mb-1">
                Thread Sizes Master (Packaging & Units)
              </h5>
              <p className="text-muted small mb-0">
                Packaging types, piece lengths and intelligent procurement suggestion calculations
              </p>
            </div>
          </div>

          {/* Interactive Procurement Suggestion Engine Box */}
          <div className="p-3.5 mb-4 rounded-3 border" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
            <div className="d-flex align-items-center gap-2 mb-2">
              <i className="ti ti-calculator fs-5 text-success"></i>
              <span className="fw-bold text-success">Intelligent Procurement Suggestion Engine</span>
            </div>
            <p className="text-muted small mb-2">
              Enter thread consumption required in Sales Order; evaluates available sizes and suggests optimal purchase packages:
            </p>
            <div className="d-flex align-items-center gap-2 mb-3">
              <div className="input-group" style={{ maxWidth: '240px' }}>
                <input
                  type="number"
                  className="form-control form-control-sm"
                  placeholder="e.g. 1100"
                  value={calcMetres}
                  onChange={(e) => setCalcMetres(e.target.value)}
                />
                <span className="input-group-text bg-white small">metres</span>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-success fw-semibold"
                onClick={() => setCalcSuggestions(calculateThreadProcurement(calcMetres))}
              >
                Calculate Suggestions
              </button>
            </div>

            {calcSuggestions && (
              <div className="d-flex flex-column gap-1.5 mt-2">
                {calcSuggestions.map((sug, sIdx) => (
                  <div
                    key={sIdx}
                    className="p-2.5 rounded-2 bg-white border d-flex justify-content-between align-items-center"
                    style={{ borderColor: sug.optimal ? '#86efac' : '#e2e8f0' }}
                  >
                    <div>
                      <span className="fw-bold text-dark small">{sug.text}</span>
                      <span className="text-muted small ms-2">
                        Yield: {sug.totalMetres}m ({sug.surplus > 0 ? `+${sug.surplus}m surplus` : 'exact'})
                      </span>
                    </div>
                    {sug.optimal && (
                      <span className="badge bg-success-subtle text-success border border-success-subtle">
                        Optimal
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Table of Thread Sizes */}
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase fw-bold text-muted">
                <tr>
                  <th>ID</th>
                  <th>Brand Name</th>
                  <th>Packaging Type</th>
                  <th>Pieces / Box</th>
                  <th>Length / Piece</th>
                  <th>Box Capacity</th>
                  <th>Cones</th>
                  <th>Status</th>
                  <th style={{ width: '80px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {threadSizes.map((tsz) => (
                  <tr key={tsz.id}>
                    <td className="font-monospace small">{tsz.id}</td>
                    <td className="fw-bold text-dark">{tsz.brandName}</td>
                    <td>
                      <span className="badge bg-purple-subtle text-purple border px-2 py-1">
                        {tsz.packagingType}
                      </span>
                    </td>
                    <td>{tsz.piecesPerBox} pcs</td>
                    <td>{tsz.threadLengthPerPiece} m</td>
                    <td>{tsz.boxCapacity ? `${tsz.boxCapacity} m` : '—'}</td>
                    <td>{tsz.cones || 0}</td>
                    <td>
                      <span style={{ color: tsz.active ? '#16a34a' : '#94a3b8', fontWeight: 600, fontSize: '12px' }}>
                        {tsz.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-link text-danger p-0"
                        onClick={() => {
                          if (window.confirm('Delete thread size?')) {
                            const upd = threadSizes.filter((x) => x.id !== tsz.id);
                            setThreadSizes(upd);
                            setStoredThreadSizes(upd);
                          }
                        }}
                      >
                        <i className="ti ti-trash"></i>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* THREAD BRAND & COLOR CODE MASTER                                          */}
      {/* ========================================================================= */}
      {selectedCategory === 'Thread Brand & Colors' && (
        <div className="card border-0 shadow-sm rounded-4 p-4 mb-4 bg-white">
          <div className="d-flex justify-content-between align-items-center mb-3">
            <div>
              <h5 className="fw-bold text-dark mb-1">
                Thread Brand & Color Code Master
              </h5>
              <p className="text-muted small mb-0">
                Brand thread catalog with Color Number, HEX code, and live visual swatch preview
              </p>
            </div>
          </div>

          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase fw-bold text-muted">
                <tr>
                  <th>Brand Name</th>
                  <th>Color Number</th>
                  <th>Color Code (Hex)</th>
                  <th>Visual Swatch Preview</th>
                  <th>Status</th>
                  <th style={{ width: '80px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {threadColors.map((tbc) => (
                  <tr key={tbc.id}>
                    <td className="fw-bold text-dark">{tbc.brandName}</td>
                    <td className="font-monospace fw-semibold">{tbc.colorNumber}</td>
                    <td className="font-monospace">{tbc.colorCode}</td>
                    <td>
                      {/* Small colored square preview box displayed immediately (Section 8.2 & 12.5) */}
                      <div className="d-flex align-items-center gap-2">
                        <span
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '4px',
                            backgroundColor: tbc.colorCode || '#333333',
                            border: '1px solid rgba(0,0,0,0.15)',
                            display: 'inline-block'
                          }}
                        />
                        <span className="small text-muted">{tbc.colorCode}</span>
                      </div>
                    </td>
                    <td>
                      <span style={{ color: tbc.active ? '#16a34a' : '#94a3b8', fontWeight: 600, fontSize: '12px' }}>
                        {tbc.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-link text-danger p-0"
                        onClick={() => {
                          if (window.confirm('Delete thread color?')) {
                            const upd = threadColors.filter((x) => x.id !== tbc.id);
                            setThreadColors(upd);
                            setStoredThreadBrandColors(upd);
                          }
                        }}
                      >
                        <i className="ti ti-trash"></i>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* POPUP MODAL: READ-ONLY VIEW MODE REMOVED */}
      {false && selectedAccessory && !isEditing && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', zIndex: 1060, backdropFilter: 'blur(3px)' }}>
          <div className="modal-dialog modal-dialog-centered modal-xl modal-dialog-scrollable" style={{ maxWidth: '1080px', maxHeight: '92vh' }}>
            <div className="modal-content border-0 shadow-2xl rounded-4 overflow-hidden bg-light">
              {/* Modal Header */}
              <div className="modal-header bg-white border-bottom py-3 px-4 d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div className="d-flex align-items-center gap-3">
                  <div
                    className="rounded-4 d-flex align-items-center justify-content-center text-white shadow-sm flex-shrink-0"
                    style={{ width: '48px', height: '48px', backgroundColor: getCategoryColor(selectedAccessory.category), fontSize: '22px' }}
                  >
                    <i className={getCategoryIcon(selectedAccessory.category)}></i>
                  </div>
                  <div>
                    <div className="d-flex align-items-center gap-2">
                      <span className="badge bg-purple-subtle text-purple font-monospace px-2.5 py-1 rounded-2">
                        {selectedAccessory.id}
                      </span>
                      <h5 className="fw-bold text-dark mb-0">{selectedAccessory.name}</h5>
                      <span className={`badge ${selectedAccessory.active ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'} px-2.5 py-1 rounded-pill`}>
                        {selectedAccessory.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="text-muted small mt-0.5">
                      Category: <strong>{selectedAccessory.category}</strong> &bull; Unit: {selectedAccessory.unit || 'Piece'}{!['Button', 'Buttons', 'Lace', 'Laces', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(selectedAccessory.category) && ` (${selectedAccessory.piecesPerUnit || 1} pcs/unit)`}
                    </div>
                  </div>
                </div>

                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm rounded-3 px-3 fw-semibold d-flex align-items-center gap-1.5"
                    onClick={() => {
                      handleEditAccessory(selectedAccessory);
                      setSelectedAccessory(null);
                    }}
                  >
                    <i className="ti ti-edit"></i>
                    <span>Edit Full Accessory</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-theme-close btn-sm rounded-3 px-3 d-flex align-items-center gap-1"
                    onClick={() => {
                      setSelectedAccessory(null);
                      setEditingSection(null);
                    }}
                  >
                    <i className="ti ti-x"></i>
                    <span>Close</span>
                  </button>
                </div>
              </div>

              {/* Modal Body */}
              <div className="modal-body p-4" style={{ maxHeight: 'calc(90vh - 110px)', overflowY: 'auto' }}>

                {/* Logical Sections */}
                <div className="row g-4">
                  {/* Section 1: Base Identity & Unit Details */}
                  <div className="col-12 col-md-6">
                    <div className="card border-0 shadow-sm rounded-4 h-100 bg-white">
                      <div className="card-header bg-white border-bottom py-3 px-4 d-flex justify-content-between align-items-center">
                        <span className="fw-bold text-dark fs-14">
                          <i className="ti ti-info-circle text-primary me-1.5"></i> Base Identity & Unit Details
                        </span>
                        {editingSection === 'base' ? (
                          <div className="d-flex gap-1.5">
                            <button
                              type="button"
                              className="btn btn-xs btn-outline-secondary rounded-2 px-2 py-1 small"
                              onClick={() => setEditingSection(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-primary rounded-2 px-2.5 py-1 small fw-semibold"
                              disabled={isSectionNameDuplicate}
                              title={isSectionNameDuplicate ? 'Duplicate accessory names are not allowed' : ''}
                              onClick={() => saveAccessorySection('base')}
                            >
                              Save Section
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-xs btn-light text-primary rounded-2 px-2.5 py-1 small fw-semibold border"
                            onClick={() => {
                              setEditingSection('base');
                              setSectionFormData({ ...selectedAccessory });
                            }}
                          >
                            <i className="ti ti-edit me-1"></i> Edit Section
                          </button>
                        )}
                      </div>
                      <div className="card-body p-4">
                        {editingSection === 'base' ? (
                          <div className="d-flex flex-column gap-3">
                            <div>
                              <label className="form-label small fw-semibold text-muted">Accessory Name *</label>
                              <input
                                type="text"
                                className={`form-control form-control-sm ${isSectionNameDuplicate ? 'is-invalid border-danger' : ''}`}
                                value={sectionFormData.name || ''}
                                onChange={(e) => setSectionFormData({ ...sectionFormData, name: autoCapitalizeWords(e.target.value) })}
                              />
                              {isSectionNameDuplicate && (
                                <div className="invalid-feedback d-block text-danger fw-semibold small mt-1">
                                  <i className="ti ti-alert-circle me-1"></i>
                                  Duplicate name not allowed: An accessory named &quot;{sectionFormData.name.trim()}&quot; already exists.
                                </div>
                              )}
                            </div>
                            <div className="row g-2">
                              <div className={!['Button', 'Buttons', 'Lace', 'Laces', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(sectionFormData.category) ? 'col-6' : 'col-12'}>
                                <label className="form-label small fw-semibold text-muted">Unit</label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={sectionFormData.unit || ''}
                                  onChange={(e) => setSectionFormData({ ...sectionFormData, unit: e.target.value })}
                                />
                              </div>
                              {!['Button', 'Buttons', 'Lace', 'Laces', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(sectionFormData.category) && (
                                <div className="col-6">
                                  <label className="form-label small fw-semibold text-muted">Pieces Per Unit</label>
                                  <input
                                    type="number"
                                    className="form-control form-control-sm"
                                    value={sectionFormData.piecesPerUnit || ''}
                                    onChange={(e) => setSectionFormData({ ...sectionFormData, piecesPerUnit: parseInt(e.target.value) || 1 })}
                                  />
                                </div>
                              )}
                            </div>
                            <div className="form-check form-switch mt-1">
                              <input
                                className="form-check-input"
                                type="checkbox"
                                id="accBaseActive"
                                checked={sectionFormData.active}
                                onChange={(e) => setSectionFormData({ ...sectionFormData, active: e.target.checked })}
                              />
                              <label className="form-check-label small fw-semibold" htmlFor="accBaseActive">
                                Active Status
                              </label>
                            </div>
                          </div>
                        ) : (
                          <div className="d-flex flex-column gap-3">
                            <div>
                              <div className="text-muted small">Accessory ID</div>
                              <div className="fw-bold font-monospace text-primary">{selectedAccessory.id}</div>
                            </div>
                            <div>
                              <div className="text-muted small">Accessory Name</div>
                              <div className="fw-bold text-dark fs-15">{selectedAccessory.name}</div>
                            </div>
                            <div>
                              <div className="text-muted small">Category</div>
                              <span className="badge bg-purple-subtle text-purple border px-2.5 py-1">
                                {selectedAccessory.category}
                              </span>
                            </div>
                            <div>
                              <div className="text-muted small">{!['Button', 'Buttons', 'Lace', 'Laces', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(selectedAccessory.category) ? 'Unit & Pieces' : 'Unit'}</div>
                              <div className="fw-semibold text-dark">
                                {selectedAccessory.unit || 'Piece'}{!['Button', 'Buttons', 'Lace', 'Laces', 'Tassel', 'Tassels', 'Thread', 'Dori', 'Elastic', 'Beads & Sequins'].includes(selectedAccessory.category) && ` • ${selectedAccessory.piecesPerUnit || 1} pcs per unit`}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Category Specification */}
                  <div className="col-12 col-md-6">
                    <div className="card border-0 shadow-sm rounded-4 h-100 bg-white">
                      <div className="card-header bg-white border-bottom py-3 px-4 d-flex justify-content-between align-items-center">
                        <span className="fw-bold text-dark fs-14">
                          <i className="ti ti-adjustments text-primary me-1.5"></i> {selectedAccessory.category} Configuration
                        </span>
                        {editingSection === 'category' ? (
                          <div className="d-flex gap-1.5">
                            <button
                              type="button"
                              className="btn btn-xs btn-outline-secondary rounded-2 px-2 py-1 small"
                              onClick={() => setEditingSection(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-primary rounded-2 px-2.5 py-1 small fw-semibold"
                              onClick={() => saveAccessorySection('category')}
                            >
                              Save Section
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-xs btn-light text-primary rounded-2 px-2.5 py-1 small fw-semibold border"
                            onClick={() => {
                              setEditingSection('category');
                              const sArt = (Array.isArray(selectedAccessory.stitchingArticles) && selectedAccessory.stitchingArticles.length > 0)
                                ? selectedAccessory.stitchingArticles
                                : (selectedAccessory.threadPattern === 'Stitching' ? ['Kurta'] : []);
                              const sPerPiece = (selectedAccessory.consumptionPerPiece && typeof selectedAccessory.consumptionPerPiece === 'object')
                                ? { ...selectedAccessory.consumptionPerPiece }
                                : {};
                              sArt.forEach(a => {
                                if (sPerPiece[a] === undefined || sPerPiece[a] === '') {
                                  sPerPiece[a] = selectedAccessory.consumptionPer100Pcs?.[a] ? selectedAccessory.consumptionPer100Pcs[a] / 100 : (selectedAccessory.threadPerPiece || '');
                                }
                              });
                              setSectionFormData({
                                ...selectedAccessory,
                                tasselType: parseTasselTypes(selectedAccessory.tasselType),
                                tasselSizesList: selectedAccessory.tasselSizesList?.length
                                  ? selectedAccessory.tasselSizesList
                                  : (selectedAccessory.tasselSizes ? selectedAccessory.tasselSizes.split(',').map(s => s.trim()).filter(Boolean) : (selectedAccessory.sizes?.length ? selectedAccessory.sizes : (selectedAccessory.size ? selectedAccessory.size.split(',').map(s => s.trim()).filter(Boolean) : (selectedAccessory.jobWorkRows?.length ? selectedAccessory.jobWorkRows.map(r => r.size).filter(Boolean) : [])))),
                                stitchingArticles: sArt,
                                consumptionPerPiece: sPerPiece,
                                threadPerPiece: sPerPiece[sArt[0]] || selectedAccessory.threadPerPiece || ''
                              });
                            }}
                          >
                            <i className="ti ti-edit me-1"></i> Edit Section
                          </button>
                        )}
                      </div>
                      <div className="card-body p-4">
                        {selectedAccessory.category === 'Buttons' && (
                          editingSection === 'category' ? (
                            <div className="d-flex flex-column gap-3">
                              <TagInput
                                label="Primary Size / Ligne"
                                tags={sectionFormData.buttonSizesList?.length ? sectionFormData.buttonSizesList : (sectionFormData.buttonSizes ? sectionFormData.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : (sectionFormData.size ? [sectionFormData.size] : []))}
                                onChange={(newTags) => {
                                  setSectionFormData({
                                    ...sectionFormData,
                                    buttonSizesList: newTags,
                                    buttonSizes: newTags.join(', '),
                                    size: newTags[0] || ''
                                  });
                                }}
                                placeholder="Type a value, press Enter"
                                suggestions={['14L', '16L', '18L', '20L', '22L', '24L', '28L', '32L']}
                              />
                              <TagInput
                                label="Primary Color"
                                tags={sectionFormData.buttonColorsList?.length ? sectionFormData.buttonColorsList : (sectionFormData.buttonColors ? sectionFormData.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : (sectionFormData.color ? [sectionFormData.color] : []))}
                                onChange={(newTags) => {
                                  setSectionFormData({
                                    ...sectionFormData,
                                    buttonColorsList: newTags,
                                    buttonColors: newTags.join(', '),
                                    color: newTags[0] || ''
                                  });
                                }}
                                placeholder="Type a value, press Enter"
                                suggestions={['Natural', 'Dark Brown', 'Gold', 'Silver', 'Black', 'White', 'Tortoise']}
                              />
                            </div>
                          ) : (
                            <div className="d-flex flex-column gap-2.5">
                              {selectedAccessory.subType && (
                                <div>
                                  <div className="text-muted small">Sub Type</div>
                                  <span className="badge bg-light text-dark border px-2 py-1">{selectedAccessory.subType}</span>
                                </div>
                              )}
                              <div>
                                <div className="text-muted small">Button Variants (Sizes)</div>
                                <div className="d-flex flex-wrap gap-1.5 mt-1">
                                  {(selectedAccessory.buttonSizesList || (selectedAccessory.buttonSizes ? selectedAccessory.buttonSizes.split(',').map(s => s.trim()).filter(Boolean) : [selectedAccessory.size || '18L'])).map((sz, i) => (
                                    <span
                                      key={i}
                                      className="d-inline-flex align-items-center px-2.5 py-0.5 rounded-pill font-monospace"
                                      style={{
                                        backgroundColor: '#eef2ff',
                                        border: '1px solid #c7d2fe',
                                        color: '#4338ca',
                                        fontSize: '12.5px',
                                        fontWeight: 600
                                      }}
                                    >
                                      {sz}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted small">Button Colors</div>
                                <div className="d-flex flex-wrap gap-1.5 mt-1">
                                  {(selectedAccessory.buttonColorsList || (selectedAccessory.buttonColors ? selectedAccessory.buttonColors.split(',').map(s => s.trim()).filter(Boolean) : [selectedAccessory.color || 'Natural'])).map((cl, i) => (
                                    <span
                                      key={i}
                                      className="d-inline-flex align-items-center px-2.5 py-0.5 rounded-pill"
                                      style={{
                                        backgroundColor: '#eef2ff',
                                        border: '1px solid #c7d2fe',
                                        color: '#4338ca',
                                        fontSize: '12.5px',
                                        fontWeight: 600
                                      }}
                                    >
                                      {cl}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )
                        )}

                        {selectedAccessory.category === 'Lace' && (
                          editingSection === 'category' ? (
                            <div className="d-flex flex-column gap-3">
                              <TagInput
                                label="Lace Sizes / Variants"
                                tags={sectionFormData.laceSizesList?.length ? sectionFormData.laceSizesList : (sectionFormData.laceSize ? sectionFormData.laceSize.split(',').map(s => s.trim()).filter(Boolean) : (sectionFormData.size ? [sectionFormData.size] : []))}
                                onChange={(newTags) => {
                                  setSectionFormData({
                                    ...sectionFormData,
                                    laceSizesList: newTags,
                                    laceSize: newTags.join(', '),
                                    size: newTags[0] || ''
                                  });
                                }}
                                placeholder="Type size and press Enter (e.g. 15 mm, 20 mm)"
                                suggestions={['10 mm', '15 mm', '20 mm', '25 mm', '30 mm', '40 mm', '1 inch']}
                              />
                              <div>
                                <label className="form-label small fw-semibold text-muted">Default Shrinkage (%)</label>
                                <input
                                  type="number"
                                  className="form-control form-control-sm"
                                  value={sectionFormData.defaultShrinkage || ''}
                                  onChange={(e) => setSectionFormData({ ...sectionFormData, defaultShrinkage: e.target.value })}
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="d-flex flex-column gap-3">
                              <div>
                                <div className="text-muted small">Lace Sizes / Variants</div>
                                <div className="d-flex flex-wrap gap-1.5 mt-1">
                                  {((selectedAccessory.laceSizesList && selectedAccessory.laceSizesList.length > 0)
                                    ? selectedAccessory.laceSizesList
                                    : (selectedAccessory.laceSize ? selectedAccessory.laceSize.split(',').map(s => s.trim()).filter(Boolean) : [selectedAccessory.size || '15 mm'])
                                  ).map((sz, i) => (
                                    <span
                                      key={i}
                                      className="d-inline-flex align-items-center px-2.5 py-1 rounded-pill font-monospace"
                                      style={{
                                        backgroundColor: '#eff6ff',
                                        border: '1px solid #bfdbfe',
                                        color: '#1d4ed8',
                                        fontSize: '12.5px',
                                        fontWeight: 600
                                      }}
                                    >
                                      <i className="ti ti-cut me-1"></i>
                                      {sz}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted small">Default Shrinkage (%)</div>
                                <div className="fw-semibold text-secondary">{selectedAccessory.defaultShrinkage ? `${selectedAccessory.defaultShrinkage}%` : '0%'}</div>
                              </div>
                            </div>
                          )
                        )}

                        {(selectedAccessory.category === 'Tassel' || selectedAccessory.category === 'Tassels') && (
                          editingSection === 'category' ? (
                            <div className="d-flex flex-column gap-3">
                              <div>
                                <label className="form-label small fw-semibold text-muted mb-1.5">Tassel Type <span className="text-danger">*</span></label>
                                <TasselTypeMultiSelect
                                  value={sectionFormData.tasselType || []}
                                  onChange={(val) => setSectionFormData({ ...sectionFormData, tasselType: val })}
                                />
                              </div>

                              {hasTasselType(sectionFormData.tasselType, 'Ready Made') && (
                                <TagInput
                                  label="Size / Length (Enter Multiple Sizes)"
                                  placeholder="Type a size (e.g. 2 INCH, 3 INCH) and press Enter"
                                  tags={sectionFormData.tasselSizesList?.length ? sectionFormData.tasselSizesList : (sectionFormData.size ? sectionFormData.size.split(',').map(s => s.trim()).filter(Boolean) : [])}
                                  onChange={(newTags) => {
                                    const existingRows = sectionFormData.jobWorkRows || [];
                                    const updatedRows = newTags.map((sz) => {
                                      const found = existingRows.find((r) => (r.size || '').trim().toLowerCase() === sz.trim().toLowerCase());
                                      return found ? found : { size: sz, threadConsumption: '' };
                                    });
                                    setSectionFormData({
                                      ...sectionFormData,
                                      tasselSizesList: newTags,
                                      size: newTags.join(', '),
                                      sizes: newTags,
                                      jobWorkRows: updatedRows
                                    });
                                  }}
                                />
                              )}

                              {hasTasselType(sectionFormData.tasselType, 'Job Work') && (() => {
                                const isBoth = hasTasselType(sectionFormData.tasselType, 'Ready Made');
                                const rows = (sectionFormData.jobWorkRows && sectionFormData.jobWorkRows.length > 0)
                                  ? sectionFormData.jobWorkRows
                                  : [{ size: '', threadConsumption: '' }];

                                return (
                                  <div className="p-2.5 bg-light rounded-3 border">
                                    <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                                      <div>
                                        <span className="small fw-semibold text-dark d-flex align-items-center gap-1.5">
                                          <i className="ti ti-needle-thread text-primary"></i>
                                          Job Work - Size &amp; Thread Consumption
                                        </span>
                                        <div className="text-muted fs-11 mt-0.5">
                                          {isBoth
                                            ? 'Unified: Sizes entered above automatically map here for Thread Consumption.'
                                            : 'Thread consumption required per piece for each size.'}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        className="btn btn-xs btn-outline-primary rounded-2 px-2 py-0.5 small fw-semibold"
                                        onClick={() => {
                                          setSectionFormData({
                                            ...sectionFormData,
                                            jobWorkRows: [...rows, { size: '', threadConsumption: '' }]
                                          });
                                        }}
                                      >
                                        + Add Size Row
                                      </button>
                                    </div>

                                    {rows.map((r, i) => (
                                      <div key={i} className="row g-1 mb-1.5 align-items-center">
                                        <div className="col-5">
                                          <input
                                            type="text"
                                            placeholder="Size (e.g. 2 INCH)"
                                            className="form-control form-control-sm bg-white"
                                            value={r.size || ''}
                                            onChange={(e) => {
                                              const val = autoCapitalizeWords(e.target.value);
                                              const nextRows = [...rows];
                                              nextRows[i] = { ...(nextRows[i] || {}), size: val };
                                              const validSizes = nextRows.map(row => (row.size || '').trim()).filter(Boolean);
                                              setSectionFormData({
                                                ...sectionFormData,
                                                jobWorkRows: nextRows,
                                                tasselSizesList: validSizes,
                                                size: validSizes.join(', '),
                                                sizes: validSizes
                                              });
                                            }}
                                          />
                                        </div>
                                        <div className="col-5">
                                          <input
                                            type="text"
                                            placeholder="Thread consumption"
                                            className="form-control form-control-sm bg-white"
                                            value={r.threadConsumption || ''}
                                            onChange={(e) => {
                                              const nextRows = [...rows];
                                              nextRows[i] = { ...(nextRows[i] || {}), threadConsumption: e.target.value };
                                              setSectionFormData({ ...sectionFormData, jobWorkRows: nextRows });
                                            }}
                                          />
                                        </div>
                                        <div className="col-2 text-end">
                                          {rows.length > 1 && (
                                            <button
                                              type="button"
                                              className="btn btn-xs btn-light text-danger p-1"
                                              onClick={() => {
                                                const nextRows = rows.filter((_, idx) => idx !== i);
                                                const validSizes = nextRows.map(row => (row.size || '').trim()).filter(Boolean);
                                                setSectionFormData({
                                                  ...sectionFormData,
                                                  jobWorkRows: nextRows,
                                                  tasselSizesList: validSizes,
                                                  size: validSizes.join(', '),
                                                  sizes: validSizes
                                                });
                                              }}
                                            >
                                              <i className="ti ti-trash"></i>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}

                              {!hasTasselType(sectionFormData.tasselType, 'Ready Made') && !hasTasselType(sectionFormData.tasselType, 'Job Work') && (
                                <div className="text-muted small p-2.5 text-center bg-light rounded-3 border border-dashed">
                                  <i className="ti ti-info-circle me-1 text-primary"></i>
                                  Please select <strong>Ready Made</strong>, <strong>Job Work</strong>, or both.
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="d-flex flex-column gap-2.5">
                              <div className="row g-2">
                                <div className="col-md-6">
                                  <div className="text-muted small">Tassel Type</div>
                                  <div className="d-flex flex-wrap gap-1 mt-1">
                                    {parseTasselTypes(selectedAccessory.tasselType).map((t) => (
                                      <span
                                        key={t}
                                        className="badge rounded-2"
                                        style={{
                                          backgroundColor: '#e0e7ff',
                                          color: '#3730a3',
                                          border: '1px solid #c7d2fe',
                                          fontSize: '11.5px',
                                          padding: '4px 8px'
                                        }}
                                      >
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                                {((selectedAccessory.tasselSizesList && selectedAccessory.tasselSizesList.length > 0) || selectedAccessory.size) && (
                                  <div className="col-md-6">
                                    <div className="text-muted small">Sizes / Lengths</div>
                                    <div className="d-flex flex-wrap gap-1 mt-1">
                                      {(selectedAccessory.tasselSizesList?.length
                                        ? selectedAccessory.tasselSizesList
                                        : (selectedAccessory.size ? selectedAccessory.size.split(',').map(s => s.trim()).filter(Boolean) : [])
                                      ).map((sz, i) => (
                                        <span
                                          key={i}
                                          className="badge rounded-2"
                                          style={{
                                            backgroundColor: '#eef2ff',
                                            color: '#4338ca',
                                            border: '1px solid #c7d2fe',
                                            fontSize: '11.5px',
                                            padding: '4px 8px'
                                          }}
                                        >
                                          {sz}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                              {hasTasselType(selectedAccessory.tasselType, 'Job Work') && (
                                <div>
                                  <div className="text-muted small mb-1">Size &amp; Thread Consumption:</div>
                                  {(selectedAccessory.jobWorkRows && selectedAccessory.jobWorkRows.length > 0) ? (
                                    <div className="table-responsive">
                                      <table className="table table-sm table-bordered mb-0 fs-12">
                                        <thead className="table-light">
                                          <tr>
                                            <th>Size</th>
                                            <th>Thread Consumption</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {selectedAccessory.jobWorkRows.map((r, i) => (
                                            <tr key={i}>
                                              <td>{r.size || '—'}</td>
                                              <td>{r.threadConsumption || '—'}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  ) : (
                                    <div className="text-muted small fst-italic">No size specifications added</div>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        )}

                        {selectedAccessory.category === 'Dori' && (
                          <div className="d-flex flex-column gap-2.5">
                            <div>
                              <div className="text-muted small">Required Size & Unit</div>
                              <div className="fw-bold text-dark">{selectedAccessory.doriRequiredSize || '40 cm'} ({selectedAccessory.unit || 'Meter'})</div>
                            </div>
                            <div>
                              <div className="text-muted small mb-1">Fabric Consumption Entries:</div>
                              {(selectedAccessory.fabricEntries || []).map((fe, fIdx) => (
                                <div key={fIdx} className="p-2 bg-light rounded border mb-1.5 small">
                                  <div className="fw-bold text-dark mb-1">{fe.fabricQuality}</div>
                                  <div className="text-muted">
                                    Widths: {(fe.widthSizes || []).map(w => `${w} (${fe.consumptions?.[w] || '—'} cm)`).join(', ')}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {selectedAccessory.category === 'Elastic' && (
                          <div className="d-flex flex-column gap-2.5">
                            <div className="text-muted small fw-semibold">Elastic Configuration Entries:</div>
                            {((selectedAccessory.fabricRows && selectedAccessory.fabricRows.length > 0)
                              ? selectedAccessory.fabricRows
                              : [{
                                fabricQuality: selectedAccessory.associatedFabric || 'Mulmul Cotton',
                                size: selectedAccessory.requiredSize || '1 inch',
                                unit: selectedAccessory.unit || 'Meter',
                                consumption: selectedAccessory.fabricConsumption || 0.85
                              }]
                            ).map((row, rIdx) => (
                              <div key={rIdx} className="p-2.5 bg-light rounded-3 border small">
                                <div className="d-flex justify-content-between mb-1">
                                  <span className="fw-bold text-dark">{row.fabricQuality || row.fabricName || '—'}</span>
                                  <span className="badge bg-primary-subtle text-primary border">{row.size || '—'}</span>
                                </div>
                                <div className="text-muted">
                                  Consumption: <strong className="text-primary">{row.consumption || '—'} {row.unit || 'Meter'}</strong> per 1m fabric
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {selectedAccessory.category === 'Beads & Sequins' && (
                          <div className="d-flex flex-column gap-2.5">
                            <div className="text-muted small fw-semibold">Beads &amp; Sequins Configuration Entries:</div>
                            {((selectedAccessory.fabricRows && selectedAccessory.fabricRows.length > 0)
                              ? selectedAccessory.fabricRows
                              : [{
                                fabricQuality: selectedAccessory.associatedFabric || 'Mulmul Cotton',
                                size: selectedAccessory.requiredSize || '4mm',
                                unit: selectedAccessory.unit || 'Gram',
                                consumption: selectedAccessory.fabricConsumption || 25
                              }]
                            ).map((row, rIdx) => (
                              <div key={rIdx} className="p-2.5 bg-light rounded-3 border small">
                                <div className="d-flex justify-content-between mb-1">
                                  <span className="fw-bold text-dark">{row.fabricQuality || row.fabricName || '—'}</span>
                                  <span className="badge bg-danger-subtle text-danger border">{row.size || '—'}</span>
                                </div>
                                <div className="text-muted">
                                  Consumption: <strong className="text-danger">{row.consumption || '—'} {row.unit || 'Gram'}</strong> per 1m fabric
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {selectedAccessory.category === 'Thread' && (
                          editingSection === 'category' ? (
                            <div className="d-flex flex-column gap-3">
                              <div className="row g-2">
                                <div className="col-md-6">
                                  <label className="form-label small fw-semibold text-dark mb-1">Ordering Unit</label>
                                  <select
                                    className="form-select form-select-sm"
                                    value={sectionFormData.unit || 'Meter'}
                                    onChange={(e) => setSectionFormData({ ...sectionFormData, unit: e.target.value })}
                                  >
                                    {CONTINUOUS_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                                  </select>
                                </div>
                                <div className="col-md-6">
                                  <label className="form-label small fw-semibold text-dark mb-1">Thread Pattern</label>
                                  <select
                                    className="form-select form-select-sm"
                                    value={sectionFormData.threadPattern || 'Stitching'}
                                    onChange={(e) => setSectionFormData({ ...sectionFormData, threadPattern: e.target.value })}
                                  >
                                    {THREAD_PATTERNS.map(p => <option key={p} value={p}>{p}</option>)}
                                  </select>
                                </div>
                              </div>

                              {sectionFormData.threadPattern === 'Stitching' && (
                                <div className="mt-3 p-3 rounded-2 border" style={{ backgroundColor: '#f8faff', borderColor: '#c7d2fe' }}>
                                  <div className="d-flex align-items-center justify-content-between mb-2">
                                    <span className="badge rounded-pill px-2.5 py-1 text-white" style={{ backgroundColor: '#2e37a4' }}>
                                      Stitching
                                    </span>
                                    <span className="small text-muted" style={{ fontSize: '11.5px' }}>Garment Assembly</span>
                                  </div>

                                  <div className="mb-3">
                                    <label className="form-label small fw-bold text-dark mb-1">
                                      select Article <span className="text-danger">*</span>
                                    </label>
                                    <div className="d-flex flex-wrap gap-1.5 mb-2">
                                      {availableTargetArticles.map((art) => {
                                        const selList = Array.isArray(sectionFormData.stitchingArticles)
                                          ? sectionFormData.stitchingArticles.filter(name => availableTargetArticles.some(a => a.name.toLowerCase() === String(name).toLowerCase()))
                                          : [];
                                        const isSel = selList.some(a => String(a).toLowerCase().trim() === String(art.name).toLowerCase().trim());
                                        return (
                                          <button
                                            key={art.name}
                                            type="button"
                                            className={`btn btn-xs rounded-pill border ${isSel ? 'btn-primary text-white fw-semibold' : 'btn-light text-dark'}`}
                                            onClick={() => {
                                              let nextList;
                                              if (isSel) {
                                                nextList = selList.filter(a => String(a).toLowerCase().trim() !== String(art.name).toLowerCase().trim());
                                              } else {
                                                nextList = [...selList, art.name];
                                              }
                                              const nextPerPiece = { ...(sectionFormData.consumptionPerPiece || {}) };
                                              const nextCons = { ...(sectionFormData.consumptionPer100Pcs || {}) };
                                              if (!nextPerPiece[art.name]) {
                                                const def = sectionFormData.threadPerPiece || '';
                                                nextPerPiece[art.name] = def;
                                                if (def !== '') nextCons[art.name] = Number(def) * 100;
                                              }
                                              setSectionFormData({
                                                ...sectionFormData,
                                                stitchingArticles: nextList,
                                                consumptionPerPiece: nextPerPiece,
                                                consumptionPer100Pcs: nextCons,
                                                threadPerPiece: nextPerPiece[nextList[0]] || ''
                                              });
                                            }}
                                          >
                                            {art.name} {isSel ? '✓' : '+'}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div className="d-flex flex-column gap-2.5">
                                    {((Array.isArray(sectionFormData.stitchingArticles) && sectionFormData.stitchingArticles.length > 0)
                                      ? sectionFormData.stitchingArticles.filter(name => availableTargetArticles.some(a => a.name.toLowerCase() === String(name).toLowerCase()))
                                      : []
                                    ).map(artName => {
                                      const val = (sectionFormData.consumptionPerPiece?.[artName] !== undefined && sectionFormData.consumptionPerPiece?.[artName] !== '')
                                        ? sectionFormData.consumptionPerPiece[artName]
                                        : (sectionFormData.threadPerPiece !== undefined && sectionFormData.threadPerPiece !== '' ? sectionFormData.threadPerPiece : (sectionFormData.consumptionPer100Pcs?.[artName] ? sectionFormData.consumptionPer100Pcs[artName] / 100 : ''));
                                      return (
                                        <div key={artName} className="p-2.5 bg-white rounded-2 border shadow-2xs">
                                          <label className="form-label small fw-bold text-dark mb-1 d-block">
                                            qty (in mts) of thread required to stitch 1 <span className="text-primary">{artName}</span> article - <span className="text-muted fw-normal">&lt;Enter 60&gt; mts</span>:
                                          </label>
                                          <div className="input-group input-group-sm" style={{ maxWidth: '240px' }}>
                                            <input
                                              type="number"
                                              step="any"
                                              className="form-control fw-bold"
                                              placeholder="e.g. 60"
                                              value={val}
                                              onChange={(e) => {
                                                const v = e.target.value;
                                                const nextPerPiece = { ...(sectionFormData.consumptionPerPiece || {}), [artName]: v };
                                                const nextCons = { ...(sectionFormData.consumptionPer100Pcs || {}) };
                                                if (v !== '') nextCons[artName] = Number(v) * 100;
                                                setSectionFormData({
                                                  ...sectionFormData,
                                                  threadPerPiece: (sectionFormData.stitchingArticles || [])[0] === artName ? v : (sectionFormData.threadPerPiece || v),
                                                  consumptionPerPiece: nextPerPiece,
                                                  consumptionPer100Pcs: nextCons
                                                });
                                              }}
                                            />
                                            <span className="input-group-text bg-light text-muted">mts</span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}</div>
                          ) : (
                            <div className="d-flex flex-column gap-3">
                              <div className="row g-2">
                                <div className="col-12">
                                  <div className="text-muted small">Ordering Unit</div>
                                  <div className="fw-semibold text-dark small">{selectedAccessory.unit || 'Meter'}</div>
                                </div>
                              </div>

                              <div>
                                <div className="text-muted small mb-1">Thread Pattern</div>
                                <span className="badge rounded-pill px-3 py-1 text-white fw-semibold" style={{ backgroundColor: '#2e37a4' }}>
                                  {selectedAccessory.threadPattern || 'Stitching'}
                                </span>
                              </div>

                              {['Kantha', 'Couching'].includes(selectedAccessory.threadPattern) && (
                                <div className="d-flex flex-column gap-2.5 pt-2 border-top">
                                  {selectedAccessory.articlePlacements && selectedAccessory.articlePlacements.length > 0 && (
                                    <div>
                                      <div className="text-muted small mb-1.5 fw-semibold">Article &rarr; Placement &rarr; Thread Line Chain:</div>
                                      {selectedAccessory.articlePlacements.map((ap, apIdx) => (
                                        <div key={apIdx} className="p-2.5 bg-light rounded-2 border mb-2 shadow-2xs">
                                          <div className="fw-bold text-dark small mb-1">👘 {ap.article}</div>
                                          <div className="d-flex flex-wrap gap-1.5">
                                            {(ap.placements || []).map((p, pIdx) => (
                                              <span key={pIdx} className="badge bg-white text-dark border px-2 py-1 shadow-2xs" style={{ fontSize: '11.5px' }}>
                                                <span className="text-muted">{p.placement}:</span> <strong className="text-primary">{p.threadRequired}m</strong>
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {selectedAccessory.threadPattern === 'Stitching' && (
                                <div className="d-flex flex-column gap-2.5 pt-2 border-top">
                                  <div className="d-flex align-items-center justify-content-between mb-1">
                                    <span className="badge rounded-pill px-2.5 py-1 text-white" style={{ backgroundColor: '#2e37a4' }}>
                                      Stitching
                                    </span>
                                    <span className="small text-muted" style={{ fontSize: '11.5px' }}>Garment Assembly</span>
                                  </div>

                                  <div>
                                    <div className="text-muted small mb-2 fw-semibold">Thread Requirement per Article:</div>
                                    <div className="d-flex flex-column gap-2">
                                      {((Array.isArray(selectedAccessory.stitchingArticles) && selectedAccessory.stitchingArticles.length > 0)
                                        ? selectedAccessory.stitchingArticles
                                        : (selectedAccessory.consumptionPerPiece ? Object.keys(selectedAccessory.consumptionPerPiece) : ['Kurta'])
                                      ).map((art) => {
                                        const qty = selectedAccessory.consumptionPerPiece?.[art]
                                          ?? (selectedAccessory.consumptionPer100Pcs?.[art] ? selectedAccessory.consumptionPer100Pcs[art] / 100 : (selectedAccessory.threadPerPiece || ''));
                                        return (
                                          <div key={art} className="p-2.5 bg-white rounded-2 border d-flex align-items-center justify-content-between shadow-2xs">
                                            <span className="small fw-semibold text-dark">
                                              qty (in mts) of thread required to stitch 1 <span className="text-primary">{art}</span> article:
                                            </span>
                                            <span className="badge bg-primary-subtle text-primary border px-2.5 py-1.5 fs-13 fw-bold font-monospace">
                                              {qty !== '' && qty !== undefined ? `${qty} mts` : '—'}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {selectedAccessory.threadPattern === 'Embroidery' && (
                                <div className="alert alert-info py-2 px-3 rounded-2 small mb-0">
                                  Process required — no additional measurements needed for Embroidery.
                                </div>
                              )}

                              {['Button Tacking', 'Handwork'].includes(selectedAccessory.threadPattern) && (
                                <div className="p-2.5 bg-light rounded-2 border">
                                  <div className="small fw-semibold text-dark mb-1">{selectedAccessory.threadPattern} (Process Requirement)</div>
                                  <div className="text-muted small">
                                    Remarks: {selectedAccessory.processRemarks || 'Standard process specification'}
                                  </div>
                                </div>
                              )}
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Common Fields */}
                  <div className="col-12">
                    <div className="card border-0 shadow-sm rounded-4 bg-white">
                      <div className="card-header bg-white border-bottom py-3 px-4 d-flex justify-content-between align-items-center">
                        <span className="fw-bold text-dark fs-14">
                          <i className="ti ti-shield-check text-primary me-1.5"></i> Common ERP & Compliance Fields
                        </span>
                        {editingSection === 'common' ? (
                          <div className="d-flex gap-1.5">
                            <button
                              type="button"
                              className="btn btn-xs btn-outline-secondary rounded-2 px-2 py-1 small"
                              onClick={() => setEditingSection(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-primary rounded-2 px-2.5 py-1 small fw-semibold"
                              onClick={() => saveAccessorySection('common')}
                            >
                              Save Section
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-xs btn-light text-primary rounded-2 px-2.5 py-1 small fw-semibold border"
                            onClick={() => {
                              setEditingSection('common');
                              setSectionFormData({ ...selectedAccessory });
                            }}
                          >
                            <i className="ti ti-edit me-1"></i> Edit Section
                          </button>
                        )}
                      </div>
                      <div className="card-body p-4">
                        <div className="row g-4">
                          <div className="col-md-3">
                            <div className="text-muted small">Maximum Buffer</div>
                            <div className="fw-bold text-dark mt-1">{selectedAccessory.maxBuffer !== undefined && selectedAccessory.maxBuffer !== null && selectedAccessory.maxBuffer !== '' ? `${selectedAccessory.maxBuffer}%` : '—'}</div>
                          </div>
                          <div className="col-md-3">
                            <div className="text-muted small">HSN Code</div>
                            <div className="fw-bold font-monospace text-dark mt-1">{selectedAccessory.hsnCode || '—'}</div>
                          </div>
                          <div className="col-md-3">
                            <div className="text-muted small">Status</div>
                            <span className={`badge ${selectedAccessory.active ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'} px-2.5 py-1 rounded-pill mt-1`}>
                              {selectedAccessory.active ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          <div className="col-md-3">
                            <div className="text-muted small">Last Modified</div>
                            <div className="small text-secondary mt-1">{selectedAccessory.lastModified ? new Date(selectedAccessory.lastModified).toLocaleDateString() : 'Active'}</div>
                          </div>
                          <div className="col-12">
                            <div className="text-muted small">Description / Specifications</div>
                            <div className="p-2.5 bg-light rounded text-secondary small border mt-1">
                              {selectedAccessory.description || 'No description entered.'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STANDARD ACCESSORIES GRID                                                 */}
      {/* ========================================================================= */}
      {selectedCategory !== 'Thread Sizes' && selectedCategory !== 'Thread Brand & Colors' && !isEditing && (
        <div className="row g-3">
          {filteredAccessories.map((acc) => {
            const isButton = acc.category === 'Buttons';
            return (
              <div key={acc.id} className="col-md-6 col-lg-4">
                <div
                  className="card border-0 shadow-xs h-100 transition-all hover-elevate"
                  style={{
                    borderRadius: '14px',
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: '210px',
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    handleEditAccessory(acc, false);
                  }}
                >
                  {/* Top: Icon + Title/Subtitle + Actions (Matching Image 2) */}
                  <div className="d-flex justify-content-between align-items-start mb-2.5">
                    <div className="d-flex align-items-center gap-2.5">
                      {/* Squircle Icon */}
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '11px',
                          backgroundColor: getCategoryColor(acc.category),
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          boxShadow: `0 2px 5px ${getCategoryColor(acc.category)}40`
                        }}
                      >
                        {isButton ? (
                          <div
                            style={{
                              width: '16px',
                              height: '16px',
                              borderRadius: '50%',
                              backgroundColor: '#ffffff',
                              border: '2px solid rgba(255, 255, 255, 0.7)'
                            }}
                          />
                        ) : (
                          <i
                            className={`${getCategoryIcon(acc.category)} text-white`}
                            style={{ fontSize: '18px' }}
                          />
                        )}
                      </div>

                      <div>
                        <h6 className="fw-bold text-dark mb-0" style={{ fontSize: '15px', lineHeight: 1.25 }}>
                          {acc.name}
                        </h6>
                        <span className="text-muted" style={{ fontSize: '12.5px' }}>
                          {isButton ? 'Button' : acc.category}
                        </span>
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-1">
                      <button
                        type="button"
                        className="btn btn-sm btn-light p-1 rounded-2 text-muted"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditAccessory(acc, true);
                        }}
                        title="Edit Accessory"
                        style={{ width: '28px', height: '28px' }}
                      >
                        <i className="ti ti-edit" style={{ fontSize: '14px' }}></i>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-light p-1 rounded-2 text-danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteAccessory(acc.id);
                        }}
                        title="Delete Accessory"
                        style={{ width: '28px', height: '28px' }}
                      >
                        <i className="ti ti-trash" style={{ fontSize: '14px' }}></i>
                      </button>
                    </div>
                  </div>

                  {/* Attribute Badges */}
                  <div className="d-flex flex-wrap gap-2 mb-2.5">
                    {acc.subType && (
                      <div
                        style={{
                          backgroundColor: '#eff6ff',
                          border: '1px solid #dbeafe',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11.5px',
                          color: '#1d4ed8',
                          fontWeight: 600
                        }}
                      >
                        Sub Type: {acc.subType}
                      </div>
                    )}
                    {(acc.size || acc.laceSize || acc.requiredSize || acc.doriRequiredSize) && (
                      <div
                        style={{
                          backgroundColor: '#fefce8',
                          border: '1px solid #fef08a',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11.5px',
                          color: '#854d0e',
                          fontWeight: 600
                        }}
                      >
                        Size: {acc.size || acc.laceSize || acc.requiredSize || acc.doriRequiredSize}
                      </div>
                    )}
                    {acc.color && (
                      <div
                        style={{
                          backgroundColor: '#fdf2f8',
                          border: '1px solid #fbcfe8',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11.5px',
                          color: '#9d174d',
                          fontWeight: 600
                        }}
                      >
                        Color: {acc.color}
                      </div>
                    )}
                    {matchesCategory(acc.category, 'Thread') && acc.threadPattern && (
                      <div
                        style={{
                          backgroundColor: '#f5f3ff',
                          border: '1px solid #ddd6fe',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11.5px',
                          color: '#5b21b6',
                          fontWeight: 600
                        }}
                      >
                        Pattern: {acc.threadPattern}
                      </div>
                    )}
                    {matchesCategory(acc.category, 'Tassel') && (
                      <div
                        style={{
                          backgroundColor: '#f5f3ff',
                          border: '1px solid #ddd6fe',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11.5px',
                          color: '#6d28d9',
                          fontWeight: 600
                        }}
                      >
                        Type: {parseTasselTypes(acc.tasselType).join(', ')}
                      </div>
                    )}
                    {matchesCategory(acc.category, 'Tassel') && hasTasselType(acc.tasselType, 'Job Work') && acc.jobWorkRows && acc.jobWorkRows.length > 0 && (
                      <div
                        style={{
                          backgroundColor: '#fefce8',
                          border: '1px solid #fef08a',
                          borderRadius: '8px',
                          padding: '3px 8px',
                          fontSize: '11.5px',
                          color: '#854d0e',
                          fontWeight: 600
                        }}
                      >
                        Sizes: {acc.jobWorkRows.map(r => r.size).filter(Boolean).join(', ') || `${acc.jobWorkRows.length} Size(s)`}
                      </div>
                    )}
                  </div>

                  {/* Unit Tag */}
                  <div className="mb-3">
                    <span
                      style={{
                        backgroundColor: '#f1f5f9',
                        border: '1px solid #e2e8f0',
                        color: '#475569',
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '2.5px 8px',
                        borderRadius: '4px',
                        display: 'inline-block'
                      }}
                    >
                      {acc.unit || 'PCS'}
                    </span>
                  </div>

                  {/* Bottom Footer: Active + HSN (Matching Image 2) */}
                  <div
                    className="mt-auto pt-2 border-top d-flex justify-content-between align-items-center"
                    style={{ borderColor: '#f1f5f9' }}
                  >
                    <span style={{ color: acc.active ? '#16a34a' : '#94a3b8', fontWeight: 600, fontSize: '12px' }}>
                      {acc.active ? 'Active' : 'Inactive'}
                    </span>
                    {acc.hsnCode && (
                      <span style={{ color: '#94a3b8', fontSize: '11px', fontWeight: 500 }}>
                        HSN: {acc.hsnCode}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {filteredAccessories.length === 0 && (
            <div className="col-12">
              <div className="card border-0 shadow-sm rounded-4 p-5 text-center text-muted bg-white">
                <i className="ti ti-box fs-1 d-block mb-2 opacity-50"></i>
                No accessories found matching your filter. Click "+ Add New Accessory" above.
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD THREAD SIZE (SECTION 8.1)                                      */}
      {/* ========================================================================= */}
      {threadSizeModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 rounded-4 shadow-lg">
              <div className="modal-header border-bottom py-3 px-4">
                <h5 className="modal-title fw-bold text-dark">Add Thread Size (Packaging & Units)</h5>
                <button type="button" className="btn-close" onClick={() => setThreadSizeModal(false)}></button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!threadSizeForm.brandName.trim()) {
                    alert('Brand Name is required');
                    return;
                  }
                  const pkg = threadSizeForm.packagingType === 'Other'
                    ? (threadSizeForm.packagingTypeOther || 'Custom')
                    : threadSizeForm.packagingType;

                  const newTsz = {
                    ...threadSizeForm,
                    packagingType: pkg,
                    id: threadSizeForm.id || `TSZ-${String(threadSizes.length + 1).padStart(3, '0')}`
                  };
                  const upd = [...threadSizes, newTsz];
                  setThreadSizes(upd);
                  setStoredThreadSizes(upd);
                  setThreadSizeModal(false);
                  showToast('Thread Size added');
                }}
              >
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-12">
                      <label className="form-label fw-semibold small text-muted">Brand Name *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Coats India, Vardhman"
                        required
                        value={threadSizeForm.brandName}
                        onChange={(e) => setThreadSizeForm({ ...threadSizeForm, brandName: autoCapitalizeWords(e.target.value) })}
                      />
                      <div className="form-text small text-muted">Auto-capitalised word by word</div>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small text-muted">Packaging Type *</label>
                      {isCustomPackaging ? (
                        <div className="input-group">
                          <input
                            type="text"
                            className="form-control bg-white fw-semibold"
                            placeholder="Type custom packaging..."
                            autoFocus
                            value={threadSizeForm.packagingTypeOther || (threadSizeForm.packagingType === 'Other' ? '' : threadSizeForm.packagingType)}
                            onChange={(e) => setThreadSizeForm({ ...threadSizeForm, packagingType: e.target.value, packagingTypeOther: e.target.value })}
                            style={{ height: '38px', borderRadius: '7px 0 0 7px' }}
                          />
                          <button
                            type="button"
                            className="btn btn-outline-secondary d-flex align-items-center justify-content-center px-3"
                            onClick={() => {
                              setIsCustomPackaging(false);
                              setThreadSizeForm({ ...threadSizeForm, packagingType: 'Reel', packagingTypeOther: '' });
                            }}
                            title="Switch back to dropdown list"
                            style={{ borderRadius: '0 7px 7px 0', borderColor: '#cbd5e1' }}
                          >
                            <i className="ti ti-chevron-down"></i>
                          </button>
                        </div>
                      ) : (
                        <select
                          className="form-select"
                          value={['Reel', 'Cone', 'Box'].includes(threadSizeForm.packagingType) ? threadSizeForm.packagingType : 'Reel'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'Other') {
                              setIsCustomPackaging(true);
                              setThreadSizeForm({ ...threadSizeForm, packagingType: '', packagingTypeOther: '' });
                            } else {
                              setIsCustomPackaging(false);
                              setThreadSizeForm({ ...threadSizeForm, packagingType: val, packagingTypeOther: '' });
                            }
                          }}
                          style={{ height: '38px', borderRadius: '7px' }}
                        >
                          <option value="Reel">Reel</option>
                          <option value="Cone">Cone</option>
                          <option value="Box">Box</option>
                          <option value="Other">Other (Custom)...</option>
                        </select>
                      )}
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small text-muted">Pieces per Box *</label>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="15"
                        required
                        value={threadSizeForm.piecesPerBox}
                        onChange={(e) => setThreadSizeForm({ ...threadSizeForm, piecesPerBox: parseInt(e.target.value) || 1 })}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small text-muted">Thread Length per Piece (metres) *</label>
                      <input
                        type="number"
                        step="0.5"
                        className="form-control"
                        placeholder="20"
                        required
                        value={threadSizeForm.threadLengthPerPiece}
                        onChange={(e) => setThreadSizeForm({ ...threadSizeForm, threadLengthPerPiece: parseFloat(e.target.value) || 0 })}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small text-muted">Box Capacity (metres)</label>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="300"
                        value={threadSizeForm.boxCapacity}
                        onChange={(e) => setThreadSizeForm({ ...threadSizeForm, boxCapacity: parseFloat(e.target.value) || 0 })}
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top py-3 px-4">
                  <button type="button" className="btn btn-theme-close rounded-3 px-4 fw-medium" onClick={() => setThreadSizeModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary fw-semibold">
                    Save Thread Size
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD THREAD BRAND & COLOR (SECTION 8.2)                             */}
      {/* ========================================================================= */}
      {threadColorModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 rounded-4 shadow-lg">
              <div className="modal-header border-bottom py-3 px-4">
                <h5 className="modal-title fw-bold text-dark">Add Thread Brand & Color Code</h5>
                <button type="button" className="btn-close" onClick={() => setThreadColorModal(false)}></button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!threadColorForm.colorNumber.trim()) {
                    alert('Color Number is required');
                    return;
                  }
                  const newTbc = {
                    ...threadColorForm,
                    id: threadColorForm.id || `TBC-${String(threadColors.length + 1).padStart(3, '0')}`
                  };
                  const upd = [...threadColors, newTbc];
                  setThreadColors(upd);
                  setStoredThreadBrandColors(upd);
                  setThreadColorModal(false);
                  showToast('Thread Color added');
                }}
              >
                <div className="modal-body p-4">
                  <div className="row g-3">
                    <div className="col-12">
                      <label className="form-label fw-semibold small text-muted">Brand Name *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Coats Astra, Vardhman Poly"
                        required
                        value={threadColorForm.brandName}
                        onChange={(e) => setThreadColorForm({ ...threadColorForm, brandName: autoCapitalizeWords(e.target.value) })}
                      />
                      <div className="form-text small text-muted">Auto-capitalised word by word</div>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small text-muted">Color Number *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. 4001, 1002"
                        required
                        value={threadColorForm.colorNumber}
                        onChange={(e) => setThreadColorForm({ ...threadColorForm, colorNumber: e.target.value })}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label fw-semibold small text-muted">Color Code (HEX) *</label>
                      <div className="input-group">
                        <span className="input-group-text p-1 bg-white">
                          <input
                            type="color"
                            value={threadColorForm.colorCode || '#2e37a4'}
                            onChange={(e) => setThreadColorForm({ ...threadColorForm, colorCode: e.target.value })}
                            style={{ width: '28px', height: '28px', border: 'none', cursor: 'pointer' }}
                          />
                        </span>
                        <input
                          type="text"
                          className="form-control font-monospace"
                          placeholder="#333333"
                          required
                          value={threadColorForm.colorCode}
                          onChange={(e) => setThreadColorForm({ ...threadColorForm, colorCode: e.target.value.toUpperCase() })}
                        />
                      </div>
                    </div>

                    {/* Live Swatch Preview (Section 8.2 & 12.5) */}
                    <div className="col-12 mt-2">
                      <div className="d-flex align-items-center gap-2 p-2 rounded-2 bg-light border">
                        <span
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '6px',
                            backgroundColor: threadColorForm.colorCode || '#333333',
                            border: '1px solid rgba(0,0,0,0.15)',
                            display: 'inline-block'
                          }}
                        />
                        <span className="small text-muted font-monospace">
                          Live Swatch Preview: {threadColorForm.colorCode || '#333333'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="modal-footer border-top py-3 px-4">
                  <button type="button" className="btn btn-theme-close rounded-3 px-4 fw-medium" onClick={() => setThreadColorModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary fw-semibold">
                    Save Thread Color
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* ARTICLE MASTER POPUP MODAL (IDENTICAL TO ARTICLE MASTER MODAL) */}
      {showAddArticleModal && (
        <ArticleMasterView
          isInline={true}
          onCloseInline={() => setShowAddArticleModal(false)}
          onSaveInline={(savedArticle) => {
            setShowAddArticleModal(false);
            const updated = getStoredArticlesList();
            setArticlesList(updated);
            if (savedArticle && savedArticle.name) {
              const artName = savedArticle.name;
              setFormData((prev) => {
                const current = Array.isArray(prev.stitchingArticles) ? prev.stitchingArticles : [];
                const nextArticles = current.some(
                  (a) => String(a).toLowerCase().trim() === String(artName).toLowerCase().trim()
                )
                  ? current
                  : [...current, artName];
                const newPerPiece = { ...(prev.consumptionPerPiece || {}) };
                if (newPerPiece[artName] === undefined) {
                  newPerPiece[artName] = '';
                }
                return {
                  ...prev,
                  stitchingArticles: nextArticles,
                  consumptionPerPiece: newPerPiece
                };
              });
            }
          }}
        />
      )}
    </div>
  );
}
